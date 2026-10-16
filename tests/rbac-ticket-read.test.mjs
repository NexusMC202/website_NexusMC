import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

test('actual Worker/auth/D1 own-ticket read boundary and live denial changes', async () => {
  const bundle = await build({ stdin: { contents: `
    import {ensureAuthTables} from './db/auth';
    import {supportHTTP} from './db/support/http';
    export default {async fetch(r){if(new URL(r.url).pathname==='/bootstrap'){
      await ensureAuthTables();return new Response('ok');}return supportHTTP(r);}};
  `, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm',
    platform: 'browser', external: ['cloudflare:workers', 'node:*'] });
  let outbound = 0;
  const mf = new Miniflare({ modules: true, script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'], d1Databases: ['DB'],
    bindings: { NEXUS_SUPPORT_ENABLED: 'true', PASSWORD_PEPPER: 'local-fixture-only',
      SUPPORT_BRIDGE_KEY:'offline-only-bridge-fixture-key-123456789', SUPPORT_BOT_ID:'1', SUPPORT_CHAT_ID:'-100123', SUPPORT_TOPIC_ID:'42' },
    outboundService: () => { outbound++; throw Error('External request prohibited'); } });
  try {
    await mf.dispatchFetch('https://fixture.invalid/bootstrap');
    const db = await mf.getD1Database('DB');
    for (const file of ['0018_account_foundation.sql', '0019_deferred_game_profile.sql', '0021_nexus_support.sql', '0022_rbac_read_boundary.sql']) {
      for (const sql of (await readFile('drizzle/' + file, 'utf8')).replace(/--[^\n]*/g, '').split(';').filter(s => s.trim())) await db.prepare(sql).run();
    }
    const now = Date.now();
    for (const id of ['alice', 'bob']) {
      await db.prepare("INSERT INTO users(id,email,minecraft_nick,password_hash,password_salt,created_at,status) VALUES(?,?,'','fixture','fixture',?,'active')").bind(id,id+'@example.invalid',now).run();
      await db.prepare('INSERT INTO launcher_sessions VALUES(?,?,?,?,?)')
        .bind(createHash('sha256').update(id).digest('hex'),id,now+600000,now,now).run();
    }
    const call = (path, who='alice', method='GET', body, extra={}) => mf.dispatchFetch('https://fixture.invalid/api/v1/support/'+path,
      {method,headers:{Authorization:'Bearer '+who,'Content-Type':'application/json','Idempotency-Key':'fixture-ticket-123',...extra},body:body&&JSON.stringify(body)});
    const created=await call('tickets','alice','POST',{subject:'Local',text:'Help'});
    assert.equal(created.status,201);const ticket=await created.json();
    const duplicate=await call('tickets','alice','POST',{subject:'Local',text:'Help'});
    assert.equal(duplicate.status,201);assert.equal((await duplicate.json()).id,ticket.id);
    assert.equal((await call('tickets','alice','POST',{subject:'Different',text:'Help'})).status,409);
    assert.equal((await call('tickets','alice','POST',{subject:'Local',text:'Help',owner_id:'bob'})).status,422);
    assert.equal((await call('tickets')).status,200);
    assert.equal((await call(`tickets/${ticket.id}/messages`)).status,200);
    await db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?)').bind('fixture-cookie','alice',2,now+600000,now).run();
    assert.equal((await mf.dispatchFetch('https://fixture.invalid/api/v1/support/tickets',
      {headers:{Cookie:'nexus_session=fixture-cookie'}})).status,200);
    assert.equal((await call('tickets','alice','GET',undefined,{Cookie:'nexus_session=fixture-cookie'})).status,400);
    assert.equal((await call(`tickets/${ticket.id}/messages`,'bob')).status,404);
    assert.equal((await call(`tickets/${ticket.id}/messages`,'bob','POST',{text:'Foreign'})).status,404);
    assert.equal((await call(`tickets/${ticket.id}/close`,'bob','POST',{version:1})).status,404);
    // Invalid preconditions never change persisted ticket/message/outbox state.
    const state=async()=>Promise.all(['nexus_support_tickets','nexus_support_messages','nexus_support_outbox'].map(table=>db.prepare(`SELECT * FROM ${table} ORDER BY id`).all().then(r=>r.results)));
    const untouched=await state();
    for(const suffix of ['messages','close','reopen'])for(const version of [undefined,null,0,-1,1.5,'1',true,Number.MAX_SAFE_INTEGER+1]){
      const response=await call(`tickets/${ticket.id}/${suffix}`,'alice','POST',suffix==='messages'?{text:'Invalid',version}:{version});
      assert.equal(response.status,428,`${suffix}: ${String(version)}`);
      assert.deepEqual(await state(),untouched);
    }
    const replies=await Promise.all([1,2].map(()=>call(`tickets/${ticket.id}/messages`,'alice','POST',{text:'Same message',version:1})));
    assert.deepEqual(replies.map(r=>r.status),[201,201]);
    const history=await (await call(`tickets/${ticket.id}/messages`)).json();
    assert.equal(history.messages.length,2);
    assert.equal(history.ticket.version,2);
    const closes=await Promise.all([1,2].map(()=>call(`tickets/${ticket.id}/close`,'alice','POST',{version:2})));
    assert.deepEqual(closes.map(r=>r.status).sort(),[200,409]);
    assert.equal((await call(`tickets/${ticket.id}/close`,'alice','POST',{version:2})).status,409);
    assert.equal((await call(`tickets/${ticket.id}/reopen`,'alice','POST',{version:2})).status,409);
    assert.equal((await call(`tickets/${ticket.id}/reopen`,'alice','POST',{version:3})).status,200);
    const versioned=await Promise.all([1,2].map(i=>call(`tickets/${ticket.id}/messages`,'alice','POST',
      {text:'Versioned '+i,version:4},{'Idempotency-Key':'versioned-reply-'+i})));
    assert.deepEqual(versioned.map(r=>r.status).sort(),[201,409]);
    const winner=versioned.findIndex(r=>r.status===201)+1;
    assert.equal((await call(`tickets/${ticket.id}/messages`,'alice','POST',{text:'Versioned '+winner,version:4},
      {'Idempotency-Key':'versioned-reply-'+winner})).status,201);
    const snapshot=await (await call(`tickets/${ticket.id}/messages`)).json();
    assert.equal(snapshot.messages.length,3);assert.equal(snapshot.ticket.version,5);
    const beforeConflict=(await db.prepare('SELECT count(*) AS n FROM nexus_support_outbox').first()).n;
    assert.equal((await call(`tickets/${ticket.id}/messages`,'alice','POST',{text:'Stale',version:4},
      {'Idempotency-Key':'versioned-stale-request'})).status,409);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_support_outbox').first()).n,beforeConflict);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_support_messages').first()).n,3);
    await db.prepare("INSERT INTO nexus_rbac_denies VALUES('reply-deny','alice','NEXUS','ticket.reply',NULL,?,NULL)").bind(now+600000).run();
    assert.equal((await call(`tickets/${ticket.id}/messages`,'alice','POST',{text:'Denied'})).status,403);
    assert.equal((await call(`tickets/${ticket.id}/messages`)).status,200);
    await db.prepare("UPDATE nexus_rbac_denies SET revoked_at=? WHERE id='reply-deny'").bind(now).run();
    await db.prepare("INSERT INTO nexus_rbac_denies VALUES('version-deny','alice','NEXUS','ticket.version.check',NULL,?,NULL)").bind(now+600000).run();
    assert.equal((await call(`tickets/${ticket.id}/close`,'alice','POST',{version:4})).status,403);
    await db.prepare("UPDATE nexus_rbac_denies SET revoked_at=? WHERE id='version-deny'").bind(now).run();
    assert.equal((await call('tickets','invalid', 'GET',undefined,{'X-Role':'Owner'})).status,401);
    await db.prepare("UPDATE users SET is_admin=1 WHERE id='alice'").run();
    // Staff assignment/MFA/agreement/Owner checks are unavailable: no staff
    // operation is enabled, even for legacy admin or direct fixture assignment.
    for (const role of [null,'Moderator','Owner']) {
      if(role)await db.prepare("INSERT INTO nexus_rbac_role_assignments VALUES(?,'alice','NEXUS',?,?,NULL)").bind('staff-'+role,role,now+600000).run();
      assert.equal((await call('staff','alice','POST',{userId:'bob',telegramId:'99',canReply:true,canManage:true})).status,403);
      if(role)await db.prepare('UPDATE nexus_rbac_role_assignments SET revoked_at=? WHERE id=?').bind(now,'staff-'+role).run();
    }
    assert.equal((await call('staff','alice','POST',{})).status,403);
    await db.prepare("UPDATE nexus_rbac_role_assignments SET revoked_at=NULL,expires_at=0 WHERE id='staff-Owner'").run();
    assert.equal((await call('staff','alice','POST',{})).status,403);
    const bridgeHeaders={Authorization:'Bearer offline-only-bridge-fixture-key-123456789'};
    await db.prepare("INSERT INTO nexus_support_staff VALUES('bob','99',1,1,'alice',?)").bind(now).run();
    assert.equal((await call('bridge/events','alice','POST',{eventId:'staff-event-fixture',actorId:'99',chatId:'-100123',topicId:'42',replyToMessageId:'1',text:'Must not send'},bridgeHeaders)).status,403);
    assert.equal((await call('bridge/events','alice','POST',{}, {Authorization:'Bearer wrong-key'})).status,401);
    assert.equal((await call(`bridge/tasks/${ticket.id}/reconcile`,'alice','POST',{eventId:'resolve-event-fixture',actorId:'99',outcome:'retry'},bridgeHeaders)).status,403);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_support_staff').first()).n,1);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_support_events').first()).n,0);
    assert.ok((await db.prepare("SELECT count(*) AS n FROM nexus_support_audit WHERE action='rbac_staff_denied'").first()).n>=5);
    assert.ok((await db.prepare("SELECT count(*) AS n FROM nexus_support_audit WHERE action='rbac_permission_denied'").first()).n>=4);
    assert.equal((await db.prepare("SELECT count(*) AS n FROM nexus_support_audit WHERE action='message'").first()).n,2);
    assert.equal((await db.prepare("SELECT count(*) AS n FROM nexus_support_audit WHERE action='close'").first()).n,1);
    assert.equal((await db.prepare("SELECT count(*) AS n FROM nexus_support_audit WHERE action='reopen'").first()).n,1);
    await db.prepare("INSERT INTO nexus_rbac_denies VALUES('deny','alice','NEXUS','ticket.read.own',NULL,?,NULL)").bind(now+600000).run();
    assert.equal((await call('tickets')).status,403);
    assert.equal((await call(`tickets/${ticket.id}/messages`)).status,403);
    await db.prepare("UPDATE nexus_rbac_denies SET revoked_at=? WHERE id='deny'").bind(now).run();
    assert.equal((await call('tickets')).status,200);
    await db.prepare("INSERT INTO nexus_rbac_denies VALUES('resource-deny','alice','NEXUS','ticket.read.own',?,?,NULL)").bind(ticket.id,now+600000).run();
    assert.equal((await call('tickets')).status,403);
    assert.equal((await call(`tickets/${ticket.id}/messages`)).status,403);
    await db.prepare("UPDATE nexus_rbac_denies SET expires_at=0 WHERE id='resource-deny'").run();
    assert.equal((await call('tickets')).status,200);
    await db.prepare("INSERT INTO nexus_rbac_role_assignments VALUES('wrong-project','alice','Gearmorph','Owner',?,NULL)").bind(now+600000).run();
    assert.equal((await call(`tickets/${ticket.id}/messages`,'bob', 'GET',undefined,{'X-Role':'Owner'})).status,404);
    await db.prepare("INSERT INTO nexus_rbac_role_assignments VALUES('staff','alice','NEXUS','Moderator',?,NULL)").bind(now+600000).run();
    assert.equal((await call('tickets')).status,403);
    await db.prepare("UPDATE nexus_rbac_role_assignments SET revoked_at=? WHERE id='staff'").bind(now).run();
    assert.equal((await call('tickets')).status,200);
    await db.prepare("INSERT INTO nexus_rbac_role_assignments VALUES('unknown','alice','NEXUS','UnrecognizedRole',?,NULL)").bind(now+600000).run();
    assert.equal((await call('tickets')).status,403);
    await db.prepare("UPDATE nexus_rbac_role_assignments SET expires_at=0 WHERE id='unknown'").run();
    await db.prepare("UPDATE users SET status='disabled' WHERE id='alice'").run();
    assert.equal((await call('tickets')).status,401);
    await db.prepare("UPDATE users SET status='active' WHERE id='alice'").run();
    const beforeOutage=(await db.prepare('SELECT count(*) AS n FROM nexus_support_messages').first()).n;
    await db.prepare('DROP TABLE nexus_support_audit').run();
    assert.equal((await call('staff','alice','POST',{userId:'alice'})).status,503);
    assert.equal((await call('bridge/events','alice','POST',{eventId:'audit-outage-fixture'},bridgeHeaders)).status,503);
    assert.equal((await call(`tickets/${ticket.id}/messages`,'alice','POST',{text:'Audit must exist',version:5}, {'Idempotency-Key':'audit-outage-message'})).status,503);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_support_messages').first()).n,beforeOutage);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_support_events').first()).n,0);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM nexus_support_staff').first()).n,1);
    await db.prepare('DROP TABLE nexus_rbac_denies').run();
    const unavailable=await call('tickets');assert.equal(unavailable.status,503);
    assert.equal((await unavailable.json()).code,'SUPPORT_STORAGE_UNAVAILABLE');
    await db.prepare("UPDATE launcher_sessions SET expires_at=0 WHERE user_id='alice'").run();
    assert.equal((await call('tickets')).status,401);
    assert.equal((await call(`tickets/${ticket.id}/messages`,'alice','POST',{text:'Expired session'})).status,401);
    assert.equal(outbound,0);
  } finally { await mf.dispose(); }
});
