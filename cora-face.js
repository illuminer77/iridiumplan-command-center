/* CoraFace — reference-derived female 3D head with photo-textured face, facial rig and live particles. */
(function (window, document) {
  "use strict";

  const THREE_VERSION = "0.180.0";
  const MODEL_URL = new URL("./assets/cora-female-face.glb", document.baseURI).href;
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
  let faceSurface = null, headShell = null, headGroup = null, hairGroup = null, hairTexture = null;
  let eyeParts = [], mouthCavity = null, upperTeeth = null, lowerTeeth = null, tongue = null, mouthHeight = 0, lowerTeethBaseY = 0, mouthCavityBaseY = 0;
  const texturePixelCache = new WeakMap();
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

  const REFERENCE_MORPH_NAMES = [
    "eyeBlinkLeft","eyeBlinkRight","eyeLookUpLeft","eyeLookUpRight",
    "eyeLookDownLeft","eyeLookDownRight","eyeLookInLeft","eyeLookInRight",
    "eyeLookOutLeft","eyeLookOutRight","eyeSquintLeft","eyeSquintRight",
    "eyeWideLeft","eyeWideRight","browDownLeft","browDownRight",
    "browInnerUp","browOuterUpLeft","browOuterUpRight","jawOpen",
    "jawForward","jawLeft","jawRight","mouthClose","mouthFunnel",
    "mouthPucker","mouthLeft","mouthRight","mouthSmileLeft","mouthSmileRight",
    "mouthFrownLeft","mouthFrownRight","mouthUpperUpLeft","mouthUpperUpRight",
    "mouthLowerDownLeft","mouthLowerDownRight","cheekPuff","cheekSquintLeft",
    "cheekSquintRight","noseSneerLeft","noseSneerRight","tongueOut"
  ];

  function prepareReferenceFace(modelRoot) {
    const face = modelRoot.getObjectByName("faceMesh");
    const shell = modelRoot.getObjectByName("geometry_0");
    if (!face || !shell) throw new Error("Reference-derived female head GLB is missing faceMesh or geometry_0.");

    modelRoot.updateMatrixWorld(true);
    const inverseRoot = modelRoot.matrixWorld.clone().invert();
    const faceMatrix = inverseRoot.clone().multiply(face.matrixWorld);
    const shellMatrix = inverseRoot.clone().multiply(shell.matrixWorld);
    if (face.parent) face.parent.remove(face);
    if (shell.parent) shell.parent.remove(shell);

    const group = new THREE.Group();
    group.name = "mesh_2";
    group.add(shell, face);
    shell.matrix.copy(shellMatrix);
    shell.matrixAutoUpdate = false;
    face.matrix.copy(faceMatrix);
    face.matrixAutoUpdate = false;
    modelRoot.add(group);

    headGroup = group;
    faceSurface = face;
    headShell = shell;
    faceSurface.name = "cora-face-surface";
    headShell.name = "cora-head-shell";
    faceSurface.frustumCulled = false;
    headShell.frustumCulled = false;

    if (!faceSurface.geometry.attributes.normal) faceSurface.geometry.computeVertexNormals();
    faceSurface.morphTargetDictionary = {};
    REFERENCE_MORPH_NAMES.forEach((name, index) => { faceSurface.morphTargetDictionary[name] = index; });
    faceSurface.morphTargetInfluences.fill(0);
    faceSurface.geometry.morphTargetsRelative = true;

    const faceMaterials = Array.isArray(faceSurface.material) ? faceSurface.material : [faceSurface.material];
    faceMaterials.forEach(material => {
      if (!material) return;
      material.side = THREE.DoubleSide;
      if ("roughness" in material) material.roughness = 0.82;
      if ("metalness" in material) material.metalness = 0;
      material.transparent = true;
      material.depthWrite = false;
      material.needsUpdate = true;
    });

    const shellMaterials = Array.isArray(headShell.material) ? headShell.material : [headShell.material];
    shellMaterials.forEach(material => {
      if (!material) return;
      if (material.color) material.color.setHex(0xc7958b);
      if ("roughness" in material) material.roughness = 0.82;
      if ("metalness" in material) material.metalness = 0;
      material.side = THREE.DoubleSide;
      material.transparent = false;
      material.opacity = 1;
      material.depthWrite = true;
      material.needsUpdate = true;
    });

    modelRoot.updateMatrixWorld(true);
    buildReferenceExpressionMorphs();
  }

  function buildReferenceExpressionMorphs() {
    if (!faceSurface || !faceSurface.geometry) return;
    const geometry = faceSurface.geometry;
    const base = geometry.attributes.position.array;
    const count = geometry.attributes.position.count;
    const getPoint = index => new THREE.Vector3(base[index * 3], base[index * 3 + 1], base[index * 3 + 2]);
    const leftCorner = getPoint(61), rightCorner = getPoint(291);
    const upperLip = getPoint(13), lowerLip = getPoint(14);
    const browLeft = getPoint(107), browRight = getPoint(336);
    const centerMouth = upperLip.clone().add(lowerLip).multiplyScalar(0.5);

    function install(name, deformation) {
      const index = faceSurface.morphTargetDictionary[name];
      if (index === undefined) return;
      const current = geometry.morphAttributes.position[index];
      if (current) {
        let energy = 0;
        for (let i = 0; i < current.array.length; i++) energy += Math.abs(current.array[i]);
        if (energy > 0.0001) return;
      }
      const delta = new Float32Array(base.length);
      for (let vertex = 0; vertex < count; vertex++) {
        const offset = vertex * 3;
        const p = new THREE.Vector3(base[offset], base[offset + 1], base[offset + 2]);
        const d = deformation(p);
        delta[offset] = d.x;
        delta[offset + 1] = d.y;
        delta[offset + 2] = d.z;
      }
      geometry.morphAttributes.position[index] = new THREE.Float32BufferAttribute(delta, 3);
    }

    const gaussian = (p, center, rx, ry) => Math.exp(-1.6 * (Math.pow((p.x - center.x) / rx, 2) + Math.pow((p.y - center.y) / ry, 2)));
    install("mouthSmileLeft", p => { const w = gaussian(p, leftCorner, 0.22, 0.16); return new THREE.Vector3(-0.022 * w, 0.042 * w, 0.010 * w); });
    install("mouthSmileRight", p => { const w = gaussian(p, rightCorner, 0.22, 0.16); return new THREE.Vector3(0.022 * w, 0.042 * w, 0.010 * w); });
    install("mouthFrownLeft", p => { const w = gaussian(p, leftCorner, 0.22, 0.16); return new THREE.Vector3(-0.010 * w, -0.038 * w, 0.004 * w); });
    install("mouthFrownRight", p => { const w = gaussian(p, rightCorner, 0.22, 0.16); return new THREE.Vector3(0.010 * w, -0.038 * w, 0.004 * w); });
    install("browInnerUp", p => {
      const w = Math.max(gaussian(p, browLeft, 0.18, 0.12), gaussian(p, browRight, 0.18, 0.12));
      return new THREE.Vector3(0, 0.032 * w, 0);
    });
    install("browDownLeft", p => { const w = gaussian(p, browLeft, 0.19, 0.11); return new THREE.Vector3(0, -0.026 * w, 0); });
    install("browDownRight", p => { const w = gaussian(p, browRight, 0.19, 0.11); return new THREE.Vector3(0, -0.026 * w, 0); });
    install("mouthPucker", p => {
      const w = gaussian(p, centerMouth, 0.34, 0.22);
      return new THREE.Vector3(-(p.x - centerMouth.x) * 0.10 * w, -(p.y - centerMouth.y) * 0.08 * w, 0.034 * w);
    });
    install("mouthFunnel", p => {
      const w = gaussian(p, centerMouth, 0.34, 0.22);
      return new THREE.Vector3(-(p.x - centerMouth.x) * 0.08 * w, 0, 0.026 * w);
    });
    install("mouthUpperUpLeft", p => { const w = gaussian(p, upperLip, 0.22, 0.12); return new THREE.Vector3(0, 0.020 * w, 0); });
    install("mouthUpperUpRight", p => { const w = gaussian(p, upperLip, 0.22, 0.12); return new THREE.Vector3(0, 0.020 * w, 0); });
    install("mouthLowerDownLeft", p => { const w = gaussian(p, lowerLip, 0.22, 0.12); return new THREE.Vector3(0, -0.020 * w, 0); });
    install("mouthLowerDownRight", p => { const w = gaussian(p, lowerLip, 0.22, 0.12); return new THREE.Vector3(0, -0.020 * w, 0); });
    geometry.morphAttributes.position.forEach(attribute => { if (attribute) attribute.needsUpdate = true; });
  }

  function getTexturePixels(texture) {
    if (!texture || !texture.image) return null;
    const cached = texturePixelCache.get(texture);
    if (cached) return cached;
    const image = texture.image;
    const width = image.width || image.videoWidth || 0;
    const height = image.height || image.videoHeight || 0;
    if (!width || !height) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return null;
      context.drawImage(image, 0, 0, width, height);
      const result = { data: context.getImageData(0, 0, width, height).data, width, height, flipY: !!texture.flipY };
      texturePixelCache.set(texture, result);
      return result;
    } catch (_) {
      return null;
    }
  }

  function sampleTexturePixel(info, u, v) {
    if (!info) return null;
    const uu = Math.max(0, Math.min(0.99999, u));
    const vv = Math.max(0, Math.min(0.99999, info.flipY ? 1 - v : v));
    const x = Math.min(info.width - 1, Math.max(0, Math.floor(uu * info.width)));
    const y = Math.min(info.height - 1, Math.max(0, Math.floor(vv * info.height)));
    const offset = (y * info.width + x) * 4;
    if (info.data[offset + 3] < 16) return null;
    return new THREE.Color().setRGB(info.data[offset] / 255, info.data[offset + 1] / 255, info.data[offset + 2] / 255, THREE.SRGBColorSpace);
  }

  function faceLandmarkWorld(index) {
    const attribute = faceSurface.geometry.attributes.position;
    const point = new THREE.Vector3(attribute.getX(index), attribute.getY(index), attribute.getZ(index));
    return faceSurface.localToWorld(point);
  }

  function faceNormalWorld(index) {
    const attribute = faceSurface.geometry.attributes.normal;
    const normal = new THREE.Vector3(attribute.getX(index), attribute.getY(index), attribute.getZ(index));
    normal.applyMatrix3(new THREE.Matrix3().getNormalMatrix(faceSurface.matrixWorld)).normalize();
    return normal;
  }

  function sampleFaceSkinColor() {
    if (!faceSurface) return new THREE.Color(0xc7958b);
    const material = Array.isArray(faceSurface.material) ? faceSurface.material[0] : faceSurface.material;
    const info = getTexturePixels(material && material.map);
    const uv = faceSurface.geometry.attributes.uv;
    if (!info || !uv) return new THREE.Color(0xc7958b);
    const indices = [50, 116, 117, 280, 345, 346];
    const color = new THREE.Color(0, 0, 0);
    let used = 0;
    for (const index of indices) {
      const sample = sampleTexturePixel(info, uv.getX(index), uv.getY(index));
      if (sample) { color.add(sample); used++; }
    }
    return used ? color.multiplyScalar(1 / used) : new THREE.Color(0xc7958b);
  }


  function createHairTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const base = ctx.createLinearGradient(0, 0, canvas.width, 0);
    base.addColorStop(0, "rgba(10,6,16,0)");
    base.addColorStop(0.08, "rgba(13,8,19,0.96)");
    base.addColorStop(0.30, "rgba(34,18,40,0.99)");
    base.addColorStop(0.56, "rgba(24,13,32,0.99)");
    base.addColorStop(0.84, "rgba(13,8,19,0.96)");
    base.addColorStop(1, "rgba(9,5,14,0)");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    let seed = 77123;
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 76; i++) {
      const x = 14 + random() * 228;
      const wave = 5 + random() * 11;
      const phase = random() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x, -8);
      ctx.bezierCurveTo(x + Math.sin(phase) * wave, 150, x + Math.sin(phase + 2.1) * wave, 330, x + Math.sin(phase + 4.2) * wave * 0.55, 520);
      const highlight = i % 9 === 0;
      ctx.strokeStyle = highlight ? "rgba(151,101,190,0.58)" : i % 3 === 0 ? "rgba(76,45,91,0.46)" : "rgba(5,4,10,0.52)";
      ctx.lineWidth = highlight ? 2.2 : 1 + random() * 1.4;
      ctx.stroke();
    }
    for (let i = 0; i < 14; i++) {
      const x = 28 + random() * 200;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x - 8, 170, x + 12, 340, x + 3, 512);
      ctx.strokeStyle = "rgba(185,143,214,0.24)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    return texture;
  }

  function buildHairCard(name, points, width, material, phase) {
    const curve = new THREE.CatmullRomCurve3(points);
    const segments = 30;
    const positions = new Float32Array((segments + 1) * 2 * 3);
    const uvs = new Float32Array((segments + 1) * 2 * 2);
    const indices = [];
    const center = headGroup ? headGroup.position : new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const radial = new THREE.Vector3();
    const side = new THREE.Vector3();
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const point = curve.getPoint(t);
      tangent.copy(curve.getTangent(t)).normalize();
      radial.set(point.x - center.x, 0, point.z - center.z).normalize();
      side.crossVectors(tangent, radial).normalize();
      if (side.lengthSq() < 0.01) side.set(1, 0, 0);
      const taper = 0.18 + 0.82 * Math.pow(Math.sin(Math.PI * t), 0.55);
      const wave = Math.sin(t * 9 + phase) * width * 0.025;
      const half = width * taper * 0.5;
      const left = point.clone().addScaledVector(side, -half + wave);
      const right = point.clone().addScaledVector(side, half + wave);
      const offset = i * 6;
      positions[offset] = left.x; positions[offset + 1] = left.y; positions[offset + 2] = left.z;
      positions[offset + 3] = right.x; positions[offset + 4] = right.y; positions[offset + 5] = right.z;
      const uv = i * 4;
      uvs[uv] = 0; uvs[uv + 1] = t;
      uvs[uv + 2] = 1; uvs[uv + 3] = t;
      if (i < segments) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const card = new THREE.Mesh(geometry, material);
    card.name = name;
    card.frustumCulled = false;
    card.renderOrder = 1;
    hairGroup.add(card);
    return card;
  }

  function buildHair() {
    if (!root || !headGroup || !headShell) return;
    root.updateMatrixWorld(true);
    const fullBounds = new THREE.Box3().setFromObject(headGroup);
    const shellBounds = new THREE.Box3().setFromObject(headShell);
    const min = root.worldToLocal(fullBounds.min.clone());
    const max = root.worldToLocal(fullBounds.max.clone());
    const shellMin = root.worldToLocal(shellBounds.min.clone());
    const shellMax = root.worldToLocal(shellBounds.max.clone());
    const width = Math.max(0.8, max.x - min.x);
    const height = Math.max(1.0, max.y - min.y);
    const depth = Math.max(0.8, max.z - min.z);
    const skullWidth = Math.max(0.7, shellMax.x - shellMin.x);
    const skullHeight = Math.max(0.8, shellMax.y - shellMin.y);
    const skullDepth = Math.max(0.7, shellMax.z - shellMin.z);
    const cx = (min.x + max.x) * 0.5;
    const cy = (min.y + max.y) * 0.5;
    const cz = (min.z + max.z) * 0.5;
    const skullCx = (shellMin.x + shellMax.x) * 0.5;
    const skullCz = (shellMin.z + shellMax.z) * 0.5;
    hairGroup = new THREE.Group();
    hairGroup.name = "cora-hair-group";
    root.add(hairGroup);

    hairTexture = createHairTexture();
    const hairMaterial = new THREE.MeshPhysicalMaterial({
      map: hairTexture, color: 0xffffff, roughness: 0.72, metalness: 0.01,
      sheen: 0.44, sheenColor: new THREE.Color(0x80539e), clearcoat: 0.08,
      clearcoatRoughness: 0.72, side: THREE.DoubleSide, transparent: true,
      alphaTest: 0.06, depthWrite: false
    });

    const capGeometry = new THREE.SphereGeometry(1, 72, 48, 0, Math.PI * 2, 0, 1.94);
    const cap = new THREE.Mesh(capGeometry, hairMaterial);
    cap.name = "cora-hair-cap";
    cap.scale.set(skullWidth * 0.60, skullHeight * 0.26, skullDepth * 0.62);
    cap.position.set(skullCx, shellMax.y - skullHeight * 0.25, skullCz);
    cap.frustumCulled = false;
    cap.renderOrder = 1;
    hairGroup.add(cap);

    const frontZ = max.z - depth * 0.06;
    let cardIndex = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const startX = cx + side * width * (0.18 + 0.045 * t);
        const midX = cx + side * width * (0.40 + 0.045 * t);
        const endX = cx + side * width * (0.47 + 0.055 * t);
        const z0 = frontZ - depth * (0.08 + 0.025 * t);
        const points = [
          new THREE.Vector3(startX, max.y - height * (0.035 + 0.02 * t), z0),
          new THREE.Vector3(midX, cy + height * (0.24 - 0.04 * t), z0 + depth * 0.015),
          new THREE.Vector3(endX, cy - height * (0.08 + 0.02 * t), z0 - depth * 0.08),
          new THREE.Vector3(cx + side * width * (0.48 + 0.04 * t), min.y + height * (0.08 + 0.07 * t), z0 - depth * (0.24 + 0.03 * t))
        ];
        buildHairCard("cora-hair-card-side-" + cardIndex++, points, width * (0.085 + 0.01 * t), hairMaterial, i * 0.7 + side);
      }
    }

    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const x = cx + (t - 0.5) * skullWidth * 0.58;
      const backZ = shellMin.z + skullDepth * 0.12;
      const points = [
        new THREE.Vector3(x, shellMax.y - skullHeight * 0.03, backZ),
        new THREE.Vector3(x + (t - 0.5) * skullWidth * 0.16, cy + height * 0.12, backZ - skullDepth * 0.06),
        new THREE.Vector3(x + (t - 0.5) * skullWidth * 0.22, cy - height * 0.25, backZ + skullDepth * 0.02),
        new THREE.Vector3(x + (t - 0.5) * skullWidth * 0.20, min.y + height * 0.06, backZ + skullDepth * 0.16)
      ];
      buildHairCard("cora-hair-card-back-" + i, points, skullWidth * 0.15, hairMaterial, i * 0.55);
    }

    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const t = i / 3;
        const points = [
          new THREE.Vector3(cx + side * width * 0.015, max.y - height * 0.025, frontZ - depth * 0.08),
          new THREE.Vector3(cx + side * width * (0.12 + t * 0.04), max.y - height * 0.02, frontZ - depth * 0.04),
          new THREE.Vector3(cx + side * width * (0.27 + t * 0.05), cy + height * 0.28, frontZ - depth * 0.12),
          new THREE.Vector3(cx + side * width * (0.40 + t * 0.05), cy + height * 0.08, frontZ - depth * 0.20)
        ];
        buildHairCard("cora-hair-card-crown-" + cardIndex++, points, width * 0.055, hairMaterial, i + side * 0.4);
      }
    }

    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const t = i / 1;
        const points = [
          new THREE.Vector3(cx + side * width * (0.25 + 0.03 * t), cy + height * 0.34, frontZ + depth * 0.015),
          new THREE.Vector3(cx + side * width * (0.37 + 0.02 * t), cy + height * 0.18, frontZ + depth * 0.02),
          new THREE.Vector3(cx + side * width * (0.44 + 0.02 * t), cy - height * 0.12, frontZ - depth * 0.015),
          new THREE.Vector3(cx + side * width * (0.48 + 0.02 * t), min.y + height * 0.20, frontZ - depth * 0.12)
        ];
        buildHairCard("cora-hair-card-face-frame-" + cardIndex++, points, width * 0.042, hairMaterial, i * 1.1 + side);
      }
    }
  }

  function buildEyes() {
    eyeParts = [];
    if (!faceSurface || !root) return;
    root.updateMatrixWorld(true);

    function createEye(side, cornerA, cornerB, upperIndex, lowerIndex) {
      const pA = faceLandmarkWorld(cornerA);
      const pB = faceLandmarkWorld(cornerB);
      const pUpper = faceLandmarkWorld(upperIndex);
      const pLower = faceLandmarkWorld(lowerIndex);
      const centerWorld = pA.clone().add(pB).add(pUpper).add(pLower).multiplyScalar(0.25);
      const eyeWidth = pA.distanceTo(pB);
      const eyeHeight = Math.max(pUpper.distanceTo(pLower), eyeWidth * 0.18);
      const normalWorld = faceNormalWorld(cornerA).add(faceNormalWorld(cornerB)).add(faceNormalWorld(upperIndex)).add(faceNormalWorld(lowerIndex)).normalize();
      if (normalWorld.z < 0) normalWorld.negate();
      const centerRoot = root.worldToLocal(centerWorld.clone());
      const normalRoot = root.worldToLocal(centerWorld.clone().add(normalWorld)).sub(centerRoot).normalize();

      const eyeGroup = new THREE.Group();
      eyeGroup.name = "cora-eye-" + side + "-group";
      eyeGroup.position.copy(centerRoot).addScaledVector(normalRoot, -eyeWidth * 0.055);
      eyeGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normalRoot);
      root.add(eyeGroup);

      const sclera = new THREE.Mesh(
        new THREE.SphereGeometry(1, 36, 28),
        new THREE.MeshStandardMaterial({ color: 0xf2e8df, roughness: 0.30, metalness: 0, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
      );
      sclera.name = "cora-eye-sclera-" + side;
      sclera.scale.set(eyeWidth * 0.52, eyeHeight * 0.70, eyeWidth * 0.23);
      sclera.renderOrder = 3;
      eyeGroup.add(sclera);

      const irisGroup = new THREE.Group();
      irisGroup.name = "cora-iris-group-" + side;
      irisGroup.position.set(0, 0, eyeWidth * 0.17);
      const iris = new THREE.Mesh(
        new THREE.CircleGeometry(eyeWidth * 0.17, 36),
        new THREE.MeshStandardMaterial({ color: 0x68452e, roughness: 0.34, metalness: 0.02, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
      );
      iris.name = "cora-iris-" + side;
      iris.renderOrder = 4;
      irisGroup.add(iris);

      const pupil = new THREE.Mesh(
        new THREE.CircleGeometry(eyeWidth * 0.075, 28),
        new THREE.MeshBasicMaterial({ color: 0x100b09, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
      );
      pupil.name = "cora-pupil-" + side;
      pupil.position.z = eyeWidth * 0.004;
      pupil.renderOrder = 5;
      irisGroup.add(pupil);

      const highlight = new THREE.Mesh(
        new THREE.CircleGeometry(eyeWidth * 0.026, 18),
        new THREE.MeshBasicMaterial({ color: 0xfff9ee, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
      );
      highlight.name = "cora-eye-highlight-" + side;
      highlight.position.set(-eyeWidth * 0.045, eyeWidth * 0.045, eyeWidth * 0.007);
      highlight.renderOrder = 6;
      irisGroup.add(highlight);
      eyeGroup.add(irisGroup);

      eyeParts.push({
        side, group: eyeGroup, sclera, irisGroup, eyeWidth, eyeHeight,
        baseScleraScale: sclera.scale.clone(), baseIrisScale: irisGroup.scale.clone()
      });
      return irisGroup;
    }

    leftEyeGroup = createEye("left", 33, 133, 159, 145);
    rightEyeGroup = createEye("right", 362, 263, 386, 374);
    leftEyeBase = leftEyeGroup ? leftEyeGroup.rotation.clone() : null;
    rightEyeBase = rightEyeGroup ? rightEyeGroup.rotation.clone() : null;
  }

  function buildMouth() {
    if (!faceSurface || !root) return;
    root.updateMatrixWorld(true);
    const upper = faceLandmarkWorld(13);
    const lower = faceLandmarkWorld(14);
    const left = faceLandmarkWorld(61);
    const right = faceLandmarkWorld(291);
    const centerWorld = upper.clone().add(lower).add(left).add(right).multiplyScalar(0.25);
    const normalWorld = faceNormalWorld(13).add(faceNormalWorld(14)).add(faceNormalWorld(61)).add(faceNormalWorld(291)).normalize();
    if (normalWorld.z < 0) normalWorld.negate();
    const centerRoot = root.worldToLocal(centerWorld.clone());
    const normalRoot = root.worldToLocal(centerWorld.clone().add(normalWorld)).sub(centerRoot).normalize();
    const width = left.distanceTo(right);
    mouthHeight = Math.max(upper.distanceTo(lower), width * 0.10);

    const mouthGroup = new THREE.Group();
    mouthGroup.name = "cora-mouth-group";
    mouthGroup.position.copy(centerRoot);
    mouthGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normalRoot);
    root.add(mouthGroup);

    mouthCavity = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 24),
      new THREE.MeshBasicMaterial({ color: 0x26090f, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
    );
    mouthCavity.name = "cora-mouth-cavity";
    mouthCavity.scale.set(width * 0.50, mouthHeight * 0.78, width * 0.12);
    mouthCavity.position.z = -width * 0.10;
    mouthCavity.renderOrder = 3;
    mouthGroup.add(mouthCavity);
    mouthCavityBaseY = mouthCavity.scale.y;

    const skinColor = sampleFaceSkinColor();
    mouthSeal = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.MeshBasicMaterial({ color: skinColor, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
    );
    mouthSeal.name = "cora-mouth-seal";
    mouthSeal.scale.set(width * 0.49, mouthHeight * 0.30, width * 0.055);
    mouthSeal.position.z = -width * 0.055;
    mouthSeal.renderOrder = 4;
    mouthGroup.add(mouthSeal);

    const lipPoints = [61, 13, 291].map(index => mouthGroup.worldToLocal(faceLandmarkWorld(index)));
    const lipCurve = new THREE.CatmullRomCurve3(lipPoints);
    mouthLine = new THREE.Mesh(
      new THREE.TubeGeometry(lipCurve, 28, Math.max(0.0025, width * 0.006), 7, false),
      new THREE.MeshBasicMaterial({ color: 0x8b4e59, transparent: true, opacity: 0.86, depthWrite: false, depthTest: false })
    );
    mouthLine.name = "cora-mouth-line";
    mouthLine.renderOrder = 5;
    mouthGroup.add(mouthLine);

    teethMesh = new THREE.Group();
    teethMesh.name = "cora-teeth-group";
    upperTeeth = new THREE.Group();
    upperTeeth.name = "cora-upper-teeth";
    lowerTeeth = new THREE.Group();
    lowerTeeth.name = "cora-lower-teeth";
    const toothGeometry = new THREE.SphereGeometry(1, 18, 12);
    const toothMaterial = new THREE.MeshStandardMaterial({ color: 0xf2eee3, roughness: 0.26, metalness: 0 });
    for (let i = 0; i < 8; i++) {
      const x = (i - 3.5) * width * 0.075;
      const scaleX = width * (i === 0 || i === 7 ? 0.030 : 0.036);
      const upperTooth = new THREE.Mesh(toothGeometry, toothMaterial);
      upperTooth.name = "cora-tooth-upper-" + i;
      upperTooth.scale.set(scaleX, mouthHeight * 0.22, width * 0.018);
      upperTooth.position.set(x, mouthHeight * 0.15, -width * 0.025);
      upperTooth.renderOrder = 4;
      upperTeeth.add(upperTooth);

      const lowerTooth = new THREE.Mesh(toothGeometry, toothMaterial);
      lowerTooth.name = "cora-tooth-lower-" + i;
      lowerTooth.scale.set(scaleX, mouthHeight * 0.18, width * 0.016);
      lowerTooth.position.set(x, -mouthHeight * 0.15, -width * 0.020);
      lowerTooth.renderOrder = 4;
      lowerTeeth.add(lowerTooth);
    }
    teethMesh.add(upperTeeth, lowerTeeth);
    mouthGroup.add(teethMesh);
    lowerTeethBaseY = lowerTeeth.position.y;

    tongue = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshStandardMaterial({ color: 0x9d4655, roughness: 0.52, metalness: 0 })
    );
    tongue.name = "cora-tongue";
    tongue.scale.set(width * 0.20, mouthHeight * 0.10, width * 0.035);
    tongue.position.set(0, -mouthHeight * 0.25, -width * 0.015);
    tongue.renderOrder = 3;
    mouthGroup.add(tongue);

    mouthCavity.visible = false;
    teethMesh.visible = false;
    tongue.visible = false;
    mouthSeal.visible = true;
    mouthLine.visible = true;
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
    const uvAttribute = geometry.attributes.uv;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const textureInfo = uvAttribute && material && material.map ? getTexturePixels(material.map) : null;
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
      if (textureInfo && uvAttribute && (mode === "skin" || mode === "hair" || mode === "lip")) {
        const u = uvAttribute.getX(a) * wa + uvAttribute.getX(b) * wb + uvAttribute.getX(c) * wc;
        const v = uvAttribute.getY(a) * wa + uvAttribute.getY(b) * wb + uvAttribute.getY(c) * wc;
        color = sampleTexturePixel(textureInfo, u, v) || null;
      }
      if (!color && mode === "eye") color = eye.clone();
      else if (!color && mode === "teeth") color = teeth.clone();
      else if (!color && mode === "hair") color = hair.clone();
      else if (!color && mode === "iris") color = irisColor.clone();
      else if (!color && mode === "pupil") color = pupilColor.clone();
      else if (!color && mode === "highlight") color = highlightColor.clone();
      else if (!color && mode === "lip") color = lipColor.clone();
      else if (!color) {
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
    for (const mesh of allMeshes) {
      let mode, count = 0;
      if (mesh === faceSurface) { mode = "skin"; count = compact ? 2600 : 3500; }
      else if (mesh === headShell) { mode = "skin"; count = compact ? 900 : 1100; }
      else if (mesh.name === "cora-hair-cap") { mode = "hair"; count = compact ? 300 : 400; }
      else if (mesh.name.indexOf("cora-hair-card-") === 0) { mode = "hair"; count = compact ? 18 : 20; }
      else if (mesh.name.indexOf("cora-eye-sclera-") === 0) { mode = "eye"; count = 36; }
      else if (mesh.name.indexOf("cora-iris-") === 0 && mesh.name.indexOf("group") < 0) { mode = "iris"; count = 52; }
      else if (mesh.name.indexOf("cora-pupil-") === 0) { mode = "pupil"; count = 24; }
      else if (mesh.name.indexOf("cora-eye-highlight-") === 0) { mode = "highlight"; count = 8; }
      else if (mesh.name === "cora-mouth-seal") { mode = "skin"; count = 90; }
      else if (mesh.name === "cora-mouth-line") { mode = "lip"; count = 70; }
      else if (mesh.name === "cora-mouth-cavity") { mode = "lip"; count = 70; }
      else if (mesh.name.indexOf("cora-tooth-") === 0) { mode = "teeth"; count = 8; }
      else if (mesh.name === "cora-tongue") { mode = "lip"; count = 28; }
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

    camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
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
        faceMeshes = [];
        morphMaps = [];
        sourceMeshes = [];
        particleGroups = [];
        particleCount = 0;
        sceneNodes = [];
        meshInfo = [];
        try {
          prepareReferenceFace(root);
        } catch (error) {
          reject(error);
          return;
        }

        const bounds = new THREE.Box3().setFromObject(root);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        root.position.sub(center);
        root.updateMatrixWorld(true);

        root.traverse(node => {
          if (node.name) sceneNodes.push(node.name);
          if (!node.isMesh) return;
          meshInfo.push({
            name: node.name,
            material: (Array.isArray(node.material) ? node.material : [node.material]).map(m => m && m.name).filter(Boolean),
            vertices: node.geometry && node.geometry.attributes.position ? node.geometry.attributes.position.count : 0
          });
          if (node === faceSurface && node.morphTargetDictionary && node.morphTargetInfluences) {
            faceMeshes.push(node);
            morphMaps.push({ mesh: node, keys: Object.keys(node.morphTargetDictionary) });
            node.morphTargetInfluences.fill(0);
          }
          sourceMeshes.push(node);
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          const tunedMaterials = materials.map(material => {
            if (!material) return material;
            const tuned = material.clone();
            if ("roughness" in tuned) tuned.roughness = node === faceSurface ? 0.84 : 0.78;
            if ("metalness" in tuned) tuned.metalness = 0;
            if ("envMapIntensity" in tuned) tuned.envMapIntensity = 0.74;
            if (node === headShell && tuned.color) tuned.color.setHex(0xc7958b);
            if (node === faceSurface) {
              tuned.side = THREE.DoubleSide;
              tuned.transparent = true;
              tuned.depthWrite = false;
              tuned.opacity = 1;
            } else {
              tuned.side = THREE.DoubleSide;
              tuned.transparent = false;
              tuned.opacity = 1;
              tuned.depthWrite = true;
            }
            tuned.depthTest = true;
            tuned.needsUpdate = true;
            return tuned;
          });
          node.material = Array.isArray(node.material) ? tunedMaterials : tunedMaterials[0];
        });
        if (!faceMeshes.length) {
          reject(new Error("Reference-derived female face loaded without facial morph targets."));
          return;
        }
        scene.add(root);
        root.updateMatrixWorld(true);
        buildEyes();
        buildHair();
        buildMouth();
        buildParticleRig();

        const distance = Math.max(size.y * 2.25, size.z * 2.0, 4.7);
        camera.fov = 34;
        camera.position.set(0, size.y * 0.025, distance);
        camera.lookAt(0, 0, 0);
        camera.near = 0.05;
        camera.far = 30;
        camera.updateProjectionMatrix();
        modelReady = true;
        canvas.dataset.renderer = "threejs-reference-female-particles";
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
    setMorph("jawOpen", open);
    setMorph("mouthFunnel", viseme === "round" ? Math.max(0.25, open * 0.50) : 0);
    setMorph("mouthPucker", viseme === "pucker" ? Math.max(0.25, open * 0.45) : 0);
    setMorph("mouthClose", open < 0.12 ? 0.18 : 0);
    setMorph("eyeBlinkLeft", blink);
    setMorph("eyeBlinkRight", blink);
    setMorph("mouthSmileLeft", emotion === "joy" ? 0.42 : 0);
    setMorph("mouthSmileRight", emotion === "joy" ? 0.42 : 0);
    setMorph("mouthFrownLeft", emotion === "sad" || emotion === "empathy" ? 0.30 : 0);
    setMorph("mouthFrownRight", emotion === "sad" || emotion === "empathy" ? 0.30 : 0);
    setMorph("browInnerUp", emotion === "surprise" || emotion === "empathy" ? 0.34 : 0);
    setMorph("browDownLeft", emotion === "anger" ? 0.30 : 0);
    setMorph("browDownRight", emotion === "anger" ? 0.30 : 0);

    if (mouthSeal) mouthSeal.visible = open < 0.14;
    if (mouthLine) mouthLine.visible = open < 0.14;
    if (mouthCavity) {
      mouthCavity.visible = open >= 0.10;
      mouthCavity.scale.y = mouthCavityBaseY * (0.25 + open * 1.35);
    }
    if (teethMesh) teethMesh.visible = open >= 0.16;
    if (upperTeeth) upperTeeth.visible = open >= 0.16;
    if (lowerTeeth) {
      lowerTeeth.visible = open >= 0.16;
      lowerTeeth.position.y = lowerTeethBaseY - open * mouthHeight * 0.58;
    }
    if (tongue) tongue.visible = open >= 0.30;

    for (const eye of eyeParts) {
      eye.sclera.scale.y = eye.baseScleraScale.y * (1 - blink * 0.90);
      eye.irisGroup.scale.y = eye.baseIrisScale.y * (1 - blink * 0.96);
    }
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
    const jawKey = faceSurface && faceSurface.morphTargetDictionary ? Object.keys(faceSurface.morphTargetDictionary).find(k => normalizedMorph(k) === "jawopen") : null;
    const closeKey = faceSurface && faceSurface.morphTargetDictionary ? Object.keys(faceSurface.morphTargetDictionary).find(k => normalizedMorph(k) === "mouthclose") : null;
    const faceMaterial = faceSurface ? (Array.isArray(faceSurface.material) ? faceSurface.material[0] : faceSurface.material) : null;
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
      jawOpenInfluence: jawKey && faceSurface ? faceSurface.morphTargetInfluences[faceSurface.morphTargetDictionary[jawKey]] : null,
      mouthCloseInfluence: closeKey && faceSurface ? faceSurface.morphTargetInfluences[faceSurface.morphTargetDictionary[closeKey]] : null,
      mouthSealVisible: !!(mouthSeal && mouthSeal.visible),
      mouthLineVisible: !!(mouthLine && mouthLine.visible),
      mouthCavityVisible: !!(mouthCavity && mouthCavity.visible),
      teethVisible: !!(teethMesh && teethMesh.visible),
      mouthSealWorld: mouthSeal ? mouthSeal.getWorldPosition(new THREE.Vector3()).toArray() : null,
      teethBounds: teethMesh ? (() => { const b = new THREE.Box3().setFromObject(teethMesh); return { min: b.min.toArray(), max: b.max.toArray(), center: b.getCenter(new THREE.Vector3()).toArray() }; })() : null,
      headBounds: headGroup ? (() => { const b = new THREE.Box3().setFromObject(headGroup); return { min: b.min.toArray(), max: b.max.toArray(), center: b.getCenter(new THREE.Vector3()).toArray() }; })() : null,
      faceMeshName: faceSurface ? faceSurface.name : null,
      textureMapped: !!(faceMaterial && faceMaterial.map),
      headShellVertices: headShell && headShell.geometry.attributes.position ? headShell.geometry.attributes.position.count : 0,
      eyeCenters: eyeParts.map(eye => ({ side: eye.side, position: eye.group.getWorldPosition(new THREE.Vector3()).toArray(), iris: eye.irisGroup.getWorldPosition(new THREE.Vector3()).toArray() })),
      hairMeshes: hairGroup ? hairGroup.children.map(node => node.name) : [],
      error: errorText
    };
  }

  window.CoraFace = { mount, setEmotion, setState, setVoiceLevel, setSpeechText, setSpeechProgress, destroy, getDebugInfo };
})(window, document);
