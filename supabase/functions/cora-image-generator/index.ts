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
 const {data:profile,error:profileError}=await sb.from("user_profiles").select("account_role,is_active").eq("user_id",auth.user.id).single();
 if(profileError||!profile||profile.account_role!=="owner"||profile.is_active!==true)return json({error:"OWNER_ACCESS_REQUIRED"},403);
 let body:Record<string,unknown>;try{body=await req.json();if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"INVALID_JSON"},400);}catch{return json({error:"INVALID_JSON"},400);}
 const action=typeof body.action==="string"?body.action:"";const apiKey="0000000000";const base="https://aihorde.net/api/v2";const agent="Iridiumplan-CORA:1.1:owner-integration";
 try{
  if(action==="submit"){
   const prompt=typeof body.prompt==="string"?body.prompt.trim().slice(0,1800):"";if(!prompt)return json({error:"PROMPT_REQUIRED"},400);
   const width=Number(body.width)||512,height=Number(body.height)||512;
   if(![width,height].every(v=>Number.isInteger(v)&&v>=512&&v<=3072&&v%64===0))return json({error:"INVALID_DIMENSIONS",message:"حداکثر وضوح مستقیم AI Horde برابر 3072 پیکسل در هر ضلع است."},400);
   if(body.upscale!==true&&body.prefer_horde!==true){
    const scale=Math.min(1,768/Math.max(width,height));const pollWidth=Math.max(1,Math.round(width*scale));const pollHeight=Math.max(1,Math.round(height*scale));const seed=Math.floor(Math.random()*2147483647);
    const explicitPeople=/((person|people|woman|women|man|men|girl|boy|human|portrait|face|character|crowd|actor|actress)|زن|مرد|انسان|آدم|دختر|پسر|چهره|پرتره|بازیگر|جمعیت)/i.test(prompt);
    const negativePrompt=explicitPeople?"":"woman, female, girl, person, people, human, face, portrait, beauty shot";
    const pollUrl="https://image.pollinations.ai/prompt/"+encodeURIComponent(prompt)+"?model=sana&width="+pollWidth+"&height="+pollHeight+"&seed="+seed+"&enhance=false&nologo=true&negative_prompt="+encodeURIComponent(negativePrompt);
    try{
     let poll:Response|null=null;
     for(let attempt=0;attempt<3;attempt++){
      poll=await fetch(pollUrl,{signal:AbortSignal.timeout(30000)});
      if(poll.ok||![429,502,503,504].includes(poll.status)||attempt===2)break;
      const retryAfter=Number(poll.headers.get("retry-after")||0);
      await new Promise(resolve=>setTimeout(resolve,Math.min(8000,retryAfter>0?retryAfter*1000:2000*(attempt+1))));
     }
     if(!poll)throw new Error("Pollinations Sana did not respond");
     const contentType=(poll.headers.get("content-type")||"").split(";")[0].toLowerCase();
     if(poll.ok&&contentType.startsWith("image/")){
      const bytes=new Uint8Array(await poll.arrayBuffer());
      if(bytes.length>1000&&bytes.length<=12*1024*1024){
       const ext=contentType==="image/png"?"png":contentType==="image/webp"?"webp":"jpg";
       const path="generated/"+auth.user.id+"/"+crypto.randomUUID()+"."+ext;
       const uploaded=await sb.storage.from("cora-generated").upload(path,bytes,{contentType,cacheControl:"31536000",upsert:false});
       if(uploaded.error)return json({error:"IMAGE_STORAGE_FAILED",message:"تصویر ساخته شد اما ذخیره‌سازی آن ناموفق بود: "+uploaded.error.message},502);
       const publicUrl=sb.storage.from("cora-generated").getPublicUrl(path).data.publicUrl;
       if(!publicUrl)return json({error:"IMAGE_PUBLIC_URL_FAILED",message:"تصویر ذخیره شد اما نشانی نمایش آن ساخته نشد."},502);
       return json({ok:true,provider:"Pollinations · Sana",image:{url:publicUrl,provider:"Pollinations · Sana",width:pollWidth,height:pollHeight,seed},message:"تصویر با مدل FLUX ساخته و در فضای ابری ذخیره شد."});
      }
     }
    }catch{}
   }
   const modelResponse=await fetch(base+"/status/models",{headers:{"Client-Agent":agent},signal:AbortSignal.timeout(12000)}).catch(()=>null);
   const liveModels=modelResponse?.ok?await modelResponse.json().catch(()=>[]):[];
   const selectedModels=Array.isArray(liveModels)?liveModels.filter((m:any)=>Number(m.count||0)>0&&!/(nsfw|hentai|pony|uncensored|adult)/i.test(String(m.name||""))).sort((a:any,b:any)=>Number(a.eta||999999)-Number(b.eta||999999)).slice(0,10).map((m:any)=>m.name):[];
   const explicitPeople=/((person|people|woman|women|man|men|girl|boy|human|portrait|face|character|crowd|actor|actress)|زن|مرد|انسان|آدم|دختر|پسر|چهره|پرتره|بازیگر|جمعیت)/i.test(prompt);
   const safePrompt=explicitPeople?prompt:prompt+" ### woman, female, girl, person, people, human, face, portrait, beauty shot";
   const payload:any={prompt:safePrompt,params:{width,height,steps:24,cfg_scale:6.5,n:1,sampler_name:"k_euler",karras:true},nsfw:false,censor_nsfw:true,trusted_workers:false,r2:true,replacement_filter:false,slow_workers:true,allow_downgrade:true,dry_run:false};
   if(selectedModels.length)payload.models=selectedModels;
   const response=await fetch(base+"/generate/async",{method:"POST",headers:{apikey:apiKey,"Content-Type":"application/json","Client-Agent":agent},body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});
   const data=await response.json().catch(()=>({}));if(!response.ok||!data.id){const msg=data.message||data.errors?.[0]?.message||"AI Horde request failed";const kudos=response.status===403||/kudos|upfront/i.test(String(msg)+" "+String(data.rc||""));return json({error:kudos?"FREE_CAPACITY_UNAVAILABLE":"HORDE_SUBMIT_FAILED",message:kudos?"در حال حاضر ظرفیت رایگان برای این درخواست در دسترس نیست؛ هیچ اعتباری مصرف نشده است.":msg,upstream_status:response.status,requested:{width,height}},kudos?429:502);}
   return json({ok:true,id:data.id,kudos:data.kudos??null,requested:{width,height},models:selectedModels,message:"در صف GPUهای داوطلبانه ثبت شد؛ مدل‌های در دسترس با صف کوتاه‌تر انتخاب شدند و ممکن است سرویس وضوح را برای ظرفیت رایگان کاهش دهد."},202);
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
   const modelResponse=await fetch(base+"/status/models",{headers:{"Client-Agent":agent},signal:AbortSignal.timeout(12000)}).catch(()=>null);
   const liveModels=modelResponse?.ok?await modelResponse.json().catch(()=>[]):[];
   const models=Array.isArray(liveModels)?liveModels.filter((m:any)=>Number(m.count||0)>0&&!/(nsfw|hentai|pony|uncensored|adult)/i.test(String(m.name||""))).sort((a:any,b:any)=>Number(a.eta||999999)-Number(b.eta||999999)).slice(0,10).map((m:any)=>m.name):[];
   if(!models.length)return json({error:"NO_FREE_WORKERS",message:"در حال حاضر هیچ GPU رایگان سازگار آنلاین نیست؛ تصویر فعلی حفظ شد."},503);
   const explicitPeople=/(person|people|woman|women|man|men|girl|boy|human|portrait|face|character|crowd|actor|actress|زن|مرد|انسان|آدم|دختر|پسر|چهره|پرتره|بازیگر|جمعیت)/i.test(prompt);
   const safePrompt=explicitPeople?prompt:prompt+" ### woman, female, girl, person, people, human, face, portrait, beauty shot";
   const payload:any={prompt:safePrompt,source_image:sourceImage,source_processing:"img2img",models,params:{width,height,steps:28,cfg_scale:6.2,denoising_strength:denoisingStrength,n:1,sampler_name:"k_euler",karras:true},nsfw:false,censor_nsfw:true,trusted_workers:false,r2:true,replacement_filter:false,slow_workers:true,allow_downgrade:true,dry_run:false};
   const response=await fetch(base+"/generate/async",{method:"POST",headers:{apikey:apiKey,"Content-Type":"application/json","Client-Agent":agent},body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||!data.id)return json({error:"REFINE_SUBMIT_FAILED",message:data.message||data.errors?.[0]?.message||"هیچ موتور رایگان نتوانست مرحله بازسازی را بپذیرد.",upstream_status:response.status},response.status===403?429:502);
   return json({ok:true,id:data.id,models,kudos:data.kudos??null,message:"مرحله بازسازی با مجموعه‌ای از مدل‌های فعال رایگان ثبت شد."},202);
  }
  if(action==="upscale_submit"){
   const imageUrl=typeof body.image_url==="string"?body.image_url.trim():"";
   let u:URL;try{u=new URL(imageUrl);if(u.protocol!=="https:"||!(u.hostname==="qvxlodifxnxzapyzmijh.supabase.co"||(u.hostname==="r2.cloudflarestorage.com"||u.hostname.endsWith(".r2.cloudflarestorage.com")||u.hostname==="r2.dev"||u.hostname.endsWith(".r2.dev")||u.hostname==="aihorde.net"||u.hostname.endsWith(".aihorde.net"))))throw 0;}catch{return json({error:"INVALID_SOURCE_IMAGE",message:"آدرس تصویر منبع معتبر نیست."},400);}
   const upscaler=typeof body.upscaler==="string"?body.upscaler:"RealESRGAN_x4plus";
   const allowed=["RealESRGAN_x4plus","RealESRGAN_x2plus","NMKD_Siax","4x_AnimeSharp","4xLSDIRplus","4xNomos8kSC","4xNomosWebPhoto_RealPLKSR"];
   if(!allowed.includes(upscaler))return json({error:"INVALID_UPSCALER"},400);
   const response=await fetch(base+"/interrogate/async",{method:"POST",headers:{apikey:apiKey,"Content-Type":"application/json","Client-Agent":agent},body:JSON.stringify({source_image:imageUrl,forms:[{name:upscaler}],slow_workers:true}),signal:AbortSignal.timeout(30000)});
   const data=await response.json().catch(()=>({}));if(!response.ok||!data.id){const msg=data.message||data.errors?.[0]?.message||"AI Horde upscale request failed";return json({error:/kudos|upfront/i.test(String(msg))?"UPSCALE_KUDOS_REQUIRED":"UPSCALE_SUBMIT_FAILED",message:/kudos|upfront/i.test(String(msg))?"این ارتقای وضوح در حال حاضر برای حساب ناشناس Kudos می‌خواهد؛ تولید پایه انجام شده است.":msg,upstream_status:response.status},response.status===403?429:502);}
   return json({ok:true,id:data.id,upscaler},202);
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
    const ext=contentType==="image/png"?"png":contentType==="image/webp"?"webp":"jpg";const path="enhanced/"+auth.user.id+"/"+crypto.randomUUID()+"."+ext;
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
    if(imageUrl){try{const imageResponse=await fetch(imageUrl,{signal:AbortSignal.timeout(25000)});const contentType=(imageResponse.headers.get("content-type")||"").split(";")[0].toLowerCase();if(imageResponse.ok&&contentType.startsWith("image/")){const bytes=new Uint8Array(await imageResponse.arrayBuffer());if(bytes.length>1000&&bytes.length<=20*1024*1024){const ext=contentType==="image/png"?"png":contentType==="image/webp"?"webp":"jpg";const path="generated/"+auth.user.id+"/"+crypto.randomUUID()+"."+ext;const uploaded=await sb.storage.from("cora-generated").upload(path,bytes,{contentType,cacheControl:"31536000",upsert:false});if(!uploaded.error)imageUrl=sb.storage.from("cora-generated").getPublicUrl(path).data.publicUrl||imageUrl;}}}catch{}}
    return{url:imageUrl,seed:g.seed??null,worker:g.worker_name??null,model:g.model??null};
   }))).filter((g:any)=>g.url):[];
   return json({ok:true,done:data.done===true||Number(data.finished||0)>=1,wait_time:data.wait_time??null,queue_position:data.queue_position??null,images,faulted:data.faulted===true});
  }
  return json({error:"UNKNOWN_ACTION"},400);
 }catch(error){return json({error:"UPSTREAM_UNAVAILABLE",message:error instanceof Error?error.message:"AI Horde unavailable"},502);}
});