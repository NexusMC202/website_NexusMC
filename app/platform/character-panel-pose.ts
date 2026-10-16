import type {Object3D,PerspectiveCamera} from 'three';
type Three=typeof import('three');
export function createPanelPose(T:Three,body:Object3D,head:Object3D,left:Object3D|undefined,right:Object3D|undefined){
 const bodyBase=body.quaternion.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(.08,-.012,.012)));
 const headBase=head.quaternion.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(-.06,0,-.009)));
 const authoredBodyPosition=body.position.clone(),bodyPosition=body.position.clone(),headPosition=head.position.clone();
 const rotation=new T.Quaternion(),euler=new T.Euler(),point=new T.Vector3(),savedBody=new T.Quaternion(),savedPosition=new T.Vector3();
 const arms=[left,right].filter((joint):joint is Object3D=>Boolean(joint)).map((joint,index)=>({joint,rest:joint.quaternion.clone(),position:joint.position.clone(),pitch:-.8,roll:index===0?.045:-.03,yaw:index===0?.015:-.02,derivative:100,error:0}));
 let panelOffset=0;
 function armPose(arm:typeof arms[number],pitch:number){rotation.setFromEuler(euler.set(pitch,arm.yaw,arm.roll));arm.joint.quaternion.copy(arm.rest).multiply(rotation)}
 function endY(arm:typeof arms[number],camera:PerspectiveCamera,top:number,height:number){let bottom=-Infinity;arm.joint.updateWorldMatrix(true,false);for(const x of [-.09375,.09375])for(const z of [-.125,.125]){point.set(x,.75,z);arm.joint.localToWorld(point);point.project(camera);bottom=Math.max(bottom,top+(1-point.y)*height/2)}return bottom}
 return {bodyBase,headBase,bodyPosition,headPosition,arms,
  fit(camera:PerspectiveCamera,rect:{top:number;height:number},surfaceTop:number){
   savedBody.copy(body.quaternion);savedPosition.copy(body.position);body.quaternion.copy(bodyBase);bodyPosition.copy(authoredBodyPosition);body.position.copy(bodyPosition);
   // If the compact camera puts the surface below reach, lower the complete rigid rig; never stretch limbs.
   for(const arm of arms){arm.joint.position.copy(arm.position);arm.joint.position.y-=arm===arms[0]?.012:.018;armPose(arm,-.75)}
   const minimumReach=()=>Math.min(...arms.map(arm=>endY(arm,camera,rect.top,rect.height)));
   if(arms.length&&minimumReach()<surfaceTop-.75){let low=-.25,high=0;for(let i=0;i<16;i++){const shift=(low+high)/2;body.position.y=authoredBodyPosition.y+shift;if(minimumReach()>surfaceTop-.75)low=shift;else high=shift}bodyPosition.y=authoredBodyPosition.y+(low+high)/2;body.position.copy(bodyPosition)}
   for(const arm of arms){arm.joint.position.copy(arm.position);arm.joint.position.y-=arm===arms[0]?.012:.018;let low=-1.35,high=-.65;
    for(let i=0;i<16;i++){const pitch=(low+high)/2;armPose(arm,pitch);if(endY(arm,camera,rect.top,rect.height)>surfaceTop-.75)high=pitch;else low=pitch}
    arm.pitch=(low+high)/2;armPose(arm,arm.pitch);const y=endY(arm,camera,rect.top,rect.height);arm.error=y-surfaceTop;armPose(arm,arm.pitch+.01);arm.derivative=(endY(arm,camera,rect.top,rect.height)-y)/.01;armPose(arm,arm.pitch);
   }
   body.quaternion.copy(savedBody);body.position.copy(savedPosition);
  },
  updateArms(breathing:number,phase:number,hovered:boolean,focused:boolean,dt:number,quiet:boolean){
   panelOffset+=((hovered&&!focused?-2:0)-panelOffset)*(1-Math.exp(-dt*12));
   for(let index=0;index<arms.length;index++){const arm=arms[index];arm.joint.position.copy(arm.position);arm.joint.position.y-=index===0?.012:.018;const micro=quiet?0:Math.sin(phase+(index===0?.35:1.1))*.0007;
    arm.joint.position.y+=micro;
    armPose(arm,arm.pitch+panelOffset/(Math.abs(arm.derivative)>10?arm.derivative:100)+(quiet?0:breathing*.0015+micro*.8));
   }
  },
  contactErrors(camera:PerspectiveCamera,rect:{top:number;height:number},surfaceTop:number){return arms.map(arm=>({joint:arm.joint.name,pitch:arm.pitch,errorPx:endY(arm,camera,rect.top,rect.height)-(surfaceTop+panelOffset)}))},
 };
}
