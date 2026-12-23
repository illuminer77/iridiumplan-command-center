/* Cora v4 — WebGL depth-driven particle portrait, based on the approved Iridiumplan face reference. */
(()=>{"use strict";
const IMAGE="data:image/webp;base64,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";
const palettes={neutral:[218/255,205/255,190/255],joy:[245/255,164/255,108/255],sad:[91/255,124/255,224/255],empathy:[178/255,133/255,224/255],anger:[232/255,79/255,98/255],surprise:[93/255,201/255,224/255],focus:[76/255,187/255,167/255]};
const variants=Array.from({length:40},(_,i)=>({depth:.82+(i%8)*.055,radius:.78+((i*3)%10)*.045,tint:.08+((i*7)%9)*.02,glow:.08+((i*5)%8)*.018,turn:.12+((i*11)%9)*.012}));
const vertex=[
"attribute vec3 aPosition;","attribute vec3 aColor;","attribute float aAlpha;","attribute float aSize;","attribute float aEye;","attribute float aMouth;","attribute float aSide;","attribute float aLum;",
"uniform vec2 uResolution;","uniform float uScale;","uniform float uDpr;","uniform float uYaw;","uniform float uPitch;","uniform float uZoom;","uniform float uBlink;","uniform float uMouthOpen;","uniform float uSmile;","uniform float uBrowLift;","uniform float uCheekRaise;","uniform float uEyeScale;","uniform float uJawOpen;","uniform vec2 uGaze;","uniform float uTime;","uniform float uRadius;","uniform float uDepth;","uniform float uTurn;","uniform vec3 uTint;","uniform float uTintAmount;",
"varying vec3 vColor;","varying float vAlpha;",
"void main(){",
" vec3 p=aPosition;p.z*=uDepth;",
" if(aEye>.12){float eyeScale=uEyeScale*(1.0-uBlink*.92);p.y=-0.14+(p.y+0.14)*eyeScale;p.x+=uGaze.x*.025*aEye;p.y+=uGaze.y*.016*aEye;}",
" float brow=exp(-1.7*(pow(p.x/.36,2.0)+pow((p.y+.255)/.07,2.0)));p.y-=brow*uBrowLift;",
" float cheek=exp(-1.7*(pow((abs(p.x)-.30)/.18,2.0)+pow((p.y-.10)/.16,2.0)));p.y-=cheek*uCheekRaise;",
" float jaw= smoothstep(.34,.68,p.y);p.y+=jaw*uJawOpen*.16;",
" if(aMouth>.08){float upper=sign(p.y-0.38);float corner=clamp(abs(p.x-.035)/.20,0.0,1.0);p.y+=upper*uMouthOpen*uDepth*aMouth*.54;p.y+=(uSmile<0.0?1.0:-1.0)*abs(uSmile)*corner*aMouth*.16;p.x+=aSide*uSmile*aMouth*.09;}",
" p.x+=sin(uTime*.0007+p.y*7.0)*.0018;",
" p.y+=cos(uTime*.0008+p.x*5.0)*.0013;",
" float angle=uYaw+sin(uTime*.00012)*uTurn*.10;",
" float ca=cos(angle),sa=sin(angle),cp=cos(uPitch),sp=sin(uPitch);",
" float xr=p.x*ca-p.z*sa;float zr=p.x*sa+p.z*ca;",
" float yr=p.y*cp-zr*sp;float z=zr*cp+p.y*sp;",
" float perspective=2.9/(2.9+z*.30);",
" vec2 clip=vec2(xr*uScale*2.0/uResolution.x,-yr*uScale*2.0/uResolution.y)*perspective;",
" gl_Position=vec4(clip,clamp(z*.04,-.9,.9),1.0);",
" gl_PointSize=clamp(aSize*uRadius*uDpr*(1.12+aLum*.28)*perspective,1.35,7.2);",
" vColor=clamp(mix(aColor,uTint,uTintAmount*(.82+.18*aLum))*clamp(1.08+z*.16,.88,1.24)*1.16,0.0,1.0);",
" vAlpha=min(1.0,aAlpha*(.98+aLum*.02));",
"}"
].join("\n");
const fragment=[
"precision mediump float;","uniform float uGlow;","varying vec3 vColor;","varying float vAlpha;",
"void main(){vec2 p=gl_PointCoord-vec2(.5);float d=length(p)*2.0;",
" float core=1.0-smoothstep(.22,.88,d);",
" float halo=exp(-d*d*5.0)*uGlow;",
" float alpha=(core+halo)*vAlpha;",
" if(alpha<.012)discard;",
" gl_FragColor=vec4(vColor,alpha);}"
].join("\n");
function initCanvasFallback(canvas,imageUrl){
 const host=canvas.parentElement||canvas;if(host.querySelector("#entityCgiFallback"))return;
 const layer=document.createElement("canvas");layer.id="entityCgiFallback";layer.setAttribute("aria-hidden","true");
 Object.assign(layer.style,{position:"absolute",inset:"-6% -6%",width:"112%",height:"112%",zIndex:"3",pointerEvents:"none",display:"block"});
 host.appendChild(layer);canvas.dataset.renderer="canvas2d-fallback";canvas.dataset.ready="";canvas.dataset.initializing="1";
 const ctx=layer.getContext("2d",{alpha:true});if(!ctx){canvas.dataset.error="no-webgl-or-2d";return}
 const img=new Image();let dots=[],w=1,h=1,dpr=1,raf=0,last=0;
 const resize=()=>{const r=layer.getBoundingClientRect();w=Math.max(1,r.width);h=Math.max(1,r.height);dpr=Math.min(1.15,devicePixelRatio||1);layer.width=Math.round(w*dpr);layer.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)};
 img.onload=()=>{try{const off=document.createElement("canvas"),iw=img.naturalWidth,ih=img.naturalHeight;off.width=iw;off.height=ih;const oc=off.getContext("2d",{willReadFrequently:true});oc.drawImage(img,0,0);const data=oc.getImageData(0,0,iw,ih).data,step=matchMedia("(max-width:900px)").matches?5:4;
 for(let y=0;y<ih;y+=step)for(let x=0;x<iw;x+=step){const k=(y*iw+x)*4,a=data[k+3]/255;if(a<.2)continue;const lum=(data[k]*.2126+data[k+1]*.7152+data[k+2]*.0722)/255;dots.push({x:(x/iw-.55)*1.64,y:(y/ih-.5)*1.98,l:lum,a,r:.7+lum*1.1+hash(x,y)*.5})}
 canvas.dataset.imageLoaded="1";canvas.dataset.referenceParticles=String(dots.length);canvas.dataset.facialFeatureParticles="0";canvas.dataset.faceAnatomy="reference-depth-canvas2d";canvas.dataset.renderer="canvas2d-fallback";canvas.dataset.ready="1";canvas.dataset.initializing="";resize();
 const draw=now=>{if(!layer.isConnected){cancelAnimationFrame(raf);return}raf=requestAnimationFrame(draw);if(document.hidden||now-last<32)return;last=now;ctx.clearRect(0,0,w,h);const scale=Math.min(w/1.82,h/2.16)*1.02,cy=h*.46,cx=w*.5,emotion=document.body.dataset.characterEmotion||"neutral",palette=({joy:[170,220,255],sad:[115,155,220],anger:[255,110,105],empathy:[190,165,245],surprise:[120,225,245],focus:[150,190,255]})[emotion]||[195,215,240],talking=document.body.dataset.characterState==="speaking",voice=Math.max(0,Math.min(1,Number(window.__iridiumVoiceLevel)||0)),mouth=talking?.02+voice*.12:0;
 for(const p of dots){const x=cx+p.x*scale+Math.sin(now*.0005+p.y*8)*1.2,y=cy+p.y*scale+Math.sin(now*.001+p.x*5)*1.4,mouthMask=Math.max(0,1-Math.abs(p.y-.38)/.08)*Math.max(0,1-Math.abs(p.x-.035)/.23),open=mouth*mouthMask*scale*.45;ctx.fillStyle="rgba("+palette[0]+","+palette[1]+","+palette[2]+","+Math.min(.9,p.a*(.38+p.l*.5))+")";ctx.beginPath();ctx.arc(x,y+(p.y>.32?open:0),Math.max(.55,p.r*(.65+p.l*.5)),0,Math.PI*2);ctx.fill()}
 canvas.dataset.renderedFrames=String((Number(canvas.dataset.renderedFrames)||0)+1);canvas.dataset.mouthOpen=mouth.toFixed(3);canvas.dataset.emotion=emotion};raf=requestAnimationFrame(draw);
 }catch(e){canvas.dataset.error="fallback-build:"+String(e);console.error("CORA_2D_FALLBACK",e)}};
 img.onerror=()=>{canvas.dataset.error="reference-image-load-failed"};img.src=imageUrl;
}
function initEntityVisual(){
 const canvas=document.getElementById("entityCgi");if(!canvas||canvas.dataset.ready==="1")return;
 const gl=canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:false,desynchronized:true});
 if(!gl){canvas.dataset.error="webgl-unavailable";initCanvasFallback(canvas,IMAGE);return;}
 canvas.dataset.ready="";canvas.dataset.initializing="1";canvas.dataset.renderer="webgl-particles";canvas.dataset.faceAnatomy="reference-depth-webgl";
 const compact=matchMedia("(max-width:900px)").matches,host=canvas.parentElement||canvas;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
 const hash=(x,y)=>{const v=Math.sin(x*127.1+y*311.7)*43758.5453;return v-Math.floor(v)};
 const gauss=(x,y,cx,cy,sx,sy)=>Math.exp(-1.7*(((x-cx)/sx)**2+((y-cy)/sy)**2));
 function faceDepth(x,y){
  let z=.18*Math.sqrt(Math.max(0,1-(x/.82)**2-(y/1.04)**2));
  z+=.20*gauss(x,y,.035,.015,.095,.34);
  z+=.27*gauss(x,y,.04,.18,.15,.105);
  z+=.085*(gauss(x,y,-.31,.10,.19,.18)+gauss(x,y,.31,.10,.19,.18));
  z+=.075*gauss(x,y,.02,-.35,.38,.16);
  z-=.13*(gauss(x,y,-.245,-.14,.14,.085)+gauss(x,y,.245,-.14,.14,.085));
  z+=.06*gauss(x,y,.03,.48,.24,.10);
  return z;
 }
 function compile(type,source){const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh)||"shader compile failed");return sh}
 let program,buffer,count=0,locations={},w=1,h=1,dpr=1,raf=0,observer=null,last=0;
 try{program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program)||"shader link failed");gl.useProgram(program)}catch(e){canvas.dataset.error="webgl-shader:"+String(e);initCanvasFallback(canvas,IMAGE);return}
 const attrs=["aPosition","aColor","aAlpha","aSize","aEye","aMouth","aSide","aLum"];
 const stride=12*4,offsets=[0,3*4,6*4,7*4,8*4,9*4,10*4,11*4],sizes=[3,3,1,1,1,1,1,1];
 buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
 attrs.forEach((name,i)=>{const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,sizes[i],gl.FLOAT,false,stride,offsets[i])});
 const uniforms=["uResolution","uScale","uDpr","uYaw","uPitch","uZoom","uBlink","uMouthOpen","uSmile","uBrowLift","uCheekRaise","uEyeScale","uJawOpen","uGaze","uTime","uRadius","uDepth","uTurn","uTint","uTintAmount","uGlow"];
 uniforms.forEach(n=>locations[n]=gl.getUniformLocation(program,n));
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.disable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
 let points=[],tune={...variants[33]},emotion="neutral",targetTint=palettes.neutral.slice(),tint=palettes.neutral.slice();
 let yaw=0,tyaw=0,pitch=0,tpitch=0,zoom=1,tzoom=1,blink=0,blinkAt=0,pulse=0,mouthOpen=0,smile=0,voice=0,gazeX=0,gazeY=0;
 const pointer=new Map();let orientationBase=null;
 function buildPoints(img){
  const off=document.createElement("canvas"),iw=img.naturalWidth,ih=img.naturalHeight;off.width=iw;off.height=ih;
  const ox=off.getContext("2d",{willReadFrequently:true});ox.drawImage(img,0,0);
  const data=ox.getImageData(0,0,iw,ih).data,step=compact?3:2,arr=[];
  for(let py=0;py<ih;py+=step)for(let px=0;px<iw;px+=step){
   const sx=clamp(px+(hash(px+3,py+7)-.5)*step*.88,0,iw-1),sy=clamp(py+(hash(px+17,py+11)-.5)*step*.88,0,ih-1);
   const k=(Math.floor(sy)*iw+Math.floor(sx))*4,a=data[k+3]/255;if(a<.20)continue;
   const r=Math.pow(data[k]/255,.58),g=Math.pow(data[k+1]/255,.58),b=Math.pow(data[k+2]/255,.58);
   const x=(sx/iw-.55)*1.64,y=(sy/ih-.5)*1.98,lum=.2126*r+.7152*g+.0722*b;
   const z=faceDepth(x,y)*.92+(lum-.45)*.055+(hash(px+29,py+23)-.5)*.026;
   const eye=Math.max(gauss(x,y,-.245,-.14,.115,.065),gauss(x,y,.245,-.14,.115,.065));
   const mouth=gauss(x,y,.035,.38,.205,.075);
   const particleSize=1.02+lum*.82+hash(px+31,py+13)*.48;
   arr.push(x,y,z,r,g,b,a,particleSize,eye,mouth,x<.035?-1:1,lum);
  }
  const featureStart=arr.length/12;
  const addFeature=(x,y,color,alpha,size,eye=0,mouth=0)=>{
   const z=faceDepth(x,y)+.055;
   arr.push(x,y,z,color[0],color[1],color[2],alpha,size,eye,mouth,x<.035?-1:1,.72);
  };
  // Almond eyelids and brows are point clusters, not vector strokes.
  for(const side of [-1,1]){
   for(let j=0;j<52;j++){
    const t=j/51,arch=Math.sin(Math.PI*t),x=side*(.205+(t-.5)*.205);
    addFeature(x,-.14-.031*arch,[.78,.82,.90],.76,.92,1,0);
    if(j%2===0)addFeature(x,-.14+.019*arch,[.68,.74,.84],.54,.72,1,0);
   }
   for(let j=0;j<32;j++){
    const t=j/31,x=side*(.15+t*.18),y=-.255-.034*Math.sin(Math.PI*t);
    addFeature(x,y,[.47,.49,.58],.62,.82,0,0);
   }
   for(let j=0;j<38;j++){
    const a=j/38*Math.PI*2,x=side*.245+Math.cos(a)*.026,y=-.14+Math.sin(a)*.023;
    addFeature(x,y,[.48,.57,.72],.68,.78,1,0);
   }
   for(let j=0;j<18;j++){
    const x=side*.245+(hash(j+41,side+9)-.5)*.018,y=-.14+(hash(j+3,side+19)-.5)*.018;
    addFeature(x,y,[.045,.055,.075],.96,1.08,1,0);
   }
   for(let j=0;j<15;j++){
    const t=j/14,x=side*(.035+t*.025),y=.175+.012*Math.sin(Math.PI*t);
    addFeature(x,y,[.82,.73,.72],.64,.72,0,0);
   }
  }
  // Nose ridge and philtrum remain centered on the face's vertical axis.
  for(let j=0;j<56;j++){
   const t=j/55,y=-.045+t*.225,x=.025+Math.sin(t*Math.PI)*.014;
   addFeature(x,y,[.88,.82,.78],.54,.76,0,0);
  }
  for(let j=0;j<44;j++){
   const t=j/43,x=.035+(t-.5)*.215,arch=Math.sin(Math.PI*t);
   addFeature(x,.38-.024*arch,[.88,.64,.66],.82,.88,0,1);
   if(j%2===0)addFeature(x,.38+.018*arch,[.94,.76,.75],.76,.84,0,1);
  }
  canvas.dataset.facialFeatureParticles=String(arr.length/12-featureStart);
  points=new Float32Array(arr);count=arr.length/12;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,points,gl.STATIC_DRAW);
  canvas.dataset.referenceParticles=String(count);canvas.dataset.referenceCoverage=(count/(iw*ih/(step*step))).toFixed(3);
  canvas.dataset.referenceAspect=(iw/ih).toFixed(3);canvas.dataset.faceSource="approved-iridium-portrait";
  canvas.dataset.designIterations="40";canvas.dataset.designIteration="33";
  window.__coraFaceSetIteration=(i)=>{const v=variants[((i%40)+40)%40];tune={...v};canvas.dataset.designIteration=String(i);return {...v,iteration:i}};
  render();
 }
 function resize(){const r=canvas.getBoundingClientRect();w=Math.max(1,r.width);h=Math.max(1,r.height);dpr=Math.min(compact?1.15:1.45,devicePixelRatio||1);const pw=Math.round(w*dpr),ph=Math.round(h*dpr);if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph}gl.viewport(0,0,pw,ph)}
 function pointerMove(e){const rect=canvas.getBoundingClientRect(),gx=(e.clientX-rect.left)/rect.width*2-1,gy=(e.clientY-rect.top)/rect.height*2-1;tyaw=clamp(gx*.26,-.26,.26);tpitch=clamp(gy*.13,-.13,.13);gazeX=clamp(gx,-1,1);gazeY=clamp(gy,-1,1);if(pointer.size>1){const a=[...pointer.values()];tzoom=clamp(1+Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)/Math.min(w,h)*.6,.9,1.18)}}
 function down(e){pointer.set(e.pointerId,{x:e.clientX,y:e.clientY});pointerMove(e);pulse=1;canvas.dataset.touch="1"}
 function move(e){if(pointer.has(e.pointerId))pointer.set(e.pointerId,{x:e.clientX,y:e.clientY});pointerMove(e)}
 function up(e){pointer.delete(e.pointerId);if(pointer.size<2)tzoom=1;if(!pointer.size){tyaw=tpitch=0}}
 canvas.addEventListener("pointerdown",down,{passive:true});canvas.addEventListener("pointermove",move,{passive:true});canvas.addEventListener("pointerup",up,{passive:true});canvas.addEventListener("pointercancel",up,{passive:true});canvas.addEventListener("pointerleave",()=>{if(!pointer.size){tyaw=tpitch=0}},{passive:true});
 function orientation(e){if(typeof e.beta!=="number"||typeof e.gamma!=="number")return;if(!orientationBase)orientationBase={b:e.beta,g:e.gamma};const db=e.beta-orientationBase.b,dg=e.gamma-orientationBase.g;tyaw=clamp(dg*.009,-.25,.25);tpitch=clamp(db*.007,-.16,.16);gazeX=clamp(dg/28,-1,1);gazeY=clamp(db/36,-1,1);tzoom=clamp(1+Math.hypot(db,dg)*.002,.92,1.12)}
 window.addEventListener("deviceorientation",orientation,{passive:true});
 function draw(now){
  const state=document.body.dataset.characterState||"ready";emotion=document.body.dataset.characterEmotion||"neutral";targetTint=palettes[emotion]||palettes.neutral;
  for(let i=0;i<3;i++)tint[i]=mix(tint[i],targetTint[i],.09);
  yaw=mix(yaw,tyaw,.12);pitch=mix(pitch,tpitch,.13);zoom=mix(zoom,tzoom,.24);pulse*=.90;
  if(now-blinkAt>3600+Math.sin(now*.0003)*700){blink=1;blinkAt=now}blink=Math.max(0,blink-.11);
  const analyser=window.__iridiumVoiceAnalyser,voiceBuffer=window.__iridiumVoiceBuffer;
  if(analyser&&voiceBuffer){analyser.getByteTimeDomainData(voiceBuffer);let sum=0;for(let i=0;i<voiceBuffer.length;i++){const q=(voiceBuffer[i]-128)/128;sum+=q*q}voice=clamp(Math.sqrt(sum/voiceBuffer.length)*4.2,0,1)}else voice=clamp(Number(window.__iridiumVoiceLevel)||0,0,1);
  const talking=state==="speaking",openTarget=talking?.012+voice*.24+(voice>.04?Math.abs(Math.sin(now*.013))*.018:0):state==="listening"?.006:0;
  mouthOpen=mix(mouthOpen,openTarget,.30);const smileTarget=emotion==="joy"?.13:emotion==="empathy"?.055:emotion==="sad"?-.08:0;smile=mix(smile,smileTarget,.06);
  const cx=w*.5,cy=h*.46,scale=Math.min(w/1.82,h/2.16)*1.02*zoom;
  canvas.dataset.eyeScreenY=(cy-.14*scale).toFixed(2);canvas.dataset.mouthScreenY=(cy+.38*scale).toFixed(2);canvas.dataset.mouthOpen=mouthOpen.toFixed(3);
  canvas.dataset.faceAnatomy="reference-depth-webgl";canvas.dataset.emotion=emotion;canvas.dataset.yaw=yaw.toFixed(3);canvas.dataset.zoom=zoom.toFixed(3);
  gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.uniform2f(locations.uResolution,w,h);gl.uniform1f(locations.uScale,scale);gl.uniform1f(locations.uDpr,dpr);
  gl.uniform1f(locations.uYaw,yaw);gl.uniform1f(locations.uPitch,pitch);gl.uniform1f(locations.uZoom,zoom);gl.uniform1f(locations.uBlink,blink);
  gl.uniform1f(locations.uMouthOpen,mouthOpen);gl.uniform1f(locations.uSmile,smile);
  const browLift=emotion==="surprise"?.055:emotion==="sad"?.024:emotion==="anger"?-.032:emotion==="empathy"?.018:.004;
  const cheekRaise=emotion==="joy"?.045:emotion==="empathy"?.026:0;
  const eyeScale=emotion==="surprise"?1.13:emotion==="sad"?.93:emotion==="anger"?.96:emotion==="joy"?1.02:1;
  gl.uniform1f(locations.uBrowLift,browLift);gl.uniform1f(locations.uCheekRaise,cheekRaise);gl.uniform1f(locations.uEyeScale,eyeScale);gl.uniform1f(locations.uJawOpen,mouthOpen*.42+(emotion==="surprise"?.035:0));gl.uniform2f(locations.uGaze,gazeX,gazeY);
  gl.uniform1f(locations.uTime,now);
  gl.uniform1f(locations.uRadius,tune.radius*1.08);gl.uniform1f(locations.uDepth,tune.depth);gl.uniform1f(locations.uTurn,tune.turn);gl.uniform1f(locations.uGlow,.34+tune.glow*1.75);
  gl.uniform3f(locations.uTint,tint[0],tint[1],tint[2]);gl.uniform1f(locations.uTintAmount,Math.min(.42,tune.tint+.16+(emotion==="neutral"?.06:.14)));
  gl.drawArrays(gl.POINTS,0,count);canvas.dataset.ready="1";canvas.dataset.initializing="";clearTimeout(loadWatchdog);canvas.dataset.renderedFrames=String((Number(canvas.dataset.renderedFrames)||0)+1);canvas.dataset.vertexCount=String(count);canvas.dataset.glError=String(gl.getError());
 }
 function render(){const frame=now=>{if(!canvas.isConnected){cancelAnimationFrame(raf);observer?.disconnect();return}raf=requestAnimationFrame(frame);if(document.hidden||now-last<33)return;last=now;resize();draw(now)};resize();observer=new ResizeObserver(resize);observer.observe(host);raf=requestAnimationFrame(frame)}
 const loadWatchdog=setTimeout(()=>{if(!canvas.dataset.renderedFrames){canvas.dataset.error="webgl-image-or-render-timeout";initCanvasFallback(canvas,IMAGE)}},4500);
 canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();canvas.dataset.error="webgl-context-lost";initCanvasFallback(canvas,IMAGE)},{passive:false});
 const img=new Image();img.onload=()=>{canvas.dataset.imageLoaded="1";try{buildPoints(img)}catch(e){canvas.dataset.error="webgl-build-failed:"+String(e&&e.message||e);console.error("CORA_WEBGL_BUILD_FALLBACK",e);initCanvasFallback(canvas,IMAGE)}};img.onerror=()=>{canvas.dataset.error="reference-image-load-failed";initCanvasFallback(canvas,IMAGE)};img.src=IMAGE;
}
window.initEntityVisual=()=>{
 const c=document.getElementById("entityCgi");if(!c||c.dataset.initializing==="1"||c.dataset.ready==="1")return;
 c.dataset.initializing="1";
 try{initEntityVisual()}
 catch(e){
  c.dataset.error="webgl-init-failed:"+String(e&&e.message||e);
  console.error("CORA_INIT_WEBGL_FALLBACK",e);
  c.dataset.ready="";
  try{initCanvasFallback(c,IMAGE)}catch(fallbackError){c.dataset.error+=";fallback-failed:"+String(fallbackError&&fallbackError.message||fallbackError);console.error("CORA_FALLBACK_FATAL",fallbackError)}
 }
};
const bootCora=()=>{const c=document.getElementById("entityCgi");if(c&&!c.dataset.ready&&c.dataset.initializing!=="1")window.initEntityVisual()};
bootCora();
const coraBootObserver=new MutationObserver(bootCora);if(document.documentElement)coraBootObserver.observe(document.documentElement,{childList:true,subtree:true});
window.addEventListener("pageshow",bootCora,{passive:true});
})();
