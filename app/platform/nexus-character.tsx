'use client';
import {useEffect,useRef,useState} from 'react';

import {createPanelPose} from './character-panel-pose';
import {reducedMotionRequested} from './motion-preference';
const dampFactor=(dt:number,rate:number)=>1-Math.exp(-Math.max(0,Math.min(dt,.1))*rate);
import type {Object3D,Quaternion,WebGLRenderer,Mesh,MeshStandardMaterial,Texture,SkinnedMesh} from 'three';

/** The supplied rig is kept intact; all motion is relative to its authored pose. */
export function NexusCharacter({focused,hovered,query}:{focused:boolean;hovered:boolean;query:string}){
 const host=useRef<HTMLDivElement>(null),interaction=useRef({focused,hovered,query});
 const [ready,setReady]=useState(false);
 useEffect(()=>{interaction.current={focused,hovered,query}},[focused,hovered,query]);
 useEffect(()=>{
  const container=host.current;if(!container)return;
  const abort=new AbortController(),motion=matchMedia('(prefers-reduced-motion: reduce)'),touch=matchMedia('(pointer: coarse)');
  const emulateTouch=process.env.NODE_ENV!=='production'&&new URLSearchParams(location.search).get('character-input')==='touch';
  const coarseInput=()=>touch.matches||emulateTouch;
  const debugMotion=process.env.NODE_ENV!=='production'&&new URLSearchParams(location.search).get('character-motion')==='debug';
  let disposed=false,frame=0,renderer:WebGLRenderer|undefined,cleanup=()=>{};
  async function mount(){
   if(process.env.NODE_ENV!=="production"&&new URLSearchParams(location.search).get("webgl")==="off")return;
   const [T,{GLTFLoader}]=await Promise.all([import('three'),import('three/examples/jsm/loaders/GLTFLoader.js')]);
   if(disposed)return;
   const scene=new T.Scene();
   try{renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'})}catch{return}
   renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;renderer.setPixelRatio(Math.min(devicePixelRatio,coarseInput()?1:1.5));
   container!.appendChild(renderer.domElement);
   let contextLost=false;
   const lost=(event:Event)=>{event.preventDefault();contextLost=true;setReady(false);cancelAnimationFrame(frame)};
   const restored=()=>{contextLost=false;setReady(Boolean(rig));resize();preference()};
   renderer.domElement.addEventListener('webglcontextrestored',restored);renderer.domElement.addEventListener("webglcontextlost",lost);
   const camera=new T.PerspectiveCamera(32,1,.1,30);camera.position.set(0,1.4,3.6);camera.lookAt(0,1.35,0);
   scene.add(new T.HemisphereLight(0xe6f3ff,0xb2b8b9,2.4));
   const key=new T.DirectionalLight(0xfff7ea,3.1);key.position.set(-3,5,5);scene.add(key);
   const fill=new T.DirectionalLight(0xd8edff,1.3);fill.position.set(4,2,-2);scene.add(fill);
   const resources=new Set<{dispose:()=>void}>();
   function release(...roots:Object3D[]){roots.forEach(root=>root.traverse(object=>{if((object as Mesh).isMesh){const mesh=object as Mesh;resources.add(mesh.geometry);for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){resources.add(material);for(const value of Object.values(material))if((value as Texture)?.isTexture)resources.add(value as Texture)}}}));resources.forEach(resource=>{const texture=resource as Texture;if(texture.isTexture&&typeof texture.image?.close==="function")texture.image.close();resource.dispose()});resources.clear()}
   let model:Object3D|undefined,rig:Object3D|undefined,head:Object3D|undefined,body:Object3D|undefined,headRest:Quaternion|undefined,bodyRest:Quaternion|undefined;
   let visible=true,last=performance.now(),lastRender=0,measuredAt=performance.now(),renderCount=0;
   const cursor={x:0,y:0,inside:true};
   let testHeld=false,testStarted=Infinity,searchWeight=0;
   let panelPose:ReturnType<typeof createPanelPose>|undefined;
   const panelRect={top:0,height:1},surface={top:0};
   let shiftStart=7,shiftDirection=1;
   let idleSeconds=0,breathPhase=0,breathSpeed=1,breathSpeedTarget=1,nextVariation=6,variationSeed=173;
   let bodyRestPosition:import('three').Vector3|undefined,headRestPosition:import('three').Vector3|undefined;
   const searchLook=new T.Vector2(),gazeOrigin=new T.Vector3(),searchWorld=new T.Vector3(),localDirection=new T.Vector3(),lookTarget=new T.Vector2();
   const parentRotation=new T.Quaternion(),restInverse=new T.Quaternion(),raycaster=new T.Raycaster(),searchNdc=new T.Vector2();
   const targetPlane=new T.Plane(new T.Vector3(0,0,1),-1.5);
   const offset=new T.Quaternion(),lookRotation=new T.Quaternion(),idleRotation=new T.Quaternion(),euler=new T.Euler();
   function render(time:number){
    if(disposed||contextLost)return;
    const dt=Math.max(0,Math.min((time-last)/1000,.1));last=time;
    if(rig&&head&&body&&headRest&&bodyRest){
     const state=interaction.current,quiet=reducedMotionRequested(),tracking=!quiet&&!coarseInput();
     // Cursor is a weak direction cue. Search focus stays authoritative, even after pointer leave.
     const searching=cursor.inside&&(state.focused||state.hovered);
     const gx=tracking&&cursor.inside?cursor.x:0,gy=tracking&&cursor.inside?cursor.y:0;
     lookTarget.set(gx*(debugMotion?T.MathUtils.degToRad(10):.25),gy*(debugMotion?T.MathUtils.degToRad(6):.09));
     searchWeight+=(Number(tracking&&searching)-searchWeight)*dampFactor(dt,9);
     if(tracking&&searchWeight>.0001){
      head.getWorldPosition(gazeOrigin);
      head.parent?.getWorldQuaternion(parentRotation);
      localDirection.copy(searchWorld).sub(gazeOrigin).applyQuaternion(parentRotation.invert()).applyQuaternion(restInverse).normalize();
      searchLook.set(T.MathUtils.clamp(Math.atan2(localDirection.x,localDirection.z)*.2,-T.MathUtils.degToRad(3.5),T.MathUtils.degToRad(3.5)),T.MathUtils.clamp(-Math.atan2(localDirection.y,Math.hypot(localDirection.x,localDirection.z))*.2,-T.MathUtils.degToRad(1.75),T.MathUtils.degToRad(1.75)));
     }
     lookTarget.lerp(searchLook,searchWeight);
     const testElapsed=time-testStarted,testActive=Number.isFinite(testElapsed)&&testElapsed>=0&&testElapsed<2000;
     if(!quiet&&process.env.NODE_ENV!=='production'&&(testHeld||testActive))lookTarget.set(testHeld?T.MathUtils.degToRad(12):-Math.sin(testElapsed/2000*Math.PI*2)*T.MathUtils.degToRad(12),0);
     // Independent look layer: interpolate only this offset, never the previous final pose.
     euler.set(quiet?0:lookTarget.y,quiet?0:lookTarget.x,0);offset.setFromEuler(euler);
     if(quiet)lookRotation.identity();else lookRotation.slerp(offset,dampFactor(dt,testHeld||testActive?12:cursor.inside?10:9));
     if(!quiet&&visible&&!document.hidden){
      idleSeconds+=dt;
      if(idleSeconds>=nextVariation){variationSeed=(variationSeed*1664525+1013904223)>>>0;breathSpeedTarget=.96+(variationSeed/4294967296)*.08;nextVariation=idleSeconds+4+(variationSeed/4294967296)*4}
      breathSpeed+=(breathSpeedTarget-breathSpeed)*dampFactor(dt,.6);
      breathPhase=(breathPhase+dt*(Math.PI*2/2.75)*breathSpeed)%(Math.PI*2);
     }
     const breathing=quiet?0:Math.sin(breathPhase);
     const breathHeight=breathing*(debugMotion?.015:.0015);
     if(idleSeconds>shiftStart+3){shiftStart=idleSeconds+5+(variationSeed/4294967296)*4;shiftDirection=-shiftDirection}
     const shift=quiet||idleSeconds<shiftStart?0:Math.sin(Math.PI*(idleSeconds-shiftStart)/3)**2*shiftDirection;
     // Authored rest × idle × look. Positions also restart from rest every frame.
     euler.set(-breathing*(debugMotion?.003:.001125),0,-shift*.001);idleRotation.setFromEuler(euler);
     head.quaternion.copy(panelPose?.headBase??headRest).multiply(idleRotation).multiply(lookRotation);
     euler.set(breathing*(debugMotion?.006:.003),shift*.002,shift*.004);idleRotation.setFromEuler(euler);
     body.quaternion.copy(panelPose?.bodyBase??bodyRest).multiply(idleRotation);
     if(bodyRestPosition)body.position.copy(panelPose?.bodyPosition??bodyRestPosition).addScaledVector(T.Object3D.DEFAULT_UP,breathHeight);
     if(headRestPosition){head.position.copy(headRestPosition);head.position.y-=breathHeight*.3}
     if(bodyRestPosition)body.position.x=(panelPose?.bodyPosition.x??bodyRestPosition.x)+shift*.003;
     panelPose?.updateArms(breathing,breathPhase,state.hovered,state.focused,dt,quiet);
     rig.position.y=0;
    }
    if(visible&&!document.hidden&&(!coarseInput()||time-lastRender>32)){renderer?.render(scene,camera);lastRender=time;renderCount++;if(process.env.NODE_ENV!=="production"&&renderer&&time-measuredAt>=1000){renderer.domElement.dataset.fps=String(Math.round(renderCount*1000/(time-measuredAt)));renderer.domElement.dataset.headYaw=String(head?.rotation.y.toFixed(3));renderer.domElement.dataset.headPitch=String(head?.rotation.x.toFixed(3));renderer.domElement.dataset.bodyY=String(body?.position.y.toFixed(5));renderer.domElement.dataset.headY=String(head?.position.y.toFixed(5));renderer.domElement.dataset.lookYaw=String(euler.setFromQuaternion(lookRotation).y.toFixed(4));renderer.domElement.dataset.handContact=JSON.stringify(panelPose?.contactErrors(camera,panelRect,surface.top));measuredAt=time;renderCount=0}}
    if(!reducedMotionRequested())frame=requestAnimationFrame(render);
   }
   function resize(){if(!renderer)return;const rect=container!.getBoundingClientRect(),{width,height}=rect;if(!width||!height)return;renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();
    const input=document.querySelector<HTMLInputElement>('#nexus-search');
    if(head&&input){const field=input.getBoundingClientRect(),panel=input.closest('.nx-gateway-field')!.getBoundingClientRect();panelRect.top=rect.top;panelRect.height=height;surface.top=panel.top+(interaction.current.hovered&&!interaction.current.focused?2:0);panelPose?.fit(camera,panelRect,surface.top);container!.style.setProperty('--nx-character-surface',`${Math.max(50,Math.min(98,(surface.top-rect.top)/height*100))}%`);searchNdc.set(((field.left+field.width/2-rect.left)/width)*2-1,1-((field.top+field.height/2-rect.top)/height)*2);camera.updateMatrixWorld();raycaster.setFromCamera(searchNdc,camera);raycaster.ray.intersectPlane(targetPlane,searchWorld)}
    renderer.render(scene,camera)}
   function pointer(event:PointerEvent){if(coarseInput()||event.pointerType==='touch'||reducedMotionRequested())return;cursor.inside=true;cursor.x=Math.max(-1,Math.min(1,(event.clientX/innerWidth-.5)*2));cursor.y=Math.max(-1,Math.min(1,(event.clientY/innerHeight-.5)*2))}
   function reset(){cursor.x=0;cursor.y=0;cursor.inside=false}
   function keyTest(event:KeyboardEvent){if(process.env.NODE_ENV==='production'||event.repeat||event.ctrlKey||event.metaKey||event.altKey||event.key.toLowerCase()!=='h'||(event.target instanceof HTMLElement&&(event.target.isContentEditable||/INPUT|TEXTAREA|SELECT/.test(event.target.tagName))))return;testHeld=!testHeld;testStarted=Infinity}
   function preference(){cancelAnimationFrame(frame);last=performance.now();render(last)}
   const size=new ResizeObserver(resize),observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible&&reducedMotionRequested())render(performance.now())});size.observe(container!);observer.observe(container!);
   window.addEventListener('keydown',keyTest);window.addEventListener('pointermove',pointer,{passive:true});document.documentElement.addEventListener('pointerleave',reset);window.addEventListener('blur',reset);motion.addEventListener('change',preference);document.addEventListener('visibilitychange',preference);
   cleanup=()=>{size.disconnect();observer.disconnect();window.removeEventListener('keydown',keyTest);window.removeEventListener('pointermove',pointer);document.documentElement.removeEventListener('pointerleave',reset);window.removeEventListener('blur',reset);motion.removeEventListener('change',preference);document.removeEventListener('visibilitychange',preference);if(model&&rig)release(model,rig);else if(model)release(model);renderer?.domElement.removeEventListener("webglcontextlost",lost);renderer?.domElement.removeEventListener("webglcontextrestored",restored);renderer?.dispose();renderer?.forceContextLoss();renderer?.domElement.remove()};
   resize();
   try{
    const response=await fetch('/models/nexus-character.glb',{signal:abort.signal});if(!response.ok)throw new Error('Character unavailable');
    const gltf=await new GLTFLoader().parseAsync(await response.arrayBuffer(),'/models/');
    if(disposed){release(gltf.scene);return}
    // Export also contains editor handles. Only the authored character root is displayed.
    rig=gltf.scene.children.find(node=>node.children.length>0);if(!rig){release(gltf.scene);return}
    model=gltf.scene;
    const skin=await new T.TextureLoader().loadAsync('/models/character-texture.png');if(disposed){skin.dispose();release(gltf.scene);return}skin.flipY=false;skin.colorSpace=T.SRGBColorSpace;skin.magFilter=T.NearestFilter;skin.minFilter=T.NearestFilter;skin.generateMipmaps=false;
    rig.traverse(node=>{if((node as Mesh).isMesh){const mesh=node as Mesh;if(node.name.includes("Layer")){const center=new T.Vector3();mesh.geometry.computeBoundingBox();mesh.geometry.boundingBox?.getCenter(center);mesh.geometry.translate(-center.x,-center.y,-center.z);mesh.geometry.scale(1.025,1.025,1.025);mesh.geometry.translate(center.x,center.y,center.z)}for(const generic of Array.isArray(mesh.material)?mesh.material:[mesh.material]){const material=generic as MeshStandardMaterial;if(material.isMeshStandardMaterial){if(material.map&&material.map!==skin){if(typeof material.map.image?.close==="function")material.map.image.close();material.map.dispose();}material.map=skin;material.transparent=false;material.depthWrite=true;material.alphaTest=.5;material.roughness=.82;if(material.map){material.map.magFilter=T.NearestFilter;material.map.minFilter=T.NearestFilter;material.map.generateMipmaps=false;material.map.colorSpace=T.SRGBColorSpace}material.needsUpdate=true}}}});
    // Resolve the actual exported joint above the head mesh through parser associations.
    const jointIndices=new Set<number>(gltf.parser.json.skins?.flatMap((skin:{joints:number[]})=>skin.joints)||[]);
    const joints=new Set<Object3D>();rig.traverse(node=>{const index=gltf.parser.associations.get(node)?.nodes;if(index!==undefined&&jointIndices.has(index)&&'isBone' in node&&node.isBone)joints.add(node)});
    let headMesh:Object3D|undefined;rig.traverse(node=>{const index=gltf.parser.associations.get(node)?.meshes;if(index!==undefined&&/^Head$/i.test(gltf.parser.json.meshes[index].name))headMesh=node});
    for(let ancestor=headMesh?.parent;ancestor;ancestor=ancestor.parent){if(joints.has(ancestor)){head=ancestor;break}}
    for(let ancestor=head?.parent;ancestor;ancestor=ancestor.parent){if(joints.has(ancestor)){body=ancestor;break}}
    if(!head||!body){console.warn('Character: no exported head/body joint connected to the head mesh; tracking disabled')}
    headRest=head?.quaternion.clone();bodyRest=body?.quaternion.clone();bodyRestPosition=body?.position.clone();headRestPosition=head?.position.clone();if(headRest)restInverse.copy(headRest).invert();
    const jointForMesh=(name:string)=>{let mesh:Object3D|undefined;rig!.traverse(node=>{const index=gltf.parser.associations.get(node)?.meshes;if(index!==undefined&&gltf.parser.json.meshes[index].name===name)mesh=node});for(let ancestor=mesh?.parent;ancestor;ancestor=ancestor.parent)if(joints.has(ancestor))return ancestor};
    if(body&&head)panelPose=createPanelPose(T,body,head,jointForMesh('Left Arm'),jointForMesh('Right Arm'));
    if(debugMotion)testStarted=performance.now();
    const originalEyeObjects:string[]=[];rig.traverse(node=>{if(/eye|pupil|iris/i.test(node.name))originalEyeObjects.push(node.name)});
    if(process.env.NODE_ENV!=='production'){
     const meshes:string[]=[],runtimeBones:string[]=[];gltf.scene.traverse(node=>{if((node as Mesh).isMesh)meshes.push(node.name);if('isBone' in node&&node.isBone)runtimeBones.push(node.name)});
     const source=gltf.parser.json;
     const sceneGraph:{name:string;type:string;parent:string|null;children:string[]}[]=[],skeletons:{mesh:string;bones:string[];root:string|undefined}[]=[];
     gltf.scene.traverse(node=>{sceneGraph.push({name:node.name,type:node.type,parent:node.parent?.name??null,children:node.children.map(child=>child.name)});if((node as SkinnedMesh).isSkinnedMesh){const mesh=node as SkinnedMesh;skeletons.push({mesh:mesh.name,bones:mesh.skeleton.bones.map(bone=>bone.name),root:mesh.skeleton.bones.find(bone=>!mesh.skeleton.bones.includes(bone.parent as typeof bone))?.name})}});
     console.info('Character structure:',JSON.stringify({sceneGraph,skinnedMeshes:skeletons,skeletons,headJoint:head?.name,headMesh:headMesh?.name,rootBone:[...joints].find(joint=>!joint.parent||!joints.has(joint.parent))?.name,headRelatedBones:[...joints].filter(joint=>joint===head||joint.parent===head).map(joint=>joint.name),binding:skeletons.length?'skinned skeleton':'rigid meshes parented to exported Bone joints; no SkinnedMesh/Skeleton instance'},null,2));
     console.info('Character:',JSON.stringify({meshObjects:meshes,armature:source.skins?.map((skin:{name:string})=>skin.name),bones:{exportedJoints:source.skins?.flatMap((skin:{joints:number[]})=>skin.joints.map(index=>source.nodes[index].name)),runtimeBones},headBone:{name:head?.name,kind:head&&'isBone' in head&&head.isBone?'Bone':'authored joint pivot',meshes:head?.children.filter(node=>(node as Mesh).isMesh).map(node=>node.name),hierarchy:head?.children.map(node=>({name:node.name,children:node.children.map(child=>child.name)}))},eyeRelatedObjects:{original:originalEyeObjects,added:[],tracking:false},materials:source.materials?.map((material:{name:string;alphaMode:string})=>({name:material.name,exportedAlphaMode:material.alphaMode})),textures:{original:source.images?.map((image:{name:string;mimeType:string})=>({name:image.name,mimeType:image.mimeType})),skin:'64×64 Minecraft skin, shared by original meshes',eyePixels:'columns 9–10 / 13–14, row 11; original texture only'},headLimits:{cursorRadians:[.25,.09],searchDegrees:[3.5,1.75],debugDegrees:[10,6],hTestDegrees:12}},null,2));
    }
    rig.rotation.y=-.18;scene.add(rig);resize();setReady(!contextLost);render(performance.now());
   }catch(error){if(!abort.signal.aborted)console.warn('NEXUS character could not be displayed',error)}
  }
  void mount().catch(error=>{if(!disposed)console.warn("NEXUS uses the static character fallback",error)});return()=>{disposed=true;abort.abort();cancelAnimationFrame(frame);cleanup()};
 },[]);
 return <div className={`nx-character ${ready?'is-ready':''}`} aria-hidden="true"><div className="nx-character-fallback"/><div className="nx-character-shadow"/><div className="nx-character-canvas" ref={host}/></div>;
}
