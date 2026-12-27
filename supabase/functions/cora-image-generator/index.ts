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
  if(!quoteResponse.ok||!Number.isFinite(quoted))return{ok:false,status:503,error:"FREE_QUOTE_UNAVAILABLE",message:"سهمیه یا پاسخ موتور رایگان Stable Diffusion قابل تأیید نیست؛ برای جلوگیری از مصرف اعتبار، درخواست ارسال نشد."};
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
   const instruction="You are a precise image-intent compiler. Convert the user's request into a concise, detailed English image-generation prompt. Preserve the actual requested subject, action, people, count, objects, setting, and style. Do not change the subject or invent unrelated elements. For a requested exact number of stages, describe exactly that many distinct panels and explicitly prohibit extra panels. For people, specify clearly visible recognizable faces and natural human anatomy. Keep image_prompt under 120 words. Use short phrases, not long explanations. Return only one JSON object with one string field named image_prompt.";
   let response:Response;
   try{
    response=await fetch("https://api.kilo.ai/api/gateway/chat/completions",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({model:"nvidia/nemotron-3.5-lightning:free",temperature:0.1,max_tokens:900,response_format:{type:"json_object"},messages:[{role:"system",content:instruction},{role:"user",content:source}]}),signal:AbortSignal.timeout(25000)});
   }catch{return json({ok:false,error:"PROMPT_INTERPRETER_UNAVAILABLE",message:"پردازشگر زبانی رایگان در دسترس نیست؛ برای جلوگیری از تولید تصویر بی‌ربط، تصویر ساخته نشد."},503);}
   if(!response.ok)return json({ok:false,error:"PROMPT_INTERPRETER_UNAVAILABLE",upstream_status:response.status,message:"پردازشگر زبانی رایگان درخواست را نپذیرفت؛ تصویر ساخته نشد."},503);
   const data=await response.json().catch(()=>null);
   const message=data?.choices?.[0]?.message||{};
   const rawContent=message.content;
   const content=(typeof rawContent==="string"?rawContent:Array.isArray(rawContent)?rawContent.map((part:any)=>typeof part==="string"?part:part?.text||"").join("\\n"):String(rawContent||"")).trim();
   if(message.refusal||/متأسفانه|متاسفانه|نمی‌توانم|نمی‌تونم|cannot help|can't help|not allowed|explicit sexual/i.test(content)){
    return json({ok:false,error:"PROMPT_REFUSED",message:"پردازشگر زبانی رایگان این نوع درخواست را نمی‌پذیرد؛ هیچ تصویری ساخته نشد."},422);
   }
   let parsed:any=null;
   try{parsed=JSON.parse(content);}catch{
    const first=content.indexOf("{"),last=content.lastIndexOf("}");
    if(first>=0&&last>first){try{parsed=JSON.parse(content.slice(first,last+1));}catch{}}
   }
   let imagePrompt=typeof parsed?.image_prompt==="string"?parsed.image_prompt.trim():"";
   if(imagePrompt.length<40||imagePrompt.length>1400)return json({ok:false,error:"PROMPT_INTERPRETER_INVALID_OUTPUT",message:"مدل فهم درخواست، دستور تصویری معتبر برنگرداند؛ برای جلوگیری از تولید تصویر بی‌ربط، ساخت تصویر متوقف شد."},422);
   const normalized=source.normalize("NFKC").replace(/[\u200c\u064b-\u065f]/g," ").replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
   const numberWords:any={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,"یک":1,"دو":2,"سه":3,"چهار":4,"پنج":5,"شش":6,"هفت":7,"هشت":8,"نه":9,"ده":10};
   const countMatch=normalized.match(/(?:exactly\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده)\s*[-–]?\s*(?:stages?|steps?|panels?|frames?|مرحله(?:ها|ی|ای)?|گام(?:ها|ی|ای)?)/i);
   const requestedCount=countMatch?(Number(countMatch[1])||numberWords[countMatch[1].toLowerCase()]):0;
   if(requestedCount>=2&&requestedCount<=10){
    if(requestedCount===7)imagePrompt+=" FINAL COMPOSITION CONSTRAINT: show exactly seven and only seven distinct numbered panels in a single landscape infographic, arranged as four panels across the top row and three panels across the bottom row. No 3-by-3 grid, no eighth or ninth panel, no blank cells, no duplicate stages. Each panel contains one complete, clearly recognizable, different stage in the correct sequence, with a large visible number from 1 to 7.";
    else imagePrompt+=" FINAL COMPOSITION CONSTRAINT: show exactly "+requestedCount+" and only "+requestedCount+" distinct numbered panels in one image, with no extra, blank, or duplicate panels. Each panel contains one complete, clearly recognizable, different stage in the correct sequence.";
   }
   if(imagePrompt.length>1550||imagePrompt.split(/\s+/).length>160)return json({ok:false,error:"PROMPT_INTERPRETER_OUTPUT_TOO_LONG",message:"دستور تصویری از ظرفیت موتور تصویر بیشتر است؛ برای جلوگیری از حذف جزئیات، تصویر ساخته نشد."},502);
   return json({ok:true,image_prompt:imagePrompt,interpreter:"Kilo · Nemotron Free",model:data?.model||"nvidia/nemotron-3.5-super-vl:free",source_length:source.length,cost:0});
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