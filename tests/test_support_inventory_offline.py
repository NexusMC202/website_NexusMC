"""Offline regression and future redirect contract; no HTTP transport exists."""
import json
import runpy
import socket
import unittest
from pathlib import Path
from unittest.mock import patch


class InventoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = runpy.run_path(str(Path(__file__).with_name('support-cloudflare-inventory-preflight.py')))
        cls.account = 'a'*32
        cls.url = 'https://api.cloudflare.com/client/v4/accounts/'+cls.account
        cls.v1 = '11111111-1111-1111-1111-111111111111'
        cls.v2 = '22222222-2222-2222-2222-222222222222'

    def setUp(self):
        self.net = patch.object(socket, 'socket', side_effect=AssertionError('Network forbidden'))
        self.net.start()
        self.addCleanup(self.net.stop)

    def test_absolute_allowlist_and_versions(self):
        self.assertEqual(self.m['approve']('GET', self.url, self.account, confirmed=True), 'account')
        prefix = self.url+'/workers/scripts/'+self.m['WORKER']+'/versions/'
        for version in (self.v1, self.v2):
            self.assertEqual(self.m['approve']('GET', prefix+version, self.account,
                                             active_versions=(self.v1, self.v2), confirmed=True), 'version')
        with self.assertRaises(self.m['Rejected']):
            self.m['approve']('GET', prefix+self.v1, self.account, confirmed=True)

    def test_url_normalization_attacks(self):
        bad = ['/client/v4/accounts/'+self.account, '//api.cloudflare.com/x',
               self.url.replace('https:', 'http:'), self.url.replace('https:', 'HTTPS:'),
               self.url.replace('api.cloudflare.com', 'user:synthetic@api.cloudflare.com'),
               self.url.replace('api.cloudflare.com', 'api.cloudflare.com:8443'),
               self.url.replace('api.cloudflare.com', 'api.cloudflare.com:443'),
               '\n'+self.url, self.url+'\t', self.url+'?', self.url+'?page=1', self.url+'#',
               self.url+'/../'+self.account, self.url+'/./', self.url+'//',
               self.url+'/%2f', self.url+'/%5c', self.url+'/%252f', self.url+'/%252e%252e',
               self.url+'\\', self.url.replace('/client/', '//client/')]
        for url in bad:
            with self.subTest(url=url), self.assertRaises(self.m['Rejected']):
                self.m['approve']('GET', url, self.account, confirmed=True)

    def test_methods_and_gate(self):
        for method in ('POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'get'):
            with self.assertRaises(self.m['Rejected']):
                self.m['approve'](method, self.url, self.account, confirmed=True)
        for approval in (False, 1, 'yes'):
            with self.assertRaises(self.m['Rejected']):
                self.m['approve']('GET', self.url, self.account, confirmed=approval)

    def test_missing_malformed_unknown_bindings(self):
        for data in ({}, {'bindings': None}, {'bindings': {}}, {'bindings': [None]},
                     {'bindings': [{}]}, {'bindings': [{'name': 'X', 'type': 'unknown'}]},
                     {'bindings': [{'name': 'DB', 'type': 'd1', 'id': False}]}):
            result = json.loads(self.m['filtered_json']('settings', {'success': True, 'result': data}))
            self.assertEqual(result['status'], 'BLOCKED')

    def test_secret_fields_and_provider_errors_removed(self):
        marker = 'synthetic-sensitive-value'
        result = self.m['filtered_json']('settings', {'success': True, 'result': {'bindings': [
            {'name': 'KEY', 'type': 'secret_text', 'text': marker, 'id': marker,
             'bucket_name': marker, 'Authorization': marker, 'value': marker},
            {'name': 'ENV', 'type': 'plain_text', 'text': marker}]}, 'headers': {'Cookie': marker}})
        self.assertNotIn(marker, result)
        self.assertEqual(json.loads(result)['result']['bindings'], [{'name': 'KEY', 'type': 'secret_text'}])
        self.assertNotIn(marker, self.m['filtered_json']('account', {'success': False, 'errors': [marker]}))

    def deployment(self, items):
        return {'success': True, 'result': {'deployments': [{'id': 'synthetic', 'versions': items}]}}

    def test_traffic_multiple_active_and_invalid_allocations(self):
        valid = [{'version_id': self.v1, 'percentage': 25}, {'version_id': self.v2, 'percentage': 75}]
        result = json.loads(self.m['filtered_json']('deployments', self.deployment(valid)))
        # Structurally plausible does not establish pagination/currentness.
        self.assertEqual(result['status'], 'BLOCKED')
        invalid = [[], valid[:1], [{'version_id': self.v1, 'percentage': 50}]*2,
                   [{'version_id': self.v1, 'percentage': True}],
                   [{'version_id': self.v1, 'percentage': float('nan')}],
                   [{'version_id': self.v1, 'percentage': 101}]]
        for items in invalid:
            self.assertEqual(json.loads(self.m['filtered_json']('deployments', self.deployment(items)))['status'], 'BLOCKED')

    def test_deployments_missing_data_pagination_and_ambiguity(self):
        single = self.deployment([{'version_id': self.v1, 'percentage': 100}])
        cases = [{'success': True, 'result': {}},
                 {'success': True, 'result': {'deployments': []}},
                 {'success': True, 'result': {'deployments': [{'versions': single['result']['deployments'][0]['versions']}]}},
                 {'success': True, 'result': {'deployments': [{'id': 'x'}]}},
                 {'success': True, 'result': {'deployments': [{'id': 'x', 'versions': 'invalid'}]}},
                 {**single, 'result_info': {'page': 1, 'total_pages': 2}},
                 {**single, 'result_info': {'page': 2, 'total_pages': 1}},
                 {**single, 'result_info': 'invalid'},
                 {**single, 'result_info': {'page': 1, 'total_pages': 1}},
                 {'success': True, 'result': {'deployments': [
                     {'id': 'older', 'versions': [{'version_id': self.v1, 'percentage': 100}]},
                     {'id': 'newer', 'versions': [{'version_id': self.v2, 'percentage': 100}]}]}}]
        for envelope in cases:
            with self.subTest(envelope=envelope):
                self.assertEqual(json.loads(self.m['filtered_json']('deployments', envelope))['status'], 'BLOCKED')

    def test_traffic_no_undocumented_rounding_or_completeness(self):
        for percentage in (100, 99.9995, 99.999, 100.001, 0, True,
                           float('nan'), float('inf'), float('-inf'), -1, 101, '100', None):
            with self.subTest(percentage=percentage):
                self.assertEqual(json.loads(self.m['filtered_json']('deployments',
                    self.deployment([{'version_id': self.v1, 'percentage': percentage}])))['status'], 'BLOCKED')
        self.assertEqual(json.loads(self.m['filtered_json']('deployments', self.deployment([
            {'version_id': self.v1, 'percentage': 0}, {'version_id': self.v2, 'percentage': 100}])))['status'], 'BLOCKED')

    def test_required_metadata_and_types(self):
        bad = {'account': [{}, [], {'id': False, 'name': 'fixture'}, {'id': 'x'}],
               'd1': [{}, {'uuid': 'x', 'name': None}],
               'r2': [{}, {'name': 'bucket', 'location': False}],
               'secrets': [{}, None, [{}], [{'name': 'KEY', 'type': 'secret_key'}],
                           [{'name': False, 'type': 'secret_text'}]],
               'subdomain': [{}, {'enabled': 'true'}, {'enabled': 1},
                             {'enabled': False, 'previews_enabled': 'false'}],
               'settings': [{}, [], {'bindings': None}]}
        for kind, rows in bad.items():
            for row in rows:
                with self.subTest(kind=kind, row=row):
                    self.assertEqual(json.loads(self.m['filtered_json'](kind,
                        {'success': True, 'result': row}))['status'], 'BLOCKED')

    def version_fixture(self):
        return {'id': self.v1, 'resources': {'script_runtime': {
            'compatibility_date': '2026-05-22', 'compatibility_flags': ['nodejs_compat']}, 'bindings': []}}

    def test_version_flags_and_mandatory_fields(self):
        for flags in ('abc', None, {}, [False], [float('nan')], ['']):
            fixture = self.version_fixture()
            fixture['resources']['script_runtime']['compatibility_flags'] = flags
            self.assertEqual(json.loads(self.m['filtered_json']('version',
                {'success': True, 'result': fixture}))['status'], 'BLOCKED')
        for missing in ('id', 'resources'):
            fixture = self.version_fixture()
            del fixture[missing]
            self.assertEqual(json.loads(self.m['filtered_json']('version',
                {'success': True, 'result': fixture}))['status'], 'BLOCKED')
        for day in ('invalid', '2026-02-30', None, False):
            fixture = self.version_fixture()
            fixture['resources']['script_runtime']['compatibility_date'] = day
            self.assertEqual(json.loads(self.m['filtered_json']('version',
                {'success': True, 'result': fixture}))['status'], 'BLOCKED')

    def test_metadata_structural_positive_cases(self):
        fixtures = {'account': {'id': self.account, 'name': 'fixture'},
                    'd1': {'uuid': self.v1, 'name': 'fixture'}, 'r2': {'name': 'fixture'},
                    'secrets': [], 'settings': {'bindings': []},
                    'subdomain': {'enabled': False, 'previews_enabled': True},
                    'version': self.version_fixture()}
        for kind, data in fixtures.items():
            self.assertEqual(json.loads(self.m['filtered_json'](kind,
                {'success': True, 'result': data}))['status'], 'FILTERED')

    def test_duplicate_approved_versions_and_binding_names(self):
        with self.assertRaises(self.m['Rejected']):
            self.m['approve']('GET', self.url, self.account,
                              active_versions=(self.v1, self.v1), confirmed=True)
        for rows in ([{'name': 'KEY', 'type': 'secret_text'}]*2,
                     [{'name': ' ', 'type': 'secret_text'}],
                     [{'name': 'KEY', 'type': 'secret_key'}]):
            self.assertEqual(json.loads(self.m['filtered_json']('settings',
                {'success': True, 'result': {'bindings': rows}}))['status'], 'BLOCKED')

    @unittest.skip('BLOCKED: no network transport; contract only, automatic redirect handling unverified')
    def test_future_transport_redirect_contract(self):
        # Future injected offline sender returns 301/302/303/307/308 with
        # absolute/relative Location, including same-origin approved paths.
        # Transport must send once with follow_redirects=False, return a fixed
        # rejection code, never dispatch Location, forward credentials, log
        # headers/body, or feed the redirect body to the metadata parser.
        # Re-run URL guard before every future independently approved request.
        pass


if __name__ == '__main__':
    unittest.main()
