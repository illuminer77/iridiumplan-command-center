/* CoraFace — reference-derived female 3D head with photo-textured face, facial rig and live particles. */
(function (window, document) {
  "use strict";

  const THREE_VERSION = "0.180.0";
  const MODEL_URL = new URL("./assets/cora-female-face.glb?v=20261228-facecap-rig-v1", document.baseURI).href;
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

  let THREE = null, GLTFLoader = null, RoomEnvironment = null;
  let runtimePromise = null, renderer = null, scene = null, camera = null, root = null;
  let faceMeshes = [], morphMaps = [], sourceMeshes = [], particleGroups = [], particleMaterial = null, particleCount = 0, aura = null, auraMaterial = null, rimLight = null;
  let host = null, canvas = null, resizeObserver = null, raf = 0;
  let leftEyeGroup = null, rightEyeGroup = null, leftEyeBase = null, rightEyeBase = null, mouthSeal = null, mouthLine = null, teethMesh = null;
  let faceSurface = null, headShell = null, headGroup = null, hairGroup = null, hairTexture = null, hairMaterialRef = null, avatarImage = null, irisTexture = null, eyeTextureSources = [];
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
    const cdnFallback = "https://esm.sh/three@" + THREE_VERSION;
    runtimePromise = (async () => {
      let lastError = null;
      for (const base of [CDN, cdnFallback]) {
        try {
          const [three, gltf, room] = await Promise.all([
            import(base + "/build/three.module.js"),
            import(base + "/examples/jsm/loaders/GLTFLoader.js"),
            import(base + "/examples/jsm/environments/RoomEnvironment.js")
          ]);
          THREE = three;
          GLTFLoader = gltf.GLTFLoader;
          RoomEnvironment = room.RoomEnvironment;
          return true;
        } catch (error) {
          lastError = error;
          THREE = null;
          GLTFLoader = null;
          RoomEnvironment = null;
        }
      }
      runtimePromise = null;
      throw lastError || new Error("Three.js runtime could not be loaded from either CDN.");
    })();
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
    const facePosition = new THREE.Vector3();
    const faceQuaternion = new THREE.Quaternion();
    const faceScale = new THREE.Vector3();
    faceMatrix.decompose(facePosition, faceQuaternion, faceScale);
    faceScale.x *= 0.88;
    faceScale.y *= 1.10;
    facePosition.y += 0.025;
    faceMatrix.compose(facePosition, faceQuaternion, faceScale);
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
      material.vertexColors = false;
      if ("roughness" in material) material.roughness = 0.82;
      if ("metalness" in material) material.metalness = 0;
      material.side = THREE.DoubleSide;
      material.transparent = false;
      material.opacity = 1;
      material.depthWrite = true;
      material.needsUpdate = true;
    });

    modelRoot.updateMatrixWorld(true);
    trimReferenceHeadShell();
    buildReferenceExpressionMorphs();
  }

  function trimReferenceHeadShell() {
    if (!headShell || !faceSurface) return;
    const faceBounds = new THREE.Box3().setFromObject(faceSurface);
    const faceSize = faceBounds.getSize(new THREE.Vector3());
    const cutoff = faceBounds.min.y + faceSize.y * 0.265;
    const cutoffZ = faceBounds.min.z - faceSize.z * 0.45;
    const geometry = headShell.geometry;
    const position = geometry.attributes.position;
    const sourceIndex = geometry.index;
    const triangleCount = sourceIndex ? Math.floor(sourceIndex.count / 3) : Math.floor(position.count / 3);
    const kept = [];
    const pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3();
    for (let t = 0; t < triangleCount; t++) {
      const a = sourceIndex ? sourceIndex.getX(t * 3) : t * 3;
      const b = sourceIndex ? sourceIndex.getX(t * 3 + 1) : t * 3 + 1;
      const d = sourceIndex ? sourceIndex.getX(t * 3 + 2) : t * 3 + 2;
      pa.fromBufferAttribute(position, a).applyMatrix4(headShell.matrix);
      pb.fromBufferAttribute(position, b).applyMatrix4(headShell.matrix);
      pc.fromBufferAttribute(position, d).applyMatrix4(headShell.matrix);
      const centerY = (pa.y + pb.y + pc.y) / 3;
      const centerZ = (pa.z + pb.z + pc.z) / 3;
      if (centerY >= cutoff && centerZ <= cutoffZ) kept.push(a, b, d);
    }
    const trimmed = geometry.clone();
    trimmed.setIndex(kept);
    trimmed.clearGroups();
    if (trimmed.attributes.color) trimmed.deleteAttribute("color");
    trimmed.computeVertexNormals();
    geometry.dispose();
    headShell.geometry = trimmed;
    headShell.material = new THREE.MeshStandardMaterial({ color: 0xc7958b, roughness: 0.84, metalness: 0, side: THREE.DoubleSide, vertexColors: false });
    headShell.renderOrder = 0;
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


  async function buildHair() {
    if (!root || !headGroup || !headShell) return;
    const imageUrl = new URL("./assets/iridium-avatar.jpg", document.baseURI).href;
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load Cora reference hair texture."));
      img.src = imageUrl;
    });
    avatarImage = image;

    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth || image.width;
    canvas.height = image.naturalHeight || image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = imageData.data;
    const w = canvas.width, h = canvas.height;
    const faceProfile = [
      [0.12, 0.015], [0.16, 0.14], [0.22, 0.24], [0.32, 0.30],
      [0.45, 0.32], [0.58, 0.31], [0.70, 0.26], [0.80, 0.16], [0.86, 0.025]
    ];

    for (let y = 0; y < h; y++) {
      const ny = y / h;
      for (let x = 0; x < w; x++) {
        const nx = x / w;
        const offset = (y * w + x) * 4;
        const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
        const brightness = (r + g + b) / 3;
        const purpleBias = (r + b) * 0.5 - g;
        let halfFace = 0;
        for (let p = 0; p < faceProfile.length - 1; p++) {
          const a = faceProfile[p], b = faceProfile[p + 1];
          if (ny >= a[0] && ny <= b[0]) {
            const t = (ny - a[0]) / (b[0] - a[0]);
            halfFace = a[1] + (b[1] - a[1]) * t;
            break;
          }
        }
        const insideFace = Math.abs(nx - 0.5) < halfFace;
        const crownRegion = ny < 0.22 && nx > 0.08 && nx < 0.92;
        const sideRegion = (nx < 0.36 || nx > 0.64) && ny > 0.10 && ny < 0.91;
        const hairRegion = crownRegion || sideRegion;
        const skinPixel = r > g * 1.08 && g > b * 0.92 && brightness > 68;
        let alpha = 0;
        if (hairRegion && !insideFace && !skinPixel) {
          alpha = Math.max(0, Math.min(1, (brightness - 10) / 30));
          if (purpleBias > 4 && brightness > 12) alpha = Math.max(alpha, Math.min(0.92, (purpleBias + 8) / 50));
          if (ny > 0.82) alpha *= 0.78;
          if (nx < 0.035 || nx > 0.965) alpha *= 0.65;
        }
        pixels[offset + 3] = Math.round(pixels[offset + 3] * alpha);
      }
    }
    context.putImageData(imageData, 0, 0);

    hairTexture = new THREE.CanvasTexture(canvas);
    hairTexture.colorSpace = THREE.SRGBColorSpace;
    hairTexture.wrapS = THREE.ClampToEdgeWrapping;
    hairTexture.wrapT = THREE.ClampToEdgeWrapping;
    hairTexture.needsUpdate = true;

    root.updateMatrixWorld(true);
    const fullBounds = new THREE.Box3().setFromObject(headGroup);
    const shellBounds = new THREE.Box3().setFromObject(headShell);
    const shellMax = root.worldToLocal(shellBounds.max.clone());
    const shellMin = root.worldToLocal(shellBounds.min.clone());
    const min = root.worldToLocal(fullBounds.min.clone());
    const max = root.worldToLocal(fullBounds.max.clone());
    const width = Math.max(0.8, max.x - min.x);
    const height = Math.max(1.0, max.y - min.y);
    const depth = Math.max(0.8, max.z - min.z);
    const cx = (min.x + max.x) * 0.5;
    const cy = (min.y + max.y) * 0.5;
    const cz = (min.z + max.z) * 0.5;

    hairGroup = new THREE.Group();
    hairGroup.name = "cora-hair-group";
    root.add(hairGroup);

    const columns = 64;
    const rows = 72;
    const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
    const uvs = new Float32Array((columns + 1) * (rows + 1) * 2);
    const indices = [];
    const radiusX = width * 0.62;
    const radiusZ = depth * 0.60;
    const hairHeight = height * 1.34;
    const top = max.y + height * 0.045;

    for (let row = 0; row <= rows; row++) {
      const v = row / rows;
      const y = top - v * hairHeight;
      for (let col = 0; col <= columns; col++) {
        const u = col / columns;
        const angle = (u - 0.5) * 2.55;
        const wave = Math.sin(v * 8.5 + u * 5.2) * 0.018;
        const x = cx + Math.sin(angle) * radiusX + wave;
        const z = cz + Math.cos(angle) * radiusZ + Math.sin(v * 6.4 + u * 7.1) * 0.018;
        const vertex = (row * (columns + 1) + col) * 3;
        positions[vertex] = x;
        positions[vertex + 1] = y;
        positions[vertex + 2] = z;
        const uv = (row * (columns + 1) + col) * 2;
        uvs[uv] = u;
        uvs[uv + 1] = 1 - v;
        if (row < rows && col < columns) {
          const a = row * (columns + 1) + col;
          const b = a + 1;
          const c = a + columns + 1;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    const hairGeometry = new THREE.BufferGeometry();
    hairGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    hairGeometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    hairGeometry.setIndex(indices);
    hairGeometry.computeVertexNormals();
    const hairMaterial = new THREE.MeshBasicMaterial({
      map: hairTexture,
      color: 0xffffff,
      transparent: true,
      alphaTest: 0.035,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: true,
      toneMapped: false
    });
    hairMaterial.onBeforeCompile = shader => {
      shader.uniforms.uCoraHairTime = { value: 0 };
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uCoraHairTime;");
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        float hairFlow = smoothstep(-1.2, 1.2, position.y);
        transformed.x += sin(position.y * 3.6 + uCoraHairTime * 0.9 + uv.x * 5.0) * 0.010 * hairFlow;
        transformed.z += cos(position.x * 3.2 + uCoraHairTime * 0.72 + uv.x * 4.0) * 0.007 * hairFlow;
      `);
      hairMaterial.userData.shader = shader;
    };
    hairMaterialRef = hairMaterial;
    const hairShell = new THREE.Mesh(hairGeometry, hairMaterial);
    hairShell.name = "cora-hair-shell";
    hairShell.frustumCulled = false;
    hairShell.renderOrder = 2;
    hairGroup.add(hairShell);


  }

  function buildEyes() {
    eyeParts = [];
    eyeTextureSources = [];
    if (!faceSurface || !root) return;
    root.updateMatrixWorld(true);

    if (!irisTexture) {
      const irisCanvas = document.createElement("canvas");
      irisCanvas.width = 128;
      irisCanvas.height = 128;
      const ctx = irisCanvas.getContext("2d");
      const gradient = ctx.createRadialGradient(64, 64, 3, 64, 64, 62);
      gradient.addColorStop(0, "#1c100b");
      gradient.addColorStop(0.18, "#3d291b");
      gradient.addColorStop(0.42, "#6a4a2f");
      gradient.addColorStop(0.72, "#4a3524");
      gradient.addColorStop(1, "#120a06");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 112; i++) {
        const angle = (i / 112) * Math.PI * 2;
        const inner = 18 + (i % 7) * 2;
        const outer = 56 - (i % 5) * 1.5;
        ctx.beginPath();
        ctx.moveTo(64 + Math.cos(angle) * inner, 64 + Math.sin(angle) * inner);
        ctx.lineTo(64 + Math.cos(angle) * outer, 64 + Math.sin(angle) * outer);
        ctx.strokeStyle = i % 3 === 0 ? "rgba(150,105,66,0.18)" : "rgba(30,18,12,0.28)";
        ctx.lineWidth = i % 4 === 0 ? 1.6 : 0.8;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(64, 64, 59, 0, Math.PI * 2);
      ctx.strokeStyle = "#1a100b";
      ctx.lineWidth = 5;
      ctx.stroke();
      irisTexture = new THREE.CanvasTexture(irisCanvas);
      irisTexture.colorSpace = THREE.SRGBColorSpace;
      irisTexture.needsUpdate = true;
    }

    function createEye(side, cornerA, cornerB, upperIndex, lowerIndex) {
      const pA = faceLandmarkWorld(cornerA);
      const pB = faceLandmarkWorld(cornerB);
      const pUpper = faceLandmarkWorld(upperIndex);
      const pLower = faceLandmarkWorld(lowerIndex);
      const centerWorld = pA.clone().add(pB).add(pUpper).add(pLower).multiplyScalar(0.25);
      const eyeWidth = pA.distanceTo(pB);
      const eyeHeight = Math.max(pUpper.distanceTo(pLower), eyeWidth * 0.22);
      const normalWorld = faceNormalWorld(cornerA).add(faceNormalWorld(cornerB)).add(faceNormalWorld(upperIndex)).add(faceNormalWorld(lowerIndex)).normalize();
      if (normalWorld.z < 0) normalWorld.negate();
      const centerRoot = root.worldToLocal(centerWorld.clone());
      const normalRoot = root.worldToLocal(centerWorld.clone().add(normalWorld)).sub(centerRoot).normalize();

      const eyeAnchor = new THREE.Group();
      eyeAnchor.name = "cora-eye-" + side + "-group";
      eyeAnchor.position.copy(centerRoot).addScaledVector(normalRoot, -eyeWidth * 0.12);
      eyeAnchor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normalRoot);
      root.add(eyeAnchor);

      const scleraShape = new THREE.Shape();
      scleraShape.moveTo(-1, 0);
      scleraShape.bezierCurveTo(-0.58, 0.58, 0.58, 0.58, 1, 0);
      scleraShape.bezierCurveTo(0.58, -0.58, -0.58, -0.58, -1, 0);
      const sclera = new THREE.Mesh(
        new THREE.ShapeGeometry(scleraShape, 40),
        new THREE.MeshBasicMaterial({ color: 0xcfc3b8, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
      );
      sclera.name = "cora-eye-sclera-" + side;
      sclera.scale.set(eyeWidth * 0.46, eyeHeight * 0.64, 1);
      sclera.renderOrder = 3;
      eyeAnchor.add(sclera);

      const irisGroup = new THREE.Group();
      irisGroup.name = "cora-eye-motion-" + side;
      irisGroup.position.z = eyeWidth * 0.055;
      eyeAnchor.add(irisGroup);

      const iris = new THREE.Mesh(
        new THREE.CircleGeometry(eyeWidth * 0.16, 48),
        new THREE.MeshBasicMaterial({ map: irisTexture, side: THREE.DoubleSide, depthWrite: false, depthTest: false, toneMapped: false })
      );
      iris.name = "cora-iris-" + side;
      iris.renderOrder = 5;
      irisGroup.add(iris);

      const pupil = new THREE.Mesh(
        new THREE.CircleGeometry(eyeWidth * 0.075, 32),
        new THREE.MeshBasicMaterial({ color: 0x080604, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
      );
      pupil.name = "cora-pupil-" + side;
      pupil.position.z = eyeWidth * 0.008;
      pupil.renderOrder = 6;
      irisGroup.add(pupil);

      const highlight = new THREE.Mesh(
        new THREE.CircleGeometry(eyeWidth * 0.021, 20),
        new THREE.MeshBasicMaterial({ color: 0xfff4e8, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
      );
      highlight.name = "cora-eye-highlight-" + side;
      highlight.position.set(-eyeWidth * 0.045, eyeWidth * 0.045, eyeWidth * 0.016);
      highlight.renderOrder = 7;
      irisGroup.add(highlight);

      eyeParts.push({
        side, group: eyeAnchor, sclera, irisGroup, eyeWidth, eyeHeight,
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
    mouthCavity.renderOrder = 2;
    mouthGroup.add(mouthCavity);
    mouthCavityBaseY = mouthCavity.scale.y;

    const skinColor = sampleFaceSkinColor();
    mouthSeal = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.MeshBasicMaterial({ color: skinColor, side: THREE.DoubleSide, depthWrite: false, depthTest: false })
    );
    mouthSeal.name = "cora-mouth-seal";
    mouthSeal.scale.set(width * 0.68, mouthHeight * 0.62, width * 0.11);
    mouthSeal.position.z = -width * 0.025;
    mouthSeal.renderOrder = 1;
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
      upperTooth.renderOrder = 3;
      upperTeeth.add(upperTooth);

      const lowerTooth = new THREE.Mesh(toothGeometry, toothMaterial);
      lowerTooth.name = "cora-tooth-lower-" + i;
      lowerTooth.scale.set(scaleX, mouthHeight * 0.18, width * 0.016);
      lowerTooth.position.set(x, -mouthHeight * 0.15, -width * 0.020);
      lowerTooth.renderOrder = 3;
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
      let transparentTextureSample = false;
      if (textureInfo && uvAttribute && (mode === "skin" || mode === "hair" || mode === "lip" || mode === "eye" || mode === "iris")) {
        const u = uvAttribute.getX(a) * wa + uvAttribute.getX(b) * wb + uvAttribute.getX(c) * wc;
        const v = uvAttribute.getY(a) * wa + uvAttribute.getY(b) * wb + uvAttribute.getY(c) * wc;
        color = sampleTexturePixel(textureInfo, u, v) || null;
        transparentTextureSample = !color;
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
      if (transparentTextureSample) sizes[i] = 0;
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
      else if (mesh.name === "cora-hair-shell") { mode = "hair"; count = compact ? 650 : 850; }
      else if (mesh.name === "cora-hair-crown") { mode = "hair"; count = compact ? 220 : 280; }
      else if (mesh.name.indexOf("cora-eye-sclera-") === 0) { mode = "eye"; count = 48; }
      else if (mesh.name.indexOf("cora-iris-") === 0) { mode = "iris"; count = 56; }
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
    const loader = new GLTFLoader();

    return new Promise((resolve, reject) => {
      loader.load(MODEL_URL, async gltf => {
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
              node.renderOrder = 4;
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
        try {
          await buildHair();
        } catch (hairError) {
          reject(hairError);
          return;
        }
        buildEyes();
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
      const message = error && error.message ? error.message : String(error);
      // Release partially-created WebGL resources and allow a later mount to retry.
      destroy();
      errorText = message;
      if (canvas) {
        canvas.dataset.ready = "0";
        canvas.dataset.renderer = "unavailable";
        canvas.setAttribute("aria-label", "چهره سه‌بعدی Cora بارگذاری نشد؛ با ورود دوباره تلاش می‌شود");
      }
      const status = document.getElementById("coraState");
      if (status) status.textContent = "بارگذاری چهره ناموفق بود؛ با ورود دوباره تلاش می‌کنم";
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
      const idleTime = (now - startTime) * 0.001;
      if (hairGroup) { hairGroup.rotation.z = Math.sin(idleTime * 0.72) * 0.008 + targetX * 0.006; hairGroup.rotation.x = Math.sin(idleTime * 0.53 + 0.8) * 0.004; }
      if (hairMaterialRef && hairMaterialRef.userData.shader) hairMaterialRef.userData.shader.uniforms.uCoraHairTime.value = idleTime;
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
    if (now - lastFrame < (compact ? 33.3 : 16.7)) { start(); return; }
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
      host.removeEventListener("pointerdown", pointerDown);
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

    if (scene) {
      const geometries = new Set(), materials = new Set(), textures = new Set();
      scene.traverse(node => {
        if (node.geometry) geometries.add(node.geometry);
        const list = Array.isArray(node.material) ? node.material : (node.material ? [node.material] : []);
        for (const material of list) {
          materials.add(material);
          for (const key of Object.keys(material)) {
            const value = material[key];
            if (value && value.isTexture) textures.add(value);
          }
        }
      });
      if (scene.environment && scene.environment.isTexture) textures.add(scene.environment);
      if (scene.background && scene.background.isTexture) textures.add(scene.background);
      textures.forEach(texture => texture.dispose());
      materials.forEach(material => material.dispose());
      geometries.forEach(geometry => geometry.dispose());
      scene.clear();
    }
    if (renderer) {
      if (renderer.renderLists) renderer.renderLists.dispose();
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
    }
    renderer = null; scene = null; camera = null; root = null; faceSurface = null;
    headShell = null; headGroup = null; hairGroup = null; hairTexture = null; hairMaterialRef = null; avatarImage = null; irisTexture = null;
    faceMeshes = []; morphMaps = []; sourceMeshes = []; particleGroups = []; particleMaterial = null; particleCount = 0;
    aura = null; auraMaterial = null; rimLight = null;
    leftEyeGroup = null; rightEyeGroup = null; leftEyeBase = null; rightEyeBase = null;
    mouthSeal = null; mouthLine = null; teethMesh = null; mouthCavity = null;
    upperTeeth = null; lowerTeeth = null; tongue = null; mouthHeight = 0; lowerTeethBaseY = 0; mouthCavityBaseY = 0;
    eyeParts = []; eyeTextureSources = []; sceneNodes = []; meshInfo = []; frames = 0;
    initialized = false; modelReady = false; errorText = ""; lastFrame = 0; lastParticleUpdate = 0; host = null;
    if (canvas) { canvas.dataset.ready = "0"; canvas.dataset.renderer = "unmounted"; }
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
      hairMotionEnabled: Boolean(hairGroup && hairMaterialRef),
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
      hairTextureMapped: !!(hairGroup && hairGroup.children.some(node => node.isMesh && node.material && node.material.map)),
      error: errorText
    };
  }

  window.CoraFace = { mount, setEmotion, setState, setVoiceLevel, setSpeechText, setSpeechProgress, destroy, getDebugInfo };
})(window, document);
