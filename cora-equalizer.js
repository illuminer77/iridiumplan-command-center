/* Lightweight CORA equalizer. Keeps the existing voice/UI API without loading any face or 3D assets. */
(()=>{"use strict";
const canvas=document.getElementById("coraEqualizer");if(!canvas)return;
const ctx=canvas.getContext("2d",{alpha:true});let w=0,h=0,dpr=1,raf=0,level=0,target=0,state="ready",emotion="neutral",progress=0,phase=0,destroyed=false;
const count=72;
function resize(){const r=canvas.getBoundingClientRect();dpr=Math.min(window.devicePixelRatio||1,1.6);w=Math.max(1,r.width);h=Math.max(1,r.height);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)}
const ro=new ResizeObserver(resize);ro.observe(canvas);resize();
function palette(){if(state==="listening")return ["#72dff4","#a88bff"];if(state==="thinking")return ["#d9b66f","#a88bff"];if(emotion==="joy")return ["#e6b5ff","#d9b66f"];if(emotion==="empathy")return ["#72dff4","#8c9dff"];return ["#a88bff","#72dff4"]}
function draw(){
 if(destroyed)return;raf=requestAnimationFrame(draw);phase+=.018;
 const cx=w/2,cy=h*.47,span=Math.min(w*.72,Math.max(230,h*.66)),base=cy+Math.min(42,h*.07),step=span/count;
 ctx.clearRect(0,0,w,h);
 const [a,b]=palette(),g=ctx.createLinearGradient(cx-span/2,base,cx+span/2,base);g.addColorStop(0,a);g.addColorStop(.52,"#f0d7ff");g.addColorStop(1,b);
 const active=state==="speaking"||state==="listening"||state==="thinking";
 const smooth=active?level:0.09+Math.sin(phase*1.35)*.035;
 for(let i=0;i<count;i++){
  const x=cx-span/2+i*step+step*.5;
  const envelope=Math.pow(Math.sin(Math.PI*(i+.5)/count),.55);
  const wave=.5+.5*Math.sin(i*.48-phase*2.4);
  const harmonic=.5+.5*Math.sin(i*.19+phase*1.2);
  const hbar=(8+smooth*(active?190:36)*(0.35+wave*.65)+harmonic*9)*envelope;
  const bw=Math.max(1.6,step*.48),y=base-hbar;
  ctx.globalAlpha=.48+envelope*.5;ctx.fillStyle=g;ctx.shadowColor=a;ctx.shadowBlur=active?15:7;
  const radius=Math.min(bw/2,3);ctx.beginPath();ctx.roundRect(x-bw/2,y,bw,hbar,radius);ctx.fill();
 }
 ctx.shadowBlur=0;ctx.globalAlpha=1;
 const ring=Math.min(w,h)*.18;
 ctx.strokeStyle="rgba(168,139,255,.18)";ctx.lineWidth=1;ctx.beginPath();ctx.arc(cx,base+8,ring,Math.PI*1.08,Math.PI*1.92);ctx.stroke();
 ctx.fillStyle="rgba(244,240,255,.72)";ctx.textAlign="center";ctx.font="600 11px Inter,system-ui,sans-serif";ctx.letterSpacing="4px";ctx.fillText("C O R A",cx,base+ring*.72+22);
 ctx.fillStyle="rgba(217,182,111,.75)";ctx.font="9px Inter,system-ui,sans-serif";ctx.letterSpacing="2px";ctx.fillText(state==="speaking"?"VOICE ACTIVE":state==="listening"?"LISTENING":state==="thinking"?"PROCESSING":"IRIDIUMPLAN · 77",cx,base+ring*.72+42);
 level+=(target-level)*.22;target*=.90;
}
draw();
window.CoraFace={
 mount(){resize()},destroy(){destroyed=true;cancelAnimationFrame(raf);ro.disconnect()},
 setState(s){state=s==="speaking"||s==="listening"||s==="thinking"?s:"ready";if(state==="ready")target=0},
 setEmotion(e){emotion=e||"neutral"},
 setVoiceLevel(v){target=Math.max(0,Math.min(1,Number(v)||0))},
 setSpeechText(){},setSpeechProgress(v){progress=Math.max(0,Math.min(1,Number(v)||0))},
 getDebugInfo(){return {renderer:"equalizer",state,level,progress,width:w,height:h}}
};
window.CoraEqualizer=window.CoraFace;
})();