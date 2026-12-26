/* Cora photogrammetry avatar renderer — Renderpeople Sophia, remote source, 52 ARKit shapes. */
(function (window, document) {
  "use strict";

  const MODEL_URL = new URL("./assets/cora-renderpeople-sophia.fbx", document.baseURI).href;
  const RAW_MODEL_URL = "https://raw.githubusercontent.com/s0ck3t/VideoIntoBlenderModel/c1f1fa8f01524d60197c4d65306349e266d339cb/assets/rigs/renderpeople_sophia.fbx";
  const THREE_VERSION = "0.180.0";
  const THREE_CDN = "https://cdn.jsdelivr.net/npm/three@" + THREE_VERSION;
  const COLORS = {
    neutral: 0xb8a3ff, joy: 0xf1c17a, sad: 0x77a6df,
    anger: 0xef727d, empathy: 0xa98bd8, surprise: 0x74d8e7, focus: 0x79cdbb
  };

  const previousFace = window.CoraFace;
  let THREE = null, FBXLoader = null;
  let renderer = null, scene = null, camera = null, model = null;
  let headBone = null, headBaseRotation = null, morphMeshes = [], morphMaps = [];
  let particles = null, particleMaterial = null, rimLight = null;
  let host = null, canvas = null, observer = null, raf = 0;
  let ready = false, loading = false, failed = false, destroyed = false;
  let emotion = "neutral", state = "ready", voice = 0, mouth = 0, blink = 0, viseme = "neutral";
  let speechText = "", speechProgress = 0, targetX = 0, targetY = 0, gazeX = 0, gazeY = 0;
  let blinkAt = 0, blinkStart = -1, startAt = 0, lastFrame = 0, lastAnimTime = 0, frameCount = 0;
  let debugError = "", animationMixer = null, activeAction = null, cameraTarget = null, cameraDistance = 1.28, headDiagnostics = null, modelBoundsInfo = null, modelBaseRotation = null;

  function loadThree() {
    if (THREE && FBXLoader) return Promise.resolve();
    return Promise.all([
      import(THREE_CDN + "/build/three.module.js"),
      import(THREE_CDN + "/examples/jsm/loaders/FBXLoader.js")
    ]).then(([three, loader]) => { THREE = three; FBXLoader = loader.FBXLoader; });
  }

  function normalizeName(value) {
    return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function setMorph(name, value) {
    const wanted = normalizeName(name);
    for (const map of morphMaps) {
      const key = map.keys.find(k => normalizeName(k) === wanted);
      if (key !== undefined) map.mesh.morphTargetInfluences[map.mesh.morphTargetDictionary[key]] = Math.max(0, Math.min(1, value));
    }
  }

  function buildMorphMaps() {
    morphMeshes = [];
    morphMaps = [];
    model.traverse(node => {
      if (!node.isMesh || !node.morphTargetDictionary || !node.morphTargetInfluences) return;
      const keys = Object.keys(node.morphTargetDictionary);
      if (!keys.length) return;
      morphMeshes.push(node);
      morphMaps.push({ mesh: node, keys });
      node.morphTargetInfluences.fill(0);
    });
    if (!morphMeshes.length) throw new Error("مدل فوتوگرامتری بدون blendshape چهره بارگذاری شد.");
  }

  function findHead() {
    const bones = [];
    model.traverse(node => { if (node.isBone) bones.push(node); });
    headBone = bones.find(node => /^(head|headend|mixamorighead)$/i.test(node.name)) ||
      bones.find(node => /head/i.test(node.name));
    if (!headBone) throw new Error("استخوان Head در ریگ مدل پیدا نشد.");
    model.updateMatrixWorld(true);
    headBaseRotation = headBone.rotation.clone();
    const headPosition = headBone.getWorldPosition(new THREE.Vector3());
    const eyeBones = bones.filter(node => /eye/i.test(node.name) && !/eyelid|brow/i.test(node.name));
    let forward = new THREE.Vector3(0, 0, 1).applyQuaternion(headBone.getWorldQuaternion(new THREE.Quaternion()));
    if (eyeBones.length >= 2) {
      const eyeCenter = new THREE.Vector3();
      eyeBones.forEach(node => eyeCenter.add(node.getWorldPosition(new THREE.Vector3())));
      eyeCenter.multiplyScalar(1 / eyeBones.length);
      const eyeDirection = eyeCenter.sub(headPosition);
      if (eyeDirection.lengthSq() > 0.000001) forward = eyeDirection.normalize();
    }
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) forward.set(0, 0, 1);
    forward.normalize();
    headDiagnostics = { bone: headBone.name, headPosition: headPosition.toArray(), eyeBones: eyeBones.map(node => node.name), eyeCenter: eyeBones.length >= 2 ? eyeBones.reduce((v,node) => v.add(node.getWorldPosition(new THREE.Vector3())), new THREE.Vector3()).multiplyScalar(1 / eyeBones.length).toArray() : null, forward: forward.toArray() };
    return { position: headPosition, forward };
  }

  function buildParticles(center) {
    const count = 360, positions = new Float32Array(count * 3), sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const t = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.5) * 0.46;
      const radius = 0.18 + Math.random() * 0.16;
      positions[i * 3] = Math.cos(t) * radius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(t) * radius * 0.42;
      sizes[i] = 0.7 + Math.random() * 1.5;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    particleMaterial = new THREE.PointsMaterial({
      color: COLORS[emotion], size: 0.005, transparent: true,
      opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending,
      sizeAttenuation: true
    });
    particles = new THREE.Points(geometry, particleMaterial);
    particles.position.copy(center).add(new THREE.Vector3(0, 0, -0.24));
    scene.add(particles);
  }

  function setEmotionColor() {
    const color = COLORS[emotion] || COLORS.neutral;
    if (particleMaterial) particleMaterial.color.setHex(color);
    if (rimLight) rimLight.color.setHex(color);
  }

  function applyMorphs(now) {
    const open = Math.max(voice * 0.88, mouth);
    setMorph("jawOpen", open);
    setMorph("mouthFunnel", viseme === "round" ? Math.max(0.22, open * 0.55) : 0);
    setMorph("mouthPucker", viseme === "pucker" ? Math.max(0.18, open * 0.42) : 0);
    setMorph("mouthClose", open < 0.10 ? 0.16 : 0);
    setMorph("mouthSmileLeft", emotion === "joy" ? 0.34 : 0);
    setMorph("mouthSmileRight", emotion === "joy" ? 0.34 : 0);
    setMorph("mouthFrownLeft", emotion === "sad" || emotion === "empathy" ? 0.24 : 0);
    setMorph("mouthFrownRight", emotion === "sad" || emotion === "empathy" ? 0.24 : 0);
    setMorph("browInnerUp", emotion === "surprise" || emotion === "empathy" ? 0.25 : 0);
    setMorph("browDownLeft", emotion === "anger" ? 0.24 : 0);
    setMorph("browDownRight", emotion === "anger" ? 0.24 : 0);
    setMorph("eyeBlinkLeft", blink);
    setMorph("eyeBlinkRight", blink);
    if (particles) {
      particles.rotation.y = Math.sin((now - startAt) * 0.00018) * 0.12 + gazeX * 0.035;
      particles.rotation.z = Math.sin((now - startAt) * 0.00013) * 0.035;
    }
  }

  function updateBlink(now) {
    if (blinkStart < 0 && now >= blinkAt) blinkStart = now;
    if (blinkStart >= 0) {
      const elapsed = now - blinkStart;
      blink = elapsed < 90 ? elapsed / 90 : elapsed < 190 ? 1 - (elapsed - 90) / 100 : 0;
      if (elapsed >= 190) {
        blinkStart = -1;
        blinkAt = now + 2600 + Math.random() * 2600;
      }
    } else blink = 0;
  }

  function resize() {
    if (!renderer || !host || !camera || destroyed) return;
    const rect = host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const compact = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(innerWidth || 999, innerHeight || 999) < 900;
    const dpr = Math.min(devicePixelRatio || 1, compact ? 0.8 : 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
  }

  function draw(now) {
    if (!renderer || !scene || !camera || destroyed || !ready) return;
    const compact = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(innerWidth || 999, innerHeight || 999) < 900;
    if (now - lastFrame < (compact ? 33.3 : 16.7)) { raf = requestAnimationFrame(draw); return; }
    gazeX += (targetX - gazeX) * 0.07;
    gazeY += (targetY - gazeY) * 0.07;
    updateBlink(now);
    if (animationMixer) {
      const delta = lastAnimTime ? Math.min(0.05, (now - lastAnimTime) / 1000) : 0;
      animationMixer.update(delta);
    }
    lastAnimTime = now;
    if (model && modelBaseRotation) {
      model.rotation.copy(modelBaseRotation);
      model.rotation.y += gazeX * 0.035;
      model.rotation.x -= gazeY * 0.018;
    }
    applyMorphs(now);
    renderer.render(scene, camera);
    lastFrame = now;
    frameCount++;
    if (canvas) {
      canvas.dataset.ready = "1";
      canvas.dataset.frames = String(frameCount);
      canvas.dataset.renderer = "renderpeople-sophia-photogrammetry";
      canvas.dataset.state = state;
    }
    raf = requestAnimationFrame(draw);
  }

  function pointerMove(event) {
    if (!host) return;
    const rect = host.getBoundingClientRect();
    targetX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    targetY = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
  }

  function pointerLeave() { targetX = 0; targetY = 0; }

  function fallback(error) {
    debugError = error && error.message ? error.message : String(error);
    failed = true;
    if (canvas) { canvas.dataset.ready = "0"; canvas.dataset.renderer = "fallback"; }
    console.error("Cora photogrammetry avatar:", error);
    if (previousFace && typeof previousFace.mount === "function") {
      window.CoraFace = previousFace;
      previousFace.mount(host);
    }
  }

  async function initialize() {
    if (loading || ready || destroyed) return;
    loading = true;
    try {
      await loadThree();
      if (destroyed) return;
      const loader = new FBXLoader();
      loader.setCrossOrigin("anonymous");
      try {
        model = await loader.loadAsync(MODEL_URL);
      } catch (cdnError) {
        model = await loader.loadAsync(RAW_MODEL_URL);
      }
      if (destroyed) return;
      model.name = "CoraRenderpeopleSophia";
      // This Renderpeople FBX is Z-up; rotate its body axis into Three.js Y-up before fitting.
      model.rotation.x = Math.PI / 2;
      modelBaseRotation = model.rotation.clone();
      model.updateMatrixWorld(true);
      const initialBounds = new THREE.Box3().setFromObject(model);
      const initialSize = initialBounds.getSize(new THREE.Vector3());
      if (!initialSize.y || !Number.isFinite(initialSize.y)) throw new Error("ابعاد مدل دریافت نشد.");
      const scale = 1.72 / initialSize.y;
      model.scale.setScalar(scale);
      model.position.y = -initialBounds.min.y * scale;
      model.updateMatrixWorld(true);
      const fittedBounds = new THREE.Box3().setFromObject(model);
      modelBoundsInfo = { min: fittedBounds.min.toArray(), max: fittedBounds.max.toArray(), size: fittedBounds.getSize(new THREE.Vector3()).toArray(), center: fittedBounds.getCenter(new THREE.Vector3()).toArray() };

      scene = new THREE.Scene();
      const stageWidth = host.clientWidth || 600, stageHeight = host.clientHeight || 700;
      camera = new THREE.PerspectiveCamera(29, stageWidth / stageHeight, 0.01, 100);
      const head = findHead();
      cameraDistance = 0.80;
      cameraTarget = head.position.clone().add(new THREE.Vector3(0, 0.065, 0));
      const faceTarget = cameraTarget;
      camera.position.copy(faceTarget).add(head.forward.clone().multiplyScalar(cameraDistance));
      camera.position.y += 0.015;
      camera.lookAt(faceTarget);

      const ambient = new THREE.HemisphereLight(0xcbd5ff, 0x211c2b, 1.25);
      scene.add(ambient);
      const key = new THREE.DirectionalLight(0xffe4d1, 1.8);
      key.position.copy(head.position).add(new THREE.Vector3(-1.8, 2.0, 2.4));
      scene.add(key);
      const fill = new THREE.DirectionalLight(0x9ba9e8, 0.7);
      fill.position.copy(head.position).add(new THREE.Vector3(2.0, 0.4, 1.8));
      scene.add(fill);
      rimLight = new THREE.DirectionalLight(COLORS.neutral, 0.85);
      rimLight.position.copy(head.position).add(new THREE.Vector3(0.5, 1.5, -1.8));
      scene.add(rimLight);

      model.traverse(node => {
        if (!node.isMesh) return;
        node.frustumCulled = false;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        mats.forEach(mat => {
          if (!mat) return;
          if ("roughness" in mat) mat.roughness = Math.max(0.42, mat.roughness || 0.6);
          if ("metalness" in mat) mat.metalness = 0;
          mat.needsUpdate = true;
        });
      });
      buildMorphMaps();
      scene.add(model);
      buildParticles(head.position);
      if (model.animations && model.animations.length) {
        animationMixer = new THREE.AnimationMixer(model);
        activeAction = animationMixer.clipAction(model.animations[0]);
        activeAction.play();
      }

      renderer = new THREE.WebGLRenderer({
        canvas, alpha: true, antialias: false, powerPreference: "low-power",
        premultipliedAlpha: false
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.setClearColor(0x000000, 0);
      resize();
      const status = document.getElementById("coraState");
      if (status) status.textContent = "آماده‌ام";
      ready = true;
      startAt = performance.now();
      blinkAt = startAt + 1100;
      lastAnimTime = startAt;
      canvas.dataset.ready = "1";
      canvas.dataset.renderer = "renderpeople-sophia-photogrammetry";
      raf = requestAnimationFrame(draw);
    } catch (error) {
      fallback(error);
    } finally { loading = false; }
  }

  function mount(target) {
    host = target || document.querySelector(".portrait-stage");
    canvas = document.getElementById("entityCgi");
    if (!host || !canvas) return false;
    destroyed = false;
    failed = false;
    host.removeEventListener("pointermove", pointerMove);
    host.removeEventListener("pointerleave", pointerLeave);
    host.addEventListener("pointermove", pointerMove, { passive: true });
    host.addEventListener("pointerleave", pointerLeave, { passive: true });
    if (observer) observer.disconnect();
    if (window.ResizeObserver) {
      observer = new ResizeObserver(resize);
      observer.observe(host);
    } else window.addEventListener("resize", resize);
    if (!ready && !loading) initialize();
    else resize();
    return true;
  }

  function setEmotion(value) {
    emotion = COLORS[value] ? value : "neutral";
    setEmotionColor();
    if (ready) applyMorphs(performance.now());
  }

  function setState(value) { state = String(value || "ready"); if (canvas) canvas.dataset.state = state; }
  function setVoiceLevel(value) { voice = Math.max(0, Math.min(1, Number(value) || 0)); if (voice > 0.025) state = "speaking"; }
  function setSpeechText(value) { speechText = String(value || ""); speechProgress = 0; mouth = 0; viseme = "neutral"; }
  function setSpeechProgress(value) {
    speechProgress = Math.max(0, Math.min(1, Number(value) || 0));
    const ch = speechText[Math.min(speechText.length - 1, Math.floor(speechProgress * Math.max(1, speechText.length)))] || "";
    viseme = /[وؤ]/.test(ch) ? "round" : /[یيئ]/.test(ch) ? "pucker" : "neutral";
    mouth = /[اآأإعحخ]/.test(ch) ? 0.56 : /[وؤ]/.test(ch) ? 0.34 : /[بم]/.test(ch) ? 0.02 : 0.22;
  }

  function destroy() {
    destroyed = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (observer) observer.disconnect();
    observer = null;
    if (host) {
      host.removeEventListener("pointermove", pointerMove);
      host.removeEventListener("pointerleave", pointerLeave);
    }
    window.removeEventListener("resize", resize);
    if (activeAction) activeAction.stop();
    if (animationMixer) animationMixer.stopAllAction();
    if (scene) {
      scene.traverse(node => {
        if (node.geometry) node.geometry.dispose();
        const mats = Array.isArray(node.material) ? node.material : (node.material ? [node.material] : []);
        mats.forEach(mat => { if (mat) { for (const key of Object.keys(mat)) if (mat[key] && mat[key].isTexture) mat[key].dispose(); mat.dispose(); } });
      });
      scene.clear();
    }
    if (renderer) { renderer.dispose(); renderer.forceContextLoss(); }
    renderer = null; scene = null; camera = null; model = null; particles = null;
    headBone = null; morphMeshes = []; morphMaps = []; animationMixer = null; activeAction = null; modelBaseRotation = null;
    ready = false; loading = false; failed = false; frameCount = 0;
    if (canvas) { canvas.dataset.ready = "0"; canvas.dataset.renderer = "unmounted"; }
    if (previousFace && typeof previousFace.destroy === "function") previousFace.destroy();
  }

  function debugCamera(direction) {
    if (!camera || !cameraTarget || !ready) return false;
    const axes = { positiveZ: [0,0,1], negativeZ: [0,0,-1], positiveX: [1,0,0], negativeX: [-1,0,0], fullPositiveZ:[0,0,1], fullNegativeZ:[0,0,-1], fullPositiveX:[1,0,0], fullNegativeX:[-1,0,0], fullPositiveY:[0,1,0], fullNegativeY:[0,-1,0] };
    const axis = axes[direction];
    if (!axis) return false;
    const full = direction.startsWith("full");
    const target = full && modelBoundsInfo ? new THREE.Vector3(...modelBoundsInfo.center) : cameraTarget;
    const distance = full ? 14 : cameraDistance;
    camera.position.copy(target).add(new THREE.Vector3(axis[0], axis[1], axis[2]).multiplyScalar(distance));
    camera.lookAt(target);
    renderer.render(scene, camera);
    return true;
  }

  function getDebugInfo() {
    return {
      ready, loading, failed, error: debugError,
      renderer: canvas ? canvas.dataset.renderer : "unmounted",
      frames: frameCount, meshCount: morphMeshes.length,
      morphNames: morphMaps.flatMap(map => map.keys),
      headBone: headBone ? headBone.name : null,
      animationClips: model && model.animations ? model.animations.map(clip => clip.name) : [],
      state, emotion, modelUrl: MODEL_URL,
      headPosition: headBone ? headBone.getWorldPosition(new THREE.Vector3()).toArray() : null,
      cameraPosition: camera ? camera.position.toArray() : null,
      cameraTarget: cameraTarget ? cameraTarget.toArray() : null,
      headDiagnostics, modelBoundsInfo
    };
  }

  window.CoraFace = { mount, setEmotion, setState, setVoiceLevel, setSpeechText, setSpeechProgress, destroy, getDebugInfo, debugCamera };
})(window, document);
