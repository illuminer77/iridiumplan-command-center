import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
 const authorization=req.headers.get("Authorization");if(!authorization?.startsWith("Bearer "))return json({error:"AUTH_REQUIRED"},401);
 const url=Deno.env.get("SUPABASE_URL");const key=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY");if(!url||!key)return json({error:"SERVER_CONFIG_MISSING"},500);
 const sb=createClient(url,key,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const serviceRoleKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const secretClient=serviceRoleKey?createClient(url,serviceRoleKey,{auth:{persistSession:false,autoRefreshToken:false}}):null;
 let authData:any;
 try{
  const result=await sb.auth.getUser(authorization.slice(7).trim());
  if(result.error||!result.data.user)return json({error:"SESSION_INVALID"},401);
  authData=result.data.user;
 }catch(error){
  console.warn("[cora-image-generator] auth lookup unavailable",String(error).slice(0,160));
  return json({error:"AUTH_SERVICE_UNAVAILABLE",message:"سرویس احراز هویت موقتاً در دسترس نیست."},503);
 }
 const ownerUserId=authData.id;
 try{
  const result=await sb.from("user_profiles").select("account_role,is_active").eq("user_id",ownerUserId).single();
  if(result.error||!result.data||result.data.account_role!=="owner"||result.data.is_active!==true)return json({error:"OWNER_ACCESS_REQUIRED"},403);
 }catch(error){
  console.warn("[cora-image-generator] owner profile lookup unavailable",String(error).slice(0,160));
  return json({error:"OWNER_PROFILE_UNAVAILABLE",message:"بررسی دسترسی مالک موقتاً ناموفق بود."},503);
 }
 let body:Record<string,unknown>;try{body=await req.json();if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"INVALID_JSON"},400);}catch{return json({error:"INVALID_JSON"},400);}
 const action=typeof body.action==="string"?body.action:"";const apiKey="0000000000";const base="https://aihorde.net/api/v2";const agent="Iridiumplan-CORA:1.1:owner-integration";
 async function submitFreeStableDiffusion(payload:Record<string,unknown>){
  const headers={apikey:apiKey,"Content-Type":"application/json","Client-Agent":agent};
  let quoteResponse:Response;
  try{
   quoteResponse=await fetch(base+"/generate/async",{method:"POST",headers,body:JSON.stringify({...payload,dry_run:true}),signal:AbortSignal.timeout(30000)});
  }catch(error){
   console.warn("[cora-image-generator] AI Horde free quote unavailable",String(error).slice(0,160));
   return{ok:false,status:503,error:"FREE_QUOTE_UNAVAILABLE",message:"پاسخ سهمیه رایگان قابل دریافت نیست؛ برای جلوگیری از مصرف اعتبار، درخواست ارسال نشد."};
  }
  const quote=await quoteResponse.json().catch(()=>({}));
  const quoted=Number(quote.kudos);
  if(!quoteResponse.ok||!Number.isFinite(quoted))return{ok:false,status:503,error:"FREE_QUOTE_UNAVAILABLE",message:"سهمیه یا پاسخ موتور رایگان Stable Diffusion قابل تأیید نیست؛ برای جلوگیری از مصرف اعتبار، درخواست ارسال نشد."};
  // The server uses AI Horde anonymous key 0000000000. Anonymous requests have no kudos balance or kudos tracking; the dry-run quote is an estimate, not a charge. Do not reject a free anonymous request solely because this estimate is non-zero. The actual anonymous submit remains the authority; if the Horde refuses it, no job is queued and no account credits are spent.
  let response:Response;
  try{
   response=await fetch(base+"/generate/async",{method:"POST",headers,body:JSON.stringify({...payload,dry_run:false}),signal:AbortSignal.timeout(30000)});
  }catch(error){
   console.warn("[cora-image-generator] AI Horde free submit unavailable",String(error).slice(0,160));
   return{ok:false,status:503,error:"STABLE_DIFFUSION_SUBMIT_UNAVAILABLE",message:"موتور رایگان در دسترس نیست؛ هیچ اعتبار قابل‌پرداختی مصرف نشد."};
  }
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.id){
   const msg=data.message||data.errors?.[0]?.message||"AI Horde request failed";
   return{ok:false,status:response.status===403?429:502,error:"STABLE_DIFFUSION_SUBMIT_FAILED",message:/kudos|upfront/i.test(String(msg))?"ظرفیت رایگان در لحظه ارسال تغییر کرد؛ درخواست رد شد و اعتباری مصرف نشد.":msg};
  }
  return{ok:true,status:202,id:data.id,kudos:0,anonymous:true,quoted_kudos:quoted};
 }
 try{
  if(action==="cloudflare_status"){
   const found=await sb.from("api_connectors").select("enabled,status,configuration").eq("connector_code","cloudflare_workers_ai").maybeSingle();
   if(found.error)return json({ok:false,configured:false,error:"CLOUDFLARE_CONNECTOR_LOOKUP_FAILED"},503);
   const item=found.data;
   return json({ok:true,configured:!!item&&item.enabled===true&&item.status==="ready"&&!!item.configuration?.account_id,provider:"Cloudflare Workers AI",model:"@cf/black-forest-labs/flux-1-schnell",free_daily_neurons:10000});
  }
  if(action==="cloudflare_generate"){
   const prompt=typeof body.prompt==="string"?body.prompt.trim():"";
   if(!prompt||prompt.length>1800)return json({error:"INVALID_PROMPT"},400);
   const width=Number(body.width)||768,height=Number(body.height)||768;
   if(![width,height].every(v=>Number.isInteger(v)&&v>=256&&v<=1440))return json({error:"INVALID_DIMENSIONS"},400);
   if(!secretClient)return json({error:"SERVER_SECRET_STORE_UNAVAILABLE",message:"مخزن امن کلیدها در دسترس نیست."},503);
   const found=await sb.from("api_connectors").select("enabled,status,configuration").eq("connector_code","cloudflare_workers_ai").maybeSingle();
   if(found.error||!found.data||found.data.enabled!==true||found.data.status!=="ready")return json({error:"CLOUDFLARE_NOT_CONFIGURED",message:"اتصال Cloudflare Workers AI هنوز پیکربندی نشده است."},503);
   const cfg=found.data.configuration&&typeof found.data.configuration==="object"?found.data.configuration:{};
   const accountId=String(cfg.account_id||"").trim();
   if(!/^[a-f0-9]{32}$/i.test(accountId))return json({error:"CLOUDFLARE_ACCOUNT_ID_INVALID"},503);
   const secret=await secretClient.rpc("iridium_read_api_connector_secret",{p_connector_code:"cloudflare_workers_ai"});
   const token=typeof secret.data==="string"?secret.data.trim():"";
   if(secret.error||!token)return json({error:"CLOUDFLARE_TOKEN_MISSING",message:"کلید Cloudflare در Vault پیدا نشد."},503);
   if(!Array.from(token).every(ch=>ch.charCodeAt(0)>=32&&ch.charCodeAt(0)<=126))return json({error:"CLOUDFLARE_TOKEN_INVALID_ENCODING",message:"توکن Cloudflare باید فقط شامل کاراکترهای ASCII باشد."},422);
   const model="@cf/black-forest-labs/flux-1-schnell";
   const endpoint="https://api.cloudflare.com/client/v4/accounts/"+accountId+"/ai/run/"+model;
   let response:Response;
   try{
    response=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"image/png, application/json"},body:JSON.stringify({prompt,steps:4}),signal:AbortSignal.timeout(90000)});
   }catch(error){return json({error:"CLOUDFLARE_IMAGE_NETWORK_ERROR",message:String(error).slice(0,180)},503);}
   const contentType=(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
   if(!response.ok){
    const detail=(await response.text()).slice(0,700);
    const status=response.status===401||response.status===403?403:response.status===429?429:502;
    return json({error:status===403?"CLOUDFLARE_TOKEN_REJECTED":status===429?"CLOUDFLARE_DAILY_LIMIT":"CLOUDFLARE_IMAGE_FAILED",upstream_status:response.status,message:status===403?"توکن Cloudflare مجوز Workers AI Read/Run ندارد یا Account ID نادرست است.":status===429?"سهمیه رایگان روزانه Cloudflare تمام شده است.":"Cloudflare تصویر تولید نکرد: "+detail},status);
   }
   let bytes:Uint8Array|null=null;let outputType=contentType.startsWith("image/")?contentType:"image/png";
   if(contentType.startsWith("image/"))bytes=new Uint8Array(await response.arrayBuffer());
   else{
    const data=await response.json().catch(()=>null);
    const encoded=data?.result?.image??data?.image??null;
    const mime=String(data?.result?.mime_type||data?.mime_type||"image/jpeg");
    if(typeof encoded==="string"){
     const comma=encoded.indexOf(",");
     const clean=encoded.startsWith("data:")&&comma>=0?encoded.slice(comma+1):encoded;
     try{const binary=atob(clean);bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));outputType=mime;}catch{}
    }
   }
   if(!bytes||bytes.length<1000||bytes.length>20*1024*1024||!outputType.startsWith("image/"))return json({error:"CLOUDFLARE_INVALID_IMAGE",message:"Cloudflare پاسخ موفق داد اما فایل تصویر معتبر برنگرداند."},502);
   const signature=Array.from(bytes.slice(0,12));
   const validPng=signature[0]===137&&signature[1]===80&&signature[2]===78&&signature[3]===71;
   const validJpeg=signature[0]===255&&signature[1]===216&&signature[2]===255;
   const validWebp=signature[0]===82&&signature[1]===73&&signature[2]===70&&signature[8]===87&&signature[9]===69&&signature[10]===66&&signature[11]===80;
   if(!validPng&&!validJpeg&&!validWebp)return json({error:"CLOUDFLARE_INVALID_IMAGE_SIGNATURE"},502);
   outputType=validPng?"image/png":validJpeg?"image/jpeg":"image/webp";
   const extension=validPng?"png":validJpeg?"jpg":"webp";
   const path="generated/"+ownerUserId+"/"+crypto.randomUUID()+"."+extension;
   const uploaded=await sb.storage.from("cora-generated").upload(path,bytes,{contentType:outputType,cacheControl:"31536000",upsert:false});
   if(uploaded.error)return json({error:"CLOUDFLARE_IMAGE_STORAGE_FAILED",message:uploaded.error.message},502);
   await sb.from("api_connectors").update({status:"ready",last_error:null,last_checked_at:new Date().toISOString()}).eq("connector_code","cloudflare_workers_ai");
   const imageUrl=sb.storage.from("cora-generated").getPublicUrl(path).data.publicUrl;
   return json({ok:true,provider:"Cloudflare Workers AI · FLUX.1 Schnell",model,width:1024,height:1024,bytes:bytes.length,url:imageUrl});
  }
  if(action==="bytez_models"){
   if(!secretClient)return json({error:"SERVER_CONFIG_MISSING",message:"دسترسی امن به کلید Bytez پیکربندی نشده است."},500);
   const secret=await secretClient.rpc("get_vault_secret",{secret_name:"BYTEZ_API_KEY"});
   const bytezKey=String(secret.data||"").trim();
   if(secret.error||!bytezKey)return json({error:"BYTEZ_KEY_MISSING",message:"کلید Bytez در مخزن امن پیدا نشد."},503);
   const response=await fetch("https://api.bytez.com/models/v2/list/models?task=text-to-image",{headers:{Authorization:bytezKey,Accept:"application/json"},signal:AbortSignal.timeout(20000)});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)return json({error:"BYTEZ_MODELS_FAILED",upstream_status:response.status,details:data.error||data.message||null},response.status===401?401:502);
   return json({ok:true,provider:"Bytez",task:"text-to-image",models:data.output||data.models||data});
  }
  if(action==="bytez_generate"){
   const modelId=typeof body.modelId==="string"?body.modelId.trim():"";
   const prompt=typeof body.prompt==="string"?body.prompt.trim():"";
   if(!modelId.includes("/")||modelId.includes("..")||!prompt||prompt.length>5000)return json({error:"INVALID_BYTEZ_REQUEST"},400);
   if(!secretClient)return json({error:"SERVER_CONFIG_MISSING"},500);
   const secret=await secretClient.rpc("get_vault_secret",{secret_name:"BYTEZ_API_KEY"});
   const bytezKey=String(secret.data||"").trim();
   if(secret.error||!bytezKey)return json({error:"BYTEZ_KEY_MISSING"},503);
   let response:Response;
   try{response=await fetch("https://api.bytez.com/models/v2/"+modelId,{method:"POST",headers:{Authorization:bytezKey,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({text:prompt}),signal:AbortSignal.timeout(120000)});}
   catch(error){return json({error:"BYTEZ_UNAVAILABLE",message:String(error).slice(0,180)},503);}
   const responseText=await response.text();
   let data:any={};
   try{data=responseText?JSON.parse(responseText):{};}catch{data={message:responseText.slice(0,500)};}
   if(!response.ok||data.error){
    const detail=String(data.error||data.message||responseText||"Unknown Bytez error").slice(0,500);
    const mappedStatus=response.status===401?401:response.status===402?402:response.status===429?429:response.status>=500?503:502;
    const message=response.status===401?"کلید Bytez رد شد؛ احراز هویت API را بررسی کن.":response.status===402?"اعتبار Bytez کافی نیست؛ محدودیت پرداخت قابل دورزدن نیست.":response.status===429?"Bytez موقتاً به سقف درخواست رسیده؛ بعداً دوباره تلاش می‌شود.":"Bytez در حال حاضر درخواست تولید را رد کرد.";
    console.warn("[cora-image-generator] Bytez generation rejected",response.status,detail);
    return json({error:"BYTEZ_GENERATION_FAILED",provider:"Bytez",upstream_status:response.status,details:detail,message},mappedStatus);
   }
   const output=data.output??data.result??data;
   let imageUrl:string|null=null;
   let imageData:string|null=null;
   const inspectOutput=(value:any):void=>{
    if(imageUrl||imageData||value==null)return;
    if(typeof value==="string"){
     const text=value.trim();
     if(/^https:\/\//i.test(text))imageUrl=text;
     else if(/^data:image\//i.test(text))imageData=text;
     else if(text.length>1000&&/^[A-Za-z0-9+/=]+$/.test(text))imageData="data:image/png;base64,"+text;
     return;
    }
    if(Array.isArray(value)){for(const item of value)inspectOutput(item);return;}
    if(typeof value==="object"){
     for(const key of ["url","image_url","image","images","output","data","base64"])if(key in value)inspectOutput(value[key]);
    }
   };
   inspectOutput(output);
   let bytes:Uint8Array|null=null;let contentType="image/png";
   if(imageData){
    const match=(imageData as string).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if(match){contentType=match[1];const raw=atob(match[2]);bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));}
   }else if(imageUrl){
    try{
     const u=new URL(imageUrl);if(u.protocol!=="https:")throw new Error("invalid image URL");
     const imageResponse=await fetch(u.href,{signal:AbortSignal.timeout(30000)});
     if(!imageResponse.ok)throw new Error("image download HTTP "+imageResponse.status);
     contentType=(imageResponse.headers.get("content-type")||"image/png").split(";")[0];
     if(!contentType.startsWith("image/"))throw new Error("Bytez output is not an image");
     bytes=new Uint8Array(await imageResponse.arrayBuffer());
    }catch(error){return json({error:"BYTEZ_IMAGE_DOWNLOAD_FAILED",message:String(error).slice(0,160)},502);}
   }
   if(!bytes||bytes.length<1000||bytes.length>20*1024*1024)return json({error:"BYTEZ_OUTPUT_NOT_IMAGE",message:"Bytez پاسخ داد اما خروجی تصویری معتبر تحویل نداد.",output_type:typeof output},502);
   const ext=contentType.includes("webp")?"webp":contentType.includes("jpeg")?"jpg":"png";
   const path="generated/"+ownerUserId+"/"+crypto.randomUUID()+"."+ext;
   const uploaded=await sb.storage.from("cora-generated").upload(path,bytes,{contentType,cacheControl:"31536000",upsert:false});
   if(uploaded.error)return json({error:"BYTEZ_IMAGE_STORAGE_FAILED",message:uploaded.error.message},502);
   const url=sb.storage.from("cora-generated").getPublicUrl(path).data.publicUrl;
   return json({ok:true,provider:"Bytez",model:modelId,url,contentType,bytes:bytes.length});
  }
  if(action==="interpret_prompt"){
   const source=typeof body.prompt==="string"?body.prompt.trim():"";
   if(!source||source.length>1600)return json({ok:false,error:"INVALID_PROMPT"},400);
   const normalized=source.normalize("NFKC").replace(/[\u200c\u064b-\u065f]/g," ").replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
   const numberWords:any={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,"یک":1,"دو":2,"سه":3,"چهار":4,"پنج":5,"شش":6,"هفت":7,"هشت":8,"نه":9,"ده":10};
   const countMatch=normalized.match(/(?:exactly\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده)\s*[-–]?\s*(?:stages?|steps?|panels?|frames?|مرحله(?:ها|ی|ای)?|گام(?:ها|ی|ای)?)/i);
   const requestedCount=countMatch?(Number(countMatch[1])||numberWords[countMatch[1].toLowerCase()]):0;
   const sequenceHint=requestedCount===7&&/butterfl|پروانه/i.test(source)
    ?" For this seven-stage butterfly life cycle, use this exact order: egg; hatching larva; early small caterpillar; mature large caterpillar; chrysalis; butterfly emerging from chrysalis; fully formed adult butterfly. The stage 1 image_prompt MUST explicitly describe one single small smooth pale-cream oval butterfly egg visibly attached to the underside of a green leaf in an extreme macro scientific photograph; it must NOT be a flower, petal, bud, seed, cluster, or white blossom. Stage 2 must show a tiny newly hatched caterpillar emerging from the cracked egg shell. Stage 3 must show a small clearly segmented caterpillar on the leaf. Stage 4 must show a larger mature segmented caterpillar. Stage 5 must show one chrysalis attached beneath a stem, with no caterpillar. Stage 6 must show a butterfly emerging from the chrysalis with folded damp wings. Stage 7 must show the fully formed adult butterfly with its wings open. Keep all seven prompts literal, visually distinct, chronological, and scientifically recognizable; never replace a life stage with a symbolic object."
    :"";
   const panelInstruction=requestedCount>=2&&requestedCount<=10
    ?" The user requires exactly "+requestedCount+" sequential stages. Return a panels array with exactly "+requestedCount+" objects. Each object must have title_fa, a short Persian stage label, and image_prompt, a concise English prompt for one standalone image of only that stage. Make every stage visually distinct and chronologically correct. Do not describe a collage, grid, or multiple panels inside an individual image_prompt."+sequenceHint
    :" Return panels as an empty array because no exact number of stages was requested.";
   const instruction="You are a precise visual planning compiler. Convert the user's request into a concise English overall style prompt and, when an exact count is requested, a structured sequence of individual scene prompts. Preserve the actual requested subject, action, people, objects, setting, and style. Do not change the subject or invent unrelated elements. The image_prompt field must describe only shared visual style and context, under 80 words, without instructions for a grid or collage. Each panel image_prompt must describe one single scene, with natural anatomy and clear recognizable subjects where people appear. Return only one valid JSON object with fields image_prompt (string) and panels (array)."+panelInstruction;
   let imagePrompt="";
   let panels:any[]=[];
   let interpreterModel="";
   let lastUpstreamStatus=0;
   const interpreterModels=["configured-google-gemini","nvidia/nemotron-3.5-super-vl:free"];
   for(const model of interpreterModels){
    try{
     let response:Response;
     let providerLabel=model;
     if(model==="configured-google-gemini"){
      const providerResult=await sb.from("model_providers").select("base_url,api_key_secret_name,is_enabled,status,config").eq("provider_code","google_gemini").maybeSingle();
      const provider=providerResult.data;
      if(providerResult.error||!provider||provider.is_enabled!==true||provider.status!=="ready")continue;
      const secretName=String(provider.api_key_secret_name||"");
      let geminiKey=secretName&&!secretName.startsWith("vault:")?(Deno.env.get(secretName)||""):"";
      if(secretName.startsWith("vault:")&&secretClient){
       const secretResult=await secretClient.rpc("iridium_read_provider_secret",{p_provider_code:"google_gemini"});
       if(!secretResult.error&&typeof secretResult.data==="string")geminiKey=secretResult.data;
      }
      if(!geminiKey)continue;
      const cfg=provider.config&&typeof provider.config==="object"?provider.config:{};
      const geminiModel=typeof cfg.default_model==="string"&&cfg.default_model.trim()?cfg.default_model.trim():"gemini-2.5-flash";
      const baseText=String(provider.base_url||"https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/,"");
      const endpoint=new URL(baseText+"/models/"+encodeURIComponent(geminiModel)+":generateContent");
      if(endpoint.protocol!=="https:")continue;
      response=await fetch(endpoint.href,{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json","x-goog-api-key":geminiKey},body:JSON.stringify({
       systemInstruction:{parts:[{text:instruction}]},
       contents:[{role:"user",parts:[{text:source}]}],
       generationConfig:{maxOutputTokens:2048,responseMimeType:"application/json",thinkingConfig:{thinkingLevel:"LOW"}}
      }),signal:AbortSignal.timeout(30000)});
      providerLabel="Google Gemini · "+geminiModel;
     }else{
      const requestBody:any={model,temperature:0.1,max_tokens:2048,reasoning:{effort:"none"},messages:[{role:"system",content:instruction},{role:"user",content:source}],response_format:{type:"json_object"}};
      response=await fetch("https://ai-gateway.kilo.ai/api/v1/chat/completions",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify(requestBody),signal:AbortSignal.timeout(30000)});
     }
     if(!response.ok){lastUpstreamStatus=response.status;continue;}
     const data=await response.json().catch(()=>null);
     const message=data?.choices?.[0]?.message||{};
     const rawContent=model==="configured-google-gemini"
      ? (data?.candidates?.[0]?.content?.parts||[]).filter((part:any)=>typeof part?.text==="string"&&part.thought!==true).map((part:any)=>part.text).join("\\n")
      : message.content;
     const content=(typeof rawContent==="string"?rawContent:Array.isArray(rawContent)?rawContent.map((part:any)=>typeof part==="string"?part:part?.text||"").join("\\n"):String(rawContent||"")).trim();
     if(message.refusal||/متأسفانه|متاسفانه|نمی‌توانم|نمی‌تونم|cannot help|can't help|not allowed|explicit sexual/i.test(content)){
      return json({ok:false,error:"PROMPT_REFUSED",message:"پردازشگر زبانی درخواست را نپذیرفت؛ هیچ تصویری ساخته نشد."},422);
     }
     let parsed:any=null;
     try{parsed=JSON.parse(content);}catch{
      const first=content.indexOf("{"),last=content.lastIndexOf("}");
      if(first>=0&&last>first){try{parsed=JSON.parse(content.slice(first,last+1));}catch{}}
     }
     const candidate=typeof parsed?.image_prompt==="string"?parsed.image_prompt.trim():"";
     if(candidate.length>=40&&candidate.length<=1400){
      imagePrompt=candidate;
      interpreterModel=providerLabel;
      const rawPanels=Array.isArray(parsed?.panels)?parsed.panels:[];
      if(requestedCount>=2&&requestedCount<=10){
       if(rawPanels.length!==requestedCount)return json({ok:false,error:"PANEL_PLAN_COUNT_MISMATCH",requested_count:requestedCount,received_count:rawPanels.length,message:"مدل نتوانست دقیقاً "+requestedCount+" مرحله متمایز بسازد؛ برای جلوگیری از تصویر با تعداد اشتباه، تولید متوقف شد."},422);
       const seen=new Set<string>();
       const seenPrompts=new Set<string>();
       const isButterflySequence=requestedCount===7&&/butterfl|پروانه/i.test(source);
       const butterflyTitles=["تخم پروانه","لارو تازه‌متولد","کرم کوچک","کرم بالغ","شفیره","خروج پروانه","پروانه بالغ"];
       for(let index=0;index<rawPanels.length;index++){
        const item=rawPanels[index]||{};
        const title=isButterflySequence?butterflyTitles[index]:String(item.title_fa||item.title||"").trim();
        const panelPrompt=String(item.image_prompt||"").trim();
        const key=title.normalize("NFKC").toLowerCase();
        const promptKey=panelPrompt.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
        if(title.length<1||title.length>80||panelPrompt.length<30||panelPrompt.length>500||seen.has(key)||seenPrompts.has(promptKey)){
         return json({ok:false,error:"INVALID_PANEL_PLAN",requested_count:requestedCount,message:"شرح مراحل تصویر ناقص یا تکراری بود؛ هیچ تصویر ناقصی تولید نشد."},422);
        }
        seen.add(key);
        seenPrompts.add(promptKey);
        panels.push({title,image_prompt:panelPrompt});
       }
      }
      break;
     }
    }catch(error){
     console.warn("[cora-image-generator] prompt interpreter unavailable",model,String(error).slice(0,160));
    }
   }
   if(!imagePrompt){
    return json({ok:false,error:"PROMPT_INTERPRETER_UNAVAILABLE",upstream_status:lastUpstreamStatus||null,message:"پردازشگر زبانی رایگان فعلاً پاسخ معتبر نداد؛ برای جلوگیری از تولید تصویر بی‌ربط، درخواست متوقف شد."},503);
   }
   if(imagePrompt.length>1400||imagePrompt.split(/\s+/).length>100)return json({ok:false,error:"PROMPT_INTERPRETER_OUTPUT_TOO_LONG",message:"دستور تصویری از ظرفیت موتور تصویر بیشتر است؛ برای جلوگیری از حذف جزئیات، تصویر ساخته نشد."},422);
   return json({ok:true,image_prompt:imagePrompt,panels,requested_count:requestedCount,interpreter:"Kilo · Nemotron Free",model:interpreterModel,source_length:source.length,cost:0});
  }
  if(action==="submit"){
   const prompt=typeof body.prompt==="string"?body.prompt.trim().slice(0,1800):"";if(!prompt)return json({error:"PROMPT_REQUIRED"},400);
   const width=Number(body.width)||512,height=Number(body.height)||512;
   if(![width,height].every(v=>Number.isInteger(v)&&v>=512&&v<=3072&&v%64===0))return json({error:"INVALID_DIMENSIONS",message:"حداکثر وضوح مستقیم AI Horde برابر 3072 پیکسل در هر ضلع است."},400);
   const payload:any={prompt,models:["stable_diffusion"],params:{width,height,steps:24,cfg_scale:6,n:1,sampler_name:"k_euler",karras:true},nsfw:false,censor_nsfw:true,trusted_workers:false,r2:true,shared:true,replacement_filter:false,slow_workers:true,allow_downgrade:true};
   const submitted=await submitFreeStableDiffusion(payload);
   if(!submitted.ok)return json({error:submitted.error,message:submitted.message,kudos_quote:null,requested:{width,height}},submitted.status);
   return json({ok:true,id:submitted.id,kudos:0,anonymous:true,quoted_kudos:submitted.quoted_kudos??null,provider:"AI Horde · anonymous free Stable Diffusion",requested:{width,height},message:"درخواست ناشناس رایگان AI Horde وارد صف شد؛ حساب یا اعتبار kudos کاربر استفاده نمی‌شود."},202);
  }
  if(action==="cancel"){
   const id=typeof body.id==="string"?body.id.trim():"";
   if(!/^[a-f0-9-]{12,64}$/i.test(id))return json({error:"INVALID_JOB_ID"},400);
   try{
    const response=await fetch(base+"/generate/status/"+encodeURIComponent(id),{method:"DELETE",headers:{apikey:apiKey,"Client-Agent":agent},signal:AbortSignal.timeout(15000)});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)return json({error:"HORDE_CANCEL_FAILED",upstream_status:response.status},502);
    return json({ok:true,cancelled:true,waiting:Number(data.waiting||0),processing:Number(data.processing||0),finished:Number(data.finished||0)});
   }catch(error){return json({error:"HORDE_CANCEL_UNAVAILABLE",message:String(error).slice(0,140)},503);}
  }
  if(action==="check"){
   const id=typeof body.id==="string"?body.id.trim():"";if(!/^[a-f0-9-]{12,64}$/i.test(id))return json({error:"INVALID_JOB_ID"},400);
   let response:Response;
   try{response=await fetch(base+"/generate/check/"+encodeURIComponent(id),{headers:{apikey:apiKey,"Client-Agent":agent},signal:AbortSignal.timeout(15000)});}
   catch(error){console.warn("[cora-image-generator] AI Horde check unavailable",String(error).slice(0,160));return json({error:"HORDE_CHECK_UNAVAILABLE",message:"وضعیت صف رایگان موقتاً قابل دریافت نیست."},503);}
   const data=await response.json().catch(()=>({}));if(!response.ok)return json({error:"HORDE_CHECK_FAILED",upstream_status:response.status},503);
   return json({ok:true,done:data.done===true||Number(data.finished||0)>=1,finished:Number(data.finished||0),processing:Number(data.processing||0),waiting:Number(data.waiting||0),wait_time:data.wait_time??null,queue_position:data.queue_position??null,faulted:data.faulted===true});
  }
  if(action==="status"){
   const id=typeof body.id==="string"?body.id.trim():"";if(!/^[a-f0-9-]{12,64}$/i.test(id))return json({error:"INVALID_JOB_ID"},400);
   let response:Response;
   try{response=await fetch(base+"/generate/status/"+encodeURIComponent(id),{headers:{apikey:apiKey,"Client-Agent":agent},signal:AbortSignal.timeout(15000)});}
   catch(error){console.warn("[cora-image-generator] AI Horde status unavailable",String(error).slice(0,160));return json({error:"HORDE_STATUS_UNAVAILABLE",message:"نتیجه موتور رایگان موقتاً قابل دریافت نیست."},503);}
   const data=await response.json().catch(()=>({}));if(!response.ok)return json({error:"HORDE_STATUS_FAILED",upstream_status:response.status},503);
   const images=Array.isArray(data.generations)?(await Promise.all(data.generations.map(async(g:any)=>{
    let imageUrl:string|null=null;try{const u=new URL(String(g.img||""));if(u.protocol==="https:"&&(u.hostname==="aihorde.net"||u.hostname.endsWith(".aihorde.net")||u.hostname==="r2.dev"||u.hostname.endsWith(".r2.dev")||u.hostname==="r2.cloudflarestorage.com"||u.hostname.endsWith(".r2.cloudflarestorage.com")))imageUrl=u.href;}catch{}
    if(imageUrl){try{const imageResponse=await fetch(imageUrl,{signal:AbortSignal.timeout(25000)});const contentType=(imageResponse.headers.get("content-type")||"").split(";")[0].toLowerCase();if(imageResponse.ok&&contentType.startsWith("image/")){const bytes=new Uint8Array(await imageResponse.arrayBuffer());if(bytes.length>1000&&bytes.length<=20*1024*1024){const ext=contentType==="image/png"?"png":contentType==="image/webp"?"webp":"jpg";const path="generated/"+ownerUserId+"/"+crypto.randomUUID()+"."+ext;const uploaded=await sb.storage.from("cora-generated").upload(path,bytes,{contentType,cacheControl:"31536000",upsert:false});if(!uploaded.error)imageUrl=sb.storage.from("cora-generated").getPublicUrl(path).data.publicUrl||imageUrl;}}}catch{}}
    return{url:imageUrl,seed:g.seed??null,worker:g.worker_name??null,model:g.model??null};
   }))).filter((g:any)=>g.url):[];
   return json({ok:true,done:data.done===true||Number(data.finished||0)>=1,wait_time:data.wait_time??null,queue_position:data.queue_position??null,images,faulted:data.faulted===true});
  }

  if(action==="browser_status"){
   if(!secretClient)return json({ok:false,configured:false,error:"SERVER_SECRET_STORE_UNAVAILABLE",message:"مخزن امن کلیدها در دسترس نیست."},503);
   const connector=await sb.from("api_connectors").select("enabled,status").eq("connector_code","browserless").maybeSingle();
   if(connector.error)return json({ok:false,configured:false,error:"CONNECTOR_LOOKUP_FAILED"},503);
   if(!connector.data||connector.data.enabled!==true)return json({ok:true,configured:false,reason:"CONNECTOR_NOT_CONFIGURED",message:"برای فعال‌کردن مرورگر ابری، اتصال Browserless را در بخش اتصال‌ها ثبت کن."});
   const secret=await secretClient.rpc("iridium_read_api_connector_secret",{p_connector_code:"browserless"});
   const token=typeof secret.data==="string"?secret.data.trim():"";
   return json({ok:true,configured:!!token&&connector.data.status==="ready",provider:"Browserless",status:connector.data.status,reason:token?"READY":"TOKEN_MISSING"});
  }
  if(action==="browser_generate"){
   const prompt=typeof body.prompt==="string"?body.prompt.trim():"";
   if(!prompt||prompt.length>1800)return json({error:"INVALID_PROMPT"},400);
   if(!secretClient)return json({error:"SERVER_SECRET_STORE_UNAVAILABLE",message:"مخزن امن کلیدها در دسترس نیست."},503);
   const connector=await sb.from("api_connectors").select("enabled,status").eq("connector_code","browserless").maybeSingle();
   if(connector.error||!connector.data||connector.data.enabled!==true||connector.data.status!=="ready")return json({error:"BROWSERLESS_NOT_CONFIGURED",message:"مرورگر خودکار هنوز پیکربندی نشده است. در تنظیمات ← اتصال‌ها، اتصال Browserless را با کد browserless و کلید API ثبت کن."},503);
   const secret=await secretClient.rpc("iridium_read_api_connector_secret",{p_connector_code:"browserless"});
   const browserToken=typeof secret.data==="string"?secret.data.trim():"";
   if(secret.error||!browserToken)return json({error:"BROWSERLESS_TOKEN_MISSING",message:"کلید Browserless در Vault پیدا نشد."},503);
   const sites=[
    {name:"Craiyon",url:"https://www.craiyon.com/"},
    {name:"FreeImgGen",url:"https://freeimggen.com/"},
    {name:"FreeAIImage",url:"https://freeaiimage.net/"}
   ];
   const browserCode = String.raw`export default async ({ page, context }) => {
 const prompt = String(context.prompt || "").slice(0, 1800);
 const url = String(context.url || "");
 await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
 await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
 await new Promise(resolve => setTimeout(resolve, 2500));
 const gate = await page.evaluate(() => {
  const text = (document.body?.innerText || "").slice(0, 12000).toLowerCase();
  return /captcha|verify you are human|robot check|sign in to continue|log in to generate|subscribe to generate/.test(text);
 });
 if (gate) return { ok:false, reason:"LOGIN_OR_HUMAN_CHECK", title:await page.title() };
 const before = await page.evaluate(() => Array.from(document.images).map(x => x.currentSrc || x.src));
 const field = await page.evaluate(() => {
  const visible = el => { const r=el.getBoundingClientRect(), s=getComputedStyle(el); return r.width>120 && r.height>18 && s.visibility!=="hidden" && s.display!=="none"; };
  const els = Array.from(document.querySelectorAll("textarea,input[type=text],input:not([type]),[contenteditable=true]")).filter(visible);
  const scored = els.map((el,i) => {
   const label = [el.getAttribute("placeholder"),el.getAttribute("aria-label"),el.getAttribute("name"),el.getAttribute("title"),el.id].join(" ").toLowerCase();
   const score = (/prompt|describe|image|what|text|تصویر|توضیح/.test(label)?10:0) - (/search|email|name|login/.test(label)?20:0) + (el.tagName==="TEXTAREA"?3:0);
   return {el,score,i};
  }).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score);
  if (!scored.length) return false;
  scored[0].el.setAttribute("data-iridium-prompt","1");
  return true;
 });
 if (!field) return { ok:false, reason:"PROMPT_FIELD_NOT_FOUND", title:await page.title() };
 await page.$eval('[data-iridium-prompt="1"]',(el,value)=>{
  if(el.isContentEditable){el.textContent=value;}else{
   const proto=el.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
   const setter=Object.getOwnPropertyDescriptor(proto,"value")?.set;
   if(setter)setter.call(el,value);else el.value=value;
  }
  el.dispatchEvent(new Event("input",{bubbles:true}));
  el.dispatchEvent(new Event("change",{bubbles:true}));
 },prompt);
 const clicked = await page.evaluate(() => {
  const visible = el => { const r=el.getBoundingClientRect(),s=getComputedStyle(el); return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"; };
  const buttons=Array.from(document.querySelectorAll("button,input[type=submit],[role=button]")).filter(visible);
  const b=buttons.map(el=>({el,text:[el.innerText,el.textContent,el.getAttribute("aria-label"),el.getAttribute("title"),el.value].join(" ").trim().toLowerCase()}))
   .filter(x=>/generate|create|draw|imagine|make image|اجرا|بساز|تولید|ایجاد/.test(x.text)&&!/login|sign|subscribe|upgrade|download/.test(x.text))
   .sort((a,b)=>b.text.length-a.text.length)[0];
  if(!b)return false;
  b.el.click(); return true;
 });
 if (!clicked) return { ok:false, reason:"GENERATE_BUTTON_NOT_FOUND", title:await page.title() };
 const deadline=Date.now()+16000;
 while(Date.now()<deadline){
  await new Promise(resolve=>setTimeout(resolve,1400));
  const found=await page.evaluate(beforeList=>{
   const beforeSet=new Set(beforeList);
   const imgs=Array.from(document.images).filter(img=>{
    const r=img.getBoundingClientRect(),s=getComputedStyle(img),src=img.currentSrc||img.src;
    return r.width>120&&r.height>120&&img.complete&&img.naturalWidth>=384&&img.naturalHeight>=384&&s.display!=="none"&&s.visibility!=="hidden"&&src&&!beforeSet.has(src);
   }).sort((a,b)=>(b.naturalWidth*b.naturalHeight)-(a.naturalWidth*a.naturalHeight));
   const img=imgs[0]; if(!img)return false;
   img.setAttribute("data-iridium-result","1"); return true;
  },before);
  if(found){
   const image=await page.$('[data-iridium-result="1"]');
   if(image){const bytes=await image.screenshot({type:"png"});return bytes;}
  }
  const blocked=await page.evaluate(()=>/captcha|verify you are human|sign in to continue|log in to generate/.test((document.body?.innerText||"").slice(0,10000).toLowerCase()));
  if(blocked)return {ok:false,reason:"LOGIN_OR_HUMAN_CHECK",title:await page.title()};
 }
 return {ok:false,reason:"IMAGE_RESULT_TIMEOUT",title:await page.title()};
};`;
   const failures=[];
   for(const site of sites){
    try{
     const response=await fetch("https://production-sfo.browserless.io/function?token="+encodeURIComponent(browserToken),{method:"POST",headers:{"Content-Type":"application/json","Accept":"image/png, application/json"},body:JSON.stringify({code:browserCode,context:{url:site.url,prompt}}),signal:AbortSignal.timeout(30000)});
     const type=(response.headers.get("content-type")||"").toLowerCase();
     if(response.ok&&type.includes("image/")){
      const bytes=new Uint8Array(await response.arrayBuffer());
      if(bytes.length<1000||bytes.length>20*1024*1024){failures.push(site.name+": invalid image size");continue;}
      const path="generated/"+ownerUserId+"/"+crypto.randomUUID()+".png";
      const uploaded=await sb.storage.from("cora-generated").upload(path,bytes,{contentType:"image/png",cacheControl:"31536000",upsert:false});
      if(uploaded.error)return json({error:"BROWSER_IMAGE_STORAGE_FAILED",message:uploaded.error.message},502);
      const imageUrl=sb.storage.from("cora-generated").getPublicUrl(path).data.publicUrl;
      return json({ok:true,provider:site.name+" · Browserless browser automation",url:imageUrl,contentType:"image/png",bytes:bytes.length,automated:true});
     }
     const result=await response.json().catch(()=>({}));
     failures.push(site.name+": "+String(result.reason||result.message||("HTTP "+response.status)).slice(0,90));
    }catch(error){failures.push(site.name+": "+String(error).slice(0,90));}
   }
   return json({error:"BROWSER_IMAGE_GENERATION_FAILED",message:"مرورگر ابری به خروجی تصویری معتبر نرسید. "+failures.join("؛ "),attempts:failures.length},502);
  }
  return json({error:"UNKNOWN_ACTION"},400);
 }catch(error){console.error("[cora-image-generator] unexpected request failure",action,String(error).slice(0,180));return json({error:"INTERNAL_ERROR",message:"پردازش درخواست در سرور ناموفق بود؛ دوباره تلاش کن."},500);}
});