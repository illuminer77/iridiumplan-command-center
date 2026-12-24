/* CoraFace — real-time 3D FaceCap head with ARKit-style morph targets. */
(function (window, document) {
  "use strict";

  const THREE_VERSION = "0.180.0";
  const MODEL_URL = new URL("./assets/facecap.glb", document.baseURI).href;
  const CDN = "https://cdn.jsdelivr.net/npm/three@" + THREE_VERSION;
  const EMOTIONS = {
    neutral: 0xb8a3ff,
    joy: 0xf1c17a,
    sad: 0x77a6df,
    anger: 0xef727d,
    empathy: 0xa98bd8,
    surprise: 0x74d8e7,
    focus: 0x79cdbb
  };

  let THREE = null, GLTFLoader = null, KTX2Loader = null, MeshoptDecoder = null, RoomEnvironment = null;
  let runtimePromise = null, renderer = null, scene = null, camera = null, root = null;
  let faceMeshes = [], morphMaps = [], aura = null, auraMaterial = null, rimLight = null;
  let host = null, canvas = null, resizeObserver = null, raf = 0;
  let initialized = false, modelReady = false, destroyed = false, visible = true;
  let lastFrame = 0, startTime = 0, blinkAt = 0, blinkStart = -1, blink = 0;
  let voice = 0, voiceSmooth = 0, mouth = 0, mouthSmooth = 0;
  let emotion = "neutral", state = "ready", speechText = "", speechProgress = 0;
  let viseme = "neutral", gazeX = 0, gazeY = 0, targetX = 0, targetY = 0;
  let frames = 0, errorText = "", sceneNodes = [], meshInfo = [];

  function loadRuntime() {
    if (runtimePromise) return runtimePromise;
    runtimePromise = Promise.all([
      import(CDN + "/build/three.module.js"),
      import(CDN + "/examples/jsm/loaders/GLTFLoader.js"),
      import(CDN + "/examples/jsm/loaders/KTX2Loader.js"),
      import(CDN + "/examples/jsm/libs/meshopt_decoder.module.js"),
      import(CDN + "/examples/jsm/environments/RoomEnvironment.js")
    ]).then(([three, gltf, ktx2, meshopt, room]) => {
      THREE = three;
      GLTFLoader = gltf.GLTFLoader;
      KTX2Loader = ktx2.KTX2Loader;
      MeshoptDecoder = meshopt.MeshoptDecoder;
      RoomEnvironment = room.RoomEnvironment;
      return true;
    });
    return runtimePromise;
  }

  function normalizedMorph(value) {
    return String(value || "").toLowerCase().replace(/^blendshape1[._]/, "").replace(/[^a-z0-9]/g, "");
  }

  function setMorph(name, value) {
    const target = normalizedMorph(name);
    for (let i = 0; i < morphMaps.length; i++) {
      const map = morphMaps[i];
      const key = map.keys.find(k => normalizedMorph(k) === target);
      if (key !== undefined) {
        map.mesh.morphTargetInfluences[map.mesh.morphTargetDictionary[key]] = Math.max(0, Math.min(1, value));
      }
    }
  }

  function buildAura() {
    const count = 104;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = i * 2.399963229728653;
      const y = -0.95 + (i / (count - 1)) * 1.9;
      const radius = 1.02 + 0.18 * Math.sin(i * 1.73);
      positions[i * 3] = Math.cos(a) * radius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = -0.22 + Math.sin(a) * 0.28;
      sizes[i] = 0.45 + (i % 5) * 0.12;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    auraMaterial = new THREE.PointsMaterial({
      color: EMOTIONS.neutral,
      size: 0.014,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending
    });
    aura = new THREE.Points(geometry, auraMaterial);
    aura.renderOrder = 2;
    scene.add(aura);
  }

  function buildHair() {
    if (!root) return;
    const hairMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x261d1b,
      roughness: 0.78,
      metalness: 0,
      sheen: 0.24,
      sheenColor: new THREE.Color(0x785343),
      side: THREE.DoubleSide
    });
    const capGeometry = new THREE.SphereGeometry(1, 64, 40, 0, Math.PI * 2, 0, 1.36);
    capGeometry.scale(0.98, 0.92, 0.86);
    const cap = new THREE.Mesh(capGeometry, hairMaterial);
    cap.name = "cora-hair-cap";
    cap.position.set(0, 0.35, -0.10);
    cap.renderOrder = 1;
    root.add(cap);

    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.72, 0.52, 0.08),
        new THREE.Vector3(side * 0.89, 0.20, 0.04),
        new THREE.Vector3(side * 0.91, -0.18, -0.02),
        new THREE.Vector3(side * 0.78, -0.58, -0.08)
      ]);
      const lock = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.055, 10, false), hairMaterial);
      lock.name = side < 0 ? "cora-hair-lock-left" : "cora-hair-lock-right";
      lock.renderOrder = 1;
      root.add(lock);
    }
  }

  function applyEmotion() {
    const color = EMOTIONS[emotion] || EMOTIONS.neutral;
    if (auraMaterial) auraMaterial.color.setHex(color);
    if (rimLight) rimLight.color.setHex(color);
    if (scene && scene.fog) scene.fog.color.setHex(0x090b18);
  }

  function createScene() {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: false,
      antialias: false,
      depth: true,
      stencil: false,
      powerPreference: "low-power"
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.setClearColor(0x080912, 1);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080912);
    scene.fog = new THREE.Fog(0x090b18, 6, 13);
    const environment = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(environment, 0.04).texture;
    scene.environmentIntensity = 0.82;
    pmrem.dispose();

    const hemisphere = new THREE.HemisphereLight(0xffe9dc, 0x151a2a, 1.25);
    scene.add(hemisphere);

    const key = new THREE.DirectionalLight(0xffe0cb, 2.05);
    key.position.set(-2.8, 3.1, 4.4);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0x9aa9e8, 0.72);
    fill.position.set(3.0, 0.8, 2.8);
    scene.add(fill);

    rimLight = new THREE.DirectionalLight(EMOTIONS.neutral, 1.18);
    rimLight.position.set(0.5, 2.3, -3.2);
    scene.add(rimLight);

    camera = new THREE.PerspectiveCamera(37, 1, 0.1, 30);
    camera.position.set(0, 0.05, 3.9);
    camera.lookAt(0, 0.05, 0);

    buildAura();
    applyEmotion();
  }

  function loadModel() {
    const ktx2 = new KTX2Loader()
      .setTranscoderPath(CDN + "/examples/jsm/libs/basis/")
      .detectSupport(renderer);
    const loader = new GLTFLoader()
      .setKTX2Loader(ktx2)
      .setMeshoptDecoder(MeshoptDecoder);

    return new Promise((resolve, reject) => {
      loader.load(MODEL_URL, gltf => {
        root = gltf.scene;
        const bounds = new THREE.Box3().setFromObject(root);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        root.position.sub(center);
        root.traverse(node => {
          if (node.name) sceneNodes.push(node.name);
          if (!node.isMesh) return;
          meshInfo.push({ name: node.name, material: (Array.isArray(node.material) ? node.material : [node.material]).map(m => m && m.name).filter(Boolean) });
          if (node.morphTargetDictionary && node.morphTargetInfluences) {
            faceMeshes.push(node);
            morphMaps.push({ mesh: node, keys: Object.keys(node.morphTargetDictionary) });
            node.morphTargetInfluences.fill(0);
          }
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          const tunedMaterials = materials.map(material => {
            if (!material) return material;
            const tuned = material.clone();
            if ("roughness" in tuned) tuned.roughness = node.name === "mesh_0" || node.name === "mesh_1" ? 0.32 : 0.66;
            if ("metalness" in tuned) tuned.metalness = 0;
            if ("envMapIntensity" in tuned) tuned.envMapIntensity = 0.82;
            if (tuned.color) {
              if (node.name === "mesh_0" || node.name === "mesh_1") tuned.color.multiply(new THREE.Color(0xfff4ec));
              else if (node.name === "mesh_2") tuned.color.multiply(new THREE.Color(0xffe0cf));
              else if (node.name === "mesh_3") tuned.color.multiply(new THREE.Color(0xffe9ce));
            }
            tuned.needsUpdate = true;
            return tuned;
          });
          node.material = Array.isArray(node.material) ? tunedMaterials : tunedMaterials[0];
        });
        if (!faceMeshes.length) {
          reject(new Error("FaceCap model loaded without facial morph targets."));
          return;
        }
        scene.add(root);
        buildHair();
        const distance = Math.max(size.y * 1.68, size.z * 1.62, 3.55);
        camera.position.set(0, size.y * 0.015, distance);
        camera.lookAt(0, 0, 0);
        camera.near = 0.05;
        camera.far = 30;
        camera.updateProjectionMatrix();
        modelReady = true;
        canvas.dataset.renderer = "threejs-facecap-morph";
        canvas.dataset.ready = "1";
        canvas.setAttribute("aria-label", "چهره سه‌بعدی زنده Cora");
        applyEmotion();
        resolve(gltf);
      }, undefined, reject);
    });
  }

  async function initialize() {
    try {
      await loadRuntime();
      if (destroyed) return;
      createScene();
      initialized = true;
      const gltf = await loadModel();
      if (gltf && !destroyed) {
        startTime = performance.now();
        blinkAt = startTime + 1300;
        resize();
        start();
        const status = document.getElementById("coraState");
        if (status) status.textContent = "آماده‌ام";
      }
    } catch (error) {
      errorText = error && error.message ? error.message : String(error);
      if (canvas) {
        canvas.dataset.ready = "0";
        canvas.dataset.renderer = "unavailable";
        canvas.setAttribute("aria-label", "چهره سه‌بعدی Cora بارگذاری نشد");
      }
      const status = document.getElementById("coraState");
      if (status) status.textContent = "خطا در بارگذاری چهره سه‌بعدی";
      console.error("Cora 3D face:", error);
    }
  }

  function resize() {
    if (!renderer || !host || destroyed) return;
    const rect = host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const quality = Math.min(1, 620 / Math.max(rect.width, rect.height));
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.12);
    const width = Math.max(1, Math.round(rect.width * quality * pixelRatio * 0.88));
    const height = Math.max(1, Math.round(rect.height * quality * pixelRatio * 0.88));
    if (canvas.width !== width || canvas.height !== height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    start();
  }

  function updateBlink(now) {
    if (blinkStart < 0 && now >= blinkAt) blinkStart = now;
    if (blinkStart >= 0) {
      const elapsed = now - blinkStart;
      blink = elapsed < 85 ? elapsed / 85 : elapsed < 175 ? 1 - (elapsed - 85) / 90 : 0;
      if (elapsed >= 175) {
        blinkStart = -1;
        blinkAt = now + 2900 + Math.random() * 2500;
      }
    } else blink = 0;
  }

  function updateMorphs() {
    if (!modelReady) return;
    const open = Math.max(mouthSmooth, voiceSmooth * 0.88);
    setMorph("jawOpen", open);
    setMorph("mouthFunnel", viseme === "round" ? Math.max(0.35, open * 0.55) : 0);
    setMorph("mouthPucker", viseme === "pucker" ? Math.max(0.32, open * 0.5) : 0);
    setMorph("mouthClose", open < 0.08 ? 0.12 : 0);
    setMorph("eyeBlink_L", blink);
    setMorph("eyeBlink_R", blink);
    setMorph("eyeLookOut_L", Math.max(0, gazeX) * 0.32);
    setMorph("eyeLookIn_L", Math.max(0, -gazeX) * 0.32);
    setMorph("eyeLookIn_R", Math.max(0, gazeX) * 0.32);
    setMorph("eyeLookOut_R", Math.max(0, -gazeX) * 0.32);
    setMorph("eyeLookUp_L", Math.max(0, -gazeY) * 0.25);
    setMorph("eyeLookUp_R", Math.max(0, -gazeY) * 0.25);
    setMorph("eyeLookDown_L", Math.max(0, gazeY) * 0.25);
    setMorph("eyeLookDown_R", Math.max(0, gazeY) * 0.25);
    setMorph("mouthSmile_L", emotion === "joy" ? 0.32 : 0);
    setMorph("mouthSmile_R", emotion === "joy" ? 0.32 : 0);
    setMorph("mouthFrown_L", emotion === "sad" || emotion === "empathy" ? 0.18 : 0);
    setMorph("mouthFrown_R", emotion === "sad" || emotion === "empathy" ? 0.18 : 0);
    setMorph("browInnerUp", emotion === "surprise" || emotion === "empathy" ? 0.24 : 0);
    setMorph("browDown_L", emotion === "anger" ? 0.2 : 0);
    setMorph("browDown_R", emotion === "anger" ? 0.2 : 0);
  }

  function draw(now) {
    if (!renderer || !scene || !camera || destroyed) return;
    voiceSmooth += (voice - voiceSmooth) * 0.28;
    mouthSmooth += (mouth - mouthSmooth) * 0.24;
    gazeX += (targetX - gazeX) * 0.07;
    gazeY += (targetY - gazeY) * 0.07;
    if (modelReady) {
      updateBlink(now);
      updateMorphs();
      root.rotation.y += (targetX * 0.13 - root.rotation.y) * 0.035;
      root.rotation.x += (-targetY * 0.055 - root.rotation.x) * 0.035;
    }
    if (aura) {
      aura.rotation.y = Math.sin((now - startTime) * 0.00016) * 0.10;
      aura.rotation.z = Math.sin((now - startTime) * 0.00012) * 0.025;
      auraMaterial.opacity = 0.48 + Math.min(0.18, voiceSmooth * 0.18);
    }
    renderer.render(scene, camera);
    frames++;
    canvas.dataset.frames = String(frames);
    canvas.dataset.state = state;
    lastFrame = now;
  }

  function tick(now) {
    raf = 0;
    if (destroyed || !visible || !renderer) return;
    if (now - lastFrame < 32) { start(); return; }
    draw(now);
    start();
  }

  function start() {
    if (!raf && !destroyed && visible && renderer) raf = window.requestAnimationFrame(tick);
  }

  function pointerMove(event) {
    if (!host) return;
    const rect = host.getBoundingClientRect();
    targetX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    targetY = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
  }

  function pointerLeave() { targetX = 0; targetY = 0; }
  function onVisibility() {
    visible = !document.hidden;
    if (!visible && raf) { cancelAnimationFrame(raf); raf = 0; }
    else if (visible) { lastFrame = 0; start(); }
  }

  function mount(target) {
    destroyed = false;
    host = target || document.querySelector(".portrait-stage");
    canvas = document.getElementById("entityCgi");
    if (!host || !canvas) return false;
    visible = !document.hidden;
    if (host) {
      host.removeEventListener("pointermove", pointerMove);
      host.removeEventListener("pointerleave", pointerLeave);
      host.addEventListener("pointermove", pointerMove, { passive: true });
      host.addEventListener("pointerleave", pointerLeave, { passive: true });
    }
    document.removeEventListener("visibilitychange", onVisibility);
    document.addEventListener("visibilitychange", onVisibility);
    if (resizeObserver) resizeObserver.disconnect();
    if (window.ResizeObserver) {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
    } else window.addEventListener("resize", resize);
    if (modelReady) { resize(); start(); }
    else if (!initialized) initialize();
    else if (errorText) {
      canvas.dataset.ready = "0";
      canvas.dataset.renderer = "unavailable";
    }
    return true;
  }

  function setEmotion(value) {
    emotion = EMOTIONS[value] ? value : "neutral";
    applyEmotion();
    start();
  }
  function setState(value) { state = String(value || "ready"); start(); }
  function setVoiceLevel(value) {
    voice = Math.max(0, Math.min(1, Number(value) || 0));
    if (voice > 0.025) { state = "speaking"; start(); }
  }
  function setSpeechText(value) { speechText = String(value || ""); speechProgress = 0; mouth = 0; viseme = "neutral"; }
  function setSpeechProgress(value) {
    speechProgress = Math.max(0, Math.min(1, Number(value) || 0));
    const char = speechText[Math.min(speechText.length - 1, Math.floor(speechProgress * Math.max(1, speechText.length)))] || "";
    viseme = /[وؤ]/.test(char) ? "round" : /[یيئ]/.test(char) ? "pucker" : "neutral";
    mouth = /[اآأإعحخ]/.test(char) ? 0.58 : /[بم]/.test(char) ? 0.035 : 0.28;
    start();
  }
  function destroy() {
    destroyed = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (resizeObserver) resizeObserver.disconnect();
    resizeObserver = null;
    if (host) {
      host.removeEventListener("pointermove", pointerMove);
      host.removeEventListener("pointerleave", pointerLeave);
    }
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("resize", resize);
    voice = 0; voiceSmooth = 0; mouth = 0; mouthSmooth = 0; blink = 0; state = "ready";
    if (modelReady) updateMorphs();
  }
  function getDebugInfo() {
    return {
      ready: modelReady,
      renderer: canvas ? canvas.dataset.renderer : "unmounted",
      frames,
      state,
      morphNames: morphMaps.flatMap(map => map.keys),
      nodes: sceneNodes.slice(),
      meshes: meshInfo.slice(),
      jawOpen: Math.max(mouthSmooth, voiceSmooth * 0.88),
      error: errorText
    };
  }

  window.CoraFace = { mount, setEmotion, setState, setVoiceLevel, setSpeechText, setSpeechProgress, destroy, getDebugInfo };
})(window, document);
