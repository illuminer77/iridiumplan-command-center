/* IRIDIUMPLAN Cora application controller — interactive 3D face edition. */
(function () {
  "use strict";

  const SUPABASE_URL = "https://qvxlodifxnxzapyzmijh.supabase.co";
  const KEY = "sb_publishable_iJBuaGXE6YZNdEX8zkqVgQ_v0uCqN7_";
  const CORE = SUPABASE_URL + "/functions/v1/iridium-core";
  const VOICE_URL = SUPABASE_URL + "/functions/v1/iridium-voice";
  const sb = window.supabase.createClient(SUPABASE_URL, KEY);
  const $ = (id) => document.getElementById(id);
  const auth = $("auth"), app = $("app"), login = $("login");
  const messages = $("messages"), prompt = $("prompt");
  // Keep the 3D face renderer idle while the authenticated app shell is hidden.
  if (window.CoraFace && typeof window.CoraFace.destroy === "function") window.CoraFace.destroy();
  let activeSession = null, conversationId = null, voiceEnabled = localStorage.getItem("cora.voice") !== "false";
  let recognition = null, voiceQueue = [], voiceBusy = false, voiceAbort = null, voicePrefetch = null, voiceAudio = null, voiceContext = null, voiceAnalyser = null, voiceSource = null, voiceRaf = 0, voiceGeneration = 0, nativeSpeech = null, nativeSpeechRaf = 0;
  let controlData = null, activeControlTab = "overview", controlNotice = "", controlError = "";
  let cloudflareResult = null;
  let imageGenerationBusy = false;

  const escapeText = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));

  function setStatus(text, kind) {
    $("connectionStatus").textContent = text;
    $("connectionStatus").className = "connection-status " + (kind || "");
  }

  function setCoraState(text, state) {
    $("coraState").textContent = text;
    if (window.CoraFace) window.CoraFace.setState(state || "ready");
  }

  function addMessage(text, role, extraClass) {
    const node = document.createElement("div");
    node.className = "message " + role + (extraClass ? " " + extraClass : "");
    node.textContent = text;
    messages.appendChild(node);
    messages.scrollTop = messages.scrollHeight;
    return node;
  }

  function clearWelcome() {
    const welcome = messages.querySelector(".welcome-message");
    if (welcome) welcome.remove();
  }

  function handleInvalidSession(payload) {
    if (!payload || payload.error !== "SESSION_INVALID") return false;
    if (sb.auth && typeof sb.auth.clearLocalSession === "function") sb.auth.clearLocalSession();
    $("loginerr").textContent = "نشست قبلی توسط سرور لغو شده است. دوباره وارد حساب شو.";
    return true;
  }

  async function coreCall(action, extra) {
    const result = await sb.auth.getSession();
    const session = result && result.data && result.data.session;
    if (!session || !session.access_token) throw new Error("نشست ورود منقضی شده است؛ دوباره وارد شو.");
    const response = await fetch(CORE, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": KEY,
        "Authorization": "Bearer " + session.access_token
      },
      body: JSON.stringify(Object.assign({ action: action }, extra || {})),
      cache: "no-store",
      signal: AbortSignal.timeout(125000)
    });
    const raw = await response.text();
    let payload = {};
    try { payload = raw ? JSON.parse(raw) : {}; }
    catch (_) { throw new Error("پاسخ هسته مرکزی قابل‌خواندن نیست (HTTP " + response.status + ")."); }
    if (!response.ok) {
      handleInvalidSession(payload);
      throw new Error(payload.message || payload.detail || payload.error || "خطای هسته مرکزی (" + response.status + ").");
    }
    return payload;
  }

  function parseSseBlock(block, state) {
    let eventName = "message", dataText = "";
    const lines = block.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf("event:") === 0) eventName = lines[i].slice(6).trim();
      else if (lines[i].indexOf("data:") === 0) dataText += lines[i].slice(5).trim();
    }
    if (!dataText) return;
    let payload;
    try { payload = JSON.parse(dataText); } catch (_) { return; }
    if (eventName === "meta" || eventName === "done") {
      state.conversationId = payload.conversation_id || state.conversationId;
      return;
    }
    if (eventName === "error") throw new Error(payload.message || "پاسخ زنده قطع شد.");
    if (typeof payload.token === "string") {
      state.answer += payload.token;
      state.pending.textContent = state.answer;
      collectSpeechFromStream(state, payload.token);
      messages.scrollTop = messages.scrollHeight;
      if (window.CoraFace && state.answer.length < 180) {
        const t = state.answer;
        window.CoraFace.setEmotion(/عالی|خوشحال|ممنون|دوست|خوب/.test(t) ? "joy" : /متأسف|غم|سخت|درد/.test(t) ? "empathy" : "neutral");
      }
    }
  }

  async function streamChat(text, pending) {
    const result = await sb.auth.getSession();
    const session = result && result.data && result.data.session;
    if (!session) throw new Error("نشست ورود پیدا نشد.");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 90000);
    const state = { answer: "", conversationId: conversationId, pending: pending, speechRemainder: "", speechQueued: false };
    try {
      const response = await fetch(CORE, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": KEY,
          "Authorization": "Bearer " + session.access_token
        },
        body: JSON.stringify({
          action: "chat",
          prompt: text,
          ...(conversationId ? { conversation_id: conversationId } : {}),
          stream: true
        }),
        signal: controller.signal,
        cache: "no-store"
      });
      const contentType = response.headers.get("content-type") || "";
      if (!response.ok) {
        const errorBody = await response.json().catch(() => ({}));
        handleInvalidSession(errorBody);
        throw new Error(errorBody.message || errorBody.error || "خطای ارسال پیام (" + response.status + ").");
      }
      if (!contentType.includes("text/event-stream")) {
        const payload = await response.json().catch(() => ({}));
        state.answer = payload.answer || payload.reply || payload.response || payload.content || payload.message || "";
        state.conversationId = payload.conversation_id || state.conversationId;
        pending.textContent = state.answer || "پاسخ دریافت شد.";
        if (state.answer) {
          enqueueSpeech(state.answer);
          state.speechQueued = true;
        }
        return state;
      }
      if (!response.body) throw new Error("جریان پاسخ در دسترس نیست.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true }).replace(/\r\n/g, "\n");
        let boundary;
        while ((boundary = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          parseSseBlock(block, state);
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) parseSseBlock(buffer, state);
      flushStreamSpeech(state);
      if (!state.answer.trim()) throw new Error("هسته مرکزی پاسخ متنی برنگرداند.");
      return state;
    } catch (error) {
      if (error.name === "AbortError") throw new Error("پاسخ هسته مرکزی بیش از ۹۰ ثانیه طول کشید.");
      throw error;
    } finally {
      window.clearTimeout(timer);
    }
  }

  function cleanupVoiceAudio() {
    if (voiceRaf) cancelAnimationFrame(voiceRaf);
    if (nativeSpeechRaf) cancelAnimationFrame(nativeSpeechRaf);
    voiceRaf = 0; nativeSpeechRaf = 0;
    if (voiceAudio) {
      voiceAudio.onended = null;
      try { voiceAudio.stop(0); } catch (_) {}
      try { voiceAudio.disconnect(); } catch (_) {}
    }
    if (voiceSource && voiceSource !== voiceAudio) { try { voiceSource.disconnect(); } catch (_) {} }
    if (voiceAnalyser) { try { voiceAnalyser.disconnect(); } catch (_) {} }
    voiceAudio = null; voiceSource = null; voiceAnalyser = null;
    if (nativeSpeech) { nativeSpeech.onend = null; nativeSpeech.onerror = null; try { window.speechSynthesis.cancel(); } catch (_) {} }
    nativeSpeech = null;
    if (window.CoraFace) {
      window.CoraFace.setVoiceLevel(0);
      window.CoraFace.setSpeechText("");
      window.CoraFace.setSpeechProgress(0);
      window.CoraFace.setState("ready");
    }
  }

  function stopSpeech() {
    voiceGeneration++;
    voiceQueue.length = 0;
    if (voiceAbort) voiceAbort.abort();
    if (voicePrefetch && voicePrefetch.aborter) voicePrefetch.aborter.abort();
    voicePrefetch = null;
    voiceAbort = null;
    voiceBusy = false;
    cleanupVoiceAudio();
  }

  async function unlockVoice() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return false;
    try {
      if (!voiceContext) voiceContext = new AudioContext({ latencyHint: "interactive" });
      if (voiceContext.state === "suspended") await voiceContext.resume();
      return voiceContext.state === "running";
    } catch (_) { return false; }
  }

  function enqueueSpeech(text) {
    const value = String(text || "").trim();
    if (!voiceEnabled || !value) return false;
    // The Edge Function accepts at most 700 characters per request.
    let offset = 0;
    while (offset < value.length) {
      let end = Math.min(offset + 620, value.length);
      if (end < value.length) {
        const space = value.lastIndexOf(" ", end);
        if (space > offset + 260) end = space;
        else {
          const nextSpace = value.indexOf(" ", end);
          if (nextSpace > 0 && nextSpace - offset <= 700) end = nextSpace;
        }
      }
      const part = value.slice(offset, end).trim();
      if (part) voiceQueue.push(part);
      offset = end;
      while (value[offset] === " ") offset++;
    }
    if (voiceBusy) prefetchNextSpeech();
    else playNextSpeech();
    return true;
  }

  function collectSpeechFromStream(state, token) {
    if (!voiceEnabled) return;
    state.speechRemainder += token;
    const boundary = /([.!?؟؛…]+["'»”)]*\s*)/g;
    let match, lastIndex = 0;
    while ((match = boundary.exec(state.speechRemainder))) {
      const end = match.index + match[0].length;
      const unit = state.speechRemainder.slice(lastIndex, end).trim();
      if (unit) { enqueueSpeech(unit); state.speechQueued = true; }
      lastIndex = end;
    }
    if (lastIndex) state.speechRemainder = state.speechRemainder.slice(lastIndex);
    while (state.speechRemainder.length > 620) {
      let cut = state.speechRemainder.lastIndexOf(" ", 620);
      if (cut < 300) cut = 620;
      enqueueSpeech(state.speechRemainder.slice(0, cut));
      state.speechQueued = true;
      state.speechRemainder = state.speechRemainder.slice(cut).trimStart();
    }
  }

  function flushStreamSpeech(state) {
    const rest = state.speechRemainder.trim();
    state.speechRemainder = "";
    if (rest && enqueueSpeech(rest)) state.speechQueued = true;
  }

  async function requestVoiceBuffer(text, generation, signal) {
    const sessionResult = await sb.auth.getSession();
    const session = sessionResult && sessionResult.data && sessionResult.data.session;
    if (!session || !session.access_token) throw new Error("نشست ورود برای صدای Cora معتبر نیست.");
    const response = await fetch(VOICE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": KEY, "Authorization": "Bearer " + session.access_token },
      body: JSON.stringify({ text: text.slice(0, 700), language: "fa", voice: "Adrian", speed: 1.08 }),
      cache: "no-store",
      signal
    });
    if (generation !== voiceGeneration) throw new DOMException("Stale voice request", "AbortError");
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.message || payload.error || "سرویس صدای Cora پاسخ نداد (" + response.status + ").");
    }
    const type = (response.headers.get("content-type") || "").toLowerCase();
    if (!type.includes("audio") && !type.includes("octet-stream")) throw new Error("پاسخ سرویس صدا فایل صوتی نبود.");
    const blob = await response.blob();
    if (!blob.size) throw new Error("فایل صوتی خالی دریافت شد.");
    const unlocked = await unlockVoice();
    if (!unlocked || !voiceContext) throw new Error("صدای مرورگر فعال نشد؛ دوباره روی ارسال پیام بزن.");
    const buffer = await voiceContext.decodeAudioData(await blob.arrayBuffer());
    if (generation !== voiceGeneration) throw new DOMException("Stale voice request", "AbortError");
    return buffer;
  }

  function prefetchNextSpeech(generation) {
    generation = generation === undefined ? voiceGeneration : generation;
    if (!voiceEnabled || generation !== voiceGeneration || !voiceQueue.length) return;
    const text = voiceQueue[0];
    if (voicePrefetch && voicePrefetch.text === text) return;
    if (voicePrefetch && voicePrefetch.aborter) voicePrefetch.aborter.abort();
    const aborter = new AbortController();
    const entry = { text, aborter, buffer: null, promise: null };
    entry.promise = requestVoiceBuffer(text, generation, aborter.signal).then(buffer => {
      if (generation === voiceGeneration && voicePrefetch === entry) entry.buffer = buffer;
      return buffer;
    }).finally(() => {
      if (generation !== voiceGeneration && voicePrefetch === entry) voicePrefetch = null;
    });
    entry.promise.catch(() => {});
    voicePrefetch = entry;
  }

  function playNativeSpeech(text, generation) {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) return false;
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "fa-IR"; utterance.rate = 0.94; utterance.pitch = 0.98; utterance.volume = 1;
      const voices = window.speechSynthesis.getVoices();
      const faVoice = voices.find(v => /^fa(-|_)/i.test(v.lang)) || voices.find(v => /persian|farsi/i.test(v.name));
      if (faVoice) utterance.voice = faVoice;
      nativeSpeech = utterance;
      const started = performance.now(), estimated = Math.max(1200, text.length * 72);
      const animate = () => {
        if (generation !== voiceGeneration || nativeSpeech !== utterance || !voiceBusy) return;
        const elapsed = performance.now() - started;
        if (window.CoraFace) {
          window.CoraFace.setVoiceLevel(0.10 + Math.abs(Math.sin(elapsed * 0.018)) * 0.20 + Math.abs(Math.sin(elapsed * 0.041)) * 0.11);
          window.CoraFace.setSpeechProgress(Math.min(0.98, elapsed / estimated));
        }
        nativeSpeechRaf = requestAnimationFrame(animate);
      };
      utterance.onstart = () => {
        if (generation !== voiceGeneration) return;
        if (window.CoraFace) { window.CoraFace.setSpeechText(text); window.CoraFace.setSpeechProgress(0); window.CoraFace.setState("speaking"); }
        setCoraState("در حال صحبت", "speaking");
        nativeSpeechRaf = requestAnimationFrame(animate);
      };
      utterance.onend = () => {
        if (generation !== voiceGeneration) return;
        if (nativeSpeechRaf) cancelAnimationFrame(nativeSpeechRaf);
        nativeSpeechRaf = 0; nativeSpeech = null;
        if (window.CoraFace) { window.CoraFace.setVoiceLevel(0); window.CoraFace.setSpeechText(""); window.CoraFace.setSpeechProgress(0); window.CoraFace.setState("ready"); }
        voiceBusy = false; voiceAbort = null;
        if (voiceEnabled && voiceQueue.length) playNextSpeech(); else setCoraState("آماده‌ام", "ready");
      };
      utterance.onerror = event => {
        if (generation !== voiceGeneration) return;
        nativeSpeech = null; voiceBusy = false; voiceAbort = null;
        if (event.error !== "canceled" && event.error !== "interrupted") {
          $("chatStatus").textContent = "صدای دستگاه در دسترس نبود؛ سرویس صوتی جایگزین فعال می‌شود.";
          voiceQueue.unshift(text);
          playNextSpeech(true);
        } else if (voiceQueue.length && voiceEnabled) playNextSpeech(); else setCoraState("آماده‌ام", "ready");
      };
      voiceBusy = true;
      window.speechSynthesis.speak(utterance);
      return true;
    } catch (_) { nativeSpeech = null; return false; }
  }

  async function playNextSpeech(serverOnly) {
    if (voiceBusy || !voiceEnabled || !voiceQueue.length) return;
    voiceBusy = true;
    const generation = voiceGeneration;
    const text = voiceQueue.shift();
    if (!serverOnly && playNativeSpeech(text, generation)) return;
    const aborter = new AbortController();
    voiceAbort = aborter;
    try {
      let audioBuffer;
      if (voicePrefetch && voicePrefetch.text === text) {
        const ready = voicePrefetch;
        voicePrefetch = null;
        voiceAbort = ready.aborter;
        try { audioBuffer = ready.buffer || await ready.promise; }
        catch (prefetchError) {
          if (generation !== voiceGeneration || prefetchError.name === "AbortError") throw prefetchError;
          audioBuffer = await requestVoiceBuffer(text, generation, aborter.signal);
        }
      } else {
        audioBuffer = await requestVoiceBuffer(text, generation, aborter.signal);
      }
      if (generation !== voiceGeneration) return;
      voiceAudio = voiceContext.createBufferSource();
      voiceAudio.buffer = audioBuffer;
      voiceAnalyser = voiceContext.createAnalyser();
      voiceAnalyser.fftSize = 256;
      voiceAudio.connect(voiceAnalyser);
      voiceAnalyser.connect(voiceContext.destination);
      voiceSource = voiceAudio;
      if (window.CoraFace) {
        window.CoraFace.setSpeechText(text);
        window.CoraFace.setSpeechProgress(0);
        window.CoraFace.setState("speaking");
      }
      setCoraState("در حال صحبت", "speaking");
      const startedAt = voiceContext.currentTime;
      const samples = new Uint8Array(voiceAnalyser.frequencyBinCount);
      const animate = () => {
        if (!voiceAudio || !voiceBusy) return;
        const progress = audioBuffer.duration > 0 ? (voiceContext.currentTime - startedAt) / audioBuffer.duration : 0;
        voiceAnalyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (let i = 0; i < samples.length; i++) { const n = (samples[i] - 128) / 128; sum += n * n; }
        const level = Math.min(1, Math.sqrt(sum / samples.length) * 4.5);
        if (window.CoraFace) {
          window.CoraFace.setVoiceLevel(level);
          window.CoraFace.setSpeechProgress(progress);
        }
        voiceRaf = requestAnimationFrame(animate);
      };
      voiceAudio.onended = () => {
        if (generation !== voiceGeneration) return;
        cleanupVoiceAudio();
        voiceBusy = false; voiceAbort = null;
        if (voiceEnabled && voiceQueue.length) playNextSpeech();
        else setCoraState("آماده‌ام", "ready");
      };
      voiceAudio.start(0);
      voiceRaf = requestAnimationFrame(animate);
      prefetchNextSpeech(generation);
    } catch (error) {
      if (generation !== voiceGeneration) return;
      cleanupVoiceAudio();
      voiceBusy = false; voiceAbort = null;
      if (error.name !== "AbortError") {
        if (playNativeSpeech(text, generation)) {
          $("chatStatus").textContent = "صدای جایگزین دستگاه فعال شد.";
          return;
        }
        $("chatStatus").textContent = "صدای Cora: " + error.message;
        setCoraState("خطای صدا", "ready");
        voiceQueue.length = 0;
      }
    }
  }

  function speak(text) {
    stopSpeech();
    if (voiceEnabled) enqueueSpeech(text);
  }

  async function sendMessage(event) {
    if (event) event.preventDefault();
    const text = prompt.value.trim();
    if (!text || $("sendButton").disabled) return;
    if (voiceEnabled) unlockVoice();
    clearWelcome();
    addMessage(text, "user");
    prompt.value = "";
    const pending = addMessage("در حال فکر کردن…", "assistant", "pending");
    $("sendButton").disabled = true;
    setCoraState("در حال فکر کردن", "thinking");
    stopSpeech();
    if (window.CoraFace) window.CoraFace.setVoiceLevel(0);
    try {
      const response = await streamChat(text, pending);
      conversationId = response.conversationId || conversationId;
      pending.classList.remove("pending");
      pending.textContent = response.answer || pending.textContent;
      if (window.CoraFace) window.CoraFace.setEmotion(/عالی|خوشحال|ممنون|خوب/.test(response.answer) ? "joy" : /غم|متأسف|درد|سخت/.test(response.answer) ? "empathy" : "neutral");
      if (!response.speechQueued) speak(response.answer);
      $("chatStatus").textContent = "پاسخ دریافت شد.";
    } catch (error) {
      pending.classList.remove("pending");
      pending.textContent = "خطا: " + error.message;
      setCoraState("اتصال را بررسی کن", "ready");
      $("chatStatus").textContent = error.message;
    } finally {
      $("sendButton").disabled = false;
      messages.scrollTop = messages.scrollHeight;
      prompt.focus();
    }
  }

  async function refreshConversationList(preferred) {
    const select = $("conversationSelect");
    try {
      const result = await coreCall("conversation_list");
      const items = Array.isArray(result.conversations) ? result.conversations : [];
      select.replaceChildren(new Option("گفتگوی جدید", ""));
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        select.add(new Option(item.title || "گفتگوی بدون عنوان", item.id));
      }
      if (preferred) select.value = preferred;
      else if (conversationId) select.value = conversationId;
    } catch (_) {
      select.replaceChildren(new Option("گفتگوی جدید", ""));
    }
  }

  async function openConversation(id) {
    if (!id) {
      conversationId = null;
      messages.replaceChildren();
      const welcome = document.createElement("div");
      welcome.className = "welcome-message";
      welcome.innerHTML = '<span class="welcome-orbit">✧</span><p>من Cora هستم. آماده‌ام.</p><small>پیامت را بنویس یا با میکروفون صحبت کن.</small>';
      messages.appendChild(welcome);
      return;
    }
    const result = await coreCall("conversation_history", { conversation_id: id });
    conversationId = id;
    messages.replaceChildren();
    const items = Array.isArray(result.messages) ? result.messages : [];
    for (let i = 0; i < items.length; i++) {
      addMessage(items[i].content || "", items[i].actor_type === "user" ? "user" : "assistant");
    }
  }

  async function createConversation() {
    try {
      const result = await coreCall("conversation_create", { title: "گفتگوی جدید" });
      conversationId = result.conversation && result.conversation.id ? result.conversation.id : null;
      await refreshConversationList(conversationId);
      await openConversation(conversationId);
    } catch (error) {
      $("chatStatus").textContent = error.message;
      conversationId = null;
      await openConversation(null);
    }
  }

  function setVoiceEnabled(value) {
    voiceEnabled = !!value;
    localStorage.setItem("cora.voice", String(voiceEnabled));
    $("voiceButton").classList.toggle("active", voiceEnabled);
    if ($("coraAudioButton")) { $("coraAudioButton").classList.toggle("muted", !voiceEnabled); $("coraAudioButton").querySelector("span").textContent = voiceEnabled ? "صدا روشن" : "صدا خاموش"; }
    if (!voiceEnabled) stopSpeech();
    else unlockVoice();
  }

  function startRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      $("chatStatus").textContent = "ورودی صوتی در این مرورگر پشتیبانی نمی‌شود.";
      return;
    }
    if (recognition) {
      recognition.stop();
      recognition = null;
      $("micButton").classList.remove("active");
      return;
    }
    recognition = new SpeechRecognition();
    recognition.lang = "fa-IR";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = function (event) {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) transcript += event.results[i][0].transcript;
      prompt.value = transcript;
    };
    recognition.onerror = function (event) {
      $("chatStatus").textContent = "خطای میکروفون: " + event.error;
      $("coraListenButton").classList.remove("listening");
      $("coraListenButton").querySelector("span").textContent = "صحبت با Cora";
    };
    recognition.onend = function () {
      recognition = null;
      $("micButton").classList.remove("active");
      $("coraListenButton").classList.remove("listening");
      $("coraListenButton").querySelector("span").textContent = "صحبت با Cora";
      prompt.focus();
    };
    try {
      recognition.start();
      $("micButton").classList.add("active");
      $("coraListenButton").classList.add("listening");
      $("coraListenButton").querySelector("span").textContent = "در حال شنیدن…";
      $("chatStatus").textContent = "در حال شنیدن…";
    } catch (error) {
      recognition = null;
      $("chatStatus").textContent = error.message;
    }
  }

  function openSettings() {
    $("settingsDrawer").hidden = false;
    activeControlTab = "overview";
    loadControlDashboard();
  }

  function closeSettings() {
    $("settingsDrawer").hidden = true;
  }


  async function enterApp(session) {
    if (!session || !session.access_token) return;
    if (activeSession && activeSession.access_token === session.access_token && !app.hidden) return;
    activeSession = session;
    auth.hidden = true;
    app.hidden = false;
    $("email").value = session.user && session.user.email ? session.user.email : "";
    $("connectionStatus").textContent = "در حال اتصال به Core";
    $("connectionStatus").className = "connection-status";
    requestAnimationFrame(function () {
      if (window.CoraFace && typeof window.CoraFace.mount === "function") window.CoraFace.mount(document.querySelector(".portrait-stage"));
    });
    try {
      controlData = await coreCall("dashboard");
      setStatus("CORE ONLINE", "online");
      $("chatStatus").textContent = "اتصال به هسته مرکزی برقرار است.";
      await refreshConversationList();
    } catch (error) {
      setStatus("CORE OFFLINE", "offline");
      $("chatStatus").textContent = "ورود موفق بود؛ اتصال Core برقرار نشد: " + error.message;
    }
  }

  function leaveApp() {
    stopSpeech();
    if (recognition) {
      try { recognition.stop(); } catch (_) {}
      recognition = null;
    }
    activeSession = null;
    app.hidden = true;
    auth.hidden = false;
    stopSpeech();
    if (window.CoraFace && typeof window.CoraFace.destroy === "function") window.CoraFace.destroy();
  }

  login.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!login.reportValidity()) return;
    const button = $("loginbtn");
    button.disabled = true;
    button.textContent = "در حال ورود…";
    $("loginerr").textContent = "";
    try {
      const result = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("password").value });
      if (result.error || !result.data || !result.data.session) throw result.error || new Error("ورود انجام نشد.");
      await enterApp(result.data.session);
    } catch (error) {
      $("loginerr").textContent = error.message || "ورود ناموفق بود.";
    } finally {
      button.disabled = false;
      button.textContent = "ورود";
    }
  });

  $("logout").addEventListener("click", async function () {
    await sb.auth.signOut();
    leaveApp();
  });
  $("composer").addEventListener("submit", sendMessage);
  $("sendButton").addEventListener("click", sendMessage);
  $("newConversation").addEventListener("click", createConversation);
  $("conversationSelect").addEventListener("change", function () {
    openConversation(this.value).catch((error) => { $("chatStatus").textContent = error.message; });
  });
  $("micButton").addEventListener("click", startRecognition);
  $("voiceButton").addEventListener("click", function () { if (!voiceEnabled) unlockVoice(); setVoiceEnabled(!voiceEnabled); });
  $("coraListenButton").addEventListener("click", function () { if (recognition) { try { recognition.stop(); } catch (_) {} return; } startRecognition(); });
  $("coraAudioButton").addEventListener("click", function () {
    if (!voiceEnabled) unlockVoice();
    setVoiceEnabled(!voiceEnabled);
    $("coraAudioButton").classList.toggle("muted", !voiceEnabled);
    $("coraAudioButton").querySelector("span").textContent = voiceEnabled ? "صدا روشن" : "صدا خاموش";
  });
  $("settingsButton").addEventListener("click", openSettings);
  $("imageGeneratorButton").addEventListener("click", function () { openSettings(); activeControlTab = "images"; renderControl(); });
  $("closeSettings").addEventListener("click", closeSettings);
  document.querySelectorAll("[data-close-settings]").forEach((node) => node.addEventListener("click", closeSettings));
  $("controlTabs").addEventListener("click", function (event) {
    const tab = event.target.closest("button[data-tab]");
    if (!tab) return;
    activeControlTab = tab.dataset.tab;
    controlNotice = "";
    controlError = "";
    renderControl();
  });
  $("controlContent").addEventListener("submit", submitControlForm);
  $("controlContent").addEventListener("click", function (event) {
    const generator = event.target.closest("button[data-generator-url]");
    if (generator) {
      event.preventDefault();
      openImageGeneratorFrame(generator.dataset.generatorUrl, generator.dataset.generatorName);
      return;
    }
    const imageLink = event.target.closest("a.cora-image-open");
    if (imageLink) {
      event.preventDefault();
      openImagePreview(imageLink.href, imageLink.querySelector("img")?.alt || "تصویر تولیدشده");
      return;
    }
    clickControlAction(event);
  });
  $("controlContent").addEventListener("change", function (event) {
    if (event.target.matches("[data-voice-toggle]")) setVoiceEnabled(event.target.checked);
  });
  prompt.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("composer").requestSubmit();
    }
  });


  function statusPill(value) {
    const status = String(value || "unknown");
    const css = /^[a-z_]+$/.test(status) ? status : "unknown";
    return "<span class='status-pill " + css + "'>" + escapeText(status) + "</span>";
  }

  function controlCard(title, content) {
    return "<section class='control-card'><h3>" + escapeText(title) + "</h3>" + content + "</section>";
  }

  function controlField(label, name, placeholder, type, wide, required, value) {
    const cls = wide ? "field wide" : "field";
    const val = value === undefined ? "" : " value='" + escapeText(value) + "'";
    return "<label class='" + cls + "'><span>" + escapeText(label) + "</span><input name='" + escapeText(name) + "' type='" + (type || "text") + "' placeholder='" + escapeText(placeholder || "") + "'" + val + (required ? " required" : "") + "></label>";
  }

  function controlArea(label, name, placeholder, wide, value) {
    const cls = wide ? "field wide" : "field";
    return "<label class='" + cls + "'><span>" + escapeText(label) + "</span><textarea name='" + escapeText(name) + "' placeholder='" + escapeText(placeholder || "") + "'>" + escapeText(value || "") + "</textarea></label>";
  }

  function controlSelect(label, name, options, wide, selectedValue) {
    const cls = wide ? "field wide" : "field";
    const items = options.map(function (item) {
      const selected = selectedValue !== undefined && String(selectedValue) === String(item.value) ? " selected" : "";
      return "<option value='" + escapeText(item.value) + "'" + selected + ">" + escapeText(item.label) + "</option>";
    }).join("");
    return "<label class='" + cls + "'><span>" + escapeText(label) + "</span><select name='" + escapeText(name) + "'>" + items + "</select></label>";
  }

  function emptyControl(text) {
    return "<div class='control-empty'>" + escapeText(text) + "</div>";
  }

  function providerRows() {
    const providers = controlData && Array.isArray(controlData.model_providers) ? controlData.model_providers : [];
    if (!providers.length) return emptyControl("هنوز مدلی ثبت نشده است.");
    return "<div class='control-list'>" + providers.map(function (p) {
      const model = p.default_model || p.config && p.config.default_model || "مدل تعیین نشده";
      const key = p.has_api_key ? "کلید در Vault موجود است" : "کلید ثبت نشده";
      return "<article class='control-row'><div class='control-row-main'><strong>" + escapeText(p.display_name) + "</strong><small class='control-code'>" + escapeText(p.base_url) + "</small><small>" + escapeText(model) + " · " + escapeText(key) + " · اولویت " + escapeText(p.priority) + "</small>" + statusPill(p.status) + "</div><div class='control-actions'><button type='button' class='mini-button' data-action='provider-toggle' data-code='" + escapeText(p.provider_code) + "' data-enabled='" + String(!!p.enabled) + "'>" + (p.enabled ? "غیرفعال‌سازی" : "فعال‌سازی") + "</button></div></article>";
    }).join("") + "</div>";
  }

  function providerForm() {
    const advanced = "<details><summary>تنظیمات پیشرفته و API سفارشی</summary><div class='control-form'>" +
      controlField("مسیر endpoint", "endpoint_path", "/chat/completions") +
      controlSelect("روش HTTP", "http_method", [{value:"POST",label:"POST"},{value:"GET",label:"GET"}]) +
      controlField("هدر احراز هویت", "auth_header", "Authorization") +
      controlField("پیشوند کلید", "auth_prefix", "Bearer ") +
      controlField("Content-Type", "content_type", "application/json") +
      controlSelect("نوع پاسخ", "response_type", [{value:"json",label:"JSON"},{value:"text",label:"متن ساده"}]) +
      controlField("مسیر متن پاسخ", "response_path", "choices.0.message.content", "text", true) +
      controlArea("هدرهای اضافی (JSON)", "custom_headers", '{"X-Custom-Header":"value"}', true) +
      controlArea("Query parameters (JSON)", "query_params", '{"version":"v1"}', true) +
      controlArea("Body overrides (JSON)", "body_overrides", '{"temperature":0.2}', true) +
      controlArea("Request template برای Custom JSON", "request_template", '{"model":"{{model}}","messages":[{"role":"user","content":"{{prompt}}"}]}', true) +
      "</div></details>";
    return "<form class='control-form' data-form='provider'>" +
      controlField("کد یکتا", "provider_code", "my_provider", "text", false, true) +
      controlField("نام نمایشی", "display_name", "نام سرویس", "text", false, true) +
      controlField("Base URL (HTTPS)", "base_url", "https://api.example.com/v1", "url", true, true) +
      controlField("شناسه مدل", "default_model", "model-id", "text", false, true) +
      controlSelect("فرمت API", "api_format", [{value:"openai-compatible",label:"OpenAI-compatible"},{value:"anthropic",label:"Anthropic Messages"},{value:"gemini",label:"Google Gemini"},{value:"custom-json",label:"Custom JSON"}]) +
      controlField("API Key", "api_key", "کلید در Vault ذخیره می‌شود", "password", true, false) +
      controlField("اولویت (عدد کمتر = بالاتر)", "priority", "100", "number", false, false, 100) +
      advanced +
      "<p class='control-note'>کلید از مرورگر در اختیار هسته قرار می‌گیرد و در Supabase Vault ذخیره می‌شود؛ در localStorage نگهداری نمی‌شود. برای API کاملاً اختصاصی، Custom JSON و قالب درخواست/مسیر پاسخ را تنظیم کن.</p>" +
      "<button class='primary-button' type='submit'>ثبت ارائه‌دهنده</button></form>";
  }

  function agentRows() {
    const agents = controlData && Array.isArray(controlData.agents) ? controlData.agents : [];
    if (!agents.length) return emptyControl("عاملی ثبت نشده است.");
    return "<div class='control-list'>" + agents.map(function (agent) {
      const provider = agent.model_provider || "بدون ارائه‌دهنده";
      const model = agent.model_name || "بدون مدل";
      return "<article class='control-row'><div class='control-row-main'><strong>" + escapeText(agent.agent_name) + "</strong><small>" + escapeText(agent.agent_code) + " · " + escapeText(agent.role) + "</small><small>" + escapeText(provider) + " / " + escapeText(model) + " · سطح دسترسی: " + escapeText(agent.access_level) + "</small>" + statusPill(agent.status) + "</div><div class='control-actions'><button type='button' class='mini-button' data-action='agent-toggle' data-id='" + escapeText(agent.id) + "' data-status='" + escapeText(agent.status) + "'>" + (agent.status === "active" ? "توقف عامل" : "فعال‌سازی") + "</button></div></article>";
    }).join("") + "</div>";
  }

  function agentForm() {
    const providers = (controlData && controlData.model_providers ? controlData.model_providers : []).filter(function (p) { return p.ready; });
    const providerOptions = [{value:"",label:"انتخاب ارائه‌دهنده"}].concat(providers.map(function (p) {
      return {value:p.provider_code,label:p.display_name + " · " + (p.default_model || "")};
    }));
    const departments = (controlData && controlData.departments ? controlData.departments : []).map(function (d) {
      return {value:d.department_code,label:d.department_name};
    });
    return "<form class='control-form' data-form='agent'>" +
      controlField("نام عامل", "agent_name", "نام نمایشی", "text", false, true) +
      controlField("کد عامل", "agent_code", "unique_agent_code", "text", false, true) +
      controlField("نقش", "role", "researcher / coder / analyst", "text", false, true) +
      controlField("مدل", "model_name", "model-id", "text", false, true) +
      controlSelect("ارائه‌دهنده آماده", "model_provider", providerOptions) +
      controlSelect("دپارتمان", "department_id", [{value:"",label:"بدون دپارتمان"}].concat(departments)) +
      controlSelect("سطح دسترسی", "access_level", [{value:"read",label:"Read"},{value:"propose",label:"Propose"},{value:"write",label:"Write"}]) +
      controlField("تخصص", "specialization", "تخصص عامل", "text", true) +
      controlArea("System prompt", "system_prompt", "دستورالعمل تخصصی عامل", true) +
      "<button class='primary-button' type='submit'" + (providers.length ? "" : " disabled") + ">ساخت عامل</button>" +
      (providers.length ? "" : "<p class='control-note'>برای ساخت عامل، ابتدا یک ارائه‌دهنده با وضعیت Ready ثبت کن.</p>") +
      "</form>";
  }

  function approvalRows() {
    const items = controlData && Array.isArray(controlData.pending_approvals) ? controlData.pending_approvals : [];
    if (!items.length) return emptyControl("در حال حاضر درخواست تأیید معلقی وجود ندارد.");
    return "<div class='control-list'>" + items.map(function (item) {
      return "<article class='control-row'><div class='control-row-main'><strong>" + escapeText(item.action_title) + "</strong><small>" + escapeText(item.action_description || item.action_type) + "</small><small>" + escapeText(new Date(item.created_at).toLocaleString("fa-IR")) + "</small>" + statusPill(item.status) + "</div><div class='control-actions'><button type='button' class='mini-button' data-action='approval-approve' data-id='" + escapeText(item.id) + "'>تأیید</button><button type='button' class='mini-button danger' data-action='approval-reject' data-id='" + escapeText(item.id) + "'>رد</button></div></article>";
    }).join("") + "</div>";
  }

  function memoryRows() {
    const items = controlData && Array.isArray(controlData.shared_memory) ? controlData.shared_memory : [];
    if (!items.length) return emptyControl("حافظه مشترک هنوز خالی است.");
    return "<div class='control-list'>" + items.map(function (item) {
      const tags = Array.isArray(item.tags) ? item.tags.join(" · ") : "";
      const actions = item.approval_status === "pending"
        ? "<div class='control-actions'><button type='button' class='mini-button' data-action='memory-approve' data-id='" + escapeText(item.id) + "'>تأیید</button><button type='button' class='mini-button danger' data-action='memory-reject' data-id='" + escapeText(item.id) + "'>رد</button></div>"
        : "";
      return "<article class='control-row'><div class='control-row-main'><strong>" + escapeText(item.title) + "</strong><small>" + escapeText(item.category) + " · " + escapeText(tags) + "</small><small>" + escapeText(String(item.content || "").slice(0,260)) + "</small>" + statusPill(item.approval_status) + "</div>" + actions + "</article>";
    }).join("") + "</div>";
  }

  function taskRows() {
    const items = controlData && Array.isArray(controlData.tasks) ? controlData.tasks : [];
    const agents = controlData && Array.isArray(controlData.agents) ? controlData.agents : [];
    if (!items.length) return emptyControl("وظیفه‌ای ثبت نشده است.");
    return "<div class='control-list'>" + items.map(function (item) {
      const agent = agents.find(function (a) { return a.id === item.assigned_agent_id; });
      const canRun = item.status === "queued" || item.status === "assigned";
      const actions = (canRun ? "<div class='control-actions'><button type='button' class='mini-button' data-action='task-execute' data-id='" + escapeText(item.id) + "'>اجرای عامل</button><button type='button' class='mini-button danger' data-action='task-cancel' data-id='" + escapeText(item.id) + "'>لغو</button></div>" : "");
      const output = item.task_output && item.task_output.answer ? "<small>" + escapeText(String(item.task_output.answer).slice(0,220)) + "</small>" : "";
      return "<article class='control-row'><div class='control-row-main'><strong>" + escapeText(item.task_title) + "</strong><small>" + escapeText(agent ? agent.agent_name : "عامل تعیین نشده") + " · اولویت " + escapeText(item.priority) + (item.requires_human_approval ? " · نیازمند تأیید" : "") + "</small>" + statusPill(item.status) + output + "</div>" + actions + "</article>";
    }).join("") + "</div>";
  }

  function taskForm() {
    const agents = (controlData && controlData.agents ? controlData.agents : []).filter(function (a) { return a.status === "active"; });
    const options = [{value:"",label:"انتخاب عامل"}].concat(agents.map(function (a) { return {value:a.id,label:a.agent_name}; }));
    return "<form class='control-form' data-form='task'>" +
      controlField("عنوان وظیفه", "task_title", "شرح کوتاه کار", "text", true, true) +
      controlArea("توضیحات", "task_description", "جزئیات لازم برای عامل", true) +
      controlSelect("عامل مسئول", "assigned_agent_id", options, true) +
      controlSelect("اولویت", "priority", [{value:"1",label:"1 · فوری"},{value:"2",label:"2"},{value:"3",label:"3 · عادی"},{value:"4",label:"4"},{value:"5",label:"5 · پایین"}], false, "3") +
      "<label class='control-toggle'><span>تأیید انسانی پیش از اجرا (الزامی)</span><input type='checkbox' name='requires_human_approval' checked disabled></label>" +
      "<button class='primary-button' type='submit'" + (agents.length ? "" : " disabled") + ">ثبت وظیفه و ارسال برای تأیید</button>" +
      "<p class='control-note'>هیچ عامل بدون تأیید انسانی اجرا نمی‌شود. پس از تأیید، اجرای وظیفه باید جداگانه از همین بخش آغاز شود.</p>" +
      "</form>";
  }

  function connectorRows() {
    const items = controlData && Array.isArray(controlData.api_connectors) ? controlData.api_connectors : [];
    if (!items.length) return emptyControl("اتصال API ثبت نشده است.");
    return "<div class='control-list'>" + items.map(function (item) {
      return "<article class='control-row'><div class='control-row-main'><strong>" + escapeText(item.display_name) + "</strong><small class='control-code'>" + escapeText(item.base_url) + "</small><small>" + escapeText(item.connector_code) + (item.has_secret ? " · کلید در Vault" : " · بدون کلید") + "</small>" + statusPill(item.status) + "</div><div class='control-actions'><button type='button' class='mini-button' data-action='connector-test' data-code='" + escapeText(item.connector_code) + "'>تست اتصال</button><button type='button' class='mini-button' data-action='connector-toggle' data-code='" + escapeText(item.connector_code) + "' data-enabled='" + String(!!item.enabled) + "'>" + (item.enabled ? "غیرفعال‌سازی" : "فعال‌سازی") + "</button></div></article>";
    }).join("") + "</div>";
  }

  function apiCatalogCard(item, stateLabel, category) {
    const links = (item.url ? "<a href='" + escapeText(item.url) + "' target='_blank' rel='noopener noreferrer'>وب‌سایت</a>" : "") + (item.docs ? "<a href='" + escapeText(item.docs) + "' target='_blank' rel='noopener noreferrer'>مستندات API</a>" : "");
    return "<article class='api-directory-row'><div class='api-directory-main'><div class='api-directory-heading'><strong>" + escapeText(item.name) + "</strong><span class='api-category'>" + escapeText(category || item.group || "") + "</span></div><p>" + escapeText(item.use || "") + "</p><small>" + escapeText(stateLabel || "پیشنهادی · اتصال ثبت نشده") + (item.priority ? " · اولویت " + escapeText(item.priority) : "") + "</small>" + (links ? "<div class='api-directory-links'>" + links + "</div>" : "") + "</div></article>";
  }

  function renderApiCatalog() {
    const providers = Array.isArray(controlData.model_providers) ? controlData.model_providers : [];
    const connectors = Array.isArray(controlData.api_connectors) ? controlData.api_connectors : [];
    const integrations = Array.isArray(controlData.integrations) ? controlData.integrations : [];
    const verified = [
      {name:"Supabase",use:"دیتابیس، احراز هویت و Edge Functions",url:"https://supabase.com/",docs:"https://supabase.com/docs",status:"هسته پروژه فعال"},
      {name:"Pollinations",use:"تولید تصویر؛ تست قبلی پاسخ تصویر HTTP 200 داده است",url:"https://pollinations.ai/",docs:"https://github.com/pollinations/pollinations",status:"تست خروجی معتبر ثبت شده"}
    ];
    const existing = providers.map(function(p) {
      return {name:p.display_name, use:"مدل زبانی · " + (p.base_url || ""), url:p.base_url || "https://", docs:p.base_url || "https://", status:(p.enabled ? "فعال در تنظیمات" : "غیرفعال") + " · " + (p.has_api_key ? "مرجع کلید موجود" : "کلید تأیید نشده") + " · " + (p.status || "unknown")};
    }).concat(connectors.map(function(c) {
      return {name:c.display_name,use:"اتصال API عمومی · " + (c.base_url || ""),url:c.base_url || "https://",docs:c.base_url || "https://",status:(c.enabled ? "فعال در تنظیمات" : "غیرفعال") + " · " + (c.has_secret ? "مرجع Secret موجود" : "بدون Secret") + " · " + (c.status || "unknown")};
    })).concat(integrations.map(function(i) {
      return {name:i.display_name,use:"یکپارچه‌سازی پروژه",url:"",docs:"",status:i.status || "unknown"};
    }));
    const catalog = Array.isArray(window.IRIDIUM_API_CATALOG) ? window.IRIDIUM_API_CATALOG : [];
    const groups = {ai:"هوش مصنوعی",research:"جست‌وجو و تحقیق",media:"تصویر و ویدئو",voice:"صدا",markets:"بازارهای مالی",infra:"زیرساخت"};
    let out = "<div class='api-directory-intro'><strong>نقشه اکوسیستم API</strong><p>وضعیت‌ها بر اساس تنظیمات پروژه تفکیک شده‌اند. «ثبت‌شده» به معنی اتصال موفق نیست؛ فقط تست واقعی می‌تواند آن را تأیید کند.</p></div>";
    out += controlCard("۱ · سرویس‌هایی که خروجی معتبرشان تست شده", "<div class='api-directory-list'>" + verified.map(function(x){return apiCatalogCard(x,x.status,"تست‌شده");}).join("") + "</div>");
    out += controlCard("۲ · سرویس‌های موجود در پروژه، نیازمند تکمیل یا تست", existing.length ? "<div class='api-directory-list'>" + existing.map(function(x){return apiCatalogCard(x,x.status,"ثبت‌شده");}).join("") + "</div>" : emptyControl("اتصال ثبت‌شده‌ای پیدا نشد."));
    out += controlCard("۳ · سرویس‌های پیشنهادی برای توسعه", Object.keys(groups).map(function(group) {
      const rows = catalog.filter(function(x){return x.group===group;});
      return "<section class='api-directory-group'><h4>" + groups[group] + "</h4><div class='api-directory-list'>" + rows.map(function(x){return apiCatalogCard(x,"هنوز در پروژه ثبت نشده",groups[group]);}).join("") + "</div></section>";
    }).join(""));
    out += "<p class='control-note'>برای افزودن سرویس جدید، از زبانه «اتصال‌ها» یا «مدل‌ها» استفاده کن. کلیدها فقط در Vault سمت سرور نگهداری شوند. هزینه، محدودیت کشور، مجوز و سقف مصرف هر سرویس باید پیش از فعال‌سازی بررسی شود.</p>";
    return out;
  }

  function renderCloudflarePanel() {
    const output = cloudflareResult == null ? "هنوز آزمایشی اجرا نشده است." :
      (typeof cloudflareResult === "string" ? cloudflareResult : JSON.stringify(cloudflareResult, null, 2));
    return "<p>اتصال MCP در سمت سرور انجام می‌شود؛ کلید Cloudflare به مرورگر ارسال نمی‌شود.</p>" +
      "<div class='control-actions'>" +
      "<button type='button' class='mini-button' data-action='cloudflare-status'>بررسی تنظیمات</button>" +
      "<button type='button' class='mini-button' data-action='cloudflare-tools'>دریافت ابزارهای MCP</button>" +
      "<button type='button' class='mini-button' data-action='cloudflare-whoami'>بررسی هویت Cloudflare</button></div>" +
      "<form class='control-form' data-form='cloudflare-tool'>" +
      "<label>ابزار MCP<select name='name' required><option value='docs'>docs</option><option value='search'>search</option><option value='execute'>execute (نیازمند تأیید)</option></select></label>" +
      "<label>ورودی ابزار (JSON)<textarea name='arguments' rows='5' placeholder='برای docs: {&quot;query&quot;:&quot;Workers AI&quot;}&#10;برای search/execute: {&quot;code&quot;:&quot;...&quot;}'>{&quot;query&quot;:&quot;Cloudflare Workers AI docs&quot;}</textarea></label>" +
      "<button class='primary-button' type='submit'>اجرای ابزار MCP</button></form>" +
      "<pre class='control-code-block' style='white-space:pre-wrap;overflow-wrap:anywhere;max-height:320px;overflow:auto;padding:12px;border-radius:10px;background:#080b14;color:#dce5f5'>" + escapeText(output) + "</pre>" +
      "<p class='control-note'>هر اجرای ابزار execute قبل از ارسال، تأیید جداگانه مالک را می‌خواهد. دسترسی و عملیات واقعی به مجوزهای API Token متصل بستگی دارد.</p>";
  }

  async function cloudflareMcpCall(payload) {
    const sessionResult = await sb.auth.getSession();
    const session = sessionResult && sessionResult.data && sessionResult.data.session;
    if (!session || !session.access_token) throw new Error("نشست مالک معتبر نیست؛ دوباره وارد شو.");
    const response = await fetch(SUPABASE_URL + "/functions/v1/cora-cloudflare-mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": KEY, "Authorization": "Bearer " + session.access_token },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(45000)
    });
    const raw = await response.text();
    let result = {};
    try { result = raw ? JSON.parse(raw) : {}; } catch (_) { result = { error: raw.slice(0, 1000) }; }
    if (!response.ok || result.error) throw new Error(result.message || result.error || ("Cloudflare MCP HTTP " + response.status));
    cloudflareResult = result;
    return result;
  }

  function renderControl() {
    const tabs = document.querySelectorAll("[data-tab]");
    tabs.forEach(function (tab) { tab.classList.toggle("active", tab.dataset.tab === activeControlTab); });
    const root = $("controlContent");
    if (!root) return;
    let content = "";
    if (controlError) content += "<div class='control-error'>" + escapeText(controlError) + "</div>";
    if (controlNotice) content += "<div class='control-notice'>" + escapeText(controlNotice) + "</div>";
    if (!controlData) {
      root.innerHTML = content + emptyControl("در حال دریافت اطلاعات…");
      return;
    }
    if (activeControlTab === "overview") {
      const counts = controlData.counts || {};
      content += controlCard("وضعیت هسته", "<div class='control-grid'>" +
        "<div class='control-stat'><strong>" + escapeText(counts.active_agents || 0) + "</strong><span>عامل فعال</span></div>" +
        "<div class='control-stat'><strong>" + escapeText(counts.ready_providers || 0) + "</strong><span>مدل آماده</span></div>" +
        "<div class='control-stat'><strong>" + escapeText(counts.pending_approvals || 0) + "</strong><span>درخواست تأیید</span></div>" +
        "<div class='control-stat'><strong>" + escapeText(counts.departments || 0) + "</strong><span>دپارتمان</span></div></div>" +
        "<p>هویت مرکزی: " + escapeText(controlData.owner && controlData.owner.email || "Owner") + " · Cora هسته تعامل است و عامل‌ها فقط با سطح دسترسی و تأیید تعیین‌شده کار می‌کنند.</p>");
      content += controlCard("صدای Cora", "<label class='control-toggle'><span>فعال‌بودن پاسخ صوتی</span><input type='checkbox' data-voice-toggle " + (voiceEnabled ? "checked" : "") + "></label>");
      content += controlCard("عامل‌های فعال", agentRows());
    } else if (activeControlTab === "providers") {
      content += controlCard("ارائه‌دهندگان مدل", providerRows());
      content += controlCard("افزودن هر API مدل", providerForm());
    } else if (activeControlTab === "agents") {
      content += controlCard("شبکه عامل‌ها", agentRows());
      content += controlCard("ساخت عامل جدید", agentForm());
    } else if (activeControlTab === "approvals") {
      content += controlCard("درخواست‌های در انتظار تصمیم مالک", approvalRows());
    } else if (activeControlTab === "memory") {
      content += controlCard("حافظه مشترک", memoryRows());
      content += controlCard("افزودن به حافظه مشترک", "<form class='control-form' data-form='memory'>" +
        controlField("عنوان", "title", "عنوان حافظه", "text", true, true) +
        controlSelect("دسته‌بندی", "category", [{value:"general",label:"عمومی"},{value:"project",label:"پروژه"},{value:"decision",label:"تصمیم"},{value:"preference",label:"ترجیح"},{value:"technical",label:"فنی"}]) +
        controlArea("محتوا", "content", "متن کامل حافظه", true) +
        controlField("برچسب‌ها", "tags", "tag1, tag2", "text", true) +
        "<button class='primary-button' type='submit'>ثبت برای تأیید مالک</button></form>");
    } else if (activeControlTab === "tasks") {
      content += controlCard("وظایف عامل‌ها", taskRows());
      content += controlCard("ساخت وظیفه", taskForm());
    } else if (activeControlTab === "cloudflare") {
      content += controlCard("اتصال مستقیم Cloudflare MCP", renderCloudflarePanel());
    } else if (activeControlTab === "images") {
      content += renderImageGenerator();
    } else if (activeControlTab === "api-catalog") {
      content += renderApiCatalog();
    } else if (activeControlTab === "connectors") {
      content += controlCard("اتصال‌های API", connectorRows());
      content += controlCard("ثبت API عمومی", "<form class='control-form' data-form='connector'>" +
        controlField("کد یکتا", "connector_code", "my_api", "text", false, true) +
        controlField("نام اتصال", "display_name", "نام سرویس", "text", false, true) +
        controlField("Base URL (HTTPS)", "base_url", "https://api.example.com", "url", true, true) +
        controlField("API Key", "api_key", "کلید در Vault ذخیره می‌شود", "password", true) +
        controlArea("تنظیمات درخواست (JSON)", "configuration", '{"method":"POST","path":"/health","timeout_ms":15000}', true) +
        "<button class='primary-button' type='submit'>ثبت اتصال امن</button></form>" +
        "<p class='control-note'>تست اتصال یک درخواست واقعی به سرویس خارجی می‌فرستد؛ قبل از اجرای آن تأیید جداگانه نمایش داده می‌شود.</p>");
    }
    const advancedWasOpen = root.querySelector("details.cora-image-advanced")?.open;
    root.innerHTML = content;
    const advancedDetails = root.querySelector("details.cora-image-advanced");
    if (advancedDetails && advancedWasOpen) advancedDetails.open = true;
    if (activeControlTab === "images") hydrateImportedGallery(root);
  }



  let imageGalleryDbPromise = null;
  let imageGalleryObjectUrls = [];

  function openImageGalleryDb() {
    if (!("indexedDB" in window)) return Promise.reject(new Error("ذخیره‌سازی تصویر در این مرورگر پشتیبانی نمی‌شود."));
    if (!imageGalleryDbPromise) imageGalleryDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open("iridiumplan-image-gallery", 1);
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("images")) request.result.createObjectStore("images"); };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("بازکردن فضای گالری تصویر ناموفق بود."));
    });
    return imageGalleryDbPromise;
  }

  async function putGalleryImage(key, blob) {
    const db = await openImageGalleryDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("images", "readwrite");
      tx.objectStore("images").put(blob, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(new Error("ذخیره تصویر در گالری ناموفق بود."));
      tx.onabort = () => reject(new Error("ذخیره تصویر لغو شد."));
    });
  }

  async function getGalleryImage(key) {
    const db = await openImageGalleryDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction("images", "readonly").objectStore("images").get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(new Error("خواندن تصویر از گالری ناموفق بود."));
    });
  }

  async function hydrateImportedGallery(root) {
    imageGalleryObjectUrls.forEach(url => URL.revokeObjectURL(url));
    imageGalleryObjectUrls = [];
    const nodes = Array.from(root.querySelectorAll("img[data-cora-image-id]"));
    await Promise.all(nodes.map(async img => {
      try {
        const blob = await getGalleryImage(img.dataset.coraImageId);
        if (!blob || !img.isConnected) return;
        const url = URL.createObjectURL(blob);
        imageGalleryObjectUrls.push(url);
        img.src = url;
        const link = img.closest("a.cora-image-open");
        if (link) link.href = url;
      } catch (_) { img.alt = "تصویر ذخیره‌شده در دسترس نیست"; }
    }));
  }

  let imageGeneratorDialog = null;

  function closeImageGeneratorFrame() {
    if (imageGeneratorDialog) imageGeneratorDialog.remove();
    imageGeneratorDialog = null;
  }

  function openImagePreview(url, title) {
    openImageGeneratorFrame(url, title || "تصویر", true);
  }

  function openImageGeneratorFrame(url, name, imageOnly) {
    let parsed;
    try { parsed = new URL(url); } catch (_) { return; }
    if (parsed.protocol !== "https:" && !(imageOnly && ((parsed.protocol === "data:" && /^data:image\//i.test(url)) || (parsed.protocol === "blob:" && parsed.origin === location.origin)))) return;
    closeImageGeneratorFrame();
    const shell = document.createElement("section");
    shell.className = "cora-generator-overlay";
    shell.setAttribute("role", "dialog");
    shell.setAttribute("aria-modal", "true");
    shell.setAttribute("aria-label", name || "محیط تولید تصویر");
    const toolbar = document.createElement("header");
    toolbar.className = "cora-generator-toolbar";
    const heading = document.createElement("strong");
    heading.textContent = name || "محیط تولید تصویر";
    const actions = document.createElement("div");
    actions.className = "cora-generator-actions";
    const paste = document.createElement("button");
    paste.type = "button"; paste.textContent = "چسباندن تصویر";
    paste.addEventListener("click", pasteImageFromClipboard);
    const upload = document.createElement("button");
    upload.type = "button"; upload.textContent = "انتخاب فایل تصویر";
    const picker = document.createElement("input");
    picker.type = "file"; picker.accept = "image/*"; picker.hidden = true;
    upload.addEventListener("click", () => picker.click());
    const close = document.createElement("button");
    close.type = "button"; close.textContent = "بستن"; close.addEventListener("click", closeImageGeneratorFrame);
    actions.append(paste, upload, close);
    toolbar.append(heading, actions);
    const hint = document.createElement("p");
    hint.className = "cora-generator-hint";
    hint.textContent = imageOnly ? "پیش‌نمایش تصویر؛ برای افزودن تصویر از دکمه‌های بالا استفاده کن." : "خروجی را در سرویس کپی کن، سپس «چسباندن تصویر» را بزن. اگر سرویس قاب داخلی را مسدود کرد، فایل تصویر را انتخاب کن.";
    const frame = document.createElement("iframe");
    frame.className = "cora-generator-frame";
    frame.title = name || "سرویس تولید تصویر";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.allow = "clipboard-read; clipboard-write; fullscreen";
    frame.setAttribute("sandbox", "allow-forms allow-scripts allow-same-origin allow-downloads allow-modals allow-storage-access-by-user-activation");
    frame.src = parsed.href;
    picker.addEventListener("change", async () => {
      const file = picker.files && picker.files[0];
      if (file) {
        try { await importImageFile(file, name || "تصویر واردشده"); }
        catch (error) { hint.textContent = error.message; }
      }
      picker.value = "";
    });
    shell.append(toolbar, hint, frame, picker);
    shell.addEventListener("keydown", event => { if (event.key === "Escape") closeImageGeneratorFrame(); });
    document.body.appendChild(shell);
    imageGeneratorDialog = shell;
    close.focus();
  }

  async function pasteImageFromClipboard() {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.read !== "function") {
        throw new Error("خواندن تصویر از کلیپ‌بورد در این مرورگر پشتیبانی نمی‌شود؛ از انتخاب فایل استفاده کن.");
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find(type => type.startsWith("image/"));
        if (type) {
          const blob = await item.getType(type);
          await importImageFile(new File([blob], "cora-pasted-image." + (type.split("/")[1] || "png"), { type }), "تصویر کپی‌شده");
          return;
        }
      }
      throw new Error("در کلیپ‌بورد تصویر پیدا نشد. ابتدا خود تصویر را در سرویس Copy کن.");
    } catch (error) {
      const hint = imageGeneratorDialog && imageGeneratorDialog.querySelector(".cora-generator-hint");
      if (hint) hint.textContent = error.message || "خواندن کلیپ‌بورد ناموفق بود.";
    }
  }

  async function importImageFile(file, source) {
    if (!file || !/^image\/(png|jpeg|webp|gif|avif)$/i.test(file.type)) throw new Error("فقط فایل تصویر معتبر پشتیبانی می‌شود.");
    if (file.size > 25 * 1024 * 1024) throw new Error("حجم تصویر نباید بیشتر از ۲۵ مگابایت باشد.");
    const previewUrl = URL.createObjectURL(file);
    const image = new Image(); image.src = previewUrl;
    try { await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error("فایل تصویر قابل بازشدن نیست.")); }); }
    finally { URL.revokeObjectURL(previewUrl); }
    const key = "import-" + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2));
    await putGalleryImage(key, file);
    const history = JSON.parse(localStorage.getItem("cora.image.history") || "[]");
    history.unshift({ idbKey: key, prompt: source + " · " + file.name, provider: "واردشده به Iridiumplan", resolution: image.naturalWidth + "×" + image.naturalHeight, created_at: new Date().toISOString() });
    try { localStorage.setItem("cora.image.history", JSON.stringify(history.slice(0, 8))); }
    catch (_) { throw new Error("فضای فهرست گالری کافی نیست؛ چند تصویر قدیمی را حذف کن."); }
    const imageRoot = $("controlContent");
    const imageForm = imageRoot && imageRoot.querySelector("form[data-form='image']");
    const savedImageForm = imageForm ? Object.fromEntries(new FormData(imageForm).entries()) : null;
    if (imageGeneratorDialog) activeControlTab = "images";
    if (activeControlTab === "images") {
      renderControl();
      const restoredForm = imageRoot && imageRoot.querySelector("form[data-form='image']");
      if (restoredForm && savedImageForm) {
        for (const [fieldName, fieldValue] of Object.entries(savedImageForm)) {
          const field = restoredForm.elements.namedItem(fieldName);
          if (field) field.value = fieldValue;
        }
      }
    }
    const hint = imageGeneratorDialog && imageGeneratorDialog.querySelector(".cora-generator-hint");
    if (hint) hint.textContent = "تصویر با موفقیت به گالری Iridiumplan اضافه شد.";
  }

  document.addEventListener("paste", function (event) {
    if (!imageGeneratorDialog || !event.clipboardData) return;
    const file = Array.from(event.clipboardData.items || []).map(item => item.getAsFile && item.getAsFile()).find(file => file && file.type.startsWith("image/"));
    if (!file) return;
    event.preventDefault();
    importImageFile(file, "تصویر کپی‌شده").catch(error => {
      const hint = imageGeneratorDialog && imageGeneratorDialog.querySelector(".cora-generator-hint");
      if (hint) hint.textContent = error.message;
    });
  });

  function renderImageGenerator() {
    const history = JSON.parse(localStorage.getItem("cora.image.history") || "[]");
    const cards = history.slice(0, 8).map(function (item) {
      const imageUrl = item.idbKey ? "#" : escapeText(item.url || "");
      const image = item.idbKey
        ? "<img loading='lazy' data-cora-image-id='" + escapeText(item.idbKey) + "' alt='" + escapeText(item.prompt) + "'>"
        : "<img loading='lazy' src='" + imageUrl + "' alt='" + escapeText(item.prompt) + "'>";
      return "<article class='cora-image-result'><a class='cora-image-open' href='" + imageUrl + "' aria-label='پیش‌نمایش تصویر داخل Iridiumplan'>" + image + "</a><p>" + escapeText(item.prompt) + "</p><small>" + escapeText(item.provider || item.resolution || "خروجی") + " · <a class='cora-image-open' href='" + imageUrl + "'>پیش‌نمایش داخل برنامه</a></small></article>";
    }).join("");
    const externalGenerators = [
      ["FreeImgGen","https://freeimggen.com","تولید رایگان در وب"],
      ["Genspark Image Agent","https://www.genspark.ai/agents?type=image_generation_agent","نیازمند حساب؛ استفاده دستی"],
      ["IMA Studio","https://www.imastudio.com/ai-image-generator","تولید تصویر در وب"],
      ["Image Generator","https://image-generator.com/","تولید تصویر در وب"],
      ["Upsampler","https://upsampler.com/free-image-generator-no-signup","بدون ثبت‌نام طبق معرفی سرویس"],
      ["FreeAIImage","https://freeaiimage.net","تولید تصویر در وب"],
      ["Google ImageFX","https://labs.google/fx/tools/image-fx","نیازمند ورود و دسترس‌پذیری منطقه‌ای"],
      ["NightCafe","https://creator.nightcafe.studio","حساب و اعتبار رایگان محدود"],
      ["Bing Image Creator","https://www.bing.com/images/create/ai-image-generator","نیازمند حساب Microsoft"],
      ["Craiyon","https://www.craiyon.com/en","تولید تصویر در وب"],
      ["Playground AI","https://playgroundai.com","نیازمند حساب و تابع سهمیه"],
      ["Magnific","https://www.magnific.com/ai/image-generator","وب‌اپ/API اعتباری؛ پولی"]
    ];
    const externalCards = externalGenerators.map(function (item) {
      return "<button class='cora-external-generator' type='button' data-generator-url='" + escapeText(item[1]) + "' data-generator-name='" + escapeText(item[0]) + "'><strong>" + escapeText(item[0]) + "</strong><small>" + escapeText(item[2]) + "</small></button>";
    }).join("");
    return controlCard("CORA Image Generator · Free Image Engine",
      "<p>موتور اصلی رایگان: Cloudflare Workers AI با مدل FLUX.1 Schnell؛ کلید فقط در Vault سمت سرور ذخیره می‌شود. سهمیه رایگان حساب Cloudflare روزانه ۱۰٬۰۰۰ Neurons است.</p>" +
      "<form class='control-form cora-cloudflare-form' data-form='cloudflare-workers-ai'>" +
      controlField("Cloudflare Account ID", "cloudflare_account_id", "شناسه ۳۲ کاراکتری حساب") +
      controlField("Cloudflare API Token", "cloudflare_api_token", "توکن Workers AI", "password", true, true) +
      "<p class='control-note'>از داشبورد Cloudflare ← Workers AI ← Use REST API، توکن مخصوص Workers AI را بساز. در توکن سفارشی مجوز Workers AI Read و Workers AI Edit لازم است. کلید در مرورگر ذخیره نمی‌شود.</p>" +
      "<button class='primary-button' type='submit'>اتصال امن موتور تصویر Cloudflare</button></form>" +
      "<p>اگر Cloudflare هنوز متصل نشده یا سهمیه‌اش تمام شده باشد، CORA از Pollinations رایگان و سپس AI Horde استفاده می‌کند. Browserless مسیر جایگزین اختیاری است.</p>" +
      "<form class='control-form cora-browserless-form' data-form='browserless'>" +
      controlField("Browserless API Token", "browserless_token", "کلید حساب Browserless", "password", true, true) +
      "<p class='control-note'>ابتدا در <a href='https://www.browserless.io/' target='_blank' rel='noopener noreferrer'>Browserless</a> حساب بساز و API Token را از داشبورد بردار. پلن رایگان محدودیت زمانی و مصرف دارد؛ این سرویس ممکن است برای استفاده بیشتر نیازمند ارتقا باشد.</p>" +
      "<button class='primary-button' type='submit'>ذخیره امن کلید مرورگر</button></form>" +
      "<form class='control-form cora-image-form' data-form='image'>" +
      controlField("Command · فرمان به CORA", "command", "مثلاً: یک تصویر مستقل بساز؛ سبک، زاویه و جزئیات را خودت دقیق انتخاب کن…", "text", false, false) +
      controlArea("Prompt · موضوع و جزئیات تصویر", "prompt", "موضوع، محیط، شخصیت‌ها، نور، رنگ و جزئیات موردنظر را بنویس…", true) +
      controlSelect("تعداد خروجی", "count", [{value:"1",label:"۱ تصویر"},{value:"2",label:"۲ تصویر"},{value:"4",label:"۴ تصویر"}], false, "1") +
      controlSelect("اندازه خروجی", "size", [{value:"1k",label:"استاندارد"},{value:"4k",label:"تا 3072px · بزرگ‌نمایی محلی"}], false, "1k") +
      "<p class='control-note'>در حالت خودکار ابتدا Cloudflare FLUX.1 Schnell با سهمیه رایگان روزانه بررسی می‌شود؛ سپس Pollinations و AI Horde. اگر هیچ موتور رایگانی ظرفیت نداشته باشد، خطای واقعی نمایش داده می‌شود.</p>" +
      "<details class='cora-image-advanced'><summary>Advanced · تنظیم موتور</summary>" +
      controlSelect("موتور تولید تصویر", "engine", [{value:"auto",label:"خودکار · Cloudflare سپس موتورهای رایگان"},{value:"cloudflare",label:"Cloudflare Workers AI · FLUX.1 Schnell"},{value:"pollinations",label:"Pollinations Classic · رایگان"},{value:"horde",label:"AI Horde · فقط ظرفیت رایگان"},], false, "auto") +
      '<p class="control-note">Bytez فعلاً در تولید خودکار استفاده نمی‌شود؛ مدل تصویری سازگار و مجاز در کاتالوگ فعلی آن پیدا نشد.</p><p>سرویس‌های وب زیر به‌صورت محیط تعبیه‌شده باز می‌شوند. اگر سرویس قاب داخلی را مسدود کند، ورود یا تولید خودکار از آن ممکن نیست؛ تصویر خروجی را با کلیپ‌بورد یا فایل وارد کن.</p>' +
      "<section class='cora-external-generators' aria-label='سرویس‌های وب تولید تصویر'><div class='cora-external-generator-grid'>" + externalCards + "</div></section></details>" +
      "<button class='primary-button' type='submit'>ساخت تصویر</button></form>" +
      "<div id='coraImageStatus' class='chat-status' role='status' aria-live='polite'></div>" +
      "<div id='coraImageResults' class='cora-image-grid'>" + cards + "</div>" +
      "<p class='control-note'>فهم درخواست: Gemini متصل‌شده به Iridiumplan در اولویت و Nemotron رایگان جایگزین است. برای تولید تصویر ابتدا Cloudflare Workers AI، سپس Pollinations Classic و AI Horde ناشناس امتحان می‌شوند؛ اگر اتصال Browserless ثبت شده باشد، آن هم به‌عنوان مسیر جایگزین بررسی می‌شود. Browserless فقط در صورت پیکربندی قبلی بررسی می‌شود؛ اگر متصل نباشد، CORA از آن عبور می‌کند. بعضی سایت‌ها ورود کاربر، CAPTCHA یا اعتبار پولی می‌خواهند و در آن موارد خودکارسازی متوقف می‌شود. تفسیر فرمان با Gemini ممکن است از سهمیه یا تعرفه همان API استفاده کند.</p>"
    );
  }

  async function imageApi(action, extra) {
    const result = await sb.auth.getSession();
    const session = result && result.data && result.data.session;
    if (!session || !session.access_token) throw new Error("نشست ورود معتبر نیست.");
    const response = await fetch(SUPABASE_URL + "/functions/v1/cora-image-generator", {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": KEY, "Authorization": "Bearer " + session.access_token },
      body: JSON.stringify(Object.assign({ action: action }, extra || {})),
      cache: "no-store",
      signal: AbortSignal.timeout(120000)
    });
    const raw = await response.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
    if (!response.ok) {
      handleInvalidSession(data);
      const detail = typeof data.details === "string" ? data.details : data.details && typeof data.details === "object" ? JSON.stringify(data.details) : "";
      const upstream = data.upstream_status ? " · upstream HTTP " + data.upstream_status : "";
      const message = [data.message || data.error || "خطای سرویس تصویر", upstream, detail].filter(Boolean).join(" — ");
      const failure = new Error(message + " (HTTP " + response.status + ")");
      failure.code = data.error || "IMAGE_API_FAILED";
      failure.status = response.status;
      failure.details = data.details || null;
      throw failure;
    }
    return data;
  }

  async function rejectBlackImage(blob) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(blob);
      if (!bitmap.width || !bitmap.height) throw new Error("تصویر ابعاد معتبر ندارد.");
      const canvas = document.createElement("canvas");
      canvas.width = 48;
      canvas.height = 48;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("امکان بررسی تصویر وجود ندارد.");
      context.drawImage(bitmap, 0, 0, 48, 48);
      const pixels = context.getImageData(0, 0, 48, 48).data;
      let nearlyBlack = 0;
      let totalLuminance = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const luminance = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
        totalLuminance += luminance;
        if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) < 9) nearlyBlack++;
      }
      const count = pixels.length / 4;
      const average = totalLuminance / count;
      if (average < 3.5 && nearlyBlack / count > 0.985) {
        const failure = new Error("موتور تصویر یک خروجی تقریباً کاملاً سیاه برگرداند؛ این فایل ذخیره یا نمایش داده نشد.");
        failure.code = "POLLINATIONS_BLACK_IMAGE";
        throw failure;
      }
      return { width: bitmap.width, height: bitmap.height };
    } catch (error) {
      if (error && error.code === "POLLINATIONS_BLACK_IMAGE") throw error;
      throw new Error("تصویر برگشتی قابل رمزگشایی یا بررسی نیست: " + (error.message || "image decode failed"));
    } finally {
      if (bitmap) bitmap.close();
    }
  }

  async function generatePollinationsImage(promptText, width, height, onProgress, options) {
    options = options || {};
    const sessionResult = await sb.auth.getSession();
    const session = sessionResult && sessionResult.data && sessionResult.data.session;
    if (!session || !session.access_token || !session.user || !session.user.id) throw new Error("نشست ورود برای ذخیره تصویر معتبر نیست.");
    const safePrompt = String(promptText || "").trim();
    if (!safePrompt || safePrompt.length > 1550) throw new Error("دستور تصویری باید بین ۱ تا ۱۵۵۰ نویسه باشد؛ برای جلوگیری از حذف جزئیات، درخواست ناقص ارسال نشد.");
    const requestedWidth = Math.max(256, Number(width) || 768);
    const requestedHeight = Math.max(256, Number(height) || 768);
    const scale = Math.min(1, 768 / Math.max(requestedWidth, requestedHeight));
    const outputWidth = Math.max(256, Math.round(requestedWidth * scale / 64) * 64);
    const outputHeight = Math.max(256, Math.round(requestedHeight * scale / 64) * 64);
    const lastSuccess = Number(localStorage.getItem("cora.pollinations.last") || 0);
    const blockedUntil = Number(localStorage.getItem("cora.pollinations.blockedUntil") || 0);
    if (lastSuccess && Date.now() - lastSuccess < 45000) {
      localStorage.setItem("cora.pollinations.blockedUntil", String(lastSuccess + 45000));
    }
    if (blockedUntil > Date.now() || (lastSuccess && Date.now() - lastSuccess < 45000)) {
      const error = new Error("Pollinations در محدودیت موقت است؛ مسیر رایگان جایگزین فعال می‌شود.");
      error.code = "POLLINATIONS_COOLDOWN";
      throw error;
    }
    if (onProgress) onProgress("در حال بررسی موتور رایگان Pollinations؛ در صورت محدودیت، موتورهای جایگزین و صف انتظار فعال می‌شوند…");
    const url = new URL("https://image.pollinations.ai/prompt/" + encodeURIComponent(safePrompt));
    url.searchParams.set("width", String(outputWidth));
    url.searchParams.set("height", String(outputHeight));
    url.searchParams.set("nologo", "true");
    url.searchParams.set("seed", String(Math.floor(Math.random() * 1000000000)));
    let response;
    try {
      response = await fetch(url.href, {
        method: "GET", mode: "cors", cache: "no-store",
        headers: { "Accept": "image/jpeg,image/png,image/webp" },
        signal: AbortSignal.timeout(25000)
      });
    } catch (networkError) {
      const failure = new Error("اتصال به موتور رایگان تصویر برقرار نشد: " + (networkError.message || "network error"));
      failure.code = "POLLINATIONS_NETWORK_ERROR";
      throw failure;
    }
    if (response.status === 402 || response.status === 429) {
      const rateLimit = await response.clone().json().catch(function () { return {}; });
      const code = rateLimit && (rateLimit.code || rateLimit.error && rateLimit.error.code);
      const retryHeader = response.headers.get("retry-after") || "";
      const retrySeconds = Number(retryHeader);
      const retryDate = Date.parse(retryHeader);
      const isFreeLimit = code === "FREE_LIMIT" || response.status === 429 || (Number.isFinite(retrySeconds) && retrySeconds > 0);
      const fallbackDelay = isFreeLimit ? 45000 : 120000;
      const delay = Number.isFinite(retrySeconds) && retrySeconds > 0
        ? Math.max(1000, Math.min(300000, retrySeconds * 1000))
        : Number.isFinite(retryDate) && retryDate > Date.now()
          ? Math.max(1000, Math.min(300000, retryDate - Date.now()))
          : fallbackDelay;
      const failure = new Error(isFreeLimit
        ? "سهمیه رایگان Pollinations موقتاً محدود است؛ موتور رایگان بعدی فوراً امتحان می‌شود."
        : "سرویس تصویر درخواست را نپذیرفت (HTTP 402).");
      failure.code = code || (isFreeLimit ? "FREE_LIMIT" : "POLLINATIONS_PAYMENT_REQUIRED");
      failure.status = response.status;
      failure.retryAfter = retryHeader || String(Math.ceil(delay / 1000));
      localStorage.setItem("cora.pollinations.blockedUntil", String(Date.now() + delay));
      localStorage.setItem("cora.pollinations.lastError", failure.code);
      throw failure;
    }
    if (!response.ok) {
      const failure = new Error("موتور رایگان تصویر پاسخ نداد (HTTP " + response.status + ").");
      failure.code = "POLLINATIONS_UNAVAILABLE";
      failure.status = response.status;
      const retryHeader = response.headers.get("retry-after") || "";
      const retrySeconds = Number(retryHeader);
      const retryDate = Date.parse(retryHeader);
      const delay = Number.isFinite(retrySeconds) && retrySeconds > 0
        ? Math.max(1000, Math.min(300000, retrySeconds * 1000))
        : Number.isFinite(retryDate) && retryDate > Date.now()
          ? Math.max(1000, Math.min(300000, retryDate - Date.now()))
          : response.status >= 500 ? 15000 : 60000;
      failure.retryAfter = retryHeader || String(Math.ceil(delay / 1000));
      localStorage.setItem("cora.pollinations.blockedUntil", String(Date.now() + delay));
      localStorage.setItem("cora.pollinations.lastError", failure.code);
      throw failure;
    }
    const blob = await response.blob();
    if (blob.size < 1000 || blob.size > 12 * 1024 * 1024) {
      const failure = new Error("فایل برگشتی موتور تصویر ناقص یا بیش از حد بزرگ است.");
      failure.code = "POLLINATIONS_INVALID_IMAGE";
      throw failure;
    }
    const signature = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const jpeg = signature[0] === 255 && signature[1] === 216 && signature[2] === 255;
    const png = signature[0] === 137 && signature[1] === 80 && signature[2] === 78 && signature[3] === 71;
    const webp = signature[0] === 82 && signature[1] === 73 && signature[2] === 70 && signature[3] === 70 &&
      signature[8] === 87 && signature[9] === 69 && signature[10] === 66 && signature[11] === 80;
    if (!jpeg && !png && !webp) {
      const failure = new Error("پاسخ موتور تصویر، فایل تصویری معتبر نبود.");
      failure.code = "POLLINATIONS_INVALID_IMAGE";
      throw failure;
    }
    await rejectBlackImage(blob);
    const contentType = jpeg ? "image/jpeg" : png ? "image/png" : "image/webp";
    const extension = jpeg ? "jpg" : png ? "png" : "webp";
    localStorage.setItem("cora.pollinations.last", String(Date.now()));
    localStorage.removeItem("cora.pollinations.blockedUntil");
    localStorage.removeItem("cora.pollinations.lastError");
    if (options.returnBlob) return { blob, provider: "Pollinations Classic · Sana", width: outputWidth, height: outputHeight };
    const path = "generated/" + session.user.id + "/" + crypto.randomUUID() + "." + extension;
    const storageUrl = SUPABASE_URL + "/storage/v1/object/cora-generated/" + path.split("/").map(encodeURIComponent).join("/");
    if (onProgress) onProgress("تصویر ساخته شد؛ در حال ذخیره امن در فضای ابری…");
    const upload = await fetch(storageUrl, {
      method: "POST",
      headers: { "apikey": KEY, "Authorization": "Bearer " + session.access_token, "Content-Type": contentType },
      body: blob, cache: "no-store", signal: AbortSignal.timeout(30000)
    });
    if (!upload.ok) {
      const detail = await upload.text().catch(function () { return ""; });
      const failure = new Error("تولید تصویر موفق بود، اما ذخیره‌سازی امن ناموفق شد (HTTP " + upload.status + "). " + detail.slice(0, 180));
      failure.code = "IMAGE_STORAGE_FAILED";
      throw failure;
    }
    const publicUrl = SUPABASE_URL + "/storage/v1/object/public/cora-generated/" + path.split("/").map(encodeURIComponent).join("/");
    return { url: publicUrl, provider: "Pollinations Classic · Sana", width: outputWidth, height: outputHeight };
  }

  async function uploadGeneratedImageBlob(blob, onProgress, contentType, extension) {
    const sessionResult = await sb.auth.getSession();
    const session = sessionResult && sessionResult.data && sessionResult.data.session;
    if (!session || !session.access_token || !session.user || !session.user.id) throw new Error("نشست ورود برای ذخیره تصویر معتبر نیست.");
    contentType = contentType || "image/webp";
    extension = extension || "webp";
    const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2);
    const path = "generated/" + session.user.id + "/generated-" + id + "." + extension;
    const storageUrl = SUPABASE_URL + "/storage/v1/object/cora-generated/" + path.split("/").map(encodeURIComponent).join("/");
    if (onProgress) onProgress("در حال ذخیره تصویر تولیدشده…");
    const upload = await fetch(storageUrl, {
      method: "POST",
      headers: { "apikey": KEY, "Authorization": "Bearer " + session.access_token, "Content-Type": contentType },
      body: blob,
      cache: "no-store",
      signal: AbortSignal.timeout(30000)
    });
    if (!upload.ok) {
      const detail = await upload.text().catch(function () { return ""; });
      const failure = new Error("ترکیب تصویر ساخته شد، اما ذخیره‌سازی آن ناموفق بود (HTTP " + upload.status + "). " + detail.slice(0, 180));
      failure.code = "IMAGE_STORAGE_FAILED";
      throw failure;
    }
    return SUPABASE_URL + "/storage/v1/object/public/cora-generated/" + path.split("/").map(encodeURIComponent).join("/");
  }

  async function generateOvhSdxlImage(promptText, width, height, onProgress, options) {
    options = options || {};
    const blockedUntil = Number(localStorage.getItem("cora.ovh.sdxl.blockedUntil") || 0);
    if (blockedUntil > Date.now()) {
      const error = new Error("OVHcloud در محدودیت موقت است؛ مسیر رایگان بعدی فوراً امتحان می‌شود.");
      error.code = "OVH_SDXL_COOLDOWN";
      throw error;
    }
    const sessionResult = await sb.auth.getSession();
    const session = sessionResult && sessionResult.data && sessionResult.data.session;
    if (!session || !session.access_token || !session.user || !session.user.id) throw new Error("برای تولید تصویر باید وارد حساب مالک شده باشی.");
    if (onProgress) onProgress("در حال بررسی فوری موتور رایگان Stable Diffusion XL از OVHcloud…");
    const endpoint = "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/images/generations";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        model: "stable-diffusion-xl-base-v10",
        prompt: String(promptText || ""),
        size: "1024x1024",
        n: 1,
        response_format: "b64_json"
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) {
      const retryHeader = response.headers.get("retry-after") || "";
      const resetHeader = response.headers.get("ratelimit-reset") || "";
      const retrySeconds = Number(retryHeader);
      const resetSeconds = Number(resetHeader);
      const retryDate = Date.parse(retryHeader);
      const fallbackDelay = response.status === 429 ? 45000 : response.status >= 500 ? 15000 : 60000;
      const exhausted = response.headers.get("ratelimit-remaining") === "0";
      const delay = Number.isFinite(retrySeconds) && retrySeconds > 0
        ? Math.max(1000, Math.min(7 * 86400000, retrySeconds * 1000))
        : Number.isFinite(retryDate) && retryDate > Date.now()
          ? Math.max(1000, Math.min(7 * 86400000, retryDate - Date.now()))
          : exhausted && Number.isFinite(resetSeconds) && resetSeconds > 0
            ? Math.max(1000, Math.min(7 * 86400000, resetSeconds * 1000))
            : fallbackDelay;
      localStorage.setItem("cora.ovh.sdxl.blockedUntil", String(Date.now() + delay));
      const detail = await response.text().catch(function () { return ""; });
      const error = new Error("OVH SDXL در دسترس نیست (HTTP " + response.status + "). " + detail.slice(0, 180));
      error.code = exhausted || response.status === 429 ? "OVH_SDXL_RATE_LIMIT" : "OVH_SDXL_UNAVAILABLE";
      error.status = response.status;
      error.retryAfter = retryHeader || (exhausted ? resetHeader : "") || null;
      throw error;
    }
    const payload = await response.json();
    const encoded = payload && payload.data && payload.data[0] && payload.data[0].b64_json;
    if (typeof encoded !== "string" || encoded.length < 1000) {
      const error = new Error("OVH SDXL تصویر معتبر برنگرداند.");
      error.code = "OVH_SDXL_INVALID_IMAGE";
      throw error;
    }
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    if (bytes.length < 1000 || bytes[0] !== 137 || bytes[1] !== 80 || bytes[2] !== 78 || bytes[3] !== 71) {
      const error = new Error("خروجی OVH SDXL امضای PNG معتبر ندارد.");
      error.code = "OVH_SDXL_INVALID_IMAGE";
      throw error;
    }
    const blob = new Blob([bytes], { type: "image/png" });
    localStorage.setItem("cora.ovh.sdxl.last", String(Date.now()));
    localStorage.removeItem("cora.ovh.sdxl.blockedUntil");
    localStorage.removeItem("cora.ovh.sdxl.lastError");
    const provider = "OVHcloud SDXL · free anonymous";
    if (options.returnBlob) return { blob, provider, width: 1024, height: 1024 };
    const url = await uploadGeneratedImageBlob(blob, onProgress, "image/png", "png");
    return { url, provider, width: 1024, height: 1024 };
  }

  async function cancelHordeRequest(id) {
    if (!id) return;
    try { await imageApi("cancel", { id }); } catch (_) {}
  }

  async function generateHordeFreeImage(promptText, width, height, onProgress, options) {
    options = options || {};
    const align = value => Math.max(512, Math.min(3072, Math.floor((Number(value) || 768) / 64) * 64));
    const requestedWidth = align(width), requestedHeight = align(height);
    if (onProgress) onProgress("موتورهای مستقیم Pollinations و OVH پاسخ ندادند؛ مسیر ناشناس AI Horde بررسی می‌شود…");
    // The Edge Function performs a dry-run quote and submits only when kudos === 0.
    const submitted = await imageApi("submit", {
      prompt: String(promptText || "").trim().slice(0, 1800),
      width: requestedWidth,
      height: requestedHeight
    });
    if (!submitted || !submitted.id) throw new Error("AI Horde درخواست رایگان قابل پیگیری برنگرداند.");
    const started = Date.now();
    let lastCheck = null;
    while (Date.now() - started < 90000) {
      await new Promise(resolve => setTimeout(resolve, 4000));
      const check = await imageApi("check", { id: submitted.id });
      lastCheck = check;
      if (check.faulted) throw new Error("پردازشگر رایگان AI Horde درخواست تصویر را متوقف کرد.");
      if (check.is_possible === false || Number(check.eligible_workers || 0) === 0) {
        await cancelHordeRequest(submitted.id);
        throw new Error("در حال حاضر هیچ GPU سازگار رایگانی برای این درخواست آنلاین نیست؛ درخواست از صف حذف شد.");
      }
      if ((Number(check.wait_time || 0) > 300 || Number(check.queue_position || 0) > 200) && Number(check.waiting || 0) > 0) {
        await cancelHordeRequest(submitted.id);
        throw new Error("صف رایگان AI Horde بیش از ۵ دقیقه برآورد شد؛ درخواست برای جلوگیری از انتظار طولانی از صف حذف شد.");
      }
      if (check.done || Number(check.finished || 0) > 0) {
        const result = await imageApi("status", { id: submitted.id });
        const image = Array.isArray(result.images) ? result.images.find(item => item && typeof item.url === "string" && item.url.startsWith("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/")) : null;
        if (!image) throw new Error("AI Horde کار را تمام کرد اما تصویر ذخیره‌شدهٔ معتبر برنگرداند.");
        if (options.returnBlob) {
          const response = await fetch(image.url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
          if (!response.ok) throw new Error("دریافت تصویر ذخیره‌شده از فضای پروژه ناموفق بود.");
          const blob = await response.blob();
          if (blob.size < 1000 || blob.size > 12 * 1024 * 1024) throw new Error("فایل تصویر AI Horde ناقص یا بیش از حد بزرگ است.");
          await rejectBlackImage(blob);
          return { blob, provider: "AI Horde · anonymous free GPU", width: requestedWidth, height: requestedHeight };
        }
        return { url: image.url, provider: "AI Horde · anonymous free GPU", width: requestedWidth, height: requestedHeight };
      }
      if (onProgress) onProgress("در صف GPU رایگان AI Horde… " + (check.wait_time != null ? check.wait_time + " ثانیه" : ""));
    }
    await cancelHordeRequest(submitted.id);
    throw new Error("صف GPU رایگان AI Horde در ۹۰ ثانیه خروجی نداد؛ درخواست معلق لغو شد. " + (lastCheck && lastCheck.wait_time ? "زمان برآوردی صف: " + lastCheck.wait_time + " ثانیه." : ""));
  }

  async function generateBrowserlessImage(promptText, width, height, onProgress) {
    if (onProgress) onProgress("موتورهای مستقیم و صف رایگان پاسخ ندادند؛ مرورگر ابری سایت‌های تصویرساز را امتحان می‌کند…");
    const result = await imageApi("browser_generate", {
      prompt: String(promptText || "").trim().slice(0, 1800),
      width: Number(width) || 768,
      height: Number(height) || 768
    });
    if (!result || result.ok !== true || !result.url) throw new Error(result && result.message || "مرورگر ابری تصویر معتبری برنگرداند.");
    const response = await fetch(result.url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error("دریافت تصویر ساخته‌شده توسط مرورگر ابری ناموفق بود.");
    const blob = await response.blob();
    if (blob.size < 1000 || blob.size > 20 * 1024 * 1024) throw new Error("فایل خروجی مرورگر ابری معتبر نیست.");
    await rejectBlackImage(blob);
    return { blob, provider: result.provider || "External website · Browserless", width, height };
  }

  async function generateCloudflareImage(promptText, width, height, onProgress) {
    if (onProgress) onProgress("در حال تولید تصویر با Cloudflare Workers AI · FLUX.1 Schnell…");
    const result = await imageApi("cloudflare_generate", {
      prompt: String(promptText || "").trim().slice(0, 1800),
      width: Number(width) || 768,
      height: Number(height) || 768
    });
    if (!result || result.ok !== true || !result.url) throw new Error(result && result.message || "Cloudflare تصویر معتبری برنگرداند.");
    const response = await fetch(result.url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error("دریافت تصویر Cloudflare از فضای پروژه ناموفق بود.");
    const blob = await response.blob();
    if (blob.size < 1000 || blob.size > 20 * 1024 * 1024) throw new Error("فایل خروجی Cloudflare معتبر نیست.");
    await rejectBlackImage(blob);
    return { blob, provider: result.provider || "Cloudflare Workers AI · FLUX.1 Schnell", width: result.width || width, height: result.height || height };
  }

  async function generateFreeImage(promptText, width, height, onProgress, options) {
    options = options || {};
    const engine = String(options.engine || "auto");
    const now = Date.now();
    const ovhBlocked = true; // OVH's public endpoint requires an account token; do not treat it as anonymous-free.
    const pollinationsLast = Number(localStorage.getItem("cora.pollinations.last") || 0);
    const pollinationsBlocked = Number(localStorage.getItem("cora.pollinations.blockedUntil") || 0) > now || (pollinationsLast > 0 && now - pollinationsLast < 45000);
    if (engine === "horde") return await generateHordeFreeImage(promptText, width, height, onProgress, options);
    if (engine === "cloudflare") return await generateCloudflareImage(promptText, width, height, onProgress);
    if (engine === "bytez") throw new Error("BYTEZ_MODEL_UNAVAILABLE: مدل تصویری سازگار و مجاز در کاتالوگ فعلی Bytez موجود نیست.");
    const candidates = [];
    if (engine === "auto") {
      candidates.push({
        name: "Cloudflare Workers AI · FLUX.1 Schnell",
        run: () => generateCloudflareImage(promptText, width, height, onProgress)
      });
    }
    if ((engine === "auto" || engine === "pollinations") && !pollinationsBlocked) {
      candidates.push({
        name: "Pollinations",
        run: () => generatePollinationsImage(promptText, width, height, onProgress, { returnBlob: true })
          .then(result => ({ ...result, provider: result.provider || "Pollinations" }))
          .catch(error => {
            const status = Number(error && error.status || 0);
            const retryHeader = String(error && error.retryAfter || "");
            const retrySeconds = Number(retryHeader);
            const delay = Number.isFinite(retrySeconds) && retrySeconds > 0
              ? Math.max(1000, Math.min(300000, retrySeconds * 1000))
              : status === 402 && error && error.code === "FREE_LIMIT" ? 45000
                : status === 402 ? 120000
                  : status === 429 ? 45000
                    : status >= 500 ? 15000 : 15000;
            localStorage.setItem("cora.pollinations.blockedUntil", String(Date.now() + delay));
            localStorage.setItem("cora.pollinations.lastError", String(error && (error.code || error.message) || "provider unavailable").slice(0, 160));
            throw error;
          })
      });
    }
    let winner = null;
    const failures = [];
    for (const candidate of candidates) {
      try {
        if (onProgress) onProgress(candidate.name + " در اولویت است؛ اگر پاسخ معتبر ندهد، فوراً موتور رایگان بعدی فعال می‌شود…");
        winner = await candidate.run();
        if (winner) break;
      } catch (error) {
        failures.push(error);
        if (onProgress) onProgress(candidate.name + " پاسخ معتبر نداد؛ بدون مکث اجباری به موتور بعدی می‌رویم…");
      }
    }
    if (!winner) {
      if (engine !== "auto") {
        const failure = new Error(failures.map(error => String(error && (error.message || error) || "unavailable")).join("؛ ") || "موتور انتخاب‌شده در دسترس نیست.");
        failure.code = "SELECTED_IMAGE_ENGINE_UNAVAILABLE";
        throw failure;
      }
      if (onProgress) onProgress("Pollinations و OVH خروجی معتبر ندادند؛ صف ناشناس AI Horde بررسی می‌شود و صف طولانی خودکار لغو خواهد شد…");
      try {
        return await generateHordeFreeImage(promptText, width, height, onProgress, options);
      } catch (hordeError) {
        try {
          const browserWinner = await generateBrowserlessImage(promptText, width, height, onProgress);
          if (options.returnBlob) return browserWinner;
          const browserUrl = await uploadGeneratedImageBlob(browserWinner.blob, onProgress, "image/png", "png");
          return { url: browserUrl, provider: browserWinner.provider, width: browserWinner.width, height: browserWinner.height };
        } catch (browserError) {
          // If every alternative is unavailable, keep the request in a free-provider queue and retry transient limits.
          const queuedUntil = Math.max(
            Number(localStorage.getItem("cora.pollinations.blockedUntil") || 0),
            Number(localStorage.getItem("cora.pollinations.last") || 0) + 45000
          );
          const queuedWait = queuedUntil - Date.now();
          if (queuedWait > 0 && queuedWait <= 60000) {
            if (onProgress) onProgress("موتورهای جایگزین هم محدودند؛ درخواست در صف رایگان Pollinations باقی می‌ماند. تلاش دوباره تا " + Math.ceil(queuedWait / 1000) + " ثانیهٔ دیگر…");
            await new Promise(resolve => setTimeout(resolve, queuedWait + 900));
            for (let queuedAttempt = 0; queuedAttempt < 2; queuedAttempt++) {
              try {
                const queuedWinner = await generatePollinationsImage(promptText, width, height, onProgress, { returnBlob: true });
                if (queuedWinner && queuedWinner.blob) {
                  localStorage.setItem("cora.pollinations.last", String(Date.now()));
                  if (options.returnBlob) return queuedWinner;
                  const queuedType = queuedWinner.blob.type || "image/png";
                  const queuedExt = queuedType.includes("webp") ? "webp" : queuedType.includes("jpeg") ? "jpg" : "png";
                  const queuedUrl = await uploadGeneratedImageBlob(queuedWinner.blob, onProgress, queuedType, queuedExt);
                  return { url: queuedUrl, provider: queuedWinner.provider || "Pollinations · queued free retry", width, height };
                }
              } catch (queuedError) {
                failures.push(queuedError);
                const status = Number(queuedError && queuedError.status || 0);
                const retrySeconds = Number(queuedError && queuedError.retryAfter || 0);
                if (queuedAttempt >= 1 || ![402, 429, 503].includes(status) || !Number.isFinite(retrySeconds) || retrySeconds <= 0 || retrySeconds > 60) break;
                const retryWait = Math.min(60000, retrySeconds * 1000 + 1500);
                if (onProgress) onProgress("Pollinations خطای موقت داد؛ تلاش دوم پس از " + Math.ceil(retryWait / 1000) + " ثانیه…");
                await new Promise(resolve => setTimeout(resolve, retryWait));
              }
            }
          }
          const details = failures.map(error => String(error && (error.message || error) || "unavailable").slice(0, 90)).join("؛ ");
          const failure = new Error("Pollinations، OVH و AI Horde خروجی معتبر ندادند. " + details +
            (details ? "؛ " : "") + "AI Horde: " + String(hordeError && (hordeError.message || hordeError) || "unavailable").slice(0, 120) +
            "؛ مرورگر خودکار: " + String(browserError && (browserError.message || browserError) || "unavailable").slice(0, 180));
          failure.code = "FREE_IMAGE_POOL_EXHAUSTED";
          throw failure;
        }
      }
    }
    if (String(winner.provider || "").toLowerCase().includes("pollinations")) {
      localStorage.setItem("cora.pollinations.last", String(Date.now()));
    }
    if (options.returnBlob) return winner;
    const contentType = winner.blob.type || "image/png";
    const extension = contentType.includes("webp") ? "webp" : contentType.includes("jpeg") ? "jpg" : "png";
    const url = await uploadGeneratedImageBlob(winner.blob, onProgress, contentType, extension);
    return { url, provider: winner.provider, width: winner.width, height: winner.height };
  }

  async function imageBitmapFromBlob(blob) {
    if (typeof createImageBitmap === "function") return await createImageBitmap(blob);
    const objectUrl = URL.createObjectURL(blob);
    return await new Promise(function (resolve, reject) {
      const image = new Image();
      image.onload = function () { URL.revokeObjectURL(objectUrl); resolve(image); };
      image.onerror = function () { URL.revokeObjectURL(objectUrl); reject(new Error("یکی از تصاویر مرحله‌ای قابل رمزگشایی نبود.")); };
      image.src = objectUrl;
    });
  }

  async function composePanelBlobs(blobs, panels) {
    const count = panels.length;
    const columns = count === 7 ? 4 : count === 9 ? 3 : count <= 4 ? count : Math.ceil(count / 2);
    const rows = Math.ceil(count / columns);
    const cellWidth = 384, imageHeight = 384, labelHeight = 44, cellHeight = imageHeight + labelHeight;
    const canvas = document.createElement("canvas");
    canvas.width = columns * cellWidth;
    canvas.height = rows * cellHeight;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("مرورگر امکان ترکیب تصویرهای مرحله‌ای را فراهم نکرد.");
    context.fillStyle = "#11151d";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    for (let index = 0; index < count; index++) {
      const row = Math.floor(index / columns);
      const column = index % columns;
      const rowCount = Math.min(columns, count - row * columns);
      const offset = Math.floor((columns - rowCount) * cellWidth / 2);
      const x = offset + column * cellWidth;
      const y = row * cellHeight;
      const bitmap = await imageBitmapFromBlob(blobs[index]);
      const sourceRatio = bitmap.width / bitmap.height;
      const targetRatio = cellWidth / imageHeight;
      let sourceX = 0, sourceY = 0, sourceWidth = bitmap.width, sourceHeight = bitmap.height;
      if (sourceRatio > targetRatio) {
        sourceWidth = bitmap.height * targetRatio;
        sourceX = (bitmap.width - sourceWidth) / 2;
      } else if (sourceRatio < targetRatio) {
        sourceHeight = bitmap.width / targetRatio;
        sourceY = (bitmap.height - sourceHeight) / 2;
      }
      context.drawImage(bitmap, sourceX, sourceY, sourceWidth, sourceHeight, x, y, cellWidth, imageHeight);
      if (bitmap && typeof bitmap.close === "function") bitmap.close();
      context.fillStyle = "#171c26";
      context.fillRect(x, y + imageHeight, cellWidth, labelHeight);
      context.fillStyle = "#f5f6f8";
      context.font = "bold 20px sans-serif";
      context.direction = "ltr";
      context.textAlign = "left";
      context.fillText(String(index + 1), x + 14, y + imageHeight + 29);
      context.direction = "rtl";
      context.textAlign = "right";
      context.fillText(String(panels[index].title || "مرحله " + (index + 1)), x + cellWidth - 14, y + imageHeight + 29, cellWidth - 58);
    }
    const blob = await new Promise(function (resolve) { canvas.toBlob(resolve, "image/webp", 0.92); });
    if (!blob || blob.size < 100) throw new Error("ساخت تصویر ترکیبی مرحله‌ها ناموفق بود.");
    return { blob, width: canvas.width, height: canvas.height };
  }

  async function generatePanelComposite(plan, onProgress, engine) {
    const count = plan.panels.length;
    if (count < 2 || count > 10 || count !== plan.requestedCount) throw new Error("تعداد مرحله‌های دریافتی با درخواست اصلی برابر نیست.");
    const blobs = [];
    const providerCounts = {};
    try {
      for (let index = 0; index < count; index++) {
        const panel = plan.panels[index];
        const prompt = plan.imagePrompt + ". Single standalone image for stage " + (index + 1) + " of " + count + ": " + panel.image_prompt +
          ". Show only this one stage. No collage, grid, multiple frames, text, numbers, border, or other stages. Keep a consistent visual style.";
        const detail = "در حال تولید تصویر مستقل مرحله " + (index + 1) + " از " + count + " · " + panel.title + "؛ موتور انتخاب‌شده در هر درخواست به‌صورت خودکار یا دستی اجرا می‌شود.";
        if (onProgress) onProgress(detail);
        if (typeof imageProgress === "function") imageProgress("ساخت تصویر چندمرحله‌ای", 24 + Math.round(index / count * 62), detail, 0);
        const generated = await generateFreeImage(prompt, 1024, 1024, onProgress, { returnBlob: true, engine: engine || "auto" });
        blobs.push(generated.blob);
        providerCounts[generated.provider] = (providerCounts[generated.provider] || 0) + 1;
      }
      const composite = await composePanelBlobs(blobs, plan.panels);
      const url = await uploadGeneratedImageBlob(composite.blob, onProgress);
      const providerLabel = Object.entries(providerCounts).map(([name, used]) => name + " ×" + used).join(" + ");
      return { url, provider: providerLabel + " · local " + count + "-panel composite", width: composite.width, height: composite.height, panels: count };
    } catch (error) {
      if (error && error.code !== "IMAGE_STORAGE_FAILED") error.code = "PANEL_SEQUENCE_FAILED";
      throw error;
    } finally {
      blobs.length = 0;
    }
  }

  async function generateImagePlan(plan, width, height, onProgress, engine) {
    if (plan && Array.isArray(plan.panels) && plan.panels.length) return generatePanelComposite(plan, onProgress, engine);
    return generateFreeImage(plan.imagePrompt, width, height, onProgress, { engine: engine || "auto" });
  }

  function getRequestedPanelCount(sourceText) {
    const normalized = String(sourceText || "").normalize("NFKC")
      .replace(/[\u200c\u064b-\u065f]/g, " ")
      .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
    const words = { one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, "یک":1, "دو":2, "سه":3, "چهار":4, "پنج":5, "شش":6, "هفت":7, "هشت":8, "نه":9, "ده":10 };
    const match = normalized.match(/(?:exactly\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده)\s*[-–]?\s*(?:stages?|steps?|panels?|frames?|مرحله(?:\s*(?:ها|ی|ای))?|گام(?:\s*(?:ها|ی|ای))?)/i);
    const count = match ? (Number(match[1]) || words[match[1].toLowerCase()]) : 0;
    return Number.isInteger(count) && count >= 2 && count <= 10 ? count : 0;
  }

  async function prepareImagePlan(originalPrompt) {
    const source = String(originalPrompt || "").trim();
    if (!source) throw new Error("توصیف تصویر خالی است.");
    if (source.length > 1600) throw new Error("توصیف تصویر بیش از ۱۶۰۰ نویسه است؛ آن را کوتاه‌تر کن.");
    const interpreted = await imageApi("interpret_prompt", { prompt: source });
    const imagePrompt = String(interpreted && interpreted.image_prompt || "").trim();
    if (!interpreted || interpreted.ok !== true || imagePrompt.length < 40 || imagePrompt.length > 1400) {
      throw new Error("مدل فهم درخواست، طرح تصویری معتبر برنگرداند؛ برای جلوگیری از تولید تصویر بی‌ربط، ساخت تصویر متوقف شد.");
    }
    const requestedCount = Number(interpreted.requested_count) || getRequestedPanelCount(source);
    const panels = Array.isArray(interpreted.panels) ? interpreted.panels.map(function (panel) {
      return { title: String(panel && panel.title || "").trim(), image_prompt: String(panel && panel.image_prompt || "").trim() };
    }) : [];
    if (requestedCount >= 2 && panels.length !== requestedCount) throw new Error("مدل نتوانست دقیقاً " + requestedCount + " مرحله مستقل طراحی کند؛ تصویر با تعداد اشتباه ساخته نمی‌شود.");
    if (!requestedCount && panels.length) throw new Error("طرح تصویری تعداد مرحلهٔ مشخصی ندارد؛ ساخت تصویر متوقف شد.");
    if (panels.some(function (panel) { return !panel.title || panel.title.length > 80 || panel.image_prompt.length < 30 || panel.image_prompt.length > 500; })) {
      throw new Error("شرح یکی از مرحله‌های تصویر ناقص یا نامعتبر است.");
    }
    return { imagePrompt, panels, requestedCount };
  }

  async function prepareImagePrompt(originalPrompt) {
    const plan = await prepareImagePlan(originalPrompt);
    return plan.imagePrompt;
  }

  // Exact-count sequences are rendered as independent images and assembled
  // locally; ordinary prompts still use one direct free image request.
  window.CoraImageEngine = {
    generate: async function (promptText, width, height, onProgress) {
      const plan = await prepareImagePlan(promptText);
      return generateImagePlan(plan, width, height, onProgress);
    },
    composePanels: composePanelBlobs,
    getProviderStatus: function () {
      const now = Date.now();
      const ovhUntil = Number(localStorage.getItem("cora.ovh.sdxl.blockedUntil") || 0);
      const pollinationsUntil = Number(localStorage.getItem("cora.pollinations.blockedUntil") || 0);
      return {
        ovh: { available: ovhUntil <= now, retryAt: ovhUntil || null, lastError: localStorage.getItem("cora.ovh.sdxl.lastError") || null },
        pollinations: { available: pollinationsUntil <= now, retryAt: pollinationsUntil || null, lastError: localStorage.getItem("cora.pollinations.lastError") || null },
        primary: "Cloudflare Workers AI · FLUX.1 Schnell (when configured)",
        finalFallback: "AI Horde · anonymous free GPU (capacity dependent)"
      };
    }
  };
  window.CoraImagePromptCompiler = {
    compile: prepareImagePrompt,
    compilePlan: prepareImagePlan,
    getPanelCount: getRequestedPanelCount
  };

  let imageProgressTimer = null;
  let imageProgressStarted = 0;
  function imageProgress(title, percent, detail, etaSeconds, resetClock) {
    const node = $("coraImageStatus");
    if (!node) return;
    if (resetClock || !imageProgressStarted) imageProgressStarted = Date.now();
    const safe = escapeText(detail || "");
    const pct = Math.max(2, Math.min(99, Math.round(percent || 2)));
    node.innerHTML = "<section class='cora-image-progress' role='status' aria-live='polite'>" +
      "<div class='cora-image-progress-head'><strong>" + escapeText(title) + "</strong><b id='coraImagePercent'>" + pct + "%</b></div>" +
      "<div class='cora-image-progress-track'><i id='coraImageProgressFill' style='width:" + pct + "%'></i></div>" +
      "<p class='cora-image-progress-detail'>" + safe + "</p>" +
      "<div class='cora-image-progress-foot'><span id='coraImageElapsed'>زمان سپری‌شده: ۰ ثانیه</span><span id='coraImageEta'>" + (etaSeconds > 0 ? "زمان تقریبی باقی‌مانده: " + Math.ceil(etaSeconds) + " ثانیه" : "زمان باقی‌مانده: در حال محاسبه") + "</span></div></section>";
    if (imageProgressTimer) clearInterval(imageProgressTimer);
    const etaEnd = etaSeconds > 0 ? Date.now() + etaSeconds * 1000 : 0;
    imageProgressTimer = setInterval(function () {
      const elapsed = Math.floor((Date.now() - imageProgressStarted) / 1000);
      const e = $("coraImageElapsed"), left = $("coraImageEta");
      if (e) e.textContent = "زمان سپری‌شده: " + elapsed + " ثانیه";
      if (left && etaEnd) {
        const remaining = Math.max(0, Math.ceil((etaEnd - Date.now()) / 1000));
        left.textContent = remaining ? "زمان تقریبی باقی‌مانده: " + remaining + " ثانیه" : "زمان باقی‌مانده: پاسخ موتور در انتظار است";
      }
    }, 1000);
  }
  function finishImageProgress(message, failed) {
    if (imageProgressTimer) clearInterval(imageProgressTimer);
    imageProgressTimer = null;
    const node = $("coraImageStatus");
    if (node) node.innerHTML = "<div class='cora-image-progress-result " + (failed ? "is-error" : "is-done") + "'>" + escapeText(message) + "</div>";
    imageProgressStarted = 0;
  }

  async function waitForImageJob(id, progressBase, progressSpan, label) {
    const started = Date.now();
    let lastEta = 0;
    while (Date.now() - started < 300000) {
      await new Promise(function (resolve) { setTimeout(resolve, 2000); });
      const check = await imageApi("check", { id: id });
      if (check.faulted) throw new Error("درخواست توسط سرویس متوقف شد؛ تصویر قبلی حفظ شد.");
      if (check.done || Number(check.finished || 0) > 0) {
        const result = await imageApi("status", { id: id });
        if (result.images && result.images.length && result.images[0].url) return result.images[0];
        if (result.faulted) throw new Error("درخواست توسط سرویس متوقف شد.");
        throw new Error("سرویس تولید را کامل کرد اما تصویری برنگرداند.");
      }
      const eta = Number(check.wait_time);
      if (Number.isFinite(eta) && eta > 0) lastEta = eta;
      const elapsed = (Date.now() - started) / 1000;
      const queueProgress = lastEta > 0 ? Math.min(progressSpan * 0.82, progressSpan * 0.12 + progressSpan * 0.7 * Math.min(1, elapsed / lastEta)) : Math.min(progressSpan * 0.55, elapsed / 12);
      imageProgress(label || "در صف پردازشگرهای تصویر", (progressBase || 5) + queueProgress, lastEta > 0 ? "زمان صف اعلام‌شده از موتور: حدود " + Math.ceil(lastEta) + " ثانیه" : "در حال بررسی صف و تخصیص GPU", lastEta > 0 ? lastEta : 0);
    }
    throw new Error("درخواست بیش از پنج دقیقه در صف ماند.");
  }

  async function upscaleImageLocally(imageUrl, onProgress) {
    const sessionResult = await sb.auth.getSession();
    const session = sessionResult && sessionResult.data && sessionResult.data.session;
    if (!session || !session.access_token || !session.user || !session.user.id) throw new Error("نشست ورود برای ذخیره نسخه بزرگ‌نمایی‌شده معتبر نیست.");
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.src = imageUrl;
    if (typeof image.decode === "function") await image.decode();
    else await new Promise(function (resolve, reject) {
      image.onload = resolve;
      image.onerror = function () { reject(new Error("تصویر اصلی برای بزرگ‌نمایی محلی بارگذاری نشد.")); };
    });
    const sourceWidth = image.naturalWidth || image.width;
    const sourceHeight = image.naturalHeight || image.height;
    if (!sourceWidth || !sourceHeight) throw new Error("ابعاد تصویر اصلی معتبر نیست.");
    const scale = Math.min(4, 3072 / Math.max(sourceWidth, sourceHeight), Math.sqrt(7000000 / (sourceWidth * sourceHeight)));
    if (scale <= 1.01) return { url: imageUrl, width: sourceWidth, height: sourceHeight, scale: 1, skipped: true };
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("مرورگر امکان بزرگ‌نمایی محلی تصویر را فراهم نکرد.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);
    const blob = await new Promise(function (resolve) { canvas.toBlob(resolve, "image/webp", 0.92); });
    if (!blob || blob.size < 100) throw new Error("ساخت نسخه بزرگ‌نمایی‌شده ناموفق بود.");
    const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2);
    const path = "generated/" + session.user.id + "/local-upscale-" + id + ".webp";
    const storageUrl = SUPABASE_URL + "/storage/v1/object/cora-generated/" + path.split("/").map(encodeURIComponent).join("/");
    if (onProgress) onProgress("ذخیره نسخه بزرگ‌نمایی‌شده محلی…");
    const upload = await fetch(storageUrl, {
      method: "POST",
      headers: { "apikey": KEY, "Authorization": "Bearer " + session.access_token, "Content-Type": "image/webp" },
      body: blob,
      cache: "no-store",
      signal: AbortSignal.timeout(30000)
    });
    if (!upload.ok) {
      const detail = await upload.text().catch(function () { return ""; });
      throw new Error("ذخیره نسخه محلی ناموفق بود (HTTP " + upload.status + "). " + detail.slice(0, 160));
    }
    return {
      url: SUPABASE_URL + "/storage/v1/object/public/cora-generated/" + path.split("/").map(encodeURIComponent).join("/"),
      width, height, scale, skipped: false
    };
  }

  async function runImagePipeline(baseUrl, promptText, upscale, originalPrompt, provider) {
    const sourceProvider = String(provider || "CORA Free Image Engine");
    let finalUrl = baseUrl;
    let localUpscale = null;
    let upscaleNotice = "";
    if (upscale) {
      try {
        imageProgress("بزرگ‌نمایی محلی", 88, "افزایش اندازه با درون‌یابی باکیفیت مرورگر؛ بدون مصرف اعتبار یا سرویس AI.", 0);
        localUpscale = await upscaleImageLocally(baseUrl, function (detail) {
          imageProgress("بزرگ‌نمایی محلی", 94, detail, 0);
        });
        finalUrl = localUpscale.url;
        if (localUpscale.skipped) upscaleNotice = " تصویر از قبل به‌اندازه کافی بزرگ بود؛ نسخه اصلی حفظ شد.";
      } catch (error) {
        upscaleNotice = " بزرگ‌نمایی محلی انجام نشد؛ تصویر اصلی حفظ شد. " + (error.message || "");
      }
    }
    const history = JSON.parse(localStorage.getItem("cora.image.history") || "[]");
    const added = [{
      url: finalUrl,
      original_url: baseUrl,
      prompt: originalPrompt || promptText,
      resolution: localUpscale && !localUpscale.skipped ? localUpscale.width + "×" + localUpscale.height + " · local resize ×" + localUpscale.scale.toFixed(2) : "خروجی اصلی " + sourceProvider,
      provider: localUpscale && !localUpscale.skipped ? sourceProvider + " + local resample" : sourceProvider,
      created_at: new Date().toISOString()
    }];
    localStorage.setItem("cora.image.history", JSON.stringify(added.concat(history).slice(0, 20)));
    controlNotice = (localUpscale && !localUpscale.skipped
      ? "تصویر آماده شد؛ بزرگ‌نمایی محلی تا " + localUpscale.width + "×" + localUpscale.height + " انجام شد. این روش جزئیات جدید AI تولید نمی‌کند."
      : "تصویر آماده شد؛ خروجی اصلی رایگان حفظ شد.") + upscaleNotice;
    renderControl();
    finishImageProgress(controlNotice, false);
  }

  async function loadControlDashboard() {
    controlError = "";
    controlNotice = "";
    renderControl();
    try {
      controlData = await coreCall("dashboard");
      renderControl();
    } catch (error) {
      controlError = error.message || "دریافت وضعیت هسته ناموفق بود.";
      controlData = null;
      renderControl();
    }
  }

  async function refreshControl(message) {
    controlNotice = message || "";
    controlError = "";
    try {
      controlData = await coreCall("dashboard");
      renderControl();
    } catch (error) {
      controlError = error.message || "به‌روزرسانی ناموفق بود.";
      renderControl();
    }
  }

  function parseJsonInput(value, label) {
    if (!String(value || "").trim()) return {};
    try {
      const parsed = JSON.parse(value);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      return parsed;
    } catch (_) {
      throw new Error("قالب JSON در بخش «" + label + "» معتبر نیست.");
    }
  }

  async function submitControlForm(event) {
    const form = event.target.closest("form[data-form]");
    if (!form) return;
    event.preventDefault();
    const type = form.dataset.form;
    const data = Object.fromEntries(new FormData(form).entries());
    const submit = form.querySelector("button[type='submit']");
    if (submit) submit.disabled = true;
    controlError = "";
    controlNotice = "";
    try {
      if (type === "cloudflare-workers-ai") {
        const accountId = String(data.cloudflare_account_id || "").trim();
        const token = String(data.cloudflare_api_token || "").trim();
        if (!/^[a-f0-9]{32}$/i.test(accountId)) throw new Error("Cloudflare Account ID باید دقیقاً ۳۲ کاراکتر هگزادسیمال باشد.");
        if (token.length < 20 || !Array.from(token).every(ch => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) <= 126)) throw new Error("Cloudflare API Token معتبر نیست؛ فقط توکن ASCII را وارد کن.");
        const exists = (controlData && Array.isArray(controlData.api_connectors) ? controlData.api_connectors : [])
          .some(function (item) { return item.connector_code === "cloudflare_workers_ai"; });
        const payload = {
          connector_code: "cloudflare_workers_ai",
          display_name: "Cloudflare Workers AI · Image Generation",
          base_url: "https://api.cloudflare.com/client/v4",
          api_key: token,
          configuration: { account_id: accountId, model: "@cf/black-forest-labs/flux-1-schnell" }
        };
        if (exists) await coreCall("api_connector_update", payload);
        else await coreCall("api_connector_create", payload);
        await refreshControl("اتصال امن Cloudflare ثبت شد؛ موتور FLUX.1 Schnell در تولید خودکار اولویت دارد.");
      } else if (type === "cloudflare-tool") {
        const toolName = String(data.name || "");
        const args = parseJsonInput(data.arguments, "ورودی ابزار MCP");
        let approved = false;
        if (toolName === "execute") {
          approved = window.confirm("این ابزار می‌تواند API حساب Cloudflare را اجرا و منابع را تغییر دهد. فقط در صورت بررسی کد و تأیید صریح ادامه بده. اجرا شود؟");
          if (!approved) return;
        }
        const result = await cloudflareMcpCall({ action: "tool_call", name: toolName, arguments: args, human_approved: approved });
        controlNotice = "پاسخ ابزار Cloudflare MCP دریافت شد.";
        renderControl();
        return;
      } else if (type === "image") {
        if (imageGenerationBusy) throw new Error("درخواست تصویر قبلی هنوز در حال اجراست.");
        imageGenerationBusy = true;
        const commandText = String(data.command || "").trim();
        const promptDescription = String(data.prompt || "").trim();
        if (!promptDescription) throw new Error("موضوع تصویر را در بخش Prompt وارد کن.");
        const originalPrompt = [commandText ? "COMMAND:\n" + commandText : "", "IMAGE PROMPT:\n" + promptDescription].filter(Boolean).join("\n\n");
        imageProgress("فهم معنای درخواست", 8, "مدل زبانی سوژه، کنش، تعداد، محیط و ترکیب‌بندی را از متن استخراج می‌کند.", 0, true);
        const plan = await prepareImagePlan(originalPrompt);
        const promptText = plan.imagePrompt;
        imageProgress("طراحی صحنه", 22, plan.panels.length ? "طرح دقیق " + plan.panels.length + " مرحله تأیید شد؛ هر مرحله جداگانه ساخته و سپس ترکیب می‌شود." : "معنای درخواست به دستور تصویری دقیق تبدیل شد؛ اکنون تولید تصویر پایه آغاز می‌شود.", plan.panels.length ? plan.panels.length * 66 : 0);
        const selected = String(data.size || "1k");
        const upscale = selected === "4k";
        const outputCount = Math.max(1, Math.min(4, Number(data.count) || 1));
        const selectedEngine = String(data.engine || "auto");
        const requestedWidth = 768;
        const requestedHeight = getRequestedPanelCount(originalPrompt) >= 5 ? 576 : 768;
        for (let outputIndex = 0; outputIndex < outputCount; outputIndex++) {
          imageProgress("تولید تصویر " + (outputIndex + 1) + " از " + outputCount, 42 + Math.round(outputIndex / outputCount * 42),
            outputCount > 1 ? "ساخت خروجی مستقل " + (outputIndex + 1) + " از " + outputCount + " با انتخاب خودکار موتور رایگان…" : "در حال ساخت تصویر با موتورهای رایگان فعال…", 0, outputIndex === 0);
          let generated;
          try {
            generated = await generateImagePlan(plan, requestedWidth, requestedHeight, function (detail) {
              imageProgress(outputCount > 1 ? "تصویر " + (outputIndex + 1) + " از " + outputCount : "تولید تصویر رایگان", 48, detail, 0);
            }, selectedEngine);
          } catch (directError) {
            if (directError && (directError.code === "IMAGE_STORAGE_FAILED" || directError.code === "PANEL_SEQUENCE_FAILED" || directError.code === "FREE_IMAGE_POOL_EXHAUSTED" || directError.code === "SELECTED_IMAGE_ENGINE_UNAVAILABLE" || plan.panels.length || selectedEngine !== "auto")) throw directError;
            const queued = await imageApi("submit", { prompt: promptText, width: requestedWidth, height: requestedHeight, upscale: false });
            const baseImage = await waitForImageJob(queued.id, 5, 15, "تولید تصویر پایه");
            generated = { url: baseImage.url, provider: baseImage.provider };
          }
          await runImagePipeline(generated.url, promptText, upscale, originalPrompt, generated.provider);
        }
        if (outputCount > 1) finishImageProgress(outputCount + " تصویر با موفقیت تولید و به گالری اضافه شد.", false);
        return;
      } else if (type === "provider") {
        data.priority = Number(data.priority || 100);
        data.query_params = parseJsonInput(data.query_params, "Query parameters");
        data.body_overrides = parseJsonInput(data.body_overrides, "Body overrides");
        data.request_template = parseJsonInput(data.request_template, "Request template");
        data.custom_headers = JSON.stringify(parseJsonInput(data.custom_headers, "Custom headers"));
        if (data.api_format === "custom-json" && Object.keys(data.request_template).length === 0) {
          throw new Error("برای Custom JSON باید Request template را وارد کنی.");
        }
        await coreCall("provider_create", data);
        await refreshControl("ارائه‌دهنده ثبت شد؛ کلید در Vault ذخیره می‌شود.");
      } else if (type === "agent") {
        await coreCall("agent_create", data);
        await refreshControl("عامل جدید ساخته شد.");
      } else if (type === "memory") {
        data.tags = String(data.tags || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
        await coreCall("memory_create", data);
        await refreshControl("حافظه ثبت شد و تا تأیید مالک در وضعیت Pending می‌ماند.");
      } else if (type === "task") {
        data.priority = Number(data.priority || 3);
        data.requires_human_approval = true;
        await coreCall("task_create", data);
        await refreshControl("وظیفه ثبت شد؛ ابتدا باید در بخش تأییدها تصویب شود.");
      } else if (type === "browserless") {
        const token = String(data.browserless_token || "").trim();
        if (token.length < 12) throw new Error("کلید Browserless معتبر به نظر نمی‌رسد.");
        const exists = (controlData && Array.isArray(controlData.api_connectors) ? controlData.api_connectors : [])
          .some(function (item) { return item.connector_code === "browserless"; });
        if (exists) {
          await coreCall("api_connector_update", { connector_code: "browserless", api_key: token, enabled: true });
        } else {
          await coreCall("api_connector_create", {
            connector_code: "browserless",
            display_name: "Browserless Cloud Browser",
            base_url: "https://production-sfo.browserless.io",
            api_key: token,
            configuration: { method: "POST", path: "/function", timeout_ms: 45000, body_type: "json" }
          });
        }
        const status = await imageApi("browser_status");
        await refreshControl(status && status.configured
          ? "مرورگر ابری Browserless متصل و کلید آن در Vault ذخیره شد."
          : "کلید ثبت شد، اما وضعیت اتصال هنوز تأیید نشده است.");
      } else if (type === "connector") {
        data.configuration = parseJsonInput(data.configuration, "تنظیمات اتصال");
        await coreCall("api_connector_create", data);
        await refreshControl("اتصال API ثبت شد و کلید آن در Vault ذخیره می‌شود.");
      }
    } catch (error) {
      controlError = error.message || "ثبت اطلاعات ناموفق بود.";
      renderControl();
    } finally {
      if (type === "image") { imageGenerationBusy = false; if (imageProgressTimer) { clearInterval(imageProgressTimer); imageProgressTimer = null; } }
      if (submit) submit.disabled = false;
    }
  }

  async function clickControlAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    const id = button.dataset.id;
    const code = button.dataset.code;
    button.disabled = true;
    controlError = "";
    controlNotice = "";
    try {
      if (action === "cloudflare-status") {
        const result = await cloudflareMcpCall({ action: "status" });
        controlNotice = result.configured ? "تنظیمات سمت سرور حاضر است؛ handshake واقعی هنوز با دریافت ابزارها سنجیده می‌شود." : "تنظیمات Cloudflare کامل نیست.";
        renderControl();
      } else if (action === "cloudflare-tools") {
        const result = await cloudflareMcpCall({ action: "tools_list" });
        controlNotice = "فهرست ابزارهای MCP دریافت شد.";
        renderControl();
      } else if (action === "cloudflare-whoami") {
        const result = await cloudflareMcpCall({ action: "tool_call", name: "whoami", arguments: {} });
        controlNotice = "هویت اتصال Cloudflare پاسخ داد.";
        renderControl();
      } else if (action === "provider-toggle") {
        await coreCall("provider_update", { provider_code: code, is_enabled: button.dataset.enabled !== "true" });
        await refreshControl("وضعیت ارائه‌دهنده تغییر کرد.");
      } else if (action === "agent-toggle") {
        const status = button.dataset.status === "active" ? "inactive" : "active";
        await coreCall("agent_update", { id: id, status: status });
        await refreshControl("وضعیت عامل تغییر کرد.");
      } else if (action === "approval-approve" || action === "approval-reject") {
        await coreCall("approval_decide", { id: id, decision: action === "approval-approve" ? "approved" : "rejected" });
        await refreshControl(action === "approval-approve" ? "درخواست تأیید شد؛ اجرای وظیفه هنوز جداگانه انجام می‌شود." : "درخواست رد شد.");
      } else if (action === "memory-approve" || action === "memory-reject") {
        await coreCall("memory_decide", { id: id, decision: action === "memory-approve" ? "approved" : "rejected" });
        await refreshControl(action === "memory-approve" ? "حافظه تأیید شد." : "حافظه رد شد.");
      } else if (action === "task-execute") {
        if (!window.confirm("این عامل اکنون اجرا شود؟ این اقدام پس از تأیید انسانی انجام می‌شود.")) return;
        const result = await coreCall("task_execute", { id: id });
        if (result.output && result.output.answer) addMessage(result.output.answer, "assistant");
        await refreshControl("اجرای عامل پایان یافت: " + (result.status || "completed"));
      } else if (action === "task-cancel") {
        if (!window.confirm("این وظیفه لغو شود؟")) return;
        await coreCall("task_update", { id: id, status: "cancelled" });
        await refreshControl("وظیفه لغو شد.");
      } else if (action === "connector-toggle") {
        await coreCall("api_connector_update", { connector_code: code, enabled: button.dataset.enabled !== "true" });
        await refreshControl("وضعیت اتصال API تغییر کرد.");
      } else if (action === "connector-test") {
        if (!window.confirm("این تست یک درخواست واقعی به API خارجی می‌فرستد. ادامه می‌دهی؟")) return;
        const connector = (controlData.api_connectors || []).find(function (item) { return item.connector_code === code; });
        const path = window.prompt("مسیر API برای تست (خالی = مسیر پیش‌فرض)", connector && connector.configuration && connector.configuration.path || "");
        if (path === null) return;
        const result = await coreCall("api_connector_test", { connector_code: code, path: path });
        await refreshControl(result.ok ? "تست API موفق بود." : "پاسخ API خطا داشت: " + result.status);
      }
    } catch (error) {
      controlError = error.message || "اجرای عملیات ناموفق بود.";
      renderControl();
    } finally {
      button.disabled = false;
    }
  }


  sb.auth.onAuthStateChange(function (event, session) {
    if (event === "SIGNED_OUT" || !session) leaveApp();
    else if (session) enterApp(session);
  });
  sb.auth.getSession().then((result) => {
    if (result && result.data && result.data.session) enterApp(result.data.session);
  }).catch((error) => {
    $("loginerr").textContent = error.message || "بازیابی نشست ناموفق بود.";
  });
  setVoiceEnabled(voiceEnabled);
  setCoraState("آماده‌ام", "ready");
})();
