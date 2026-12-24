/* CoraFace — lightweight WebGL2 volumetric head with live facial controls. */
(function (window, document) {
  "use strict";

  const COLORS = {
    neutral: [0.73, 0.62, 1.00],
    joy: [0.92, 0.73, 0.40],
    sad: [0.40, 0.62, 0.88],
    anger: [0.92, 0.36, 0.40],
    empathy: [0.72, 0.58, 0.92],
    surprise: [0.34, 0.80, 0.88],
    focus: [0.40, 0.78, 0.68]
  };

  const VERTEX = `#version 300 es
  precision highp float;
  const vec2 P[3] = vec2[3](vec2(-1.0,-1.0),vec2(3.0,-1.0),vec2(-1.0,3.0));
  out vec2 vUv;
  void main(){
    vec2 p=P[gl_VertexID];
    vUv=p*0.5+0.5;
    gl_Position=vec4(p,0.0,1.0);
  }`;

  const FRAGMENT = `#version 300 es
  precision highp float;
  precision highp int;
  in vec2 vUv;
  out vec4 outColor;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uBlink;
  uniform float uMouth;
  uniform vec2 uGaze;
  uniform vec3 uEmotion;
  uniform float uSpeaking;

  float sdEllipsoid(vec3 p, vec3 r){
    float k0=length(p/r);
    float k1=length(p/(r*r));
    return k0*(k0-1.0)/max(k1,0.0001);
  }
  float sdCapsule(vec3 p,vec3 a,vec3 b,float r){
    vec3 pa=p-a,ba=b-a;
    float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0);
    return length(pa-ba*h)-r;
  }
  vec2 choose(vec2 a,vec2 b){return a.x<b.x?a:b;}
  vec2 scene(vec3 p){
    vec3 q=p;
    float taper=1.0-0.14*clamp((-q.y-0.05)/1.0,0.0,1.0);
    q.x/=taper;
    vec2 res=vec2(sdEllipsoid(q-vec3(0.0,0.02,0.0),vec3(0.77,1.08,0.55)),1.0);

    // Neck and ears remain connected to the head silhouette.
    res=choose(res,vec2(sdEllipsoid(p-vec3(0.0,-1.20,-0.01),vec3(0.34,0.68,0.34)),2.0));
    res=choose(res,vec2(sdEllipsoid(p-vec3(-0.755,-0.02,0.0),vec3(0.17,0.27,0.20)),3.0));
    res=choose(res,vec2(sdEllipsoid(p-vec3(0.755,-0.02,0.0),vec3(0.17,0.27,0.20)),3.0));

    // Sculpted nose bridge, tip and alar wings.
    res=choose(res,vec2(sdEllipsoid(p-vec3(0.0,-0.02,0.49),vec3(0.115,0.43,0.16)),4.0));
    res=choose(res,vec2(sdEllipsoid(p-vec3(0.0,-0.34,0.63),vec3(0.19,0.15,0.19)),4.0));
    res=choose(res,vec2(sdEllipsoid(p-vec3(-0.135,-0.38,0.55),vec3(0.105,0.075,0.11)),4.0));
    res=choose(res,vec2(sdEllipsoid(p-vec3(0.135,-0.38,0.55),vec3(0.105,0.075,0.11)),4.0));

    // Eye sockets, eyeballs, iris and pupils. Blink is geometric, not a texture trick.
    for(int i=0;i<2;i++){
      float side=i==0?-1.0:1.0;
      float x=side*0.315;
      vec3 eyeP=p-vec3(x,0.255,0.475);
      res=choose(res,vec2(sdEllipsoid(eyeP,vec3(0.225,0.145,0.105)),5.0));
      float eyeOpen=mix(0.125,0.012,clamp(uBlink,0.0,1.0));
      vec3 whiteP=p-vec3(x+uGaze.x*0.035,0.255+uGaze.y*0.025,0.565);
      res=choose(res,vec2(sdEllipsoid(whiteP,vec3(0.157,eyeOpen,0.045)),6.0));
      vec3 irisP=p-vec3(x+uGaze.x*0.035,0.255+uGaze.y*0.025,0.607);
      res=choose(res,vec2(sdEllipsoid(irisP,vec3(0.067,eyeOpen*0.72,0.025)),7.0));
      vec3 pupilP=p-vec3(x+uGaze.x*0.035,0.255+uGaze.y*0.025,0.628);
      res=choose(res,vec2(sdEllipsoid(pupilP,vec3(0.031,eyeOpen*0.48,0.014)),8.0));
      // Upper and lower lids contour the eye and close smoothly on a blink.
      float lidY=0.255+(uBlink*0.002);
      res=choose(res,vec2(sdCapsule(p,vec3(x-0.18,lidY+eyeOpen,0.585),vec3(x,lidY+eyeOpen+0.035,0.61),0.018),1.0));
      res=choose(res,vec2(sdCapsule(p,vec3(x,lidY+eyeOpen+0.035,0.61),vec3(x+0.18,lidY+eyeOpen,0.585),0.018),1.0));
      // Brow ridge is a dark, softly rounded form above the socket.
      res=choose(res,vec2(sdCapsule(p,vec3(x-0.19,0.48,0.48),vec3(x+0.17,0.49,0.47),0.035),9.0));
    }

    // Mouth cavity and lips deform symmetrically with actual audio amplitude.
    float open=clamp(uMouth,0.0,1.0);
    float cavityH=0.012+open*0.145;
    res=choose(res,vec2(sdEllipsoid(p-vec3(0.0,-0.665,0.515),vec3(0.225,cavityH,0.065)),10.0));
    res=choose(res,vec2(sdEllipsoid(p-vec3(0.0,-0.625,0.535),vec3(0.235,0.043+open*0.012,0.067)),11.0));
    res=choose(res,vec2(sdEllipsoid(p-vec3(0.0,-0.715-open*0.025,0.53),vec3(0.225,0.045+open*0.02,0.064)),12.0));
    // A dark upper hair cap and side locks create a real silhouette in depth.
    float hair=sdEllipsoid(p-vec3(0.0,0.78,0.005),vec3(0.82,0.61,0.59));
    hair=max(hair,0.56-p.y);
    res=choose(res,vec2(hair,13.0));
    res=choose(res,vec2(sdEllipsoid(p-vec3(-0.69,0.03,-0.015),vec3(0.16,0.67,0.43)),13.0));
    res=choose(res,vec2(sdEllipsoid(p-vec3(0.69,0.03,-0.015),vec3(0.16,0.67,0.43)),13.0));
    return res;
  }

  vec3 normalAt(vec3 p){
    const float e=0.0018;
    return normalize(vec3(
      scene(p+vec3(e,0,0)).x-scene(p-vec3(e,0,0)).x,
      scene(p+vec3(0,e,0)).x-scene(p-vec3(0,e,0)).x,
      scene(p+vec3(0,0,e)).x-scene(p-vec3(0,0,e)).x
    ));
  }
  vec3 material(float id,vec3 p,vec3 n){
    vec3 skin=vec3(0.72,0.48,0.40);
    float warmth=smoothstep(-0.9,0.35,p.y);
    skin=mix(vec3(0.36,0.22,0.22),vec3(0.86,0.65,0.55),warmth);
    if(id<1.5)return skin;
    if(id<2.5)return vec3(0.48,0.29,0.27);
    if(id<3.5)return vec3(0.63,0.39,0.34);
    if(id<4.5)return vec3(0.79,0.52,0.43);
    if(id<5.5)return vec3(0.35,0.22,0.22);
    if(id<6.5)return vec3(0.94,0.88,0.82);
    if(id<7.5)return vec3(0.31,0.22,0.18);
    if(id<8.5)return vec3(0.035,0.025,0.03);
    if(id<9.5)return vec3(0.16,0.105,0.105);
    if(id<10.5)return vec3(0.12,0.035,0.045);
    if(id<11.5)return vec3(0.48,0.19,0.22);
    if(id<12.5)return vec3(0.57,0.24,0.27);
    return vec3(0.035,0.038,0.055);
  }

  vec3 renderHead(vec2 uv){
    vec3 ro=vec3(uGaze.x*0.10,uGaze.y*0.055,4.05);
    vec3 rd=normalize(vec3(uv.x*2.55,uv.y*2.55,-4.05));
    float t=0.0;float id=0.0;vec3 p=ro;bool hit=false;
    for(int i=0;i<76;i++){
      p=ro+rd*t;
      vec2 h=scene(p);
      if(h.x<0.0018){id=h.y;hit=true;break;}
      t+=max(h.x*0.82,0.0025);
      if(t>7.0)break;
    }
    if(!hit)return vec3(-1.0);
    vec3 n=normalAt(p);
    vec3 lightDir=normalize(vec3(-0.48,0.72,0.92));
    vec3 fillDir=normalize(vec3(0.75,0.1,0.62));
    vec3 base=material(id,p,n);
    float diffuse=max(dot(n,lightDir),0.0);
    float fill=max(dot(n,fillDir),0.0);
    float rim=pow(1.0-max(dot(n,-rd),0.0),2.2);
    float spec=pow(max(dot(reflect(-lightDir,n),-rd),0.0),32.0);
    vec3 color=base*(0.30+0.72*diffuse+0.24*fill);
    color+=vec3(1.0,0.78,0.65)*spec*0.22;
    color+=uEmotion*rim*0.22;
    // Fine skin variation is deterministic and subtle, never a pixel portrait.
    float grain=sin(p.x*93.0+p.y*71.0)*sin(p.z*87.0-p.y*49.0);
    color*=1.0+grain*0.012;
    if(id>5.5&&id<8.5){
      float glint=pow(max(dot(reflect(-lightDir,n),-rd),0.0),70.0);
      color+=vec3(0.8,0.9,1.0)*glint*0.8;
    }
    return color;
  }

  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  void main(){
    vec2 uv=(gl_FragCoord.xy-0.5*uResolution)/uResolution.y;
    vec3 bg=mix(vec3(0.018,0.021,0.038),vec3(0.045,0.035,0.075),smoothstep(-0.7,0.8,uv.y));
    float halo=exp(-dot(uv*vec2(0.9,0.72),uv*vec2(0.9,0.72))*3.0);
    bg+=uEmotion*halo*(0.045+uSpeaking*0.025);
    vec3 face=renderHead(uv);
    vec3 color=face.x<0.0?bg:face;
    // Sparse, low-contrast ambient motes live behind the face.
    vec2 cell=floor(gl_FragCoord.xy/37.0);
    float h=hash(cell);
    vec2 mote=fract(vec2(h,hash(cell+7.3)))*37.0;
    float moteDist=length(mod(gl_FragCoord.xy,37.0)-mote);
    float moteGlow=(1.0-smoothstep(0.0,1.5,moteDist))*step(0.91,h);
    color+=uEmotion*moteGlow*0.12*(0.5+0.5*sin(uTime*1.4+h*8.0));
    float vignette=1.0-0.38*smoothstep(0.30,0.88,length(uv*vec2(0.8,0.72)));
    color*=vignette;
    color=color/(color+vec3(0.48));
    color=pow(max(color,vec3(0.0)),vec3(0.88));
    outColor=vec4(color,1.0);
  }`;

  let host=null,canvas=null,gl=null,program=null,observer=null,raf=0;
  let visible=true,destroyed=false,reduced=false,lastFrame=0,startTime=0;
  let blink=0,blinkAt=0,blinkStart=-1,voice=0,voiceSmooth=0,mouth=0,mouthSmooth=0;
  let emotion="neutral",state="ready",speechText="",speechProgress=0,viseme=0,gazeX=0,gazeY=0,targetX=0,targetY=0;
  let uniforms={};

  function compile(type,source){
    const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
      const message=gl.getShaderInfoLog(shader)||"shader compilation failed";gl.deleteShader(shader);throw new Error(message);
    }
    return shader;
  }
  function initGL(){
    gl=canvas.getContext("webgl2",{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:"low-power",desynchronized:true});
    if(!gl)return false;
    const vs=compile(gl.VERTEX_SHADER,VERTEX),fs=compile(gl.FRAGMENT_SHADER,FRAGMENT);
    program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
    gl.deleteShader(vs);gl.deleteShader(fs);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program)||"WebGL program link failed");
    gl.useProgram(program);
    uniforms={
      resolution:gl.getUniformLocation(program,"uResolution"),
      time:gl.getUniformLocation(program,"uTime"),
      blink:gl.getUniformLocation(program,"uBlink"),
      mouth:gl.getUniformLocation(program,"uMouth"),
      gaze:gl.getUniformLocation(program,"uGaze"),
      emotion:gl.getUniformLocation(program,"uEmotion"),
      speaking:gl.getUniformLocation(program,"uSpeaking")
    };
    gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
    return true;
  }
  function resize(){
    if(!canvas||!host||destroyed||!gl)return;
    const r=host.getBoundingClientRect();
    const ratio=Math.min(window.devicePixelRatio||1,1.15);
    const quality=Math.min(1,720/Math.max(r.width,r.height));
    const w=Math.max(1,Math.round(r.width*ratio*quality*0.82));
    const h=Math.max(1,Math.round(r.height*ratio*quality*0.82));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);}
    draw(performance.now());start();
  }
  function draw(now){
    if(!gl||!program||destroyed)return;
    const elapsed=(now-startTime)*0.001;
    voiceSmooth+=(voice-voiceSmooth)*0.28;
    mouthSmooth+=(mouth-mouthSmooth)*0.25;
    gazeX+=(targetX-gazeX)*0.075;gazeY+=(targetY-gazeY)*0.075;
    const color=COLORS[emotion]||COLORS.neutral;
    gl.useProgram(program);
    gl.uniform2f(uniforms.resolution,canvas.width,canvas.height);
    gl.uniform1f(uniforms.time,elapsed);
    gl.uniform1f(uniforms.blink,blink);
    gl.uniform1f(uniforms.mouth,Math.max(mouthSmooth,voiceSmooth*0.82));
    gl.uniform2f(uniforms.gaze,gazeX,gazeY);
    gl.uniform3f(uniforms.emotion,color[0],color[1],color[2]);
    gl.uniform1f(uniforms.speaking,state==="speaking"?1:0);
    gl.drawArrays(gl.TRIANGLES,0,3);
    canvas.dataset.ready="1";
    canvas.dataset.renderer="webgl2-volumetric-face";
    canvas.dataset.state=state;
  }
  function tick(now){
    raf=0;if(destroyed||!visible||!gl)return;
    if(now-lastFrame<32){start();return;}
    lastFrame=now;
    if(!reduced||state==="speaking"){
      if(blinkStart<0&&now>=blinkAt)blinkStart=now;
      if(blinkStart>=0){
        const e=now-blinkStart;
        blink=e<90?e/90:e<180?1-(e-90)/90:0;
        if(e>=180){blinkStart=-1;blinkAt=now+3100+Math.random()*2400;}
      }
    }else blink=0;
    draw(now);start();
  }
  function start(){if(!raf&&!destroyed&&visible&&gl)raf=window.requestAnimationFrame(tick);}
  function pointer(e){
    if(!host)return;const r=host.getBoundingClientRect();
    targetX=Math.max(-1,Math.min(1,((e.clientX-r.left)/r.width-0.5)*2));
    targetY=Math.max(-1,Math.min(1,((e.clientY-r.top)/r.height-0.5)*2));
  }
  function pointerLeave(){targetX=0;targetY=0;}
  function visibility(){
    visible=!document.hidden;
    if(!visible&&raf){cancelAnimationFrame(raf);raf=0;}
    else if(visible){lastFrame=0;start();}
  }
  function mount(target){
    if(destroyed)destroyed=false;
    host=target||document.querySelector(".portrait-stage");
    canvas=document.getElementById("entityCgi");
    if(!host||!canvas)return false;
    try{
      if(!initGL())throw new Error("WebGL 2 در این مرورگر فعال نیست.");
    }catch(error){
      canvas.dataset.ready="0";canvas.dataset.renderer="unavailable";
      canvas.setAttribute("aria-label","رندر سه‌بعدی Cora در این مرورگر پشتیبانی نمی‌شود");
      const status=document.getElementById("coraState");
      if(status)status.textContent="رندر سه‌بعدی پشتیبانی نمی‌شود";
      console.error("Cora WebGL renderer:",error);
      return false;
    }
    reduced=!!(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    visible=!document.hidden;startTime=performance.now();blinkAt=startTime+1200;
    if(observer)observer.disconnect();
    if(window.ResizeObserver){observer=new ResizeObserver(resize);observer.observe(host);}
    else window.addEventListener("resize",resize);
    host.addEventListener("pointermove",pointer,{passive:true});
    host.addEventListener("pointerleave",pointerLeave,{passive:true});
    document.addEventListener("visibilitychange",visibility);
    resize();start();return true;
  }
  function setEmotion(value){emotion=COLORS[value]?value:"neutral";if(gl&&reduced)draw(performance.now());}
  function setState(value){state=String(value||"ready");if(state==="speaking")start();else if(reduced&&gl)draw(performance.now());}
  function setVoiceLevel(value){voice=Math.max(0,Math.min(1,Number(value)||0));if(voice>0.025){state="speaking";start();}}
  function setSpeechText(value){speechText=String(value||"");speechProgress=0;viseme=0;mouth=0;}
  function setSpeechProgress(value){
    speechProgress=Math.max(0,Math.min(1,Number(value)||0));
    const ch=speechText[Math.min(speechText.length-1,Math.floor(speechProgress*Math.max(1,speechText.length)))]||"";
    viseme=/[اآأإعحخ]/.test(ch)?0.9:/[وؤ]/.test(ch)?0.58:/[یيئ]/.test(ch)?0.25:/[بم]/.test(ch)?0.05:0.35;
    mouth=viseme*0.52;
    if(reduced&&gl)draw(performance.now());
  }
  function destroy(){
    destroyed=true;if(raf)cancelAnimationFrame(raf);raf=0;
    if(observer)observer.disconnect();observer=null;
    if(host){host.removeEventListener("pointermove",pointer);host.removeEventListener("pointerleave",pointerLeave);}
    document.removeEventListener("visibilitychange",visibility);window.removeEventListener("resize",resize);
    if(gl){if(program)gl.deleteProgram(program);const ext=gl.getExtension("WEBGL_lose_context");if(ext)ext.loseContext();}
    gl=null;program=null;uniforms={};host=null;canvas=null;
  }
  window.CoraFace={mount,setEmotion,setState,setVoiceLevel,setSpeechText,setSpeechProgress,destroy};
})(window,document);
