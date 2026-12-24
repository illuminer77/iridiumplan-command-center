/* IRIDIUMPLAN Cora application controller. */
(function () {
  "use strict";

  const SUPABASE_URL = "https://qvxlodifxnxzapyzmijh.supabase.co";
  const KEY = "sb_publishable_iJBuaGXE6YZNdEX8zkqVgQ_v0uCqN7_";
  const CORE = SUPABASE_URL + "/functions/v1/iridium-core";
  const sb = window.supabase.createClient(SUPABASE_URL, KEY);
  const $ = (id) => document.getElementById(id);
  const auth = $("auth"), app = $("app"), login = $("login");
  const messages = $("messages"), prompt = $("prompt");
  let activeSession = null, conversationId = null, voiceEnabled = localStorage.getItem("cora.voice") !== "false";
  let recognition = null, speakingTimer = 0, ephemeralApiKey = "";
  let activeUtterance = null;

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
      signal: AbortSignal.timeout(25000)
    });
    const raw = await response.text();
    let payload = {};
    try { payload = raw ? JSON.parse(raw) : {}; }
    catch (_) { throw new Error("پاسخ هسته مرکزی قابل‌خواندن نیست (HTTP " + response.status + ")."); }
    if (!response.ok) throw new Error(payload.message || payload.detail || payload.error || "خطای هسته مرکزی (" + response.status + ").");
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
        throw new Error(errorBody.message || errorBody.error || "خطای ارسال پیام (" + response.status + ").");
      }
      if (!contentType.includes("text/event-stream")) {
        const payload = await response.json().catch(() => ({}));
        state.answer = payload.answer || payload.reply || payload.response || payload.content || payload.message || "";
        state.conversationId = payload.conversation_id || state.conversationId;
        pending.textContent = state.answer || "پاسخ دریافت شد.";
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

  function stopSpeech() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (speakingTimer) window.clearInterval(speakingTimer);
    speakingTimer = 0;
    activeUtterance = null;
    if (window.CoraFace) window.CoraFace.setVoiceLevel(0);
  }

  function queueSpeechUnit(text) {
    if (!voiceEnabled || !text || !("speechSynthesis" in window) || !window.SpeechSynthesisUtterance) return false;
    const utterance = new SpeechSynthesisUtterance(text.slice(0, 1200));
    utterance.lang = "fa-IR";
    utterance.rate = 0.96;
    utterance.pitch = 1.0;
    activeUtterance = utterance;
    utterance.onstart = function () {
      setCoraState("در حال صحبت", "speaking");
      if (!speakingTimer) {
        speakingTimer = window.setInterval(function () {
          if (window.CoraFace) window.CoraFace.setVoiceLevel(0.12 + Math.random() * 0.48);
        }, 90);
      }
    };
    utterance.onend = utterance.onerror = function () {
      if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
        if (speakingTimer) window.clearInterval(speakingTimer);
        speakingTimer = 0;
        if (window.CoraFace) window.CoraFace.setVoiceLevel(0);
        setCoraState("آماده‌ام", "ready");
        activeUtterance = null;
      }
    };
    window.speechSynthesis.speak(utterance);
    return true;
  }

  function collectSpeechFromStream(state, token) {
    if (!voiceEnabled || !("speechSynthesis" in window)) return;
    state.speechRemainder += token;
    let match;
    const sentence = /^([\\s\\S]*?[.!?؟؛…]+(?:\\s+|$))/;
    while ((match = state.speechRemainder.match(sentence))) {
      const unit = match[1].trim();
      state.speechRemainder = state.speechRemainder.slice(match[1].length);
      if (unit && queueSpeechUnit(unit)) state.speechQueued = true;
    }
    if (state.speechRemainder.length > 130) {
      let cut = state.speechRemainder.lastIndexOf(" ", 130);
      if (cut < 60) cut = 130;
      const unit = state.speechRemainder.slice(0, cut).trim();
      state.speechRemainder = state.speechRemainder.slice(cut).trimStart();
      if (unit && queueSpeechUnit(unit)) state.speechQueued = true;
    }
  }

  function flushStreamSpeech(state) {
    const unit = state.speechRemainder.trim();
    state.speechRemainder = "";
    if (unit && queueSpeechUnit(unit)) state.speechQueued = true;
  }

  function speak(text) {
    stopSpeech();
    if (!voiceEnabled || !("speechSynthesis" in window) || !text) {
      setCoraState("آماده‌ام", "ready");
      return;
    }
    queueSpeechUnit(text);
  }

  async function sendMessage(event) {
    if (event) event.preventDefault();
    const text = prompt.value.trim();
    if (!text || $("sendButton").disabled) return;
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
    $("voiceEnabled").checked = voiceEnabled;
    if (!voiceEnabled) stopSpeech();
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
    };
    recognition.onend = function () {
      recognition = null;
      $("micButton").classList.remove("active");
      prompt.focus();
    };
    try {
      recognition.start();
      $("micButton").classList.add("active");
      $("chatStatus").textContent = "در حال شنیدن…";
    } catch (error) {
      recognition = null;
      $("chatStatus").textContent = error.message;
    }
  }

  function openSettings() {
    $("settingsDrawer").hidden = false;
    $("voiceEnabled").checked = voiceEnabled;
    $("providerUrl").value = localStorage.getItem("cora.provider.url") || "";
    $("providerModel").value = localStorage.getItem("cora.provider.model") || "";
    $("providerKey").value = "";
    $("settingsStatus").textContent = "";
    $("providerKey").placeholder = ephemeralApiKey ? "کلید در حافظه موقت موجود است" : "کلید را وارد کن";
  }

  function closeSettings() {
    $("settingsDrawer").hidden = true;
  }

  function saveProviderProfile() {
    localStorage.setItem("cora.provider.url", $("providerUrl").value.trim());
    localStorage.setItem("cora.provider.model", $("providerModel").value.trim());
    ephemeralApiKey = $("providerKey").value.trim() || ephemeralApiKey;
    $("providerKey").value = "";
    $("settingsStatus").textContent = "پروفایل محلی ذخیره شد؛ اتصال مستقیم هنوز از مسیر Core فعال نشده است.";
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
      if (window.CoraFace) window.CoraFace.mount(document.querySelector(".portrait-stage"));
    });
    try {
      await coreCall("dashboard");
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
    if (window.CoraFace) window.CoraFace.destroy();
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
  $("voiceButton").addEventListener("click", function () { setVoiceEnabled(!voiceEnabled); });
  $("settingsButton").addEventListener("click", openSettings);
  $("closeSettings").addEventListener("click", closeSettings);
  document.querySelectorAll("[data-close-settings]").forEach((node) => node.addEventListener("click", closeSettings));
  $("voiceEnabled").addEventListener("change", function () { setVoiceEnabled(this.checked); });
  $("saveProvider").addEventListener("click", saveProviderProfile);
  prompt.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("composer").requestSubmit();
    }
  });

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
