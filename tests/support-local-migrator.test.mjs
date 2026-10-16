import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';

test('Wrangler migrator applies 0021 only to fresh local D1; repeat is a no-op',{timeout:90000},async()=>{
 const directory=await mkdtemp(join(tmpdir(),'nexus-support-migrator-'));
 const cli=resolve('node_modules/wrangler/bin/wrangler.js');
 const config=join(directory,'wrangler.jsonc'),persist=join(directory,'storage');
 const run=args=>new Promise((resolve,reject)=>{
  assert.ok(args.includes('--local'));assert.ok(!args.includes('--remote'));
  const child=spawn(process.execPath,[cli,...args,'--config',config,'--persist-to',persist],{cwd:directory,
   env:{SYSTEMROOT:process.env.SYSTEMROOT,PATH:process.env.PATH,USERPROFILE:directory,APPDATA:directory,LOCALAPPDATA:directory,CI:'true',WRANGLER_SEND_METRICS:'false',WRANGLER_WRITE_LOGS:'false',CLOUDFLARE_API_TOKEN:'local-fixture-not-a-real-token'}});
  let output='';child.stdout.on('data',s=>output+=s);child.stderr.on('data',s=>output+=s);
  child.on('error',reject);child.on('exit',code=>code===0?resolve(output):reject(new Error('Local migrator failed: '+output)));
 });
 try{
  await mkdir(join(directory,'migrations'));
  await writeFile(config,JSON.stringify({name:'nexus-support-local-only',compatibility_date:'2026-05-22',d1_databases:[{binding:'DB',database_name:'nexus-support-local-only',database_id:'00000000-0000-4000-8000-000000000021',migrations_dir:'migrations'}]}));
  await writeFile(join(directory,'migrations','0021_nexus_support.sql'),await readFile('drizzle/0021_nexus_support.sql'));
  await run(['d1','execute','DB','--local','--command',"CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES ('fixture-user');"]);
  await run(['d1','migrations','apply','DB','--local']);
  const repeat=await run(['d1','migrations','apply','DB','--local']);
  assert.match(repeat,/No migrations to apply/i);
  const rows=JSON.parse(await run(['d1','execute','DB','--local','--json','--command',"SELECT count(*) AS n FROM d1_migrations WHERE name='0021_nexus_support.sql';"]));
  assert.equal(rows[0].results[0].n,1);
  const users=JSON.parse(await run(['d1','execute','DB','--local','--json','--command','SELECT * FROM users;']));
  assert.deepEqual(users[0].results,[{id:'fixture-user'}]);
 }finally{await rm(directory,{recursive:true,force:true});}
});
