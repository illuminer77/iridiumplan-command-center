(()=>{"use strict";
if(window.__iridiumEcosystemLoaded)return;window.__iridiumEcosystemLoaded=true;
const SUPABASE_URL="https://qvxlodifxnxzapyzmijh.supabase.co";
const PUBLIC_KEY="sb_publishable_iJBuaGXE6YZNdEX8zkqVgQ_v0uCqN7_";
const ENDPOINT=SUPABASE_URL+"/functions/v1/iridium-ecosystem";
const $=(s,r=document)=>r.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const state={data:null,tab:"projects",project:null,busy:false};
function session(){try{const v=JSON.parse(localStorage.getItem("sb-qvxlodifxnxzapyzmijh-auth-token")||"null");return v?.currentSession||v}catch{return null}}
async function api(action,payload={}){const s=session();if(!s?.access_token)throw Error("ابتدا وارد حساب مالک شو.");const r=await fetch(ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json","apikey":PUBLIC_KEY,"Authorization":"Bearer "+s.access_token},body:JSON.stringify({action,...payload}),cache:"no-store"});const data=await r.json().catch(()=>({error:"پاسخ نامعتبر سرور"}));if(!r.ok)throw Error(data.detail||data.message||data.error||("HTTP "+r.status));return data}
function toast(msg,bad=false){const el=$("#ecoToast");if(!el)return;el.textContent=msg;el.dataset.bad=bad?"1":"0";el.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),3400)}
function shell(){if($("#iridiumEcosystem"))return;
 const css=document.createElement("style");css.textContent=`
 #ecoLaunch{position:fixed;z-index:9990;left:18px;bottom:18px;border:1px solid #b99a58;background:linear-gradient(135deg,#171a22,#282219);color:#f6e4b6;border-radius:14px;padding:12px 16px;font:600 13px system-ui;box-shadow:0 8px 30px #0008}
 #iridiumEcosystem{position:fixed;inset:0;z-index:9999;background:radial-gradient(ellipse at 80% 0,#263b4d 0,transparent 45%),#080b12;color:#edf2fb;display:none;direction:rtl;font:14px system-ui;overflow:auto}
 #iridiumEcosystem.open{display:block}#ecoWrap{max-width:1180px;margin:auto;padding:22px}
 .ecoHead{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid #273348;padding:8px 0 18px}
 .ecoBrand{font-size:18px;font-weight:800;letter-spacing:.4px}.ecoSub{font-size:11px;color:#9caec5;margin-top:4px}
 .ecoClose,.ecoBtn,.ecoTab{border:1px solid #34435a;background:#131d2c;color:#eaf2ff;border-radius:10px;padding:10px 13px;cursor:pointer}
 .ecoClose{font-size:20px;line-height:1}.ecoTabs{display:flex;gap:8px;overflow:auto;padding:16px 0}.ecoTab.active{border-color:#c4a15d;color:#f2d89c;background:#2a251b}
 .ecoGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.ecoCard{background:#101927;border:1px solid #26364d;border-radius:16px;padding:16px;min-width:0}
 .ecoCard h3{margin:0 0 10px;font-size:15px}.ecoMuted{color:#96a8c0;font-size:12px;line-height:1.7}.ecoList{display:grid;gap:9px;margin-top:12px}
 .ecoItem{border:1px solid #27364a;background:#0b1320;border-radius:12px;padding:12px}.ecoItem strong{display:block;margin-bottom:5px}.ecoMeta{font-size:11px;color:#91a2b9;display:flex;gap:10px;flex-wrap:wrap;margin-top:8px}
 .ecoForm{display:grid;gap:9px}.ecoForm input,.ecoForm textarea,.ecoForm select{width:100%;background:#080f1a;border:1px solid #34445d;border-radius:10px;color:#eef4ff;padding:11px;font:inherit;min-width:0}.ecoForm textarea{min-height:82px;resize:vertical}
 .ecoBtn.primary{background:linear-gradient(135deg,#8f713d,#b69a5d);border-color:#c7aa6c;color:#0d1118;font-weight:800}.ecoBtn.small{padding:7px 10px;font-size:12px}.ecoActions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
 .ecoStat{font-size:28px;font-weight:800;color:#f0d79f}.ecoBadge{display:inline-block;border:1px solid #3a4c65;border-radius:99px;padding:3px 8px;font-size:10px;color:#bbcae0}
 #ecoToast{position:fixed;bottom:20px;right:50%;transform:translate(50%,20px);opacity:0;pointer-events:none;background:#1c2b3c;border:1px solid #516782;color:white;border-radius:12px;padding:11px 16px;transition:.2s;max-width:90vw}
 #ecoToast.show{opacity:1;transform:translate(50%,0)}#ecoToast[data-bad="1"]{border-color:#a64b5b;background:#3a1b25}
 .ecoEmpty{padding:24px;text-align:center;color:#94a7bf;border:1px dashed #34445a;border-radius:12px}
 @media(max-width:700px){#ecoWrap{padding:14px}.ecoGrid{grid-template-columns:1fr}.ecoHead{align-items:flex-start}.ecoBrand{font-size:16px}.ecoCard{padding:13px}#ecoLaunch{left:10px;bottom:10px;padding:10px 12px}}
 `;document.head.appendChild(css);
 const b=document.createElement("button");b.id="ecoLaunch";b.type="button";b.textContent="✦ IRIDIUMPLAN";b.addEventListener("click",open);document.body.appendChild(b);
 const panel=document.createElement("section");panel.id="iridiumEcosystem";panel.innerHTML=`<div id="ecoWrap">
 <header class="ecoHead"><div><div class="ecoBrand">IRIDIUMPLAN <span style="color:#d5b56f">77</span></div><div class="ecoSub">CORA · PROJECTS · MEMORY · 77COIN · AUDIT</div></div><button class="ecoClose" id="ecoClose" aria-label="بستن">×</button></header>
 <nav class="ecoTabs" id="ecoTabs"><button class="ecoTab active" data-tab="projects">پروژه‌ها</button><button class="ecoTab" data-tab="memory">حافظه</button><button class="ecoTab" data-tab="points">77COIN</button><button class="ecoTab" data-tab="agents">عامل‌ها و مدل‌ها</button><button class="ecoTab" data-tab="audit">گزارش رویدادها</button></nav>
 <div id="ecoContent"><div class="ecoEmpty">در حال اتصال به هسته IRIDIUMPLAN…</div></div></div><div id="ecoToast" role="status"></div>`;
 document.body.appendChild(panel);
 $("#ecoClose").addEventListener("click",close);$("#ecoTabs").addEventListener("click",e=>{const t=e.target.closest("[data-tab]");if(t){state.tab=t.dataset.tab;render()}});panel.addEventListener("submit",submit);panel.addEventListener("click",click);
}
function open(){shell();$("#iridiumEcosystem").classList.add("open");refresh().catch(e=>toast(e.message,true))}
function close(){$("#iridiumEcosystem")?.classList.remove("open")}
async function refresh(){const d=await api("dashboard");state.data=d;render()}
function item(title,desc,meta="",actions=""){return `<article class="ecoItem"><strong>${esc(title)}</strong><div class="ecoMuted">${esc(desc||"—")}</div>${meta?`<div class="ecoMeta">${meta}</div>`:""}${actions?`<div class="ecoActions">${actions}</div>`:""}</article>`}
function empty(s){return `<div class="ecoEmpty">${esc(s)}</div>`}
function render(){
 const d=state.data;if(!d){$("#ecoContent").innerHTML=empty("برای بارگذاری، پنل را دوباره باز کن.");return}
 $("#ecoTabs").querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("active",x.dataset.tab===state.tab));
 const projects=d.projects||[],agents=d.agents||[],mem=d.agent_memory||[],tx=d.transactions||[],audit=d.audit||[],providers=d.providers||[];
 if(state.tab==="projects"){
  $("#ecoContent").innerHTML=`<div class="ecoGrid"><section class="ecoCard"><h3>ساخت پروژه</h3><p class="ecoMuted">هر پروژه حافظه، اهداف و وضعیت مستقل دارد.</p><form class="ecoForm" data-form="project"><input name="name" required maxlength="120" placeholder="نام پروژه"><textarea name="description" maxlength="4000" placeholder="شرح و هدف پروژه"></textarea><textarea name="objectives" placeholder="اهداف؛ هر هدف در یک خط"></textarea><button class="ecoBtn primary">ایجاد پروژه</button></form></section><section class="ecoCard"><h3>پروژه‌ها <span class="ecoBadge">${projects.length}</span></h3><div class="ecoList">${projects.length?projects.map(p=>item(p.name,p.description,`<span>${esc(p.status)}</span><span>${new Date(p.updated_at).toLocaleDateString("fa-IR")}</span>`,`<button class="ecoBtn small" data-open-project="${esc(p.id)}">حافظه پروژه</button><button class="ecoBtn small" data-project-status="${esc(p.id)}" data-status="${p.status==="active"?"paused":"active"}">${p.status==="active"?"توقف":"فعال‌سازی"}</button>`)).join(""):empty("هنوز پروژه‌ای ثبت نشده است.")}</div></section></div>`;
 }else if(state.tab==="memory"){
  $("#ecoContent").innerHTML=`<div class="ecoGrid"><section class="ecoCard"><h3>ثبت حافظه برای عامل</h3><form class="ecoForm" data-form="agent-memory"><select name="agent_code"><option value="cora">CORA · حافظه مرکزی</option>${agents.map(a=>`<option value="${esc(a.agent_code)}">${esc(a.agent_name)}</option>`).join("")}</select><input name="title" required placeholder="عنوان"><select name="category"><option value="general">عمومی</option><option value="decision">تصمیم</option><option value="research">پژوهش</option><option value="preference">ترجیح</option><option value="instruction">دستور</option></select><select name="visibility"><option value="private">خصوصی عامل</option><option value="shared">حافظه مشترک</option></select><textarea name="content" required maxlength="20000" placeholder="محتوای حافظه"></textarea><button class="ecoBtn primary">ذخیره حافظه</button></form></section><section class="ecoCard"><h3>حافظه‌های ثبت‌شده <span class="ecoBadge">${mem.length}</span></h3><div class="ecoList">${mem.length?mem.map(m=>item(m.title,m.content,`<span>${esc(m.agent_code)}</span><span>${esc(m.category)}</span><span>${esc(m.visibility)}</span>`)).join(""):empty("حافظه اختصاصی ثبت نشده است.")}</div></section></div><section class="ecoCard" style="margin-top:14px"><h3>حافظه پروژه</h3><form class="ecoForm" data-form="project-memory"><select name="project_id" required><option value="">انتخاب پروژه</option>${projects.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select><input name="title" required placeholder="عنوان"><select name="category"><option value="general">عمومی</option><option value="decision">تصمیم</option><option value="research">پژوهش</option><option value="specification">مشخصات فنی</option></select><textarea name="content" required placeholder="محتوای حافظه"></textarea><label class="ecoMuted"><input type="checkbox" name="verified"> این مورد بررسی و تأیید شده است</label><button class="ecoBtn primary">ثبت در حافظه پروژه</button></form></section>`;
 }else if(state.tab==="points"){
  const a=d.account||{};$("#ecoContent").innerHTML=`<div class="ecoGrid"><section class="ecoCard"><div class="ecoMuted">موجودی 77COIN / IRD77</div><div class="ecoStat">${Number(a.balance||0).toLocaleString("en-US")}</div><div class="ecoMeta"><span>کسب‌شده: ${Number(a.lifetime_earned||0).toLocaleString("en-US")}</span><span>مصرف‌شده: ${Number(a.lifetime_spent||0).toLocaleString("en-US")}</span></div></section><section class="ecoCard"><h3>ثبت تراکنش مالک</h3><form class="ecoForm" data-form="points"><select name="direction"><option value="credit">افزایش اعتبار</option><option value="debit">کاهش اعتبار</option></select><input name="amount" type="number" min="1" step="1" required placeholder="مقدار"><input name="reason" required maxlength="500" placeholder="علت تراکنش"><button class="ecoBtn primary">ثبت تراکنش</button></form><p class="ecoMuted">این امتیاز داخلی است و به‌تنهایی ارزش پولی یا قابلیت انتقال رمزارزی ندارد.</p></section></div><section class="ecoCard" style="margin-top:14px"><h3>تاریخچه تراکنش‌ها</h3><div class="ecoList">${tx.length?tx.map(t=>item((t.direction==="credit"?"+":"−")+Number(t.amount).toLocaleString("en-US")+" IRD77",t.reason,`<span>${new Date(t.created_at).toLocaleString("fa-IR")}</span><span>${esc(t.direction)}</span>`)).join(""):empty("تراکنشی وجود ندارد.")}</div></section>`;
 }else if(state.tab==="agents"){
  $("#ecoContent").innerHTML=`<div class="ecoGrid"><section class="ecoCard"><h3>عامل‌های هوشمند <span class="ecoBadge">${agents.length}</span></h3><div class="ecoList">${agents.map(a=>item(a.agent_name,a.specialization||a.role,`<span>${esc(a.agent_code)}</span><span>${esc(a.model_provider||"بدون مدل")}</span><span>${esc(a.model_name||"—")}</span><span>${esc(a.status)}</span>`)).join("")||empty("عاملی ثبت نشده است.")}</div></section><section class="ecoCard"><h3>ارائه‌دهندگان API <span class="ecoBadge">${providers.length}</span></h3><div class="ecoList">${providers.map(p=>item(p.display_name,p.base_url,`<span>${esc(p.provider_code)}</span><span>${p.is_enabled?"فعال":"غیرفعال"}</span><span>${esc(p.status)}</span>`)).join("")||empty("ارائه‌دهنده‌ای ثبت نشده است.")}</div><p class="ecoMuted">برای افزودن یا تنظیم API، از بخش «مدل‌های هوشمند» در منوی اصلی استفاده کن؛ کلیدها فقط در Vault ذخیره می‌شوند.</p></section></div>`;
 }else{
  $("#ecoContent").innerHTML=`<section class="ecoCard"><h3>گزارش رویدادهای سیستمی</h3><div class="ecoList">${audit.length?audit.map(a=>item(a.action,a.entity_type,`<span>${new Date(a.created_at).toLocaleString("fa-IR")}</span>`)).join(""):empty("رویدادی ثبت نشده است.")}</div></section>`;
 }
}
async function submit(e){const form=e.target.closest("form[data-form]");if(!form)return;e.preventDefault();if(state.busy)return;state.busy=true;const fd=new FormData(form),v=Object.fromEntries(fd.entries());const kind=form.dataset.form;
 try{
  if(kind==="project")await api("project_create",{name:v.name,description:v.description||"",objectives:(v.objectives||"").split("\n").map(x=>x.trim()).filter(Boolean)});
  else if(kind==="agent-memory")await api("agent_memory_create",v);
  else if(kind==="project-memory")await api("project_memory_create",{...v,verified:fd.has("verified")});
  else if(kind==="points")await api("ird77_adjust",{...v,amount:Number(v.amount),idempotency_key:"ui-"+crypto.randomUUID()});
  form.reset();await refresh();toast("ثبت شد.");
 }catch(err){toast(err.message,true)}finally{state.busy=false}
}
async function click(e){const openBtn=e.target.closest("[data-open-project]");if(openBtn){const id=openBtn.dataset.openProject;try{const r=await api("project_memory_list",{project_id:id});const project=(state.data.projects||[]).find(p=>p.id===id);state.tab="memory";render();const content=$("#ecoContent");content.insertAdjacentHTML("afterbegin",`<section class="ecoCard" style="margin-bottom:14px"><h3>حافظه پروژه: ${esc(project?.name||"")}</h3><div class="ecoList">${(r.memory||[]).map(m=>item(m.title,m.content,`<span>${esc(m.category)}</span><span>${m.verified?"تأییدشده":"تأییدنشده"}</span>`)).join("")||empty("حافظه‌ای برای این پروژه ثبت نشده است.")}</div></section>`)}catch(err){toast(err.message,true)}return}
 const status=e.target.closest("[data-project-status]");if(status){try{await api("project_update",{id:status.dataset.projectStatus,status:status.dataset.status});await refresh();toast("وضعیت پروژه به‌روزرسانی شد.")}catch(err){toast(err.message,true)}}
}
shell();
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&$("#iridiumEcosystem")?.classList.contains("open"))refresh().catch(()=>{})});
})();
