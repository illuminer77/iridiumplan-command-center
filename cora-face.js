/* CoraFace — original procedural animated portrait; no bitmap or sampled image. */
(function (window, document) {
  "use strict";
  const COLORS = {
    neutral:"#b99bff", joy:"#e9c17e", sad:"#78a8dc", anger:"#ef8991",
    empathy:"#c3a7ed", surprise:"#82dce8", focus:"#91d5c7"
  };
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  let host,canvas,ctx,observer,raf=0,width=1,height=1,dpr=1,scale=1,ox=0,oy=0;
  let visible=true,reduced=false,destroyed=false,emotion="neutral",state="ready";
  let pointerX=0,pointerY=0,blink=0,blinkFrom=-1,nextBlink=0,last=0;
  let voice=0,voiceSmooth=0,speechProgress=0,speechText="",talking=false,viseme=0,visemeSmooth=0,frame=0;
  const W=420,H=560,CX=210;
  const particles=Array.from({length:96},(_,i)=>({a:i/96*Math.PI*2,r:1.0+(i%7)*.035,s:1+(i%3)*.55,p:i*2.399}));

  function path(points,close=true){ctx.beginPath();points(ctx);if(close)ctx.closePath();}
  function gradient(x0,y0,x1,y1,stops){
    const g=ctx.createLinearGradient(x0,y0,x1,y1);
    stops.forEach(s=>g.addColorStop(s[0],s[1]));return g;
  }
  function ellipse(x,y,rx,ry,fill,stroke,lw=1){
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke();}
  }
  function facePath(){
    ctx.beginPath();
    ctx.moveTo(210,76);
    ctx.bezierCurveTo(130,70,91,128,96,224);
    ctx.bezierCurveTo(98,305,119,382,158,425);
    ctx.bezierCurveTo(177,446,193,454,210,456);
    ctx.bezierCurveTo(227,454,243,446,262,425);
    ctx.bezierCurveTo(301,382,322,305,324,224);
    ctx.bezierCurveTo(329,128,290,70,210,76);
    ctx.closePath();
  }
  function drawBackdrop(t){
    const tint=COLORS[emotion]||COLORS.neutral;
    const halo=ctx.createRadialGradient(CX,260,35,CX,270,255);
    halo.addColorStop(0,"rgba(161,132,226,.18)");
    halo.addColorStop(.65,"rgba(98,75,155,.08)");
    halo.addColorStop(1,"rgba(7,8,17,0)");
    ctx.fillStyle=halo;ctx.fillRect(0,0,W,H);
    ctx.save();ctx.globalCompositeOperation="screen";
    particles.forEach((p,i)=>{
      const a=p.a+t*.00011*(i%2?1:-1);
      const x=CX+Math.cos(a)*160*p.r;
      const y=266+Math.sin(a)*222*p.r;
      ctx.globalAlpha=.14+.12*Math.sin(t*.001+p.p);
      ctx.fillStyle=tint;ctx.beginPath();ctx.arc(x,y,p.s,0,Math.PI*2);ctx.fill();
    });
    ctx.restore();
  }
  function drawNeck(){
    const g=gradient(160,390,260,530,[[0,"#8d5d53"],[.35,"#d6a18b"],[.7,"#a76d61"],[1,"#533b40"]]);
    ctx.fillStyle=g;ctx.beginPath();
    ctx.moveTo(163,370);ctx.bezierCurveTo(166,427,151,450,125,473);
    ctx.quadraticCurveTo(210,525,295,473);ctx.bezierCurveTo(269,450,254,427,257,370);
    ctx.closePath();ctx.fill();
    const shoulder=gradient(80,450,330,560,[[0,"#16172a"],[.5,"#3b3452"],[1,"#111323"]]);
    ctx.fillStyle=shoulder;ctx.beginPath();ctx.moveTo(125,468);
    ctx.quadraticCurveTo(210,440,295,468);ctx.quadraticCurveTo(360,492,390,560);
    ctx.lineTo(30,560);ctx.quadraticCurveTo(60,492,125,468);ctx.fill();
    ctx.strokeStyle="rgba(223,190,164,.26)";ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(175,444);ctx.quadraticCurveTo(210,472,245,444);ctx.stroke();
  }
  function drawEars(){
    const skin=gradient(75,220,112,300,[[0,"#754d4c"],[.45,"#d69d87"],[1,"#9c675d"]]);
    ellipse(99,266,22,45,skin,"rgba(70,43,48,.5)",2);
    ellipse(321,266,22,45,skin,"rgba(70,43,48,.5)",2);
    ctx.strokeStyle="rgba(89,53,53,.6)";ctx.lineWidth=4;
    ctx.beginPath();ctx.moveTo(104,245);ctx.bezierCurveTo(82,260,91,292,108,294);ctx.stroke();
    ctx.beginPath();ctx.moveTo(316,245);ctx.bezierCurveTo(338,260,329,292,312,294);ctx.stroke();
  }
  function drawHair(t){
    const hair=gradient(75,65,325,320,[[0,"#080a14"],[.28,"#29253a"],[.62,"#111322"],[1,"#050711"]]);
    ctx.fillStyle=hair;ctx.beginPath();
    ctx.moveTo(91,238);ctx.bezierCurveTo(58,100,112,40,203,42);
    ctx.bezierCurveTo(286,29,353,103,329,246);
    ctx.lineTo(304,176);ctx.bezierCurveTo(286,126,263,100,236,88);
    ctx.bezierCurveTo(194,117,143,116,111,165);ctx.closePath();ctx.fill();
    ctx.strokeStyle="rgba(190,164,224,.19)";ctx.lineWidth=2;
    for(let i=0;i<9;i++){
      const x=111+i*22;
      ctx.beginPath();ctx.moveTo(x,88+i%3*5);
      ctx.bezierCurveTo(x-24,132,x+16,174,94+i*3,224);ctx.stroke();
    }
    ctx.fillStyle=gradient(120,70,270,130,[[0,"rgba(194,168,231,.0)"],[.5,"rgba(198,174,231,.22)"],[1,"rgba(194,168,231,0)"]]);
    ctx.beginPath();ctx.ellipse(200,77,95,28,-.08,Math.PI,Math.PI*2);ctx.fill();
  }
  function drawFace(t){
    const skin=ctx.createRadialGradient(175,214,18,210,270,220);
    skin.addColorStop(0,"#f0c4ad");skin.addColorStop(.42,"#dca38d");
    skin.addColorStop(.78,"#b97f72");skin.addColorStop(1,"#754d50");
    facePath();ctx.fillStyle=skin;ctx.fill();
    facePath();ctx.strokeStyle="rgba(246,206,183,.55)";ctx.lineWidth=2;ctx.stroke();
    ctx.save();facePath();ctx.clip();
    const shade=ctx.createLinearGradient(95,0,325,0);
    shade.addColorStop(0,"rgba(48,30,43,.36)");shade.addColorStop(.23,"rgba(255,220,195,.05)");
    shade.addColorStop(.5,"rgba(255,231,210,.16)");shade.addColorStop(.78,"rgba(255,220,195,.04)");
    shade.addColorStop(1,"rgba(48,30,43,.35)");
    ctx.fillStyle=shade;ctx.fillRect(90,70,240,390);
    const blush=ctx.createRadialGradient(130,305,4,130,305,65);
    blush.addColorStop(0,"rgba(224,123,116,.23)");blush.addColorStop(1,"rgba(224,123,116,0)");
    ctx.fillStyle=blush;ctx.fillRect(70,245,130,120);
    const blush2=ctx.createRadialGradient(290,305,4,290,305,65);
    blush2.addColorStop(0,"rgba(224,123,116,.2)");blush2.addColorStop(1,"rgba(224,123,116,0)");
    ctx.fillStyle=blush2;ctx.fillRect(230,245,130,120);
    ctx.restore();
    // forehead and cheek light
    ellipse(210,143,78,38,"rgba(255,225,206,.07)");
    // subtle nasolabial contours
    ctx.strokeStyle="rgba(104,62,61,.22)";ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(145,310);ctx.quadraticCurveTo(139,350,170,365);ctx.stroke();
    ctx.beginPath();ctx.moveTo(275,310);ctx.quadraticCurveTo(281,350,250,365);ctx.stroke();
  }
  function drawBrow(x,y,side){
    const joy=emotion==="joy"?.12:0, angry=emotion==="anger"?.15:0;
    ctx.strokeStyle="#34252c";ctx.lineWidth=9;ctx.lineCap="round";
    ctx.beginPath();ctx.moveTo(x-37,y+side*angry);
    ctx.quadraticCurveTo(x,y-13-joy*25+side*angry,x+37,y+side*angry);ctx.stroke();
    ctx.strokeStyle="rgba(224,183,164,.55)";ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(x-30,y-4);ctx.quadraticCurveTo(x,y-15,x+27,y-4);ctx.stroke();
  }
  function drawEye(x,y,side,blinkAmt,t){
    const gazeX=pointerX*5,gazeY=pointerY*3;
    const eyeH=22*(1-blinkAmt);
    ctx.save();
    ctx.beginPath();ctx.ellipse(x,y,39,Math.max(1,eyeH),side*.025,0,Math.PI*2);ctx.clip();
    ellipse(x,y,40,24,"#f7e8dc");
    const iris=ctx.createRadialGradient(x+gazeX-3,y+gazeY-3,2,x+gazeX,y+gazeY,17);
    iris.addColorStop(0,"#9b8068");iris.addColorStop(.48,"#665c61");iris.addColorStop(1,"#252334");
    ellipse(x+gazeX,y+gazeY,15,17,iris,"rgba(31,28,40,.8)",1.5);
    ellipse(x+gazeX,y+gazeY,6.5,8,"#10101b");
    ellipse(x+gazeX-5,y+gazeY-6,3.4,3.4,"rgba(255,255,255,.95)");
    ellipse(x+gazeX+5,y+gazeY+5,1.8,1.8,"rgba(255,255,255,.7)");
    ctx.restore();
    // upper eyelid follows blink, lower lid remains visible
    ctx.strokeStyle="#69464a";ctx.lineWidth=4;ctx.lineCap="round";
    ctx.beginPath();ctx.moveTo(x-39,y);
    ctx.quadraticCurveTo(x,y-26*(1-blinkAmt)+22*blinkAmt,x+39,y);ctx.stroke();
    ctx.strokeStyle="rgba(255,219,198,.85)";ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(x-34,y+3);ctx.quadraticCurveTo(x,y+23,x+34,y+3);ctx.stroke();
    if(blinkAmt>.82){
      ctx.strokeStyle="#51353c";ctx.lineWidth=4;
      ctx.beginPath();ctx.moveTo(x-37,y);ctx.quadraticCurveTo(x,y+5,x+37,y);ctx.stroke();
    }
  }
  function drawNose(){
    const bridge=gradient(190,190,235,335,[[0,"rgba(255,224,202,.12)"],[.45,"rgba(255,222,199,.52)"],[1,"rgba(119,70,66,.08)"]]);
    ctx.fillStyle=bridge;ctx.beginPath();ctx.moveTo(204,190);ctx.quadraticCurveTo(192,265,180,310);
    ctx.quadraticCurveTo(210,332,240,310);ctx.quadraticCurveTo(226,265,216,190);ctx.closePath();ctx.fill();
    ctx.strokeStyle="rgba(112,69,66,.45)";ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(198,210);ctx.quadraticCurveTo(190,278,181,310);ctx.stroke();
    ctx.beginPath();ctx.moveTo(222,210);ctx.quadraticCurveTo(230,278,239,310);ctx.stroke();
    ellipse(210,315,31,17,"rgba(239,184,160,.85)");
    ellipse(190,318,8,4,"rgba(74,43,45,.8)");
    ellipse(230,318,8,4,"rgba(74,43,45,.8)");
    ctx.strokeStyle="rgba(255,224,204,.72)";ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(202,300);ctx.quadraticCurveTo(210,305,218,300);ctx.stroke();
  }
  function drawMouth(t){
    const amp=voiceSmooth;
    const talkingOpen=talking ? (.018+.25*amp) : 0;
    const open=clamp(talkingOpen + visemeSmooth*.09,0,.34);
    const smile=emotion==="joy"?.20:emotion==="empathy"?.025:0;
    const angry=emotion==="anger"?-.08:0;
    const cx=210,cy=382,half=43;
    // philtrum
    ctx.strokeStyle="rgba(112,68,67,.3)";ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(204,337);ctx.quadraticCurveTo(201,354,198,360);ctx.stroke();
    ctx.beginPath();ctx.moveTo(216,337);ctx.quadraticCurveTo(219,354,222,360);ctx.stroke();
    // mouth cavity and jaw
    ctx.save();ctx.translate(0,open*18);
    ctx.beginPath();ctx.moveTo(cx-half,cy);
    ctx.quadraticCurveTo(cx-18,cy-10+smile*18,cx,cy-4);
    ctx.quadraticCurveTo(cx+18,cy-10+smile*18,cx+half,cy);
    ctx.quadraticCurveTo(cx+25,cy+22+open*54,cx,cy+23+open*65);
    ctx.quadraticCurveTo(cx-25,cy+22+open*54,cx-half,cy);ctx.closePath();
    ctx.fillStyle=open>.035?"#351923":"#6f343e";ctx.fill();
    if(open>.09){
      ctx.fillStyle="#fff0e8";
      ctx.beginPath();ctx.moveTo(cx-half+5,cy+1);ctx.quadraticCurveTo(cx,cy+7,cx+half-5,cy+1);
      ctx.lineTo(cx+half-10,cy+9);ctx.quadraticCurveTo(cx,cy+14,cx-half+10,cy+9);ctx.closePath();ctx.fill();
      ellipse(cx,cy+22+open*34,16,Math.max(2,open*22),"#9e5964");
    }
    // upper lip cupid bow
    ctx.beginPath();ctx.moveTo(cx-half,cy);
    ctx.quadraticCurveTo(cx-24,cy-13+smile*10,cx-10,cy-5+smile*6);
    ctx.quadraticCurveTo(cx,cy-14+smile*8,cx+10,cy-5+smile*6);
    ctx.quadraticCurveTo(cx+24,cy-13+smile*10,cx+half,cy);
    ctx.strokeStyle="#874b55";ctx.lineWidth=7;ctx.lineCap="round";ctx.stroke();
    ctx.beginPath();ctx.moveTo(cx-half,cy+1);
    ctx.quadraticCurveTo(cx,cy+13+open*45,cx+half,cy+1);
    ctx.strokeStyle="#bd7279";ctx.lineWidth=8;ctx.stroke();
    ctx.restore();
    // chin light
    ellipse(210,435,38,8,"rgba(255,222,202,.12)");
  }
  function drawFace(t){
    drawNeck();drawEars();drawFaceBase(t);drawHair(t);
    const eyeY=246;
    drawBrow(153,207,-1);drawBrow(267,207,1);
    drawEye(153,eyeY,-1,blink,t);drawEye(267,eyeY,1,blink,t);
    drawNose();drawMouth(t);
  }
  function drawFaceBase(t){
    const skin=ctx.createRadialGradient(170,210,18,210,270,220);
    skin.addColorStop(0,"#f0c4ad");skin.addColorStop(.42,"#dca38d");
    skin.addColorStop(.78,"#b97f72");skin.addColorStop(1,"#754d50");
    facePath();ctx.fillStyle=skin;ctx.fill();
    facePath();ctx.strokeStyle="rgba(246,206,183,.55)";ctx.lineWidth=2;ctx.stroke();
    ctx.save();facePath();ctx.clip();
    const shade=ctx.createLinearGradient(95,0,325,0);
    shade.addColorStop(0,"rgba(48,30,43,.36)");shade.addColorStop(.23,"rgba(255,220,195,.05)");
    shade.addColorStop(.5,"rgba(255,231,210,.16)");shade.addColorStop(.78,"rgba(255,220,195,.04)");
    shade.addColorStop(1,"rgba(48,30,43,.35)");
    ctx.fillStyle=shade;ctx.fillRect(90,70,240,390);
    ctx.restore();
  }
  function draw(t){
    if(!ctx||!ready)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
    voiceSmooth += (voice-voiceSmooth)*.24;visemeSmooth += (viseme-visemeSmooth)*.18;
    ctx.save();ctx.translate(ox,oy);ctx.scale(scale,scale);ctx.translate(CX,0);ctx.scale(1.22,1);ctx.translate(-CX,0);
    const bob=reduced?0:Math.sin(t*.0013)*2;
    ctx.translate(0,bob);
    drawBackdrop(t);
    drawFace(t);
    ctx.restore();
    frame++;
    canvas.dataset.ready="1";canvas.dataset.frames=String(frame);
    canvas.dataset.renderer="procedural-face-rig";
    canvas.dataset.state=state;
  }
  function tick(t){
    raf=0;if(destroyed||!visible||!ready)return;
    if(!reduced||talking){
      if(blinkFrom<0&&t>=nextBlink){blinkFrom=t;}
      if(blinkFrom>=0){
        const e=t-blinkFrom;
        blink=e<85?e/85:e<170?1-(e-85)/85:0;
        if(e>=170){blinkFrom=-1;nextBlink=t+2600+Math.random()*2600;}
      }
    }else blink=0;
    draw(t);if(!reduced||talking)raf=window.requestAnimationFrame(tick);
  }
  function start(){if(!raf&&!destroyed&&visible&&ready&&(!reduced||talking))raf=window.requestAnimationFrame(tick);}
  function resize(){
    if(!canvas||!host||destroyed)return;
    const r=host.getBoundingClientRect();width=Math.max(1,r.width);height=Math.max(1,r.height);
    dpr=Math.min(window.devicePixelRatio||1,1.5);
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
    canvas.style.width="100%";canvas.style.height="100%";
    scale=Math.min(width/(W*1.12),height/(H*1.12));
    ox=(width-W*scale)/2;oy=(height-H*scale)/2;
    draw(performance.now());start();
  }
  function pointer(e){
    const r=host.getBoundingClientRect();
    pointerX=clamp((e.clientX-r.left)/r.width-.5,-.5,.5)*2;
    pointerY=clamp((e.clientY-r.top)/r.height-.5,-.5,.5)*2;
  }
  function pointerLeave(){pointerX=0;pointerY=0;}
  function visibility(){visible=!document.hidden;if(!visible&&raf){cancelAnimationFrame(raf);raf=0;}else start();}
  function mount(target){
    if(destroyed){destroyed=false;ready=false;}
    host=target||document.querySelector(".portrait-stage");
    canvas=document.getElementById("entityCgi");
    if(!host||!canvas)return false;
    ctx=canvas.getContext("2d",{alpha:true,desynchronized:true});
    if(!ctx)return false;
    reduced=!!(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    nextBlink=performance.now()+1000;visible=!document.hidden;ready=true;
    if(observer)observer.disconnect();
    if(window.ResizeObserver){observer=new ResizeObserver(resize);observer.observe(host);}
    else window.addEventListener("resize",resize);
    host.addEventListener("pointermove",pointer,{passive:true});
    host.addEventListener("pointerleave",pointerLeave,{passive:true});
    document.addEventListener("visibilitychange",visibility);
    resize();start();return true;
  }
  function setEmotion(v){emotion=COLORS[v]?v:"neutral";if(ready&&reduced)draw(performance.now());}
  function setState(v){state=String(v||"ready");talking=state==="speaking";if(talking)start();else if(reduced&&ready)draw(performance.now());}
  function setVoiceLevel(v){voice=clamp(Number(v)||0,0,1);if(voice>.025){talking=true;start();}}
  function setSpeechText(v){speechText=String(v||"");speechProgress=0;viseme=0;}
  function setSpeechProgress(v){speechProgress=clamp(Number(v)||0,0,1);const ch=speechText[Math.min(speechText.length-1,Math.floor(speechProgress*Math.max(1,speechText.length)))]||"";viseme=/[اآأإعحخ]/.test(ch)?0.9:/[وؤ]/.test(ch)?0.58:/[یيئ]/.test(ch)?0.25:/[بم]/.test(ch)?0.05:0.35;if(ready&&reduced)draw(performance.now());}
  function destroy(){
    destroyed=true;if(raf)cancelAnimationFrame(raf);raf=0;
    if(observer)observer.disconnect();observer=null;
    if(host){host.removeEventListener("pointermove",pointer);host.removeEventListener("pointerleave",pointerLeave);}
    document.removeEventListener("visibilitychange",visibility);
    window.removeEventListener("resize",resize);
    ready=false;ctx=null;host=null;canvas=null;
  }
  window.CoraFace={mount,setEmotion,setState,setVoiceLevel,setSpeechText,setSpeechProgress,destroy};
})(window,document);
