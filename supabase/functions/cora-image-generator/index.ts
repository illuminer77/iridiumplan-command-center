import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
 const authorization=req.headers.get("Authorization");if(!authorization?.startsWith("Bearer "))return json({error:"AUTH_REQUIRED"},401);
 const url=Deno.env.get("SUPABASE_URL");const key=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY");if(!url||!key)return json({error:"SERVER_CONFIG_MISSING"},500);
 const sb=createClient(url,key,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authError}=await sb.auth.getUser(authorization.slice(7).trim());if(authError||!auth.user)return json({error:"SESSION_INVALID"},401);
 const ownerUserId=auth.user.id;
 const {data:profile,error:profileError}=await sb.from("user_profiles").select("account_role,is_active").eq("user_id",ownerUserId).single();
 if(profileError||!profile||profile.account_role!=="owner"||profile.is_active!==true)return json({error:"OWNER_ACCESS_REQUIRED"},403);
 let body:Record<string,unknown>;try{body=await req.json();if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"INVALID_JSON"},400);}catch{return json({error:"INVALID_JSON"},400);}
 const action=typeof body.action==="string"?body.action:"";const apiKey="0000000000";const base="https://aihorde.net/api/v2";const agent="Iridiumplan-CORA:1.1:owner-integration";
  async function generatePollinationsClassic(prompt:string,width=768,height=768){
  let lastError:any=null;
  const scale=Math.min(1,768/Math.max(width,height));
  const outWidth=Math.max(256,Math.round(width*scale/64)*64);
  const outHeight=Math.max(256,Math.round(height*scale/64)*64);
  for(let attempt=1;attempt<=2;attempt++){
   try{
    const url=new URL("https://image.pollinations.ai/prompt/"+encodeURIComponent(prompt.slice(0,1600)));
    url.searchParams.set("width",String(outWidth));url.searchParams.set("height",String(outHeight));url.searchParams.set("seed",String(Math.floor(Math.random()*1000000000)));url.searchParams.set("nologo","true");
    const response=await fetch(url.href,{headers:{Accept:"image/jpeg,image/png,image/webp","User-Agent":"Iridiumplan-CORA/1.0"},signal:AbortSignal.timeout(45000),redirect:"follow"});
    const contentType=(response.headers.get("content-type")||"").split(";")[0].toLowerCase();
    if((response.status===429||response.status===503)&&attempt<2){
     const rawDelay=response.headers.get("retry-after")||"";
     const parsedDelay=Number(rawDelay);
     const retrySeconds=Number.isFinite(parsedDelay)&&parsedDelay>0?parsedDelay:response.status===429?45:10;
     const delay=Math.max(2,Math.min(response.status===429?45:15,retrySeconds));
     await new Promise(resolve=>setTimeout(resolve,delay*1000));
     continue;
    }
    if(!response.ok||!contentType.startsWith("image/")){
     const retryAfter=response.headers.get("retry-after");
     return{ok:false,error:"POLLINATIONS_GENERATION_FAILED",status:response.status,retryAfter,message:"سرویس رایگان تصویر در دسترس نبود (HTTP "+response.status+")."};
    }
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length<1000||bytes.length>12*1024*1024)return{ok:false,error:"POLLINATIONS_IMAGE_SIZE_INVALID",message:"پاسخ موتور تصویر ناقص بود."};
    const isJpeg=bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
    const isPng=bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47;
    const isWebp=bytes[0]===0x52&&bytes[1]===0x49&&bytes[2]===0x46&&bytes[3]===0x46&&bytes[8]===0x57&&bytes[9]===0x45&&bytes[10]===0x42&&bytes[11]===0x50;
    if(!isJpeg&&!isPng&&!isWebp)return{ok:false,error:"POLLINATIONS_IMAGE_FORMAT_INVALID",message:"موتور تصویر فایل تصویری معتبری برنگرداند."};
    const ext=isPng?"png":isWebp?"webp":"jpg";
    const path="generated/"+ownerUserId+"/"+crypto.randomUUID()+"."+ext;
    const uploaded=await sb.storage.from("cora-generated").upload(path,bytes,{contentType,cacheControl:"3600",upsert:false});
    if(uploaded.error)return{ok:false,error:"IMAGE_STORAGE_FAILED",message:uploaded.error.message};
    const publicUrl=sb.storage.from("cora-generated").getPublicUrl(path).data.publicUrl;
    if(!publicUrl)return{ok:false,error:"IMAGE_PUBLIC_URL_FAILED"};
    return{ok:true,image:{url:publicUrl,provider:"Pollinations Classic · Sana (free, no key)",width:outWidth,height:outHeight},message:"تصویر با موتور رایگان Sana ساخته و در فضای ابری ذخیره شد."};
   }catch(error){lastError=error;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,5000));}
  }
  return{ok:false,error:"POLLINATIONS_UPSTREAM_UNAVAILABLE",message:lastError instanceof Error?lastError.message:"سرویس رایگان تصویر پاسخ نداد."};
 }
 async function submitFreeStableDiffusion(payload:Record<string,unknown>){
  const headers={apikey:apiKey,"Content-Type":"application/json","Client-Agent":agent};
  const quoteResponse=await fetch(base+"/generate/async",{method:"POST",headers,body:JSON.stringify({...payload,dry_run:true}),signal:AbortSignal.timeout(20000)});
  const quote=await quoteResponse.json().catch(()=>({}));
  const quoted=Number(quote.kudos);
  if(!quoteResponse.ok||!Number.isFinite(quoted))return{ok:false,status:502,error:"FREE_QUOTE_UNAVAILABLE",message:"هزینه رایگان موتور Stable Diffusion قابل تأیید نیست؛ برای جلوگیری از هرگونه مصرف اعتبار، درخواست ارسال نشد."};
  if(quoted!==0)return{ok:false,status:429,error:"FREE_CAPACITY_UNAVAILABLE",message:"در حال حاضر این درخواست Stable Diffusion رایگان نیست؛ هیچ درخواستی وارد صف نشد و هیچ اعتباری مصرف نشد.",kudos_quote:quoted};
  const response=await fetch(base+"/generate/async",{method:"POST",headers,body:JSON.stringify({...payload,dry_run:false}),signal:AbortSignal.timeout(30000)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.id){
   const msg=data.message||data.errors?.[0]?.message||"AI Horde request failed";
   return{ok:false,status:response.status===403?429:502,error:"STABLE_DIFFUSION_SUBMIT_FAILED",message:/kudos|upfront/i.test(String(msg))?"ظرفیت رایگان در لحظه ارسال تغییر کرد؛ درخواست رد شد و اعتباری مصرف نشد.":msg};
  }
  return{ok:true,status:202,id:data.id,kudos:data.kudos??0};
 }
 try{
  if(action==="interpret_prompt"){
   const source=typeof body.prompt==="string"?body.prompt.trim():"";
   if(!source||source.length>1600)return json({ok:false,error:"INVALID_PROMPT"},400);
   const hordeBase="https://aihorde.net/api";
   const headers={apikey:apiKey,"Client-Agent":agent,"Content-Type":"application/json"};
   const listResponse=await fetch(hordeBase+"/v2/status/models?type=text",{headers,signal:AbortSignal.timeout(15000)});
   if(!listResponse.ok)return json({ok:false,error:"TEXT_MODELS_UNAVAILABLE"},503);
   const list=await listResponse.json().catch(()=>[]);
   const models=Array.isArray(list)?list.filter((m:any)=>Number(m.count)>0).sort((a:any,b:any)=>Number(a.eta||0)-Number(b.eta||0)):[];
   if(!models.length)return json({ok:false,error:"NO_FREE_TEXT_WORKERS"},503);
   const instruction=[
    "You are a precise semantic compiler for an image-generation model.",
    "Convert the user's request into a detailed, unambiguous English visual prompt.",
    "Preserve the requested subject, actions, relationships, quantities, stages, objects, environment and style. Do not change the subject or invent unrelated elements.",
    "If an exact number of stages is requested in one image, specify exactly that number of separate sequential panels.",
    "For people, require clear recognizable faces and anatomically natural bodies, hands, and limbs.",
    "Return only one JSON object with one string field named image_prompt.",
    "REQUEST: "+JSON.stringify(source),
    "JSON:"
   ].join("\\n");
   let payload:any=null,quote:any=null,model="any-online-text-worker";
   const basePayload={prompt:instruction,params:{max_length:512,max_context_length:2048,temperature:0.15,top_p:0.9,n:1},slow_workers:true,allow_downgrade:true,dry_run:true};
   for(const candidate of models.slice(0,20)){
    const candidatePayload={...basePayload,models:[candidate.name]};
    const response=await fetch(hordeBase+"/v2/generate/text/async",{method:"POST",headers,body:JSON.stringify(candidatePayload),signal:AbortSignal.timeout(15000)});
    const result=await response.json().catch(()=>({}));
    if(response.ok&&Number(result.kudos)===0){payload=candidatePayload;quote=result;model=String(candidate.name);break;}
   }
   if(!payload){
    const response=await fetch(hordeBase+"/v2/generate/text/async",{method:"POST",headers,body:JSON.stringify(basePayload),signal:AbortSignal.timeout(15000)});
    const result=await response.json().catch(()=>({}));
    if(response.ok&&Number(result.kudos)===0){payload=basePayload;quote=result;}
   }
   if(!payload)return json({ok:false,error:"FREE_TEXT_CAPACITY_UNAVAILABLE",message:"در حال حاضر هیچ پردازشگر زبانی با هزینهٔ صفر در دسترس نیست؛ هیچ اعتباری مصرف و هیچ تصویر بی‌ربطی تولید نشد."},503);
   const submit=await fetch(hordeBase+"/v2/generate/text/async",{method:"POST",headers,body:JSON.stringify({...payload,dry_run:false}),signal:AbortSignal.timeout(25000)});
   const job=await submit.json().catch(()=>({}));
   if(submit.status!==202||!job.id)return json({ok:false,error:"TEXT_SUBMIT_FAILED"},503);
   const deadline=Date.now()+85000;
   let output="";
   while(Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,3000));
    const poll=await fetch(hordeBase+"/v2/generate/text/status/"+encodeURIComponent(String(job.id)),{headers,signal:AbortSignal.timeout(15000)});
    if(!poll.ok)continue;
    const state=await poll.json().catch(()=>({}));
    if(state.faulted)return json({ok:false,error:"TEXT_JOB_FAILED"},503);
    if(state.done||Number(state.finished)>0){const generation=Array.isArray(state.generations)?state.generations.find((g:any)=>g.state==="ok")||state.generations[0]:null;output=String(generation?.text||"").trim();break;}
   }
   if(!output)return json({ok:false,error:"TEXT_TIMEOUT"},504);
   let parsed:any=null;
   try{parsed=JSON.parse(output);}catch{const first=output.indexOf("{"),last=output.lastIndexOf("}");if(first>=0&&last>first){try{parsed=JSON.parse(output.slice(first,last+1));}catch{}}}
   const imagePrompt=typeof parsed?.image_prompt==="string"?parsed.image_prompt.trim():"";
   if(imagePrompt.length<40||imagePrompt.length>6000)return json({ok:false,error:"TEXT_INVALID_OUTPUT"},502);
   return json({ok:true,image_prompt:imagePrompt,interpreter:"AI Horde zero-kudos text worker",model,kudos:0});
  }
  if(action==="submit"){
   const prompt=typeof body.prompt==="string"?body.prompt.trim().slice(0,1800):"";if(!prompt)return json({error:"PROMPT_REQUIRED"},400);
   const width=Number(body.width)||512,height=Number(body.height)||512;
   if(![width,height].every(v=>Number.isInteger(v)&&v>=512&&v<=3072&&v%64===0))return json({error:"INVALID_DIMENSIONS",message:"حداکثر وضوح مستقیم AI Horde برابر 3072 پیکسل در هر ضلع است."},400);
   let pollinations:any={ok:false,error:"POLLINATIONS_NOT_ATTEMPTED",message:"سرویس رایگان تصویر اجرا نشد."};
   {
    pollinations=await generatePollinationsClassic(prompt,width,height);
    if(pollinations.ok)return json({ok:true,provider:"Pollinations Classic · Sana",image:pollinations.image,message:pollinations.message});
   }
   const payload:any={prompt,models:["stable_diffusion"],params:{width,height,steps:24,cfg_scale:6,n:1,sampler_name:"k_euler",karras:true},nsfw:false,censor_nsfw:true,trusted_workers:false,r2:true,shared:true,replacement_filter:false,slow_workers:true,allow_downgrade:true};
   const submitted=await submitFreeStableDiffusion(payload);
   if(!submitted.ok)return json({error:submitted.error,message:(pollinations.message?pollinations.message+" ":"")+submitted.message,kudos_quote:submitted.kudos_quote??null,pollinations_error:pollinations.error??null,pollinations_status:pollinations.status??null,requested:{width,height}},submitted.status);
   return json({ok:true,id:submitted.id,kudos:0,provider:"AI Horde · Stable Diffusion (free-only)",requested:{width,height},message:"درخواست Stable Diffusion پس از تأیید هزینه صفر وارد صف GPU شد."},202);
  }
  if(action==="refine_submit"){
   const sourceImage=typeof body.source_image==="string"?body.source_image.trim():"";
   const prompt=typeof body.prompt==="string"?body.prompt.trim().slice(0,1800):"";
   const width=Number(body.width)||768,height=Number(body.height)||768;
   const stage=Math.max(1,Math.min(7,Math.round(Number(body.stage)||1)));
   const denoisingStrength=[0,0.22,0.19,0.16,0.14,0.12,0.10,0.09][stage];
   if(!prompt)return json({error:"PROMPT_REQUIRED"},400);
   if(!sourceImage||sourceImage.length>14*1024*1024||!/^[A-Za-z0-9+/=]+$/.test(sourceImage))return json({error:"INVALID_SOURCE_IMAGE",message:"تصویر مرجع باید WebP معتبر و کمتر از ۱۰ مگابایت باشد."},400);
   if(![width,height].every(v=>Number.isInteger(v)&&v>=256&&v<=1536&&v%64===0))return json({error:"INVALID_DIMENSIONS"},400);
   const payload:any={prompt,models:["stable_diffusion"],source_image:sourceImage,source_processing:"img2img",params:{width,height,steps:22,cfg_scale:6,denoising_strength:denoisingStrength,n:1,sampler_name:"k_euler",karras:true},nsfw:false,censor_nsfw:true,trusted_workers:false,r2:true,shared:true,replacement_filter:false,slow_workers:true,allow_downgrade:true};
   const submitted=await submitFreeStableDiffusion(payload);
   if(!submitted.ok)return json({error:submitted.error,message:submitted.message,kudos_quote:submitted.kudos_quote??null},submitted.status);
   return json({ok:true,id:submitted.id,kudos:0,provider:"AI Horde · Stable Diffusion img2img (free-only)",message:"مرحله بازسازی Stable Diffusion پس از تأیید هزینه صفر وارد صف شد."},202);
  }
  if(action==="upscale_submit"){
   return json({error:"FREE_UPSCALE_UNAVAILABLE",message:"در حال حاضر ارتقای تصویر رایگان و قابل‌تأیید در دسترس نیست؛ هیچ درخواست پولی یا Kudos ارسال نشد. تصویر پایه محفوظ است."},429);
  }
  if(action==="upscale_status"){
   const id=typeof body.id==="string"?body.id.trim():"";if(!/^[a-f0-9-]{12,64}$/i.test(id))return json({error:"INVALID_JOB_ID"},400);
   const response=await fetch(base+"/interrogate/status/"+encodeURIComponent(id),{headers:{apikey:apiKey,"Client-Agent":agent},signal:AbortSignal.timeout(15000)});const data=await response.json().catch(()=>({}));if(!response.ok)return json({error:"HORDE_UPSCALE_STATUS_FAILED",upstream_status:response.status},502);
   const forms=Array.isArray(data.forms)?data.forms:[];const completed=forms.find((f:any)=>f.state==="done"&&f.result&&typeof (f.result.url||f.result.image_url)==="string");
   let storedUrl:string|null=null;const sourceUrl=completed?.result?.url||completed?.result?.image_url||null;
   if(sourceUrl){let source:URL;try{source=new URL(sourceUrl);if(source.protocol!=="https:"||!(source.hostname==="r2.dev"||source.hostname.endsWith(".r2.dev")||source.hostname==="r2.cloudflarestorage.com"||source.hostname.endsWith(".r2.cloudflarestorage.com")||source.hostname==="aihorde.net"||source.hostname.endsWith(".aihorde.net")))throw new Error("Untrusted upscale result host");}catch{return json({error:"UPSCALE_RESULT_URL_INVALID",message:"نشانی خروجی ارتقای تصویر معتبر نیست."},502);}
    const imageResponse=await fetch(source.href,{signal:AbortSignal.timeout(25000)});const contentType=(imageResponse.headers.get("content-type")||"").split(";")[0].toLowerCase();
    if(!imageResponse.ok||!contentType.startsWith("image/"))return json({error:"UPSCALE_RESULT_DOWNLOAD_FAILED",message:"دریافت تصویر ارتقایافته ناموفق بود."},502);
    const bytes=new Uint8Array(await imageResponse.arrayBuffer());if(bytes.length<1000||bytes.length>20*1024*1024)return json({error:"UPSCALE_RESULT_SIZE_INVALID",message:"حجم تصویر ارتقایافته خارج از محدوده مجاز است."},502);
    const ext=contentType==="image/png"?"png":contentType==="image/webp"?"webp":"jpg";const path="enhanced/"+ownerUserId+"/"+crypto.randomUUID()+"."+ext;
    const uploaded=await sb.storage.from("cora-generated").upload(path,bytes,{contentType,cacheControl:"31536000",upsert:false});
    if(uploaded.error)return json({error:"UPSCALE_STORAGE_FAILED",message:"تصویر ارتقایافته ساخته شد اما ذخیره‌سازی ابری ناموفق بود: "+uploaded.error.message},502);
    storedUrl=sb.storage.from("cora-generated").getPublicUrl(path).data.publicUrl;
   }
   return json({ok:true,done:data.state==="done"||Boolean(completed),url:storedUrl,source_url:sourceUrl,forms:forms.map((f:any)=>({form:f.form,state:f.state,upscaler:f.result?.upscaler_used||null})),faulted:data.state==="faulted"||forms.some((f:any)=>f.state==="faulted")});
  }
  if(action==="check"){
   const id=typeof body.id==="string"?body.id.trim():"";if(!/^[a-f0-9-]{12,64}$/i.test(id))return json({error:"INVALID_JOB_ID"},400);
   const response=await fetch(base+"/generate/check/"+encodeURIComponent(id),{headers:{apikey:apiKey,"Client-Agent":agent},signal:AbortSignal.timeout(15000)});const data=await response.json().catch(()=>({}));if(!response.ok)return json({error:"HORDE_CHECK_FAILED",upstream_status:response.status},502);
   return json({ok:true,done:data.done===true||Number(data.finished||0)>=1,finished:Number(data.finished||0),processing:Number(data.processing||0),waiting:Number(data.waiting||0),wait_time:data.wait_time??null,queue_position:data.queue_position??null,faulted:data.faulted===true});
  }
  if(action==="status"){
   const id=typeof body.id==="string"?body.id.trim():"";if(!/^[a-f0-9-]{12,64}$/i.test(id))return json({error:"INVALID_JOB_ID"},400);
   const response=await fetch(base+"/generate/status/"+encodeURIComponent(id),{headers:{apikey:apiKey,"Client-Agent":agent},signal:AbortSignal.timeout(15000)});const data=await response.json().catch(()=>({}));if(!response.ok)return json({error:"HORDE_STATUS_FAILED",upstream_status:response.status},502);
   const images=Array.isArray(data.generations)?(await Promise.all(data.generations.map(async(g:any)=>{
    let imageUrl:string|null=null;try{const u=new URL(String(g.img||""));if(u.protocol==="https:"&&(u.hostname==="aihorde.net"||u.hostname.endsWith(".aihorde.net")||u.hostname==="r2.dev"||u.hostname.endsWith(".r2.dev")||u.hostname==="r2.cloudflarestorage.com"||u.hostname.endsWith(".r2.cloudflarestorage.com")))imageUrl=u.href;}catch{}
    if(imageUrl){try{const imageResponse=await fetch(imageUrl,{signal:AbortSignal.timeout(25000)});const contentType=(imageResponse.headers.get("content-type")||"").split(";")[0].toLowerCase();if(imageResponse.ok&&contentType.startsWith("image/")){const bytes=new Uint8Array(await imageResponse.arrayBuffer());if(bytes.length>1000&&bytes.length<=20*1024*1024){const ext=contentType==="image/png"?"png":contentType==="image/webp"?"webp":"jpg";const path="generated/"+ownerUserId+"/"+crypto.randomUUID()+"."+ext;const uploaded=await sb.storage.from("cora-generated").upload(path,bytes,{contentType,cacheControl:"31536000",upsert:false});if(!uploaded.error)imageUrl=sb.storage.from("cora-generated").getPublicUrl(path).data.publicUrl||imageUrl;}}}catch{}}
    return{url:imageUrl,seed:g.seed??null,worker:g.worker_name??null,model:g.model??null};
   }))).filter((g:any)=>g.url):[];
   return json({ok:true,done:data.done===true||Number(data.finished||0)>=1,wait_time:data.wait_time??null,queue_position:data.queue_position??null,images,faulted:data.faulted===true});
  }
  return json({error:"UNKNOWN_ACTION"},400);
 }catch(error){return json({error:"UPSTREAM_UNAVAILABLE",message:error instanceof Error?error.message:"AI Horde unavailable"},502);}
});