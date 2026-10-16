import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSearchLetters,searchGraphemes} from '../app/platform/search-letters.ts';
test('append and middle replacement preserve existing glyph identities',()=>{
 let id=0;const next=()=>++id;
 const first=reconcileSearchLetters([],'abc',next,true);
 const appended=reconcileSearchLetters(first,'abcd',next,true);
 assert.deepEqual(appended.slice(0,3),first);
 const replaced=reconcileSearchLetters(appended,'aXd',next,true);
 assert.equal(replaced[0].id,first[0].id);assert.equal(replaced[2].id,appended[3].id);assert.equal(replaced[1].text,'X');
 assert.equal(replaced[1].enter,true);
 assert.deepEqual(reconcileSearchLetters(replaced,'',next,false),[]);
});
test('graphemes preserve emoji, combining accents and silent bulk inserts',()=>{
 assert.deepEqual(searchGraphemes('a👨‍👩‍👧‍👦e\u0301'),['a','👨‍👩‍👧‍👦','e\u0301']);
 let id=0;const next=()=>++id;
 assert.ok(reconcileSearchLetters([],'длинная вставка',next,true).every(letter=>!letter.enter));
 assert.ok(reconcileSearchLetters([],'abc',next,false).every(letter=>!letter.enter));
 const original=reconcileSearchLetters([],'abc',next,false);
 const deleted=reconcileSearchLetters(original,'ac',next,false);
 assert.deepEqual(deleted,[original[0],original[2]]);
});
