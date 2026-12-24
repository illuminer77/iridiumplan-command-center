/* CoraFace — source-sampled particle portrait; dependency-free Canvas2D. */
(function (window, document) {
  "use strict";

  const CROP = { x: 17, y: 0, width: 182, height: 187 };
  const HEAD = [
    [0.50, 0.015], [0.66, 0.035], [0.80, 0.13], [0.91, 0.30],
    [0.96, 0.48], [0.90, 0.66], [0.80, 0.82], [0.66, 0.95],
    [0.50, 0.995], [0.34, 0.95], [0.20, 0.82], [0.10, 0.66],
    [0.04, 0.48], [0.09, 0.30], [0.20, 0.13], [0.34, 0.035]
  ];
  const EMOTIONS = {
    neutral: "#a98bff", joy: "#e8bd78", sad: "#719bdc",
    anger: "#e77d88", empathy: "#b8a0ed", surprise: "#74d7e8", focus: "#84cbbd"
  };

  let host = null, canvas = null, ctx = null, fallback = null, image = null;
  let observer = null, raf = 0, points = [], width = 1, height = 1, dpr = 1;
  let scale = 1, originX = 0, originY = 0, ready = false, destroyed = false;
  let emotion = "neutral", state = "ready", voiceLevel = 0, pointerX = 0, pointerY = 0;
  let blinkStart = -1, nextBlink = 0, lastFrame = 0, frameCount = 0;
  let reducedMotion = false, visible = true, imageUrl = "./assets/iridium-avatar.jpg";
  let mediaQuery = null;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const insideHead = (x, y) => {
    let inside = false;
    for (let i = 0, j = HEAD.length - 1; i < HEAD.length; j = i++) {
      const xi = HEAD[i][0] * CROP.width, yi = HEAD[i][1] * CROP.height;
      const xj = HEAD[j][0] * CROP.width, yj = HEAD[j][1] * CROP.height;
      const crosses = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-6) + xi);
      if (crosses) inside = !inside;
    }
    return inside;
  };

  function setFallback(show) {
    if (fallback) fallback.style.opacity = show ? "1" : "0";
    if (canvas) canvas.style.opacity = show ? "0" : "1";
  }

  function buildPointCloud() {
    if (!image || !image.complete || !image.naturalWidth) throw new Error("Cora portrait image is unavailable.");
    const source = document.createElement("canvas");
    source.width = CROP.width;
    source.height = CROP.height;
    const sourceContext = source.getContext("2d", { willReadFrequently: true });
    if (!sourceContext) throw new Error("Canvas image sampling is unavailable.");
    sourceContext.drawImage(image, CROP.x, CROP.y, CROP.width, CROP.height, 0, 0, CROP.width, CROP.height);
    const pixels = sourceContext.getImageData(0, 0, CROP.width, CROP.height).data;
    const mobile = window.innerWidth < 760;
    const maxPoints = mobile ? 9000 : 18000;
    const step = Math.max(1, Math.sqrt((CROP.width * CROP.height * 0.7) / maxPoints));
    const sampled = [];
    let index = 0;
    for (let y = 0; y < CROP.height; y += step) {
      for (let x = 0; x < CROP.width; x += step) {
        if (!insideHead(x, y)) continue;
        const px = Math.floor(x), py = Math.floor(y);
        const offset = (py * CROP.width + px) * 4;
        const alpha = pixels[offset + 3] / 255;
        const red = pixels[offset], green = pixels[offset + 1], blue = pixels[offset + 2];
        const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722;
        if (alpha < 0.2 || luminance < 5) continue;
        const eyeZone = y / CROP.height > 0.34 && y / CROP.height < 0.53 && x / CROP.width > 0.16 && x / CROP.width < 0.84;
        const mouthZone = y / CROP.height > 0.70 && y / CROP.height < 0.91 && x / CROP.width > 0.32 && x / CROP.width < 0.68;
        const hash = Math.sin((x + 17) * 12.9898 + (y + 31) * 78.233) * 43758.5453;
        const phase = (hash - Math.floor(hash)) * Math.PI * 2;
        const depth = 1 - Math.abs(x / CROP.width - 0.5) * 0.7;
        const radius = 0.55 + (luminance / 255) * 0.62;
        sampled.push({
          x: x - CROP.width / 2, y: y - CROP.height / 2,
          red, green, blue, alpha: Math.min(0.96, 0.25 + luminance / 330),
          phase, depth, radius, eyeZone, mouthZone,
          color: "rgb(" + red + "," + green + "," + blue + ")"
        });
        index++;
      }
    }
    if (sampled.length > maxPoints) {
      const reduced = [];
      const stride = sampled.length / maxPoints;
      for (let i = 0; i < maxPoints; i++) reduced.push(sampled[Math.floor(i * stride)]);
      points = reduced;
    } else {
      points = sampled;
    }
    if (points.length < 800) throw new Error("Cora face mask produced too few particles.");
  }

  function resize() {
    if (!canvas || !host || destroyed) return;
    const rect = host.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.25 : 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = Math.min(width / CROP.width, height / CROP.height) * 0.94;
    originX = (width - CROP.width * scale) / 2;
    originY = (height - CROP.height * scale) / 2;
    draw(performance.now());
  }

  function blinkAt(time) {
    if (blinkStart < 0 && time >= nextBlink) blinkStart = time;
    if (blinkStart < 0) return 0;
    const elapsed = time - blinkStart;
    if (elapsed > 170) {
      blinkStart = -1;
      nextBlink = time + 2800 + Math.random() * 2200;
      return 0;
    }
    return Math.sin((elapsed / 170) * Math.PI);
  }

  function draw(time) {
    if (!ctx || !ready || destroyed) return;
    ctx.clearRect(0, 0, width, height);
    const blink = reducedMotion ? 0 : blinkAt(time);
    const speaking = state === "speaking" ? 1 : 0;
    const mouth = clamp(voiceLevel, 0, 1) * 0.85 + speaking * 0.08;
    const motion = reducedMotion ? 0 : 1;
    const tint = EMOTIONS[emotion] || EMOTIONS.neutral;

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.055;
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.ellipse(width / 2, height * 0.48, Math.min(width, height) * 0.27, Math.min(width, height) * 0.39, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const wave = Math.sin(time * 0.00075 + p.phase) * 0.34 * motion;
      let localX = p.x + wave + pointerX * (p.eyeZone ? 2.4 : 0.55) * p.depth;
      let localY = p.y + Math.cos(time * 0.00062 + p.phase) * 0.28 * motion + pointerY * (p.eyeZone ? 1.8 : 0.45);
      if (p.eyeZone) {
        const eyeCenter = CROP.height * 0.435 - CROP.height / 2;
        localY = eyeCenter + (localY - eyeCenter) * (1 - blink * 0.78);
      }
      if (p.mouthZone) localY += mouth * scale * 4.4;
      const perspective = 1 + (localX / CROP.width) * pointerX * 0.018;
      const x = originX + (localX + CROP.width / 2) * scale * perspective;
      const y = originY + (localY + CROP.height / 2) * scale;
      const shimmer = 0.84 + Math.sin(time * 0.0012 + p.phase) * 0.13 * motion;
      ctx.globalAlpha = p.alpha * shimmer;
      ctx.fillStyle = p.color;
      const size = Math.max(0.55, p.radius * scale * (0.58 + p.depth * 0.16));
      ctx.fillRect(x, y, size, size);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    frameCount++;
    canvas.dataset.ready = "1";
    canvas.dataset.renderer = "source-sampled-2d-particles";
    canvas.dataset.particles = String(points.length);
    canvas.dataset.frames = String(frameCount);
    canvas.dataset.emotion = emotion;
    canvas.dataset.state = state;
  }

  function tick(time) {
    raf = 0;
    if (destroyed || !visible || reducedMotion || !ready) return;
    if (time - lastFrame < 28) {
      raf = window.requestAnimationFrame(tick);
      return;
    }
    lastFrame = time;
    draw(time);
    raf = window.requestAnimationFrame(tick);
  }

  function start() {
    if (destroyed || !ready || !visible || reducedMotion || raf) return;
    raf = window.requestAnimationFrame(tick);
  }

  function onPointerMove(event) {
    if (!host) return;
    const rect = host.getBoundingClientRect();
    pointerX = clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
    pointerY = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
  }

  function onPointerLeave() {
    pointerX = 0;
    pointerY = 0;
  }

  function onVisibilityChange() {
    visible = !document.hidden;
    if (!visible && raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    } else {
      start();
    }
  }

  function onMotionChange(event) {
    reducedMotion = !!event.matches;
    if (reducedMotion && raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
    if (ready) draw(performance.now());
    start();
  }

  function mount(targetHost) {
    if (!destroyed && host && canvas && image) return true;
    if (destroyed) {
      destroyed = false;
      ready = false;
      points = [];
      frameCount = 0;
      lastFrame = 0;
    }
    host = targetHost || document.querySelector(".portrait-stage");
    if (!host) return false;
    canvas = document.getElementById("entityCgi");
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.id = "entityCgi";
      canvas.className = "cora-canvas";
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "چهره متحرک Cora");
      host.appendChild(canvas);
    }
    fallback = document.getElementById("coraFallback");
    ctx = canvas.getContext("2d", { alpha: true, desynchronized: true });
    if (!ctx) {
      setFallback(true);
      return false;
    }
    image = new Image();
    image.decoding = "async";
    nextBlink = performance.now() + 1200;
    image.onload = function () {
      if (destroyed) return;
      try {
        buildPointCloud();
        ready = true;
        setFallback(false);
        resize();
        if (!reducedMotion) start();
      } catch (error) {
        console.error("CoraFace initialization:", error);
        setFallback(true);
      }
    };
    image.onerror = function () {
      if (destroyed) return;
      setFallback(true);
      if (fallback) fallback.alt = "تصویر جایگزین Cora در دسترس نیست";
    };
    image.src = imageUrl;
    mediaQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    reducedMotion = !!(mediaQuery && mediaQuery.matches);
    visible = !document.hidden;
    if (window.ResizeObserver) {
      observer = new ResizeObserver(resize);
      observer.observe(host);
    } else {
      window.addEventListener("resize", resize);
    }
    host.addEventListener("pointermove", onPointerMove, { passive: true });
    host.addEventListener("pointerleave", onPointerLeave, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    if (mediaQuery) {
      if (mediaQuery.addEventListener) mediaQuery.addEventListener("change", onMotionChange);
      else if (mediaQuery.addListener) mediaQuery.addListener(onMotionChange);
    }
    return true;
  }

  function setEmotion(value) {
    emotion = EMOTIONS[value] ? value : "neutral";
    if (document.body) document.body.dataset.characterEmotion = emotion;
    if (ready) draw(performance.now());
  }

  function setState(value) {
    state = String(value || "ready");
    if (document.body) document.body.dataset.characterState = state;
    if (ready) draw(performance.now());
  }

  function setVoiceLevel(value) {
    voiceLevel = clamp(Number(value) || 0, 0, 1);
    if (ready && reducedMotion) draw(performance.now());
  }

  function destroy() {
    destroyed = true;
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
    if (observer) observer.disconnect();
    observer = null;
    window.removeEventListener("resize", resize);
    if (host) {
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerleave", onPointerLeave);
    }
    document.removeEventListener("visibilitychange", onVisibilityChange);
    if (mediaQuery) {
      if (mediaQuery.removeEventListener) mediaQuery.removeEventListener("change", onMotionChange);
      else if (mediaQuery.removeListener) mediaQuery.removeListener(onMotionChange);
    }
    points = [];
    ready = false;
    if (canvas) canvas.dataset.ready = "0";
    setFallback(true);
    image = null;
    ctx = null;
    host = null;
    mediaQuery = null;
  }

  window.CoraFace = { mount, setEmotion, setState, setVoiceLevel, destroy };
})(window, document);
