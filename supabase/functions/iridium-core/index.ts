import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: cors });
}

function getPublicKey(): string | null {
  const direct = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (direct) return direct;
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (!raw) return null;
  try {
    const keys = JSON.parse(raw);
    const first = Object.values(keys)[0];
    return typeof keys.default === "string" ? keys.default : typeof first === "string" ? first : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return json({ error: "AUTH_REQUIRED", message: "Sign in first; send the user's Supabase access token as Bearer token." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publicKey = getPublicKey();
  if (!supabaseUrl || !publicKey) return json({ error: "SERVER_CONFIG_MISSING" }, 500);

  const supabase = createClient(supabaseUrl, publicKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const serviceClient = serviceRoleKey ? createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

  let body: Record<string, unknown> = {};
  if (req.method === "POST") {
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "INVALID_JSON_OBJECT" }, 400);
      body = parsed;
    } catch {
      return json({ error: "INVALID_JSON" }, 400);
    }
  }
  const action = typeof body.action === "string" ? body.action : (req.method === "GET" ? "dashboard" : "");

  // Chat is independently owner-authenticated by iridium-model-router.
  // Delegate directly to avoid repeating getUser + owner-profile DB lookups here.
  if (action === "chat") {
    const response = await fetch(supabaseUrl + "/functions/v1/iridium-model-router", {
      method: "POST",
      headers: { "Authorization": authorization, "apikey": publicKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: body.prompt,
        ...(typeof body.conversation_id === "string" ? { conversation_id: body.conversation_id } : {}),
        ...(body.stream === true ? { stream: true } : {}),
        ...(body.model_overrides && typeof body.model_overrides === "object" ? { model_overrides: body.model_overrides } : {}),
      }),
      signal: AbortSignal.timeout(55000),
    });
    if (response.headers.get("content-type")?.includes("text/event-stream")) {
      return new Response(response.body, {
        status: response.status,
        headers: { ...cors, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive", "X-Accel-Buffering": "no" },
      });
    }
    const payload = await response.json().catch(() => ({ error: "MODEL_ROUTER_INVALID_RESPONSE" }));
    return json(payload, response.status);
  }

  const accessToken = authorization.slice(7).trim();
  const { data: auth, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !auth.user) return json({ error: "SESSION_INVALID", message: "The login session is invalid or expired." }, 401);

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("email,account_role,is_active")
    .eq("user_id", auth.user.id)
    .single();

  if (profileError || !profile || profile.account_role !== "owner" || profile.is_active !== true) {
    return json({ error: "OWNER_ACCESS_REQUIRED" }, 403);
  }

  const str = (v: unknown, max = 5000) => typeof v === "string" ? v.trim().slice(0, max) : "";
  const id = str(body.id, 80);
  const now = new Date().toISOString();

  if (action === "health") {
    return json({ ok: true, service: "Iridiumplan Core", authenticated: true, owner: true, timestamp: now });
  }

  if (action === "conversation_list") {
    const { data: conversations, error } = await supabase
      .from("agent_conversations")
      .select("id,title,created_at,updated_at")
      .eq("created_by", auth.user.id)
      .order("updated_at", { ascending: false })
      .limit(100);
    if (error) return json({ error: "CONVERSATION_LIST_FAILED", detail: error.message }, 500);
    return json({ ok: true, conversations: conversations ?? [] });
  }

  if (action === "conversation_history") {
    const conversationId = str(body.conversation_id, 80);
    if (!conversationId) return json({ error: "CONVERSATION_ID_REQUIRED" }, 400);
    const { data: conversation, error: conversationError } = await supabase
      .from("agent_conversations")
      .select("id,title,created_at,updated_at")
      .eq("id", conversationId)
      .eq("created_by", auth.user.id)
      .single();
    if (conversationError || !conversation) return json({ error: "CONVERSATION_NOT_FOUND" }, 404);
    const { data: messages, error: messagesError } = await supabase
      .from("agent_messages")
      .select("id,actor_type,content,metadata,created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .limit(300);
    if (messagesError) return json({ error: "CONVERSATION_MESSAGES_FAILED", detail: messagesError.message }, 500);
    return json({ ok: true, conversation, messages: messages ?? [] });
  }

  if (action === "conversation_create") {
    const title = str(body.title, 100) || "گفتگوی جدید";
    const { data: conversation, error } = await supabase
      .from("agent_conversations")
      .insert({ title, created_by: auth.user.id, context: { source: "command-center" } })
      .select("id,title,created_at,updated_at")
      .single();
    if (error || !conversation) return json({ error: "CONVERSATION_CREATE_FAILED", detail: error?.message }, 500);
    return json({ ok: true, conversation });
  }

  if (action === "conversation_rename") {
    const conversationId = str(body.conversation_id, 80);
    const title = str(body.title, 100);
    if (!conversationId || !title) return json({ error: "CONVERSATION_ID_AND_TITLE_REQUIRED" }, 400);
    const { data: conversation, error } = await supabase
      .from("agent_conversations")
      .update({ title, updated_at: now })
      .eq("id", conversationId)
      .eq("created_by", auth.user.id)
      .select("id,title,created_at,updated_at")
      .single();
    if (error || !conversation) return json({ error: "CONVERSATION_RENAME_FAILED", detail: error?.message }, 400);
    return json({ ok: true, conversation });
  }

  if (action === "dashboard") {
    const [agents, tasks, approvals, memories, departments, providers, integrations, apiConnectors] = await Promise.all([
      supabase.from("ai_agents").select("id,agent_name,agent_code,department_id,role,access_level,status,model_provider,model_name").order("agent_code"),
      supabase.from("agent_tasks").select("id,task_title,task_description,task_input,task_output,status,priority,created_at,assigned_agent_id,requires_human_approval").order("created_at", { ascending: false }).limit(25),
      supabase.from("approvals").select("id,action_type,action_title,action_description,action_payload,status,created_at").eq("status", "pending").order("created_at", { ascending: false }).limit(25),
      supabase.from("shared_memory").select("id,title,content,category,approval_status,tags,updated_at").order("updated_at", { ascending: false }).limit(25),
      supabase.from("departments").select("department_code,department_name,status").order("department_code"),
      supabase.from("model_providers").select("provider_code,display_name,base_url,priority,is_enabled,status,config,api_key_secret_name").order("priority"),
      supabase.from("integration_registry").select("integration_code,display_name,status,last_checked_at,last_error").order("integration_code"),
      supabase.from("api_connectors").select("id,connector_code,display_name,base_url,enabled,status,configuration,last_checked_at,last_error,secret_reference").order("display_name"),
    ]);
    const results = [agents, tasks, approvals, memories, departments, providers, integrations, apiConnectors];
    const failed = results.find((result) => result.error);
    if (failed?.error) return json({ error: "DASHBOARD_QUERY_FAILED", detail: failed.error.message }, 500);

    const modelProviders = (providers.data ?? []).map((p: any) => {
      const secret = typeof p.api_key_secret_name === "string" ? p.api_key_secret_name : "";
      const model = typeof p.config?.default_model === "string" ? p.config.default_model : null;
      const hasKey = p.config?.api_format === "custom-json" || secret.startsWith("vault:") || (secret ? Boolean(Deno.env.get(secret)) : false);
      return {
        provider_code: p.provider_code, display_name: p.display_name, base_url: p.base_url,
        priority: p.priority, enabled: p.is_enabled, status: p.status, has_api_key: hasKey,
        default_model: model, config: p.config || {}, ready: Boolean(p.is_enabled && hasKey && model),
      };
    });

    return json({
      ok: true, service: "Iridiumplan Core",
      owner: { email: profile.email, role: profile.account_role },
      agents: agents.data, tasks: tasks.data, pending_approvals: approvals.data,
      shared_memory: memories.data, departments: departments.data, model_providers: modelProviders,
      integrations: integrations.data,
      api_connectors: (apiConnectors.data ?? []).map((a: any) => ({ ...a, has_secret: typeof a.secret_reference === "string" && a.secret_reference.startsWith("vault:"), secret_reference: undefined })),
      counts: {
        agents: agents.data?.length ?? 0,
        active_agents: agents.data?.filter((a: any) => a.status === "active").length ?? 0,
        departments: departments.data?.length ?? 0,
        pending_approvals: approvals.data?.length ?? 0,
        ready_providers: modelProviders.filter((p: any) => p.ready).length,
      },
      endpoints: { core: supabaseUrl + "/functions/v1/iridium-core", model_router: supabaseUrl + "/functions/v1/iridium-model-router" },
    });
  }

  const fail = (error: any, code = "DATABASE_ERROR") => json({ error: code, message: error?.message ?? "Database operation failed" }, 400);

  if (action === "agent_create") {
    const agent_name = str(body.agent_name, 120), agent_code = str(body.agent_code, 80), role = str(body.role, 120);
    if (!agent_name || !agent_code || !role) return json({error:"VALIDATION_ERROR",message:"agent_name, agent_code and role are required."},400);
    let modelProvider=str(body.model_provider,80),modelName=str(body.model_name,160);
    if(modelProvider){
      const provider=await supabase.from("model_providers").select("config,is_enabled,status").eq("provider_code",modelProvider).maybeSingle();
      if(provider.error||!provider.data||!provider.data.is_enabled||provider.data.status!=="ready")return json({error:"MODEL_PROVIDER_NOT_READY",message:"Choose an enabled provider with valid credentials."},400);
      if(!modelName)modelName=str(provider.data.config?.default_model,160);
    }else{
      const providers=await supabase.from("model_providers").select("provider_code,config").eq("is_enabled",true).eq("status","ready").order("priority").limit(1);
      if(providers.error)return fail(providers.error);
      if(providers.data?.length){modelProvider=providers.data[0].provider_code;modelName=modelName||str(providers.data[0].config?.default_model,160);}
    }
    if(!modelProvider||!modelName)return json({error:"MODEL_PROVIDER_REQUIRED",message:"An active agent must be assigned to an enabled provider with a default model."},400);
    const result = await supabase.from("ai_agents").insert({
      agent_name, agent_code, role, department_id: str(body.department_id,100) || null,
      specialization: str(body.specialization,1000) || null, model_provider: modelProvider || null,
      model_name: modelName || null, system_prompt: str(body.system_prompt,12000) || null,
      access_level: ["read","propose","write"].includes(str(body.access_level,20)) ? str(body.access_level,20) : "read",
      status: "active", updated_at: now
    }).select("id,agent_name,agent_code").single();
    if (result.error) return fail(result.error);
    return json({ok:true,agent:result.data});
  }

  if (action === "agent_update") {
    if (!id) return json({error:"ID_REQUIRED"},400);
    const current=await supabase.from("ai_agents").select("model_provider,model_name").eq("id",id).maybeSingle();
    if(current.error||!current.data)return json({error:"AGENT_NOT_FOUND"},404);
    const patch: Record<string,unknown> = {updated_at:now};
    for (const key of ["agent_name","role","specialization","department_id","system_prompt"] as const) {
      if (body[key] !== undefined) patch[key] = str(body[key], key==="system_prompt"?12000:1000) || null;
    }
    if (body.model_provider !== undefined || body.model_name !== undefined) {
      const nextProvider=body.model_provider===undefined?str(current.data.model_provider,80):str(body.model_provider,80);
      let nextModel=body.model_name===undefined?str(current.data.model_name,160):str(body.model_name,160);
      if(!nextProvider)return json({error:"MODEL_PROVIDER_REQUIRED",message:"An agent must use an enabled model provider."},400);
      const provider=await supabase.from("model_providers").select("config,is_enabled,status").eq("provider_code",nextProvider).maybeSingle();
      if(provider.error||!provider.data||!provider.data.is_enabled||provider.data.status!=="ready")return json({error:"MODEL_PROVIDER_NOT_READY",message:"Choose an enabled provider with valid credentials."},400);
      if(!nextModel)nextModel=str(provider.data.config?.default_model,160);
      if(!nextModel)return json({error:"MODEL_REQUIRED",message:"The selected provider has no default model."},400);
      patch.model_provider=nextProvider;patch.model_name=nextModel;
    }
    if (body.status !== undefined) {
      const status = str(body.status,30);
      if (!["active","inactive","suspended"].includes(status)) return json({error:"INVALID_STATUS"},400);
      if(status==="active"&&!str(body.model_provider===undefined?current.data.model_provider:body.model_provider,80))return json({error:"MODEL_PROVIDER_REQUIRED"},400);
      patch.status=status;
    }
    if (body.access_level !== undefined) {
      const level=str(body.access_level,20);
      if (!["read","propose","write"].includes(level)) return json({error:"INVALID_ACCESS_LEVEL"},400);
      patch.access_level=level;
    }
    const result=await supabase.from("ai_agents").update(patch).eq("id",id).select("id,agent_name,status,model_provider,model_name").single();
    if(result.error)return fail(result.error); return json({ok:true,agent:result.data});
  }

  if (action === "task_create") {
    const task_title=str(body.task_title,200);
    if(!task_title)return json({error:"VALIDATION_ERROR",message:"task_title is required."},400);
    const priority=Number(body.priority ?? 3);
    if(!Number.isInteger(priority)||priority<1||priority>5)return json({error:"INVALID_PRIORITY"},400);
    const assignedAgentId=str(body.assigned_agent_id,80);
    if(!assignedAgentId)return json({error:"AGENT_REQUIRED",message:"Assign an active agent before creating the task."},400);
    const assignedAgent=await supabase.from("ai_agents").select("id").eq("id",assignedAgentId).eq("status","active").maybeSingle();
    if(assignedAgent.error||!assignedAgent.data)return json({error:"ACTIVE_AGENT_REQUIRED",message:"Choose an active agent."},400);
    const requiresApproval=body.requires_human_approval!==false;
    const result=await supabase.from("agent_tasks").insert({
      task_title, task_description:str(body.task_description,5000)||null,
      task_input: body.task_input && typeof body.task_input==="object" && !Array.isArray(body.task_input)?body.task_input:{},
      priority, created_by:auth.user.id,
      assigned_agent_id:assignedAgentId,
      requires_human_approval:requiresApproval,
      status:requiresApproval?"waiting_approval":"queued"
    }).select("id,task_title,status,assigned_agent_id,requires_human_approval").single();
    if(result.error)return fail(result.error);
    let approval=null;
    if(requiresApproval){
      const a=await supabase.from("approvals").insert({
        requested_by:auth.user.id, action_type:"task_execution",
        action_title:"اجرای وظیفه: "+task_title,
        action_description:str(body.task_description,1000)||"درخواست اجرای وظیفه توسط عامل هوشمند",
        action_payload:{task_id:result.data.id,assigned_agent_id:result.data.assigned_agent_id,requested_by_user_id:auth.user.id},
        status:"pending"
      }).select("id,status").single();
      if(a.error||!a.data){
        await supabase.from("agent_tasks").update({status:"failed",error_message:"Could not create approval: "+(a.error?.message||"unknown"),completed_at:now,updated_at:now}).eq("id",result.data.id);
        return json({error:"TASK_APPROVAL_CREATE_FAILED",detail:a.error?.message},500);
      }
      approval=a.data;
      const link=await supabase.from("agent_tasks").update({approval_id:approval.id}).eq("id",result.data.id);
      if(link.error)return json({error:"TASK_APPROVAL_LINK_FAILED",detail:link.error.message},500);
    }
    return json({ok:true,task:result.data,approval});
  }

  if (action === "task_execute") {
    if(!id)return json({error:"ID_REQUIRED"},400);
    const taskResult=await supabase.from("agent_tasks").select("*").eq("id",id).single();
    if(taskResult.error||!taskResult.data)return json({error:"TASK_NOT_FOUND"},404);
    const task=taskResult.data;
    if(!["queued","assigned"].includes(task.status))return json({error:"TASK_NOT_READY",message:"Task must be queued before execution."},409);
    if(!task.assigned_agent_id)return json({error:"AGENT_REQUIRED",message:"Assign an active agent before execution."},400);
    if(task.requires_human_approval){
      if(!task.approval_id)return json({error:"APPROVAL_REQUIRED"},403);
      const approvalResult=await supabase.from("approvals").select("status").eq("id",task.approval_id).single();
      if(approvalResult.error||approvalResult.data?.status!=="approved")return json({error:"APPROVAL_REQUIRED",message:"This task must be approved before execution."},403);
    }
    const agentResult=await supabase.from("ai_agents").select("id,agent_name,role,specialization,system_prompt,model_provider,model_name,status").eq("id",task.assigned_agent_id).single();
    if(agentResult.error||!agentResult.data||agentResult.data.status!=="active")return json({error:"ACTIVE_AGENT_REQUIRED"},400);
    const agent=agentResult.data;
    if(!agent.model_provider||!agent.model_name)return json({error:"AGENT_MODEL_NOT_CONFIGURED",message:"Assign this agent to a configured provider and model before execution."},409);
    const providerReady=await supabase.from("model_providers").select("provider_code").eq("provider_code",agent.model_provider).eq("is_enabled",true).eq("status","ready").maybeSingle();
    if(providerReady.error||!providerReady.data)return json({error:"AGENT_MODEL_PROVIDER_NOT_READY",message:"The agent's assigned model provider is not ready. Select an enabled provider with valid credentials."},409);
    const priorStatus=task.status;
    const claim=await supabase.from("agent_tasks").update({status:"running",started_at:now,updated_at:now,error_message:null})
      .eq("id",task.id).in("status",["queued","assigned"]).select("id").maybeSingle();
    if(claim.error||!claim.data)return json({error:"TASK_ALREADY_CLAIMED",message:"This task is no longer available for execution."},409);
    const runResult=await supabase.from("agent_runs").insert({
      task_id:task.id,agent_id:agent.id,model_provider:agent.model_provider,model_name:agent.model_name,
      status:"running",started_at:now,run_input:{title:task.task_title,description:task.task_description,input:task.task_input}
    }).select("id").single();
    if(runResult.error||!runResult.data){
      await supabase.from("agent_tasks").update({status:priorStatus,started_at:null,updated_at:new Date().toISOString()}).eq("id",task.id).eq("status","running");
      return json({error:"AGENT_RUN_CREATE_FAILED",detail:runResult.error?.message},500);
    }
    const runId=runResult.data.id;
    const prompt="وظیفه محول‌شده را کامل و دقیق انجام بده. اگر داده‌ای کافی نیست، محدودیت را صریح اعلام کن. خروجی را ساختاریافته و قابل استفاده ارائه کن.\n\nعنوان: "+task.task_title+"\nشرح: "+(task.task_description||"—")+"\nورودی ساختاریافته: "+JSON.stringify(task.task_input||{});
    const model_overrides:Record<string,string>={};
    if(agent.model_provider&&agent.model_name)model_overrides[agent.model_provider]=agent.model_name;
    try{
      const response=await fetch(supabaseUrl+"/functions/v1/iridium-model-router",{
        method:"POST",headers:{"Authorization":authorization,"apikey":publicKey,"Content-Type":"application/json"},
        body:JSON.stringify({prompt,agent_id:agent.id,system_prompt:agent.system_prompt||("تو عامل هوشمند "+agent.agent_name+" هستی. نقش: "+agent.role+". تخصص: "+(agent.specialization||"عمومی")),model_overrides}),
        signal:AbortSignal.timeout(55000)
      });
      const payload=await response.json().catch(()=>({error:"MODEL_ROUTER_INVALID_RESPONSE"}));
      if(!response.ok||payload.completed!==true||typeof payload.answer!=="string"){
        const message=String(payload.error||payload.last_error||"Model execution failed").slice(0,2000);
        await supabase.from("agent_runs").update({status:"failed",error_message:message,run_output:payload,finished_at:new Date().toISOString()}).eq("id",runId);
        await supabase.from("agent_tasks").update({status:"failed",error_message:message,completed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",task.id);
        return json({error:"TASK_EXECUTION_FAILED",detail:message,run_id:runId},502);
      }
      const finishedAt=new Date().toISOString();
      const output={answer:payload.answer,provider:payload.provider,model:payload.model,conversation_id:payload.conversation_id,run_id:runId};
      const savedRun=await supabase.from("agent_runs").update({status:"succeeded",run_output:output,finished_at:finishedAt}).eq("id",runId);
      const savedTask=await supabase.from("agent_tasks").update({status:"completed",task_output:output,completed_at:finishedAt,updated_at:finishedAt,error_message:null}).eq("id",task.id);
      if(savedRun.error||savedTask.error)return json({error:"TASK_RESULT_SAVE_FAILED",detail:savedRun.error?.message||savedTask.error?.message,run_id:runId},500);
      return json({ok:true,task_id:task.id,run_id:runId,status:"completed",output});
    }catch(error){
      const message=String(error instanceof Error ? error.message : error || "Task execution failed").slice(0,2000);
      const finishedAt=new Date().toISOString();
      await supabase.from("agent_runs").update({status:"failed",error_message:message,finished_at:finishedAt}).eq("id",runId);
      await supabase.from("agent_tasks").update({status:"failed",error_message:message,completed_at:finishedAt,updated_at:finishedAt}).eq("id",task.id);
      return json({error:"TASK_EXECUTION_FAILED",detail:message,run_id:runId},502);
    }
  }

  if (action === "task_update") {
    if(!id)return json({error:"ID_REQUIRED"},400);
    const patch:Record<string,unknown>={updated_at:now};
    if(body.status!==undefined){
      const status=str(body.status,40);
      if(status!=="cancelled")return json({error:"STATUS_MANAGED_BY_WORKFLOW",message:"Task status is controlled by approval and execution workflows. Only cancellation is allowed here."},409);
      const current=await supabase.from("agent_tasks").select("status").eq("id",id).maybeSingle();
      if(current.error||!current.data)return json({error:"TASK_NOT_FOUND"},404);
      if(!["queued","assigned"].includes(current.data.status))return json({error:"TASK_CANNOT_BE_CANCELLED",message:"Only tasks that have not started can be cancelled."},409);
      patch.status="cancelled";patch.completed_at=now;
    }
    if(body.priority!==undefined){const n=Number(body.priority);if(!Number.isInteger(n)||n<1||n>5)return json({error:"INVALID_PRIORITY"},400);patch.priority=n;}
    if(body.assigned_agent_id!==undefined){
      const agentId=str(body.assigned_agent_id,80);
      if(agentId){const agent=await supabase.from("ai_agents").select("id").eq("id",agentId).eq("status","active").maybeSingle();if(agent.error||!agent.data)return json({error:"ACTIVE_AGENT_REQUIRED"},400);}
      patch.assigned_agent_id=agentId||null;
    }
    if(body.task_output!==undefined)patch.task_output=body.task_output;
    const result=await supabase.from("agent_tasks").update(patch).eq("id",id).select("id,task_title,status").single();
    if(result.error)return fail(result.error);return json({ok:true,task:result.data});
  }

  if (action === "approval_decide") {
    if(!id)return json({error:"ID_REQUIRED"},400);
    const decision=str(body.decision,20);
    if(!["approved","rejected"].includes(decision))return json({error:"INVALID_DECISION"},400);
    const result=await supabase.from("approvals").update({status:decision,decided_by:auth.user.id,decision_note:str(body.decision_note,2000)||null,decided_at:now}).eq("id",id).eq("status","pending").select("id,status,action_type,action_payload").single();
    if(result.error)return fail(result.error);
    if(result.data.action_type==="task_execution"&&typeof result.data.action_payload?.task_id==="string"){
      const taskPatch=decision==="approved"?{status:"queued",approval_id:id,updated_at:now}:{status:"cancelled",approval_id:id,error_message:str(body.decision_note,2000)||"Task execution rejected.",completed_at:now,updated_at:now};
      const taskUpdate=await supabase.from("agent_tasks").update(taskPatch).eq("id",result.data.action_payload.task_id);
      if(taskUpdate.error)return json({error:"TASK_APPROVAL_SYNC_FAILED",detail:taskUpdate.error.message,approval:result.data},500);
    }
    return json({ok:true,approval:result.data});
  }

  if (action === "memory_create") {
    const title=str(body.title,200), content=str(body.content,12000);
    if(!title||!content)return json({error:"VALIDATION_ERROR",message:"title and content are required."},400);
    const result=await supabase.from("shared_memory").insert({title,content,category:str(body.category,80)||"general",source:"owner",created_by:auth.user.email,approval_status:"pending",tags:Array.isArray(body.tags)?body.tags.filter((x:any)=>typeof x==="string").slice(0,20):[]}).select("id,title,approval_status").single();
    if(result.error)return fail(result.error);return json({ok:true,memory:result.data});
  }

  if (action === "memory_decide") {
    if(!id)return json({error:"ID_REQUIRED"},400);
    const decision=str(body.decision,20);
    if(!["approved","rejected"].includes(decision))return json({error:"INVALID_DECISION"},400);
    const result=await supabase.from("shared_memory").update({approval_status:decision,approved_by:auth.user.email,approved_at:now,updated_at:now}).eq("id",id).eq("approval_status","pending").select("id,title,approval_status").single();
    if(result.error)return fail(result.error);return json({ok:true,memory:result.data});
  }



  if (action === "api_connector_create") {
    const code=str(body.connector_code,80).toLowerCase().replace(/[^a-z0-9_-]/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"");
    const name=str(body.display_name,120);let base=str(body.base_url,1500);const key=str(body.api_key,8192);
    if(!code||!name||!base)return json({error:"VALIDATION_ERROR",message:"Name, code and HTTPS base URL are required."},400);
    if(!/^[a-z0-9][a-z0-9_-]{1,79}$/.test(code))return json({error:"INVALID_CONNECTOR_CODE"},400);
    while(base.endsWith("/"))base=base.slice(0,-1);
    try{const u=new URL(base);if(u.protocol!=="https:"||u.username||u.password||u.hostname==="localhost"||u.hostname.endsWith(".local")||u.hostname.endsWith(".internal"))throw 0;}catch{return json({error:"INVALID_API_URL"},400);}
    const cfg=body.configuration&&typeof body.configuration==="object"&&!Array.isArray(body.configuration)?body.configuration:{};
    const made=await supabase.from("api_connectors").insert({connector_code:code,display_name:name,base_url:base,secret_reference:"none",enabled:true,status:"pending_credentials",configuration:cfg}).select("id,connector_code,display_name,base_url,enabled,status,configuration").single();
    if(made.error||!made.data)return json({error:"API_CONNECTOR_CREATE_FAILED",detail:made.error?.message},400);
    if(key){if(!serviceClient)return json({error:"SERVICE_ROLE_NOT_CONFIGURED",message:"Secure API credential storage is unavailable."},503);const saved=await serviceClient.rpc("iridium_store_api_connector_secret",{p_connector_code:code,p_api_key:key,p_owner_id:auth.user.id});if(saved.error){await supabase.from("api_connectors").delete().eq("connector_code",code);return json({error:"API_CONNECTOR_SECRET_STORE_FAILED",detail:saved.error.message},500);}}
    const done=await supabase.from("api_connectors").update({status:key?"ready":"pending_credentials",updated_at:now}).eq("connector_code",code).select("id,connector_code,display_name,base_url,enabled,status,configuration").single();
    if(done.error)return fail(done.error);return json({ok:true,connector:done.data});
  }

  if (action === "api_connector_update") {
    const code=str(body.connector_code,80);if(!code)return json({error:"CONNECTOR_REQUIRED"},400);
    const old=await supabase.from("api_connectors").select("*").eq("connector_code",code).maybeSingle();
    if(old.error||!old.data)return json({error:"CONNECTOR_NOT_FOUND"},404);
    const patch:Record<string,unknown>={updated_at:now};
    if(body.display_name!==undefined){const v=str(body.display_name,120);if(!v)return json({error:"NAME_REQUIRED"},400);patch.display_name=v;}
    if(body.base_url!==undefined){let v=str(body.base_url,1500);while(v.endsWith("/"))v=v.slice(0,-1);try{const u=new URL(v);if(u.protocol!=="https:"||u.username||u.password||u.hostname==="localhost"||u.hostname.endsWith(".local")||u.hostname.endsWith(".internal"))throw 0;patch.base_url=v;}catch{return json({error:"INVALID_API_URL"},400);}}
    if(body.configuration!==undefined){if(!body.configuration||typeof body.configuration!=="object"||Array.isArray(body.configuration))return json({error:"INVALID_CONFIGURATION"},400);patch.configuration=body.configuration;}
    if(body.enabled!==undefined)patch.enabled=body.enabled===true;
    if(body.api_key!==undefined){const key=str(body.api_key,8192);if(!key)return json({error:"INVALID_API_KEY"},400);if(!serviceClient)return json({error:"SERVICE_ROLE_NOT_CONFIGURED",message:"Secure API credential storage is unavailable."},503);const saved=await serviceClient.rpc("iridium_store_api_connector_secret",{p_connector_code:code,p_api_key:key,p_owner_id:auth.user.id});if(saved.error)return json({error:"API_CONNECTOR_SECRET_STORE_FAILED",detail:saved.error.message},500);patch.status="ready";}
    if(patch.enabled===false)patch.status="disabled";
    const done=await supabase.from("api_connectors").update(patch).eq("connector_code",code).select("id,connector_code,display_name,base_url,enabled,status,configuration").single();
    if(done.error)return fail(done.error);return json({ok:true,connector:done.data});
  }

  if (action === "api_connector_execute" || action === "api_connector_test") {
    const code=str(body.connector_code,80);if(!code)return json({error:"CONNECTOR_REQUIRED"},400);
    if(!serviceClient)return json({error:"SERVICE_ROLE_NOT_CONFIGURED",message:"Secure API execution is unavailable until the service role secret is configured."},503);
    const found=await supabase.from("api_connectors").select("connector_code,base_url,enabled,status,configuration").eq("connector_code",code).maybeSingle();
    if(found.error||!found.data)return json({error:"CONNECTOR_NOT_FOUND"},404);
    const item=found.data as any;if(!item.enabled)return json({error:"CONNECTOR_DISABLED"},409);
    const cfg=item.configuration||{},method=(str(cfg.method,20)||"POST").toUpperCase();
    if(!/^[A-Z][A-Z0-9-]{0,19}$/.test(method)||["CONNECT","TRACE","OPTIONS"].includes(method))return json({error:"INVALID_HTTP_METHOD"},400);
    let path=str(body.path,1000)||str(cfg.path,1000);if(path.startsWith("http:")||path.startsWith("https:")||path.startsWith("//")||path.includes("\\\\"))return json({error:"INVALID_PATH"},400);
    let target:URL;try{let root=item.base_url;while(root.endsWith("/"))root=root.slice(0,-1);target=new URL(path.startsWith("/")?path.slice(1):path,root+"/");if(target.origin!==new URL(root).origin||target.protocol!=="https:")throw 0;}catch{return json({error:"INVALID_API_URL"},400);}
    const host=target.hostname.toLowerCase();if(host==="localhost"||host.endsWith(".local")||host.endsWith(".internal")||host==="metadata.google.internal"||host.includes(":"))return json({error:"PRIVATE_HOST_BLOCKED"},403);
    let ips:string[]=[];try{ips=await Deno.resolveDns(host,"A");}catch{return json({error:"DNS_RESOLUTION_FAILED"},400);}
    let ipv6:string[]=[];try{ipv6=await Deno.resolveDns(host,"AAAA");}catch{}
    const isPrivate=(ip:string)=>{const a=ip.split(".").map(Number);return a.length===4&&(a[0]===10||a[0]===127||a[0]===0||a[0]===169&&a[1]===254||a[0]===172&&a[1]>=16&&a[1]<=31||a[0]===192&&a[1]===168||a[0]>=224);};
    const isPrivate6=(ip:string)=>{const v=ip.toLowerCase();return v==="::"||v==="::1"||v.startsWith("fc")||v.startsWith("fd")||v.startsWith("fe8")||v.startsWith("fe9")||v.startsWith("fea")||v.startsWith("feb")||v.startsWith("ff")||v.startsWith("::ffff:");};
    if(ips.length===0||ips.some(isPrivate)||ipv6.some(isPrivate6))return json({error:"PRIVATE_HOST_BLOCKED"},403);
    const queryParams=body.query_params&&typeof body.query_params==="object"&&!Array.isArray(body.query_params)?body.query_params:(cfg.query_params||{});
    for(const [k,v] of Object.entries(queryParams)){if(typeof v==="string"||typeof v==="number"||typeof v==="boolean")target.searchParams.set(k,String(v));}
    const secret=await serviceClient.rpc("iridium_read_api_connector_secret",{p_connector_code:code});if(secret.error)return json({error:"API_CREDENTIAL_READ_FAILED"},500);
    const headers=new Headers({Accept:str(cfg.accept,200)||"application/json"});
    const custom=cfg.headers&&typeof cfg.headers==="object"?cfg.headers:{};
    for(const [k,v] of Object.entries(custom)){if(typeof v==="string"&&!/^(host|content-length|connection|transfer-encoding)$/i.test(k)&&!/[\\r\\n]/.test(k+v))headers.set(k,v);}
    if(secret.data)headers.set(str(cfg.auth_header,120)||"Authorization",(cfg.auth_prefix===undefined?"Bearer ":String(cfg.auth_prefix))+secret.data);
    const payload=body.payload===undefined?(cfg.body??{}):body.payload;let requestBody:BodyInit|undefined;
    const mode=str(cfg.body_type,30)||"json";
    if(method!=="GET"&&method!=="HEAD"){if(mode==="text"){headers.set("Content-Type",str(cfg.content_type,160)||"text/plain");requestBody=typeof payload==="string"?payload:JSON.stringify(payload);}else if(mode==="form-urlencoded"){headers.set("Content-Type","application/x-www-form-urlencoded");const form=new URLSearchParams();if(payload&&typeof payload==="object")for(const [k,v] of Object.entries(payload))form.set(k,String(v));requestBody=form.toString();}else{headers.set("Content-Type",str(cfg.content_type,160)||"application/json");requestBody=JSON.stringify(payload);}}
    let response:Response;try{response=await fetch(target,{method,headers,body:requestBody,redirect:"manual",signal:AbortSignal.timeout(Math.min(60000,Math.max(1000,Number(cfg.timeout_ms)||20000)))});}catch(e){await supabase.from("api_connectors").update({status:"error",last_error:String(e).slice(0,800),last_checked_at:now}).eq("connector_code",code);return json({error:"API_REQUEST_FAILED",message:"External API request failed or timed out."},502);}
    if(response.status>=300&&response.status<400)return json({error:"REDIRECT_BLOCKED",status:response.status},502);
    const raw=(await response.text()).slice(0,500000);let data:unknown=raw;try{data=JSON.parse(raw);}catch{}
    await supabase.from("api_connectors").update({status:response.ok?"ready":"error",last_error:response.ok?null:("HTTP "+response.status+" "+raw.slice(0,400)),last_checked_at:now}).eq("connector_code",code);
    return json({ok:response.ok,status:response.status,headers:Object.fromEntries([...response.headers.entries()].filter(([k])=>["content-type","x-request-id","retry-after"].includes(k.toLowerCase()))),data},response.ok?200:502);
  }

  if (action === "provider_create") {
    const provider_code=str(body.provider_code,80).toLowerCase().replace(/[^a-z0-9_-]/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"");
    const display_name=str(body.display_name,120),base_url=str(body.base_url,1000),default_model=str(body.default_model,240),api_key=str(body.api_key,8192);
    if(!provider_code||!display_name||!base_url||!default_model)return json({error:"VALIDATION_ERROR",message:"Provider name, code, API URL and model ID are required."},400);
    if(!/^[a-z0-9][a-z0-9_-]{1,79}$/.test(provider_code))return json({error:"INVALID_PROVIDER_CODE"},400);
    try{const u=new URL(base_url);if(u.protocol!=="https:"||u.username||u.password)throw new Error("invalid");}catch{return json({error:"INVALID_API_URL",message:"Use a valid HTTPS API URL without embedded credentials."},400);}
    const api_format=str(body.api_format,40)||"openai-compatible";
    const http_method=(str(body.http_method,12)||"POST").toUpperCase();
    if(!/^[A-Z][A-Z0-9-]{0,19}$/.test(http_method)||["CONNECT","TRACE","OPTIONS"].includes(http_method))return json({error:"INVALID_HTTP_METHOD"},400);
    const query_params=body.query_params===undefined?{}:body.query_params;
    if(!query_params||typeof query_params!=="object"||Array.isArray(query_params))return json({error:"INVALID_QUERY_PARAMS"},400);
    if(!["openai-compatible","anthropic","gemini","custom-json"].includes(api_format))return json({error:"UNSUPPORTED_API_FORMAT"},400);
    if(!api_key&&api_format!=="custom-json"&&api_format!=="gemini")return json({error:"API_KEY_REQUIRED",message:"API key is required for this provider format."},400);
    const priority=body.priority===undefined?100:Number(body.priority);
    if(!Number.isInteger(priority)||priority<1||priority>999)return json({error:"INVALID_PRIORITY"},400);
    let customHeaders:Record<string,string>={};
    if(body.custom_headers!==undefined){try{const parsed=JSON.parse(str(body.custom_headers,12000));if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw new Error("invalid");for(const [k,v] of Object.entries(parsed)){if(typeof v!=="string"||k.includes("\n")||k.includes("\r")||v.includes("\n")||v.includes("\r"))throw new Error("invalid");customHeaders[k.slice(0,120)]=v.slice(0,2000);}}catch{return json({error:"INVALID_CUSTOM_HEADERS",message:"Custom headers must be a JSON object with string values."},400);}}
    let bodyOverrides:Record<string,unknown>={},requestTemplate:Record<string,unknown>={};
    if(body.body_overrides!==undefined){if(!body.body_overrides||typeof body.body_overrides!=="object"||Array.isArray(body.body_overrides))return json({error:"INVALID_BODY_OVERRIDES"},400);bodyOverrides=body.body_overrides as Record<string,unknown>;}
    if(body.request_template!==undefined){if(!body.request_template||typeof body.request_template!=="object"||Array.isArray(body.request_template))return json({error:"INVALID_REQUEST_TEMPLATE"},400);requestTemplate=body.request_template as Record<string,unknown>;}
    const response_type=str(body.response_type,12)==="text"?"text":"json";
    const responsePath=str(body.response_path,500);
    if(api_format==="custom-json"&&(!Object.keys(requestTemplate).length||(response_type!=="text"&&!responsePath)))return json({error:"CUSTOM_JSON_TEMPLATE_REQUIRED",message:"Custom JSON APIs require a request template and either a response path or plain-text response mode."},400);
    const config={default_model,api_format,http_method,query_params,response_type,content_type:str(body.content_type,160)||"application/json",endpoint_path:str(body.endpoint_path,500),auth_header:str(body.auth_header,120)||"Authorization",auth_prefix:body.auth_prefix===undefined?"Bearer ":str(body.auth_prefix,120),custom_headers:customHeaders,body_overrides:bodyOverrides,request_template:requestTemplate,response_path:responsePath};
    const created=await supabase.from("model_providers").insert({provider_code,display_name,base_url:base_url.replace(/\/+$/,""),api_key_secret_name:"pending:"+provider_code,priority,is_enabled:true,status:"pending_credentials",capabilities:["chat_completions"],config}).select("provider_code").single();
    if(created.error||!created.data)return json({error:"PROVIDER_CREATE_FAILED",detail:created.error?.message},400);
    if(api_key){if(!serviceClient)return json({error:"SERVICE_ROLE_NOT_CONFIGURED",message:"Secure provider credential storage is unavailable."},503);const stored=await serviceClient.rpc("iridium_store_provider_secret",{p_provider_code:provider_code,p_api_key:api_key,p_owner_id:auth.user.id});
    if(stored.error){await supabase.from("model_providers").delete().eq("provider_code",provider_code);return json({error:"PROVIDER_SECRET_STORE_FAILED",detail:stored.error.message},500);}}
    else {const pending=await supabase.from("model_providers").update({api_key_secret_name:"none"}).eq("provider_code",provider_code);if(pending.error)return json({error:"PROVIDER_FINALIZE_FAILED",detail:pending.error.message},500);}
    const credentialReady=Boolean(api_key)||api_format==="custom-json";
    const updated=await supabase.from("model_providers").update({status:credentialReady?"ready":"pending_credentials",is_enabled:true,updated_at:now}).eq("provider_code",provider_code).select("provider_code,display_name,base_url,priority,is_enabled,status,config").single();
    if(updated.error)return json({error:"PROVIDER_FINALIZE_FAILED",detail:updated.error.message},500);
    return json({ok:true,provider:updated.data});
  }

  if (action === "provider_update") {
    const provider_code=str(body.provider_code,80);
    if(!provider_code)return json({error:"PROVIDER_REQUIRED"},400);
    const {data:existing,error:existingError}=await supabase.from("model_providers")
      .select("config,api_key_secret_name,is_enabled").eq("provider_code",provider_code).maybeSingle();
    if(existingError||!existing)return json({error:"PROVIDER_NOT_FOUND"},404);
    const patch:Record<string,unknown>={updated_at:now};
    if(body.api_key!==undefined){const key=str(body.api_key,8192);if(!key)return json({error:"INVALID_API_KEY"},400);if(!serviceClient)return json({error:"SERVICE_ROLE_NOT_CONFIGURED",message:"Secure provider credential storage is unavailable."},503);const stored=await serviceClient.rpc("iridium_store_provider_secret",{p_provider_code:provider_code,p_api_key:key,p_owner_id:auth.user.id});if(stored.error)return json({error:"PROVIDER_SECRET_STORE_FAILED",detail:stored.error.message},500);}
    const enabled=body.is_enabled===undefined?existing.is_enabled:body.is_enabled===true;
    patch.is_enabled=enabled;
    const config={...(existing.config||{})};
    if(body.default_model!==undefined){const model=str(body.default_model,240);if(!model)return json({error:"MODEL_REQUIRED"},400);config.default_model=model;}
    if(body.base_url!==undefined){const base=str(body.base_url,1000);try{const u=new URL(base);if(u.protocol!=="https:"||u.username||u.password)throw new Error("invalid");config.base_url=base.replace(/\/+$/,"");patch.base_url=config.base_url;}catch{return json({error:"INVALID_API_URL"},400);}}
    if(body.api_format!==undefined){const format=str(body.api_format,40);if(!["openai-compatible","anthropic","gemini","custom-json"].includes(format))return json({error:"UNSUPPORTED_API_FORMAT"},400);config.api_format=format;}
    if(body.response_type!==undefined)config.response_type=str(body.response_type,12)==="text"?"text":"json";
    for(const key of ["endpoint_path","auth_header","auth_prefix","response_path","content_type"]){if(body[key]!==undefined)config[key]=str(body[key],key==="endpoint_path"||key==="response_path"?500:key==="content_type"?160:120);}
    if(body.http_method!==undefined){const method=str(body.http_method,12).toUpperCase();if(!/^[A-Z][A-Z0-9-]{0,19}$/.test(method)||["CONNECT","TRACE","OPTIONS"].includes(method))return json({error:"INVALID_HTTP_METHOD"},400);config.http_method=method;}
    if(body.query_params!==undefined){if(!body.query_params||typeof body.query_params!=="object"||Array.isArray(body.query_params))return json({error:"INVALID_QUERY_PARAMS"},400);config.query_params=body.query_params;}
    for(const key of ["custom_headers","body_overrides","request_template"]){if(body[key]!==undefined){const value=body[key];if(!value||typeof value!=="object"||Array.isArray(value))return json({error:"INVALID_"+key.toUpperCase()},400);config[key]=value;}}
    if(config.api_format==="custom-json"&&(!config.request_template||!Object.keys(config.request_template).length||(config.response_type!=="text"&&!config.response_path)))return json({error:"CUSTOM_JSON_TEMPLATE_REQUIRED",message:"Custom JSON requires a request template and either a response path or plain-text response mode."},400);
    patch.config=config;
    if(body.priority!==undefined){const n=Number(body.priority);if(!Number.isInteger(n)||n<1||n>999)return json({error:"INVALID_PRIORITY"},400);patch.priority=n;}
    const hasKey=body.api_key!==undefined||config.api_format==="custom-json"||Boolean(existing.api_key_secret_name?.startsWith("vault:")||Deno.env.get(existing.api_key_secret_name));
    const hasModel=typeof config.default_model==="string"&&config.default_model.trim().length>0;
    patch.status=!enabled?"disabled":hasKey&&hasModel?"ready":"pending_credentials";
    const result=await supabase.from("model_providers").update(patch).eq("provider_code",provider_code).select("provider_code,is_enabled,status,config").single();
    if(result.error)return fail(result.error);return json({ok:true,provider:result.data});
  }

  return json({ error: "UNKNOWN_ACTION", allowed_actions: ["health","dashboard","chat","conversation_list","conversation_history","conversation_create","conversation_rename","task_execute","agent_create","agent_update","task_create","task_update","approval_decide","memory_create","memory_decide","provider_create","provider_update","api_connector_create","api_connector_update","api_connector_execute","api_connector_test"] }, 400);
});