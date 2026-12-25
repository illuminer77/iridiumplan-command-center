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
  let faceMeshes = [], morphMaps = [], sourceMeshes = [], particleGroups = [], particleMaterial = null, particleCount = 0, aura = null, auraMaterial = null, rimLight = null;
  let host = null, canvas = null, resizeObserver = null, raf = 0;
  let leftEyeGroup = null, rightEyeGroup = null, leftEyeBase = null, rightEyeBase = null, mouthSeal = null, mouthLine = null, teethMesh = null;
  let initialized = false, modelReady = false, destroyed = false, visible = true;
  let lastFrame = 0, lastParticleUpdate = 0, startTime = 0, blinkAt = 0, blinkStart = -1, blink = 0;
  let voice = 0, voiceSmooth = 0, mouth = 0, mouthSmooth = 0;
  let emotion = "neutral", state = "ready", speechText = "", speechProgress = 0;
  let viseme = "neutral", gazeX = 0, gazeY = 0, targetX = 0, targetY = 0;
  let frames = 0, errorText = "", sceneNodes = [], meshInfo = [], touchResetTimer = 0;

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
        map.mesh.morphTargetInfluences[map.mesh.morphTargetDictionary[key]] = target === "jawopen" ? Math.max(-1, Math.min(1, value)) : Math.max(0, Math.min(1, value));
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
    root.updateWorldMatrix(true, true);
    const head = root.getObjectByName("mesh_2");
    if (!head) return;

    // Derive the hairstyle from the real head bounds instead of assuming
    // a fixed model scale. The previous hair routine was never called.
    const worldBounds = new THREE.Box3().setFromObject(head);
    const min = root.worldToLocal(worldBounds.min.clone());
    const max = root.worldToLocal(worldBounds.max.clone());
    const width = Math.max(0.5, max.x - min.x);
    const height = Math.max(0.7, max.y - min.y);
    const depth = Math.max(0.45, max.z - min.z);
    const cx = (min.x + max.x) * 0.5;
    const cy = (min.y + max.y) * 0.5;
    const cz = (min.z + max.z) * 0.5;

    const hairMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x211815,
      roughness: 0.82,
      metalness: 0,
      sheen: 0.38,
      sheenColor: new THREE.Color(0x6f4938),
      clearcoat: 0.08,
      clearcoatRoughness: 0.72,
      side: THREE.DoubleSide
    });
    const strandMaterial = new THREE.MeshStandardMaterial({
      color: 0x30211d,
      roughness: 0.7,
      metalness: 0.02,
      side: THREE.DoubleSide
    });

    // Opaque scalp volume: visible under normal lighting, not a transparent halo.
    const capGeometry = new THREE.SphereGeometry(1, 72, 48, 0, Math.PI * 2, 0, 1.62);
    const cap = new THREE.Mesh(capGeometry, hairMaterial);
    cap.name = "cora-hair-cap";
    cap.scale.set(width * 0.53, height * 0.24, depth * 0.61);
    cap.position.set(cx, max.y - height * 0.24, cz - depth * 0.08);
    cap.renderOrder = 1;
    root.add(cap);

    // Layered side locks give the head a readable silhouette and hair length.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 11; i++) {
        const t = i / 10;
        const x = side * width * (0.39 + t * 0.10);
        const z = cz + depth * (0.12 - t * 0.20);
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(cx + side * width * 0.27, max.y - height * (0.04 + t * 0.05), cz + depth * 0.20),
          new THREE.Vector3(cx + side * width * 0.43, cy + height * 0.23, cz + depth * 0.19),
          new THREE.Vector3(x, cy - height * 0.03, z + depth * 0.06),
          new THREE.Vector3(side * width * (0.43 + t * 0.05) + cx, min.y + height * (0.22 - t * 0.05), cz - depth * 0.03)
        ]);
        const strand = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 32, width * (0.0032 + (i % 3) * 0.0007), 7, false),
          i % 3 === 0 ? hairMaterial : strandMaterial
        );
        strand.name = "cora-hair-side-" + (side < 0 ? "left-" : "right-") + i;
        strand.renderOrder = 1;
        root.add(strand);
      }
    }

    // Fine swept strands across the crown; keep the brow and eyes unobstructed.
    for (let i = 0; i < 17; i++) {
      const t = i / 16;
      const side = t * 2 - 1;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cx + side * width * 0.34, max.y - height * 0.12, cz + depth * 0.05),
        new THREE.Vector3(cx + side * width * 0.22, max.y + height * 0.015, cz + depth * 0.17),
        new THREE.Vector3(cx - side * width * 0.03, max.y + height * 0.025, cz + depth * 0.20),
        new THREE.Vector3(cx - side * width * 0.20, max.y - height * 0.11, cz + depth * 0.18)
      ]);
      const strand = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 28, width * 0.0024, 6, false),
        strandMaterial
      );
      strand.name = "cora-hair-crown-" + i;
      strand.renderOrder = 2;
      root.add(strand);
    }

    // A few tapered-looking front locks create a natural hairline, not a helmet edge.
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const x = cx + (t - 0.5) * width * 0.62;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x - width * 0.035, max.y - height * 0.06, cz + depth * 0.17),
        new THREE.Vector3(x, max.y - height * 0.16, cz + depth * 0.26),
        new THREE.Vector3(x + width * 0.025, max.y - height * 0.23, cz + depth * 0.25)
      ]);
      const fringe = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 20, width * 0.0042, 7, false),
        hairMaterial
      );
      fringe.name = "cora-hair-fringe-" + i;
      fringe.renderOrder = 3;
      root.add(fringe);
    }
  }

  function buildEyes() {
    for (const side of ["Left", "Right"]) {
      const eyeMesh = root.getObjectByName(side === "Left" ? "mesh_0" : "mesh_1");
      const eyeGroup = root.getObjectByName(side === "Left" ? "grp_eyeLeft" : "grp_eyeRight");
      if (!eyeMesh || !eyeGroup) continue;
      eyeGroup.scale.multiplyScalar(0.62);
      eyeGroup.updateWorldMatrix(true, false);
      eyeMesh.updateWorldMatrix(true, false);
      const bounds = new THREE.Box3().setFromObject(eyeMesh);
      const centerWorld = bounds.getCenter(new THREE.Vector3());
      const sizeWorld = bounds.getSize(new THREE.Vector3());
      const radiusWorld = Math.max(sizeWorld.x, sizeWorld.y) * 0.5;
      const groupScale = eyeGroup.getWorldScale(new THREE.Vector3());
      const localRadius = radiusWorld / Math.max(0.0001, Math.min(groupScale.x, groupScale.y));
      const frontWorld = bounds.max.z;
      const eyeMaterials = Array.isArray(eyeMesh.material) ? eyeMesh.material : [eyeMesh.material];
      for (const material of eyeMaterials) { if (material) { material.depthTest = false; material.depthWrite = false; material.opacity = 0.98; material.needsUpdate = true; } }
      eyeMesh.renderOrder = 3;
      const toGroup = point => eyeGroup.worldToLocal(point.clone());

      const iris = new THREE.Mesh(
        new THREE.SphereGeometry(localRadius * 0.40, 24, 16),
        new THREE.MeshStandardMaterial({ color: 0x604332, roughness: 0.42, metalness: 0.02, transparent: true, opacity: 0.98, depthWrite: false, depthTest: false })
      );
      iris.name = "cora-iris-" + side.toLowerCase();
      iris.renderOrder = 4;
      iris.position.copy(toGroup(new THREE.Vector3(centerWorld.x, centerWorld.y, frontWorld + radiusWorld * 0.01)));
      eyeGroup.add(iris);

      const pupil = new THREE.Mesh(
        new THREE.SphereGeometry(localRadius * 0.20, 20, 14),
        new THREE.MeshStandardMaterial({ color: 0x100c0b, roughness: 0.22, metalness: 0.0, transparent: true, opacity: 1, depthWrite: false, depthTest: false })
      );
      pupil.name = "cora-pupil-" + side.toLowerCase();
      pupil.renderOrder = 5;
      pupil.position.copy(toGroup(new THREE.Vector3(centerWorld.x, centerWorld.y, frontWorld + radiusWorld * 0.15)));
      eyeGroup.add(pupil);

      const highlight = new THREE.Mesh(
        new THREE.SphereGeometry(localRadius * 0.065, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0xfff7e8, transparent: true, opacity: 1, depthWrite: false, depthTest: false })
      );
      highlight.name = "cora-eye-highlight-" + side.toLowerCase();
      highlight.renderOrder = 6;
      highlight.position.copy(toGroup(new THREE.Vector3(centerWorld.x - radiusWorld * 0.12, centerWorld.y + radiusWorld * 0.13, frontWorld + radiusWorld * 0.22)));
      eyeGroup.add(highlight);
    }
    leftEyeGroup = root.getObjectByName("grp_eyeLeft");
    rightEyeGroup = root.getObjectByName("grp_eyeRight");
    if (leftEyeGroup) leftEyeBase = leftEyeGroup.rotation.clone();
    if (rightEyeGroup) rightEyeBase = rightEyeGroup.rotation.clone();
  }

  function buildMouth() {
    const head = root.getObjectByName("mesh_2");
    const teeth = root.getObjectByName("mesh_3");
    teethMesh = teeth;
    if (!head || !teeth) return;
    head.updateWorldMatrix(true, false);
    teeth.updateWorldMatrix(true, false);
    const teethBounds = new THREE.Box3().setFromObject(teeth);
    const teethSize = teethBounds.getSize(new THREE.Vector3());
    const centerWorld = teethBounds.getCenter(new THREE.Vector3());
    const scaleWorld = head.getWorldScale(new THREE.Vector3());
    const frontWorld = teethBounds.max.z + 0.025;
    const localFront = head.worldToLocal(new THREE.Vector3(centerWorld.x, centerWorld.y, frontWorld));
    const widthWorld = Math.max(0.16, teethSize.x * 0.76);
    const heightWorld = Math.max(0.045, teethSize.y * 0.72);

    mouthSeal = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.MeshBasicMaterial({ color: 0xe8c0b0, transparent: true, opacity: 0.96, depthWrite: false, depthTest: false })
    );
    mouthSeal.name = "cora-mouth-seal";
    mouthSeal.renderOrder = 4;
    mouthSeal.scale.set(widthWorld / (2 * scaleWorld.x), heightWorld / (2 * scaleWorld.y), 0.008 / scaleWorld.z);
    mouthSeal.position.copy(localFront);
    head.add(mouthSeal);

    const half = widthWorld * 0.58;
    const curveWorld = [
      new THREE.Vector3(centerWorld.x - half, centerWorld.y - heightWorld * 0.02, frontWorld + 0.012),
      new THREE.Vector3(centerWorld.x - half * 0.58, centerWorld.y + heightWorld * 0.12, frontWorld + 0.014),
      new THREE.Vector3(centerWorld.x - half * 0.18, centerWorld.y + heightWorld * 0.15, frontWorld + 0.015),
      new THREE.Vector3(centerWorld.x, centerWorld.y + heightWorld * 0.08, frontWorld + 0.016),
      new THREE.Vector3(centerWorld.x + half * 0.18, centerWorld.y + heightWorld * 0.15, frontWorld + 0.015),
      new THREE.Vector3(centerWorld.x + half * 0.58, centerWorld.y + heightWorld * 0.12, frontWorld + 0.014),
      new THREE.Vector3(centerWorld.x + half, centerWorld.y - heightWorld * 0.02, frontWorld + 0.012)
    ];
    const curveLocal = curveWorld.map(point => head.worldToLocal(point));
    mouthLine = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curveLocal), 32, 0.009 / scaleWorld.x, 8, false),
      new THREE.MeshBasicMaterial({ color: 0xb97880, transparent: true, opacity: 0.98, depthWrite: false, depthTest: false })
    );
    mouthLine.name = "cora-mouth-line";
    mouthLine.renderOrder = 5;
    head.add(mouthLine);
  }

  function makeParticleMaterial() {
    particleMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      vertexColors: true,
      uniforms: {
        uTime: { value: 0 },
        uVoice: { value: 0 },
        uEmotion: { value: new THREE.Color(EMOTIONS.neutral) }
      },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vPhase;
        uniform float uTime;
        uniform float uVoice;
        void main() {
          vColor = color;
          vPhase = aPhase;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float pulse = 1.0 + 0.08 * sin(uTime * 1.25 + aPhase) + uVoice * 0.06;
          gl_PointSize = clamp(aSize * (250.0 / max(1.0, -mvPosition.z)) * pulse, 0.85, 2.1);
          gl_Position = projectionMatrix * mvPosition;
        }`,
      fragmentShader: `
        varying vec3 vColor;
        varying float vPhase;
        uniform float uTime;
        uniform float uVoice;
        uniform vec3 uEmotion;
        void main() {
          vec2 p = gl_PointCoord - vec2(0.5);
          float d = length(p);
          float edge = 1.0 - smoothstep(0.18, 0.5, d);
          float shimmer = 0.94 + 0.06 * sin(uTime * 1.1 + vPhase);
          vec3 color = mix(vColor, uEmotion, 0.08 + uVoice * 0.12);
          gl_FragColor = vec4(color * shimmer, edge * 0.38);
        }`
    });
  }

  function createSurfaceParticles(mesh, count, mode) {
    const geometry = mesh.geometry;
    const position = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    const index = geometry.index;
    const triangleCount = index ? Math.floor(index.count / 3) : Math.floor(position.count / 3);
    const cumulative = new Float32Array(triangleCount);
    const triangleIndices = new Uint32Array(triangleCount * 3);
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
    let totalArea = 0;
    for (let t = 0; t < triangleCount; t++) {
      const a = index ? index.getX(t * 3) : t * 3;
      const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      triangleIndices[t * 3] = a; triangleIndices[t * 3 + 1] = b; triangleIndices[t * 3 + 2] = c;
      va.fromBufferAttribute(position, a); vb.fromBufferAttribute(position, b); vc.fromBufferAttribute(position, c);
      totalArea += vb.clone().sub(va).cross(vc.clone().sub(va)).length() * 0.5;
      cumulative[t] = totalArea;
    }
    if (!triangleCount || totalArea <= 0) return null;

    let seed = 0x51f15e + particleCount * 97 + count;
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const triangles = new Uint32Array(count * 3);
    const bary = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const points = new Float32Array(count * 3);
    const p = new THREE.Vector3();
    const skin = new THREE.Color(0xe8d5c9);
    const cheek = new THREE.Color(0xc99b91);
    const lip = new THREE.Color(0xb77d83);
    const brow = new THREE.Color(0x4a3634);
    const eye = new THREE.Color(0xe9e1d9);
    const teeth = new THREE.Color(0xf4e8d5);
    const hair = new THREE.Color(0x33221e);
    const irisColor = new THREE.Color(0x604332);
    const pupilColor = new THREE.Color(0x100c0b);
    const highlightColor = new THREE.Color(0xfff7e8);
    const lipColor = new THREE.Color(0xc18b91);

    for (let i = 0; i < count; i++) {
      const pick = random() * totalArea;
      let lo = 0, hi = triangleCount - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (pick <= cumulative[mid]) hi = mid; else lo = mid + 1;
      }
      const tri = lo;
      const a = triangleIndices[tri * 3], b = triangleIndices[tri * 3 + 1], c = triangleIndices[tri * 3 + 2];
      const root = Math.sqrt(random()), r = random();
      const wa = 1 - root, wb = root * (1 - r), wc = root * r;
      triangles[i * 3] = a; triangles[i * 3 + 1] = b; triangles[i * 3 + 2] = c;
      bary[i * 3] = wa; bary[i * 3 + 1] = wb; bary[i * 3 + 2] = wc;
      phases[i] = random() * Math.PI * 2;
      sizes[i] = (mode === "skin" ? 0.008 : 0.007) + random() * (mode === "skin" ? 0.004 : 0.003);
      va.fromBufferAttribute(position, a); vb.fromBufferAttribute(position, b); vc.fromBufferAttribute(position, c);
      p.copy(va).multiplyScalar(wa).addScaledVector(vb, wb).addScaledVector(vc, wc);
      let color;
      if (mode === "eye") color = eye.clone();
      else if (mode === "teeth") color = teeth.clone();
      else if (mode === "hair") color = hair.clone();
      else if (mode === "iris") color = irisColor.clone();
      else if (mode === "pupil") color = pupilColor.clone();
      else if (mode === "highlight") color = highlightColor.clone();
      else if (mode === "lip") color = lipColor.clone();
      else {
        color = skin.clone();
        const x = Math.abs(p.x), y = p.y, z = p.z;
        const cheekAmount = Math.exp(-Math.pow((x - 0.48) / 0.18, 2)) * Math.exp(-Math.pow((y + 0.18) / 0.25, 2));
        color.lerp(cheek, cheekAmount * 0.20);
        if (y < -0.40 && y > -0.65 && x < 0.34 && z > 0.40) color.lerp(lip, 0.52);
        if (y > 0.30 && y < 0.54 && x > 0.18 && x < 0.62 && z > 0.40) color.lerp(brow, 0.28);
      }
      color.multiplyScalar(0.93 + random() * 0.13);
      colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
      points[i * 3] = p.x; points[i * 3 + 1] = p.y; points[i * 3 + 2] = p.z;
    }

    const vertexMap = new Map();
    const sourceVertices = [];
    const sampledTriangles = new Uint32Array(triangles.length);
    for (let i = 0; i < triangles.length; i++) {
      const sourceIndex = triangles[i];
      let compactIndex = vertexMap.get(sourceIndex);
      if (compactIndex === undefined) {
        compactIndex = sourceVertices.length;
        vertexMap.set(sourceIndex, compactIndex);
        sourceVertices.push(sourceIndex);
      }
      sampledTriangles[i] = compactIndex;
    }

    const pointGeometry = new THREE.BufferGeometry();
    pointGeometry.setAttribute("position", new THREE.BufferAttribute(points, 3).setUsage(THREE.DynamicDrawUsage));
    pointGeometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    pointGeometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    pointGeometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    const pointCloud = new THREE.Points(pointGeometry, particleMaterial);
    pointCloud.name = "cora-surface-particles-" + mesh.name;
    pointCloud.renderOrder = mesh.name === "mesh_0" || mesh.name === "mesh_1" || mesh.name.indexOf("cora-iris-") === 0 || mesh.name.indexOf("cora-pupil-") === 0 || mesh.name.indexOf("cora-eye-highlight-") === 0 ? 4 : 2;
    mesh.add(pointCloud);

    const deformedVertices = new Float32Array(position.count * 3);
    const normals = normal ? normal.array : null;
    particleGroups.push({
      mesh, count, triangles: sampledTriangles, sourceVertices, bary, phases, pointGeometry,
      positionAttribute: pointGeometry.attributes.position,
      deformedVertices: new Float32Array(sourceVertices.length * 3), normals, mode
    });
    particleCount += count;
    return pointCloud;
  }

  function buildParticleRig() {
    makeParticleMaterial();
    const compact = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(window.innerWidth || 999, window.innerHeight || 999) < 900;
    const allMeshes = [];
    root.traverse(node => { if (node.isMesh) allMeshes.push(node); });
    const headNode = root.getObjectByName("mesh_2");
    const headMeshes = new Set();
    if (headNode) headNode.traverse(node => { if (node.isMesh) headMeshes.add(node); });
    for (const mesh of allMeshes) {
      let mode, count = 0;
      if (mesh.name === "mesh_0" || mesh.name === "mesh_1") { mode = "eye"; count = compact ? 180 : 420; }
      else if (mesh.name === "mesh_3") { mode = "teeth"; count = compact ? 80 : 180; }
      else if (mesh.name.indexOf("cora-iris-") === 0) { mode = "iris"; count = 100; }
      else if (mesh.name.indexOf("cora-pupil-") === 0) { mode = "pupil"; count = 70; }
      else if (mesh.name.indexOf("cora-eye-highlight-") === 0) { mode = "highlight"; count = 24; }
      else if (mesh.name === "cora-mouth-seal") { mode = "skin"; count = 140; }
      else if (mesh.name === "cora-mouth-line") { mode = "lip"; count = 100; }
      else if (mesh.name === "cora-hair-cap") { mode = "hair"; count = compact ? 420 : 900; }
      else if (mesh.name.indexOf("cora-hair") === 0) { mode = "hair"; count = 0; }
      else if (headMeshes.has(mesh)) { mode = "skin"; count = compact ? 3200 : 9000; }
      if (count > 0) createSurfaceParticles(mesh, count, mode);
    }
  }

  function updateParticleRig(now) {
    if (!particleMaterial || !particleGroups.length) return;
    // Morph geometry is expensive to resample; shader animation stays at display rate.
    // Rebuild the particle surface at 15 Hz, enough for facial motion without taxing tablets.
    if (now - lastParticleUpdate < 66) return;
    lastParticleUpdate = now;
    const elapsed = (now - startTime) * 0.001;
    particleMaterial.uniforms.uTime.value = elapsed;
    particleMaterial.uniforms.uVoice.value = voiceSmooth;
    particleMaterial.uniforms.uEmotion.value.setHex(EMOTIONS[emotion] || EMOTIONS.neutral);
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
    for (const group of particleGroups) {
      const mesh = group.mesh;
      for (let v = 0; v < group.sourceVertices.length; v++) {
        mesh.getVertexPosition(group.sourceVertices[v], va);
        const offset = v * 3;
        group.deformedVertices[offset] = va.x;
        group.deformedVertices[offset + 1] = va.y;
        group.deformedVertices[offset + 2] = va.z;
      }
      const out = group.positionAttribute.array;
      for (let i = 0; i < group.count; i++) {
        const a = group.triangles[i * 3], b = group.triangles[i * 3 + 1], c = group.triangles[i * 3 + 2];
        const wa = group.bary[i * 3], wb = group.bary[i * 3 + 1], wc = group.bary[i * 3 + 2];
        const ia = a * 3, ib = b * 3, ic = c * 3, oi = i * 3;
        const ax = group.deformedVertices[ia], ay = group.deformedVertices[ia + 1], az = group.deformedVertices[ia + 2];
        const bx = group.deformedVertices[ib], by = group.deformedVertices[ib + 1], bz = group.deformedVertices[ib + 2];
        const cx = group.deformedVertices[ic], cy = group.deformedVertices[ic + 1], cz = group.deformedVertices[ic + 2];
        let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
        let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        const nl = Math.max(0.0001, Math.hypot(nx, ny, nz)); nx /= nl; ny /= nl; nz /= nl;
        if (group.normals) {
          const nax = group.normals[ia] * wa + group.normals[ib] * wb + group.normals[ic] * wc;
          const nay = group.normals[ia + 1] * wa + group.normals[ib + 1] * wb + group.normals[ic + 1] * wc;
          const naz = group.normals[ia + 2] * wa + group.normals[ib + 2] * wb + group.normals[ic + 2] * wc;
          if (nx * nax + ny * nay + nz * naz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        }
        const drift = 0.005 + Math.sin(elapsed * 0.8 + group.phases[i]) * 0.0025 + voiceSmooth * 0.0020;
        out[oi] = ax * wa + bx * wb + cx * wc + nx * drift;
        out[oi + 1] = ay * wa + by * wb + cy * wc + ny * drift;
        out[oi + 2] = az * wa + bz * wb + cz * wc + nz * drift;
      }
      group.positionAttribute.needsUpdate = true;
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
          sourceMeshes.push(node);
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
            // Keep the actual FaceCap head opaque. The particle layer is an accent,
            // not a substitute for the facial surface; 8% opacity made the face vanish.
            const isHead = node.name === "mesh_2";
            tuned.transparent = !isHead;
            tuned.opacity = isHead ? 1 : node.name === "mesh_0" || node.name === "mesh_1" ? 0.88 : node.name === "mesh_3" ? 0.62 : node.name.indexOf("cora-iris-") === 0 || node.name.indexOf("cora-pupil-") === 0 || node.name.indexOf("cora-eye-highlight-") === 0 ? 0.9 : node.name === "cora-mouth-seal" || node.name === "cora-mouth-line" ? 0.96 : 0.08;
            tuned.depthWrite = true;
            tuned.depthTest = true;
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
        buildEyes();
        buildHair();
        buildMouth();
        buildParticleRig();
        const distance = Math.max(size.y * 1.82, size.z * 1.70, 3.9);
        camera.position.set(0, size.y * 0.015, distance);
        camera.lookAt(0, 0, 0);
        camera.near = 0.05;
        camera.far = 30;
        camera.updateProjectionMatrix();
        modelReady = true;
        canvas.dataset.renderer = "threejs-facecap-particles";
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
    const compact = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(window.innerWidth || 999, window.innerHeight || 999) < 900;
    const quality = Math.min(compact ? 0.70 : 0.90, (compact ? 480 : 680) / Math.max(rect.width, rect.height));
    const pixelRatio = Math.min(window.devicePixelRatio || 1, compact ? 0.8 : 1.0);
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
    setMorph("jawOpen", open < 0.12 ? -1.0 : open);
    setMorph("mouthFunnel", viseme === "round" ? Math.max(0.35, open * 0.55) : 0);
    setMorph("mouthPucker", viseme === "pucker" ? Math.max(0.32, open * 0.5) : 0);
    setMorph("mouthClose", open < 0.12 ? 1.0 : 0);
    setMorph("mouthPress_L", open < 0.12 ? 1.0 : 0);
    setMorph("mouthPress_R", open < 0.12 ? 1.0 : 0);
    setMorph("mouthRollLower", open < 0.12 ? 0.18 : 0);
    if (mouthSeal) mouthSeal.visible = open < 0.16;
    if (mouthLine) mouthLine.visible = open < 0.16;
    if (teethMesh) teethMesh.visible = open >= 0.16;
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
      updateParticleRig(now);
      root.rotation.y += (targetX * 0.13 - root.rotation.y) * 0.035;
      root.rotation.x += (-targetY * 0.055 - root.rotation.x) * 0.035;
      if (leftEyeGroup && leftEyeBase) {
        leftEyeGroup.rotation.y = leftEyeBase.y + gazeX * 0.11;
        leftEyeGroup.rotation.x = leftEyeBase.x - gazeY * 0.08;
      }
      if (rightEyeGroup && rightEyeBase) {
        rightEyeGroup.rotation.y = rightEyeBase.y + gazeX * 0.11;
        rightEyeGroup.rotation.x = rightEyeBase.x - gazeY * 0.08;
      }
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
    const compact = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(window.innerWidth || 999, window.innerHeight || 999) < 900;
    if (now - lastFrame < (compact ? 41.7 : 33.3)) { start(); return; }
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
  function pointerDown(event) {
    if (!host) return;
    const rect = host.getBoundingClientRect();
    targetX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    targetY = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
    const previousEmotion = emotion;
    setEmotion("surprise");
    state = "listening";
    blinkStart = performance.now();
    if (touchResetTimer) window.clearTimeout(touchResetTimer);
    touchResetTimer = window.setTimeout(() => {
      touchResetTimer = 0;
      if (state === "listening") state = "ready";
      setEmotion(previousEmotion);
    }, 850);
    start();
  }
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
      host.addEventListener("pointerdown", pointerDown, { passive: true });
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
      host.removeEventListener("pointerdown", pointerDown);
    }
    if (touchResetTimer) window.clearTimeout(touchResetTimer);
    touchResetTimer = 0;
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("resize", resize);
    voice = 0; voiceSmooth = 0; mouth = 0; mouthSmooth = 0; blink = 0; state = "ready";
    if (modelReady) updateMorphs();
  }
  function getDebugInfo() {
    return {
      ready: modelReady,
      renderer: canvas ? canvas.dataset.renderer : "unmounted",
      particleCount,
      frames,
      state,
      morphNames: morphMaps.flatMap(map => map.keys),
      nodes: sceneNodes.slice(),
      meshes: meshInfo.slice(),
      jawOpen: Math.max(mouthSmooth, voiceSmooth * 0.88),
      jawOpenInfluence: morphMaps[0] ? morphMaps[0].mesh.morphTargetInfluences[morphMaps[0].mesh.morphTargetDictionary[Object.keys(morphMaps[0].mesh.morphTargetDictionary).find(k => normalizedMorph(k) === "jawopen")]] : null,
      mouthCloseInfluence: morphMaps[0] ? morphMaps[0].mesh.morphTargetInfluences[morphMaps[0].mesh.morphTargetDictionary[Object.keys(morphMaps[0].mesh.morphTargetDictionary).find(k => normalizedMorph(k) === "mouthclose")]] : null,
      mouthSealVisible: !!(mouthSeal && mouthSeal.visible),
      mouthLineVisible: !!(mouthLine && mouthLine.visible),
      teethVisible: !!(teethMesh && teethMesh.visible),
      mouthSealWorld: mouthSeal ? mouthSeal.getWorldPosition(new THREE.Vector3()).toArray() : null,
      teethBounds: teethMesh ? (() => { const b = new THREE.Box3().setFromObject(teethMesh); return { min: b.min.toArray(), max: b.max.toArray(), center: b.getCenter(new THREE.Vector3()).toArray() }; })() : null,
      headBounds: root ? (() => { const h = root.getObjectByName("mesh_2"); if (!h) return null; const b = new THREE.Box3().setFromObject(h); return { min: b.min.toArray(), max: b.max.toArray(), center: b.getCenter(new THREE.Vector3()).toArray() }; })() : null,
      eyeCenters: root ? ["grp_eyeLeft", "grp_eyeRight"].map(n => { const e = root.getObjectByName(n); return e ? { name: n, position: e.getWorldPosition(new THREE.Vector3()).toArray(), scale: e.getWorldScale(new THREE.Vector3()).toArray() } : null; }) : [] ,
      hairMeshes: root ? root.children.filter(node => node.name && node.name.indexOf("cora-hair-") === 0).map(node => node.name) : [],
      error: errorText
    };
  }

  window.CoraFace = { mount, setEmotion, setState, setVoiceLevel, setSpeechText, setSpeechProgress, destroy, getDebugInfo };
})(window, document);
