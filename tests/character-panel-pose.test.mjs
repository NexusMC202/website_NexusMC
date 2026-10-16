import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {createPanelPose} from '../app/platform/character-panel-pose.ts';
function fixture(){
 const b=fs.readFileSync(new URL('../public/models/nexus-character.glb',import.meta.url)),json=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
 const nodes=json.nodes.map(n=>{const node=new T.Object3D();node.name=n.name;if(n.translation)node.position.fromArray(n.translation);if(n.rotation)node.quaternion.fromArray(n.rotation);return node});
 json.nodes.forEach((n,i)=>n.children?.forEach(child=>nodes[i].add(nodes[child])));nodes[23].rotation.y=-.18;
 return {nodes,pose:createPanelPose(T,nodes[21],nodes[6],nodes[15],nodes[18])};
}
test('authored rigid hands meet the search surface across desktop and mobile cameras',()=>{
 for(const [width,top,height,surfaceTop] of [[547.2,144,540,540],[729.6,172.8,648,648],[819.2,230.4,864,864],[262.5,261.64,329.16,531.72],[486.4,115.2,432,432]]){
  const {nodes,pose}=fixture(),camera=new T.PerspectiveCamera(32,width/height,.1,30);camera.position.set(0,1.4,3.6);camera.lookAt(0,1.35,0);camera.updateMatrixWorld();
  pose.fit(camera,{top,height},surfaceTop);nodes[21].quaternion.copy(pose.bodyBase);nodes[21].position.copy(pose.bodyPosition);
  pose.updateArms(0,0,false,false,1/60,true);
  for(const contact of pose.contactErrors(camera,{top,height},surfaceTop))assert.ok(Math.abs(contact.errorPx)<1.1,JSON.stringify({width,top,height,surfaceTop,bodyY:pose.bodyPosition.y,...contact}));
  for(const arm of pose.arms){assert.deepEqual(arm.joint.scale.toArray(),[1,1,1]);assert.ok(Math.abs(arm.joint.quaternion.length()-1)<1e-7)}
 }
});
test('arm micro-motion is rest-relative and does not accumulate rotation',()=>{
 const {pose}=fixture();pose.updateArms(.5,.7,false,false,1/60,false);
 const initial=pose.arms.map(arm=>({q:arm.joint.quaternion.clone(),p:arm.joint.position.clone()}));
 for(let i=0;i<10000;i++)pose.updateArms(.5,.7,false,false,1/60,false);
 pose.arms.forEach((arm,i)=>{assert.ok(arm.joint.quaternion.angleTo(initial[i].q)<1e-7);assert.ok(arm.joint.position.distanceTo(initial[i].p)<1e-10)});
});
test('breathing and rare shoulder shifts retain contact without stretching',()=>{
 const {nodes,pose}=fixture(),camera=new T.PerspectiveCamera(32,729.6/648,.1,30);camera.position.set(0,1.4,3.6);camera.lookAt(0,1.35,0);camera.updateMatrixWorld();
 const rect={top:172.8,height:648},surface=648;pose.fit(camera,rect,surface);
 const offset=new T.Quaternion(),euler=new T.Euler();
 for(let i=0;i<1500;i++){
  const phase=i/60*2*Math.PI/2.75,breath=Math.sin(phase),shift=Math.sin(i/60*Math.PI/9)**2;
  nodes[21].quaternion.copy(pose.bodyBase).multiply(offset.setFromEuler(euler.set(breath*.003,shift*.002,shift*.004)));
  nodes[21].position.copy(pose.bodyPosition);nodes[21].position.y+=breath*.0015;nodes[21].position.x+=shift*.003;
  pose.updateArms(breath,phase,i%600<300,false,1/60,false);
  for(const contact of pose.contactErrors(camera,rect,surface))assert.ok(Math.abs(contact.errorPx)<2.5,JSON.stringify(contact));
 }
});
