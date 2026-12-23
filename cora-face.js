/* CORA — lightweight 2D particle portrait renderer. No WebGL, no external assets. */
(()=>{"use strict";
if(window.__coraParticleFaceV5)return;
window.__coraParticleFaceV5=true;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const palettes={neutral:[168,211,255],joy:[255,190,135],sad:[115,157,235],anger:[255,105,119],empathy:[196,164,255],surprise:[119,224,255],focus:[116,224,211]};
function makeSource(){
 const c=document.createElement("canvas");c.width=520;c.height=650;
 const x=c.getContext("2d",{willReadFrequently:true});x.clearRect(0,0,520,650);
 // Facial volume mask: frontal, elongated proportions, cheekbones and defined jaw.
 x.save();x.beginPath();x.moveTo(260,82);x.bezierCurveTo(150,76,88,157,91,280);x.bezierCurveTo(92,408,145,527,221,558);x.quadraticCurveTo(260,572,299,558);x.bezierCurveTo(375,527,428,408,429,280);x.bezierCurveTo(432,157,370,76,260,82);x.closePath();
 const skin=x.createRadialGradient(260,270,35,260,320,280);skin.addColorStop(0,"#ffffff");skin.addColorStop(.7,"#b9b9b9");skin.addColorStop(1,"#555555");x.fillStyle=skin;x.fill();
 // Temple and cheek planes.
 x.fillStyle="#a0a0a0";x.beginPath();x.ellipse(151,350,48,92,-.2,0,Math.PI*2);x.ellipse(369,350,48,92,.2,0,Math.PI*2);x.fill();
 // Eye sockets, almond-shaped whites and irises.
 for(const s of [-1,1]){
  const cx=260+s*91,cy=270;
  x.fillStyle="#151515";x.beginPath();x.moveTo(cx-57,cy);x.quadraticCurveTo(cx,cy-36,cx+57,cy);x.quadraticCurveTo(cx,cy+34,cx-57,cy);x.fill();
  x.fillStyle="#d8d8d8";x.beginPath();x.ellipse(cx,cy,43,17,0,0,Math.PI*2);x.fill();
  const iris=x.createRadialGradient(cx,cy,2,cx,cy,17);iris.addColorStop(0,"#080808");iris.addColorStop(.38,"#777777");iris.addColorStop(1,"#292929");
  x.fillStyle=iris;x.beginPath();x.arc(cx,cy,17,0,Math.PI*2);x.fill();
  x.fillStyle="#050505";x.beginPath();x.arc(cx,cy,7,0,Math.PI*2);x.fill();
  x.fillStyle="#fff";x.beginPath();x.arc(cx-5,cy-6,3,0,Math.PI*2);x.fill();
  x.strokeStyle="#252525";x.lineWidth=13;x.lineCap="round";x.beginPath();x.moveTo(cx-56,cy-35);x.quadraticCurveTo(cx,cy-61,cx+54,cy-34);x.stroke();
  x.strokeStyle="#454545";x.lineWidth=4;x.beginPath();x.moveTo(cx-53,cy+18);x.quadraticCurveTo(cx,cy+44,cx+53,cy+18);x.stroke();
 }
 // Nose bridge, tip, nostrils and philtrum.
 x.fillStyle="#dedede";x.beginPath();x.moveTo(247,276);x.quadraticCurveTo(239,342,211,391);x.quadraticCurveTo(260,420,309,391);x.quadraticCurveTo(281,342,273,276);x.closePath();x.fill();
 x.fillStyle="#777";x.beginPath();x.ellipse(260,390,49,22,0,0,Math.PI);x.fill();
 x.fillStyle="#161616";for(const s of [-1,1]){x.beginPath();x.ellipse(260+s*28,392,10,5,s*.2,0,Math.PI*2);x.fill()}
 x.strokeStyle="#777";x.lineWidth=5;x.beginPath();x.moveTo(260,414);x.lineTo(260,444);x.stroke();
 // Lips with a natural cupid bow and dark inner line.
 x.fillStyle="#171717";x.beginPath();x.moveTo(190,464);x.quadraticCurveTo(220,446,245,453);x.quadraticCurveTo(260,461,275,453);x.quadraticCurveTo(300,446,330,464);x.quadraticCurveTo(300,501,260,501);x.quadraticCurveTo(220,501,190,464);x.fill();
 x.fillStyle="#bcbcbc";x.beginPath();x.moveTo(196,463);x.quadraticCurveTo(225,448,247,458);x.quadraticCurveTo(260,466,273,458);x.quadraticCurveTo(296,448,324,463);x.quadraticCurveTo(292,477,260,476);x.quadraticCurveTo(228,477,196,463);x.fill();
 x.fillStyle="#858585";x.beginPath();x.moveTo(205,480);x.quadraticCurveTo(260,493,315,480);x.quadraticCurveTo(285,510,260,510);x.quadraticCurveTo(235,510,205,480);x.fill();
 // Chin and subtle facial planes.
 const shade=x.createLinearGradient(0,485,0,570);shade.addColorStop(0,"rgba(255,255,255,0)");shade.addColorStop(1,"rgba(15,18,30,.8)");x.fillStyle=shade;x.fillRect(100,480,320,100);
 return c;
}
function mount(){
 const source=document.getElementById("entityCgi");if(!source||source.dataset.cora2d==="1")return;
 const host=source.parentElement;if(!host)return;
 source.dataset.cora2d="1";source.style.visibility="hidden";
 if(getComputedStyle(host).position==="static")host.style.position="relative";
 let layer=host.querySelector("#entityCgiParticleV5");
 if(!layer){layer=document.createElement("canvas");layer.id="entityCgiParticleV5";layer.setAttribute("role","img");layer.setAttribute("aria-label","Cora — frontal animated particle face");Object.assign(layer.style,{position:"absolute",inset:"-8% -18%",width:"136%",height:"116%",display:"block",zIndex:"2",pointerEvents:"auto"});host.appendChild(layer)}
 const ctx=layer.getContext("2d",{alpha:true,desynchronized:true});if(!ctx){source.style.visibility="visible";source.dataset.error="2d-context-unavailable";return}
 const src=makeSource(),w0=src.width,h0=src.height,off=document.createElement("canvas");off.width=w0;off.height=h0;const ox=off.getContext("2d",{willReadFrequently:true});ox.drawImage(src,0,0);
 const pixels=ox.getImageData(0,0,w0,h0).data,points=[],step=innerWidth<700?4:3;
 for(let y=0;y<h0;y+=step)for(let x=0;x<w0;x+=step){const k=(y*w0+x)*4,a=pixels[k+3]/255;if(a<.08)continue;const lum=(pixels[k]*.2126+pixels[k+1]*.7152+pixels[k+2]*.0722)/255;const jitter=Math.sin(x*12.9898+y*78.233)*43758.5453;points.push({x:x-w0/2,y:y-h0/2,l:lum,a,r:.55+((jitter-Math.floor(jitter))*.8)+lum*.55,phase:(x*3+y*7)%97})}
 let width=1,height=1,dpr=1,raf=0,last=0,blink=0,nextBlink=0,yaw=0,targetYaw=0,pitch=0,targetPitch=0,gx=0,gy=0,mouth=0,voice=0;
 const resize=()=>{const r=layer.getBoundingClientRect();width=Math.max(1,r.width);height=Math.max(1,r.height);dpr=Math.min(innerWidth<700?1.1:1.35,devicePixelRatio||1);layer.width=Math.round(width*dpr);layer.height=Math.round(height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)};
 const pointer=e=>{const r=layer.getBoundingClientRect();targetYaw=clamp(((e.clientX-r.left)/r.width-.5)*.24,-.12,.12);targetPitch=clamp(((e.clientY-r.top)/r.height-.5)*.10,-.05,.05);gx=clamp((e.clientX-r.left)/r.width*2-1,-1,1);gy=clamp((e.clientY-r.top)/r.height*2-1,-1,1)};
 layer.addEventListener("pointermove",pointer,{passive:true});layer.addEventListener("pointerleave",()=>{targetYaw=targetPitch=gx=gy=0},{passive:true});
 const draw=now=>{
  if(!layer.isConnected){cancelAnimationFrame(raf);return}raf=requestAnimationFrame(draw);if(document.hidden||now-last<32)return;last=now;
  yaw+=(targetYaw-yaw)*.08;pitch+=(targetPitch-pitch)*.08;
  if(now>nextBlink){blink=1;nextBlink=now+3200+Math.random()*2400}blink=Math.max(0,blink-.16);
  const state=document.body.dataset.characterState||"ready",emotion=document.body.dataset.characterEmotion||"neutral",palette=palettes[emotion]||palettes.neutral;
  const analyser=window.__iridiumVoiceAnalyser,buffer=window.__iridiumVoiceBuffer;
  if(analyser&&buffer){analyser.getByteTimeDomainData(buffer);let sum=0;for(let i=0;i<buffer.length;i++){const q=(buffer[i]-128)/128;sum+=q*q}voice=clamp(Math.sqrt(sum/buffer.length)*4,0,1)}else voice=clamp(Number(window.__iridiumVoiceLevel)||0,0,1);
  const targetMouth=state==="speaking"?.018+voice*.12:0;mouth+=(targetMouth-mouth)*.25;
  ctx.clearRect(0,0,width,height);const scale=Math.min(width/560,height/690)*1.02,cx=width*.5,cy=height*.49;
  // Soft depth glow behind the particle volume.
  const glow=ctx.createRadialGradient(cx,cy,scale*35,cx,cy,scale*280);glow.addColorStop(0,"rgba("+palette.join(",")+",.12)");glow.addColorStop(1,"rgba(5,8,20,0)");ctx.fillStyle=glow;ctx.fillRect(0,0,width,height);
  for(const p of points){
   let x=p.x,y=p.y;
   const eyeBand=Math.abs(y+55)<25&&Math.abs(Math.abs(x)-91)<62;
   if(eyeBand)y+=blink*22;
   if(y>155&&Math.abs(x)<74)y+=mouth*scale*95*(y>185?1:.45);
   x+=Math.sin(now*.00045+p.phase)*.75+yaw*(y+200)*.12+gx*(eyeBand?2.4:.35);
   y+=Math.cos(now*.00055+p.phase)*.65+pitch*(x)*.10+gy*(eyeBand?1.5:.2);
   const depth=1+Math.max(-.12,Math.min(.12,(p.x/260)*yaw));const px=cx+x*scale*depth,py=cy+y*scale;
   const shimmer=.72+.28*Math.sin(now*.001+p.phase),alpha=Math.min(.94,p.a*(.22+p.l*.58)*shimmer);
   ctx.fillStyle="rgba("+palette[0]+","+palette[1]+","+palette[2]+","+alpha+")";ctx.beginPath();ctx.arc(px,py,Math.max(.45,p.r*scale*.72),0,Math.PI*2);ctx.fill();
  }
  // Bright eye glints and a restrained moving scan highlight.
  for(const s of [-1,1]){const ex=cx+s*91*scale+gx*2,ey=cy-55*scale+gy*1.5;ctx.fillStyle="rgba(220,245,255,"+(.42*(1-blink))+")";ctx.beginPath();ctx.arc(ex,ey,1.8*scale,0,Math.PI*2);ctx.fill()}
  layer.dataset.ready="1";layer.dataset.renderer="lightweight-2d-particles";layer.dataset.particles=String(points.length);layer.dataset.frames=String((Number(layer.dataset.frames)||0)+1);layer.dataset.emotion=emotion;layer.dataset.mouthOpen=mouth.toFixed(3);
 };
 resize();if("ResizeObserver"in window){const ro=new ResizeObserver(resize);ro.observe(host)}
 raf=requestAnimationFrame(draw);
}
const boot=()=>{if(document.getElementById("entityCgi"))mount()};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
const observer=new MutationObserver(boot);observer.observe(document.documentElement,{childList:true,subtree:true});
window.addEventListener("pageshow",boot,{passive:true});
window.__coraFaceSetIteration=i=>({iteration:i,renderer:"lightweight-2d-particles",particleCount:"responsive"});
})();