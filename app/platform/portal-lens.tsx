"use client";
import { useEffect, useRef } from 'react';

const vertex=`attribute vec2 position;varying vec2 uv;void main(){uv=position*.5+.5;gl_Position=vec4(position,0.,1.);}`;
const fragment=`precision mediump float;
varying vec2 uv;uniform sampler2D scene;uniform vec2 resolution;uniform vec2 imageSize;uniform vec2 cursor;uniform float time;
void main(){
vec2 p=uv;float viewport=resolution.x/resolution.y;float source=imageSize.x/imageSize.y;
vec2 crop=vec2(min(1.,viewport/source),min(1.,source/viewport));
vec2 delta=p-cursor;delta.x*=viewport;
float influence=exp(-dot(delta,delta)*14.);
vec2 bend=normalize(delta+vec2(.0001))*.004*influence*sin(length(delta)*24.-time*.7);
vec2 sampleUV=(p-.5)*crop+.5+bend;
vec3 col=texture2D(scene,sampleUV).rgb;
float luma=dot(col,vec3(.2126,.7152,.0722));col=mix(vec3(luma),col,.65);
gl_FragColor=vec4(col,1.);
}`;

/** A restrained lens reveals the landscape under the cursor. No 3D dependency. */
export function PortalLens({src}:{src:string}){
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const node=canvas.current;if(!node)return;
    const preference=matchMedia('(prefers-reduced-motion: reduce)');
    if(preference.matches)return;
    const gl=node.getContext('webgl',{alpha:false,antialias:false,powerPreference:'low-power'});if(!gl)return;
    const program=gl.createProgram();if(!program)return;
    const shaders:WebGLShader[]=[];
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const){const shader=gl.createShader(type);if(!shader)return;gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){gl.deleteShader(shader);return}gl.attachShader(program,shader);shaders.push(shader)}
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return;
    gl.useProgram(program);
    const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
    const position=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
    const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    const cursorUniform=gl.getUniformLocation(program,'cursor'),timeUniform=gl.getUniformLocation(program,'time'),resolutionUniform=gl.getUniformLocation(program,'resolution');
    const stage=node.parentElement!;let frame=0,visible=true,loaded=false,disposed=false;const target=[.5,.5],current=[.5,.5];
    function draw(time:number){frame=0;if(disposed||!loaded||!visible||document.hidden||preference.matches)return;current[0]+=(target[0]-current[0])*.055;current[1]+=(target[1]-current[1])*.055;gl!.uniform2f(cursorUniform,current[0],current[1]);gl!.uniform1f(timeUniform,time*.001);gl!.drawArrays(gl!.TRIANGLES,0,6);frame=requestAnimationFrame(draw)}
    function resume(){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);node!.classList.toggle('is-ready',loaded&&!preference.matches)}
    function resize(){const ratio=Math.min(devicePixelRatio,1.25);node!.width=Math.round(stage.clientWidth*ratio);node!.height=Math.round(stage.clientHeight*ratio);gl!.viewport(0,0,node!.width,node!.height);gl!.uniform2f(resolutionUniform,node!.width,node!.height);resume()}
    const image=new Image();image.onload=()=>{if(disposed)return;gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);gl.uniform2f(gl.getUniformLocation(program,'imageSize'),image.width,image.height);loaded=true;resize()};image.src=src;
    function move(event:PointerEvent){if(event.pointerType==='touch')return;const bounds=stage.getBoundingClientRect();target[0]=(event.clientX-bounds.left)/bounds.width;target[1]=1-(event.clientY-bounds.top)/bounds.height}
    function lost(event:Event){event.preventDefault();cancelAnimationFrame(frame);node?.classList.remove('is-ready')}
    const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;resume()});observer.observe(stage);
    const sizes=new ResizeObserver(resize);sizes.observe(stage);
    stage.addEventListener('pointermove',move,{passive:true});node.addEventListener('webglcontextlost',lost);document.addEventListener('visibilitychange',resume);preference.addEventListener('change',resume);
    return()=>{disposed=true;image.onload=null;cancelAnimationFrame(frame);observer.disconnect();sizes.disconnect();stage.removeEventListener('pointermove',move);node.removeEventListener('webglcontextlost',lost);document.removeEventListener('visibilitychange',resume);preference.removeEventListener('change',resume);node.classList.remove('is-ready');gl.deleteBuffer(buffer);gl.deleteTexture(texture);shaders.forEach(shader=>gl.deleteShader(shader));gl.deleteProgram(program)};
  },[src]);
  return <canvas className="nx-portal-lens" ref={canvas} aria-hidden="true"/>;
}
