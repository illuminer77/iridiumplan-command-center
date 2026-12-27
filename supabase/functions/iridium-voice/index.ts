import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "Content-Type, Content-Length",
  "Cache-Control": "no-store",
};
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  try {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return json({ error: "AUTH_REQUIRED" }, 401);

    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "INVALID_BODY" }, 400);
      body = parsed;
    } catch { return json({ error: "INVALID_JSON" }, 400); }

    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !serviceKey) return json({ error: "SERVER_CONFIG_MISSING" }, 500);

    const token = authorization.slice(7).trim();
    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    // Validate the session and load the connector in parallel.
    const [authResult, connectorResult] = await Promise.all([
      userClient.auth.getUser(token),
      service.from("api_connectors").select("connector_code,enabled,status")
        .eq("connector_code", "soniox_tts").maybeSingle(),
    ]);
    const auth = authResult.data;
    if (authResult.error || !auth.user) return json({ error: "SESSION_INVALID" }, 401);
    if (connectorResult.error) return json({ error: "CONNECTOR_LOOKUP_FAILED", message: connectorResult.error.message }, 503);
    const connector = connectorResult.data;

    if (body.action === "status") {
      const { data: profile, error } = await userClient.from("user_profiles")
        .select("account_role,is_active").eq("user_id", auth.user.id).maybeSingle();
      if (error) return json({ error: "PROFILE_LOOKUP_FAILED" }, 500);
      const owner = profile?.account_role === "owner" && profile?.is_active === true;
      if (!owner) return json({ error: "OWNER_ACCESS_REQUIRED" }, 403);
      return json({ ok: true, configured: Boolean(connector?.enabled && connector.status === "ready"), provider: "Soniox TTS", language: "fa" });
    }

    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 700) return json({ error: "TEXT_REQUIRED", message: "Text must contain 1–700 characters." }, 400);
    if (!connector?.enabled || connector.status !== "ready") return json({ error: "VOICE_NOT_CONFIGURED", message: "Persian voice provider credentials are not configured." }, 503);

    // Owner verification and Vault secret retrieval do not depend on one another.
    const [profileResult, secretResult] = await Promise.all([
      userClient.from("user_profiles").select("account_role,is_active")
        .eq("user_id", auth.user.id).maybeSingle(),
      service.rpc("iridium_read_api_connector_secret", { p_connector_code: "soniox_tts" }),
    ]);
    if (profileResult.error) return json({ error: "PROFILE_LOOKUP_FAILED" }, 500);
    const profile = profileResult.data;
    if (profile?.account_role !== "owner" || profile?.is_active !== true) return json({ error: "OWNER_ACCESS_REQUIRED" }, 403);
    if (secretResult.error || typeof secretResult.data !== "string" || !secretResult.data.trim()) {
      return json({ error: "VOICE_SECRET_UNAVAILABLE", message: secretResult.error?.message || "The Soniox credential is empty in Vault." }, 503);
    }

    const language = typeof body.language === "string" && /^[a-z]{2,3}(-[A-Z]{2})?$/.test(body.language) ? body.language : "fa";
    const voice = typeof body.voice === "string" && body.voice.length <= 80 ? body.voice : "Adrian";
    const speed = typeof body.speed === "number" ? Math.min(1.3, Math.max(0.7, body.speed)) : 1.08;
    let upstream: Response;
    try {
      upstream = await fetch("https://tts-rt.soniox.com/tts", {
        method: "POST",
        headers: { "Authorization": "Bearer " + secretResult.data, "Content-Type": "application/json", "Accept": "audio/mpeg" },
        body: JSON.stringify({ model: "tts-rt-v2", language, voice, audio_format: "mp3", text, speed }),
        signal: AbortSignal.timeout(45000),
      });
    } catch (error) {
      return json({ error: "VOICE_PROVIDER_UNREACHABLE", message: String(error) }, 502);
    }
    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => "");
      return json({ error: "VOICE_PROVIDER_ERROR", message: detail.slice(0, 500) || "Soniox rejected the request.", provider_status: upstream.status }, 502);
    }
    const contentType = upstream.headers.get("content-type") || "audio/mpeg";
    if (!contentType.toLowerCase().includes("audio") && !contentType.toLowerCase().includes("octet-stream")) {
      return json({ error: "INVALID_AUDIO_CONTENT_TYPE", message: contentType }, 502);
    }
    const length = Number(upstream.headers.get("content-length") || 0);
    if (length > 12_000_000) return json({ error: "INVALID_AUDIO_RESPONSE", message: "Soniox returned an oversized audio payload." }, 502);
    if (!upstream.body) return json({ error: "AUDIO_READ_FAILED", message: "Soniox returned no audio stream." }, 502);
    return new Response(upstream.body, {
      status: 200,
      headers: { ...cors, "Content-Type": contentType, ...(length ? { "Content-Length": String(length) } : {}), "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    console.error("[iridium-voice] unhandled error", error instanceof Error ? error.stack || error.message : String(error));
    return json({ error: "VOICE_INTERNAL_ERROR", message: error instanceof Error ? error.message : String(error) }, 500);
  }
});