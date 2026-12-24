import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const clean = (v: unknown, max = 5000) => typeof v === "string" ? v.trim().slice(0, max) : "";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return json({ error: "AUTH_REQUIRED" }, 401);
    let body: Record<string, unknown>;
    try {
      const value = await req.json();
      if (!isObject(value)) return json({ error: "INVALID_BODY" }, 400);
      body = value;
    } catch { return json({ error: "INVALID_JSON" }, 400); }

    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !serviceKey) return json({ error: "SERVER_CONFIG_MISSING" }, 500);

    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const token = authorization.slice(7).trim();
    const { data: auth, error: authError } = await userClient.auth.getUser(token);
    if (authError || !auth.user) return json({ error: "SESSION_INVALID" }, 401);

    const { data: profile, error: profileError } = await service.from("user_profiles")
      .select("account_role,is_active").eq("user_id", auth.user.id).maybeSingle();
    if (profileError || profile?.account_role !== "owner" || profile.is_active !== true) {
      return json({ error: "OWNER_ACCESS_REQUIRED" }, 403);
    }

    const ownerId = auth.user.id;
    const action = clean(body.action, 60);
    const now = new Date().toISOString();
    const audit = async (verb: string, entity: string, entityId: string | null, details: Record<string, unknown> = {}) => {
      const { error } = await service.from("iridium_system_audit_events").insert({
        owner_id: ownerId, actor_id: ownerId, actor_type: "owner",
        action: verb, entity_type: entity, entity_id: entityId, details,
      });
      if (error) console.error("[iridium-ecosystem] audit write failed", error.message);
    };

    if (action === "dashboard") {
      const [projects, agents, agentMemory, account, transactions, auditEvents, providers] = await Promise.all([
        service.from("iridium_projects").select("id,name,description,status,objectives,created_at,updated_at").eq("owner_id", ownerId).order("updated_at", { ascending: false }).limit(100),
        service.from("ai_agents").select("id,agent_name,agent_code,role,specialization,model_provider,model_name,status,access_level").order("created_at", { ascending: true }).limit(100),
        service.from("iridium_agent_memory").select("id,agent_code,title,content,category,visibility,created_at").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(50),
        service.from("ird77_accounts").select("balance,lifetime_earned,lifetime_spent").eq("owner_id", ownerId).maybeSingle(),
        service.from("ird77_transactions").select("id,direction,amount,reason,created_at").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(30),
        service.from("iridium_system_audit_events").select("id,action,entity_type,details,created_at").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(40),
        service.from("model_providers").select("provider_code,display_name,base_url,priority,is_enabled,status,config").order("priority", { ascending: true }).limit(100),
      ]);
      for (const result of [projects, agents, agentMemory, account, transactions, auditEvents, providers]) {
        if (result.error) return json({ error: "DASHBOARD_LOAD_FAILED", detail: result.error.message }, 500);
      }
      const acct = account.data ?? { balance: 0, lifetime_earned: 0, lifetime_spent: 0 };
      return json({
        ok: true, projects: projects.data ?? [], agents: agents.data ?? [],
        agent_memory: agentMemory.data ?? [], account: acct,
        transactions: transactions.data ?? [], audit: auditEvents.data ?? [],
        providers: (providers.data ?? []).map((p: any) => ({
          provider_code: p.provider_code, display_name: p.display_name, base_url: p.base_url,
          priority: p.priority, is_enabled: p.is_enabled, status: p.status,
          config: {
            default_model: p.config?.default_model ?? null,
            api_format: p.config?.api_format ?? null,
            endpoint_path: p.config?.endpoint_path ?? null,
            http_method: p.config?.http_method ?? null,
            response_type: p.config?.response_type ?? null,
          },
        })),
      });
    }

    if (action === "project_create") {
      const name = clean(body.name, 120), description = clean(body.description, 4000);
      if (!name) return json({ error: "PROJECT_NAME_REQUIRED" }, 400);
      const objectives = Array.isArray(body.objectives) ? body.objectives.filter(x => typeof x === "string").slice(0, 30) : [];
      const result = await service.from("iridium_projects").insert({
        owner_id: ownerId, name, description, objectives, metadata: isObject(body.metadata) ? body.metadata : {},
      }).select("id,name,description,status,objectives,created_at,updated_at").single();
      if (result.error) return json({ error: "PROJECT_CREATE_FAILED", detail: result.error.message }, 400);
      await audit("project.created", "project", result.data.id, { name });
      return json({ ok: true, project: result.data });
    }

    if (action === "project_update") {
      const id = clean(body.id, 80), patch: Record<string, unknown> = { updated_at: now };
      if (!id) return json({ error: "PROJECT_ID_REQUIRED" }, 400);
      if (body.name !== undefined) { const name = clean(body.name, 120); if (!name) return json({ error: "PROJECT_NAME_REQUIRED" }, 400); patch.name = name; }
      if (body.description !== undefined) patch.description = clean(body.description, 4000);
      if (body.status !== undefined) {
        const status = clean(body.status, 20);
        if (!["active", "paused", "completed", "archived"].includes(status)) return json({ error: "INVALID_PROJECT_STATUS" }, 400);
        patch.status = status;
      }
      if (body.objectives !== undefined) {
        if (!Array.isArray(body.objectives)) return json({ error: "INVALID_OBJECTIVES" }, 400);
        patch.objectives = body.objectives.filter(x => typeof x === "string").slice(0, 30);
      }
      const result = await service.from("iridium_projects").update(patch).eq("id", id).eq("owner_id", ownerId)
        .select("id,name,description,status,objectives,created_at,updated_at").single();
      if (result.error) return json({ error: "PROJECT_UPDATE_FAILED", detail: result.error.message }, 400);
      await audit("project.updated", "project", id, patch);
      return json({ ok: true, project: result.data });
    }

    if (action === "project_memory_list" || action === "project_memory_create") {
      const projectId = clean(body.project_id, 80);
      if (!projectId) return json({ error: "PROJECT_ID_REQUIRED" }, 400);
      const project = await service.from("iridium_projects").select("id").eq("id", projectId).eq("owner_id", ownerId).maybeSingle();
      if (project.error || !project.data) return json({ error: "PROJECT_NOT_FOUND" }, 404);
      if (action === "project_memory_list") {
        const result = await service.from("iridium_project_memory").select("id,title,content,category,verified,source,tags,created_at")
          .eq("owner_id", ownerId).eq("project_id", projectId).order("created_at", { ascending: false }).limit(100);
        if (result.error) return json({ error: "PROJECT_MEMORY_LOAD_FAILED" }, 500);
        return json({ ok: true, memory: result.data ?? [] });
      }
      const title = clean(body.title, 200), content = clean(body.content, 20000);
      if (!title || !content) return json({ error: "MEMORY_TITLE_AND_CONTENT_REQUIRED" }, 400);
      const result = await service.from("iridium_project_memory").insert({
        owner_id: ownerId, project_id: projectId, title, content,
        category: clean(body.category, 80) || "general",
        verified: body.verified === true, source: "owner",
        tags: Array.isArray(body.tags) ? body.tags.filter(x => typeof x === "string").slice(0, 20) : [],
      }).select("id,title,category,verified,created_at").single();
      if (result.error) return json({ error: "PROJECT_MEMORY_CREATE_FAILED", detail: result.error.message }, 400);
      await audit("project_memory.created", "project_memory", result.data.id, { project_id: projectId, title });
      return json({ ok: true, memory: result.data });
    }

    if (action === "agent_memory_create") {
      const title = clean(body.title, 200), content = clean(body.content, 20000);
      const agentCode = clean(body.agent_code, 80) || "cora";
      const agentId = clean(body.agent_id, 80) || null;
      if (!title || !content) return json({ error: "MEMORY_TITLE_AND_CONTENT_REQUIRED" }, 400);
      if (agentId) {
        const agent = await service.from("ai_agents").select("id,agent_code").eq("id", agentId).maybeSingle();
        if (agent.error || !agent.data || agent.data.agent_code !== agentCode) {
          return json({ error: "AGENT_NOT_FOUND", message: "The selected agent does not match this memory owner." }, 404);
        }
      }
      const result = await service.from("iridium_agent_memory").insert({
        owner_id: ownerId, agent_code: agentCode,
        agent_id: agentId,
        title, content, category: clean(body.category, 80) || "general",
        visibility: body.visibility === "shared" ? "shared" : "private", source: "owner",
      }).select("id,agent_code,title,category,visibility,created_at").single();
      if (result.error) return json({ error: "AGENT_MEMORY_CREATE_FAILED", detail: result.error.message }, 400);
      await audit("agent_memory.created", "agent_memory", result.data.id, { agent_code: agentCode, visibility: result.data.visibility });
      return json({ ok: true, memory: result.data });
    }

    if (action === "ird77_adjust") {
      const amount = Number(body.amount), direction = clean(body.direction, 10);
      const reason = clean(body.reason, 500), key = clean(body.idempotency_key, 120);
      if (!Number.isSafeInteger(amount) || amount <= 0 || !["credit", "debit"].includes(direction) || !reason || !key) {
        return json({ error: "INVALID_IRD77_TRANSACTION" }, 400);
      }
      const result = await service.rpc("iridium_ird77_apply_transaction", {
        p_owner_id: ownerId, p_amount: amount, p_direction: direction, p_reason: reason,
        p_idempotency_key: key, p_created_by: ownerId,
        p_reference_type: clean(body.reference_type, 80) || null,
        p_reference_id: clean(body.reference_id, 80) || null,
        p_metadata: isObject(body.metadata) ? body.metadata : {},
      });
      if (result.error) return json({ error: "IRD77_TRANSACTION_FAILED", detail: result.error.message }, 400);
      await audit("ird77.transaction", "ird77_transaction", result.data?.transaction?.id ?? null, {
        amount, direction, reason, duplicate: result.data?.duplicate === true,
      });
      return json({ ok: true, result: result.data });
    }

    if (action === "audit_list") {
      const result = await service.from("iridium_system_audit_events")
        .select("id,action,entity_type,entity_id,details,created_at")
        .eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(100);
      if (result.error) return json({ error: "AUDIT_LOAD_FAILED" }, 500);
      return json({ ok: true, audit: result.data ?? [] });
    }

    return json({ error: "UNKNOWN_ACTION", allowed_actions: [
      "dashboard", "project_create", "project_update", "project_memory_list",
      "project_memory_create", "agent_memory_create", "ird77_adjust", "audit_list",
    ] }, 400);
  } catch (error) {
    console.error("[iridium-ecosystem]", error instanceof Error ? error.stack : String(error));
    return json({ error: "INTERNAL_ERROR" }, 500);
  }
});
