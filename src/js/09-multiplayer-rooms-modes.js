/**
 * ============================================================================
 * 09-multiplayer-rooms-modes.js (ต้นฉบับ index.html บรรทัด 15151–16423)
 * ============================================================================
 * หน้าที่:
 *   ระบบเล่นออนไลน์แบบ Real-time (Host-Authoritative), ระบบห้อง 6 หลัก, จับคู่ทันที,
 *   อันดับผู้เล่น, เด็คแชร์สาธารณะ, โหมดฝึกสอน (Tutorial), และระบบไฟล์เสียง .mp3
 *
 * หลักการทำงาน:
 *   - สถาปัตยกรรมออนไลน์ (NET): ใช้โมเดล Host เป็นผู้รัน Rules Engine ทั้งหมด (Seat 0) และฝั่ง Guest (Seat 1)
 *     * ซิงค์กระดานผ่าน netSnap / netPush โดยสลับมุมมองอัตโนมัติ (netMirror / netFlipObj)
 *     * เมื่อ Rules Engine ต้องการให้ฝั่ง Guest ตัดสินใจ Host จะส่งคำขอผ่าน netRpc ไปยัง Guest
 *     * เชื่อมต่อผ่านชั้น Transport (PeerJS / BroadcastChannel / Live Channel)
 *   - ห้องและจับคู่: สร้าง/เข้าห้องด้วยรหัส 6 หลัก, นับเวลาเทิร์น (2.5 นาที), Heartbeat 15 วิ, ต่อห้องใหม่เมื่อรีเฟรช
 *   - โหมดฝึกสอน (~2 นาที) แบบบังคับเดินทีละขั้นสำหรับผู้เล่นใหม่
 *   - ระบบเสียง VOICE & BGM: โหลดไฟล์ voice/*.mp3 ด้วย WebAudio Decode + ลูปเพลงพื้นหลัง voice/bgm.mp3
 *
 * สัญลักษณ์สำคัญ:
 *   NET, netPush, netMirror, netRpc, netAgent, VOICE, bgmLoad, bgmStart, VOICE_EMO
 * ============================================================================
 */

/* ================= play online with a friend (v121): rooms by code + live play =================
   The host's game runs every rule, as in a game against the bot; the friend sits in the bot's seat (player 1).
   The friend's screen shows the host's board turned around (the friend at the bottom), sends the moves it makes,
   and answers the choices the rules ask of it. Messages go through Firestore (website) or, for testing on
   localhost with ?net=bc, through a BroadcastChannel between two tabs. */
const NET={on:false,role:null,code:null,tr:null,me:null,peer:null,peerName:"",peerAva:"",seq:0,rseq:0,hold:new Map(),
  rpcN:0,pend:new Map(),acts:Promise.resolve(),room:null,inGame:false,lastPeer:0,stateN:0,stateT:0,gaveOver:false};
const netHost=()=>NET.on&&NET.role==="host",netGuest=()=>NET.on&&NET.role==="guest";
/* the seat a person decides for: the player, and on the host also the friend in seat 1 */
const isHum=p=>p===HUMAN||(netHost()&&p===AI);
const NET_DEV=/^(localhost|127\.0\.0\.1)$/.test(location.hostname)&&/[?&]net=bc\b/.test(location.search);
const netAvail=()=>true;

/* ---- transports ---- */
function netTabId(){try{let v=sessionStorage.getItem("botcg-tab");if(!v){v="t"+Math.random().toString(36).slice(2,9);sessionStorage.setItem("botcg-tab",v);}return v;}catch(e){return "t"+Date.now();}}
/* dev: two tabs on localhost */
function trBC(code){const ch=new BroadcastChannel("botcg-room-"+code),me=netTabId();let onM=null,onS=null;
  ch.onmessage=e=>{const m=e.data;if(!m)return;if(m.kind==="__state"){if(onS&&m.to===me)onS(m.v);return;}if(m.to===me&&onM)onM(m);};
  return {me,async open(asHost){if(asHost){/* answer "is this room open?" */ch.addEventListener("message",e=>{const m=e.data;if(m&&m.kind==="__probe")ch.postMessage({kind:"__room",to:m.from,host:me,open:!NET.peer||NET.peer===m.from});});return true;}
      return await new Promise(res=>{const f=e=>{const m=e.data;if(m&&m.kind==="__room"&&m.to===me){ch.removeEventListener("message",f);res(m.open?m.host:false);}};ch.addEventListener("message",f);ch.postMessage({kind:"__probe",from:me});setTimeout(()=>{ch.removeEventListener("message",f);res(null);},1500);});},
    send(to,m){ch.postMessage(Object.assign({},m,{from:me,to}));},onMsg(f){onM=f;},
    setState(to,v){ch.postMessage({kind:"__state",to,v});},onState(f){onS=f;},accept(){},close(){try{ch.close();}catch(e){}},closeQuiet(){try{ch.close();}catch(e){}}};}
/* website: Firestore rooms/{code} {host,guest,open,t} · rooms/{code}/m/{id} messages · rooms/{code}/s/state */
async function trFS(code){const B="https://www.gstatic.com/firebasejs/10.12.2/";
  const [{getApp},F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-firestore.js")]);const fs=F.getFirestore(getApp()),me=ONL.user.uid;
  const R=F.doc(fs,"rooms",code),M=F.collection(fs,"rooms",code,"m"),S=F.doc(fs,"rooms",code,"s","state");let un=[],mine=false;
  return {me,
    async open(asHost){if(asHost){const ex=await F.getDoc(R);if(ex.exists()&&ex.data().t&&Date.now()-ex.data().t.toMillis()<6*3600e3&&ex.data().host!==me)return false;
        await F.setDoc(R,{host:me,guest:null,open:true,t:F.serverTimestamp()});mine=true;await F.deleteDoc(S).catch(()=>{});return true;}
      const d=await F.getDoc(R);if(!d.exists())return null;const x=d.data();if(!x.open&&x.guest!==me)return false;return x.host;},
    async accept(uid){await F.updateDoc(R,{guest:uid,open:false});},
    send(to,m){const doc=Object.assign({},m,{from:me,to});const go=k=>F.addDoc(M,Object.assign({},doc,{t:F.serverTimestamp()})).catch(e=>{netWarn("send",e);if(k<4)setTimeout(()=>go(k+1),700*(k+1));});go(0);},
    onMsg(f){un.push(F.onSnapshot(F.query(M,F.where("to","==",me)),q=>{const got=[];q.docChanges().forEach(c=>{if(c.type==="added")got.push(c.doc);});
      got.sort((a,b)=>(a.data().seq||0)-(b.data().seq||0));for(const d of got){f(d.data());F.deleteDoc(d.ref).catch(()=>{});}},e=>netWarn("listen",e)));},
    setState(to,v){return F.setDoc(S,{v,t:F.serverTimestamp()}).then(()=>true,e=>{netWarn("state",e);return false;});},
    onState(f){un.push(F.onSnapshot(S,d=>{if(d.exists())f(d.data().v);},e=>netWarn("state-listen",e)));},
    closeQuiet(){for(const u of un)try{u();}catch(e){}un=[];},
    close(){for(const u of un)try{u();}catch(e){}un=[];if(mine){mine=false;/* the board first: its rule reads the room */F.deleteDoc(S).catch(()=>{}).finally(()=>F.deleteDoc(R).catch(()=>{}));}}};}
const netWarn=(w,e)=>{try{console.warn("net",w,e);}catch(_){}};

/* ---- sending: every message carries a running number, so they are handled in order ---- */
function netSend(kind,data){if(!NET.tr||!NET.peer)return;NET.tr.send(NET.peer,{kind,ep:NET.ep,seq:++NET.seq,d:data==null?null:JSON.stringify(data)});}
const netEp=()=>Math.random().toString(36).slice(2,10);
function netRecv(m){if(!m)return;NET.lastPeer=Date.now();
  if(m.kind==="join"){netOnJoin(m);return;}
  if(m.from!==NET.peer)return;
  if(m.kind==="full"){netHandle(m);return;}
  if(NET.role==="guest"&&m.kind==="room"&&m.ep!==NET.pep){NET.pep=m.ep;NET.rseq=(m.seq||1)-1;NET.hold=new Map();}
  if(m.ep!==NET.pep)return;
  if(m.seq!=null){if(m.seq<=NET.rseq)return;NET.hold.set(m.seq,m);while(NET.hold.has(NET.rseq+1)){const x=NET.hold.get(NET.rseq+1);NET.hold.delete(NET.rseq+1);NET.rseq++;netHandle(x);}return;}
  netHandle(m);}
function netHandle(m){let d=null;try{d=m.d?JSON.parse(m.d):null;}catch(e){}
  const H=NET_H[m.kind];if(H)try{H(d,m);}catch(e){netWarn("handle "+m.kind,e);}}
const NET_H={};

/* ---- the game state, host → friend ---- */
function netSnap(){const seen=new WeakSet();
  return JSON.stringify(G,function(k,v){if(k==="log"&&Array.isArray(v))return v.slice(0,60);if(typeof v==="function")return undefined;
    if(v&&typeof v==="object"){if(seen.has(v))return v.uid?{uid:v.uid,print:v.print}:undefined;seen.add(v);}return v;});}
/* v169: the board goes up only when it changed, and at most about twice a second — it used to go after every redraw (many writes a second),
   which used up the server's daily write allowance in a few matches and then nothing could be saved */
function netPush(){if(!netHost()||!NET.inGame||!G||!G.players)return;if(NET.stateT)return;
  const wait=Math.max(150,1000-(Date.now()-(NET.stateAt||0)));
  NET.stateT=setTimeout(()=>{NET.stateT=null;try{if(!G||!G.players)return;const snap=netSnap(),busy=!!UI.busy,sig=snap+"|"+busy;if(sig===NET.stateSig)return;
    NET.stateSig=sig;NET.stateAt=Date.now();NET.lastSent=Date.now();const pr=NET.tr.setState(NET.peer,JSON.stringify({n:++NET.stateN,g:snap,busy,ep:NET.ep}));
    if(pr&&pr.then)pr.then(ok=>{if(!ok&&NET.stateSig===sig){NET.stateSig=null;setTimeout(netPush,1500);}});}catch(e){netWarn("push",e);}},wait);}
const FLIP_KEYS=["borrowed","ownerP","own","owner","by","side","p","who","winner"];
function netFlipObj(o,seen){if(!o||typeof o!=="object"||seen.has(o))return;seen.add(o);
  for(const k of Object.keys(o)){const v=o[k];if(FLIP_KEYS.includes(k)&&(v===0||v===1))o[k]=1-v;else if(v&&typeof v==="object")netFlipObj(v,seen);}}
function netMirror(g){const seen=new WeakSet();
  if(Array.isArray(g.players)){g.players.reverse();seen.add(g.players);for(const P of g.players)netFlipObj(P,seen);}
  if(g.active===0||g.active===1)g.active=1-g.active;if(Array.isArray(g.res))g.res.reverse();
  for(const k of Object.keys(g))if(!["players","active","res","log"].includes(k)&&g[k]&&typeof g[k]==="object")netFlipObj(g[k],seen);
  if(Array.isArray(g.log))for(const l of g.log)if(l&&l.cls)l.cls=l.cls==="me"?"ai":l.cls==="ai"?"me":l.cls;
  if(g.players)for(const P of g.players)if(P&&!Array.isArray(P.dark))P.dark=[];return g;}
let NET_IDX=new Map();
function netIndex(){NET_IDX=new Map();const seen=new WeakSet(),walk=o=>{if(!o||typeof o!=="object"||seen.has(o))return;seen.add(o);if(typeof o.uid==="string"&&o.print&&!NET_IDX.has(o.uid))NET_IDX.set(o.uid,o);for(const v of Object.values(o))if(v&&typeof v==="object")walk(v);};walk(G);}
NET_H.state=null;
function netApplyState(v){let x;try{x=JSON.parse(v);}catch(e){return;}if(!x||x.n<=(NET.stateN||0))return;
  /* v237: only boards from this room's host as it is now — a board left over from an older game in a reused room code showed that game and its result */
  if(x.ep?x.ep!==NET.pep:(()=>{try{return !!JSON.parse(x.g).over&&!NET.inGame;}catch(e){return true;}})())return;NET.stateN=x.n;
  const g=netMirror(JSON.parse(x.g));const wasOver=!!(G&&G.over);G=g;ART=g.art||{};netIndex();
  if(!NET.inGame){NET.inGame=true;netShowTable();}
  try{render();}catch(e){netWarn("render",e);}
  if(G.over&&!NET.gaveOver){NET.gaveOver=true;try{recordMatch(G.over.winner,G.over.why);}catch(e){}setTimeout(()=>{try{showGameOver();}catch(e){}},600);}}

/* ---- passing cards in messages: by uid, found again on the other side ---- */
function netEnc(v,seen){seen=seen||new WeakSet();if(v==null||typeof v!=="object")return typeof v==="function"?undefined:v;
  if(seen.has(v))return undefined;seen.add(v);
  if(typeof v.uid==="string"&&v.print){const o={__i:1};for(const [k,x] of Object.entries(v))if(x==null||typeof x!=="object")o[k]=x;return o;}
  if(Array.isArray(v))return v.map(x=>netEnc(x,seen));const o={};for(const [k,x] of Object.entries(v)){const e=netEnc(x,seen);if(e!==undefined)o[k]=e;}return o;}
function netDec(v){if(v==null||typeof v!=="object")return v;if(v.__i){const f=NET_IDX.get(v.uid);if(f)return f;const o=Object.assign({},v);delete o.__i;return o;}
  if(Array.isArray(v))return v.map(netDec);const o={};for(const [k,x] of Object.entries(v))o[k]=netDec(x);return o;}
/* an answer: cards go back as their uid; the host finds them among what it asked about */
function netEncRes(v){if(v==null||typeof v!=="object")return v;if(typeof v.uid==="string")return {__r:v.uid};if(Array.isArray(v))return v.map(netEncRes);
  const o={};for(const [k,x] of Object.entries(v))o[k]=netEncRes(x);return o;}
function netDecRes(v,args){if(v==null||typeof v!=="object")return v;
  if(v.__r){let hit=null;const seen=new WeakSet(),walk=o=>{if(hit||!o||typeof o!=="object"||seen.has(o))return;seen.add(o);if(o.uid===v.__r){hit=o;return;}for(const x of Object.values(o))walk(x);};walk(args);
    if(!hit){netIndexHost();hit=NET_IDX.get(v.__r)||null;}return hit;}
  if(Array.isArray(v))return v.map(x=>netDecRes(x,args));const o={};for(const [k,x] of Object.entries(v))o[k]=netDecRes(x,args);return o;}
function netIndexHost(){netIndex();}

/* ---- asking the friend (host side): a choice the rules need from seat 1 ---- */
const NET_RPC_WAIT=75000;
function netRpc(fn,args,fallback){if(!netHost())return fallback?fallback():Promise.resolve(null);
  const id=++NET.rpcN;const flip=netFlipArgs(fn,args);
  return new Promise(res=>{const t=setTimeout(()=>{NET.pend.delete(id);log(`${NET.peerName||"อีกฝ่าย"}ตอบไม่ทัน — ระบบเลือกให้`,"sys");res(fallback?fallback():null);},NET_RPC_WAIT);
    NET.pend.set(id,{res,args,t,fallback});netPush();netSend("req",{id,fn,args:netEnc(flip)});});}
NET_H.res=d=>{const p=NET.pend.get(d.id);if(!p)return;NET.pend.delete(d.id);clearTimeout(p.t);p.res(netDecRes(d.v,p.args));};
/* player numbers inside the question are turned around for the friend */
function netFlipArgs(fn,args){const a=args.map(x=>x);const f=x=>x===0||x===1?1-x:x;
  if(fn==="agent:decideCounter"||fn==="agent:decideMedic")a[1]=f(a[1]);
  return a.map(x=>{if(x&&typeof x==="object"&&!Array.isArray(x)&&!x.uid){const c=Object.assign({},x);for(const k of ["by","side","p","owner","who"])if(c[k]===0||c[k]===1)c[k]=1-c[k];return c;}return x;});}
/* the friend's seat on the host: every question goes to the friend; if no answer comes, the bot answers */
const netBot=makeBot(AI);
const netAgent=new Proxy({hint:{}},{get(t,k){if(k in t)return t[k];if(typeof humanAgent[k]!=="function")return undefined;
  return (...a)=>{const h=t.hint||{};
    /* a target the friend already chose by dragging, and allies picked for สามัคคี, need no second question */
    if(k==="pickUnit"&&h.target){const x=(a[1]||[]).find(u=>u.uid===h.target);if(x)return Promise.resolve(x);}
    if((k==="pickHelpers"||k==="pickHelpersWindow")&&Array.isArray(h.helpers))return Promise.resolve((a[2]||[]).filter(u=>h.helpers.includes(u.uid)));
    return netRpc("agent:"+String(k),a,()=>typeof netBot[k]==="function"?netBot[k](...a):null);};}});
/* the friend answers (guest side) */
NET_H.req=async d=>{let v=null;try{const args=netDec(d.args);const [kind,name]=String(d.fn).split(":");
    if(kind==="agent"){const f=humanAgent[name];v=typeof f==="function"?await f.apply(humanAgent,args):null;}
    else if(kind==="modal")v=await modalAsk(...args);
    else if(kind==="mulligan")v=await mulligan();}catch(e){netWarn("req",e);}
  netSend("res",{id:d.id,v:netEncRes(v)});};
/* a dialog the rules open straight for a person (not through the agents) */
function uiModal(p,title,body,buttons){if(p===HUMAN||!netHost())return modalAsk(title,body,buttons);
  return netRpc("modal",[title,body,buttons],()=>buttons&&buttons[0]?buttons[0][1]:null);}
async function netMulligan(){const v=await netRpc("mulligan",[],()=>[]);return Array.isArray(v)?v.filter(x=>typeof x==="string"):[];}

/* ---- the friend's moves (guest → host) ---- */
const NET_ACTS=["summon","build","castMagic","attack","board","nurse","trident","landAct","goBattle","endTurn"];
const NET_ORIG={};
for(const n of NET_ACTS){const f=window[n];NET_ORIG[n]=f;window[n]=function(...a){if(!netGuest())return NET_ORIG[n].apply(this,a);return netAct(n,a);};}
/* names bound at load (the game calls these through their global names) */
summon=window.summon;build=window.build;castMagic=window.castMagic;attack=window.attack;board=window.board;nurse=window.nurse;trident=window.trident;landAct=window.landAct;goBattle=window.goBattle;endTurn=window.endTurn;
let NET_ACTN=0;const NET_ACTW=new Map();
function netAct(name,args){const id=++NET_ACTN;const hint=Object.assign({},agents[HUMAN]&&agents[HUMAN]!==humanAgent&&agents[HUMAN].hint||{},humanAgent.hint||{});
  const a=args.map(x=>x===HUMAN?"__me":x);UI.busy=true;render();
  return new Promise(res=>{const t=setTimeout(()=>{NET_ACTW.delete(id);UI.busy=false;render();res(false);},90000);NET_ACTW.set(id,{res,t});netSend("act",{id,name,args:netEnc(a),hint:netEnc(hint)});});}
NET_H.actDone=d=>{const w=NET_ACTW.get(d.id);if(!w)return;NET_ACTW.delete(d.id);clearTimeout(w.t);UI.busy=false;if(!d.ok&&typeof cancelDragLanding==="function")cancelDragLanding();if(d.err)log(d.err,"sys");render();w.res(!!d.ok);};
/* the host plays them for seat 1, one at a time */
NET_H.act=d=>{NET.acts=NET.acts.then(()=>netRunAct(d)).catch(e=>netWarn("act",e));};
async function netRunAct(d){let ok=false,err=null;
  try{if(!G||G.over)err="เกมจบแล้ว";else if(G.active!==AI)err="ยังไม่ใช่ตาของ"+(NET.peerName||"อีกฝ่าย");else if(UI.busy&&d.name!=="endTurn")err="รอสักครู่ เกมกำลังทำงาน";
    else{const args=netDecRes(netDec(d.args),G).map(x=>x==="__me"?AI:x);const hint=netDecRes(netDec(d.hint||{}),G);
      netAgent.hint=hint||{};UI.busy=true;
      try{if(d.name==="ab"){const ab=ABILS[args[0]],obj=netObj(args[1]);if(ab&&obj&&abilsFor(AI,obj).some(o=>o.i===+args[0])&&!ab.why(AI,obj)){await abFire(AI,obj,ab);await runTriggers();ok=true;}else err=ab&&obj?ab.why(AI,obj):"ใช้ไม่ได้";}
        else if(NET_ACTS.includes(d.name)){const r=await window[d.name](...args);ok=r!==false;}}
      finally{UI.busy=false;netAgent.hint={};}}}
  catch(e){netWarn("run "+d.name,e);err="เกิดข้อผิดพลาด";}
  render();netPush();netSend("actDone",{id:d.id,ok,err});}
function netObj(uid){netIndex();return NET_IDX.get(typeof uid==="object"&&uid?uid.uid:uid)||null;}
/* abilities: the friend's ability buttons send the ability number and the card */
{const _oa=onAct;onAct=async function(a){if(netGuest()){let s=String(a);
    if(s.startsWith("xab:")){const q=s.split(":");netAct("ab",[+q[1],q[2]]);return;}
    if(s.startsWith("ab:")&&!UI.mode){const uid=UI.selected;UI.selected=null;netAct("ab",[+s.slice(3),uid]);return;}
    if(s==="new"){netBackToRoom();return;}}
  if(netHost()&&String(a)==="new"){netBackToRoom();return;}
  return _oa.apply(this,arguments);};}

/* ---- the host does not run the bot; the friend does not run the rules ---- */
{const _ra=runAI;runAI=async function(){if(NET.on)return;return _ra.apply(this,arguments);};}
{const _sv=save;save=function(){if(NET.on)return;return _sv.apply(this,arguments);};}
{const _sp=speak;speak=function(t){if(NET.on&&!NET.chatSay)return;return _sp.apply(this,arguments);};}
{const _r=render;render=function(){const r=_r.apply(this,arguments);if(netHost())netPush();return r;};}

/* ---- what the host's screen shows that the friend should see too ---- */
function netFx(fn,args){if(netHost()&&NET.inGame)netSend("fx",{fn,args:netEnc(args)});}
NET_H.fx=d=>{const a=netDec(d.args)||[];try{
  if(d.fn==="reveal")reveal(a[0],Object.assign({},a[1]||{},{auto:5000}));
  else if(d.fn==="banner")showBanner(a[0],a[1],a[2]===0||a[2]===1?1-a[2]:a[2]);
  else if(d.fn==="zp")zpShow(a[0],a[1],a[2],a[3],a[4]===0||a[4]===1?1-a[4]:null);
  else if(d.fn==="look")lookShow(a[3]===0||a[3]===1?1-a[3]:HUMAN,a[0],a[1],a[2],true);
  else if(d.fn==="hand")handShow(a[0]===0||a[0]===1?1-a[0]:a[0],a[1],Object.assign({},a[2]||{},{played:false}));
  else if(d.fn==="say")netChatIn(a[0]);}catch(e){netWarn("fx",e);}};
{const _sb=showBanner;showBanner=function(big,small,who){netFx("banner",[big,small,who]);return _sb.apply(this,arguments);};}
{const _zp=zpShow;zpShow=function(k,t,c,s,by){if(by==null&&G&&G.players)by=seenBy();netFx("zp",[k,t,c,s,by]);return _zp.call(this,k,t,c,s,by);};}
{const _hs=handShow;handShow=function(p,cards,o){netFx("hand",[p,cards,o||{}]);return _hs.apply(this,arguments);};}
/* a look at the deck: the friend's own looks (seat 1) go only to the friend */
{const _ls=lookShow;lookShow=async function(p,title,cards,marks,always){
  if(netHost()&&cards&&cards.length){const toFriend=always||(p===AI?!marks:!!marks);if(toFriend)netFx("look",[title,cards,marks||null,p]);if(p===AI&&!marks&&!always)return;}
  return _ls.apply(this,arguments);};}
/* the host's own Magic and summons pop up on the friend's screen, as the bot's do on the host's */
{const _sc=showCast;showCast=async function(p,inst){if(p===HUMAN&&netHost())netFx("reveal",[inst,{title:`${PN(HUMAN)}ใช้ ${C(inst).subtype==="React"?"React":"Magic"}!`,owner:1}]);return _sc.apply(this,arguments);};}
{const _su=summonCore;summonCore=async function(p,uid){const inst=p===HUMAN&&netHost()?G.players[HUMAN].hand.find(i=>i.uid===uid):null;const r=await _su.apply(this,arguments);
  if(r&&inst)netFx("reveal",[inst,{title:`${PN(HUMAN)}อัญเชิญ!`,owner:1,unit:true}]);return r;};}

/* ---- chat, emoji and voice go to the other player ---- */
{const _ms=meSay;meSay=function(t){const r=_ms.apply(this,arguments);if(NET.on&&NET.inGame)netSend("chat",{t:String(t).slice(0,60)});return r;};}
NET_H.chat=d=>netChatIn(d.t);
function netChatIn(t){if(!t)return;if(/^🔊 /.test(t)&&VS.mute)return;NET.chatSay=true;try{speak(t);}finally{NET.chatSay=false;}}
{const _vs=voiceSend;voiceSend=function(id){const ok=_vs.apply(this,arguments);if(ok&&NET.on&&NET.inGame)netSend("voice",{id});return ok;};}
NET_H.voice=d=>{if(VS.mute||!VOICE_LBL[d.id])return;NET.chatSay=true;try{voiceIn(d.id);}finally{NET.chatSay=false;}};

/* ================= rooms: create with a 6-digit code, the friend joins, both pick a deck and get ready ================= */
NET.room=null;   /* {me:{name,ava,deckId,ready}, peer:{name,ava,deck,ready}} */
const netName=()=>{try{return playName();}catch(e){return "ผู้เล่น";}};
const netAva=()=>{try{const a=profAvatar();return a&&a.length<60000?a:"";}catch(e){return "";}};
function netDecks(){return allDecks().filter(d=>!deckProblems(d).length);}
function netMyDeck(){const id=NET.room&&NET.room.me.deckId;return netDecks().find(d=>d.id===id)||netDecks().find(d=>d.id===lobbyState().mine)||netDecks()[0]||null;}
const netDeckOut=d=>d?{name:d.name||d.label||d.id,main:d.main,life:d.life,arts:Array.isArray(d.arts)?d.arts.slice(0,60):[],face:d.face||(d.main.find(([p])=>CARDS[p]&&CARDS[p].ex==="Only #1")||d.main[0]||[""])[0]}:null;
function netReset(){try{if(NET.tr)NET.tr.close();}catch(e){}
  Object.assign(NET,{on:false,role:null,code:null,tr:null,peer:null,peerName:"",peerAva:"",seq:0,rseq:0,hold:new Map(),pend:new Map(),inGame:false,stateN:0,gaveOver:false,room:null,ep:null,pep:null,stateOn:false});
  agents[AI]=aiAgent;try{sessionStorage.removeItem("botcg-netroom");}catch(e){}}
function trP2P(code){
  const roomTopic = "botcg/v2/room/" + code;
  const bcKey = "botcg-room-" + code;
  let ch = null;
  try { ch = new BroadcastChannel(bcKey); } catch(e){}

  let me = typeof netTabId === "function" ? netTabId() : ("tc_" + Math.random().toString(36).substring(2, 9));
  let onM = null, onS = null, closed = false;

  const handleMsg = m => {
    if(!m || closed) return;
    if(m.from === me) return;
    if(m.to && m.to !== me && m.to !== ("tc2-" + code) && m.to !== "all") return;
    if(m.kind === "__state"){
      if(onS) onS(m.v);
      return;
    }
    if(onM) onM(m);
  };

  if(ch){
    ch.onmessage = e => { handleMsg(e.data); };
  }

  const mqttHandler = data => {
    handleMsg(data);
  };

  if(typeof TC_NET !== "undefined"){
    TC_NET.roomListeners = TC_NET.roomListeners || new Map();
    TC_NET.roomListeners.set(code, mqttHandler);
    if(TC_NET.connected && TC_NET.subscribe) TC_NET.subscribe(roomTopic);
  }

  const trObj = {
    get me(){ return me; },
    set me(v){ me = v; },

    async open(asHost){
      if(typeof TC_NET !== "undefined"){
        if(!TC_NET.client) TC_NET.init();
        if(TC_NET.client && !TC_NET.connected) TC_NET.connect();
        let waited = 0;
        while(!TC_NET.connected && waited < 2500){
          await new Promise(r => setTimeout(r, 100));
          waited += 100;
        }
        if(TC_NET.subscribe) TC_NET.subscribe(roomTopic);
      }

      if(asHost){
        me = "tc2-" + code;
        const hostProbe = m => {
          if(!m || closed) return;
          if(m.kind === "__probe"){
            const reply = {
              kind: "__room",
              from: me,
              to: m.from || "all",
              host: me,
              open: (!NET.peer || NET.peer === m.from)
            };
            if(ch) try { ch.postMessage(reply); } catch(e){}
            if(typeof TC_NET !== "undefined" && TC_NET.publish){
              TC_NET.publish(roomTopic, reply);
            }
          }
        };

        const prevH = (typeof TC_NET !== "undefined" && TC_NET.roomListeners) ? TC_NET.roomListeners.get(code) : null;
        if(typeof TC_NET !== "undefined" && TC_NET.roomListeners){
          TC_NET.roomListeners.set(code, d => {
            hostProbe(d);
            if(prevH) prevH(d);
          });
        }
        if(ch){
          ch.addEventListener("message", e => { hostProbe(e.data); });
        }

        if(typeof TC_NET !== "undefined" && TC_NET.publish){
          TC_NET.publish(roomTopic, { kind: "__room_alive", from: me, host: me, code: code, open: true });
        }
        return true;
      } else {
        return new Promise(resolve => {
          let done = false;
          const finish = host => {
            if(!done){
              done = true;
              resolve(host);
            }
          };

          if(ch){
            const f = e => {
              const m = e.data;
              if(m && m.kind === "__room" && (m.to === me || m.to === "all" || !m.to)){
                ch.removeEventListener("message", f);
                finish(m.open ? (m.host || "tc2-" + code) : false);
              }
            };
            ch.addEventListener("message", f);
          }

          const guestProbeH = data => {
            if(!data || closed) return;
            if(data.kind === "__room" && (data.to === me || data.to === "all" || !data.to)){
              finish(data.open ? (data.host || "tc2-" + code) : false);
            }
          };
          const curH = (typeof TC_NET !== "undefined" && TC_NET.roomListeners) ? TC_NET.roomListeners.get(code) : null;
          if(typeof TC_NET !== "undefined" && TC_NET.roomListeners){
            TC_NET.roomListeners.set(code, d => {
              guestProbeH(d);
              if(curH) curH(d);
            });
          }

          const sendProbe = () => {
            if(done || closed) return;
            const pkt = { kind: "__probe", from: me, to: "tc2-" + code, t: Date.now() };
            if(ch) try { ch.postMessage(pkt); } catch(e){}
            if(typeof TC_NET !== "undefined" && TC_NET.publish){
              TC_NET.publish(roomTopic, pkt);
            }
          };

          sendProbe();
          const timer = setInterval(()=>{
            if(done || closed){
              clearInterval(timer);
              return;
            }
            sendProbe();
          }, 600);

          setTimeout(()=>{
            clearInterval(timer);
            if(!done) finish(null);
          }, 6000);
        });
      }
    },

    accept(uid){},

    send(to, m){
      if(closed) return;
      const pkt = Object.assign({}, m, { from: me, to: to || "all", t: Date.now() });
      if(ch) try { ch.postMessage(pkt); } catch(e){}
      if(typeof TC_NET !== "undefined" && TC_NET.publish){
        TC_NET.publish(roomTopic, pkt);
      }
    },

    onMsg(f){ onM = f; },

    setState(to, v){
      if(closed) return;
      const pkt = { kind: "__state", from: me, to: to || "all", v, t: Date.now() };
      if(ch) try { ch.postMessage(pkt); } catch(e){}
      if(typeof TC_NET !== "undefined" && TC_NET.publish){
        TC_NET.publish(roomTopic, pkt);
      }
    },

    onState(f){ onS = f; },

    closeQuiet(){
      closed = true;
      try { if(ch) ch.close(); } catch(e){}
      if(typeof TC_NET !== "undefined"){
        if(TC_NET.roomListeners) TC_NET.roomListeners.delete(code);
        if(TC_NET.unsubscribe) TC_NET.unsubscribe(roomTopic);
      }
    },

    close(){
      closed = true;
      try { if(ch) ch.close(); } catch(e){}
      if(typeof TC_NET !== "undefined"){
        if(TC_NET.roomListeners) TC_NET.roomListeners.delete(code);
        if(TC_NET.unsubscribe) TC_NET.unsubscribe(roomTopic);
      }
    }
  };

  return trObj;
}
async function netTransport(code){return trP2P(code);}
async function netCreate(){if(!netAvail())return;netReset();NET.room={me:{name:netName(),ava:netAva(),deckId:(netMyDeck()||{}).id,ready:false},peer:null,err:""};NET.role="host";netPaint();
  let last=null;NET.ep=netEp();
  for(let k=0;k<6&&!NET.code;k++){const code=String(Math.floor(100000+Math.random()*900000));let tr=null;
    try{tr=await netTransport(code);if(await tr.open(true)){if(!NET.room||NET.role!=="host"){NET.role="host";NET.code=code;NET.tr=tr;netReset();return;}NET.tr=tr;NET.code=code;NET.me=tr.me;tr.onMsg(netRecv);break;}}catch(e){netWarn("create",e);last=e;}
    try{tr&&tr.close&&NET.tr!==tr&&tr.closeQuiet&&tr.closeQuiet();}catch(e){}}
  if(!NET.room)return;if(!NET.code&&last)NET.room.err=netErrText(last);
  if(!NET.code&&!NET.room.err)NET.room.err="สร้างห้องไม่สำเร็จ ลองใหม่อีกครั้ง";
  try{sessionStorage.setItem("botcg-netroom",JSON.stringify({code:NET.code,role:"host"}));}catch(e){}netPaint();}
async function netJoin(code){code=String(code||"").replace(/\D/g,"");if(code.length!==6){NET.room={me:{},peer:null,err:"รหัสห้องมี 6 หลัก"};netPaint();return;}
  netReset();NET.room={me:{name:netName(),ava:netAva(),deckId:(netMyDeck()||{}).id,ready:false},peer:null,err:"",joining:true};NET.role="guest";netPaint();
  try{const tr=await netTransport(code);const host=await tr.open(false);
    if(!NET.room||NET.role!=="guest"){try{tr.close();}catch(e){}return;}
    if(!host){tr.close();NET.room.err=host===false?"ห้องนี้มีผู้เล่นครบแล้ว":"ไม่พบห้องนี้ (รหัสผิด หรือเจ้าของห้องปิดไปแล้ว)";NET.room.joining=false;NET.role=null;netPaint();return;}
    NET.tr=tr;NET.code=code;NET.me=tr.me;NET.peer=host;NET.ep=netEp();NET.pep=null;NET.stateOn=true;tr.onMsg(netRecv);try{tr.onState(netApplyState);}catch(e){}
    try{sessionStorage.setItem("botcg-netroom",JSON.stringify({code,role:"guest"}));}catch(e){}
    netSend("join",{name:NET.room.me.name,ava:NET.room.me.ava,deck:netDeckOut(netMyDeck()),ready:false});
    setTimeout(()=>{if(NET.room&&NET.room.joining&&!NET.room.peer){NET.room.err="เจ้าของห้องไม่ตอบ ลองใหม่อีกครั้ง";NET.room.joining=false;netPaint();}},12000);}
  catch(e){netWarn("join",e);if(!NET.room)return;NET.room.err=netErrText(e);NET.room.joining=false;netPaint();}}
const netErrText=e=>{const c=String(e&&(e.code||e.message)||e);return /permission/.test(c)?"เซิร์ฟเวอร์ไม่อนุญาต — ตรวจ Firestore Rules (ดู ตั้งค่าออนไลน์.md)":/network|unavailable|offline/.test(c)?"ต่ออินเทอร์เน็ตไม่ได้":"เกิดข้อผิดพลาด ("+c.slice(0,60)+")";};
/* host: a friend asks to come in (or comes back after a reload) */
async function netOnJoin(m){if(NET.role!=="host"||!NET.tr)return;let d={};try{d=JSON.parse(m.d||"{}");}catch(e){}
  if(NET.peer&&NET.peer!==m.from){NET.tr.send(m.from,{kind:"full"});return;}
  const again=NET.peer===m.from;if(again&&NET.inGame&&G&&G.over){NET.tr.send(m.from,{kind:"full",d:JSON.stringify({over:1})});return;}NET.peer=m.from;NET.pep=m.ep;NET.ep=netEp();NET.rseq=m.seq||0;NET.seq=0;NET.hold=new Map();NET.lastPeer=Date.now();
  if(!again)try{await NET.tr.accept(m.from);}catch(e){netWarn("accept",e);}
  NET.room.peer={name:String(d.name||"เพื่อน").slice(0,20),ava:d.ava||"",deck:d.deck||null,ready:!!d.ready};NET.peerName=NET.room.peer.name;NET.peerAva=NET.room.peer.ava;
  netSendRoom();if(NET.inGame){netSend("start",netStartInfo());NET.stateN=0;NET.stateSig="";netPush();}netPaint();}
function netSendRoom(){if(NET.role!=="host"||!NET.room)return;const r=NET.room;
  netSend("room",{host:{name:r.me.name,ava:r.me.ava,deck:netDeckOut(netMyDeck()),ready:r.me.ready},guest:r.peer?{deck:r.peer.deck,ready:r.peer.ready}:null,code:NET.code});}
NET_H.full=()=>{const err="ห้องนี้มีผู้เล่นครบแล้ว";netReset();NET.room={me:{},peer:null,err};netPaint();};
NET_H.room=d=>{if(NET.role!=="guest"||!NET.room)return;NET.room.joining=false;if(!NET.stateOn&&NET.tr){NET.stateOn=true;NET.tr.onState(netApplyState);}NET.room.peer={name:d.host.name,ava:d.host.ava,deck:d.host.deck,ready:d.host.ready};
  NET.peerName=d.host.name;NET.peerAva=d.host.ava;if(PG.kind==="room"&&!NET.inGame)renderPage();};
NET_H.ready=d=>{if(NET.role!=="host"||!NET.room||!NET.room.peer)return;NET.room.peer.deck=d.deck;NET.room.peer.ready=!!d.ready;netSendRoom();if(PG.kind==="room")renderPage();};
function netSetReady(on){if(!NET.room)return;NET.room.me.ready=on;if(NET.role==="host")netSendRoom();else netSend("ready",{deck:netDeckOut(netMyDeck()),ready:on});netPaint();}
function netSetDeck(id){if(!NET.room)return;NET.room.me.deckId=id;NET.room.me.ready=false;if(NET.role==="host")netSendRoom();else netSend("ready",{deck:netDeckOut(netMyDeck()),ready:false});netPaint();}
function netLeave(){if(NET.peer)netSend("leave",{});const tr=NET.tr;setTimeout(()=>{try{tr&&tr.close();}catch(e){}},400);NET.tr=null;netReset();showHome();}
NET_H.leave=()=>{const name=NET.peerName||"อีกฝ่าย";
  if(NET.inGame&&G&&!G.over){if(netHost()){endGame(HUMAN,`${name}ออกจากเกม`);}else{G.over={winner:HUMAN,why:`${name}ออกจากเกม`};NET.gaveOver=true;try{recordMatch(HUMAN,G.over.why);}catch(e){}showGameOver();}}
  if(NET.role==="host"&&!NET.inGame){NET.peer=null;NET.room.peer=null;NET.room.me.ready=false;if(PG.kind==="room")renderPage();zwToast(`${name} ออกจากห้องแล้ว`);}
  else if(NET.role==="guest"&&!NET.inGame){modalAsk("ออกจากห้อง",`<p>${esc(name)} ปิดห้องแล้ว</p>`,[["ตกลง",true,"primary"]]);const inG=NET.inGame;netReset();if(!inG)showHome();}};

/* ---- starting the match ---- */
function netStartInfo(){return {host:{name:NET.room.me.name,ava:NET.room.me.ava,deck:netDeckOut(netMyDeck())},guest:NET.room.peer};}
async function netStart(){const r=NET.room;if(NET.role!=="host"||!r||!r.peer||!r.me.ready||!r.peer.ready)return;
  const dm=netMyDeck(),dc=r.peer.deck;if(!dm||!dc)return;
  if(typeof mqStop === "function") try{mqStop();}catch(e){}
  if(typeof MQ !== "undefined"){ MQ.bar = false; MQ.on = false; MQ.found = null; }
  if(typeof MQ2 !== "undefined"){ clearInterval(MQ2.waitT); MQ2.pairing = null; }
  if(typeof TC_NET !== "undefined" && TC_NET.matchQueue){ TC_NET.matchQueue.on = false; TC_NET.matchQueue = null; }
  NET.on=true;NET.inGame=true;NET.gaveOver=false;NET.stateN=0;NET.stateSig="";agents[AI]=netAgent;
  netSend("start",netStartInfo());
  await startMatch({id:"net-me",name:dm.name,main:dm.main,life:dm.life,face:dm.face,arts:dm.arts},{id:"net-peer",name:dc.name,main:dc.main,life:dc.life,face:dc.face,arts:dc.arts});}
/* the friend: the same countdown, then the host's board */
NET_H.start=async d=>{if(NET.role!=="guest")return;
  if(typeof mqStop === "function") try{mqStop();}catch(e){}
  if(typeof MQ !== "undefined"){ MQ.bar = false; MQ.on = false; MQ.found = null; }
  if(typeof MQ2 !== "undefined"){ clearInterval(MQ2.waitT); MQ2.pairing = null; }
  if(typeof TC_NET !== "undefined" && TC_NET.matchQueue){ TC_NET.matchQueue.on = false; TC_NET.matchQueue = null; }
  NET.on=true;NET.inGame=true;NET.gaveOver=false;NET.stateN=0;
  G=null;NET.waitFresh=false;
  const me=NET.room.me,peer=d.host;hideScreens();const t=$("table");if(t)t.hidden=false;const cd=$("countdown");cd.hidden=false;
  const decks=[d.guest&&d.guest.deck,peer.deck].filter(Boolean),prints=[...new Set(decks.flatMap(x=>[...x.main.map(y=>y[0]),...x.life]))];
  cd.innerHTML=`<div class="cd-box"><div class="cd-vs"><span class="cd-pl"><i class="cd-ava me">${me.ava?`<img src="${me.ava}" alt="">`:""}</i>${esc(me.name)}</span><b>VS</b><span class="cd-pl"><i class="cd-ava">${peer.ava?`<img src="${peer.ava}" alt="">`:""}</i>${esc(peer.name)}</span></div><p>กำลังโหลดการ์ดและเสียง</p><div class="cd-bar"><i id="cdBar" style="width:30%"></i></div></div>`;
  try{await packsFor(prints);}catch(e){}const b=$("cdBar");if(b)b.style.width="100%";
  netShowTable();};
function netShowTable(){const cd=$("countdown");if(cd){cd.hidden=true;cd.innerHTML="";}hideScreens();const t=$("table");if(t)t.hidden=false;}
/* after the match: both go back to the room for another */
function netBackToRoom(){const g=$("gameover");if(g){g.hidden=true;g.innerHTML="";}
  NET.on=false;NET.inGame=false;NET.gaveOver=false;agents[AI]=aiAgent;if(NET.room){NET.room.me.ready=false;if(NET.room.peer&&NET.role==="host")NET.room.peer.ready=false;}
  if(NET.role==="host")netSendRoom();else if(NET.peer)netSend("ready",{deck:netDeckOut(netMyDeck()),ready:false});$("table").hidden=true;showPage("room");}
document.addEventListener("click",e=>{const b=e.target.closest("#gameover [data-go]");if(!b||!NET.code)return;const v=b.dataset.go;
  if(v==="again"){e.stopImmediatePropagation();e.preventDefault();netBackToRoom();}else if(v==="lobby"){e.stopImmediatePropagation();e.preventDefault();const g=$("gameover");g.hidden=true;g.innerHTML="";netLeave();}},true);

/* ---- the room page ---- */
function netRoomHTML(){
  const activeUser = tcGetActiveUser();
  if(!ONL.user && activeUser){
    tcSyncOnlUser(activeUser);
  }
  const r=NET.room;
  if(!netAvail())return `<div class="pg-panel nr-off"><p><b>เล่นกับเพื่อนได้บนเว็บของเกม</b>เปิดเว็บแล้วล็อกอิน จะสร้างห้องหรือเข้าห้องเพื่อนได้ที่นี่</p></div>`;
  if(!NET_DEV&&!ONL.user&&!activeUser)return `<div class="pg-panel nr-off"><p><b>ล็อกอินก่อน</b>ล็อกอินแล้วกลับมาหน้านี้อีกครั้ง</p></div>`;
  if(!r||(!NET.code&&!r.joining)){const err=r&&r.err?`<p class="nr-err">${esc(r.err)}</p>`:"";
    return `<div class="nr-two"><div class="pg-panel nr-box"><span class="db-plate">สร้างห้อง</span><p>ได้รหัส 6 หลัก ส่งให้เพื่อนกรอกเพื่อเข้าห้อง</p><button type="button" class="db-btn save nr-big" data-nr="create">+ สร้างห้องใหม่</button></div>
      <div class="pg-panel nr-box"><span class="db-plate">เข้าห้องเพื่อน</span><p>กรอกรหัสห้องที่เพื่อนส่งมา</p><form class="nr-join" data-nr-form="1" autocomplete="off"><input id="nrCode" inputmode="numeric" maxlength="6" placeholder="รหัส 6 หลัก" aria-label="รหัสห้อง"><button type="submit" class="db-btn go">เข้าห้อง</button></form></div></div>${err}`;}
  if(!NET.code||(NET.role==="guest"&&!r.peer))return `<div class="pg-panel nr-box"><p class="pg-empty">${NET.role==="guest"?"กำลังเข้าห้อง…":"กำลังสร้างห้อง…"}</p>${r.err?`<p class="nr-err">${esc(r.err)}</p>`:""}<button type="button" class="db-btn no" data-nr="leave">ยกเลิก</button></div>`;
  const ds=netDecks(),my=netMyDeck(),host=NET.role==="host";
  const seat=(who,me)=>{if(!who)return `<div class="nr-seat empty"><i class="nr-ava"></i><b>รอเพื่อนเข้าห้อง…</b><small>ส่งรหัส ${esc(NET.code)} ให้เพื่อน</small></div>`;
    const dk=me?netDeckOut(my):who.deck;return `<div class="nr-seat${who.ready?" ok":""}"><i class="nr-ava">${who.ava?`<img src="${who.ava}" alt="">`:""}</i><b>${esc(who.name)}${me?" (เรา)":""}</b><small>${dk?"เลือกเด็คแล้ว":"ยังไม่เลือกเด็ค"}</small><span class="nr-rd">${who.ready?"✓ พร้อม":"ยังไม่พร้อม"}</span></div>`;};
  const canStart=host&&r.peer&&r.peer.ready&&r.me.ready;
  return `<div class="pg-panel nr-room"><span class="db-plate">ห้อง <b>${esc(NET.code)}</b></span>
    <div class="nr-code" aria-label="รหัสห้อง">${esc(NET.code)}<button type="button" class="db-btn" data-nr="copy">คัดลอกรหัส</button></div>
    <div class="nr-seats">${seat(host?r.me:r.peer,host)}<b class="nr-vs">VS</b>${seat(host?r.peer:r.me,!host)}</div>
    <div class="nr-deck">${my?`<img src="${IMG(pkFace(my))}" alt=""><div><small>เด็คของเรา</small><b>${esc(my.name||my.label||my.id)}</b></div>${pkTiles(my,true)}`:"<div>ยังไม่มีเด็คที่พร้อมเล่น</div>"}<button type="button" class="db-btn" data-nr="pick">เปลี่ยนเด็ค</button></div>
    <div class="nr-acts"><button type="button" class="db-btn no" data-nr="leave">ออกจากห้อง</button>
      <button type="button" class="db-btn ${r.me.ready?"":"go"}" data-nr="ready">${r.me.ready?"ยกเลิกพร้อม":"พร้อม"}</button>
      ${host?`<button type="button" class="db-btn save" data-nr="start"${canStart?"":" disabled"}>เริ่มเกม</button>`:`<span class="nr-wait">${r.peer&&r.peer.ready&&r.me.ready?"รอเจ้าของห้องกดเริ่ม…":""}</span>`}</div>
    ${r.err?`<p class="nr-err">${esc(r.err)}</p>`:""}</div>`;}
{const _rp=renderPage;renderPage=function(full){if(PG.kind==="room"){if(full||!document.querySelector("#page .nr-page"))$("page").innerHTML=`<div class="pg-sheet nr-page"><header class="pg-head"><button type="button" class="db-btn" data-nr="home">← หน้าแรก</button><h2 class="db-title"><span>เล่นกับเพื่อน</span></h2><div class="pg-tools" id="pgTools"></div></header><section class="pg-body" id="pgBody"></section><div id="pgOv"></div></div>`;
    $("pgBody").innerHTML=netRoomHTML();return;}return _rp.apply(this,arguments);};}
document.addEventListener("click",e=>{const b=e.target.closest('#home [data-home="room"]');if(!b)return;e.stopImmediatePropagation();e.preventDefault();showPage("room");},true);
document.addEventListener("click",e=>{const b=e.target.closest("#page [data-nr]");if(!b||PG.kind!=="room")return;const a=b.dataset.nr;e.preventDefault();e.stopImmediatePropagation();
  if(a==="create")netCreate();else if(a==="leave")netLeave();else if(a==="ready")netSetReady(!NET.room.me.ready);else if(a==="start")netStart();else if(a==="pick")showPick("room");
  else if(a==="home"){if(NET.code){modalAsk("ออกจากห้อง?","<p>กลับหน้าแรกจะออกจากห้องนี้</p>",[["อยู่ต่อ",false],["ออก",true,"primary"]]).then(v=>{if(v)netLeave();});}else showHome();}
  else if(a==="copy"){try{navigator.clipboard.writeText(NET.code);zwToast("คัดลอกรหัส "+NET.code+" แล้ว");}catch(_){}}},true);
document.addEventListener("submit",e=>{const f=e.target.closest("#page [data-nr-form]");if(!f)return;e.preventDefault();netJoin($("nrCode").value);},true);
document.addEventListener("change",e=>{const s=e.target.closest("#page [data-nr-deck]");if(!s)return;netSetDeck(s.value);});

/* ---- keeping in touch: a ping every 15 s; 45 s of silence in a match shows a notice ---- */
setInterval(()=>{if(NET.tr&&NET.peer)netSend("ping",null);
  if(NET.inGame&&NET.lastPeer&&Date.now()-NET.lastPeer>75000&&!NET.lostShown&&G&&!G.over){NET.lostShown=true;
    modalAsk("การเชื่อมต่อหลุด",`<p>ไม่ได้ข่าวจาก ${esc(NET.peerName||"อีกฝ่าย")} มาสักพักแล้ว</p><p>รอให้กลับมา หรือจบเกม (นับว่าเราชนะ)</p>`,[["รอต่อ",false],["จบเกม",true,"primary"]]).then(v=>{NET.lostShown=false;NET.lastPeer=Date.now();if(!v&&netGuest())netSend("resync",null);
      if(v){const why=`${NET.peerName||"อีกฝ่าย"}หลุดจากเกม`;if(netHost()&&G&&!G.over)endGame(HUMAN,why);else if(G&&!G.over){G.over={winner:HUMAN,why};NET.gaveOver=true;try{recordMatch(HUMAN,why);}catch(e){}showGameOver();}}});}},15000);
NET_H.ping=()=>{};
/* ---- a turn lasts at most 2½ minutes; the host ends a turn left waiting ---- */
const NET_TURN=150000;let NET_TT={key:"",t:0,warned:false};
setInterval(()=>{if(!netHost()||!NET.inGame||!G||G.over||!G.players)return;const key=G.turnNo+"/"+G.active;
  if(key!==NET_TT.key){NET_TT={key,t:Date.now(),warned:false};return;}
  if(NET.pend.size||!(G.phase==="main"||G.phase==="battle"))return;const el=Date.now()-NET_TT.t;
  if(el>NET_TURN-30000&&!NET_TT.warned){NET_TT.warned=true;showBanner("เหลือ 30 วินาที","เทิร์นนี้หมดเวลาแล้วจะจบเทิร์นให้",G.active);}
  if(el>NET_TURN&&!UI.busy){NET_TT.t=Date.now()+1e9;log(`${PN(G.active)}หมดเวลา — จบเทิร์น`,"sys");endTurn();}},2000);
/* the chip in the corner names the friend */
{const _ra=renderAI;renderAI=function(){_ra.apply(this,arguments);const ch=$("aiChip");if(ch&&NET.on&&NET.peerName)ch.textContent="ออนไลน์: "+NET.peerName;};}
/* the friend's picture */
{const _ng=newGame;newGame=async function(){const r=_ng.apply(this,arguments);if(netHost()&&G&&G.players){G.players[AI].avatar=NET.peerAva||"";}return r;};}

/* ---- online, windows that only show something close by themselves (as with "ไปต่ออัตโนมัติ"), so nobody waits on a click ---- */
let NET_AG=null;
function netAutoOn(){if(NET_AG==null){NET_AG=SET.autoGo;SET.autoGo=true;}}
function netAutoOff(){if(NET_AG!=null){SET.autoGo=NET_AG;NET_AG=null;}}
{const _st=netStart;netStart=async function(){netAutoOn();return _st.apply(this,arguments);};}
{const _h=NET_H.start;NET_H.start=async function(){netAutoOn();return _h.apply(this,arguments);};}
{const _b=netBackToRoom;netBackToRoom=function(){netAutoOff();return _b.apply(this,arguments);};}
{const _r=netReset;netReset=function(){netAutoOff();return _r.apply(this,arguments);};}
/* ---- the friend reloads the page during a match: join the same room again; the host sends the board back ---- */
setTimeout(()=>{let s=null;try{s=JSON.parse(sessionStorage.getItem("botcg-netroom")||"null");}catch(e){}
  if(!s||s.role!=="guest"||!s.code||!netAvail())return;let n=0;
  const go=()=>{if(NET.code)return;if(NET_DEV||(ONL.user&&ONL.pulled)){showPage("room");netJoin(s.code);}else if(++n<40)setTimeout(go,1000);};setTimeout(go,1500);},0);
/* v131: while matchmaking runs in the background, room changes repaint the search bar instead of the page the player is looking at */
function netPaint(){if((MQ.bar||NET.match)&&PG.kind!=="room"){mqBarPaint();return;}renderPage();}

/* ================= v123: จับคู่ทันที — a queue of players looking for a match =================
   The newer player claims an older one in the queue, opens a room for both and the match starts by itself.
   Nobody found in 5 minutes: a match against the bot (one of the harder personalities).
   Website: Firestore queue/{uid}; testing on localhost with ?net=bc: a BroadcastChannel. */
const MQ={bar:false,on:false,t0:0,myT:0,deck:null,api:null,un:null,loop:0,claimed:false,found:null,msg:"",lastBeat:0};
const MQ_WAIT=300000,MQ_SEEN=45000;
async function mqFS(){const B="https://www.gstatic.com/firebasejs/10.12.2/";
  const [{getApp},F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-firestore.js")]);const fs=F.getFirestore(getApp()),me=ONL.user.uid,Q=F.collection(fs,"queue"),mine=F.doc(fs,"queue",me);
  return {me,beatMs:20000,scanMs:6000,
    async join(name){await F.setDoc(mine,{uid:me,name,t:F.serverTimestamp(),seen:F.serverTimestamp(),room:null,by:null});},
    async beat(){await F.updateDoc(mine,{seen:F.serverTimestamp()});},
    async myT(){const d=await F.getDoc(mine);return d.exists()&&d.data().t?d.data().t.toMillis():Date.now();},
    async list(){const q=await F.getDocs(F.query(Q,F.where("t",">",F.Timestamp.fromMillis(Date.now()-MQ_WAIT)),F.orderBy("t"),F.limit(30)));const out=[];
      q.forEach(d=>{const x=d.data();out.push({uid:x.uid,name:x.name,t:x.t?x.t.toMillis():0,seen:x.seen?x.seen.toMillis():0,room:x.room});});return out;},
    /* one claim wins: the transaction sets the room only if nobody did yet */
    async claim(uid,code){return await F.runTransaction(fs,async tx=>{const r=F.doc(fs,"queue",uid),d=await tx.get(r);if(!d.exists()||d.data().room)return false;tx.update(r,{room:code,by:me});return true;});},
    watch(f){return F.onSnapshot(mine,d=>{if(d.exists())f(d.data());},e=>netWarn("queue",e));},
    async leave(){try{await F.deleteDoc(mine);}catch(e){}}};}
function mqBC(){const ch=new BroadcastChannel("botcg-queue"),me=netTabId(),t=Date.now(),mine={room:null},peers=new Map();let wf=null,pend=null;
  ch.onmessage=e=>{const m=e.data;if(!m)return;
    if(m.kind==="q"&&m.uid!==me)peers.set(m.uid,m);
    if(m.kind==="gone")peers.delete(m.uid);
    if(m.kind==="claim"&&m.to===me){const ok=!mine.room&&MQ.on;if(ok){mine.room=m.room;mine.by=m.from;}ch.postMessage({kind:ok?"ok":"no",to:m.from,from:me});if(ok&&wf)wf(Object.assign({},mine));}
    if((m.kind==="ok"||m.kind==="no")&&m.to===me&&pend){const p=pend;pend=null;p(m.kind==="ok");}};
  const send=()=>ch.postMessage({kind:"q",uid:me,t,name:MQ.name,seen:Date.now(),room:mine.room});
  return {me,beatMs:2000,scanMs:2500,async join(){send();},async beat(){send();},async myT(){return t;},
    async list(){return [...peers.values()].map(p=>({uid:p.uid,name:p.name,t:p.t,seen:p.seen,room:p.room}));},
    async claim(uid,code){return await new Promise(res=>{pend=res;ch.postMessage({kind:"claim",to:uid,from:me,room:code});setTimeout(()=>{if(pend===res){pend=null;res(false);}},2000);});},
    watch(f){wf=f;return ()=>{wf=null;};},async leave(){try{ch.postMessage({kind:"gone",uid:me});ch.close();}catch(e){}}};}

async function mqStart(deck){if(MQ.on||!netAvail())return;netReset();
  Object.assign(MQ,{bar:true,on:true,t0:Date.now(),deck,claimed:false,found:null,foundAt:0,pendRoom:null,msg:"",name:netName(),lastBeat:Date.now()});showHome();mqBarPaint();
  try{MQ.api=NET_DEV?mqBC():await mqFS();await MQ.api.join(MQ.name);MQ.myT=await MQ.api.myT();
    MQ.un=MQ.api.watch(d=>{if(d.room&&MQ.on&&!MQ.claimed&&!MQ.found){if(MQ_BUSY)MQ.pendRoom=d.room;else mqGuest(d.room);}});}
  catch(e){netWarn("queue",e);MQ.msg=netErrText(e);MQ.on=false;mqBarPaint();return;}
  clearInterval(MQ.loop);MQ.loop=setInterval(mqTick,MQ.api.scanMs);mqTick();}
async function mqStop(){MQ.on=false;clearInterval(MQ.loop);try{MQ.un&&MQ.un();}catch(e){}MQ.un=null;const a=MQ.api;MQ.api=null;if(a)await a.leave();}
let MQ_BUSY=false;
async function mqTick(){if(!MQ.on||MQ_BUSY||MQ.claimed||MQ.found)return;MQ_BUSY=true;
  try{mqBarPaint();
    if(Date.now()-MQ.t0>MQ_WAIT){await mqBot();return;}
    if(Date.now()-MQ.lastBeat>MQ.api.beatMs){MQ.lastBeat=Date.now();MQ.api.beat().catch(()=>{});}
    /* the newer player claims: only look at players who have waited longer than us */
    const L=(await MQ.api.list()).filter(x=>x.uid!==MQ.api.me&&!x.room&&x.seen>Date.now()-MQ_SEEN&&x.t&&x.t<MQ.myT);
    for(const x of L){if(!MQ.on||MQ.pendRoom)break;await netCreate();
      if(!MQ.on||MQ.pendRoom){mqDrop();break;}if(!NET.code){netReset();break;}
      const ok=MQ.api?await MQ.api.claim(x.uid,NET.code).catch(()=>false):false;
      if(ok&&MQ.on){MQ.claimed=true;mqHost(x);break;}
      mqDrop();if(!MQ.on)break;}}
  catch(e){netWarn("tick",e);}finally{MQ_BUSY=false;
    if(MQ.pendRoom){const r=MQ.pendRoom;MQ.pendRoom=null;if(MQ.on&&!MQ.claimed&&!MQ.found)mqGuest(r);}}}
/* we claimed someone: our room waits for them, then starts by itself */
function mqHost(x){MQ.found={name:x.name,role:"host"};MQ.foundAt=Date.now();NET.match=true;NET.room.me.deckId=MQ.deck.id;NET.room.me.ready=true;mqBarPaint();
}
/* someone claimed us: join their room */
async function mqGuest(code){MQ.found={role:"guest",name:""};MQ.foundAt=Date.now();mqBarPaint();await netJoin(code);NET.match=true;mqBarPaint();
}
/* back in the queue with a fresh place in line */
function mqRequeue(){if(!MQ.bar)return;mqDrop();MQ.found=null;MQ.claimed=false;MQ.foundAt=0;
  if(MQ.on&&MQ.api)MQ.api.join(MQ.name).then(async()=>{if(MQ.api)MQ.myT=await MQ.api.myT();}).catch(e=>netWarn("queue",e));mqBarPaint();}
setInterval(()=>{if(MQ.bar&&MQ.on&&MQ.found&&!NET.inGame&&!NET.on&&Date.now()-MQ.foundAt>45000)mqRequeue();},2000);
/* the other player leaves the match room before the game starts: keep looking (no popup) */
{const _h=NET_H.leave;NET_H.leave=function(){if(NET.match&&MQ.bar&&!NET.inGame){mqRequeue();return;}return _h.apply(this,arguments);};}
/* in a match room both sides get ready by themselves and the host starts */
{const _h=NET_H.room;NET_H.room=d=>{_h(d);if(NET.match&&NET.role==="guest"&&NET.room&&!NET.room.me.ready){MQ.found&&(MQ.found.name=NET.peerName);netSetDeck(MQ.deck.id);netSetReady(true);mqBarPaint();}};}
{const _h=NET_H.ready;NET_H.ready=d=>{_h(d);if(NET.match&&NET.role==="host"&&NET.room&&NET.room.peer&&NET.room.peer.ready&&NET.room.me.ready&&!NET.inGame){MQ.found&&(MQ.found.name=NET.peerName);mqStop();netStart();}};}
{const _h=NET_H.start;NET_H.start=async function(d){if(NET.match){mqStop();MQ.bar=false;mqBarPaint();}return _h.apply(this,arguments);};}
{const _s=netStart;netStart=async function(){if(NET.match){MQ.bar=false;mqBarPaint();}return _s.apply(this,arguments);};}
/* 5 minutes and nobody: the bot, at one of its harder personalities */
async function mqBot(){await mqStop();MQ.msg="ไม่พบผู้เล่นใน 5 นาที — เล่นกับบอทแทน";mqBarPaint();
  await new Promise(r=>setTimeout(r,1600));if(!MQ.bar)return;MQ.bar=false;mqBarPaint();window.PERSONA_FORCE=true;try{startMatch(MQ.deck,pkBotDeck());}finally{setTimeout(()=>{window.PERSONA_FORCE=false;},0);}}
/* after a matched game: back to the deck picker for the next search */
{const _b=netBackToRoom;netBackToRoom=function(){if(NET.match){NET.match=false;netLeave();showPick("match");return;}return _b.apply(this,arguments);};}

/* ---- v131: the search runs in the background, shown as a bar at the top; the player can keep using the menus ---- */
function mqBarPaint(){let el=document.getElementById("mqBar");
  const show=MQ.bar&&(!$("countdown")||$("countdown").hidden);
  if(!show){if(el)el.remove();return;}
  if(!el){el=document.createElement("div");el.id="mqBar";el.setAttribute("role","status");document.body.appendChild(el);}
  const t=Math.max(0,Date.now()-MQ.t0),mm=Math.floor(t/60000),ss=Math.floor(t/1000)%60,f=MQ.found;
  const busy=!MQ.msg&&!f,h=`<span class="mqb-ic${busy?" spin":""}" aria-hidden="true">${f?"⚔️":"🔍"}</span>
    <span class="mqb-tx"><b>${MQ.msg?esc(MQ.msg):f?(f.name?`พบคู่แข่ง: ${esc(f.name)}`:"พบคู่แข่งแล้ว! กำลังเข้าห้อง…"):"กำลังหาคู่แข่ง…"}</b>${busy?`<small>${mm}:${String(ss).padStart(2,"0")} · ไม่พบใน 5 นาที จะเล่นกับบอท</small>`:""}</span>
    ${MQ.msg&&!MQ.on&&!/บอท/.test(MQ.msg)?'<button type="button" class="mqb-btn" data-mqb="retry">ลองใหม่</button>':""}
    ${/บอท/.test(MQ.msg)?"":`<button type="button" class="mqb-btn no" data-mqb="cancel">${MQ.msg&&!MQ.on?"ปิด":"ยกเลิก"}</button>`}`;
  if(el.innerHTML!==h)el.innerHTML=h;}
/* drop the room the search opened, without leaving the page the player is on */
function mqDrop(){if(!NET.code||!NET.peer){netReset();return;}if(NET.peer)netSend("leave",{});const tr=NET.tr;setTimeout(()=>{try{tr&&tr.close();}catch(e){}},400);NET.tr=null;netReset();}
setInterval(mqBarPaint,1000);
document.addEventListener("click",e=>{const b=e.target.closest("#mqBar [data-mqb]");if(!b)return;e.preventDefault();e.stopImmediatePropagation();
  if(b.dataset.mqb==="cancel"){mqStop();mqDrop();MQ.bar=false;MQ.found=null;MQ.msg="";mqBarPaint();}else if(b.dataset.mqb==="retry"){const d=MQ.deck;MQ.msg="";MQ.bar=false;mqStart(d);}},true);
/* one game at a time: other matches wait until the search is cancelled */
const mqBusy=()=>{if(!MQ.bar)return false;zwToast("กำลังหาคู่แข่งอยู่ — กดยกเลิกที่แถบด้านบนก่อน");return true;};
{const _p=showPick;showPick=function(){if(mqBusy())return;return _p.apply(this,arguments);};}
{const _p=showPage;showPage=function(k){if(k==="room"&&mqBusy())return;return _p.apply(this,arguments);};}
{const _t=tutStart;tutStart=function(){if(mqBusy())return;return _t.apply(this,arguments);};}
addEventListener("pagehide",()=>{if(MQ.api)MQ.api.leave();});
/* จับคู่ทันที → choose a deck → search */
document.addEventListener("click",e=>{const b=e.target.closest('#home [data-home="match"]');if(!b)return;e.stopImmediatePropagation();e.preventDefault();if(netAvail())showPick("match");},true);
{const _r=netReset;netReset=function(){NET.match=false;return _r.apply(this,arguments);};}
/* the game-over buttons after an online game whose room is already closed */
NET.lastKind=null;
{const _s=netStart;netStart=async function(){NET.lastKind=NET.match?"match":"room";return _s.apply(this,arguments);};}
{const _h=NET_H.start;NET_H.start=async function(){NET.lastKind=NET.match?"match":"room";return _h.apply(this,arguments);};}
{const _sm=startMatch;startMatch=function(){if(!NET.on)NET.lastKind=null;return _sm.apply(this,arguments);};}
document.addEventListener("click",e=>{const b=e.target.closest("#gameover [data-go]");if(!b||NET.code||!NET.lastKind)return;const v=b.dataset.go;if(v!=="again"&&v!=="lobby")return;
  e.stopImmediatePropagation();e.preventDefault();const g=$("gameover");g.hidden=true;g.innerHTML="";$("table").hidden=true;const k=NET.lastKind;NET.lastKind=null;NET.on=false;netAutoOff();
  if(v==="again"&&k==="match")showPick("match");else{showHome();if(v==="again")zwToast("ห้องปิดไปแล้ว");}},true);

/* ================= v122: pick your deck before a match (vs the bot, or in a room) =================
   Two tabs: เด็คของฉัน (first) and เด็คสำเร็จรูป. Against the bot, the bot draws its deck at random from the
   ready-made decks and the decks other players shared. */
const PK={mode:"bot",tab:"mine",sel:null,step:"deck"};
/* v138: online (room, จับคู่ทันที) and hard mode use only the player's own decks / cards they own */
const pkOwnOnly=()=>PK.mode!=="bot"||lobbyState().diff==="hard";
/* v145: online, the ready-made decks SD01–SD06 can be borrowed for free (no cards needed) */
const PK_LOAN=["SD01","SD02","SD03","SD04","SD05","SD06"];
const pkLoan=()=>starterDecks().filter(d=>PK_LOAN.includes(d.id));
const pkIsLoan=d=>!!d&&d.starter!==false&&PK_LOAN.includes(d.id)&&pkLoan().some(x=>x.id===d.id);
const pkMiss=d=>pkOwnOnly()&&!(PK.mode!=="bot"&&pkIsLoan(d))?deckMissing(d):0;
const pkOk=d=>!!d&&!deckProblems(d).length&&!pkMiss(d);
const pkMine=()=>customDecks();
const pkStar=()=>starterDecks().filter(d=>!d.guess);
const pkFace=d=>d.face||(d.main.find(([p])=>CARDS[p]&&CARDS[p].ex==="Only #1")||d.main[0]||[""])[0];
function pkCnt(d){const c={Avatar:0,Magic:0,Construct:0};for(const [p,q] of d.main)if(CARDS[p])c[CARDS[p].type]=(c[CARDS[p].type]||0)+q;return c;}
const pkTiles=(d,big)=>{const c=pkCnt(d),t=(cls,lab,v)=>`<span class="db-cnt ${cls}"><small>${lab}</small><b>${v}</b></span>`;
  return `<div class="pk-stats${big?" big":""}">${t("av","AVATAR",c.Avatar)}${t("mg","MAGIC",c.Magic)}${t("cs","CONSTRUCT",c.Construct)}${t("lf"+(d.life.length===5?" ok":""),"LIFE",d.life.length+"/5")}</div>`;};
function showPick(mode){PK.mode=mode||"bot";PK.tab="mine";PK.step=PK.mode==="bot"?"diff":"deck";
  const cur=PK.mode==="room"&&NET.room?NET.room.me.deckId:lobbyState().mine;PK.sel=cur;
  if(typeof shOn==="function"&&shOn()&&!SH.list)shLoad();showPage("pick");}
function pkDeckHTML(d){const miss=pkMiss(d),probs=deckProblems(d).concat(miss?[`ขาดการ์ด ${miss} ชนิด`]:[]),cols=d.colors||deckColors(d),on=PK.sel===d.id,face=pkFace(d);
  return `<button type="button" class="pk-deck${on?" on":""}${probs.length?" bad":""}" data-pk="${esc(d.id)}" aria-pressed="${on}"${probs.length?' aria-disabled="true"':""}>
    <span class="pk-art">${face&&CARDS[face]?`<img src="${IMG(face)}" alt="" loading="lazy">`:""}<span class="pk-cols">${cols.map(k=>`<i style="background:${COLOR_HEX[k]||"#888"}" title="${esc(k)}"></i>`).join("")}</span>${on?'<span class="pk-tick" aria-hidden="true">✓</span>':""}</span>
    <span class="pk-name">${esc(d.name||d.label||d.id)}</span>
    ${pkTiles(d)}
    <span class="pk-st ${probs.length?"no":"ok"}">${miss?esc(probs[probs.length-1]):probs.length?"ยังไม่ครบ: "+esc(probs[0]):"✓ พร้อมเล่น"}</span></button>`;}
function pkBodyHTML(){if(PK.mode==="bot"&&PK.step==="diff")return pkDiffHTML();const own=PK.mode!=="bot";if(own)PK.tab="mine";const mine=pkMine(),star=pkStar(),L=PK.tab==="mine"?mine:star;
  const sel=allDecks().find(d=>d.id===PK.sel&&pkOk(d))||null,bot=PK.mode==="bot";
  const st=lobbyState(),diff=st.diff==="hard"?"hard":"normal",miss=0;
  const grid=L.length?`<div class="pk-grid">${L.map(pkDeckHTML).join("")}</div>`
    :`<div class="pk-empty"><p>ยังไม่มีเด็คที่จัดเอง</p><button type="button" class="db-btn save" data-pkact="new">+ จัดเด็คใหม่</button>${own?"":'<button type="button" class="db-btn" data-pktab="star">ดูเด็คสำเร็จรูป</button>'}</div>`;
  return `<div class="pk-tabs" role="tablist"><button type="button" role="tab" data-pktab="mine" aria-selected="${PK.tab==="mine"}">เด็คของฉัน <b>${mine.length}</b></button>${own?"":`<button type="button" role="tab" data-pktab="star" aria-selected="${PK.tab==="star"}">เด็คสำเร็จรูป <b>${star.length}</b></button>`}
      ${PK.tab==="mine"&&mine.length?'<button type="button" class="db-btn pk-new" data-pkact="new">+ จัดเด็คใหม่</button>':""}</div>
    ${grid}${own?`<div class="pk-loan"><h3 class="pk-sub">เด็คยืมเล่นฟรี <small>ไม่ต้องมีการ์ด · ใช้ได้ทั้งจับคู่ทันทีและสร้างห้อง</small></h3><div class="pk-grid">${pkLoan().map(pkDeckHTML).join("")}</div></div>`:""}
    <div class="pk-bar">${sel?`<div class="pk-sel"><img src="${IMG(pkFace(sel))}" alt=""><div><small>เด็คที่เลือก</small><b>${esc(sel.name||sel.label||sel.id)}</b></div>${pkTiles(sel,true)}</div>`:`<div class="pk-sel none">เลือกเด็คที่พร้อมเล่น 1 เด็ค</div>`}
      <div class="pk-go">${bot?`<button type="button" class="pk-dchip ${diff}" data-pkact="diff" title="เปลี่ยนความยาก"><small>ความยาก</small><b>${diff==="hard"?"ยาก":"ปกติ"}</b><i>เปลี่ยน</i></button>`:""}
        ${miss?`<p class="lb-miss">เด็คนี้มีการ์ดที่ยังไม่มี ${miss} ชนิด — เลือกโหมดปกติ หรือสุ่มการ์ดเพิ่ม</p>`:""}
        <button type="button" class="db-btn save pk-start" data-pkact="go"${!sel||miss?" disabled":""}>${bot?"เริ่มเกม":PK.mode==="match"?"เริ่มหาคู่":"ใช้เด็คนี้"}</button></div></div>`;}
{const _rp=renderPage;renderPage=function(full){if(PG.kind==="pick"){if(full||!document.querySelector("#page .pk-page"))$("page").innerHTML=`<div class="pg-sheet pk-page"><header class="pg-head"><button type="button" class="db-btn" data-pkact="back">← ${PK.mode==="room"?"กลับห้อง":"หน้าแรก"}</button><h2 class="db-title"><span>${PK.mode==="bot"&&PK.step==="diff"?"เลือกความยาก":"เลือกเด็ค"}</span></h2><div class="pg-tools" id="pgTools"></div></header><section class="pg-body" id="pgBody"></section><div id="pgOv"></div></div>`;
    $("pgBody").innerHTML=pkBodyHTML();return;}return _rp.apply(this,arguments);};}
/* the bot's deck: any ready-made deck, or a deck another player shared */
function pkBotDeck(){const hot=hotDeckPick();if(hot)return hot;const pool=pkStar().slice();
  for(const x of (typeof SH!=="undefined"&&SH.list)||[]){if(typeof ONL!=="undefined"&&ONL.user&&x.uid===ONL.user.uid)continue;
    const d={id:"sh-"+x.id,name:x.name,main:Object.entries(x.main||{}).filter(([p])=>CARDS[p]),life:(x.life||[]).filter(p=>CARDS[p]),face:x.face};if(!deckProblems(d).length)pool.push(d);}
  return pick(pool.length?pool:starterDecks());}
function pkGo(){const d=allDecks().find(x=>x.id===PK.sel);if(!pkOk(d))return;
  if(PK.mode==="room"){showPage("room");netSetDeck(d.id);return;}
  if(PK.mode==="match"){const st=lobbyState();st.mine=d.id;setLobbyState(st);mqStart(d);return;}
  const st=lobbyState();st.mine=d.id;setLobbyState(st);if(st.diff==="hard"&&deckMissing(d))return;
  startMatch(d,pkBotDeck());}
document.addEventListener("click",e=>{if(PG.kind!=="pick"||!$("page")||$("page").hidden)return;const t=e.target.closest("[data-pk],[data-pktab],[data-pkact],[data-pkdiff]");if(!t)return;e.preventDefault();e.stopImmediatePropagation();
  if(t.dataset.pk){const d=allDecks().find(x=>x.id===t.dataset.pk);if(pkOk(d)){PK.sel=d.id;renderPage();}else if(d&&pkMiss(d)&&!deckProblems(d).length){zwToast(`เด็คนี้มีการ์ดที่ยังไม่มี ${pkMiss(d)} ชนิด`);}else if(d){BD.ret="pick";$("page").hidden=true;openBuilder(d.id);}return;}
  if(t.dataset.pktab){PK.tab=t.dataset.pktab;renderPage();return;}
  if(t.dataset.pkdiff){const st=lobbyState();st.diff=t.dataset.pkdiff;setLobbyState(st);PK.step="deck";if(t.dataset.pkdiff==="hard"&&PK.tab==="star"&&!pkStar().some(pkOk))PK.tab="mine";renderPage(true);return;}
  const a=t.dataset.pkact;if(a==="diff"){PK.step="diff";renderPage(true);return;}if(a==="go")pkGo();else if(a==="new"){BD.ret="pick";$("page").hidden=true;openBuilder(null);}else if(a==="back"){if(PK.mode==="room")showPage("room");else if(PK.mode==="bot"&&PK.step==="deck"){PK.step="diff";renderPage(true);}else showHome();}},true);
{const _db=dbBack;dbBack=function(){if(BD.ret==="pick"){BD.ret=null;$("builder").hidden=true;showPage("pick");return;}return _db.apply(this,arguments);};}
/* เล่นกับบอท opens the picker */
document.addEventListener("click",e=>{const b=e.target.closest('#home [data-home="bot"]');if(!b)return;e.stopImmediatePropagation();e.preventDefault();showPick("bot");},true);
/* deck tiles (profile, เด็คลิสต์): the card-type boxes on the right, as on shared decks */
{const _t=mdTile;mdTile=function(d){let h=_t.apply(this,arguments);try{h=h.replace('<article class="md-deck','<article class="md-deck has-st').replace(/<\/article>\s*$/,pkTiles(d,true)+"</article>");}catch(e){}return h;};}

/* v138: เล่นกับบอท starts with the difficulty, then the deck */
function pkDiffHTML(){const cur=lobbyState().diff==="hard"?"hard":"normal";
  return `<div class="pk-dpage"><div class="pk-dgrid">
    <button type="button" class="pk-dcard normal${cur==="normal"?" on":""}" data-pkdiff="normal"><b>ปกติ</b><span>ใช้การ์ดได้ทุกใบ รวมเด็คสำเร็จรูป</span><small>ชนะได้รางวัล 3 ใบ · EXP 100</small></button>
    <button type="button" class="pk-dcard hard${cur==="hard"?" on":""}" data-pkdiff="hard"><b>ยาก</b><span>ใช้ได้เฉพาะการ์ดที่มีในกระเป๋า</span><small>ชนะได้รางวัล 4 ใบ · EXP 100</small></button></div></div>`;}
/* online decks: only the player's own decks, every card owned */
netDecks=function(){return customDecks().filter(d=>!deckProblems(d).length&&!deckMissing(d)).concat(pkLoan().filter(d=>!deckProblems(d).length));};

/* ================= v124: match history (who and the result only), stats from games against people, ranking =================
   History keeps every match but shows only the opponent and win/lose, and it cannot be cleared.
   Stats shown (ชนะ / เล่น / ชนะติดกัน / อัตราชนะ) count only online games against a person; achievements keep their own counts.
   Each player's online stats go to ranks/{uid}; the ranking lists the best win rates (at least 5 games). */
const RK_MIN=5;
const rkPvpNow=()=>typeof NET!=="undefined"&&NET.on&&!!NET.peerName;
{const _rm=recordMatch;recordMatch=function(winner,why){const pvp=rkPvpNow(),opp=G&&G.players&&G.players[AI]?String(G.players[AI].name||""):"";
  _rm.apply(this,arguments);
  try{const h=loadHistory();if(h[0]){h[0]={t:h[0].t,win:!!h[0].win,opp:opp.slice(0,20),pvp};localStorage.setItem(HIST_KEY,JSON.stringify(h.slice(0,300)));}}catch(e){}
  if(pvp)try{const s=loadStats(),v=s.pvp=s.pvp||{plays:0,wins:0,streak:0,best:0};v.plays++;
    if(winner===HUMAN){v.wins++;v.streak++;v.best=Math.max(v.best,v.streak);}else v.streak=0;saveStats(s);rkPush(v);}catch(e){}};}
const rkStats=()=>{const v=loadStats().pvp||{};return {plays:v.plays||0,wins:v.wins||0,streak:v.streak||0,best:v.best||0};};
const rkRate=v=>v.plays?Math.round(v.wins/v.plays*1000)/10:0;
/* profile card: the online numbers */
function pvpStatsHTML(){const v=rkStats();return `<span>ชนะ <b>${v.wins}</b></span><span>เล่น <b>${v.plays}</b></span><span>อัตราชนะ <b>${rkRate(v)}%</b></span><span>ชนะติดกันสูงสุด <b>${v.best}</b></span>`;}

/* ---- history: opponent and result ---- */
historyHTML=function(){const h=loadHistory();
  return `<div class="pg-panel"><span class="db-plate">ประวัติการแข่งขัน <b>${h.length}</b></span>
    ${h.length?`<ol class="hs-list hs-lite">${h.map(x=>`<li class="${x.win?"w":"l"}"><span class="hs-res">${x.win?"ชนะ":"แพ้"}</span><span class="hs-opp">vs <b>${esc(x.opp||"บอท")}</b></span></li>`).join("")}</ol>`
      :'<p class="pg-empty">ยังไม่มีประวัติ — เล่นจบ 1 เกมแล้วผลจะมาแสดงที่นี่</p>'}</div>`;};

/* ---- the server: ranks/{uid} ---- */
async function rkApi(){
  if(window.FB_CONFIG==="mock"){const db=()=>{try{return JSON.parse(localStorage.getItem("mock-fb")||"{}");}catch(e){return {};}},put=d=>localStorage.setItem("mock-fb",JSON.stringify(d));
    return {async push(o){const d=db();d.ranks=d.ranks||{};d.ranks[ONL.user.uid]=Object.assign({},o,{t:Date.now()});put(d);},
      async top(){const d=db();return Object.entries(d.ranks||{}).map(([uid,x])=>Object.assign({uid},x)).sort((a,b)=>b.rate-a.rate||b.wins-a.wins).slice(0,100);}};}
  const B="https://www.gstatic.com/firebasejs/10.12.2/";const [{getApp},F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-firestore.js")]);const fs=F.getFirestore(getApp());
  return {async push(o){await F.setDoc(F.doc(fs,"ranks",ONL.user.uid),Object.assign({},o,{t:F.serverTimestamp()}));},
    async top(){const q=await F.getDocs(F.query(F.collection(fs,"ranks"),F.orderBy("rate","desc"),F.limit(100)));const out=[];q.forEach(d=>out.push(Object.assign({uid:d.id},d.data())));return out;}};}
let RK_API=null;const rkA=async()=>RK_API||(RK_API=await rkApi());
function rkPush(v){if(typeof ONL==="undefined"||!ONL.on||!ONL.user)return;
  const o={name:(onlName()||"ผู้เล่น").slice(0,20),plays:v.plays,wins:v.wins,best:v.best,rate:v.plays>=RK_MIN?rkRate(v):-1};
  rkA().then(a=>a.push(o)).catch(e=>netWarn("rank",e));}
/* ---- the ranking page ---- */
const RK={list:null,at:0,err:"",busy:false};
async function rkLoad(force){if(RK.busy)return;if(!force&&RK.list&&Date.now()-RK.at<30000)return;RK.busy=true;RK.err="";
  try{RK.list=(await (await rkA()).top()).filter(x=>x.rate>=1000).map(x=>Object.assign({},x,{score:Math.round((x.rate-1000)*10)/10})).sort((a,b)=>b.score-a.score||b.plays-a.plays);RK.at=Date.now();}catch(e){RK.err="โหลดอันดับไม่ได้";netWarn("rank",e);}finally{RK.busy=false;}if(PG.kind==="rank")renderPage();}
function rkHTML(){const v=rk2Stats();
  const mine=`<div class="pg-panel rk-me"><span class="db-plate">สถิติจับคู่อัตโนมัติของเรา (ฤดูกาลใหม่)</span><div class="rk-me-in">
    <span class="db-cnt av"><small>ชนะ</small><b>${v.wins}</b></span><span class="db-cnt"><small>เล่น</small><b>${v.plays}</b></span>
    <span class="db-total${v.plays&&v.wins/v.plays>=.5?" ok":""}"><small>อัตราชนะ</small><b>${rkRate(v)}<i>%</i></b></span><span class="db-cnt cs"><small>ชนะติดกันสูงสุด</small><b>${v.best}</b></span><span class="db-cnt av"><small>คะแนน</small><b>${rk2Score(v)}</b></span></div>
    <p class="rk-note">นับเฉพาะเกมจาก <b>จับคู่อัตโนมัติ</b> (ห้องเล่นกับเพื่อนไม่นับ) · คะแนน = อัตราชนะ × เกมที่เล่น ÷ (เกมที่เล่น + 10) — ยิ่งเล่นเยอะและชนะเยอะ คะแนนยิ่งสูง</p>${v.plays<RK_MIN?`<p class="rk-note">เล่นจับคู่อัตโนมัติครบ ${RK_MIN} เกม จะขึ้นในตารางอันดับ (ตอนนี้ ${v.plays} เกม)</p>`:""}</div>`;
  if(typeof ONL==="undefined"||!ONL.on)return mine+`<div class="pg-panel nr-off"><p><b>อันดับดูได้บนเว็บของเกม</b>เปิดเว็บแล้วล็อกอิน จะเห็นอันดับของทุกคน</p></div>`;
  if(!ONL.user)return mine+`<div class="pg-panel nr-off"><p><b>ล็อกอินก่อน</b>ล็อกอินแล้วจะเห็นตารางอันดับ</p></div>`;
  const L=RK.list,me=ONL.user.uid;
  const body=RK.err?`<p class="pg-empty">${esc(RK.err)} <button type="button" class="db-btn" data-rk="reload">ลองใหม่</button></p>`:!L?'<p class="pg-empty">กำลังโหลด…</p>'
    :!L.length?`<p class="pg-empty">อันดับเริ่มใหม่แล้ว — ยังไม่มีใครเล่นจับคู่อัตโนมัติครบ ${RK_MIN} เกม</p>`
    :`<ol class="rk-list">${L.map((x,i)=>`<li class="${x.uid===me?"me":""}${i<3?" top t"+(i+1):""}"><span class="rk-no">${i<3?["🥇","🥈","🥉"][i]:i+1}</span><b class="rk-name">${esc(x.name||"ผู้เล่น")}${x.uid===me?" (เรา)":""}</b><span class="rk-rate">${x.score} คะแนน</span><small class="rk-wl">ชนะ ${x.wins}/${x.plays} · ${x.plays?Math.round(x.wins/x.plays*1000)/10:0}%</small></li>`).join("")}</ol>`;
  return mine+`<div class="pg-panel"><span class="db-plate">อันดับคะแนน (จับคู่อัตโนมัติ)</span>${body}</div>`;}
{const _rp=renderPage;renderPage=function(full){if(PG.kind==="rank"){if(full||!document.querySelector("#page .rk-page"))$("page").innerHTML=`<div class="pg-sheet rk-page"><header class="pg-head"><button type="button" class="db-btn" data-home="home">← หน้าแรก</button><h2 class="db-title"><span>อันดับ</span></h2><div class="pg-tools" id="pgTools"></div></header><section class="pg-body" id="pgBody"></section><div id="pgOv"></div></div>`;
    $("pgBody").innerHTML=rkHTML();if(typeof ONL!=="undefined"&&ONL.on&&ONL.user&&(!RK.list||Date.now()-RK.at>30000))rkLoad();return;}return _rp.apply(this,arguments);};}
document.addEventListener("click",e=>{const b=e.target.closest('#home [data-home="rank"]');if(!b)return;e.stopImmediatePropagation();e.preventDefault();showPage("rank");},true);
document.addEventListener("click",e=>{const b=e.target.closest('#page [data-rk="reload"]');if(!b)return;e.preventDefault();rkLoad(true);});

/* ================= shared decks (v120): publish a deck from the profile page; everyone sees it on เด็คลิสต์ =================
   Server: decks/{id} = {uid, author, name, main:{print:qty}, life:[print×5], face, likes, t}; decks/{id}/likes/{uid} = one like.
   A published deck stays as it was: no edit, no delete. Only signed-in players on the website can publish, like or list. */
const SH_KEY="botcg-likes";if(!ONL_KEYS.includes(SH_KEY))ONL_KEYS.push(SH_KEY);
const SH={list:null,at:0,busy:false,err:""};
const shLiked=()=>{try{return new Set(JSON.parse(localStorage.getItem(SH_KEY)||"[]"));}catch(e){return new Set();}};
const shSaveLiked=s=>{try{localStorage.setItem(SH_KEY,JSON.stringify([...s]));}catch(e){}};
const shSig=d=>JSON.stringify([d.main.map(([p,q])=>p+"×"+q).sort(),d.life.slice().sort()]);
const shOn=()=>(typeof ONL!=="undefined"&&ONL.on&&!!ONL.user)||!!(typeof tcGetActiveUser==="function"&&tcGetActiveUser());

/* ---- the server side: Firebase (same modules the account code loaded) or the local stand-in ---- */
async function shApi(){
  if(window.FB_CONFIG==="mock"){
    return {
      async publish(o){
        const list = tcGetSharedDecks();
        const id = "d" + Date.now() + "_" + Math.random().toString(36).substr(2, 4);
        const deck = Object.assign({}, o, { id, likes: 0, t: Date.now() });
        list.unshift(deck);
        tcSaveSharedDecks(list);
        if(typeof TC_NET !== "undefined" && TC_NET.publish){
          TC_NET.publish(TC_NET.topicDecks, { type: "publish_deck", deck }, true);
        }
        return id;
      },
      async list(){
        return tcGetSharedDecks().sort((a,b)=>(b.likes||0)-(a.likes||0) || (b.t||0)-(a.t||0)).slice(0, 60);
      },
      async listNew(){
        return tcGetSharedDecks().sort((a,b)=>(b.t||0)-(a.t||0)).slice(0, 60);
      },
      async like(id,on){
        const list = tcGetSharedDecks();
        const x = list.find(d => d.id === id);
        if(!x) throw new Error("not-found");
        x.likes = Math.max(0, (x.likes || 0) + (on ? 1 : -1));
        tcSaveSharedDecks(list);
        if(typeof TC_NET !== "undefined" && TC_NET.publish){
          TC_NET.publish(TC_NET.topicDecks, { type: "like_deck", id, on });
        }
        return x.likes;
      },
      async iLike(id){
        return shLiked().has(id);
      },
      async delete(id){
        const list = tcGetSharedDecks().filter(d => d.id !== id);
        tcSaveSharedDecks(list);
        return true;
      }
    };
  }
  const B="https://www.gstatic.com/firebasejs/10.12.2/";
  const [{getApp},F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-firestore.js")]);const fs=F.getFirestore(getApp());
  const likeRef=id=>F.doc(fs,"decks",id,"likes",ONL.user.uid);
  return {
    async publish(o){const r=await F.addDoc(F.collection(fs,"decks"),Object.assign({},o,{likes:0,t:F.serverTimestamp()}));return r.id;},
    async list(){const q=await F.getDocs(F.query(F.collection(fs,"decks"),F.orderBy("likes","desc"),F.limit(60)));const out=[];q.forEach(d=>out.push(Object.assign({id:d.id},d.data())));return out;},
    /* the like and the count change together; the server rules check that they match */
    async like(id,on){const b=F.writeBatch(fs);if(on)b.set(likeRef(id),{t:F.serverTimestamp()});else b.delete(likeRef(id));
      b.update(F.doc(fs,"decks",id),{likes:F.increment(on?1:-1)});await b.commit();},
    async iLike(id){return (await F.getDoc(likeRef(id))).exists();},
    async delete(id){await F.deleteDoc(F.doc(fs,"decks",id));return true;}};}
let SH_API=null;const shA=async()=>SH_API||(SH_API=await shApi());

/* ---- publishing (profile page) ---- */
function shPack(d){const main={};for(const [p,q] of d.main)if(CARDS[p])main[p]=(main[p]||0)+q;
  const face=d.face||(d.main.find(([p])=>CARDS[p]&&CARDS[p].ex==="Only #1")||d.main[0]||[""])[0];
  const activeUser=typeof tcGetActiveUser==="function"?tcGetActiveUser():"";
  const p=(typeof loadProf==="function"?loadProf():{})||{};
  const currentDisplayName = p.displayName || (typeof profName==="function"?profName():"") || (typeof onlName==="function"?onlName():"") || activeUser || "ผู้เล่น";
  const authorTag = activeUser || (p.username ? (p.username + "#" + (p.tag || "1000")) : "");
  const uid=(ONL&&ONL.user&&ONL.user.uid)||authorTag||("user_"+Math.random().toString(36).substr(2,6));
  return {
    uid: authorTag ? authorTag.toLowerCase() : uid,
    authorId: authorTag ? authorTag.toLowerCase() : "",
    author: String(currentDisplayName).slice(0,25),
    name: String(d.name||"เด็ค").slice(0,40),
    main,
    life: d.life.slice(0,5),
    face: String(face||"")
  };}
async function shPublish(id){const L=customDecks(),d=L.find(x=>x.id===id);if(!d||!shOn())return;
  const probs=deckProblems(d);if(probs.length){await modalAsk("เผยแพร่ไม่ได้",`<p>เด็คนี้ยังไม่ครบ: ${esc(probs[0])}</p>`,[["ตกลง",true,"primary"]]);return;}
  const ok=await modalAsk("เผยแพร่เด็คนี้?",`<p><b>${esc(d.name||"เด็ค")}</b> จะไปอยู่ในหน้า เด็คลิสต์ ให้ทุกคนดู คัดลอก และกดถูกใจได้</p><p class="sh-warn">เผยแพร่แล้วแก้ไขหรือลบไม่ได้ (แก้เด็คในเครื่องต่อได้ตามปกติ ไม่กระทบอันที่เผยแพร่)</p>`,[["ยกเลิก",false],["เผยแพร่",true,"primary"]]);
  if(!ok)return;
  try{const pubId = await (await shA()).publish(shPack(d));d.pubSig=shSig(d);d.pubDeckId=pubId;saveCustomDecks(L);SH.list=null;
    await modalAsk("เผยแพร่แล้ว",`<p>เด็ค <b>${esc(d.name||"")}</b> อยู่ในหน้า เด็คลิสต์ แล้ว</p>`,[["ไปดูเด็คลิสต์",true,"primary"],["ปิด",false]]).then(go=>{if(go)showPage("decklist");else renderPage();});}
  catch(e){await modalAsk("เผยแพร่ไม่สำเร็จ",`<p>${esc(shErr(e))}</p>`,[["ตกลง",true,"primary"]]);}}
const shErr=e=>{const c=String(e&&(e.code||e.message)||e);return /permission/.test(c)?"เซิร์ฟเวอร์ไม่อนุญาต — ตรวจ Firestore Rules (ดู ตั้งค่าออนไลน์.md)":/network|unavailable|offline/.test(c)?"ต่ออินเทอร์เน็ตไม่ได้ ลองใหม่อีกครั้ง":"เกิดข้อผิดพลาด ("+c.slice(0,60)+")";};
{const _t=mdTile;mdTile=function(d,st){let h=_t.apply(this,arguments);if(d.starter||!ONL.on)return h;
  const isActuallyShared = d.pubSig && (d.pubSig === shSig(d)) && (typeof tcIsDeckStillShared === "function" ? tcIsDeckStillShared(d) : true);
  if(d.pubSig && !isActuallyShared){
    delete d.pubSig;
    delete d.pubDeckId;
    try {
      const L = customDecks();
      const idx = L.findIndex(x => x.id === d.id);
      if(idx >= 0){
        delete L[idx].pubSig;
        delete L[idx].pubDeckId;
        saveCustomDecks(L);
      }
    } catch(e){}
  }
  const done = isActuallyShared;
  const b=!ONL.user?"":done?`<span class="db-btn sh-done" title="เด็คชุดนี้เผยแพร่อยู่ใน Decklist">✓ เผยแพร่แล้ว</span>`:deckProblems(d).length?"":`<button type="button" class="db-btn sh-pub" data-shpub="${esc(d.id)}">เผยแพร่</button>`;
  return b?h.replace('<div class="md-btns">','<div class="md-btns">'+b):h;};}

/* ---- เด็คลิสต์: shared decks, most liked first ---- */
const shCnt=x=>{const c={Avatar:0,Magic:0,Construct:0};for(const [p,q] of Object.entries(x.main||{}))if(CARDS[p])c[CARDS[p].type]=(c[CARDS[p].type]||0)+q;return c;};
const shDeck=x=>({main:Object.entries(x.main||{}).filter(([p])=>CARDS[p]),life:(x.life||[]).filter(p=>CARDS[p])});
function shTile(x,liked){const c=shCnt(x),cols=deckColors(shDeck(x)),on=liked.has(x.id);
  const authorName = (typeof tcGetDeckAuthorDisplay === "function") ? tcGetDeckAuthorDisplay(x) : (x.author||"ผู้เล่น");
  const isOw = (typeof tcIsOwner === "function") && tcIsOwner();
  const delBtn = isOw ? `<button type="button" class="db-btn no tc-del-deck" data-tc-deldeck="${esc(x.id)}" style="background:#fee2e2;color:#b91c1c;border-color:#ef4444;" title="ลบเด็คนี้ออกจาก Decklist">🗑️ ลบเด็ค</button>` : "";
  return `<article class="md-deck sh-deck"><div class="md-face">${x.face&&CARDS[x.face]?`<img src="${IMG(x.face)}" alt="" loading="lazy">`:""}</div>
    <div class="md-info"><b>${esc(x.name||"เด็ค")}</b><span class="sh-by">โดย ${esc(authorName)}</span>
      <span class="md-cols">${cols.map(k=>`<i style="background:${COLOR_HEX[k]||"#888"}" title="${esc(k)}"></i>`).join("")}</span>
      <span class="md-cnt">A ${c.Avatar} · M ${c.Magic} · C ${c.Construct} · LIFE ${(x.life||[]).length}</span></div>
    ${pkTiles(shDeck(x),true)}
    <div class="md-btns"><button type="button" class="sh-like${on?" on":""}" data-shlike="${esc(x.id)}" aria-pressed="${on}" aria-label="${on?"เลิกถูกใจ":"ถูกใจ"} · ${x.likes||0} คนถูกใจ">${on?"❤️":"🤍"} <b>${(x.likes||0).toLocaleString("th-TH")}</b></button>
      <button type="button" class="db-btn" data-shview="${esc(x.id)}">ดูการ์ด</button><button type="button" class="db-btn go" data-shcopy="${esc(x.id)}">คัดลอกไปจัด</button>${delBtn}</div></article>`;}
function shPanelHTML(){
  if(!ONL.user&&typeof tcGetActiveUser==="function"&&tcGetActiveUser()){if(typeof tcSyncOnlUser==="function")tcSyncOnlUser(tcGetActiveUser());}
  if(!ONL.on)return `<div class="pg-panel dl-soon"><span class="db-plate">เด็คที่ผู้เล่นเผยแพร่</span><div class="dl-soon-in">${HM_IC.deck}<p><b>เล่นบนเว็บเพื่อดู</b>เด็คที่ผู้เล่นเผยแพร่ดูได้บนเว็บของเกม หลังล็อกอิน</p></div></div>`;
  if(!ONL.user)return `<div class="pg-panel dl-soon"><span class="db-plate">เด็คที่ผู้เล่นเผยแพร่</span><div class="dl-soon-in">${HM_IC.deck}<p><b>ล็อกอินก่อน</b>ล็อกอินแล้วจะเห็นเด็คที่ผู้เล่นเผยแพร่</p></div></div>`;
  const L=SH.list;
  const body=SH.err?`<p class="pg-empty">${esc(SH.err)} <button type="button" class="db-btn" data-shreload="1">ลองใหม่</button></p>`
    :!L?`<p class="pg-empty">กำลังโหลด…</p>`:!L.length?`<p class="pg-empty">ยังไม่มีใครเผยแพร่เด็ค — ไปที่หน้าโปรไฟล์ แล้วกด "เผยแพร่" ที่เด็คของเรา</p>`
    :`<div class="md-grid">${L.map(x=>shTile(x,shLiked())).join("")}</div>`;
  return `<div class="pg-panel sh-panel"><span class="db-plate">เด็คที่ผู้เล่นเผยแพร่ ${L?`<b>${L.length}</b>`:""}</span><p class="sh-note">เรียงตามจำนวนคนถูกใจ</p>${body}</div>`;}
async function shLoad(force){if(SH.busy||!shOn())return;if(!force&&SH.list&&Date.now()-SH.at<30000)return;SH.busy=true;SH.err="";
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish(TC_NET.topicDecks, { type: "req_decks" });
  }
  try{SH.list=await (await shA()).list();SH.at=Date.now();}catch(e){SH.err="โหลดเด็คไม่ได้: "+shErr(e);}finally{SH.busy=false;}
  if(PG.kind==="decklist")renderPage();}
{const _rd=renderDeckList;renderDeckList=function(){_rd.apply(this,arguments);const soon=document.querySelector("#pgBody .dl-soon");
  if(soon)soon.outerHTML=shPanelHTML();if(shOn()&&(!SH.list||Date.now()-SH.at>=30000))shLoad();};}
/* view, copy, like */
function shFind(id){return (SH.list||[]).find(x=>x.id===id);}
async function shView(id){const x=shFind(id);if(!x)return;const d=shDeck(x);
  const authorName = (typeof tcGetDeckAuthorDisplay === "function") ? tcGetDeckAuthorDisplay(x) : (x.author||"ผู้เล่น");
  const fig=(p,q)=>`<figure class="hc">${cardHTML({uid:"sv-"+p,print:p},{big:true})}<figcaption>${q>1?`<b>×${q}</b> `:""}${esc(CARDS[p].name)}</figcaption></figure>`;
  await modalAsk(`${x.name||"เด็ค"} — โดย ${authorName}`,`<p class="hell-note">เด็คหลัก ${d.main.reduce((s,[,q])=>s+q,0)} ใบ</p><div class="hell-cards">${d.main.map(([p,q])=>fig(p,q)).join("")}</div>
    <p class="hell-note">LIFE ${d.life.length} ใบ</p><div class="hell-cards">${d.life.map(p=>fig(p,1)).join("")}</div>`,[["ปิด",false],["คัดลอกไปจัด",true,"primary"]]).then(c=>{if(c)shCopy(id);});}
function shCopy(id){const x=shFind(id);if(!x)return;const d=shDeck(x);
  const authorName = (typeof tcGetDeckAuthorDisplay === "function") ? tcGetDeckAuthorDisplay(x) : (x.author||"ผู้เล่น");
  BD.deck={id:"u-"+Date.now(),name:`${String(x.name||"เด็ค").slice(0,28)} (จาก ${String(authorName).slice(0,12)})`,main:d.main.map(([p,q])=>[p,q]),life:d.life.slice()};
  BD.isNew=true;BD.ret="decklist";$("page").hidden=true;$("lobby").hidden=true;$("builder").hidden=false;renderBuilder(true);}
{const _db=dbBack;dbBack=function(){if(BD.ret==="decklist"){BD.ret=null;showPage("decklist");return;}return _db.apply(this,arguments);};}
async function shLike(id,btn){const x=shFind(id);if(!x||!shOn()||btn.disabled)return;const liked=shLiked(),on=!liked.has(id);btn.disabled=true;
  try{const api=await shA();
    let stale=false;
    try{await api.like(id,on);}catch(e){/* the saved likes were out of step with the server (another device): take the answer from the server */
      if(await api.iLike(id)!==on)throw e;stale=true;}
    if(on)liked.add(id);else liked.delete(id);shSaveLiked(liked);if(stale){SH.at=0;shLoad(true);}else x.likes=Math.max(0,(x.likes||0)+(on?1:-1));}
  catch(e){await modalAsk("กดถูกใจไม่สำเร็จ",`<p>${esc(shErr(e))}</p>`,[["ตกลง",true,"primary"]]);}
  finally{btn.disabled=false;}if(PG.kind==="decklist")renderPage();}
document.addEventListener("click",e=>{const t=e.target.closest("[data-shpub],[data-shlike],[data-shview],[data-shcopy],[data-shreload],[data-tc-deldeck]");if(!t||!$("page")||$("page").hidden)return;
  e.preventDefault();e.stopPropagation();
  if(t.dataset.tcDeldeck){if(typeof tcOwnerDeleteDeck==="function")tcOwnerDeleteDeck(t.dataset.tcDeldeck);}
  else if(t.dataset.shpub)shPublish(t.dataset.shpub);else if(t.dataset.shlike)shLike(t.dataset.shlike,t);else if(t.dataset.shview)shView(t.dataset.shview);
  else if(t.dataset.shcopy)shCopy(t.dataset.shcopy);else if(t.dataset.shreload)shLoad(true);},true);
/* v131: the tile body sits in one box, so the tile can lay itself out by its own width (container query) */
const mdWrap=h=>h.replace(/(<article class="md-deck[^"]*"[^>]*>)/,"$1<div class=\"md-g\">").replace(/<\/article>\s*$/,"</div></article>");
{const _t=mdTile;mdTile=function(){return mdWrap(_t.apply(this,arguments));};}
{const _t=shTile;shTile=function(){return mdWrap(_t.apply(this,arguments));};}

/* ================= v129: เรียนรู้การเล่น — a short guided match (about 2 minutes), once per account =================
   Opened from Lv.1 in รางวัลเลเวล (never by itself). A set board against a practice dummy, real rules and real buttons:
   card info → summon and pay → Magic → สั่งใช้ → Battle → attack → end turn → React → hit LIFE → finish.
   Reward: pick one ready-made deck (SD01–SD06) and own every card in it. */
const TUT={on:false,step:0,ids:{},allow:{},prevSet:null,oppDone:false,react:false};
const TUT_DECKS=["SD01","SD02","SD03","SD04","SD05","SD06"];
const tutDone=()=>!!loadProf().tutDone;
function lvBadgeN(s){return lvTodo(s).length+(tutDone()?0:1);}

/* ---- the board ---- */
function tutStart(){if(TUT.on)return;
  ART={};const deckP={name:"บทเรียน",main:[["SD08-002",2],["SD02-007",4],["SD02-013",4]],life:["SD02-021","SD02-022","SD02-023","SD02-024","SD02-025"],face:"SD02-001"};
  const deckO={name:"หุ่นซ้อม",main:[["SD01-012",6],["SD01-009",4]],life:["SD01-021","SD01-022","SD01-023","SD01-024","SD01-025"],face:"SD01-008"};
  G={players:[Object.assign(newPlayer(profName(),deckP),{avatar:profAvatar()}),newPlayer("หุ่นซ้อม",deckO)],lands:[],res:[null,null],turnNo:2,active:HUMAN,phase:"main",log:[],cee:"",over:null,drawLeft:0,
    deckPrints:["SD08-002","SD02-007","SD02-013","SD01-012","SD01-009"],art:ART,tut:true};
  {G.players[0].dark=[];G.players[1].dark=[];}
  const P=G.players[HUMAN],O=G.players[AI],unit=p=>Object.assign(mkA(p),{tapped:false,mods:[],buffs:[]});
  const prim=unit("SD08-001"),kui=unit("SD02-001");P.field.push(prim,kui);
  const hol=mkA("SD02-002"),taxi=mkA("SD02-012"),red=mkA("SD01-016"),monty=mkA("KD01-018"),spare=mkA("SD02-011");P.hand.push(hol,red,taxi,monty,spare);
  const small=unit("SD01-013");O.field.push(small);
  const boxer=mkA("SD01-012"),payO=mkA("SD01-011");O.hand.push(boxer,payO);
  O.life.forEach((l,i)=>{if(i<4)l.up=true;});
  TUT.ids={prim:prim.uid,kui:kui.uid,hol:hol.uid,taxi:taxi.uid,red:red.uid,monty:monty.uid,small:small.uid,boxer:boxer.uid,payO:payO.uid};
  Object.assign(TUT,{on:true,step:0,allow:{},oppDone:false,react:false,prevSet:{autoEnd:SET.autoEnd,autoGo:SET.autoGo}});SET.autoEnd=false;SET.autoGo=true;
  agents[AI]=aiAgent;UI.mode=null;UI.selected=null;UI.busy=false;UI.aiBusy=false;UI.lastDecks=null;
  hideScreens();$("table").hidden=false;$("modal").hidden=true;log("บทเรียน: เรียนรู้การเล่น","sys");render();tutGo(0);}
function tutEnd(){TUT.on=false;TUT.allow={};if(TUT.prevSet){SET.autoEnd=TUT.prevSet.autoEnd;SET.autoGo=TUT.prevSet.autoGo;TUT.prevSet=null;}
  const b=$("tutBox");if(b)b.remove();document.documentElement.classList.remove("tut-on","tut-react");document.querySelectorAll(".tut-hi").forEach(e=>e.classList.remove("tut-hi"));}
{const _h=showHome;showHome=function(){if(TUT.on){tutEnd();if(G&&G.tut&&!G.over)G.over={winner:AI,why:"ออกจากบทเรียน"};}return _h.apply(this,arguments);};}

/* ---- the steps ---- */
const tU=k=>{const id=TUT.ids[k];return G&&G.players?[...G.players[0].field,...G.players[1].field].find(u=>u.uid===id)||null:null;};
const tInHand=k=>G.players[HUMAN].hand.some(i=>i.uid===TUT.ids[k]);
const tRat=()=>G.players[HUMAN].field.find(u=>isRat111(u));
const tName=k=>{const u=tU(k)||G.players[HUMAN].hand.find(i=>i.uid===TUT.ids[k]);return u?C(u).name:"";};
const TUT_STEPS=[
  {say:()=>`<b>ยินดีต้อนรับ!</b> เป้าหมายของเกม: ทำให้ LIFE ของอีกฝ่ายหงายครบ 5 ใบ แล้วตีโดนอีกครั้ง = ชนะ<br><small>ในบทเรียนนี้ อีกฝ่ายเหลือ LIFE คว่ำอยู่แค่ 1 ใบ</small>`,next:true,hi:()=>["#dd1 .pf-stack","[data-act=\"oppLife\"]"]},
  {say:()=>`<b>ดูข้อมูลการ์ด</b> แตะการ์ด <b>${tName("hol")}</b> บนมือ 1 ครั้ง (หรือกดค้าง / คลิกขวา) เพื่ออ่านค่า Cost, POWER และความสามารถ`,
    hi:()=>[`#myHand [data-uid="${TUT.ids.hol}"]`],done:()=>UI.selected===TUT.ids.hol||!!UI.peek},
  {say:()=>UI.mode&&UI.mode.kind==="pay"?`<b>จ่าย Cost</b> ${tName("hol")} ต้องจ่าย Cost 2 → แตะ <b>${tName("taxi")}</b> (GEM 2) เพื่อทิ้งเป็นค่า Cost แล้วกด <b>ยืนยัน</b>`
      :`<b>อัญเชิญ</b> ลาก <b>${tName("hol")}</b> ไปวางที่ช่อง <b>AVATAR</b> (หรือแตะการ์ดซ้ำอีกครั้ง)`,
    allow:()=>({play:TUT.ids.hol}),hi:()=>UI.mode&&UI.mode.kind==="pay"?[`#myHand [data-uid="${TUT.ids.taxi}"]`,'[data-act="payOk"]']:[`#myHand [data-uid="${TUT.ids.hol}"]`,"#mat0 .z-av"],done:()=>!!tU("hol")},
  {say:()=>`<b>ใช้ Magic</b> ลาก <b>${tName("red")}</b> ไปวางบน <b>${tName("prim")}</b> → POWER +1<br><small>Magic ใช้ฟรี แต่แต่ละประเภทใช้ได้เทิร์นละครั้ง</small>`,
    allow:()=>({play:TUT.ids.red}),hi:()=>[`#myHand [data-uid="${TUT.ids.red}"]`,`.mat [data-uid="${TUT.ids.prim}"]`],done:()=>{const u=tU("prim");return !!u&&u.mods.some(m=>m.uid===TUT.ids.red||m.print==="SD01-016");}},
  {say:()=>`<b>สั่งใช้ความสามารถ</b> แตะ <b>${tName("prim")}</b> แล้วกดปุ่ม <b>สั่งใช้: เรียกรัททาทุย 1/1/1</b>`,
    allow:()=>({ab:TUT.ids.prim}),hi:()=>[`.mat [data-uid="${TUT.ids.prim}"]`,'#detail [data-act^="ab:"]'],done:()=>!!tRat()&&!UI.busy},
  {say:()=>`<b>เข้าสู่การต่อสู้</b> กดปุ่ม <b>เข้า Battle</b>`,allow:()=>({battle:true}),hi:()=>["#btnBattle"],done:()=>G.phase==="battle"},
  {say:()=>`<b>โจมตี</b> แตะ <b>${tName("kui")}</b> แล้วแตะ <b>${tName("small")}</b> ของอีกฝ่าย<br><small>POWER มากกว่าชนะ · เท่ากันตายทั้งคู่ · การ์ดที่มี <b>สามัคคี</b> ช่วยเพิ่ม POWER ให้เพื่อนได้ ไว้ลองตอนเล่นจริง</small>`,
    allow:()=>({atk:{a:[TUT.ids.kui],t:[TUT.ids.small]}}),hi:()=>[`.mat [data-uid="${TUT.ids.kui}"]`,`.mat [data-uid="${TUT.ids.small}"]`],done:()=>!tU("small")&&!UI.busy},
  {say:()=>`<b>จบเทิร์น</b> กดปุ่ม <b>จบเทิร์น</b> แล้วดูอีกฝ่ายเล่น`,allow:()=>({end:true}),hi:()=>["#btnEnd"],done:()=>G.active===AI},
  {say:()=>TUT.react?`<b>รีแอค!</b> อีกฝ่ายโจมตี ${tName("kui")} → กดการ์ด <b>ไปเลยมอนตี้</b> เพื่อสวนกลับ (ลด POWER ผู้โจมตี)`:`<b>ตาของอีกฝ่าย</b> รอดูว่าอีกฝ่ายจะทำอะไร…`,
    react:true,hi:()=>TUT.react?["#reveal .rv-rcard"]:[],done:()=>G.active===HUMAN&&(G.phase==="main"||G.phase==="battle")&&!UI.busy},
  {say:()=>`<b>ตาเราแล้ว</b> อีกฝ่ายไม่เหลือ Avatar บนสนาม → กด <b>เข้า Battle</b>`,allow:()=>({battle:true}),hi:()=>["#btnBattle"],done:()=>G.phase==="battle"},
  {say:()=>`<b>ตีบ้าน</b> แตะ Avatar ของเรา <b>ตัวไหนก็ได้</b> แล้วแตะ <b>บ้าน</b> (หรือ LIFE) ของอีกฝ่าย<br><small>ตี LIFE ได้เมื่ออีกฝ่ายไม่มี Avatar · LIFE ที่หงายอาจให้อีกฝ่ายจั่วการ์ด</small>`,
    allow:()=>({atk:{a:G.players[HUMAN].field.map(u=>u.uid),t:["life"]}}),hi:tutLifeHi,done:()=>G.players[AI].life.every(l=>l.up)&&!UI.busy},
  {say:()=>`<b>ปิดเกม!</b> อีกฝ่ายเข้าสถานะ <b>สาหัส</b> แล้ว → โจมตีอีกครั้ง: แตะ Avatar ที่ยังไม่ได้โจมตี แล้วแตะ <b>บ้าน</b> ของอีกฝ่าย`,
    allow:()=>({atk:{a:G.players[HUMAN].field.map(u=>u.uid),t:["life"]}}),hi:tutLifeHi,done:()=>!!G.over}];
/* the life steps: every Avatar of ours that can still attack, and the other side's house / LIFE */
function tutLifeHi(){return [...G.players[HUMAN].field.filter(u=>!u.tapped).map(u=>`.mat [data-uid="${u.uid}"]`),'[data-act="oppLife"]'];}
const tutReactStep=()=>!!(TUT_STEPS[TUT.step]||{}).react;
function tutGo(n){TUT.step=n;const s=TUT_STEPS[n];TUT.allow=s&&s.allow?s.allow():{};tutPaint();}
function tutPaint(){if(!TUT.on)return;let b=$("tutBox");if(!b){b=document.createElement("div");b.id="tutBox";b.className="tut-box";b.setAttribute("role","status");document.body.appendChild(b);}
  document.documentElement.classList.add("tut-on");document.documentElement.classList.toggle("tut-react",tutReactStep()&&TUT.react);
  const s=TUT_STEPS[TUT.step];if(!s)return;
  const html=`<div class="tut-step">บทเรียน ${TUT.step+1}/${TUT_STEPS.length}</div><p>${s.say()}</p><div class="tut-acts">${s.next?'<button type="button" class="db-btn save" data-tut="next">ต่อไป</button>':""}<button type="button" class="tut-quit" data-tut="quit">ออกจากบทเรียน</button></div>`;
  if(b.dataset.h!==html){b.innerHTML=html;b.dataset.h=html;}
  /* the box sits on the instruction strip between the two boards, so both boards stay in view */
  /* a popup is open (attack, React…): the box moves to the top edge so the popup stays readable */
  const pop=($("reveal")&&!$("reveal").hidden)||($("modal")&&!$("modal").hidden);b.classList.toggle("top",!!pop);
  const pr=$("prompt");if(!pop&&pr&&!$("table").hidden){const r=pr.getBoundingClientRect();if(r.height)b.style.top=Math.round(r.top+r.height/2)+"px";}
  document.querySelectorAll(".tut-hi").forEach(e=>e.classList.remove("tut-hi"));
  for(const q of (s.hi?s.hi():[]))if(q)document.querySelectorAll(q).forEach(e=>e.classList.add("tut-hi"));}
/* move on when the step is done */
setInterval(()=>{if(TUT.on&&(!G||!G.tut||$("table").hidden))tutEnd();
  if(!TUT.on||!G||!G.players)return;const s=TUT_STEPS[TUT.step];if(!s)return;
  const rv=$("reveal");TUT.react=tutReactStep()&&!!rv&&!rv.hidden&&!!rv.querySelector(".rv-rcard");
  if(s.done&&s.done()){if(TUT.step+1<TUT_STEPS.length)tutGo(TUT.step+1);else tutPaint();}else tutPaint();
  if(G.active===HUMAN)G.noAutoEnd=G.turnNo;},350);
document.addEventListener("click",e=>{const b=e.target.closest("#tutBox [data-tut]");if(!b)return;e.preventDefault();
  if(b.dataset.tut==="next"){if(TUT_STEPS[TUT.step].next)tutGo(TUT.step+1);}
  else if(b.dataset.tut==="quit")modalAsk("ออกจากบทเรียน?","<p>เริ่มใหม่ได้ที่ รางวัลเลเวล → Lv.1 (ยังไม่ได้รับรางวัล)</p>",[["เรียนต่อ",false],["ออก",true,"primary"]]).then(v=>{if(!v)return;tutEnd();G.over={winner:AI,why:"ออกจากบทเรียน"};$("table").hidden=true;showHome();});});

/* ---- only the move the step asks for ---- */
const tutNo=w=>{log("บทเรียน: "+w,"sys");try{zwToast("ทำตามบทเรียนก่อนนะ");}catch(e){}return "ทำตามขั้นตอนบทเรียนก่อน";};
{const _pw=playWhy;playWhy=function(p,inst){const r=_pw.apply(this,arguments);if(r||!TUT.on||p!==HUMAN)return r;return TUT.allow.play===inst.uid?null:"ทำตามขั้นตอนบทเรียนก่อน";};}
{const _ac=attackCheck;attackCheck=function(p,a,t){const r=_ac.apply(this,arguments);if(r||!TUT.on||p!==HUMAN)return r;const A=TUT.allow.atk;if(!A)return "ทำตามขั้นตอนบทเรียนก่อน";
  if(!A.a.includes(a))return "ทำตามขั้นตอนบทเรียนก่อน";if(t!=null&&!A.t.includes(t))return "ทำตามขั้นตอนบทเรียนก่อน";return null;};}
{const _gb=goBattle;goBattle=async function(){if(TUT.on&&G.active===HUMAN&&!TUT.allow.battle){tutNo("ยังไม่ถึงตอนเข้า Battle");return;}return _gb.apply(this,arguments);};}
{const _et=endTurn;endTurn=async function(){if(TUT.on&&G.active===HUMAN&&!TUT.allow.end){tutNo("ยังไม่ถึงตอนจบเทิร์น");return;}return _et.apply(this,arguments);};}
{const _oa=onAct;onAct=async function(a){if(TUT.on){const s=String(a);if(s.startsWith("ab:")||s.startsWith("xab:")){const uid=s.startsWith("xab:")?s.split(":")[2]:UI.selected;if(TUT.allow.ab!==uid){tutNo("ยังไม่ถึงตอนสั่งใช้");return;}}
    if(s==="new"){return;}}return _oa.apply(this,arguments);};}
/* the dummy plays one scripted turn: a summon, then an attack on กุ่ย (the moment for React); POWER 2 against 2, so the attacker is gone either way and the house is open next turn */
{const _ra=runAI;runAI=async function(){if(!TUT.on)return _ra.apply(this,arguments);if(TUT.oppDone||G.active!==AI||UI.aiBusy||G.over)return;TUT.oppDone=true;UI.aiBusy=true;
  try{const O=G.players[AI];await sleep(700);const bx=O.hand.find(i=>i.uid===TUT.ids.boxer),pay=O.hand.find(i=>i.uid===TUT.ids.payO);
    if(bx&&G.phase==="main")await summon(AI,bx.uid,pay?[pay.uid]:[]);await sleep(600);
    const a=O.field.find(u=>u.uid===TUT.ids.boxer),t=tU("kui")||G.players[HUMAN].field[0];
    if(!G.over&&a&&t){await goBattle();await sleep(400);await attack(AI,a.uid,t.uid);}await sleep(600);}
  finally{UI.aiBusy=false;}if(!G.over&&G.active===AI)await endTurn();};}
/* no saving, no history, no EXP for the lesson */
{const _sv=save;save=function(){if(TUT.on||(G&&G.tut))return;return _sv.apply(this,arguments);};}
{const _rm=recordMatch;recordMatch=function(){if(TUT.on||(G&&G.tut))return;return _rm.apply(this,arguments);};}
/* the end: pick a deck, own all its cards */
{const _sg=showGameOver;showGameOver=function(){if(!(G&&G.tut))return _sg.apply(this,arguments);if(!TUT.on)return;tutEnd();tutReward();};}
function tutReward(){const decks=starterDecks().filter(d=>TUT_DECKS.includes(d.id));
  const tile=d=>`<button type="button" class="pk-deck tut-pick" data-tutdeck="${d.id}"><span class="pk-art"><img src="${IMG(pkFace(d))}" alt=""></span><span class="pk-name">${esc(d.name||d.id)}</span>${pkTiles(d)}</button>`;
  const md=$("modal");md.innerHTML=`<div class="sheet tut-done" role="dialog" aria-modal="true" aria-label="เรียนจบแล้ว"><h2>🎓 เรียนจบแล้ว!</h2><p>เลือก 1 เด็ค รับการ์ดทุกใบในเด็คนั้นเป็นของเรา</p><div class="pk-grid tut-grid">${decks.map(tile).join("")}</div></div>`;md.hidden=false;
  md.querySelectorAll("[data-tutdeck]").forEach(b=>b.onclick=async()=>{const d=decks.find(x=>x.id===b.dataset.tutdeck);if(!d)return;
    const ok=await modalAsk(`รับเด็ค ${d.id}?`,`<p>ได้การ์ดทุกใบใน ${esc(d.id)} (เด็คหลัก ${d.main.reduce((s,[,q])=>s+q,0)} ใบ + LIFE ${d.life.length} ใบ)</p><p class="sh-warn">เลือกได้ครั้งเดียว</p>`,[["เลือกใหม่",false],["รับเด็คนี้",true,"primary"]]);
    if(!ok){tutReward();return;}tutGrant(d);});}
function tutGrant(d){const c=loadColl();for(const [p,q] of d.main){const k=ALIAS[p]?p:p;c.cards[k]=Math.max(c.cards[k]||0,q);}for(const p of d.life)c.cards[p]=Math.max(c.cards[p]||0,1);saveColl(c);
  const pf=loadProf();pf.tutDone=Date.now();pf.tutDeck=d.id;saveProf(pf);
  modalAsk("ได้รับการ์ดแล้ว",`<p>การ์ดทุกใบใน <b>${esc(d.id)}</b> อยู่ในกระเป๋าแล้ว ลองไปเล่นกับบอทเพื่อรับรางวัลกันเลย</p>`,[["กลับหน้าแรก",true,"primary"]]).then(()=>{$("table").hidden=true;showHome();});}

/* ---- Lv.1 in รางวัลเลเวล: the lesson ---- */
{const _lb=lvBodyHTML;lvBodyHTML=function(){let h=_lb.apply(this,arguments);const done=tutDone();
  const row=`<li class="lv-row lv-tut${done?" got":" ready"}"><span class="lv-n">Lv.<b>1</b></span><span class="lv-rw"><span class="lv-prmo lv-tut-ic" aria-hidden="true">🎓</span><span class="lv-txt"><b>เรียนรู้การเล่น</b><small>จบบทเรียน รับการ์ดทั้งเด็คสำเร็จรูป 1 เด็ค (SD01–SD06)</small></span></span>
    <span class="lv-st">${done?'<i class="lv-ok">✓ เรียนจบแล้ว</i>':'<button type="button" class="db-btn save" data-tutgo="1">เรียนรู้การเล่น</button>'}</span></li>`;
  return h.replace('<ol class="lv-list">','<ol class="lv-list">'+row);};}
document.addEventListener("click",e=>{const b=e.target.closest("#modal [data-tutgo]");if(!b)return;e.preventDefault();e.stopImmediatePropagation();if(tutDone())return;
  const close=document.querySelector("#modal .row .btn");$("modal").hidden=true;$("modal").innerHTML="";tutStart();},true);
{const _r=render;render=function(){const r=_r.apply(this,arguments);if(TUT.on)try{tutPaint();}catch(e){}return r;};}

/* side questions some cards ask (for example ไพรมอล after attacking) are answered "no" during the lesson */
setTimeout(()=>{const _ay=humanAgent.askYes;humanAgent.askYes=function(){if(TUT.on)return Promise.resolve(false);return _ay.apply(this,arguments);};},0);

/* ================= voice clips (v113): sound emojis sent in the game + SPX lines for special moments =================
   Files are voice/<id>.mp3. Sound emojis: the player picks 8 on the profile page, sends at most 2 a turn, 5 seconds apart.
   SPX: a random start line on turn 1, and lines when certain cards are used (by either player). */
const VOICE_EMO=[["v01","กูแค้น"],["v02","กูโดนเกรียน"],["v03","แกไม่รอดแน่"],["v04","ขมับแม่ง"],["v05","ขอโทษครับพี่"],["v06","จ๊ะเอ๋"],["v07","ช่วยด้วยแย่แล้ว"],["v08","แตก"],
  ["v09","ทำไปทำไม"],["v10","นะโมมมมม"],["v11","ปาดขวายิงเพื่อหวังผล"],["v12","ไปคุยกับรากมะม่วง"],["v13","แพ่ม!!!"],["v14","มีอีกมั้ย"],["v15","มึงใครเนี่ย"],["v16","ไม่ได้แดก"],
  ["v17","ไม่ไหวแล้ว"],["v18","วอทซ์"],["v19","วันนี้วันตายของเจ้า"],["v20","วิ๊งเลย"],["v21","สวัสดีค้าบบ"],["v22","สิ่งศักดิ์สิทธิ์"],["v23","หลอกแบบดิจิตอล"],["v24","โหลยโท่ยๆๆๆ"],
  ["v25","อย่าๆ"],["v26","อยากรู้มั้ยกูเป็นใคร"],["v27","อย่าให้มีครั้งที่ 2"],["v28","อยู่จังหวัดอะไรคะ"],["v29","อะเหื้อ!"],["v30","อุับ๊ะ"],["v31","ไอ้หน้า..."],["v32","ฮั่นแน่"]];
const VOICE_LBL=Object.fromEntries(VOICE_EMO);
const VOICE_PICK_MAX=8,VOICE_TURN_MAX=2,VOICE_GAP=5000,VOICE_START=["start1","start2","start3"];
if(SET.voice===undefined)SET.voice=true;if(typeof SET.vvol!=="number")SET.vvol=.8;

const VOICE=(()=>{let ac=null,out=null;const buf={},wait={},on={};
  const ctx=()=>{if(!ac){const A=window.AudioContext||window.webkitAudioContext;if(!A)return null;try{ac=new A();}catch(e){return null;}out=ac.createGain();out.connect(ac.destination);}
    if(ac.state==="suspended")ac.resume().catch(()=>{});return ac;};
  const load=id=>wait[id]||(wait[id]=packFetch("voice/"+id+".mp3").then(r=>{if(!r.ok)throw r.status;return r.arrayBuffer();})
    .then(ab=>{const a=ctx();return a?new Promise((ok,no)=>a.decodeAudioData(ab,ok,no)):null;}).then(b=>buf[id]=b)
    .catch(()=>{wait[id]=null;return null;}));
  /* ch: one clip per channel at a time — a new one cuts the old one off; resolves when the clip is over */
  const play=async(id,ch)=>{if(!SET.voice||!id)return;const b=buf[id]||await load(id),a=ctx();if(!b||!a)return;
    if(on[ch]){try{on[ch].stop();}catch(e){}}const s=a.createBufferSource(),g=a.createGain();g.gain.value=Math.max(0,Math.min(1,SET.vvol));
    s.buffer=b;s.connect(g);g.connect(out);on[ch]=s;
    return new Promise(ok=>{const end=()=>{if(on[ch]===s)on[ch]=null;ok();};s.onended=end;setTimeout(end,b.duration*1000+600);s.start();});};
  return {load,play,ctx};})();

/* ---- battle music: starts after the start line, loops softly, own switch and volume ---- */
if(SET.music===undefined)SET.music=true;if(typeof SET.mvol!=="number")SET.mvol=.25;
const BGM={el:null,g:null,url:null,wait:null,want:false,tok:0};
function bgmLoad(){return BGM.wait||(BGM.wait=packFetch("voice/bgm.mp3").then(r=>{if(!r.ok)throw r.status;return r.blob();})
  .then(b=>BGM.url=URL.createObjectURL(b)).catch(()=>{BGM.wait=null;return null;}));}
function bgmVol(){const v=Math.max(0,Math.min(1,SET.mvol));if(!BGM.el)return;if(BGM.g){BGM.g.gain.value=v;BGM.el.volume=1;}else BGM.el.volume=v;}
async function bgmStart(){BGM.want=true;if(!SET.music)return;const u=await bgmLoad();if(!u||!BGM.want||!SET.music)return;
  /* through WebAudio so the volume also works on iPhone */
  if(!BGM.el){BGM.el=new Audio(u);BGM.el.loop=true;const a=VOICE.ctx();if(a){try{BGM.g=a.createGain();a.createMediaElementSource(BGM.el).connect(BGM.g);BGM.g.connect(a.destination);}catch(e){BGM.g=null;}}}
  bgmVol();if(BGM.el.paused){BGM.el.currentTime=0;BGM.el.play().catch(()=>{});}}
function bgmStop(){BGM.want=false;BGM.tok++;if(BGM.el)BGM.el.pause();}
/* the countdown begins: a random start line, then the music */
function voiceMatchStart(){bgmStop();const tok=BGM.tok;VOICE.play(VOICE_START[Math.floor(Math.random()*VOICE_START.length)],"spx").then(()=>{if(tok===BGM.tok)bgmStart();});}
/* the music stops when the match ends or the table is left; it pauses while the page is hidden */
setInterval(()=>{if(!BGM.want)return;const cd=$("countdown"),tb=$("table");if((cd&&!cd.hidden))return;if((G&&G.over)||(tb&&tb.hidden))bgmStop();},800);
document.addEventListener("visibilitychange",()=>{if(!BGM.el)return;if(document.hidden)BGM.el.pause();else if(BGM.want&&SET.music)BGM.el.play().catch(()=>{});});
{const _rs=resumeSaved;resumeSaved=function(){const r=_rs.apply(this,arguments);setTimeout(()=>{if(G&&G.players&&!G.over&&$("table")&&!$("table").hidden)bgmStart();},300);return r;};}

/* the music is fetched as soon as the page opens, so a match never waits for it */
setTimeout(bgmLoad,1500);

/* ---- the 8 sounds this player picked (kept in the profile, so they go to the server with it) ---- */
const myVoices=()=>{const v=loadProf().voices;return Array.isArray(v)?v.filter(id=>VOICE_LBL[id]).slice(0,VOICE_PICK_MAX):[];};
function saveVoices(list){const p=loadProf();p.voices=list.slice(0,VOICE_PICK_MAX);saveProf(p);}

/* ---- sending: 2 a turn, 5 seconds apart; the opponent's sounds can be muted ---- */
const VS={key:null,n:0,last:0,mute:false,tab:"emo"};
const vsKey=()=>G&&G.players?G.turnNo+"/"+G.active:"";
function voiceLeft(){if(VS.key!==vsKey()){VS.key=vsKey();VS.n=0;}return VOICE_TURN_MAX-VS.n;}
const voiceWait=()=>Math.max(0,VS.last+VOICE_GAP-Date.now());
function voiceSend(id){if(!VOICE_LBL[id]||!G||!G.players||voiceLeft()<=0||voiceWait()>0)return false;
  VS.n++;VS.last=Date.now();meSay("🔊 "+VOICE_LBL[id]);VOICE.play(id,"me");return true;}
/* a sound from the other player (online play) */
function voiceIn(id){if(!VOICE_LBL[id]||VS.mute)return;speak("🔊 "+VOICE_LBL[id]);VOICE.play(id,"opp");}

/* ---- chat window: อีโมจิ / เสียง tabs ---- */
openChat=function(){if(!G||!G.players)return;const el=chatEl(),close=()=>{el.hidden=true;el.innerHTML="";clearInterval(VS.tick);};
  const sndHTML=()=>{const mine=myVoices(),left=voiceLeft(),w=voiceWait();
    if(!mine.length)return `<p class="ch-none">ยังไม่ได้เลือกเสียง — ไปเลือกได้ที่หน้าโปรไฟล์ (สูงสุด ${VOICE_PICK_MAX} เสียง)</p>`;
    const off=left<=0||w>0;
    return `<div class="ch-snd">${mine.map(id=>`<button type="button" data-vo="${id}" ${off?"disabled":""}>🔊 ${esc(VOICE_LBL[id])}</button>`).join("")}</div>
      <p class="ch-vnote">${left<=0?"เทิร์นนี้ส่งเสียงครบ 2 ครั้งแล้ว":w>0?`รออีก ${Math.ceil(w/1000)} วิ`:`เทิร์นนี้ส่งเสียงได้อีก ${left} ครั้ง`}</p>`;};
  const paint=ask=>{clearInterval(VS.tick);
    el.innerHTML=ask?`<div class="sheet ch-sheet" role="dialog" aria-modal="true" aria-label="ยอมแพ้"><h2>ยอมแพ้?</h2>
        <p>เกมนี้จะจบทันที และนับว่า <b>${esc(G.players[AI].name)}</b> ชนะ${G.turnNo<3?"<br><small>ยอมแพ้ก่อนเทิร์น 3 จะไม่ได้ EXP</small>":""}</p>
        <div class="row"><button class="btn primary" data-k="back" type="button">เล่นต่อ</button><button class="btn danger" data-k="yes" type="button">ยอมแพ้</button></div></div>`
      :`<div class="sheet ch-sheet" role="dialog" aria-modal="true" aria-label="ส่งอีโมจิ เสียง หรือข้อความ"><h2>ส่งอีโมจิ / เสียง</h2>
        <div class="ch-tabs" role="tablist"><button type="button" role="tab" data-tab="emo" aria-selected="${VS.tab==="emo"}">😀 อีโมจิ</button><button type="button" role="tab" data-tab="snd" aria-selected="${VS.tab==="snd"}">🔊 เสียง</button></div>
        <div class="ch-pane" data-pane="emo" ${VS.tab==="emo"?"":"hidden"}><div class="ch-emo">${EMOS.map(x=>`<button type="button" data-emo="${x}" aria-label="ส่ง ${x}">${x}</button>`).join("")}</div>
          <form class="ch-row" autocomplete="off"><input type="text" maxlength="60" placeholder="พิมพ์ข้อความ แล้วกดส่ง" aria-label="ข้อความ" enterkeyhint="send"><button class="btn primary" type="submit">ส่ง</button></form></div>
        <div class="ch-pane" data-pane="snd" ${VS.tab==="snd"?"":"hidden"}>${sndHTML()}</div>
        <div class="row"><button class="btn" data-k="close" type="button">ปิด</button>${G.over?"":'<button class="btn danger" data-k="give" type="button">ยอมแพ้</button>'}</div></div>`;
    const wire=()=>{el.querySelectorAll("[data-vo]").forEach(b=>b.addEventListener("click",()=>{if(voiceSend(b.dataset.vo))close();}));};
    el.querySelectorAll("[data-emo]").forEach(b=>b.addEventListener("click",()=>{close();meSay(b.dataset.emo);}));wire();
    el.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>{VS.tab=b.dataset.tab;paint(false);const t=el.querySelector(`[data-tab="${VS.tab}"]`);t&&t.focus({preventScroll:true});}));
    const f=el.querySelector("form");if(f)f.addEventListener("submit",e=>{e.preventDefault();const i=f.querySelector("input"),t=i.value.trim();if(!t){i.focus();return;}close();meSay(t);});
    el.querySelectorAll("[data-k]").forEach(b=>b.addEventListener("click",()=>{const k=b.dataset.k;
      if(k==="close")close();else if(k==="give")paint(true);else if(k==="back")paint(false);else if(k==="yes"){close();giveUp();}
      }));
    /* the wait counts down while the window is open */
    if(!ask&&VS.tab==="snd"&&voiceWait()>0)VS.tick=setInterval(()=>{const p=el.querySelector('[data-pane="snd"]');if(!p||el.hidden){clearInterval(VS.tick);return;}p.innerHTML=sndHTML();wire();if(voiceWait()<=0)clearInterval(VS.tick);},500);};
  paint(false);el.hidden=false;const f=el.querySelector(`[data-tab="${VS.tab}"]`);f&&f.focus({preventScroll:true});};

/* ---- SPX lines ---- */
const vCard=i=>CARDS[ALIAS[i]||i]||CARDS[i];
const vKhun=c=>c&&c.type==="Avatar"&&String(c.name).includes("ขุนพล")&&String(c.symbol||"").includes("ต่างชาติ");
const vBang=c=>c&&String(c.text||"").includes("บางระจัน");
/* a card was used from the hand (summoned, built or cast); onField: it is now on the field */
function voiceCard(p,inst,onField){if(!inst||!G||!G.players)return;const c=C(inst);if(!c)return;G.vFirst=G.vFirst||[{},{}];const f=G.vFirst[p];
  let id=null;
  if(c.name==="หนีคือยอดกลยุทธ์")id="flee";
  else if(c.name==="อย่าให้มีครั้งที่ 2")id="again";
  else if(vKhun(c)&&!f.kh){f.kh=1;id="samkok";}
  else if(vBang(c)&&!f.bg){f.bg=1;id="bangrajan";}
  if(vKhun(c))f.kh=1;if(vBang(c))f.bg=1;
  if(id)VOICE.play(id,"spx");}
{const _sc=showCast;showCast=async function(p,inst){voiceCard(p,inst,false);return _sc.apply(this,arguments);};}
{const _su=summonCore;summonCore=async function(p,uid){const inst=G.players[p].hand.find(i=>i.uid===uid);const r=await _su.apply(this,arguments);if(r&&inst)voiceCard(p,inst,true);return r;};}
{const _sf=summonFree;summonFree=async function(p,inst,from){const r=await _sf.apply(this,arguments);if(r&&from==="hand")voiceCard(p,inst,true);return r;};}
{const _bu=build;build=async function(p,uid){const inst=G.players[p].hand.find(i=>i.uid===uid);const r=await _bu.apply(this,arguments);if(r&&inst)voiceCard(p,inst,false);return r;};}
{const _ng=newGame;newGame=async function(){VS.key=null;VS.n=0;VS.last=0;VS.mute=false;return _ng.apply(this,arguments);};}

/* the clips a match may play, loaded with the card pictures */
function voicePreload(decks){const ids=new Set([...myVoices(),...VOICE_START]);
  for(const d of decks)for(const p of [...d.main.map(x=>x[0]),...d.life]){const c=vCard(p);if(!c)continue;
    if(c.name==="หนีคือยอดกลยุทธ์")ids.add("flee");if(c.name==="อย่าให้มีครั้งที่ 2")ids.add("again");if(vKhun(c))ids.add("samkok");if(vBang(c))ids.add("bangrajan");}
  return [...ids];}

/* ---- settings: a separate switch and volume for voices ---- */
{const _rs=renderSettings;renderSettings=function(){_rs();const g=document.querySelector("#pgBody .st-group");if(!g)return;
  g.insertAdjacentHTML("beforeend",`<div class="st-row"><span>เสียงพูด<small>เสียงอีโมจิที่ส่งในเกม · เสียงเริ่มเกม · เสียงตอนใช้การ์ดบางใบ</small></span><button type="button" class="st-sw${SET.voice?" on":""}" data-set="voice" aria-pressed="${SET.voice}"><i></i><span>${SET.voice?"เปิด":"ปิด"}</span></button></div>
    <div class="st-row"><span>ความดังเสียงพูด</span><input type="range" min="0" max="100" step="5" value="${Math.round(SET.vvol*100)}" data-set="vvol" aria-label="ความดังเสียงพูด" ${SET.voice?"":"disabled"}></div>
    <div class="st-row"><span>เพลงพื้นหลัง<small>เล่นเบาๆ ระหว่างแมตช์ หลังเสียงเริ่มเกม</small></span><button type="button" class="st-sw${SET.music?" on":""}" data-set="music" aria-pressed="${SET.music}"><i></i><span>${SET.music?"เปิด":"ปิด"}</span></button></div>
    <div class="st-row"><span>ความดังเพลง</span><input type="range" min="0" max="100" step="5" value="${Math.round(SET.mvol*100)}" data-set="mvol" aria-label="ความดังเพลงพื้นหลัง" ${SET.music?"":"disabled"}></div>`);};}
/* settings has no match running: the music plays for 4 seconds to try the volume */
let BGM_TRY=0;
function bgmTry(){bgmStart();clearTimeout(BGM_TRY);BGM_TRY=setTimeout(()=>{if(!(G&&G.players&&!G.over&&$("table")&&!$("table").hidden))bgmStop();},4000);}
document.addEventListener("click",e=>{const b=e.target.closest('#page [data-set="voice"],#page [data-set="music"]');if(!b||PG.kind!=="settings")return;
  if(b.dataset.set==="voice"){SET.voice=!SET.voice;saveSet();if(SET.voice)VOICE.play("v03","test");}
  else{SET.music=!SET.music;saveSet();if(SET.music)bgmTry();else bgmStop();}},true);
document.addEventListener("input",e=>{const r=e.target.closest('#page input[data-set="vvol"],#page input[data-set="mvol"]');if(!r)return;
  if(r.dataset.set==="vvol")SET.vvol=(+r.value)/100;else{SET.mvol=(+r.value)/100;bgmVol();}saveSet();});
document.addEventListener("change",e=>{const r=e.target.closest('#page input[data-set="vvol"],#page input[data-set="mvol"]');if(!r)return;if(r.dataset.set==="vvol")VOICE.play("v03","test");else bgmTry();});

/* ---- profile page: pick the 8 sounds ---- */
const VP={open:false,sel:null};
function voicePickHTML(){const sel=VP.sel;
  return `<div class="vp-ov" role="dialog" aria-modal="true" aria-label="เลือกเสียงอีโมจิ"><div class="sheet vp-sheet">
    <h2>เลือกเสียงอีโมจิ <small>${sel.length}/${VOICE_PICK_MAX}</small></h2>
    <p class="vp-hint">แตะชื่อเพื่อเลือก/เอาออก · กด ▶ เพื่อลองฟัง</p>
    <div class="vp-grid">${VOICE_EMO.map(([id,l])=>{const k=sel.indexOf(id),on=k>=0,full=!on&&sel.length>=VOICE_PICK_MAX;
      return `<div class="vp-it${on?" on":""}"><button type="button" class="vp-play" data-vplay="${id}" aria-label="ลองฟัง ${esc(l)}">▶</button><button type="button" class="vp-name" data-vpick="${id}" aria-pressed="${on}" ${full?"disabled":""}>${on?`<b>${k+1}</b>`:""}${esc(l)}</button></div>`;}).join("")}</div>
    <div class="row"><button class="btn" type="button" data-vp="cancel">ยกเลิก</button><button class="btn" type="button" data-vp="clear">ล้าง</button><button class="btn primary" type="button" data-vp="save">บันทึก</button></div></div></div>`;}
function voicePickPaint(){const ov=$("pgOv");if(!ov)return;ov.innerHTML=VP.open?voicePickHTML():"";}
{const _rmd=renderMyDeck;renderMyDeck=function(){_rmd();const card=document.querySelector("#pgBody .pr-card .pr-info");if(!card)return;const n=myVoices().length;
  card.insertAdjacentHTML("beforeend",`<button type="button" class="db-btn pr-voice" data-vp="open">🔊<span>เสียงอีโมจิ ${n}/${VOICE_PICK_MAX}</span></button>`);if(VP.open)voicePickPaint();};}
document.addEventListener("click",e=>{if(PG.kind!=="mydeck")return;const pl=e.target.closest("[data-vplay]");if(pl){VOICE.play(pl.dataset.vplay,"test");return;}
  const pk=e.target.closest("[data-vpick]");if(pk){const id=pk.dataset.vpick,k=VP.sel.indexOf(id);if(k>=0)VP.sel.splice(k,1);else if(VP.sel.length<VOICE_PICK_MAX){VP.sel.push(id);VOICE.play(id,"test");}
    const y=document.querySelector(".vp-grid")?document.querySelector(".vp-grid").scrollTop:0;voicePickPaint();const g=document.querySelector(".vp-grid");if(g)g.scrollTop=y;const nb=document.querySelector(`[data-vpick="${id}"]`);nb&&nb.focus({preventScroll:true});return;}
  const b=e.target.closest("[data-vp]");if(!b)return;const a=b.dataset.vp;
  if(a==="open"){VP.open=true;VP.sel=myVoices();voicePickPaint();}
  else if(a==="cancel"){VP.open=false;voicePickPaint();}
  else if(a==="clear"){VP.sel=[];voicePickPaint();}
  else if(a==="save"){saveVoices(VP.sel);VP.open=false;voicePickPaint();renderPage();}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&VP.open&&PG.kind==="mydeck"){VP.open=false;voicePickPaint();}});

/* ================= v119: zone popups, React icon, timers, Hell abilities, mute on the opponent's picture ================= */

/* ---- React icon: a thick arrow curving over to the right ---- */
ICON.React=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.6 20.2C4.2 12.6 8.6 8.3 15.4 8.6" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round"/><path d="M13.2 3.6L22 10.4 13 14.6z" fill="currentColor"/></svg>`;

/* ---- cards going to the Dark Dimension (เนรเทศ) or milled into Hell (ธรณีสูบ): both players see them ----
   The popup has its own spot (not the card popup or the dialog), closes by itself, and queues one after another. */
const ZPOP={q:Promise.resolve(),seen:null,g:null,pend:[],t:0};
function zpShow(kind,title,cards,sub,by){const stay=(by==null?seenBy():by)!==HUMAN,tk=tkNow();
  ZPOP.q=ZPOP.q.then(()=>new Promise(res=>{
    let el=$("zonePop");if(!el){el=document.createElement("div");el.id="zonePop";el.hidden=true;document.body.appendChild(el);}
    el.className="zp zp-"+kind;
    el.innerHTML=`<div class="zp-box" data-tk="${tk}" role="dialog" aria-label="${esc(title)}"><span class="zp-band" aria-hidden="true">${kind==="dark"?"DARK DIMENSION":"HELL"}</span>
      <h3>${esc(title)}</h3><div class="zp-cards">${cards.map(c=>`<figure>${cardHTML(c,{big:true})}<figcaption>${esc(C(c).name)}</figcaption></figure>`).join("")}</div>
      ${sub?`<p class="zp-sub">${esc(sub)}</p>`:""}<button type="button" class="rv-like zp-ok">${ICON.Like}<span>ไปต่อ</span></button></div>`;
    el.hidden=false;let t=0;
    const done=()=>{if(el.hidden)return;clearTimeout(t);el.hidden=true;el.innerHTML="";res();};
    el.querySelector(".zp-ok").onclick=done;el.onclick=e=>{if(e.target===el)done();};
    if(!stay)t=setTimeout(done,2600+cards.length*900);}));
  return ZPOP.q;}
/* new cards in the Dark Dimension, from any card effect */
function zpWatch(){if(!G||!G.players)return;const D=[...(G.players[0].dark||[]),...(G.players[1].dark||[])];
  if(ZPOP.g!==G){ZPOP.g=G;ZPOP.seen=new Set(D.map(c=>c.uid));ZPOP.pend=[];return;}
  const fresh=D.filter(c=>!ZPOP.seen.has(c.uid));if(!fresh.length)return;fresh.forEach(c=>ZPOP.seen.add(c.uid));
  ZPOP.pend.push(...fresh);clearTimeout(ZPOP.t);
  ZPOP.t=setTimeout(()=>{const L=ZPOP.pend;ZPOP.pend=[];if(L.length&&G&&!G.over)zpShow("dark",`เนรเทศ ${L.length} ใบ`,L,"ไปอยู่ในมิติมืดของเจ้าของการ์ด");},80);}
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{zpWatch();}catch(e){}return r;};}

/* ---- turns left on cards that stay only for a while: a blue box with a clock at the card's top right ---- */
const CLOCK_SVG=`<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3"/><path d="M12 7v5.5l3.5 2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`;
function turnsLeft(i){if(!i||!G||!G.players)return null;
  if(i.print==="BT01-049"&&i.placedTurn!=null&&G.lands.includes(i))return i.placedTurn+4-G.turnNo;   /* มวยทะเลลลลลล: 4 turns */
  if(i.doomTurn!=null&&i.doomTurn>=G.turnNo)return i.doomTurn-G.turnNo+1;                             /* destroyed at the end of that turn */
  if(i.borrowed!=null&&i.borrowUntil!=null&&i.borrowUntil>=G.turnNo)return i.borrowUntil-G.turnNo+1;  /* borrowed: goes back at the end of that turn */
  return null;}
{const _ch=cardHTML;cardHTML=function(i){let h=_ch.apply(this,arguments);try{const n=turnsLeft(i);
    if(n!=null&&n>0)h=h.replace(/<\/(\w+)>\s*$/,`<span class="t-left" title="อยู่บนสนามได้อีก ${n} เทิร์น" aria-label="เหลือ ${n} เทิร์น">${CLOCK_SVG}<b>${n}</b></span></$1>`);}catch(e){}return h;};}

/* ---- Hell window: cards with a "สั่งใช้ จากนรก" ability get their button right under the card ---- */
{const _sh=showHell;showHell=function(p){const r=_sh.apply(this,arguments);try{if(p===HUMAN)hellAbilButtons();}catch(e){}return r;};}
function hellAbilButtons(){const md=$("modal");if(!md||md.hidden)return;const P=G.players[HUMAN];
  for(const fig of md.querySelectorAll(".hell-cards figure")){const el=fig.querySelector("[data-puid],[data-uid]");if(!el)continue;
    const uid=el.dataset.puid||el.dataset.uid,x=P.hell.find(i=>i.uid===uid);if(!x)continue;
    for(const {a,i} of abilsFor(HUMAN,x)){if(a.zone!=="hell")continue;
      const why=G.over?"เกมจบแล้ว":G.active!==HUMAN||UI.busy||UI.mode?"ใช้ได้ในเทิร์นของเรา":a.why(HUMAN,x);
      const b=document.createElement("button");b.type="button";b.className="btn sm hab-btn"+(why?" off":"");b.textContent="สั่งใช้";
      b.title=why||a.label;b.setAttribute("aria-label",(why?"ใช้ไม่ได้: "+why+" · ":"")+a.label);
      if(why){b.disabled=true;fig.insertAdjacentHTML("beforeend",`<small class="hab-why">${esc(why)}</small>`);}
      else b.onclick=()=>{const close=[...md.querySelectorAll("button")].find(x=>x.textContent.trim()==="ปิด");if(close)close.click();else md.hidden=true;setTimeout(()=>onAct("xab:"+i+":"+uid),60);};
      fig.appendChild(b);}}}

/* ---- the opponent's sounds: tap their picture to mute / unmute ---- */
function zwToast(t){let el=$("zwToast");if(!el){el=document.createElement("div");el.id="zwToast";el.setAttribute("role","status");document.body.appendChild(el);}
  el.textContent=t;el.classList.remove("on");void el.offsetWidth;el.classList.add("on");clearTimeout(el._t);el._t=setTimeout(()=>el.classList.remove("on"),1800);}
showProfile=function(p){if(p===AI&&G&&G.players){VS.mute=!VS.mute;zwToast(VS.mute?"🔇 ปิดเสียงที่ฝ่ายตรงข้ามส่งมาแล้ว":"🔈 เปิดเสียงฝ่ายตรงข้ามแล้ว");render();return;}openChat();};
{const _ph=profileHTML;profileHTML=function(p){let h=_ph.apply(this,arguments);if(p===AI&&VS.mute)h=h.replace(/<\/button>\s*$/,`<i class="pf-mute" title="ปิดเสียงฝ่ายตรงข้ามอยู่ — แตะรูปเพื่อเปิด">🔇</i></button>`);return h;};}
