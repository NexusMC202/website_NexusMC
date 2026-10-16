"""Offline-only response filter. No transport, credentials or file reads."""
import json
import re
import math
from datetime import date
from urllib.parse import urlsplit

HOST = 'api.cloudflare.com'
WORKER = 'nexusmc-control-plane-staging'
D1 = '1a804a25-8425-4ab8-a0a1-d747b8d7c21a'
R2 = 'nexusmc-control-plane-staging-artifacts'


class Rejected(Exception):
    def __init__(self):
        super().__init__('INVENTORY_PREFLIGHT_REJECTED')


def approve(method, url, account_id, zone_id=None, active_versions=(), confirmed=False):
    if confirmed is not True or not isinstance(account_id, str) or method != 'GET' or not re.fullmatch(r'[a-f0-9]{32}', account_id or ''):
        raise Rejected()
    if not isinstance(url, str) or any(ord(c) <= 32 or ord(c) == 127 for c in url) or '?' in url or '#' in url:
        raise Rejected()
    try:
        u = urlsplit(url)
    except ValueError:
        raise Rejected() from None
    if url != 'https://' + HOST + u.path:
        raise Rejected()
    if u.scheme != 'https' or u.netloc != HOST or u.query or u.fragment or '%' in u.path:
        raise Rejected()
    base = '/client/v4/accounts/' + account_id
    script = base + '/workers/scripts/' + WORKER
    paths = {base: 'account', script+'/deployments': 'deployments',
             script+'/settings': 'settings', script+'/subdomain': 'subdomain',
             script+'/secrets': 'secrets', base+'/d1/database/'+D1: 'd1',
             base+'/r2/buckets/'+R2: 'r2'}
    if not isinstance(active_versions, (tuple, list)):
        raise Rejected()
    seen_versions = set()
    for version in active_versions:
        if not isinstance(version, str):
            raise Rejected()
        if not re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}', version):
            raise Rejected()
        if version in seen_versions:
            raise Rejected()
        seen_versions.add(version)
        paths[script+'/versions/'+version] = 'version'
    if zone_id is not None:
        if not isinstance(zone_id, str) or not re.fullmatch(r'[a-f0-9]{32}', zone_id):
            raise Rejected()
        # Zone-wide routes are deliberately NOT allowed by this initial guard.
    if u.path not in paths:
        raise Rejected()
    return paths[u.path]


def pick(row, keys):
    if not isinstance(row, dict):
        raise Rejected()
    return {k: row[k] for k in keys if k in row and
            isinstance(row[k], (str, int, float, bool, type(None)))}


def required_strings(row, keys):
    if not isinstance(row, dict) or any(not isinstance(row.get(k), str) or not row[k].strip() for k in keys):
        raise Rejected()
    return {k: row[k] for k in keys}


def bindings(rows):
    if not isinstance(rows, list):
        raise Rejected()
    fields = {'d1': ('name', 'type', 'id'), 'r2_bucket': ('name', 'type', 'bucket_name'),
              'secret_text': ('name', 'type')}
    out = []
    names = set()
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get('type'), str) or not isinstance(row.get('name'), str) or not row['name']:
            raise Rejected()
        kind = row['type']
        if not row['name'].strip() or row['name'] in names:
            raise Rejected()
        names.add(row['name'])
        if kind not in fields:
            # Ordinary non-inventory bindings may exist, but are not evidence.
            if kind not in ('plain_text', 'kv_namespace', 'service', 'durable_object_namespace', 'queue', 'analytics_engine'):
                raise Rejected()
            continue
        required = fields[kind]
        out.append(required_strings(row, required))
    return out


def sanitize(kind, envelope):
    if not isinstance(envelope, dict) or envelope.get('success') is not True:
        raise Rejected()  # Never reflect provider errors/messages/headers.
    data = envelope.get('result')
    if kind == 'deployments':
        if not isinstance(data, dict) or not isinstance(data.get('deployments'), list) or not data['deployments']:
            raise Rejected()
        deployment_ids = set()
        for dep in data['deployments']:
            required_strings(dep, ('id',))
            if dep['id'] in deployment_ids:
                raise Rejected()
            deployment_ids.add(dep['id'])
            if not isinstance(dep, dict) or not isinstance(dep.get('versions'), list) or not dep['versions']:
                raise Rejected()
            seen = set()
            for item in dep['versions']:
                if not isinstance(item, dict) or not isinstance(item.get('version_id'), str) or not re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}', item['version_id']) or item['version_id'] in seen:
                    raise Rejected()
                seen.add(item['version_id'])
                percentage = item['percentage']
                if isinstance(percentage, bool) or not isinstance(percentage, (int, float)) or not math.isfinite(percentage) or not 0 <= percentage <= 100:
                    raise Rejected()
        # Installed SDK proves field shapes, not completeness/current selection
        # or percentage rounding semantics. No page collector exists. Even 100
        # or plausible result_info cannot establish a complete inventory.
        raise Rejected()
    if kind == 'version':
        resources = data['resources']
        runtime = resources['script_runtime']
        identity = required_strings(data, ('id',))
        runtime_metadata = required_strings(runtime, ('compatibility_date',))
        day = runtime_metadata['compatibility_date']
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', day):
            raise Rejected()
        date.fromisoformat(day)
        flags = runtime.get('compatibility_flags')
        if not isinstance(flags, list) or any(not isinstance(v, str) or not v.strip() for v in flags):
            raise Rejected()
        return {**identity, 'runtime': runtime_metadata,
                'compatibility_flags': flags[:],
                'bindings': bindings(resources['bindings'])}
    if kind == 'settings':
        return {'bindings': bindings(data['bindings'])}
    if kind == 'secrets':
        if not isinstance(data, list):
            raise Rejected()
        rows = [required_strings(row, ('name', 'type')) for row in data]
        if any(row['type'] != 'secret_text' for row in rows) or len({r['name'] for r in rows}) != len(rows):
            raise Rejected()
        return rows
    if kind == 'subdomain':
        if not isinstance(data, dict) or type(data.get('enabled')) is not bool:
            raise Rejected()
        if 'previews_enabled' in data and type(data['previews_enabled']) is not bool:
            raise Rejected()
        return pick(data, ('enabled', 'previews_enabled'))
    fields = {'account': ('id', 'name'), 'd1': ('uuid', 'name'), 'r2': ('name',)}
    if kind not in fields:
        raise Rejected()
    result = required_strings(data, fields[kind])
    if kind == 'r2' and 'location' in data:
        result.update(required_strings(data, ('location',)))
    return result


def filtered_json(kind, envelope):
    try:
        return json.dumps({'status': 'FILTERED', 'result': sanitize(kind, envelope)}, allow_nan=False)
    except Exception:
        return '{"status":"BLOCKED","code":"INVENTORY_RESPONSE_REJECTED"}'


def selftest():
    account = 'a'*32
    url = 'https://'+HOST+'/client/v4/accounts/'+account
    assert approve('GET', url, account, confirmed=True) == 'account'
    for method, target, ok in [('POST', url, True), ('GET', url, False),
                               ('GET', url.replace(HOST, HOST+'.evil.invalid'), True),
                               ('GET', url+'?token=synthetic', True),
                               ('GET', url+'/d1/database/'+D1+'/query', True)]:
        try:
            approve(method, target, account, confirmed=ok)
        except Rejected:
            pass
        else:
            raise AssertionError('Guard failed')
    marker = 'synthetic-secret-must-not-escape'
    result = filtered_json('settings', {'success': True, 'result': {'bindings': [
        {'name': 'KEY', 'type': 'secret_text', 'text': marker},
        {'name': 'ENV', 'type': 'plain_text', 'text': marker}]}})
    assert marker not in result and 'KEY' in result and 'ENV' not in result
    assert marker not in filtered_json('account', {'success': False, 'errors': [marker]})
    deps = filtered_json('deployments', {'success': True, 'result': {'deployments': [
        {'id': 'synthetic', 'versions': [{'version_id': '11111111-1111-1111-1111-111111111111', 'percentage': 25},
                                       {'version_id': '22222222-2222-2222-2222-222222222222', 'percentage': 75}]}]}})
    assert json.loads(deps)['status'] == 'BLOCKED'
    version = '12345678-1234-1234-1234-123456789abc'
    version_url = url+'/workers/scripts/'+WORKER+'/versions/'+version
    assert approve('GET', version_url, account, active_versions=(version,), confirmed=True) == 'version'
    for target, versions in [(version_url, ()), (version_url, ('-'*36,)),
                             ('\n'+url, ()), (url+'?', ()), (url+'#', ()),
                             (url.replace(HOST, 'user@'+HOST), ()),
                             (url.replace(HOST, HOST+':443'), ()),
                             (url+'/../'+account, ())]:
        try:
            approve('GET', target, account, active_versions=versions, confirmed=True)
        except Rejected:
            pass
        else:
            raise AssertionError('URL/version gate failed')
    for kind in ('d1', 'r2_bucket', 'secret_text'):
        result = sanitize('settings', {'success': True, 'result': {'bindings': [
            {'name': 'KEY', 'type': kind, 'id': 'metadata-id', 'bucket_name': 'metadata-bucket',
             'text': marker, 'unknown': marker}]}})['bindings'][0]
        assert marker not in json.dumps(result)
        if kind == 'secret_text': assert set(result) == {'name', 'type'}
        if kind == 'd1': assert 'bucket_name' not in result
        if kind == 'r2_bucket': assert 'id' not in result
    assert 'BLOCKED' in filtered_json('settings', {'success': True, 'result': {}})
    assert marker not in filtered_json('account', {'success': True, 'result': {'id': account, 'unknown': marker}})
    print('PASS: offline URL/version/type-specific filtering and traffic regression; no network')


if __name__ == '__main__':
    selftest()
