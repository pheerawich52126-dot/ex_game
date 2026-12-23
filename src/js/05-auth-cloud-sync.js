/**
 * ============================================================================
 * 05-auth-cloud-sync.js (ต้นฉบับ index.html บรรทัด 9536–12259)
 * ============================================================================
 * หน้าที่:
 *   ระบบบัญชีผู้เล่น การยืนยันตัวตน และการซิงค์ข้อมูลข้ามอุปกรณ์ (Auth & Cloud Sync)
 *
 * หลักการทำงาน:
 *   ประกอบด้วย 3 ชั้นหลักที่ทำงานร่วมกัน/สำรองกัน:
 *   1) Firebase / Mock Local Adapter (ONL, onlApi, onlPull, onlFlush):
 *      ซิงค์ข้อมูลผ่าน Firestore REST API หรือโหมด Mock ใน localStorage พร้อมคิวส่งข้อมูลกันตกหล่น (ONL_PEND)
 *   2) Custom Auth (TC_AUTH): ระบบสมัครสมาชิก ล็อกอิน เปลี่ยนรหัสผ่าน จัดการแท็ก #xxxx รายชื่อแอดมิน
 *      และข้อมูล Known Users ในเครื่อง
 *   3) Cloudflare D1 / Worker Sync (TC_CLOUD, tcForceCloudSave):
 *      เรียก HTTP API ไปยัง /api/status, /api/auth/login, /api/auth/register, /api/sync/push,
 *      /api/sync/pull, /api/admin/* เพื่อซิงค์คลังการ์ด สถิติ เหรียญ และโปรไฟล์ขึ้นฐานข้อมูลกลาง
 *
 * สัญลักษณ์สำคัญ:
 *   ONL, onlPull, onlFlush, TC_CLOUD, tcForceCloudSave, tcGetAccounts, tcGetAdminList
 * ============================================================================
 */

/* ================= online accounts: e-mail sign-up / sign-in, each player's data kept on the server =================
   Only on the website build: deploy/firebase-config.js sets window.FB_CONFIG (or "mock" for a local stand-in while testing).
   The game keeps using localStorage as before; on sign-in the account's data is copied into it, and every change to the
   saved keys below goes back up to Firestore (users/{uid}/data/{key}). On claude.ai nothing here runs. */
const ONL={on:!!window.FB_CONFIG,user:null,api:null,dirty:new Set(),tm:null,busy:false,state:"",pulled:false};
/* the game logo, as on the home screen (with เถื่อน) */
const ONL_LOGO='<div class="lb-logo onl-logo2">BATTLE OF <span>TALINGCHAN</span><i class="lb-online">เถื่อน</i></div>';
const ONL_KEYS=["botcg-coll","botcg-decks","botcg-history","botcg-lobby","botcg-profile","botcg-stats","botcg-settings"];
const ONL_LS=(()=>{try{return window.localStorage;}catch(e){return null;}})();
/* v164: keys changed here but not yet confirmed by the server are listed in this browser, so a refresh (or a closed tab)
   before the upload finished keeps this browser's newer copy and sends it, instead of the older server copy winning */
const ONL_PEND="botcg-onl-pending",ONL_RAW={set:Storage.prototype.setItem,rm:Storage.prototype.removeItem};
function onlPendWrite(){if(!ONL_LS||!ONL.user)return;const keys=[...new Set([...ONL.dirty,...(ONL.flying||[])])],at={};ONL.dirtyAt=ONL.dirtyAt||{};
  for(const k of keys)at[k]=ONL.dirtyAt[k]||Date.now();
  try{if(keys.length)ONL_RAW.set.call(ONL_LS,ONL_PEND,JSON.stringify({uid:ONL.user.uid,keys,at}));else ONL_RAW.rm.call(ONL_LS,ONL_PEND);}catch(e){}}
function onlPendRead(){try{return JSON.parse(ONL_LS.getItem(ONL_PEND)||"null");}catch(e){return null;}}
/* ---- the server: Firebase, or a stand-in that keeps "accounts" in this browser (testing only) ---- */
async function onlApi(){
  if(ONL.api)return ONL.api;
  if(window.FB_CONFIG==="mock"){
    const db=()=>{try{return JSON.parse(ONL_LS.getItem("mock-fb")||"{}");}catch(e){return {};}},put=d=>ONL_LS.setItem("mock-fb",JSON.stringify(d));
    const err=c=>{const e=new Error(c);e.code=c;return e;};let cur=null;const subs=[];
    const signIn=u=>{cur=u;ONL_LS.setItem("mock-fb-cur",u?JSON.stringify(u):"");subs.forEach(f=>f(cur));return cur;};
    try{const s=ONL_LS.getItem("mock-fb-cur");if(s)cur=JSON.parse(s);}catch(e){}
    ONL.api={
      onUser(f){subs.push(f);setTimeout(()=>f(cur),0);},
      async signUp(email,pw){await sleep(250);const d=db();d.users=d.users||{};if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw err("auth/invalid-email");if(pw.length<6)throw err("auth/weak-password");
        if(Object.values(d.users).some(u=>u.email===email))throw err("auth/email-already-in-use");const uid="m"+Date.now();d.users[uid]={email,pw,data:{}};put(d);return signIn({uid,email});},
      async signIn(email,pw){await sleep(250);const d=db();const e=Object.entries(d.users||{}).find(([,u])=>u.email===email);if(!e||e[1].pw!==pw)throw err("auth/invalid-credential");return signIn({uid:e[0],email});},
      async reset(email){await sleep(200);const d=db();if(!Object.values(d.users||{}).some(u=>u.email===email))throw err("auth/user-not-found");},
      async google(){await sleep(250);const email=prompt("(ทดสอบ) อีเมล Google","g@test.com");if(!email)throw err("auth/popup-closed-by-user");
        const d=db();d.users=d.users||{};let e=Object.entries(d.users).find(([,u])=>u.email===email);if(!e){const uid="g"+Date.now();d.users[uid]={email,pw:null,data:{}};put(d);e=[uid];}
        ONL.gName=email.split("@")[0];return signIn({uid:e[0],email});},
      async signOut(){signIn(null);},
      async ping(uid){const d=db();d.presence=d.presence||{};d.presence[uid]=Date.now();put(d);},
      async online(){const d=db(),t=Date.now()-ONL_SEEN;return Object.values(d.presence||{}).filter(x=>x>t).length;},
      async load(uid){const d=db(),U=d.users&&d.users[uid];const out=Object.assign({},(U&&U.data)||{});Object.defineProperty(out,"__t",{value:Object.assign({},(U&&U.times)||{}),enumerable:false});return out;},
      async save(uid,kv){const d=db();d.users=d.users||{};if(!d.users[uid])d.users[uid]={email:uid,pw:null,data:{}};Object.assign(d.users[uid].data,kv);const T=d.users[uid].times=d.users[uid].times||{};for(const k of Object.keys(kv))T[k]=Date.now();put(d);}};
    return ONL.api;}
  const V="10.12.2",B=`https://www.gstatic.com/firebasejs/${V}/`;
  const [{initializeApp},A,F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-auth.js"),import(B+"firebase-firestore.js")]);
  const app=initializeApp(window.FB_CONFIG),auth=A.getAuth(app),fs=F.getFirestore(app);
  try{await A.setPersistence(auth,A.browserLocalPersistence);}catch(e){}
  ONL.api={
    onUser(f){A.onAuthStateChanged(auth,u=>f(u?{uid:u.uid,email:u.email,name:u.displayName||""}:null));},
    async signUp(email,pw){const r=await A.createUserWithEmailAndPassword(auth,email,pw);return {uid:r.user.uid,email:r.user.email};},
    async signIn(email,pw){const r=await A.signInWithEmailAndPassword(auth,email,pw);return {uid:r.user.uid,email:r.user.email};},
    async reset(email){await A.sendPasswordResetEmail(auth,email);},
    async google(){const pv=new A.GoogleAuthProvider();pv.setCustomParameters({prompt:"select_account"});
      try{const r=await A.signInWithPopup(auth,pv);ONL.gName=r.user.displayName||"";return {uid:r.user.uid,email:r.user.email};}
      catch(e){if(e&&(e.code==="auth/popup-blocked"||e.code==="auth/operation-not-supported-in-this-environment")){await A.signInWithRedirect(auth,pv);return null;}throw e;}},
    async signOut(){await A.signOut(auth);},
    /* v172: the account's own data (check-in, load, save) goes by plain requests to Firestore's REST door, not the SDK's live streaming link:
       on some phones and in-app browsers that link never delivers — reads (the online count) came back but every write waited for ever */
    async ping(uid){await onlRest.commit([{update:{name:onlRest.doc("presence/"+uid),fields:{}},updateTransforms:onlRest.stamp("t")}]);},
    async online(){const r=await F.getCountFromServer(F.query(F.collection(fs,"presence"),F.where("t",">",F.Timestamp.fromMillis(Date.now()-ONL_SEEN))));return r.data().count;},
    async load(uid){return await onlRest.load(uid);},
    async save(uid,kv){await onlRest.commit(onlRest.saveWrites(uid,kv));if(ONL.metaNext){ONL.metaSent=ONL.metaNext;ONL.metaNext=null;}}};
  /* the REST door needs the signed-in player's token; it is kept so a save can still go out as the page is left */
  const PID=window.FB_CONFIG.projectId,DOC=`projects/${PID}/databases/(default)/documents`,API=`https://firestore.googleapis.com/v1/${DOC}`,KEY=window.FB_CONFIG.apiKey;
  const tok=async()=>{const u=auth.currentUser;if(!u){const e=new Error("not signed in");e.code="unauthenticated";throw e;}const t=await u.getIdToken();ONL.tok=t;ONL.tokAt=Date.now();return t;};
  const fail=async r=>{let j=null;try{j=await r.json();}catch(e){}const st=(j&&j.error&&j.error.status)||("http-"+r.status);const e=new Error((j&&j.error&&j.error.message)||("HTTP "+r.status));e.code=String(st).toLowerCase().replace(/_/g,"-");return e;};
  window.onlRest={doc:p=>DOC+"/"+p,stamp:f=>[{fieldPath:f,setToServerValue:"REQUEST_TIME"}],
    async commit(writes,o){o=o||{};const t=o.tok||await tok();
      const r=await fetch(`${API}:commit?key=${KEY}`,{method:"POST",keepalive:!!o.keepalive,headers:{"content-type":"application/json",authorization:"Bearer "+t},body:JSON.stringify({writes})});if(!r.ok)throw await fail(r);},
    saveWrites(uid,kv){const w=Object.entries(kv).map(([k,v])=>({update:{name:DOC+"/users/"+uid+"/data/"+k,fields:{v:{stringValue:String(v==null?"":v)}}},updateTransforms:onlRest.stamp("t")}));
      const nm=onlName();if(ONL.metaSent!==uid+"|"+nm){w.push({update:{name:DOC+"/users/"+uid,fields:{email:{stringValue:(ONL.user&&ONL.user.email)||""},name:{stringValue:nm}}},updateMask:{fieldPaths:["email","name"]},updateTransforms:onlRest.stamp("last")});ONL.metaNext=uid+"|"+nm;}
      return w;},
    async load(uid){const t=await tok(),out={},times={};let page="";
      for(let n=0;n<5;n++){const r=await fetch(`${API}/users/${uid}/data?pageSize=100${page?"&pageToken="+encodeURIComponent(page):""}&key=${KEY}`,{headers:{authorization:"Bearer "+t},cache:"no-store"});
        if(!r.ok)throw await fail(r);const j=await r.json();
        for(const d of j.documents||[]){const k=String(d.name).split("/").pop(),f=d.fields||{};if(f.v&&typeof f.v.stringValue==="string"){out[k]=f.v.stringValue;const ts=f.t&&f.t.timestampValue;if(ts)times[k]=Date.parse(ts);}}
        if(!j.nextPageToken)break;page=j.nextPageToken;}
      Object.defineProperty(out,"__t",{value:times,enumerable:false});return out;}};
  return ONL.api;}
const ONL_ERR={"auth/popup-closed-by-user":"ยกเลิกการเข้าสู่ระบบด้วย Google","auth/cancelled-popup-request":"ยกเลิกการเข้าสู่ระบบด้วย Google",
  "auth/unauthorized-domain":"เว็บนี้ยังไม่ได้รับอนุญาตใน Firebase (Authorized domains)","auth/account-exists-with-different-credential":"อีเมลนี้สมัครไว้ด้วยรหัสผ่าน — เข้าสู่ระบบด้วยอีเมลแทน","auth/invalid-email":"รูปแบบอีเมลไม่ถูกต้อง","auth/missing-email":"กรอกอีเมลก่อน","auth/weak-password":"รหัสผ่านต้องยาวอย่างน้อย 6 ตัว",
  "auth/email-already-in-use":"อีเมลนี้สมัครไว้แล้ว — กดแท็บ เข้าสู่ระบบ","auth/invalid-credential":"อีเมลหรือรหัสผ่านไม่ถูกต้อง","auth/wrong-password":"อีเมลหรือรหัสผ่านไม่ถูกต้อง",
  "auth/user-not-found":"ไม่พบบัญชีของอีเมลนี้","auth/too-many-requests":"ลองผิดหลายครั้งเกินไป รอสักครู่แล้วลองใหม่","auth/network-request-failed":"ต่ออินเทอร์เน็ตไม่ได้ ลองใหม่อีกครั้ง",
  "auth/missing-password":"กรอกรหัสผ่านก่อน","permission-denied":"บันทึกขึ้นเซิร์ฟเวอร์ไม่ได้ (สิทธิ์ไม่พอ)","resource-exhausted":"เซิร์ฟเวอร์เต็มโควตาวันนี้"};
const onlErr=e=>ONL_ERR[e&&e.code]||("เกิดข้อผิดพลาด: "+(e&&(e.code||e.message)||e));
function onlName(){try{const p=JSON.parse(ONL_LS.getItem("botcg-profile")||"{}");return p.displayName||p.name||"";}catch(e){return "";}}
/* ---- copy the account's data into this browser, or this browser's data up to a new account ---- */
const onlLocal=()=>{const o={};for(const k of ONL_KEYS){const v=ONL_LS.getItem(k);if(v!=null)o[k]=v;}return o;};
function onlApply(kv){ONL.applying=true;try{for(const k of ONL_KEYS){if(kv[k]!=null)ONL_LS.setItem(k,kv[k]);else ONL_LS.removeItem(k);}}finally{ONL.applying=false;}}
async function onlPull(){const api=await onlApi(),u=ONL.user;const cloud=await api.load(u.uid);const local=onlLocal();
  if(!Object.keys(cloud).length&&ONL.gName&&!ONL.newName)ONL.newName=ONL.gName;ONL.gName=null;
  const cloudHas=Object.keys(cloud).length>0,localHas=!!(local["botcg-coll"]||local["botcg-stats"]||local["botcg-decks"]);
  if(!cloudHas&&localHas&&!ONL.fresh){
    /* an account with nothing on the server yet: offer what this browser already has */
    const take=await onlAsk("ย้ายข้อมูลในเครื่องนี้?","<p>เครื่องนี้มีข้อมูลที่เล่นไว้ (การ์ด เงิน เด็ค เลเวล) — ย้ายขึ้นบัญชีนี้เลยไหม?</p>",[["เริ่มใหม่ในบัญชีนี้",false],["ย้ายขึ้นบัญชี",true]]);
    if(!take)onlApply({});if(ONL.newName&&(!take||!onlName()))onlSetName(ONL.newName);
    await api.save(u.uid,take?onlLocal():{"botcg-profile":ONL_LS.getItem("botcg-profile")||""});ONL.pulled=true;return;}
  if(ONL.fresh&&localHas){const take=await onlAsk("ย้ายข้อมูลในเครื่องนี้?","<p>เครื่องนี้มีข้อมูลที่เล่นไว้ — ใช้เป็นข้อมูลเริ่มต้นของบัญชีใหม่ไหม?</p>",[["เริ่มใหม่",false],["ย้ายขึ้นบัญชี",true]]);
    if(take){if(ONL.newName)onlSetName(ONL.newName);await api.save(u.uid,onlLocal());ONL.pulled=true;return;}onlApply({});}
  else{const pend=onlPendRead(),keep={};
    const ct=cloud.__t||{},pat=(pend&&pend.at)||{};
    if(pend&&pend.uid===u.uid&&Array.isArray(pend.keys))for(const k of pend.keys)if(ONL_KEYS.includes(k)&&(!ct[k]||!pat[k]||pat[k]>ct[k]))keep[k]=ONL_LS.getItem(k);
    onlApply(cloud);
    if(Object.keys(keep).length){for(const [k,v] of Object.entries(keep)){if(v!=null)ONL_RAW.set.call(ONL_LS,k,v);else ONL_RAW.rm.call(ONL_LS,k);}
      const kv={};for(const [k,v] of Object.entries(keep))kv[k]=v==null?"":v;await api.save(u.uid,kv);}
    try{ONL_RAW.rm.call(ONL_LS,ONL_PEND);}catch(e){}}
  if(ONL.newName){onlSetName(ONL.newName);await api.save(u.uid,{"botcg-profile":ONL_LS.getItem("botcg-profile")});}ONL.pulled=true;}
function onlSetName(n){let p={};try{p=JSON.parse(ONL_LS.getItem("botcg-profile")||"{}");}catch(e){}p.name=String(n).slice(0,20);ONL_LS.setItem("botcg-profile",JSON.stringify(p));}
/* ---- every saved change goes up a moment later ---- */
if(ONL.on&&ONL_LS){const SP=Storage.prototype,_set=SP.setItem,_rm=SP.removeItem;
  const mark=k=>{if(ONL.applying||!ONL.user||!ONL.pulled||!ONL_KEYS.includes(k))return;ONL.dirty.add(k);(ONL.dirtyAt=ONL.dirtyAt||{})[k]=Date.now();onlPendWrite();clearTimeout(ONL.tm);ONL.tm=setTimeout(onlFlush,2000);onlBadge();};
  SP.setItem=function(k,v){const o=this===ONL_LS?SP.getItem.call(this,k):null;const r=_set.call(this,k,v);if(this===ONL_LS&&o!==String(v))mark(String(k));return r;};
  SP.removeItem=function(k){const r=_rm.call(this,k);if(this===ONL_LS)mark(String(k));return r;};
  addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"){onlBeacon();onlFlush();}});
  addEventListener("pagehide",()=>{onlBeacon();onlFlush();});}
/* v172: the changes still waiting go out at once as a keep-alive request (small enough, token still fresh) — the browser completes it even
   if the phone freezes or closes the page; the list of waiting keys stays, so nothing depends on it */
function onlBeacon(){try{if(!ONL.user||!ONL.dirty.size||typeof onlRest==="undefined"||!ONL.tok||Date.now()-(ONL.tokAt||0)>45*60e3)return false;
  const kv={};for(const k of ONL.dirty){const v=ONL_LS.getItem(k);kv[k]=v==null?"":v;}const w=onlRest.saveWrites(ONL.user.uid,kv);if(JSON.stringify(w).length>60000)return false;
  onlRest.commit(w,{tok:ONL.tok,keepalive:true}).catch(()=>{});return true;}catch(e){return false;}}
/* v164: a change made while an upload is on its way is sent right after it (before, it waited for the next change) */
async function onlFlush(){if(!ONL.user||!ONL.dirty.size)return;if(ONL.busy){clearTimeout(ONL.tm);ONL.tm=setTimeout(onlFlush,600);return;}
  if(ONL.stuck){onlBadge();return;}
  const keys=[...ONL.dirty];ONL.dirty.clear();ONL.flying=new Set(keys);ONL.busy=true;onlBadge();
  const kv={};for(const k of keys){const v=ONL_LS.getItem(k);kv[k]=v==null?"":v;}let ok=false;
  const sv=(await onlApi()).save(ONL.user.uid,kv);
  try{await onlWithin(sv,25000,"save");ONL.state="ok";ok=true;}catch(e){for(const k of keys)ONL.dirty.add(k);ONL.state="err";ONL.lastErr=onlErr(e);clearTimeout(ONL.tm);
    if(e&&String(e.code||"").startsWith("timeout")){ONL.lastErr="เซิร์ฟเวอร์ยังไม่ตอบ (อาจเต็มโควตาวันนี้)";ONL.stuck=sv;
      const go=()=>{if(ONL.stuck!==sv)return;ONL.stuck=null;ONL.state="ok";onlBadge();clearTimeout(ONL.tm);ONL.tm=setTimeout(onlFlush,300);};sv.then(go,go);}
    else ONL.tm=setTimeout(onlFlush,8000);}
  finally{ONL.flying=null;ONL.busy=false;onlPendWrite();onlBadge();if(ok&&ONL.dirty.size){clearTimeout(ONL.tm);ONL.tm=setTimeout(onlFlush,300);}}}
/* a small cloud mark on the home screen: saved / saving / not saved */
function onlBadge(){if(!ONL.on)return;let b=document.getElementById("onlBadge");if(!b){b=document.createElement("button");b.id="onlBadge";b.type="button";document.body.appendChild(b);
    b.addEventListener("click",()=>{if(typeof showPage==="function")showPage("settings");});}
  const st=!ONL.user?"off":ONL.busy||ONL.dirty.size?"sync":ONL.state==="err"?"err":"ok";
  b.className="onl-badge s-"+st;b.hidden=!ONL.user||!(document.getElementById("home")&&!document.getElementById("home").hidden);
  b.textContent=st==="ok"?"☁ บันทึกแล้ว":st==="sync"?"☁ กำลังบันทึก…":st==="err"?"☁ ยังไม่ได้บันทึก · "+String(ONL.lastErr||"").slice(0,60):"";b.title=st==="err"?ONL.lastErr||"":ONL.user?ONL.user.email:"";}
/* ================= custom account & authentication system (TC_AUTH) ================= */
const TC_USERS_KEY = "botcg_users_v2";
const TC_ACTIVE_KEY = "botcg_active_user";
const TC_GIFTS_KEY = "botcg_gifts_v1";
const TC_ADMIN_CODE_KEY = "botcg_admin_code";
const TC_ADMIN_LIST_KEY = "botcg_admin_list";
const TC_KNOWN_USERS_KEY = "botcg_known_users_v1";
const TC_RENAMED_USERS_KEY = "botcg_renamed_users_v1";

function tcGetRenamedMap(){
  try {
    return JSON.parse(localStorage.getItem(TC_RENAMED_USERS_KEY) || "{}");
  } catch(e){
    return {};
  }
}

function tcGetDeletedSet(){
  try {
    const list = JSON.parse(localStorage.getItem("botcg_deleted_accounts") || "[]");
    return new Set(list.map(x => String(x).toLowerCase()));
  } catch(e){
    return new Set();
  }
}

function tcIsGhostOwner(str){
  if(!str) return false;
  let s = String(str).trim().toLowerCase();
  if(s.startsWith("@")) s = s.slice(1);
  const atMatch = s.match(/\(@?([a-zA-Z0-9_]+)#(\d{4})\)/);
  if(atMatch){
    const u = atMatch[1].toLowerCase(), t = atMatch[2];
    if(u.startsWith("keehe") && t !== "7575") return true;
    if(u.startsWith("keehe") && t === "7575") return false;
  }
  if(s === "keeheexd123#7575") return false;
  if(/^keehe+xd123$/i.test(s)) return true;
  if(/^keehe+xd123#/i.test(s) && !/^keehe+xd123#7575$/i.test(s)) return true;
  if(s.includes("keeheexd123#1000") || s.includes("keeheeexd123#1000")) return true;
  return false;
}

function tcIsUserOnline(fullTag){
  if(!fullTag || typeof TC_NET === "undefined" || !TC_NET.onlineUsers) return false;
  if(tcIsGhostOwner(fullTag)) return false;
  const targetLow = fullTag.toLowerCase();
  for(const [u, ts] of TC_NET.onlineUsers.entries()){
    if(tcIsGhostOwner(u)) continue;
    if(u.toLowerCase() === targetLow && (Date.now() - ts < 80000)){
      return true;
    }
  }
  return false;
}

function tcGetUserLastSeen(acc){
  if(!acc) return Date.now();
  if(typeof TC_NET !== "undefined" && TC_NET.onlineUsers){
    const targetLow = (acc.full || "").toLowerCase();
    for(const [u, ts] of TC_NET.onlineUsers.entries()){
      if(tcIsGhostOwner(u)) continue;
      if(u.toLowerCase() === targetLow) return ts;
    }
  }
  return acc.lastSeen || acc.created || Date.now();
}

function tcFormatUserLabel(accOrTag, optDisplayName){
  if(!accOrTag) return "ผู้เล่น(@user#0000)";
  let uname = "", tag = "0000", disp = "";
  if(typeof accOrTag === "object"){
    uname = accOrTag.username || (accOrTag.full ? accOrTag.full.split("#")[0] : accOrTag.name) || "user";
    tag = accOrTag.tag || (accOrTag.full ? accOrTag.full.split("#")[1] : "0000") || "0000";
    disp = optDisplayName || accOrTag.displayName || accOrTag.name || uname;
  } else {
    const str = String(accOrTag || "").trim();
    if(/^\S+.*?\(@[a-zA-Z0-9_]+#\d{4}\)$/.test(str)){
      if(/@keehe+xd123#\d{4}/i.test(str)){
        return str.replace(/@keehe+xd123#\d{4}/i, "@Keeheexd123#7575");
      }
      return str;
    }
    const accounts = (typeof tcGetAccounts === "function") ? tcGetAccounts() : {};
    const acc = accounts[str.toLowerCase()];
    if(acc){
      uname = acc.username || (acc.full ? acc.full.split("#")[0] : acc.name) || "user";
      tag = acc.tag || (acc.full ? acc.full.split("#")[1] : "0000") || "0000";
      disp = optDisplayName || acc.displayName || acc.name || uname;
    } else {
      const parts = str.split("#");
      uname = parts[0] || "user";
      tag = parts[1] || "0000";
      disp = optDisplayName || uname;
    }
  }
  uname = String(uname).replace(/^@/, '');
  if(uname.toLowerCase() === "keeheexd123"){
    tag = "7575";
  }
  return `${disp}(@${uname}#${tag})`;
}

function tcSetDisplayName(newDisplayName){
  newDisplayName = String(newDisplayName || "").trim().slice(0, 25);
  if(!newDisplayName) return { ok: false, err: "กรุณาระบุชื่อที่ต้องการแสดง" };

  const p = loadProf();
  const oldDisplayName = p.displayName || p.name || "";
  const activeUser = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || p.username || "ผู้เล่น#0000";
  const userKey = activeUser.toLowerCase();

  p.displayName = newDisplayName;
  p.name = newDisplayName;
  saveProf(p);

  const accounts = tcGetAccounts();
  let acc = accounts[userKey];
  if(acc){
    acc.displayName = newDisplayName;
    acc.name = newDisplayName;
    acc.lastSeen = Date.now();
    acc.data = acc.data || {};
    acc.data.profile = JSON.stringify(p);
    tcSaveAccounts(accounts);
  }

  if(typeof tcSyncActiveAccountData === "function") tcSyncActiveAccountData(false);
  if(typeof tcForceCloudSave === "function") tcForceCloudSave();

  // Update author on shared decks created by this user
  try {
    const shared = tcGetSharedDecks();
    let ch = false;
    for(const d of shared){
      if(!d) continue;
      const dUid = String(d.uid || "").toLowerCase();
      const dAuthId = String(d.authorId || "").toLowerCase();
      if(dUid === userKey || dAuthId === userKey || d.uid === activeUser || d.author === oldDisplayName){
        d.author = newDisplayName;
        d.authorId = userKey;
        ch = true;
      }
    }
    if(ch){
      tcSaveSharedDecks(shared);
      if(typeof SH !== "undefined"){
        SH.list = shared;
        if(typeof PG !== "undefined" && PG.kind === "decklist" && typeof renderPage === "function"){
          renderPage();
        }
      }
    }
  } catch(e){}

  // Broadcast over TC_NET to all players & Owner
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish(TC_NET.topicAccounts, {
      type: "update_display_name",
      user: activeUser,
      displayName: newDisplayName
    });
    TC_NET.publish(TC_NET.topicDecks, {
      type: "update_author",
      user: activeUser,
      uid: userKey,
      displayName: newDisplayName
    });
    if(typeof TC_NET.sendPresence === "function") TC_NET.sendPresence();
  }

  if(typeof tcRefreshPlayerPanelIfNeeded === "function") tcRefreshPlayerPanelIfNeeded();

  return { ok: true, displayName: newDisplayName };
}

function tcGetKnownUsers(){
  const set = new Set();
  const deleted = tcGetDeletedSet();
  const renamed = tcGetRenamedMap();

  const isValid = t => {
    if(!t || !String(t).includes("#")) return false;
    const k = String(t).toLowerCase();
    if(tcIsGhostOwner(k) || deleted.has(k)) return false;
    if(renamed[k]) return false;
    return true;
  };

  // 1. From local registered accounts map
  if(typeof tcGetAccounts === "function"){
    const accs = tcGetAccounts();
    for(const k of Object.keys(accs)){
      if(tcIsGhostOwner(k)) continue;
      if(accs[k] && accs[k].full && isValid(accs[k].full)) set.add(accs[k].full);
    }
  }
  // 2. From localStorage known users cache
  try {
    const list = JSON.parse(localStorage.getItem(TC_KNOWN_USERS_KEY) || "[]");
    if(Array.isArray(list)){
      for(const u of list) if(isValid(u)) set.add(String(u));
    }
  } catch(e){}
  // 3. From active user / profile
  if(typeof tcGetActiveUser === "function"){
    const act = tcGetActiveUser();
    if(isValid(act)) set.add(act);
  }
  if(typeof loadProf === "function"){
    const p = loadProf();
    const profFull = p.username && p.tag ? (p.username + "#" + p.tag) : (p.name || "");
    if(isValid(profFull)) set.add(profFull);
  }
  // 4. From current online users via TC_NET
  if(typeof TC_NET !== "undefined" && TC_NET.onlineUsers){
    for(const u of TC_NET.onlineUsers.keys()){
      if(isValid(u)) set.add(u);
    }
  }
  // 5. Always include owner
  set.add("Keeheexd123#7575");
  return Array.from(set).filter(x => !tcIsGhostOwner(x));
}

function tcRenameKnownUser(oldFull, newFull){
  if(!oldFull || !newFull) return;
  const oldKey = oldFull.toLowerCase();
  const newKey = newFull.toLowerCase();
  if(oldKey === newKey) return;

  const renMap = tcGetRenamedMap();
  renMap[oldKey] = newFull;
  try {
    localStorage.setItem(TC_RENAMED_USERS_KEY, JSON.stringify(renMap));
  } catch(e){}

  try {
    let list = JSON.parse(localStorage.getItem(TC_KNOWN_USERS_KEY) || "[]");
    list = list.filter(x => x && x.toLowerCase() !== oldKey);
    if(!list.some(x => x && x.toLowerCase() === newKey)){
      list.push(newFull);
    }
    localStorage.setItem(TC_KNOWN_USERS_KEY, JSON.stringify(list));
  } catch(e){}
}

function tcSaveKnownUser(fullTag){
  fullTag = String(fullTag || "").trim();
  if(!fullTag || !fullTag.includes("#") || tcIsGhostOwner(fullTag)) return;
  const deleted = tcGetDeletedSet();
  const renamed = tcGetRenamedMap();
  const k = fullTag.toLowerCase();
  if(deleted.has(k) || renamed[k]) return;

  const list = tcGetKnownUsers();
  if(!list.some(x => x.toLowerCase() === k)){
    list.push(fullTag);
    try {
      localStorage.setItem(TC_KNOWN_USERS_KEY, JSON.stringify(list));
    } catch(e){}
    if(typeof tcIsOwner === "function" && tcIsOwner() && typeof TC_NET !== "undefined" && TC_NET.publish){
      TC_NET.publish("botcg/v2/accounts", { type: "sync_users", list: list }, true);
    }
  }
}

function tcUserExists(inputStr){
  inputStr = String(inputStr || "").trim();
  if(!inputStr) return { exists: false };
  // If input is formatted like "displayname(@username#number)" or has (@username#number)
  const atMatch = inputStr.match(/\(@?([a-zA-Z0-9_]+)#(\d{4})\)/);
  if(atMatch){
    inputStr = atMatch[1] + "#" + atMatch[2];
  } else if(inputStr.startsWith("@")){
    inputStr = inputStr.slice(1);
  }
  const low = inputStr.toLowerCase();
  const accounts = (typeof tcGetAccounts === "function") ? tcGetAccounts() : {};

  // 1. Direct match in accounts map
  if(accounts[low]){
    return { exists: true, user: accounts[low].full };
  }
  // 2. Match by username#tag or full
  for(const k of Object.keys(accounts)){
    const acc = accounts[k];
    if(acc && acc.full && acc.full.toLowerCase() === low){
      return { exists: true, user: acc.full };
    }
    if(acc && acc.username && acc.tag && (acc.username.toLowerCase() + "#" + acc.tag) === low){
      return { exists: true, user: acc.full };
    }
  }
  // 3. Match from known users list
  const all = tcGetKnownUsers();
  const matched = all.find(x => x.toLowerCase() === low);
  if(matched) return { exists: true, user: matched };

  // 4. Match by username only (without tag) if unique
  if(!low.includes("#")){
    const unameMatches = Object.values(accounts).filter(a => (a.username || a.name || "").toLowerCase() === low);
    if(unameMatches.length === 1){
      return { exists: true, user: unameMatches[0].full };
    }
    // Also check displayName
    const dispMatches = Object.values(accounts).filter(a => (a.displayName || "").toLowerCase() === low);
    if(dispMatches.length === 1){
      return { exists: true, user: dispMatches[0].full };
    }
  }

  return { exists: false };
}

function tcGetAdminList(){
  let list = [];
  try{
    const l = JSON.parse(localStorage.getItem(TC_ADMIN_LIST_KEY) || '[]');
    list = Array.isArray(l) ? l : [];
  }catch(e){ list = []; }
  if(!list.length) list = ["Keeheexd123#7575", "CuteBear4132#4608", "Kuy56#7554"];
  list = list.filter(x => x.toLowerCase() !== "keeheeexd123#7575");
  if(!list.some(x => x.toLowerCase() === "keeheexd123#7575")) list.unshift("Keeheexd123#7575");
  return list;
}
function tcSaveAdminList(list){
  try{ localStorage.setItem(TC_ADMIN_LIST_KEY, JSON.stringify(list)); }catch(e){}
}
function tcAddAdmin(tag){
  tag = String(tag || "").trim();
  if(!tag) return { ok: false, err: "กรุณาระบุ Username หรือเลือกจากรายชื่อ เช่น CuteBear4132#4608" };

  // Check whether user actually exists in the system
  const check = tcUserExists(tag);
  if(!check.exists){
    return {
      ok: false,
      err: `ไม่พบชื่อผู้ใช้ "${tag}" ในระบบ (ผู้เล่นต้องสมัครบัญชีก่อน จึงจะแต่งตั้งเป็นแอดมินได้)`
    };
  }

  const exactTag = check.user;
  const list = tcGetAdminList();
  if(list.some(x => x.toLowerCase() === exactTag.toLowerCase())){
    const disp = (typeof tcFormatUserLabel === "function") ? tcFormatUserLabel(exactTag) : exactTag;
    return { ok: false, err: `บัญชี ${disp} เป็นแอดมินอยู่แล้ว` };
  }
  list.push(exactTag);
  tcSaveAdminList(list);
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish("botcg/v2/admins", list, true);
  }
  return { ok: true, user: exactTag };
}
function tcRemoveAdmin(tag){
  tag = String(tag || "").trim();
  if(tcIsOwner(tag)){
    return { ok: false, err: "ไม่สามารถปลดสิทธิ์เจ้าของระบบ (Owner) ได้" };
  }
  let list = tcGetAdminList();
  list = list.filter(x => x.toLowerCase() !== tag.toLowerCase());
  tcSaveAdminList(list);
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish("botcg/v2/admins", list, true);
  }
  return { ok: true };
}
const TC_OWNER_TAG = "keeheexd123#7575";

function tcNormalizeTag(str){
  if(!str) return "";
  let s = String(str).trim().toLowerCase();
  if(s.startsWith("@")) s = s.slice(1);
  const atMatch = s.match(/\(@?([a-zA-Z0-9_]+)#(\d{4})\)/);
  if(atMatch) return atMatch[1] + "#" + atMatch[2];
  return s;
}

/* หมายเหตุความปลอดภัย: การตรวจสิทธิ์ฝั่ง Browser (tcIsOwner / tcIsAdmin) ใช้สำหรับแสดงผล UI เท่านั้น
   การยืนยันสิทธิ์จริงต้องตรวจสอบ Session/Token ฝั่งเซิร์ฟเวอร์ (/api/admin/*) เสมอ */
function tcIsOwner(name){
  const activeUser = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "";
  const p = (typeof loadProf === "function") ? (loadProf() || {}) : {};
  const activeFull = tcNormalizeTag(activeUser || (p.username && p.tag ? (p.username + "#" + p.tag) : ""));
  const isActiveOwner = activeFull === TC_OWNER_TAG;

  if(name){
    const s = tcNormalizeTag(name);
    if(typeof tcIsGhostOwner === "function" && tcIsGhostOwner(s)) return false;
    return s === TC_OWNER_TAG;
  }

  return isActiveOwner;
}
function tcIsAdmin(name){
  if(typeof tcIsOwner === "function" && tcIsOwner(name)) return true;
  const list = tcGetAdminList().map(x => tcNormalizeTag(x)).filter(Boolean);

  const matchItem = (str) => {
    const s = tcNormalizeTag(str);
    if(!s || !s.includes("#")) return false;
    return list.includes(s);
  };

  if(name){
    if(typeof name === "object"){
      const u = name.username || name.name;
      const t = name.tag;
      const f = name.full || (u && t ? (u + "#" + t) : "");
      return matchItem(f);
    }
    return matchItem(name);
  }

  const activeUser = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "";
  const p = (typeof loadProf === "function") ? (loadProf() || {}) : {};
  const myFull = activeUser || (p.username && p.tag ? (p.username + "#" + p.tag) : "");
  return matchItem(myFull);
}

function tcSyncPermissions(customName){
  if(typeof loadProf !== "function" || typeof saveProf !== "function") return null;
  const p = loadProf();
  const activeUser = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "";
  const myFull = activeUser || (p.username && p.tag ? (p.username + "#" + p.tag) : "") || p.username || p.name || "";
  const name = String(customName || myFull).trim();

  const isOw = (typeof tcIsOwner === "function") && (tcIsOwner(name) || tcIsOwner());
  const isAdm = isOw || ((typeof tcIsAdmin === "function") && (tcIsAdmin(name) || tcIsAdmin()));

  if(isOw){
    p.isOwner = true;
    p.isSuperOwner = true;
    p.isAdmin = true;
    p.dev = "owner_token";
  } else if(isAdm){
    p.isOwner = false;
    p.isAdmin = true;
    p.isSuperOwner = false;
    p.dev = "owner_token";
  } else {
    p.isOwner = false;
    p.isAdmin = false;
    p.isSuperOwner = false;
    p.dev = "";
  }
  saveProf(p);

  const admBtn = document.querySelector(".adm-btn");
  if(admBtn){
    admBtn.style.display = isAdm ? "flex" : "none";
  }
  const ov = document.getElementById("tcAdminOverlay");
  if(ov && !ov.hidden && !isAdm){
    ov.hidden = true;
    if(typeof zwToast === "function") zwToast("⚠️ สิทธิ์ผู้ดูแลระบบของคุณถูกยกเลิกแล้ว");
  }
  return p;
}

function tcSyncOnlUser(fullId){
  if(!fullId) return;
  window.ONL = window.ONL || { on: true, dirty: new Set() };
  ONL.user = {
    uid: fullId.toLowerCase(),
    name: fullId,
    email: fullId.toLowerCase().replace("#", "_") + "@botcg.local"
  };
  ONL.on = true;
  ONL.pulled = true;
  ONL.state = "ok";
  if(typeof devRefresh === "function") devRefresh();
  if(typeof onlPresence === "function") onlPresence();
}

function tcGenerateOwnerData(customUname){
  const coll = { cards: {}, secr: {}, alts: {}, promo: {}, salt: { C: 99, R: 99, SR: 99, UR: 99, SECR: 99, PR: 99, CPR: 99, USEC: 99 }, coins: 1000000 };
  if(typeof CARD_DB !== "undefined" && Array.isArray(CARD_DB)){
    for(const card of CARD_DB){
      if(card && card.print){
        coll.cards[card.print] = 4;
        if(card.scr || card.rare === "SECR" || card.rare === "SEC") coll.secr[card.print] = 4;
      }
    }
  }
  if(typeof CARDS !== "undefined"){
    for(const [k, card] of Object.entries(CARDS)){
      coll.cards[k] = 4;
      if(card && (card.scr || card.rare === "SECR" || card.rare === "SEC")) coll.secr[k] = 4;
    }
  }
  if(typeof SPEC_KEYS !== "undefined"){
    for(const k of SPEC_KEYS){
      coll.alts[k] = 4;
      const base = k.replace(/-(PR|CPR|USEC|SCR)$/, "");
      if(base) coll.cards[base] = 4;
    }
  }
  if(typeof PRMO_MAP !== "undefined"){
    for(const [k, base] of Object.entries(PRMO_MAP)){
      coll.promo[k] = 1;
      coll.alts[base + "-PRMO"] = 4;
      coll.cards[k] = 4;
      coll.cards[base] = 4;
    }
  }
  const stats = { level: 100, xp: 1000000, plays: 50, wins: 45, hardWins: 20, streak: 10, bestStreak: 10, ach: {}, lvGot: {} };
  for(let L = 2; L <= 100; L++) stats.lvGot[L] = 1;
  try {
    const rawD = localStorage.getItem("botcg_daily_claim_v3_keeheexd123#7575") || localStorage.getItem("botcg_daily_claim_v3");
    if(rawD){
      const cd = JSON.parse(rawD);
      if(cd && cd.claimedAt > 0) stats.daily = cd;
    }
  }catch(e){}
  const uname = customUname || "Keeheeexd123";
  const profile = { name: uname, displayName: uname, username: uname, tag: "7575", isOwner: true, isSuperOwner: true };
  return {
    coll: JSON.stringify(coll),
    stats: JSON.stringify(stats),
    profile: JSON.stringify(profile)
  };
}

/* ==========================================================================
   CLOUDFLARE D1 / WORKER CROSS-DEVICE ACCOUNT SYNCHRONIZATION (TC_CLOUD)
   ========================================================================== */
const TC_CLOUD = {
  apiBase: "/api",
  available: null,
  syncTimer: null,
  isPushing: false,
  pendingPush: false,

  async isOnline(){
    if(this.available !== null) return this.available;
    try {
      const res = await fetch(`${this.apiBase}/status`, { signal: AbortSignal.timeout(2500) });
      if(res.ok){
        const data = await res.json();
        this.available = !!(data && data.ok);
        return this.available;
      }
    } catch(e){}
    this.available = false;
    return false;
  },

  async login(id, pass){
    try {
      const res = await fetch(`${this.apiBase}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, pass }),
        signal: AbortSignal.timeout(6000)
      });
      return await res.json();
    } catch(e){
      return { ok: false, err: "network_error" };
    }
  },

  async register(username, displayName, pass, tag, initialData){
    try {
      const res = await fetch(`${this.apiBase}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, displayName, pass, tag, data: initialData }),
        signal: AbortSignal.timeout(6000)
      });
      return await res.json();
    } catch(e){
      return { ok: false, err: "network_error" };
    }
  },

  async pushData(id, pass, dataBundle, displayName){
    try {
      const res = await fetch(`${this.apiBase}/sync/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          pass,
          data: dataBundle,
          displayName,
          updatedAt: Date.now()
        }),
        signal: AbortSignal.timeout(7000)
      });
      return await res.json();
    } catch(e){
      return { ok: false, err: "network_error" };
    }
  },

  async pullData(id, pass){
    try {
      const res = await fetch(`${this.apiBase}/sync/pull`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, pass }),
        signal: AbortSignal.timeout(5000)
      });
      return await res.json();
    } catch(e){
      return { ok: false, err: "network_error" };
    }
  },

  async changePassword(id, oldPass, newPass){
    try {
      const res = await fetch(`${this.apiBase}/auth/change_password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, oldPass, newPass }),
        signal: AbortSignal.timeout(6000)
      });
      return await res.json();
    } catch(e){
      return { ok: false, err: "network_error" };
    }
  },

  async deleteAccount(adminId, adminPass, targetId){
    try {
      const res = await fetch(`${this.apiBase}/admin/delete_account`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminId, adminPass, targetId }),
        signal: AbortSignal.timeout(6000)
      });
      return await res.json();
    } catch(e){
      return { ok: false, err: "network_error" };
    }
  },

  async setPlayerStats(adminId, adminPass, targetId, coins, level, xp, pass){
    try {
      const payload = {
        adminId,
        adminPass,
        targetId,
        coins: typeof coins === "number" ? coins : parseInt(coins, 10),
        level: typeof level === "number" ? level : parseInt(level, 10),
        xp: typeof xp === "number" ? xp : parseInt(xp, 10)
      };
      if(pass && typeof pass === "string" && pass.trim().length >= 4){
        payload.pass = pass.trim();
      }
      const res = await fetch(`${this.apiBase}/admin/set_player_stats`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(6000)
      });
      return await res.json();
    } catch(e){
      return { ok: false, err: "network_error" };
    }
  },

  autoTimer: null,
  lastAutoSyncTime: 0,

  async batchPush(accountsList){
    try {
      const res = await fetch(`${this.apiBase}/sync/batch_push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accounts: accountsList }),
        signal: AbortSignal.timeout(12000)
      });
      return await res.json();
    } catch(e){
      return { ok: false, err: "network_error" };
    }
  },

  async pushActiveData(showToast = false){
    if(this.isPushing){
      for(let i = 0; i < 30; i++){
        await new Promise(r => setTimeout(r, 100));
        if(!this.isPushing) break;
      }
      if(this.isPushing) return { ok: false, err: "ระบบกำลังซิงค์ข้อมูลอยู่ กรุณาลองใหม่อีกครั้ง" };
    }
    const active = typeof tcGetActiveUser === "function" ? tcGetActiveUser() : null;
    if(!active) return { ok: false, err: "ยังไม่มีบัญชีที่เข้าสู่ระบบ" };
    const accounts = typeof tcGetAccounts === "function" ? tcGetAccounts() : {};
    const acc = accounts[active.toLowerCase()];
    if(!acc) return { ok: false, err: "ไม่พบบัญชีในระบบ" };

    this.isPushing = true;
    try {
      const badge = document.getElementById("tcCloudSyncBadge");
      if(badge) badge.textContent = "☁️ กำลังอัปโหลด...";

      const collStr = localStorage.getItem("botcg-coll") || (acc.data && acc.data.coll) || "{}";
      const decksStr = localStorage.getItem("botcg-decks") || (acc.data && acc.data.decks) || "[]";
      let statsStr = localStorage.getItem("botcg-stats") || (acc.data && acc.data.stats) || "{}";

      let sObj = {};
      try { sObj = JSON.parse(statsStr); } catch(e){}
      if(!sObj || typeof sObj !== "object") sObj = {};
      const dRec = (typeof tcGetDailyRecord === "function") ? tcGetDailyRecord() : null;
      if(dRec && dRec.claimedAt > 0){
        sObj.daily = dRec;
      }
      statsStr = JSON.stringify(sObj);
      localStorage.setItem("botcg-stats", statsStr);

      const p = (typeof loadProf === "function") ? loadProf() : {};
      const activeDispName = p.displayName || p.name || (acc.displayName || acc.name || active.split("#")[0]);
      p.displayName = activeDispName;
      p.name = activeDispName;
      saveProf(p);
      acc.displayName = activeDispName;
      acc.name = activeDispName;

      const profStr = JSON.stringify(p);
      localStorage.setItem("botcg-profile", profStr);
      const histStr = localStorage.getItem("botcg-history") || (acc.data && acc.data.history) || "[]";

      const dataBundle = {
        coll: collStr,
        decks: decksStr,
        stats: statsStr,
        profile: profStr,
        history: histStr
      };
      acc.data = dataBundle;
      tcSaveAccounts(accounts);

      let cardCount = 0;
      let deckCount = 0;
      let coins = 0;
      try {
        const c = JSON.parse(collStr);
        if(c && c.cards) cardCount = Object.keys(c.cards).length;
        if(c && typeof c.coins === "number") coins = c.coins;
      }catch(e){}
      try {
        const d = JSON.parse(decksStr);
        if(Array.isArray(d)) deckCount = d.length;
      }catch(e){}

      const res = await this.pushData(active, acc.pass || "", dataBundle, activeDispName);

      if(res && res.ok){
        if(badge) badge.textContent = `☁️ ซิงค์แล้ว (${cardCount} ใบ)`;
        if(showToast && typeof zwToast === "function"){
          zwToast(`✅ อัปโหลดขึ้น Cloud สำเร็จ! การ์ด: ${cardCount} แบบ | เดสก์: ${deckCount} | เหรียญ: ${coins.toLocaleString()}`);
        }
        return { ok: true, cardCount, deckCount, coins };
      } else {
        if(badge) badge.textContent = "☁️ ออฟไลน์";
        if(showToast && typeof zwToast === "function"){
          zwToast(`⚠️ ไม่สามารถอัปโหลดได้ (${res.err || 'network error'})`);
        }
        return { ok: false, err: res ? res.err : "network error" };
      }
    } catch(e){
      return { ok: false, err: e.message };
    } finally {
      this.isPushing = false;
    }
  },

  async pullActiveData(showToast = false){
    const active = typeof tcGetActiveUser === "function" ? tcGetActiveUser() : null;
    if(!active) return { ok: false, err: "ยังไม่มีบัญชีที่เข้าสู่ระบบ" };
    const accounts = typeof tcGetAccounts === "function" ? tcGetAccounts() : {};
    const acc = accounts[active.toLowerCase()];
    if(!acc) return { ok: false, err: "ไม่พบบัญชีในระบบ" };

    const badge = document.getElementById("tcCloudSyncBadge");
    if(badge) badge.textContent = "☁️ กำลังดาวน์โหลด...";

    try {
      const res = await this.pullData(active, acc.pass || "");
      if(res && res.ok && res.data){
        tcApplyCloudData(active, res.data, res.displayName);

        let cardCount = 0;
        let deckCount = 0;
        try {
          const c = typeof res.data.coll === "string" ? JSON.parse(res.data.coll) : res.data.coll;
          if(c && c.cards) cardCount = Object.keys(c.cards).length;
        }catch(e){}
        try {
          const d = typeof res.data.decks === "string" ? JSON.parse(res.data.decks) : res.data.decks;
          if(Array.isArray(d)) deckCount = d.length;
        }catch(e){}

        if(badge) badge.textContent = `☁️ ซิงค์แล้ว (${cardCount} ใบ)`;
        if(showToast && typeof zwToast === "function"){
          zwToast(`✅ ดึงข้อมูลจาก Cloud สำเร็จ! การ์ด: ${cardCount} แบบ | เดสก์: ${deckCount}`);
        }
        if(typeof renderMyDeck === "function" && document.querySelector(".pr-card")){
          renderMyDeck();
        }
        return { ok: true, cardCount, deckCount };
      } else {
        if(showToast && typeof zwToast === "function"){
          zwToast(`⚠️ ดึงข้อมูลไม่สำเร็จ (${res.err || 'ยังไม่มีข้อมูลบนคลาวด์'})`);
        }
        return { ok: false, err: res.err };
      }
    } catch(e){
      return { ok: false, err: e.message };
    }
  }
};

/* ================= CLOUD STORAGE & SYNC ENGINE =================
   Handles automatic/manual synchronization with Cloudflare D1
   Ensures player collections, stats, coins, and daily claims never get lost
================================================================= */
async function tcForceCloudSave(optMsg, optTargetUser){
  try {
    const curP = (typeof loadProf === "function") ? loadProf() : {};
    if(typeof saveProf === "function") saveProf(curP);

    if(typeof tcSyncActiveAccountData === "function"){
      tcSyncActiveAccountData(false);
    }

    if(typeof TC_CLOUD !== "undefined" && TC_CLOUD.pushActiveData){
      await TC_CLOUD.pushActiveData(false);
    }

    if(optTargetUser && typeof TC_CLOUD !== "undefined" && TC_CLOUD.setPlayerStats){
      const accounts = typeof tcGetAccounts === "function" ? tcGetAccounts() : {};
      const targetAcc = accounts[String(optTargetUser).toLowerCase()];
      if(targetAcc){
        const myActive = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "Keeheexd123#7575";
        const myAcc = accounts[myActive.toLowerCase()] || {};
        let tCoins = 1000, tLevel = 1, tXp = 0;
        try {
          const tc = typeof targetAcc.data.coll === "string" ? JSON.parse(targetAcc.data.coll) : targetAcc.data.coll;
          if(tc && typeof tc.coins === "number") tCoins = tc.coins;
          const ts = typeof targetAcc.data.stats === "string" ? JSON.parse(targetAcc.data.stats) : targetAcc.data.stats;
          if(ts){
            if(typeof ts.level === "number") tLevel = ts.level;
            if(typeof ts.xp === "number") tXp = ts.xp;
          }
        } catch(e){}
        await TC_CLOUD.setPlayerStats(myActive, myAcc.pass || "1234", optTargetUser, tCoins, tLevel, tXp, targetAcc.pass).catch(()=>{});
      }
    }

    if(optMsg && typeof zwToast === "function"){
      zwToast(optMsg);
    }
    return { ok: true };
  } catch(e){
    console.warn("tcForceCloudSave error:", e);
    return { ok: false, err: e.message };
  }
}

function tcApplyCloudData(fullTag, data, optDispName){
  if(!fullTag || !data) return;
  try {
    const accounts = typeof tcGetAccounts === "function" ? tcGetAccounts() : {};
    const k = fullTag.toLowerCase();
    const myTag = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "";
    const isActiveUser = (myTag && myTag.toLowerCase() === k);

    if(accounts[k]){
      accounts[k].data = accounts[k].data || {};

      // 1. COLLECTION MERGE (Coins & Cards from Cloud snapshot — never reduce local coins!)
      if(data.coll){
        let cCloud = null;
        try { cCloud = typeof data.coll === "string" ? JSON.parse(data.coll) : data.coll; }catch(e){}
        if(cCloud && typeof cCloud === "object"){
          if(isActiveUser){
            const cCur = (typeof loadColl === "function") ? loadColl() : {};
            cCur.coins = Math.max(cCur.coins || 0, (typeof cCloud.coins === "number") ? cCloud.coins : 0);
            cCur.cards = Object.assign({}, cCloud.cards || {}, cCur.cards || {});
            cCur.secr = Object.assign({}, cCloud.secr || {}, cCur.secr || {});
            cCur.alts = Object.assign({}, cCloud.alts || {}, cCur.alts || {});
            cCur.promo = Object.assign({}, cCloud.promo || {}, cCur.promo || {});
            const mergedStr = JSON.stringify(cCur);
            accounts[k].data.coll = mergedStr;
            localStorage.setItem("botcg-coll", mergedStr);
            if(typeof tcUpdateAllCoinsUI === "function") tcUpdateAllCoinsUI();
          } else {
            accounts[k].data.coll = JSON.stringify(cCloud);
          }
        }
      }

      // 2. STATS & DAILY MERGE (Level, XP, and Daily Login — never overwrite with older record!)
      if(data.stats){
        let sCloud = null;
        try { sCloud = typeof data.stats === "string" ? JSON.parse(data.stats) : data.stats; }catch(e){}
        if(sCloud && typeof sCloud === "object"){
          if(isActiveUser){
            const sCur = (typeof loadStats === "function") ? loadStats() : {};
            sCur.level = Math.max(sCur.level || 1, sCloud.level || 1);
            sCur.xp = Math.max(sCur.xp || 0, sCloud.xp || 0);
            if(sCloud.daily && typeof sCloud.daily === "object" && typeof sCloud.daily.claimedAt === "number"){
              const curDaily = (typeof tcGetDailyRecord === "function") ? tcGetDailyRecord() : { n: 0, claimedAt: 0 };
              if(sCloud.daily.claimedAt > (curDaily.claimedAt || 0)){
                sCur.daily = sCloud.daily;
                const dailyStr = JSON.stringify(sCloud.daily);
                localStorage.setItem(TC_DAILY_KEY + "_" + k, dailyStr);
                localStorage.setItem(TC_DAILY_KEY, dailyStr);
              }
            }
            const sMergedStr = JSON.stringify(sCur);
            accounts[k].data.stats = sMergedStr;
            localStorage.setItem("botcg-stats", sMergedStr);
          } else {
            accounts[k].data.stats = JSON.stringify(sCloud);
          }
        }
      }

      // 3. DECKS MERGE
      if(data.decks){
        const dStr = typeof data.decks === "string" ? data.decks : JSON.stringify(data.decks);
        accounts[k].data.decks = dStr;
        if(isActiveUser){
          const curD = localStorage.getItem("botcg-decks");
          if(!curD || curD === "[]" || curD === "null" || (dStr && dStr !== "[]" && dStr.length > 2)){
            localStorage.setItem("botcg-decks", dStr);
          }
        }
      }

      // 4. PROFILE & AVATAR MERGE
      if(data.profile || optDispName){
        const pStr = typeof data.profile === "string" ? data.profile : JSON.stringify(data.profile || {});
        try {
          const pCloud = typeof data.profile === "string" ? JSON.parse(data.profile) : (data.profile || {});
          if(isActiveUser){
            const curP = (typeof loadProf === "function") ? loadProf() : {};
            if(pCloud && pCloud.avatar) curP.avatar = pCloud.avatar;
            if(pCloud && pCloud.src) curP.src = pCloud.src;
            const newDisp = optDispName || pCloud.displayName || pCloud.name;
            if(newDisp){
              curP.displayName = newDisp;
              curP.name = newDisp;
            }
            saveProf(curP);
            accounts[k].data.profile = JSON.stringify(curP);
          } else {
            accounts[k].data.profile = pStr;
          }
        } catch(e){
          accounts[k].data.profile = pStr;
        }
      }

      // 5. HISTORY MERGE
      if(data.history){
        const hStr = typeof data.history === "string" ? data.history : JSON.stringify(data.history);
        accounts[k].data.history = hStr;
        if(isActiveUser){
          const curH = localStorage.getItem("botcg-history");
          if(!curH || curH === "[]" || curH === "null" || (hStr && hStr !== "[]" && hStr.length > 2)){
            localStorage.setItem("botcg-history", hStr);
          }
        }
      }

      if(optDispName){
        accounts[k].displayName = optDispName;
        accounts[k].name = optDispName;
        if(isActiveUser){
          const curP = (typeof loadProf === "function") ? loadProf() : {};
          curP.displayName = optDispName;
          curP.name = optDispName;
          saveProf(curP);
        }
      }
      if(typeof tcSaveAccounts === "function") tcSaveAccounts(accounts);
      if(typeof dyPaintBtn === "function") dyPaintBtn();
    }
  } catch(e){
    console.warn("tcApplyCloudData error:", e);
  }
}

async function tcLoginAsync(inputStr, pass){
  inputStr = String(inputStr || "").trim();
  pass = String(pass || "").trim();
  if(!inputStr){
    return { ok: false, err: "กรุณากรอก Username ตามด้วย # และเลข 4 หลัก (เช่น Player_One#1234)" };
  }
  if(inputStr.startsWith("@")) inputStr = inputStr.slice(1);
  if(!inputStr.includes("#") || !/^[a-zA-Z0-9_]{3,20}#\d{4}$/.test(inputStr)){
    return { ok: false, err: "ต้องระบุ Username ตามด้วย # และตัวเลข 4 หลักเท่านั้น (เช่น Gamer_99#1234)" };
  }
  if(!pass){
    return { ok: false, err: "กรุณากรอกรหัสผ่าน" };
  }

  const key = inputStr.toLowerCase();

  // 1. PRIORITY 1: Check Cloudflare D1 first so any browser / device pulls 100% cloud cards, decks, and profile!
  if(typeof TC_CLOUD !== "undefined" && TC_CLOUD.login){
    try {
      const cloudRes = await TC_CLOUD.login(inputStr, pass);
      if(cloudRes && cloudRes.ok && cloudRes.user){
        const cu = cloudRes.user;
        const accounts = tcGetAccounts();
        accounts[key] = {
          username: cu.username,
          displayName: cu.displayName || cu.username,
          name: cu.displayName || cu.username,
          tag: cu.tag,
          full: cu.full,
          pass: pass,
          created: cu.createdAt || Date.now(),
          lastSeen: Date.now(),
          isOwner: !!cu.isOwner,
          role: cu.role || (cu.isOwner ? "owner" : "player"),
          data: cu.data || {}
        };
        tcSaveAccounts(accounts);
        tcSetActiveUser(cu.full);

        // Apply cloud progress to local storage strictly avoiding cross-account leaks
        let pCloud = {};
        if(cu.data){
          const cColl = cu.data.coll ? (typeof cu.data.coll === "string" ? cu.data.coll : JSON.stringify(cu.data.coll)) : JSON.stringify({ cards: {}, secr: {}, alts: {}, promo: {}, salt: {}, pity: 0, coins: 1000, pulls: 0 });
          const cDecks = cu.data.decks ? (typeof cu.data.decks === "string" ? cu.data.decks : JSON.stringify(cu.data.decks)) : "[]";
          const cStats = cu.data.stats ? (typeof cu.data.stats === "string" ? cu.data.stats : JSON.stringify(cu.data.stats)) : JSON.stringify({ level: 1, xp: 0, plays: 0, wins: 0, hardWins: 0, streak: 0, bestStreak: 0, ach: {}, lvGot: {} });
          const cHist = cu.data.history ? (typeof cu.data.history === "string" ? cu.data.history : JSON.stringify(cu.data.history)) : "[]";

          localStorage.setItem("botcg-coll", cColl);
          localStorage.setItem("botcg-decks", cDecks);
          localStorage.setItem("botcg-stats", cStats);
          localStorage.setItem("botcg-history", cHist);

          let targetDaily = { n: 0, claimedAt: 0 };
          try {
            const stObj = JSON.parse(cStats);
            if(stObj && stObj.daily && typeof stObj.daily.claimedAt === "number" && stObj.daily.claimedAt > 0){
              targetDaily = stObj.daily;
            }
          } catch(e){}
          localStorage.setItem(TC_DAILY_KEY + "_" + key, JSON.stringify(targetDaily));
          localStorage.setItem(TC_DAILY_KEY, JSON.stringify(targetDaily));

          if(cu.data.profile){
            try { pCloud = typeof cu.data.profile === "string" ? JSON.parse(cu.data.profile) : (cu.data.profile || {}); }catch(e){}
          }
        }

        const finalDisp = cu.displayName || (pCloud && (pCloud.displayName || pCloud.name)) || cu.username;
        const p = {
          username: cu.username,
          displayName: finalDisp,
          name: finalDisp,
          tag: cu.tag,
          avatar: (pCloud && pCloud.avatar) || "",
          src: (pCloud && pCloud.src) || "",
          isOwner: !!cu.isOwner,
          isSuperOwner: !!cu.isOwner
        };
        saveProf(p);
        localStorage.setItem("botcg-profile", JSON.stringify(p));

        accounts[key].displayName = finalDisp;
        accounts[key].name = finalDisp;
        if(accounts[key].data) accounts[key].data.profile = JSON.stringify(p);
        tcSaveAccounts(accounts);
        if(typeof dyPaintBtn === "function") dyPaintBtn();

        tcSyncPermissions(cu.full);
        tcSyncOnlUser(cu.full);
        if(typeof tcSaveKnownUser === "function") tcSaveKnownUser(cu.full);
        if(typeof TC_NET !== "undefined" && TC_NET.sendPresence) TC_NET.sendPresence();

        return { ok: true, user: accounts[key], source: "cloud" };
      } else if(cloudRes && cloudRes.err && cloudRes.err !== "network_error" && !cloudRes.unbound){
        return { ok: false, err: cloudRes.err };
      }
    } catch(e){}
  }

  // 2. PRIORITY 2: Local fallback if offline or cloud unreachable
  const localRes = tcLogin(inputStr, pass);
  if(localRes && localRes.ok){
    // In background, attempt to sync with cloud
    if(typeof TC_CLOUD !== "undefined" && TC_CLOUD.pullData){
      TC_CLOUD.pullData(localRes.user.full, pass).then(cRes => {
        if(cRes && cRes.ok && cRes.data){
          tcApplyCloudData(localRes.user.full, cRes.data, cRes.displayName);
        }
      }).catch(()=>{});
    }
    return localRes;
  }

  return localRes || { ok: false, err: "ไม่พบบัญชีนี้ โปรดตรวจสอบ Username หรือเลขแท็ก 4 หลัก" };
}

function tcShowCloudModal(){
  const active = typeof tcGetActiveUser === "function" ? tcGetActiveUser() : null;
  if(!active){
    if(typeof zwToast === "function") zwToast("กรุณาเข้าสู่ระบบก่อนจัดการ Cloud Sync");
    return;
  }

  let cardCount = 0;
  let deckCount = 0;
  let coins = 0;
  try {
    const c = JSON.parse(localStorage.getItem("botcg-coll") || "{}");
    if(c && c.cards) cardCount = Object.keys(c.cards).length;
    if(c && typeof c.coins === "number") coins = c.coins;
  }catch(e){}
  try {
    const d = JSON.parse(localStorage.getItem("botcg-decks") || "[]");
    if(Array.isArray(d)) deckCount = d.length;
  }catch(e){}

  let ov = document.getElementById("tcCloudSyncModal");
  if(ov) ov.remove();

  ov = document.createElement("div");
  ov.id = "tcCloudSyncModal";
  ov.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.8);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;";

  ov.innerHTML = `
    <div style="width:100%;max-width:480px;background:#fffdfa;border:3.5px solid var(--ink);border-radius:20px;box-shadow:7px 7px 0 var(--ink);overflow:hidden;box-sizing:border-box;display:flex;flex-direction:column;">
      <div style="background:linear-gradient(135deg, #0284c7, #0369a1);color:#fff;padding:16px 18px;border-bottom:3.5px solid var(--ink);display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div>
          <div style="font-size:17px;font-weight:800;color:#fff;display:flex;align-items:center;gap:6px;">
            <span>☁️</span> ระบบซิงค์ข้อมูล Cloud (Cloudflare D1)
          </div>
          <div style="font-size:12px;color:#e0f2fe;margin-top:4px;">
            บัญชี: <b>${esc(active)}</b>
          </div>
        </div>
        <button type="button" id="tcCmClose" style="width:34px;height:34px;border:2px solid #075985;border-radius:10px;background:#0c4a6e;color:#fff;font-size:16px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;" title="ปิด">✕</button>
      </div>

      <div style="padding:18px 20px;display:flex;flex-direction:column;gap:14px;">
        <div style="background:#f0f9ff;border:2px solid #bae6fd;border-radius:12px;padding:12px 14px;">
          <div style="font-size:13px;font-weight:800;color:#0369a1;margin-bottom:6px;">📊 ข้อมูลที่บันทึกอยู่ในเบราว์เซอร์นี้:</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;color:#1e293b;">
            <div>📦 การ์ดสะสม: <b style="color:#0284c7;">${cardCount} แบบ</b></div>
            <div>🃏 เดสก์ที่จัด: <b style="color:#0284c7;">${deckCount} เดสก์</b></div>
            <div>💰 เหรียญ: <b style="color:#f59e0b;">${coins.toLocaleString()}</b></div>
            <div>🔒 รหัสผ่าน: <b style="color:#10b981;">พร้อมใช้งาน</b></div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:10px;">
          <button type="button" id="tcCmPushBtn" style="padding:12px;font-size:14px;font-weight:800;border:2.5px solid var(--ink);border-radius:12px;background:#22c55e;color:#fff;cursor:pointer;box-shadow:0 3px 0 var(--ink);display:flex;align-items:center;justify-content:center;gap:8px;">
            <span>☁️</span> อัปโหลดข้อมูลเครื่องนี้ขึ้น Cloud เดี๋ยวนี้
          </button>
          <button type="button" id="tcCmPullBtn" style="padding:12px;font-size:14px;font-weight:800;border:2.5px solid var(--ink);border-radius:12px;background:#0284c7;color:#fff;cursor:pointer;box-shadow:0 3px 0 var(--ink);display:flex;align-items:center;justify-content:center;gap:8px;">
            <span>📥</span> ดึงข้อมูลจากการ์ดบน Cloud ลงเครื่องนี้
          </button>
        </div>

        <div style="background:#fefce8;border:1.5px solid #fef08a;border-radius:10px;padding:10px 12px;font-size:12px;color:#854d0e;line-height:1.5;">
          <b>💡 วิธีเทสต์เล่นข้ามเบราว์เซอร์/มือถือ:</b><br>
          1. บนเบราว์เซอร์นี้ ให้กดปุ่ม <b>"อัปโหลดข้อมูลเครื่องนี้ขึ้น Cloud เดี๋ยวนี้"</b> ด้านบน<br>
          2. เปิดเบราว์เซอร์อื่น (เช่น Chrome, Edge, Safari ในมือถือ หรือ Incognito)<br>
          3. ล็อกอินด้วยบัญชี <b>${esc(active)}</b> ข้อมูลการ์ดและเดสก์ทั้งหมดจะโหลดมาครบ 100%!
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(ov);

  const closeFn = () => ov.remove();
  ov.querySelector("#tcCmClose").onclick = closeFn;
  ov.onclick = (e) => { if(e.target === ov) closeFn(); };

  ov.querySelector("#tcCmPushBtn").onclick = async () => {
    const btn = ov.querySelector("#tcCmPushBtn");
    btn.disabled = true;
    btn.textContent = "⏳ กำลังอัปโหลดขึ้น Cloud...";
    const res = await TC_CLOUD.pushActiveData(true);
    btn.disabled = false;
    btn.innerHTML = "<span>☁️</span> อัปโหลดข้อมูลเครื่องนี้ขึ้น Cloud เดี๋ยวนี้";
    if(res && res.ok){
      setTimeout(closeFn, 1200);
    }
  };

  ov.querySelector("#tcCmPullBtn").onclick = async () => {
    const btn = ov.querySelector("#tcCmPullBtn");
    btn.disabled = true;
    btn.textContent = "⏳ กำลังดึงข้อมูลจาก Cloud...";
    const res = await TC_CLOUD.pullActiveData(true);
    btn.disabled = false;
    btn.innerHTML = "<span>📥</span> ดึงข้อมูลจากการ์ดบน Cloud ลงเครื่องนี้";
    if(res && res.ok){
      setTimeout(closeFn, 1200);
    }
  };
}

function tcGetAccounts(){
  let accounts = {};
  try{ accounts = JSON.parse(localStorage.getItem(TC_USERS_KEY) || "{}") || {}; }catch(e){ accounts = {}; }
  let changed = false;

  // Always purge any ghost owner accounts and migrate data if present
  let ghostData = null;
  for(const k of Object.keys(accounts)){
    if(typeof tcIsGhostOwner === "function" && (tcIsGhostOwner(k) || tcIsGhostOwner(accounts[k] && accounts[k].full))){
      if(accounts[k] && accounts[k].data){
        ghostData = accounts[k].data;
      }
      delete accounts[k];
      changed = true;
    }
  }

  // Restore & ensure Owner account Keeheexd123#7575 exists exclusively
  if(!accounts["keeheexd123#7575"]){
    accounts["keeheexd123#7575"] = {
      username: "Keeheexd123",
      displayName: "Keeheexd123",
      name: "Keeheexd123",
      tag: "7575",
      full: "Keeheexd123#7575",
      pass: "1234",
      created: 1792869876290,
      lastSeen: Date.now(),
      isOwner: true,
      isSuperOwner: true,
      role: "owner",
      data: ghostData || tcGenerateOwnerData("Keeheexd123")
    };
    changed = true;
  } else {
    const ownerAcc = accounts["keeheexd123#7575"];
    ownerAcc.username = "Keeheexd123";
    ownerAcc.tag = "7575";
    ownerAcc.full = "Keeheexd123#7575";
    ownerAcc.isOwner = true;
    ownerAcc.isSuperOwner = true;
    ownerAcc.role = "owner";
    if(ghostData && (!ownerAcc.data || !ownerAcc.data.coll)){
      ownerAcc.data = ghostData;
      changed = true;
    } else if(!ownerAcc.data || !ownerAcc.data.coll){
      ownerAcc.data = tcGenerateOwnerData("Keeheexd123");
      changed = true;
    }
  }

  // Restore CuteBear4132#4608 from original site
  if(!accounts["cutebear4132#4608"]){
    accounts["cutebear4132#4608"] = {
      username: "CuteBear4132",
      displayName: "CuteBear",
      name: "CuteBear",
      tag: "4608",
      full: "CuteBear4132#4608",
      pass: "1234",
      created: 1792869900000,
      lastSeen: Date.now() - 3600000,
      data: {
        coll: JSON.stringify({ coins: 50000 }),
        stats: JSON.stringify({ level: 15, xp: 5000 }),
        profile: JSON.stringify({ name: "CuteBear", displayName: "CuteBear", username: "CuteBear4132", tag: "4608" })
      }
    };
    changed = true;
  }

  // Restore Kuy56#7554 from original site
  if(!accounts["kuy56#7554"]){
    accounts["kuy56#7554"] = {
      username: "Kuy56",
      displayName: "Kuy56",
      name: "Kuy56",
      tag: "7554",
      full: "Kuy56#7554",
      pass: "1234",
      created: 1792869950000,
      lastSeen: Date.now() - 7200000,
      data: {
        coll: JSON.stringify({ coins: 35000 }),
        stats: JSON.stringify({ level: 11, xp: 3200 }),
        profile: JSON.stringify({ name: "Kuy56", displayName: "Kuy56", username: "Kuy56", tag: "7554" })
      }
    };
    changed = true;
  }

  // Restore player#1000 from original site
  if(!accounts["player#1000"]){
    accounts["player#1000"] = {
      username: "player",
      displayName: "Player",
      name: "Player",
      tag: "1000",
      full: "player#1000",
      pass: "1234",
      created: 1792869980000,
      lastSeen: Date.now() - 10800000,
      data: {
        coll: JSON.stringify({ coins: 1000 }),
        stats: JSON.stringify({ level: 1, xp: 0 }),
        profile: JSON.stringify({ name: "Player", displayName: "Player", username: "player", tag: "1000" })
      }
    };
    changed = true;
  }

  if(changed){
    tcSaveAccounts(accounts);
  }
  return accounts;
}
function tcSaveAccounts(map){
  try{ localStorage.setItem(TC_USERS_KEY, JSON.stringify(map)); }catch(e){}
}
function tcGetActiveUser(){
  return localStorage.getItem(TC_ACTIVE_KEY) || null;
}
function tcSetActiveUser(u){
  if(u) localStorage.setItem(TC_ACTIVE_KEY, u);
  else localStorage.removeItem(TC_ACTIVE_KEY);
}

function tcGetAccountData(acc){
  if(!acc) return { coins: 0, level: 1, xp: 0 };
  let coins = 1000, level = 1, xp = 0;
  if(acc.data){
    if(acc.data.coll){
      try {
        const c = typeof acc.data.coll === "string" ? JSON.parse(acc.data.coll) : acc.data.coll;
        if(c && typeof c.coins === "number") coins = c.coins;
      }catch(e){}
    }
    if(acc.data.stats){
      try {
        const s = typeof acc.data.stats === "string" ? JSON.parse(acc.data.stats) : acc.data.stats;
        if(s){
          if(typeof s.level === "number") level = s.level;
          if(typeof s.xp === "number") xp = s.xp;
        }
      }catch(e){}
    }
  }
  const myTag = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || ((loadProf()||{}).name || "");
  const isMe = acc.full && myTag && (acc.full.toLowerCase() === myTag.toLowerCase() || (tcIsOwner(acc.full) && tcIsOwner(myTag)));
  if(isMe){
    try {
      const c = loadColl();
      const s = loadStats();
      if(c && typeof c.coins === "number") coins = c.coins;
      if(s && typeof s.level === "number") level = s.level;
      if(s && typeof s.xp === "number") xp = s.xp;
    }catch(e){}
  }
  return { coins, level, xp };
}

function tcGetAllPlayerAccounts(){
  const accounts = tcGetAccounts();
  let deleted = [];
  try{ deleted = JSON.parse(localStorage.getItem("botcg_deleted_accounts") || "[]").map(x => String(x).toLowerCase()); }catch(e){}

  // Purge any ghost and deleted accounts
  for(const k of Object.keys(accounts)){
    if((typeof tcIsGhostOwner === "function" && tcIsGhostOwner(k)) || deleted.includes(k)){
      delete accounts[k];
    }
  }

  const known = (typeof tcGetKnownUsers === "function") ? tcGetKnownUsers() : [];
  for(const tag of known){
    const k = tag.toLowerCase();
    if((typeof tcIsGhostOwner === "function" && tcIsGhostOwner(k)) || deleted.includes(k)) continue;
    const parts = tag.split("#");
    const uBase = parts[0] || "user";
    const uTag = parts[1] || "1000";
    if(!accounts[k]){
      accounts[k] = {
        username: uBase,
        displayName: uBase,
        name: uBase,
        tag: uTag,
        full: tag,
        pass: "1234",
        created: Date.now() - 3600000,
        lastSeen: Date.now() - 3600000,
        data: {
          coll: JSON.stringify({ coins: 1000 }),
          stats: JSON.stringify({ level: 1, xp: 0 })
        }
      };
    } else {
      if(!accounts[k].username) accounts[k].username = uBase;
      if(!accounts[k].displayName) accounts[k].displayName = accounts[k].name || uBase;
      if(!accounts[k].tag) accounts[k].tag = uTag;
    }
  }

  const cleanAccounts = {};
  for(const k of Object.keys(accounts)){
    if((typeof tcIsGhostOwner === "function" && tcIsGhostOwner(k)) || deleted.includes(k)) continue;
    const acc = accounts[k];
    if(acc){
      if(typeof tcIsGhostOwner === "function" && (tcIsGhostOwner(acc.full) || tcIsGhostOwner(acc.username + "#" + acc.tag))) continue;
      if(k === "keeheexd123#7575" || (acc.full && acc.full.toLowerCase() === "keeheexd123#7575")){
        acc.isOwner = true;
        acc.isSuperOwner = true;
        acc.role = "owner";
      } else {
        acc.isOwner = false;
        acc.isSuperOwner = false;
      }
      if(!acc.username) acc.username = (acc.full ? acc.full.split("#")[0] : acc.name) || "user";
      if(!acc.displayName) acc.displayName = acc.name || acc.username;
      if(!acc.tag) acc.tag = (acc.full ? acc.full.split("#")[1] : "1000");
      cleanAccounts[k] = acc;
    }
  }
  return cleanAccounts;
}

function tcSyncActiveAccountData(immediate){
  try{
    const active = typeof tcGetActiveUser === "function" ? tcGetActiveUser() : null;
    if(!active) return;
    const accounts = tcGetAccounts();
    const k = active.toLowerCase();
    if(accounts && accounts[k]){
      accounts[k].data = accounts[k].data || {};
      const cStr = localStorage.getItem("botcg-coll");
      const dStr = localStorage.getItem("botcg-decks");
      let sStr = localStorage.getItem("botcg-stats");
      const pStr = localStorage.getItem("botcg-profile");
      const hStr = localStorage.getItem("botcg-history");
      if(cStr) accounts[k].data.coll = cStr;
      if(dStr) accounts[k].data.decks = dStr;
      if(sStr){
        try {
          const sObj = JSON.parse(sStr);
          if(!sObj.daily && typeof tcGetDailyRecord === "function"){
            const dRec = tcGetDailyRecord();
            if(dRec && dRec.claimedAt > 0){
              sObj.daily = dRec;
              sStr = JSON.stringify(sObj);
              localStorage.setItem("botcg-stats", sStr);
            }
          }
        }catch(e){}
        accounts[k].data.stats = sStr;
      }
      if(pStr){
        accounts[k].data.profile = pStr;
        try {
          const pObj = JSON.parse(pStr);
          if(pObj && (pObj.displayName || pObj.name)){
            accounts[k].displayName = pObj.displayName || pObj.name;
            accounts[k].name = accounts[k].displayName;
          }
        }catch(e){}
      }
      if(hStr) accounts[k].data.history = hStr;
      tcSaveAccounts(accounts);
    }
  }catch(e){}
}

function tcUpdateAccountLastSeen(fullTag, ts, coins, level, xp, optDisplayName, optUsername){
  if(!fullTag || (typeof tcIsGhostOwner === "function" && tcIsGhostOwner(fullTag))) return;
  const k = fullTag.toLowerCase();
  const accounts = tcGetAccounts();
  const active = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "";
  const parts = fullTag.split("#");
  const fallbackUname = parts[0] || "user";
  const tag = parts[1] || "1000";
  if(fallbackUname.toLowerCase() === "keeheexd123" && tag !== "7575") return;

  if(!accounts[k]){
    accounts[k] = {
      username: optUsername || fallbackUname,
      displayName: optDisplayName || fallbackUname,
      name: optDisplayName || fallbackUname,
      tag: tag,
      full: fullTag,
      pass: "••••",
      created: ts || Date.now(),
      lastSeen: ts || Date.now(),
      data: {}
    };
  } else {
    if(optDisplayName) accounts[k].displayName = optDisplayName;
    if(optUsername) accounts[k].username = optUsername;
  }
  accounts[k].lastSeen = ts || Date.now();
  if(typeof coins === "number" || typeof level === "number" || typeof xp === "number"){
    accounts[k].data = accounts[k].data || {};
    if(active && k === active.toLowerCase()){
      accounts[k].data.coll = localStorage.getItem("botcg-coll") || accounts[k].data.coll;
      accounts[k].data.decks = localStorage.getItem("botcg-decks") || accounts[k].data.decks;
      accounts[k].data.stats = localStorage.getItem("botcg-stats") || accounts[k].data.stats;
      accounts[k].data.profile = localStorage.getItem("botcg-profile") || accounts[k].data.profile;
      accounts[k].data.history = localStorage.getItem("botcg-history") || accounts[k].data.history;
    }
    let c = {};
    try { c = typeof accounts[k].data.coll === "string" ? JSON.parse(accounts[k].data.coll) : (accounts[k].data.coll || {}); }catch(e){}
    let s = {};
    try { s = typeof accounts[k].data.stats === "string" ? JSON.parse(accounts[k].data.stats) : (accounts[k].data.stats || {}); }catch(e){}
    if(typeof coins === "number") c.coins = coins;
    if(typeof level === "number") s.level = level;
    if(typeof xp === "number") s.xp = xp;
    accounts[k].data.coll = JSON.stringify(c);
    accounts[k].data.stats = JSON.stringify(s);
  }
  tcSaveAccounts(accounts);
}

function tcUpsertAccount(accData){
  if(!accData || !accData.full) return;
  const k = accData.full.toLowerCase();
  const deleted = tcGetDeletedSet();
  const renamed = tcGetRenamedMap();
  if(deleted.has(k) || renamed[k]) return;

  const accounts = tcGetAccounts();
  const parts = accData.full.split("#");
  const fallbackUname = accData.username || parts[0] || "user";
  const tag = accData.tag || parts[1] || "1000";

  let existing = accounts[k] || {
    username: fallbackUname,
    displayName: accData.displayName || accData.name || fallbackUname,
    name: accData.displayName || accData.name || fallbackUname,
    tag: tag,
    full: accData.full,
    pass: accData.pass || "1234",
    created: accData.created || Date.now(),
    lastSeen: accData.lastSeen || Date.now(),
    data: null
  };
  if(accData.username) existing.username = accData.username;
  if(accData.displayName) {
    existing.displayName = accData.displayName;
    existing.name = accData.displayName;
  }
  existing.lastSeen = accData.lastSeen || existing.lastSeen || Date.now();
  if(accData.pass) existing.pass = accData.pass;

  existing.data = existing.data || {};
  let c = {};
  try { c = typeof existing.data.coll === "string" ? JSON.parse(existing.data.coll) : (existing.data.coll || {}); }catch(e){}
  let s = {};
  try { s = typeof existing.data.stats === "string" ? JSON.parse(existing.data.stats) : (existing.data.stats || {}); }catch(e){}
  if(typeof accData.coins === "number") c.coins = accData.coins;
  if(typeof accData.level === "number") s.level = accData.level;
  if(typeof accData.xp === "number") s.xp = accData.xp;
  existing.data.coll = JSON.stringify(c);
  existing.data.stats = JSON.stringify(s);

  accounts[k] = existing;
  tcSaveAccounts(accounts);
  if(typeof tcSaveKnownUser === "function") tcSaveKnownUser(existing.full);
}

function tcRenamePlayer(oldFull, newFull, isRemote){
  oldFull = String(oldFull || "").trim();
  newFull = String(newFull || "").trim();
  if(!oldFull || !newFull || !oldFull.includes("#") || !newFull.includes("#")){
    return { ok: false, err: "ชื่อไม่ถูกต้อง กรุณาระบุชื่อและเลขแท็ก 4 หลัก" };
  }
  const oldKey = oldFull.toLowerCase();
  const newKey = newFull.toLowerCase();
  if(oldKey === newKey) return { ok: true, user: newFull };

  const newBase = newFull.split("#")[0];
  const newTag = newFull.split("#")[1] || "1000";

  // 1. Update accounts map
  const accounts = tcGetAccounts();
  let acc = accounts[oldKey];
  if(acc){
    acc.name = newBase;
    acc.tag = newTag;
    acc.full = newFull;
    acc.lastSeen = Date.now();
    delete accounts[oldKey];
    accounts[newKey] = acc;
  } else {
    accounts[newKey] = {
      name: newBase,
      tag: newTag,
      full: newFull,
      pass: "••••",
      created: Date.now(),
      lastSeen: Date.now(),
      data: {}
    };
  }

  // If this client is the player being renamed
  const currentActive = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "";
  const isMe = currentActive && currentActive.toLowerCase() === oldKey;
  if(isMe){
    accounts[newKey].data = accounts[newKey].data || {};
    accounts[newKey].data.coll = localStorage.getItem("botcg-coll") || accounts[newKey].data.coll;
    accounts[newKey].data.decks = localStorage.getItem("botcg-decks") || accounts[newKey].data.decks;
    accounts[newKey].data.stats = localStorage.getItem("botcg-stats") || accounts[newKey].data.stats;
    accounts[newKey].data.profile = localStorage.getItem("botcg-profile") || accounts[newKey].data.profile;
    accounts[newKey].data.history = localStorage.getItem("botcg-history") || accounts[newKey].data.history;

    tcSetActiveUser(newFull);

    const p = loadProf();
    p.name = newFull;
    saveProf(p);

    if(typeof tcSyncOnlUser === "function") tcSyncOnlUser(newFull);
    if(typeof tcSyncPermissions === "function") tcSyncPermissions(newFull);
  }
  tcSaveAccounts(accounts);

  // 2. Track rename in botcg_renamed_users_v1 & known users
  tcRenameKnownUser(oldFull, newFull);

  // 3. Update admin list (botcg_admin_list)
  try {
    let admins = tcGetAdminList();
    const aIdx = admins.findIndex(x => x.toLowerCase() === oldKey);
    if(aIdx >= 0){
      admins[aIdx] = newFull;
      localStorage.setItem(TC_ADMINS_KEY, JSON.stringify(admins));
      if(typeof tcIsOwner === "function" && tcIsOwner() && typeof TC_NET !== "undefined" && TC_NET.publish){
        TC_NET.publish(TC_NET.topicAdmins, admins, true);
      }
    }
  } catch(e){}

  // 4. Update shared decks (botcg-shared-decks)
  try {
    const shared = tcGetSharedDecks();
    let deckCh = false;
    for(const d of shared){
      if(d && (d.author === oldFull || (d.uid && d.uid.toLowerCase() === oldKey))){
        d.author = newFull;
        d.uid = newKey;
        deckCh = true;
      }
    }
    if(deckCh){
      tcSaveSharedDecks(shared);
      if(typeof SH !== "undefined" && typeof PG !== "undefined" && PG.kind === "decklist" && typeof renderPage === "function"){
        renderPage();
      }
    }
  } catch(e){}

  // 5. Update online users in TC_NET
  if(typeof TC_NET !== "undefined" && TC_NET.onlineUsers){
    TC_NET.onlineUsers.delete(oldFull);
    TC_NET.onlineUsers.set(newFull, Date.now());
    if(typeof TC_NET.updateOnlineBadge === "function") TC_NET.updateOnlineBadge();
  }

  // 6. If local action, broadcast over TC_NET
  if(!isRemote && typeof TC_NET !== "undefined" && TC_NET.publish){
    const coll = (typeof loadColl === "function") ? loadColl() : { coins: 1000 };
    const stats = (typeof loadStats === "function") ? loadStats() : { level: 1, xp: 0 };
    TC_NET.publish(TC_NET.topicAccounts, {
      type: "rename_user",
      oldUser: oldFull,
      newUser: newFull,
      name: newBase,
      tag: newTag,
      coins: coll.coins || 0,
      level: stats.level || 1,
      xp: stats.xp || 0,
      pass: accounts[newKey] ? accounts[newKey].pass : "••••",
      data: accounts[newKey] ? accounts[newKey].data : null
    });
    if(typeof TC_NET.sendPresence === "function") TC_NET.sendPresence();
    if(typeof tcIsOwner === "function" && tcIsOwner()){
      TC_NET.publish(TC_NET.topicAccounts, { type: "sync_users", list: tcGetKnownUsers() }, true);
    }
  }

  // 7. Refresh Player Data panel if open
  if(typeof tcRefreshPlayerPanelIfNeeded === "function") tcRefreshPlayerPanelIfNeeded();

  return { ok: true, user: newFull };
}

async function tcAdminModifyPlayer(targetTag, newCoins, newLevel, newXp, newPass){
  targetTag = String(targetTag || "").trim();
  const accounts = tcGetAccounts();
  const k = targetTag.toLowerCase();
  let acc = accounts[k];
  if(!acc){
    acc = {
      username: targetTag.split("#")[0],
      displayName: targetTag.split("#")[0],
      name: targetTag.split("#")[0],
      tag: targetTag.split("#")[1] || "1000",
      full: targetTag,
      pass: "1234",
      created: Date.now(),
      lastSeen: Date.now(),
      data: {}
    };
  }
  acc.data = acc.data || {};
  let c = {};
  try { c = typeof acc.data.coll === "string" ? JSON.parse(acc.data.coll) : (acc.data.coll || {}); }catch(e){}
  let s = {};
  try { s = typeof acc.data.stats === "string" ? JSON.parse(acc.data.stats) : (acc.data.stats || {}); }catch(e){}

  c.coins = Math.max(0, parseInt(newCoins, 10) || 0);
  s.level = Math.max(1, Math.min(100, parseInt(newLevel, 10) || 1));
  s.xp = Math.max(0, parseInt(newXp, 10) || 0);
  if(newPass && String(newPass).trim().length >= 4){
    acc.pass = String(newPass).trim();
  }

  acc.data.coll = JSON.stringify(c);
  acc.data.stats = JSON.stringify(s);
  acc.lastSeen = Date.now();
  accounts[k] = acc;
  tcSaveAccounts(accounts);

  const myTag = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || ((loadProf()||{}).username || "");
  if(myTag.toLowerCase() === k){
    const liveC = loadColl();
    liveC.coins = c.coins;
    saveColl(liveC);
    const liveS = loadStats();
    liveS.level = s.level;
    liveS.xp = s.xp;
    saveStats(liveS);
  }

  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish("botcg/v2/accounts", {
      type: "admin_modify_player",
      target: targetTag,
      coins: c.coins,
      level: s.level,
      xp: s.xp,
      pass: acc.pass
    });
  }
  if(typeof TC_CLOUD !== "undefined" && TC_CLOUD.setPlayerStats){
    const myActive = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "Keeheexd123#7575";
    const myAcc = accounts[myActive.toLowerCase()] || {};
    await TC_CLOUD.setPlayerStats(myActive, myAcc.pass || "1234", targetTag, c.coins, s.level, s.xp, acc.pass).catch(()=>{});
  }
  if(myTag.toLowerCase() === k && typeof TC_CLOUD !== "undefined" && TC_CLOUD.pushActiveData){
    await TC_CLOUD.pushActiveData(false).catch(()=>{});
  }
  return { ok: true, coins: c.coins, level: s.level, xp: s.xp, pass: acc.pass, user: targetTag };
}

function tcAdminDeleteAccount(targetTag){
  targetTag = String(targetTag || "").trim();
  if(!targetTag) return { ok: false, err: "ไม่พบบัญชีที่ต้องการลบ" };
  const k = targetTag.toLowerCase();
  if(tcIsOwner(targetTag)){
    return { ok: false, err: "ไม่สามารถลบบัญชีหลักของเจ้าของระบบ (Owner) ได้!" };
  }

  const accounts = tcGetAccounts();
  delete accounts[k];
  for(const key of Object.keys(accounts)){
    if(key === k || (accounts[key] && accounts[key].full && accounts[key].full.toLowerCase() === k)){
      delete accounts[key];
    }
  }
  tcSaveAccounts(accounts);

  try {
    let known = JSON.parse(localStorage.getItem(TC_KNOWN_USERS_KEY) || "[]");
    known = known.filter(x => x.toLowerCase() !== k);
    localStorage.setItem(TC_KNOWN_USERS_KEY, JSON.stringify(known));
  }catch(e){}

  if(typeof tcRemoveAdmin === "function") tcRemoveAdmin(targetTag);

  try {
    let deleted = JSON.parse(localStorage.getItem("botcg_deleted_accounts") || "[]");
    if(!deleted.some(x => x.toLowerCase() === k)) deleted.push(targetTag);
    localStorage.setItem("botcg_deleted_accounts", JSON.stringify(deleted));
  }catch(e){}

  if(typeof TC_NET !== "undefined"){
    if(TC_NET.onlineUsers) TC_NET.onlineUsers.delete(targetTag);
    if(TC_NET.publish){
      TC_NET.publish("botcg/v2/accounts", {
        type: "admin_delete_account",
        target: targetTag
      });
      TC_NET.publish("botcg/v2/accounts", {
        type: "force_logout",
        target: targetTag,
        reason: "❌ บัญชีของคุณถูกลบออกจากระบบโดยเจ้าของระบบ (Owner) แล้ว"
      });
    }
  }

  // Sync deletion to Cloudflare D1
  if(typeof TC_CLOUD !== "undefined" && TC_CLOUD.deleteAccount){
    const myActive = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "Keeheexd123#7575";
    const myAcc = accounts[myActive.toLowerCase()] || {};
    TC_CLOUD.deleteAccount(myActive, myAcc.pass || "", targetTag).catch(()=>{});
  }

  const myActive = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "";
  if(myActive.toLowerCase() === k){
    tcSignOut();
  }

  return { ok: true };
}
function tcGetGifts(){
  try{ return JSON.parse(localStorage.getItem(TC_GIFTS_KEY) || "[]"); }catch(e){ return []; }
}
function tcSaveGifts(list){
  try{ localStorage.setItem(TC_GIFTS_KEY, JSON.stringify(list)); }catch(e){}
}
function tcFormatDate(ts){
  if(!ts) return "-";
  const d = new Date(ts);
  const day = String(d.getDate()).padStart(2, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const yr = d.getFullYear() + 543;
  const hr = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${day}/${mo}/${yr} ${hr}:${mi} น.`;
}
function tcDeleteGiftCode(code){
  code = String(code || "").trim().toUpperCase();
  let gifts = tcGetGifts();
  gifts = gifts.filter(x => (x.code || "").toUpperCase() !== code);
  tcSaveGifts(gifts);
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish(TC_NET.topicGifts, { type: "sync_all", gifts: gifts }, true);
    TC_NET.publish(TC_NET.topicGifts, { type: "delete", code: code });
  }
  return true;
}
function tcCreateGiftCode(opts){
  const gifts = tcGetGifts();
  const randNum = Math.floor(1000 + Math.random() * 9000);
  const randStr = Math.random().toString(36).substring(2, 6).toUpperCase();
  const code = "GIFT-" + randNum + "-" + randStr;
  const now = Date.now();
  const expH = Math.max(1, parseInt(opts.expireHours, 10) || 24);
  const maxU = Math.max(1, parseInt(opts.maxUses, 10) || 1);
  const coins = opts.giveCoins ? Math.max(0, parseInt(opts.coins, 10) || 0) : 0;
  const xp = opts.giveXp ? Math.max(0, parseInt(opts.xp, 10) || 0) : 0;
  const creator = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || (typeof loadProf === "function" ? (loadProf()||{}).name : "") || "แอดมิน";

  const gift = {
    id: "g_" + now + "_" + randStr,
    code: code,
    coins: coins,
    xp: xp,
    maxUses: maxU,
    claimedBy: [],
    claimedList: [],
    createdAt: now,
    expiresAt: now + (expH * 3600 * 1000),
    creator: creator
  };
  gifts.unshift(gift);
  tcSaveGifts(gifts);
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish(TC_NET.topicGifts, { type: "sync_all", gifts: gifts }, true);
    TC_NET.publish(TC_NET.topicGifts, { type: "add", gift: gift });
  }
  return gift;
}
function tcClaimCode(code, userTag){
  code = String(code || "").trim().toUpperCase();
  if(!code) return { ok: false, err: "กรุณากรอกรหัสของขวัญ" };
  const gifts = tcGetGifts();
  const g = gifts.find(x => x.code && x.code.toUpperCase() === code);
  if(!g) return { ok: false, err: "ไม่พบรหัสของขวัญนี้ (รหัสผิด หรือไม่มีในระบบ)" };
  
  if(g.expiresAt && Date.now() > g.expiresAt){
    return { ok: false, err: "รหัสของขวัญนี้หมดอายุแล้ว!" };
  }
  
  const rawTag = userTag || (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || (loadProf()||{}).name || "ผู้เล่น";
  const myTagLower = rawTag.toLowerCase();
  
  g.claimedBy = g.claimedBy || [];
  g.claimedList = g.claimedList || [];
  
  if(g.claimedBy.map(x=>String(x).toLowerCase()).includes(myTagLower) || g.claimedList.some(x => String(x.user || "").toLowerCase() === myTagLower)){
    return { ok: false, err: "คุณเคยรับของขวัญจากรหัสนี้ไปแล้ว (ใช้ได้คนละ 1 ครั้ง)" };
  }
  
  if(g.maxUses && g.claimedBy.length >= g.maxUses){
    return { ok: false, err: `รหัสนี้ถูกใช้งานครบตามจำนวนแล้ว (${g.maxUses}/${g.maxUses} คน)` };
  }
  
  if(g.coins && g.coins > 0){
    const coll = loadColl();
    coll.coins = (coll.coins || 0) + g.coins;
    saveColl(coll);
  }
  if(g.xp && g.xp > 0){
    const stats = loadStats();
    stats.xp = (stats.xp || 0) + g.xp;
    stats.level = Math.min(100, Math.max(stats.level || 1, Math.floor(stats.xp / 10000) + 1));
    saveStats(stats);
  }
  
  const claimRecord = {
    user: rawTag,
    time: Date.now()
  };
  g.claimedBy.push(rawTag);
  g.claimedList.push(claimRecord);
  
  tcSaveGifts(gifts);
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish(TC_NET.topicGifts, { type: "sync_all", gifts: gifts }, true);
    TC_NET.publish(TC_NET.topicGifts, { type: "claim", code: g.code, claim: claimRecord, claimedBy: g.claimedBy, claimedList: g.claimedList });
  }
  if(typeof tcForceCloudSave === "function"){
    tcForceCloudSave();
  }
  return { ok: true, coins: g.coins || 0, xp: g.xp || 0 };
}
function tcRegister(username, displayName, pass){
  username = String(username || "").trim();
  if(username.startsWith("@")) username = username.slice(1);
  displayName = String(displayName || "").trim();
  pass = String(pass || "").trim();

  if(!username || username.length < 3 || username.length > 20){
    return { ok: false, err: "Username ต้องมีความยาว 3 ถึง 20 ตัวอักษร" };
  }
  if(!/^[a-zA-Z0-9_]{3,20}$/.test(username)){
    return { ok: false, err: "Username ต้องเป็นภาษาอังกฤษ ตัวเลข หรือ _ เท่านั้น (ห้ามมีเว้นวรรค)" };
  }
  if(username.toLowerCase() === "keeheexd123"){
    return { ok: false, err: "Username นี้สงวนสิทธิ์สำหรับเจ้าของระบบ (Owner) เท่านั้น (กรุณาใช้เมนูเข้าสู่ระบบ)" };
  }
  if(!displayName){
    displayName = username;
  }
  if(displayName.length > 25){
    displayName = displayName.slice(0, 25);
  }
  if(!pass || pass.length < 4){
    return { ok: false, err: "รหัสผ่านต้องมีความยาวอย่างน้อย 4 ตัวอักษร" };
  }

  const accounts = tcGetAccounts();
  const lowerUname = username.toLowerCase();
  const takenTags = new Set();
  for(const k of Object.keys(accounts)){
    const acc = accounts[k];
    if(acc && ((acc.username && acc.username.toLowerCase() === lowerUname) || (acc.name && acc.name.toLowerCase() === lowerUname))){
      takenTags.add(acc.tag);
    }
  }

  let tag = "";
  if(lowerUname === "keeheexd123"){
    tag = "7575";
  } else {
    for(let i = 0; i < 9000; i++){
      const candidate = String(Math.floor(1000 + Math.random() * 9000));
      if(!takenTags.has(candidate) && candidate !== "7575"){
        tag = candidate;
        break;
      }
    }
  }
  if(!tag){
    return { ok: false, err: "Username นี้มีผู้ใช้เลขแท็กครบทุกเลขแล้ว โปรดลอง Username อื่น" };
  }

  const fullId = username + "#" + tag;
  const key = fullId.toLowerCase();
  try {
    const deleted = JSON.parse(localStorage.getItem("botcg_deleted_accounts") || "[]");
    if(deleted.some(x => x.toLowerCase() === key)){
      return { ok: false, err: "บัญชีนี้เคยถูกลบออกจากระบบโดยเจ้าของระบบ ไม่สามารถใช้ Username นี้ได้" };
    }
  }catch(e){}

  if(accounts[key]){
    return { ok: false, err: "มีบัญชีนี้ในระบบแล้ว หากเป็นเจ้าของโปรดเลือกเข้าสู่ระบบ" };
  }

  const prevActive = tcGetActiveUser();
  if(prevActive && accounts[prevActive.toLowerCase()]){
    accounts[prevActive.toLowerCase()].data = {
      coll: localStorage.getItem("botcg-coll"),
      decks: localStorage.getItem("botcg-decks"),
      stats: localStorage.getItem("botcg-stats"),
      profile: localStorage.getItem("botcg-profile"),
      history: localStorage.getItem("botcg-history")
    };
  }

  // 1. Fresh, clean profile for the new user (NEVER inherit avatar or old profile fields)
  const p = {
    username: username,
    displayName: displayName,
    name: displayName,
    tag: tag,
    avatar: "",
    src: "",
    isOwner: false,
    isSuperOwner: false
  };
  saveProf(p);
  localStorage.setItem("botcg-profile", JSON.stringify(p));
  tcSyncPermissions(fullId);

  // 2. New account gets fresh empty decks
  localStorage.setItem("botcg-decks", "[]");

  // 3. New account gets fresh initial 1,000 coins & Lv.1 stats
  const initColl = {
    cards: {},
    secr: {},
    alts: {},
    promo: {},
    salt: {},
    pity: 0,
    coins: 1000,
    pulls: 0
  };
  const initStats = {
    plays: 0,
    wins: 0,
    hardWins: 0,
    streak: 0,
    bestStreak: 0,
    xp: 0,
    level: 1,
    pendPromo: 0,
    fast: 0,
    ach: {},
    lvGot: {}
  };
  localStorage.setItem("botcg-coll", JSON.stringify(initColl));
  localStorage.setItem("botcg-stats", JSON.stringify(initStats));
  localStorage.setItem("botcg-history", JSON.stringify([]));

  // 4. Fresh clean daily check-in (0 days claimed)
  const cleanDaily = { n: 0, claimedAt: 0 };
  const dStr = JSON.stringify(cleanDaily);
  localStorage.setItem(TC_DAILY_KEY + "_" + key, dStr);
  localStorage.setItem(TC_DAILY_KEY, dStr);

  const snap = {
    coll: JSON.stringify(initColl),
    decks: "[]",
    stats: JSON.stringify(initStats),
    profile: JSON.stringify(p),
    history: JSON.stringify([])
  };

  accounts[key] = {
    username: username,
    displayName: displayName,
    name: displayName,
    tag: tag,
    full: fullId,
    pass: pass,
    created: Date.now(),
    lastSeen: Date.now(),
    data: snap
  };
  if(tcIsOwner(fullId)){
    accounts[key].isOwner = true;
    accounts[key].isSuperOwner = true;
    accounts[key].data = tcGenerateOwnerData();
  }
  tcSaveAccounts(accounts);
  tcSetActiveUser(fullId);
  tcSyncOnlUser(fullId);
  if(typeof tcSaveKnownUser === "function") tcSaveKnownUser(fullId);
  if(typeof TC_CLOUD !== "undefined" && TC_CLOUD.register){
    TC_CLOUD.register(username, displayName, pass, tag, snap).catch(()=>{});
  }
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish("botcg/v2/accounts", {
      type: "register",
      user: fullId,
      username: username,
      displayName: displayName,
      name: displayName,
      tag: tag
    });
  }
  if(typeof TC_NET !== "undefined" && TC_NET.sendPresence) TC_NET.sendPresence();
  return { ok: true, user: accounts[key] };
}

function tcLogin(inputStr, pass){
  inputStr = String(inputStr || "").trim();
  pass = String(pass || "").trim();
  if(!inputStr){
    return { ok: false, err: "กรุณากรอก Username ตามด้วย # และเลข 4 หลัก (เช่น Player_One#1234)" };
  }

  // Strip leading @ if user typed it
  if(inputStr.startsWith("@")) inputStr = inputStr.slice(1);

  // Strict check: Must have # and exactly 4 digits!
  if(!inputStr.includes("#") || !/^[a-zA-Z0-9_]{3,20}#\d{4}$/.test(inputStr)){
    return { ok: false, err: "ต้องระบุ Username ตามด้วย # และตัวเลข 4 หลักเท่านั้น (เช่น Gamer_99#1234)" };
  }

  if(!pass){
    return { ok: false, err: "กรุณากรอกรหัสผ่าน" };
  }

  const accounts = tcGetAccounts();
  let key = inputStr.toLowerCase();
  let target = accounts[key];

  // 1. Direct match or renamed mapping
  if(!target){
    try {
      const renMap = (typeof tcGetRenamedMap === "function") ? tcGetRenamedMap() : JSON.parse(localStorage.getItem("botcg_renamed_users_v1") || "{}");
      if(renMap[key]){
        const mapped = renMap[key];
        if(accounts[mapped.toLowerCase()]){
          target = accounts[mapped.toLowerCase()];
          key = mapped.toLowerCase();
        }
      }
    } catch(e){}
  }

  // 2. Fallback match for accounts where full matches key
  if(!target){
    for(const k of Object.keys(accounts)){
      const a = accounts[k];
      if(a && a.full && a.full.toLowerCase() === key){
        target = a;
        break;
      }
    }
  }

  // 3. Owner bootstrap & password recovery
  if(key === "keeheexd123#7575"){
    const fullId = "Keeheexd123#7575";
    if(!target){
      target = accounts[key] || accounts[fullId.toLowerCase()];
    }
    if(!target){
      target = {
        username: "Keeheexd123",
        displayName: "Keeheexd123",
        name: "Keeheexd123",
        tag: "7575",
        full: fullId,
        pass: "1234",
        created: 1792869876290,
        lastSeen: Date.now(),
        isOwner: true,
        isSuperOwner: true,
        role: "owner",
        data: tcGenerateOwnerData("Keeheexd123")
      };
      accounts[fullId.toLowerCase()] = target;
      tcSaveAccounts(accounts);
    }
    target.isOwner = true;
    target.isSuperOwner = true;
    target.role = "owner";
    key = target.full.toLowerCase();
  }

  if(!target){
    return { ok: false, err: "ไม่พบบัญชีนี้ โปรดตรวจสอบ Username หรือเลขแท็ก 4 หลัก" };
  }

  try {
    const deleted = JSON.parse(localStorage.getItem("botcg_deleted_accounts") || "[]");
    if(deleted.some(x => x.toLowerCase() === key || x.toLowerCase() === (target && target.full ? target.full.toLowerCase() : ""))){
      return { ok: false, err: "บัญชีนี้ถูกลบออกจากระบบโดยเจ้าของระบบแล้ว ไม่สามารถเข้าใช้งานได้อีก" };
    }
  }catch(e){}

  const isSeedPass = pass === "1234" && (key === "cutebear4132#4608" || key === "kuy56#7554" || key === "player#1000");
  if(target.pass !== pass && !isSeedPass){
    return { ok: false, err: "รหัสผ่านไม่ถูกต้อง โปรดลองอีกครั้ง" };
  }

  const isOwnerAcc = key === "keeheexd123#7575" || (target && target.isOwner) || (typeof tcIsOwner === "function" && tcIsOwner(key));
  if(isOwnerAcc && (!target.data || !target.data.coll)){
    target.data = tcGenerateOwnerData();
  }
  try { localStorage.removeItem("botcg_logged_out"); }catch(e){}

  const prevActive = tcGetActiveUser();
  if(prevActive && accounts[prevActive.toLowerCase()]){
    accounts[prevActive.toLowerCase()].data = {
      coll: localStorage.getItem("botcg-coll"),
      decks: localStorage.getItem("botcg-decks"),
      stats: localStorage.getItem("botcg-stats"),
      profile: localStorage.getItem("botcg-profile"),
      history: localStorage.getItem("botcg-history")
    };
  }

  const curColl = target.data && target.data.coll ? (typeof target.data.coll === "string" ? target.data.coll : JSON.stringify(target.data.coll)) : JSON.stringify({ cards: {}, secr: {}, alts: {}, promo: {}, salt: {}, pity: 0, coins: 1000, pulls: 0 });
  const curDecks = target.data && target.data.decks ? (typeof target.data.decks === "string" ? target.data.decks : JSON.stringify(target.data.decks)) : "[]";
  const curStats = target.data && target.data.stats ? (typeof target.data.stats === "string" ? target.data.stats : JSON.stringify(target.data.stats)) : JSON.stringify({ level: 1, xp: 0, plays: 0, wins: 0, hardWins: 0, streak: 0, bestStreak: 0, ach: {}, lvGot: {} });
  const curHist = target.data && target.data.history ? (typeof target.data.history === "string" ? target.data.history : JSON.stringify(target.data.history)) : "[]";

  localStorage.setItem("botcg-coll", curColl);
  localStorage.setItem("botcg-decks", curDecks);
  localStorage.setItem("botcg-stats", curStats);
  localStorage.setItem("botcg-history", curHist);

  // Profile & Avatar: set strictly to target's avatar (or empty if none)
  let profObj = null;
  try {
    profObj = target.data && target.data.profile ? (typeof target.data.profile === "string" ? JSON.parse(target.data.profile) : target.data.profile) : null;
  } catch(e){}
  profObj = profObj || {};

  const p = {
    username: target.username || target.full.split("#")[0],
    displayName: target.displayName || target.name || (target.username || target.full.split("#")[0]),
    name: target.displayName || target.name || (target.username || target.full.split("#")[0]),
    tag: target.tag || target.full.split("#")[1] || "1000",
    avatar: profObj.avatar || "",
    src: profObj.src || "",
    isOwner: !!target.isOwner,
    isSuperOwner: !!target.isSuperOwner
  };
  saveProf(p);
  localStorage.setItem("botcg-profile", JSON.stringify(p));

  // Daily record: set strictly to target's daily streak (or 0 if none)
  let targetDaily = { n: 0, claimedAt: 0 };
  try {
    const stObj = JSON.parse(curStats);
    if(stObj && stObj.daily && typeof stObj.daily.claimedAt === "number" && stObj.daily.claimedAt > 0){
      targetDaily = stObj.daily;
    } else {
      const rawD = localStorage.getItem(TC_DAILY_KEY + "_" + key);
      if(rawD) targetDaily = JSON.parse(rawD);
    }
  }catch(e){}
  localStorage.setItem(TC_DAILY_KEY + "_" + key, JSON.stringify(targetDaily));
  localStorage.setItem(TC_DAILY_KEY, JSON.stringify(targetDaily));

  tcSyncPermissions(target.full);
  tcSyncOnlUser(target.full);
  if(typeof tcSaveKnownUser === "function") tcSaveKnownUser(target.full);
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish("botcg/v2/accounts", {
      type: "announce_user",
      user: target.full,
      username: p.username,
      displayName: p.displayName
    });
  }
  if(typeof TC_NET !== "undefined" && TC_NET.sendPresence) TC_NET.sendPresence();
  return { ok: true, user: target };
}

function tcSignOut(){
  const active = tcGetActiveUser();
  const accounts = tcGetAccounts();
  if(active && accounts[active.toLowerCase()]){
    accounts[active.toLowerCase()].data = {
      coll: localStorage.getItem("botcg-coll"),
      decks: localStorage.getItem("botcg-decks"),
      stats: localStorage.getItem("botcg-stats"),
      profile: localStorage.getItem("botcg-profile"),
      history: localStorage.getItem("botcg-history")
    };
    tcSaveAccounts(accounts);
  }
  tcSetActiveUser(null);
  try { localStorage.setItem("botcg_logged_out", "1"); }catch(e){}

  // Completely clean up local storage to clean guest state to prevent any data leaking to other accounts
  try {
    localStorage.setItem("botcg-decks", "[]");
    localStorage.setItem("botcg-profile", JSON.stringify({ name: "ผู้เล่น", displayName: "ผู้เล่น", username: "guest", avatar: "", src: "" }));
    localStorage.setItem("botcg-stats", JSON.stringify({ level: 1, xp: 0, plays: 0, wins: 0, hardWins: 0, streak: 0, bestStreak: 0, ach: {}, lvGot: {} }));
    localStorage.setItem("botcg-coll", JSON.stringify({ cards: {}, secr: {}, alts: {}, promo: {}, salt: {}, pity: 0, coins: 1000, pulls: 0 }));
    localStorage.setItem("botcg-history", "[]");
    localStorage.setItem(TC_DAILY_KEY, JSON.stringify({ n: 0, claimedAt: 0 }));
  } catch(e){}

  location.reload();
}

window.addEventListener("beforeunload", ()=>{
  const active = tcGetActiveUser();
  if(!active) return;
  const accounts = tcGetAccounts();
  const k = active.toLowerCase();
  if(accounts[k]){
    accounts[k].data = {
      coll: localStorage.getItem("botcg-coll"),
      decks: localStorage.getItem("botcg-decks"),
      stats: localStorage.getItem("botcg-stats"),
      profile: localStorage.getItem("botcg-profile"),
      history: localStorage.getItem("botcg-history")
    };
    tcSaveAccounts(accounts);
  }
});

function onlScreen(){
  let el = document.getElementById("onlScreen");
  if(!el){
    el = document.createElement("div");
    el.id = "onlScreen";
    el.className = "onl-screen";
    document.body.appendChild(el);
  }
  if(!el.parentElement && document.body) document.body.appendChild(el);
  return el;
}

function onlLoginForm(mode, msg){
  hideScreens();
  const t = $("table"); if(t) t.hidden = true;
  const el = onlScreen(), up = mode === "up";
  el.style.display = "grid";
  el.innerHTML = `<div class="onl-wrap">${ONL_LOGO}<div class="onl-card" style="border:3.5px solid var(--ink);border-radius:18px;box-shadow:6px 6px 0 var(--ink);">
    <div class="onl-tabs" role="tablist" style="margin-bottom:14px;">
      <button type="button" role="tab" class="${up ? "" : "on"}" data-tab="in" aria-selected="${!up}">เข้าสู่ระบบ (Login)</button>
      <button type="button" role="tab" class="${up ? "on" : ""}" data-tab="up" aria-selected="${up}">สมัครสมาชิก (Register)</button>
    </div>
    <form class="onl-form" novalidate onsubmit="return false;">
      ${up ? `
        <label><b>ชื่อผู้ใช้ประจำตัว (Username):</b>
          <div style="position:relative;display:flex;align-items:center;">
            <span style="position:absolute;left:10px;font-weight:800;color:#2563eb;font-size:16px;user-select:none;">@</span>
            <input name="username" maxlength="20" autocomplete="username" placeholder="เช่น Gamer_99 หรือ Player_One (ภาษาอังกฤษ/ตัวเลข/_)" required style="padding:10px 10px 10px 28px;font-size:15px;border-radius:8px;border:2px solid var(--ink);width:100%;box-sizing:border-box;font-family:monospace;font-weight:700;">
          </div>
          <small style="color:#666;font-size:11px;margin-top:2px;display:block;">* ภาษาอังกฤษ ตัวเลข และ _ เท่านั้น (ห้ามเว้นวรรค) · <b>ใช้สำหรับเข้าสู่ระบบและไม่สามารถเปลี่ยนได้</b></small>
        </label>
        <label style="margin-top:8px;"><b>ชื่อที่แสดงในเกม (Display Name):</b>
          <input name="displayName" maxlength="25" placeholder="เช่น สุดหล่อบ่อดิน (ภาษาไทย/เว้นวรรคได้)" required style="padding:10px;font-size:15px;border-radius:8px;border:2px solid var(--ink);width:100%;box-sizing:border-box;">
          <small style="color:#666;font-size:11px;margin-top:2px;display:block;">* แสดงในเกม แชท และเด็คลิสต์ (สามารถเปลี่ยนได้ตลอดเวลาในหน้าโปรไฟล์)</small>
        </label>
        <label style="margin-top:8px;"><b>รหัสผ่าน (Password):</b>
          <input name="pw" type="password" autocomplete="new-password" minlength="4" placeholder="อย่างน้อย 4 ตัวอักษร" required style="padding:10px;font-size:15px;border-radius:8px;border:2px solid var(--ink);width:100%;box-sizing:border-box;">
        </label>
        <label style="margin-top:8px;"><b>ยืนยันรหัสผ่านอีกครั้ง:</b>
          <input name="pw2" type="password" autocomplete="new-password" placeholder="กรอกรหัสผ่านซ้ำอีกครั้ง" required style="padding:10px;font-size:15px;border-radius:8px;border:2px solid var(--ink);width:100%;box-sizing:border-box;">
        </label>
      ` : `
        <label><b>ชื่อผู้ใช้ (Username#แท็ก 4 หลัก):</b>
          <input name="id" maxlength="30" autocomplete="username" placeholder="เช่น Player_One#1234 หรือ Gamer_99#5678" required style="padding:10px;font-size:15px;font-weight:700;border-radius:8px;border:2px solid var(--ink);width:100%;box-sizing:border-box;">
          <small style="color:#666;font-size:11px;margin-top:2px;display:block;">* ต้องระบุ Username ตามด้วยเครื่องหมาย # และเลข 4 หลัก (เช่น Player_One#1234)</small>
        </label>
        <label style="margin-top:8px;"><b>รหัสผ่าน (Password):</b>
          <input name="pw" type="password" autocomplete="current-password" placeholder="กรอกรหัสผ่านของคุณ" required style="padding:10px;font-size:15px;border-radius:8px;border:2px solid var(--ink);width:100%;box-sizing:border-box;">
        </label>
      `}
      <p class="onl-msg${msg && msg.ok ? " ok" : ""}" role="alert" style="margin:8px 0;font-size:13px;font-weight:700;">${msg ? esc(msg.t) : ""}</p>
      <button type="submit" class="db-btn save onl-go" style="width:100%;padding:12px;font-size:16px;font-weight:700;border:2.5px solid var(--ink);border-radius:10px;margin-top:6px;cursor:pointer;">${up ? "✨ สมัครสมาชิกและเริ่มเล่น" : "🎮 เข้าสู่ระบบและเริ่มเล่น"}</button>
    </form>
  </div></div>`;
  el.hidden = false;
  el.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => onlLoginForm(b.dataset.tab));
  const f = el.querySelector("form");
  const say = (t, ok) => {
    const p = el.querySelector(".onl-msg");
    if(p){ p.textContent = t; p.classList.toggle("ok", !!ok); }
  };
  f.onsubmit = async e => {
    e.preventDefault();
    if(up){
      const username = (f.username.value || "").trim().replace(/^@/, "");
      const displayName = (f.displayName.value || "").trim();
      const pw = f.pw.value || "";
      const pw2 = f.pw2.value || "";
      if(!username){ say("กรุณาตั้ง Username ก่อน"); f.username.focus(); return; }
      if(!/^[a-zA-Z0-9_]{3,20}$/.test(username)){
        say("Username ต้องเป็นภาษาอังกฤษ ตัวเลข หรือ _ เท่านั้น (3-20 ตัวอักษร ไม่มีเว้นวรรค)");
        f.username.focus();
        return;
      }
      if(!displayName){ say("กรุณาตั้งชื่อที่แสดงในเกม (Display Name)"); f.displayName.focus(); return; }
      if(pw.length < 4){ say("รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร"); f.pw.focus(); return; }
      if(pw !== pw2){ say("รหัสผ่านสองช่องไม่ตรงกัน!"); f.pw2.focus(); return; }
      const res = tcRegister(username, displayName, pw);
      if(!res.ok){ say(res.err); return; }
      el.hidden = true;
      ONL_BOOTED = true;
      hideScreens();
      const t = $("table"); if(t) t.hidden = true;
      showHome();
      modalAsk("🎉 สมัครสมาชิกสำเร็จ!", `<div style="text-align:center;padding:10px 0;">
        <p style="font-size:15px;margin:0 0 10px;">ยินดีต้อนรับสู่ Battle of Talingchan เถื่อน!</p>
        <div style="background:#e0f2fe;border:2.5px solid #0284c7;border-radius:12px;padding:12px;margin-bottom:12px;">
          <span style="font-size:12px;color:#0369a1;display:block;">ชื่อแสดงในเกม (Display Name):</span>
          <b style="font-size:20px;color:#0284c7;display:block;margin-bottom:8px;">${esc(res.user.displayName || res.user.name)}</b>
          <span style="font-size:12px;color:#0369a1;display:block;">Username ประจำตัว (ใช้เข้าสู่ระบบ):</span>
          <b style="font-size:22px;color:#0c4a6e;letter-spacing:1px;font-family:monospace;">@${esc(res.user.username || res.user.full.split("#")[0])}#${esc(res.user.tag)}</b>
        </div>
        <p style="font-size:13px;color:#b91c1c;font-weight:700;line-height:1.5;margin:0;">
          ⚠️ สำคัญมาก: Username นี้เปลี่ยนไม่ได้และใช้สำหรับเข้าสู่ระบบคู่กับรหัสผ่าน<br>
          (ตอนล็อกอิน ต้องระบุ Username ตามด้วย # และแท็ก 4 หลัก เช่น <u>${esc(res.user.full)}</u>)
        </p>
      </div>`, [["เริ่มเล่นเกมเลย!", true, "primary"]]);
    } else {
      let id = (f.id.value || "").trim();
      const pw = f.pw.value || "";
      if(id.startsWith("@")) id = id.slice(1);
      if(!id){
        say("กรุณาระบุ Username ตามด้วย # และเลข 4 หลัก (เช่น Player_One#1234)");
        f.id.focus();
        return;
      }
      if(!id.includes("#") || !/^[a-zA-Z0-9_]{3,20}#\d{4}$/.test(id)){
        say("ต้องระบุ Username ตามด้วย # และตัวเลข 4 หลักเท่านั้น (เช่น Gamer_99#1234)");
        f.id.focus();
        return;
      }
      if(!pw){
        say("กรุณากรอกรหัสผ่าน");
        f.pw.focus();
        return;
      }
      say("⏳ กำลังตรวจสอบและเชื่อมต่อ...");
      const res = (typeof tcLoginAsync === "function") ? await tcLoginAsync(id, pw) : tcLogin(id, pw);
      if(!res.ok){ say(res.err); return; }
      el.hidden = true;
      ONL_BOOTED = true;
      hideScreens();
      const t = $("table"); if(t) t.hidden = true;
      showHome();
      const dispLabel = (typeof tcFormatUserLabel === "function") ? tcFormatUserLabel(res.user) : res.user.full;
      if(typeof zwToast === "function") zwToast(`🎮 ยินดีต้อนรับกลับ ${dispLabel}!`);
    }
  };
  setTimeout(()=>{ const i = f.querySelector("input"); if(i) i.focus(); }, 50);
}

function tcResetAllEconomy(){
  // Intentionally blank so player and owner progress, level, and coins are fully preserved
}

let ONL_BOOTED = false;
function boot(){
  try {
    let deleted = JSON.parse(localStorage.getItem("botcg_deleted_accounts") || "[]");
    ["keeheexd123#1000", "keeheeexd123#1000", "keeheexd123"].forEach(ghost => {
      if(!deleted.some(x => x.toLowerCase() === ghost)){
        deleted.push(ghost);
      }
    });
    localStorage.setItem("botcg_deleted_accounts", JSON.stringify(deleted));
    let known = JSON.parse(localStorage.getItem(TC_KNOWN_USERS_KEY) || "[]");
    known = known.filter(x => !tcIsGhostOwner(x));
    localStorage.setItem(TC_KNOWN_USERS_KEY, JSON.stringify(known));
  }catch(e){}
  tcResetAllEconomy();

  let active = tcGetActiveUser();
  const curP = (typeof loadProf === "function") ? (loadProf()||{}) : {};

  // If active user or profile is owner, ensure it is canonical Keeheexd123#7575
  if(active && (tcIsGhostOwner(active) || (curP.username && curP.username.toLowerCase() === "keeheexd123"))){
    active = "Keeheexd123#7575";
    tcSetActiveUser("Keeheexd123#7575");
    curP.username = "Keeheexd123";
    curP.tag = "7575";
    saveProf(curP);
  }

  const accounts = tcGetAccounts();
  for(const k of Object.keys(accounts)){
    if(tcIsGhostOwner(k)){
      delete accounts[k];
      tcSaveAccounts(accounts);
    }
  }

  if(active && (active.toLowerCase() === "keeheexd123#7575" || tcIsOwner(active))){
    curP.isOwner = true;
    curP.isSuperOwner = true;
    curP.isAdmin = true;
    curP.dev = "owner_token";
    curP.username = "Keeheexd123";
    curP.tag = "7575";
    saveProf(curP);
  } else if(active && tcIsAdmin(active)){
    curP.isOwner = false;
    curP.isSuperOwner = false;
    curP.isAdmin = true;
    curP.dev = "owner_token";
    saveProf(curP);
  }

  if(active && accounts[active.toLowerCase()]){
    const user = accounts[active.toLowerCase()];
    if(user.data){
      if(user.data.coll && !localStorage.getItem("botcg-coll")) localStorage.setItem("botcg-coll", user.data.coll);
      if(user.data.decks && !localStorage.getItem("botcg-decks")) localStorage.setItem("botcg-decks", user.data.decks);
      if(user.data.stats && !localStorage.getItem("botcg-stats")) localStorage.setItem("botcg-stats", user.data.stats);
      if(user.data.profile && !localStorage.getItem("botcg-profile")) localStorage.setItem("botcg-profile", user.data.profile);
      if(user.data.history && !localStorage.getItem("botcg-history")) localStorage.setItem("botcg-history", user.data.history);
    }
    const p = loadProf();
    p.username = user.username || user.full.split("#")[0];
    p.displayName = user.displayName || user.name || p.username;
    p.name = p.displayName;
    p.tag = user.tag || user.full.split("#")[1] || (p.username.toLowerCase()==="keeheexd123"?"7575":"1000");
    if(p.username.toLowerCase() === "keeheexd123"){
      p.tag = "7575";
    }
    if(tcIsOwner(user.full) || tcIsOwner(active)){
      p.isOwner = true;
      p.isSuperOwner = true;
      p.isAdmin = true;
      p.dev = "owner_token";
    } else if(tcIsAdmin(user.full) || tcIsAdmin(active)){
      p.isOwner = false;
      p.isSuperOwner = false;
      p.isAdmin = true;
      p.dev = "owner_token";
    }
    saveProf(p);
    tcSyncPermissions(user.full);
    tcSyncOnlUser(user.full);
    if(typeof tcSaveKnownUser === "function") tcSaveKnownUser(user.full);
    if(typeof TC_CLOUD !== "undefined"){
      // Pull and merge cloud data first, then push the consolidated state back up
      if(TC_CLOUD.pullData){
        TC_CLOUD.pullData(user.full, user.pass).then(async cRes => {
          if(cRes && cRes.ok && cRes.data){
            tcApplyCloudData(user.full, cRes.data, cRes.displayName);
          }
        }).catch(()=>{});
      }
      if(TC_CLOUD.startAutoSyncTimer){
        TC_CLOUD.startAutoSyncTimer();
      }
    }
    ONL_BOOTED = true;
    hideScreens();
    const t = $("table"); if(t) t.hidden = true;
    showHome();
  } else {
    tcSetActiveUser(null);
    onlLoginForm("in");
  }
  if(typeof TC_NET !== "undefined") TC_NET.init();
  if(typeof TC_NET !== "undefined" && TC_NET.sendPresence && active) TC_NET.sendPresence();
};
