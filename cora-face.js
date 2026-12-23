/* Cora v4 — WebGL depth-driven particle portrait, based on the approved Iridiumplan face reference. */
(()=>{"use strict";
const IMAGE=null;
function createFaceSource(){
 const c=document.createElement("canvas");c.width=512;c.height=640;
 const g=c.getContext("2d");g.clearRect(0,0,512,640);
 g.beginPath();g.moveTo(256,165);g.bezierCurveTo(170,165,112,205,105,290);g.bezierCurveTo(94,380,145,470,205,493);g.quadraticCurveTo(256,512,307,493);g.bezierCurveTo(367,470,418,380,407,290);g.bezierCurveTo(400,205,342,165,256,165);g.closePath();
 const skin=g.createRadialGradient(256,315,30,256,330,190);skin.addColorStop(0,"#dfe2e6");skin.addColorStop(.58,"#8994a4");skin.addColorStop(1,"#303a4b");g.fillStyle=skin;g.fill();
 const shade=g.createLinearGradient(105,0,407,0);shade.addColorStop(0,"rgba(4,9,18,.78)");shade.addColorStop(.2,"rgba(4,9,18,.08)");shade.addColorStop(.5,"rgba(255,255,255,.16)");shade.addColorStop(.8,"rgba(4,9,18,.08)");shade.addColorStop(1,"rgba(4,9,18,.78)");g.fillStyle=shade;g.fill();
 for(const side of [-1,1]){
  const ex=256+side*77,ey=275;
  g.fillStyle="#101725";g.beginPath();g.ellipse(ex,ey,48,20,0,0,Math.PI*2);g.fill();
  g.fillStyle="#c8d2df";g.beginPath();g.ellipse(ex,ey,34,13,0,0,Math.PI*2);g.fill();
  g.fillStyle="#263f62";g.beginPath();g.arc(ex,ey,12,0,Math.PI*2);g.fill();
  g.fillStyle="#050914";g.beginPath();g.arc(ex,ey,6,0,Math.PI*2);g.fill();
  g.strokeStyle="#151c2a";g.lineWidth=11;g.lineCap="round";g.beginPath();g.moveTo(ex-45,ey-37);g.quadraticCurveTo(ex,ey-53,ex+45,ey-32);g.stroke();
 }
 g.fillStyle="#9ca9ba";g.beginPath();g.moveTo(248,292);g.quadraticCurveTo(240,335,220,375);g.quadraticCurveTo(256,393,292,375);g.quadraticCurveTo(272,335,264,292);g.closePath();g.fill();
 g.fillStyle="#111725";g.beginPath();g.ellipse(232,376,13,6,0,0,Math.PI*2);g.ellipse(280,376,13,6,0,0,Math.PI*2);g.fill();
 g.fillStyle="#38212c";g.beginPath();g.moveTo(184,443);g.quadraticCurveTo(220,418,240,434);g.quadraticCurveTo(256,425,272,434);g.quadraticCurveTo(296,418,328,443);g.quadraticCurveTo(290,474,256,469);g.quadraticCurveTo(222,474,184,443);g.fill();
 g.fillStyle="#b87982";g.beginPath();g.moveTo(190,444);g.quadraticCurveTo(220,430,242,441);g.quadraticCurveTo(256,434,270,441);g.quadraticCurveTo(292,430,322,444);g.quadraticCurveTo(286,457,256,455);g.quadraticCurveTo(226,457,190,444);g.fill();
 return c;
}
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
function initCanvasFallback(canvas,imageUrl,provisional=false){
 const host=canvas.parentElement||canvas;const existing=host.querySelector("#entityCgiFallback");if(existing)return existing;
 const layer=document.createElement("canvas");layer.id="entityCgiFallback";layer.setAttribute("aria-hidden","true");
 Object.assign(layer.style,{position:"absolute",inset:"-6% -6%",width:"112%",height:"112%",zIndex:"3",pointerEvents:"none",display:"block"});
 host.appendChild(layer);canvas.dataset.renderer="canvas2d-fallback";canvas.dataset.ready=provisional?"":"1";canvas.dataset.initializing="1";
 const ctx=layer.getContext("2d",{alpha:true});if(!ctx){canvas.dataset.error="no-webgl-or-2d";return}
 const src=createFaceSource(),iw=src.width,ih=src.height,off=document.createElement("canvas");off.width=iw;off.height=ih;
 const oc=off.getContext("2d",{willReadFrequently:true});oc.drawImage(src,0,0);
 const data=oc.getImageData(0,0,iw,ih).data,dots=[];const hash=(x,y)=>{const v=Math.sin(x*127.1+y*311.7)*43758.5453;return v-Math.floor(v)};let w=1,h=1,dpr=1,raf=0,last=0;
 const step=5;
 for(let y=0;y<ih;y+=step)for(let x=0;x<iw;x+=step){const k=(y*iw+x)*4,alpha=data[k+3]/255;if(alpha<.2)continue;const lum=(data[k]*.2126+data[k+1]*.7152+data[k+2]*.0722)/255;dots.push({x:(x/iw-.5)*1.64,y:(y/ih-.5)*1.98,l:lum,a:alpha,r:.75+lum*1.1+hash(x,y)*.4})}
 const resize=()=>{const r=layer.getBoundingClientRect();w=Math.max(1,r.width);h=Math.max(1,r.height);dpr=Math.min(1.15,devicePixelRatio||1);layer.width=Math.round(w*dpr);layer.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)};
 canvas.dataset.imageLoaded="1";canvas.dataset.referenceParticles=String(dots.length);canvas.dataset.faceAnatomy="procedural-frontal-face-2d";if(!provisional){canvas.dataset.ready="1";canvas.dataset.initializing=""}resize();
 const draw=now=>{if(!layer.isConnected){cancelAnimationFrame(raf);return}raf=requestAnimationFrame(draw);if(document.hidden||now-last<32)return;last=now;ctx.clearRect(0,0,w,h);const scale=Math.min(w/1.82,h/2.16)*1.02,cy=h*.46,cx=w*.5,emotion=document.body.dataset.characterEmotion||"neutral",palette=({joy:[170,220,255],sad:[115,155,220],anger:[255,110,105],empathy:[190,165,245],surprise:[120,225,245],focus:[150,190,255]})[emotion]||[195,215,240],talking=document.body.dataset.characterState==="speaking",voice=Math.max(0,Math.min(1,Number(window.__iridiumVoiceLevel)||0)),mouth=talking?.02+voice*.12:0;
 for(const p of dots){const x=cx+p.x*scale+Math.sin(now*.0005+p.y*8)*1.1,y=cy+p.y*scale+Math.sin(now*.001+p.x*5)*1.2,mouthMask=Math.max(0,1-Math.abs(p.y-.38)/.08)*Math.max(0,1-Math.abs(p.x-.035)/.23),open=mouth*mouthMask*scale*.45;ctx.fillStyle="rgba("+palette[0]+","+palette[1]+","+palette[2]+","+Math.min(.92,p.a*(.42+p.l*.5))+")";ctx.beginPath();ctx.arc(x,y+(p.y>.32?open:0),Math.max(.6,p.r*(.68+p.l*.5)),0,Math.PI*2);ctx.fill()}
 canvas.dataset.renderedFrames=String((Number(canvas.dataset.renderedFrames)||0)+1);canvas.dataset.mouthOpen=mouth.toFixed(3);canvas.dataset.emotion=emotion};raf=requestAnimationFrame(draw);return layer;
}
function initEntityVisual(){
 const canvas=document.getElementById("entityCgi");if(!canvas||canvas.dataset.ready==="1")return;
 const safetyLayer=initCanvasFallback(canvas,IMAGE,true);
 const showSafetyFallback=()=>{if(safetyLayer)safetyLayer.style.display="block";canvas.dataset.renderer="canvas2d-fallback";canvas.dataset.ready="1";canvas.dataset.initializing=""};
 const gl=canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:false,desynchronized:true});
 if(!gl){canvas.dataset.error="webgl-unavailable";showSafetyFallback();return;}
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
 try{program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program)||"shader link failed");gl.useProgram(program)}catch(e){canvas.dataset.error="webgl-shader:"+String(e);showSafetyFallback();return}
 const attrs=["aPosition","aColor","aAlpha","aSize","aEye","aMouth","aSide","aLum"];
 const stride=12*4,offsets=[0,3*4,6*4,7*4,8*4,9*4,10*4,11*4],sizes=[3,3,1,1,1,1,1,1];
 buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
 attrs.forEach((name,i)=>{const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,sizes[i],gl.FLOAT,false,stride,offsets[i])});
 const uniforms=["uResolution","uScale","uDpr","uYaw","uPitch","uZoom","uBlink","uMouthOpen","uSmile","uBrowLift","uCheekRaise","uEyeScale","uJawOpen","uGaze","uTime","uRadius","uDepth","uTurn","uTint","uTintAmount","uGlow"];
 uniforms.forEach(n=>locations[n]=gl.getUniformLocation(program,n));
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.disable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
 let points=[],tune={...variants[33]},emotion="neutral",targetTint=palettes.neutral.slice(),tint=palettes.neutral.slice(),safetyVerified=false;
 let yaw=0,tyaw=0,pitch=0,tpitch=0,zoom=1,tzoom=1,blink=0,blinkAt=0,pulse=0,mouthOpen=0,smile=0,voice=0,gazeX=0,gazeY=0;
 const pointer=new Map();let orientationBase=null;
 function buildPoints(img){
  const off=document.createElement("canvas"),iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;off.width=iw;off.height=ih;
  const ox=off.getContext("2d",{willReadFrequently:true});ox.drawImage(img,0,0);
  const data=ox.getImageData(0,0,iw,ih).data,step=compact?3:2,arr=[];
  for(let py=0;py<ih;py+=step)for(let px=0;px<iw;px+=step){
   const sx=clamp(px+(hash(px+3,py+7)-.5)*step*.88,0,iw-1),sy=clamp(py+(hash(px+17,py+11)-.5)*step*.88,0,ih-1);
   const k=(Math.floor(sy)*iw+Math.floor(sx))*4,a=data[k+3]/255;if(a<.20)continue;
   const r=Math.pow(data[k]/255,.58),g=Math.pow(data[k+1]/255,.58),b=Math.pow(data[k+2]/255,.58);
   const x=(sx/iw-.5)*1.64,y=(sy/ih-.5)*1.98,lum=.2126*r+.7152*g+.0722*b;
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
  canvas.dataset.referenceAspect=(iw/ih).toFixed(3);canvas.dataset.faceSource="procedural-frontal-particle-face";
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
  gl.drawArrays(gl.POINTS,0,count);const drawError=gl.getError();if(!safetyVerified&&!drawError){const sample=new Uint8Array(32*32*4),sx=Math.max(0,Math.floor(canvas.width/2)-16),sy=Math.max(0,Math.floor(canvas.height/2)-16);gl.readPixels(sx,sy,32,32,gl.RGBA,gl.UNSIGNED_BYTE,sample);for(let i=3;i<sample.length;i+=4){if(sample[i]>8){safetyVerified=true;break}}if(safetyVerified&&safetyLayer)safetyLayer.style.display="none"}canvas.dataset.ready="1";canvas.dataset.initializing="";clearTimeout(loadWatchdog);canvas.dataset.renderedFrames=String((Number(canvas.dataset.renderedFrames)||0)+1);canvas.dataset.vertexCount=String(count);canvas.dataset.glError=String(drawError);
 }
 function render(){const frame=now=>{if(!canvas.isConnected){cancelAnimationFrame(raf);observer?.disconnect();return}raf=requestAnimationFrame(frame);if(document.hidden||now-last<33)return;last=now;resize();draw(now)};resize();observer=new ResizeObserver(resize);observer.observe(host);raf=requestAnimationFrame(frame)}
 const loadWatchdog=setTimeout(()=>{if(!safetyVerified){canvas.dataset.error=canvas.dataset.error||"webgl-pixel-output-timeout";showSafetyFallback()}},2200);
 canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();canvas.dataset.error="webgl-context-lost";showSafetyFallback()},{passive:false});
 const img=createFaceSource();canvas.dataset.imageLoaded="1";try{buildPoints(img)}catch(e){canvas.dataset.error="webgl-build-failed:"+String(e&&e.message||e);console.error("CORA_WEBGL_BUILD_FALLBACK",e);showSafetyFallback()}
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
