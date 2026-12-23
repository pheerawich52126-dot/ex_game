/**
 * ============================================================================
 * 10-bot-ai-and-patches.js (ต้นฉบับ index.html บรรทัด 16424–20888)
 * ============================================================================
 * หน้าที่:
 *   1) ระบบบุคลิก AI Bot 6 แบบ (PERSONAS / BRAIN)
 *   2) แพตช์ปรับปรุงความสามารถการ์ดและระบบต่าง ๆ (v112–v339) แบบ Monkey-Patching ท้ายสคริปต์
 *   3) ระบบ Manual Cloud Save, เช็กอินรายวัน 30 วัน, อีเวนต์, สุ่มเลือกการ์ดตามเลเวล
 *   4) ระบบส่องโปรไฟล์ผู้เล่นอื่น, สมุดโชว์ (4 ชั้น: SEC/PR/CPR/USEC), และ Supabase Adapter
 *
 * หลักการทำงาน:
 *   - BRAIN: ครอบชั้นการตัดสินใจของบอทเดิม โดยจำการ์ดล้างสนามของคู่แข่ง เก็บการ์ด React ไว้ใช้จังหวะสำคัญ
 *     และเลือกไม่ทิ้งการ์ดสำคัญจ่าย GEM ถ้ามีการ์ดอื่นจ่ายแทนได้
 *   - Pattern แบบ Monkey-Patching ({const _fn = fn; fn = function(){...}}) เพื่อต่อยอด/แก้ไขบั๊ก
 *     ของฟังก์ชันเดิมและกฎการ์ดแต่ละชุดโดยไม่แก้โค้ดฐานด้านบน (ไล่ตั้งแต่ v112 ถึง v339)
 *   - Supabase Adapter: รองรับตาราง/Real-time Channels ด้วย Firebase Token + โหมดจำลองบน localhost
 *
 * สัญลักษณ์สำคัญ:
 *   PERSONAS, BRAIN, DAILY, WQ, LVP, pfView, tcForceCloudSave (จากโมดูล 05)
 * ============================================================================
 */

/* ================= bot personalities (v118) =================
   Each match the bot gets one of 6 personalities, picked at random. The card rules of the old bot stay;
   on top of them a "brain" decides when to hold cards, which React cards to keep, what to attack,
   and when hitting LIFE is worth the card it gives the opponent. The bot only knows what a player would know:
   hand and deck sizes, face-up cards, and cards the opponent has used. */
const PERSONAS=[
  {id:"rookie",name:"มือใหม่",stars:1,desc:"เพิ่งหัดเล่น ลงทุกอย่างที่ลงได้ บางทีก็ลืมใช้รีแอค",
    err:.45,aggro:.6,trade:0,removal:1,lifeHold:0,reactKeep:false,hold:false,look:false,chat:.5,
    lines:{hi:["สวัสดีครับ เพิ่งหัดเล่นนะ","เบาๆ หน่อยนะบอส"],life:["ตีบ้านได้ด้วยเหรอ!","ลองตีดู"],oops:["เอ๊ะ ลืมไปเลย","กดผิดๆ"],react:["ใช้อันนี้ได้ใช่ไหม"]}},
  {id:"brave",name:"กล้าได้กล้าเสีย",stars:2,desc:"บุกไม่ยั้ง แลกได้แลก ตีบ้านทุกครั้งที่เปิด",
    err:0,aggro:.9,trade:-.3,removal:1.3,lifeHold:0,reactKeep:false,hold:false,look:true,chat:.7,
    lines:{hi:["มาเลย ไม่กลัว!","วันนี้บุกอย่างเดียว"],life:["ลุยบ้านเลย!","ไม่มีใครกันแล้ว ตีโลด"],trade:["แลกก็แลก!","ตายเป็นตาย"],react:["สวนกลับ!"]}},
  {id:"troll",name:"สายปั่น",stars:2,desc:"ใช้รีแอคทุกจังหวะ ชอบกวนใจ พูดเยอะ",
    err:0,aggro:.6,trade:.3,removal:1.5,lifeHold:0,reactKeep:false,hold:false,look:true,chat:1,reactAll:true,
    lines:{hi:["มาๆ มาโดนปั่น","วันนี้ซีจะกวนให้ปวดหัว"],life:["บ้านใครเอ่ย","ก๊อกๆ มีใครอยู่ไหม"],react:["ไม่ให้ง่ายๆ หรอก","หยุดก่อน!","แอ๊ะ ไม่ได้!"],hold:["ใจเย็นๆ ค่อยเป็นค่อยไป"]}},
  {id:"wreck",name:"สายทำลาย",stars:3,desc:"เล็งฆ่าตัวเก่งที่สุดของเราก่อนเสมอ",
    err:0,aggro:.7,trade:.4,removal:2,lifeHold:0,reactKeep:false,hold:false,look:true,chat:.6,
    lines:{hi:["ตัวไหนเก่ง ตัวนั้นตาย","มาดูกันว่าใครเหลือ"],kill:["ตัวเก่งต้องไปก่อน","พังซะ!"],life:["ไม่เหลือใครแล้วนี่"],react:["ยังไม่จบ!"]}},
  {id:"careful",name:"รอบคอบ",stars:3,desc:"ไม่ลงเกินจำเป็น เก็บรีแอคไว้สวนกลับ ตีบ้านเมื่อคุ้ม",
    err:0,aggro:.45,trade:.8,removal:1.5,lifeHold:.3,reactKeep:true,hold:true,look:true,chat:.6,
    lines:{hi:["ค่อยๆ เล่นกันนะบอส","ไม่รีบ ไม่พลาด"],hold:["เก็บไว้ก่อน ยังไม่ถึงเวลา","ดองไว้ก่อน"],nolife:["ยังไม่ตีบ้านหรอก เดี๋ยวบอสได้การ์ดฟรี","รอให้ชัวร์ก่อน"],life:["ได้จังหวะแล้ว"],react:["รอจังหวะนี้แหละ"]}},
  {id:"brain",name:"นักวิเคราะห์",stars:4,desc:"คิดล่วงหน้า นับว่าปิดเกมได้ไหม จำการ์ดที่เราเคยใช้",
    err:0,aggro:.55,trade:.6,removal:1.5,lifeHold:.25,reactKeep:true,hold:true,look:true,chat:.6,
    lines:{hi:["คำนวณไว้หมดแล้ว","มาดูกันว่าใครคิดไกลกว่า"],hold:["ลงตอนนี้ไม่คุ้ม","รอเทิร์นปิดเกม"],nolife:["ตีตอนนี้บอสได้การ์ดเพิ่ม ไม่คุ้ม"],life:["ปิดเกมได้ในสองเทิร์น ลุย"],lethal:["นับแล้ว พอดีเป๊ะ!","จบเกมเทิร์นนี้"],react:["คาดไว้แล้ว"]}}];
const BRAIN={},BMEM={};
const personaOf=p=>BRAIN[p]||null;
function bSay(p,k,chance){const X=personaOf(p);if(!X||p!==AI)return;const L=X.lines[k];if(!L||Math.random()>(chance==null?X.chat:chance))return;speak(pick(L));}
const bErr=X=>X&&X.err>0&&Math.random()<X.err;
const bLife=p=>G.players[p].life.filter(l=>!l.up).length;
const bPow=p=>G.players[p].field.reduce((s,u)=>s+Math.max(0,power(u,p)),0);
const bVal=(u,p)=>keepValue(u,p)+Math.max(0,power(u,p))*.25;

/* ---- what the opponent has shown: the analyst remembers board wipes ---- */
const WIPE_PRINTS=new Set(["SD02-016","SD04-017"]);
const isWipe=c=>c&&(WIPE_PRINTS.has(c.print)||/ทำลาย\s*Avatar[^\n]{0,30}ทั้งหมด/.test(c.text||""));
function bSeen(p,inst){const m=BMEM[p]=BMEM[p]||{seen:[],wipe:0};const c=C(inst);if(!c)return;m.seen.push(c.print);if(isWipe(c))m.wipe++;}
{const _sc=showCast;showCast=async function(p,inst){try{bSeen(p,inst);}catch(e){}return _sc.apply(this,arguments);};}

/* ---- paying: careful players do not throw React cards away as GEM while other cards can pay ---- */
{const _ap=autoPay;autoPay=function(p,cost,ex){const X=personaOf(p);if(!X||!X.reactKeep||!G||!G.players)return _ap.apply(this,arguments);
  const P=G.players[p],keep=P.hand.filter(i=>C(i)&&C(i).subtype==="React"&&i.uid!==ex);if(!keep.length||P.hand.length-keep.length<1)return _ap.apply(this,arguments);
  const saved=P.hand.slice();P.hand=P.hand.filter(i=>!keep.includes(i));let r;try{r=_ap.apply(this,arguments);}finally{P.hand=saved;}
  return r||_ap.apply(this,arguments);};}

/* ---- main phase: the card rules propose a move, the brain may hold the card back ---- */
function bFinishing(p){const o=opp(p),O=G.players[o];return bLife(o)<=2||(!O.field.length&&bLife(o)<=G.players[p].field.length+1);}
function bVeto(p,X,a){
  if(!a||a.do!=="summon"||!X.hold)return null;
  const P=G.players[p],o=opp(p),O=G.players[o];
  if(bFinishing(p)||G.turnNo<=2)return null;                       /* the window to finish the game: everything goes down */
  if(P.field.length<O.field.length||bPow(p)<bPow(o)+3)return null;  /* behind or even on the board: build up */
  const wipe=X.look&&BMEM[o]&&BMEM[o].wipe;
  const cap=wipe?2:3;
  if(P.field.length>=cap)return "hold";
  const pay=(a.pay||[]).length;if(P.hand.length-pay-1<1&&P.field.length>=2)return "hold";  /* keep a card for React / payments */
  return null;}
/* every brain step falls back to the old rules if it throws, so a bug never stalls the bot */
const bWarn=e=>{try{console.warn("brain",e);}catch(_){}};
{const _bn=botNext;const brainNext=function(p){const X=personaOf(p);
  if(bErr(X)&&Math.random()<.35){bSay(p,"oops",.4);return null;}   /* the rookie ends the turn early now and then */
  const P=G.players[p],hidden=[];
  try{for(let k=0;k<6;k++){const a=_bn(p);if(!a)return X.err>=.3?null:bGuard(p);const v=bVeto(p,X,a);if(!v)return a;
      const i=P.hand.findIndex(x=>x.uid===a.id);if(i<0)return a;hidden.push([i,P.hand[i]]);P.hand.splice(i,1);}
    return null;}
  finally{for(const [i,x] of hidden.reverse())if(!P.hand.includes(x))P.hand.splice(Math.min(i,P.hand.length),0,x);
    if(hidden.length&&G.brainHeld!==G.turnNo){G.brainHeld=G.turnNo;bSay(p,"hold");}}};
  botNext=function(p=AI){if(!personaOf(p)||!G||!G.players)return _bn.apply(this,arguments);try{return brainNext(p);}catch(e){bWarn(e);return _bn(p);}};}

/* the old rules leave the board empty when no summon scores above 0; a body on the field still keeps LIFE safe */
function bGuard(p){const P=G.players[p],O=G.players[opp(p)];if(P.field.length>=2||!O.field.length&&P.field.length)return null;
  if(!fieldRoom(p))return null;const c=P.hand.filter(i=>isAv(i)&&!summonCheck(p,i)).map(i=>({i,pay:autoPay(p,C(i).cost,i.uid)})).filter(x=>x.pay)
    .sort((a,b)=>((C(b.i).power||0)-b.pay.length*.8)-((C(a.i).power||0)-a.pay.length*.8))[0];
  return c?{do:"summon",id:c.i.uid,pay:c.pay.map(x=>x.uid)}:null;}

/* ---- React: careful players keep React cards for a moment that matters; the rookie may forget ---- */
function bReactWorth(me,ev){const o=opp(me),P=G.players[me];
  if(ev.kind!=="attack")return true;
  if(ev.target==="life")return bLife(me)<=2||P.life.every(l=>l.up);
  const t=findUnit(ev.target);if(!t)return true;return bVal(t.u,me)>=3||power(ev.attacker,o)>=5||bLife(me)<=1;}
{const _mb=makeBot;makeBot=function(me){const b=_mb.apply(this,arguments);const _cr=b.chooseReact;
  b.chooseReact=async function(ev,opts){const X=personaOf(me);let r=await _cr.call(this,ev,opts);if(!X)return r;try{
    if(r&&bErr(X)){bSay(me,"oops",.5);return null;}
    if(r&&X.reactKeep&&!bReactWorth(me,ev))return null;
    /* สายปั่น: a React it may use goes out most of the time */
    if(!r&&X.reactAll&&opts.length&&Math.random()<.6)r=opts[0];
    if(r)bSay(me,"react",.7);}catch(e){bWarn(e);}return r;};
  /* removal: the destroyers and the analyst aim at the most valuable enemy, not just the strongest */
  const _pu=b.pickUnit;
  b.pickUnit=async function(prompt,list,o){const X=personaOf(me);try{if(X&&X.removal>=1.5&&o&&o.kind==="debuff"&&!(this.hint.target&&list.some(x=>x.uid===this.hint.target))){
      const th=list.filter(u=>{const f=findUnit(u.uid);return f&&f.p!==me;});if(th.length)return th.slice().sort((a,b)=>bVal(b,opp(me))-bVal(a,opp(me)))[0];}}catch(e){bWarn(e);}
    return _pu.apply(this,arguments);};
  return b;};}

/* ---- battle ---- */
async function bBoard(p){const P=G.players[p];
  for(const t of P.field.filter(u=>u.print==="SD04-004"&&!u.tapped&&!ridersOf(u).length)){const r=P.field.find(u=>RIDERS.has(u.print)&&u.tapped&&canBoard(t,u));if(r)await board(p,r.uid,t.uid);}}
/* hit LIFE now? each flip may give the opponent a card, so a slow trickle helps them */
function bLifeGo(p,X,n){const o=opp(p),O=G.players[o],P=G.players[p],R=bLife(o);
  if(R===0||n>=R+1)return "lethal";
  if(!X.lifeHold)return "go";
  if(G.turnNo>=18||O.deck.length<=6)return "go";                     /* late game: no time to wait */
  const reach=n+P.hand.filter(i=>isAv(i)).length;                     /* attackers now + Avatars that could join next turn */
  if(X.look&&R+1-n<=reach)return "go";                                /* the analyst: finishes within two turns */
  if(R-n<=1||O.hand.length>=5||P.field.length>=3)return "go";
  if(n===1&&R>=3&&Math.random()<X.lifeHold)return "wait";
  if(R>=4&&O.hand.length<=1&&Math.random()<X.lifeHold*.6)return "wait";
  return "go";}
function bAttackers(p){return G.players[p].field.filter(u=>!u.tapped&&!attackCheck(p,u.uid,null));}
async function brainBattle(p){const X=personaOf(p),o=opp(p),P=G.players[p],O=G.players[o];const skip=new Set();let saidLife=false,lifePlan=null;
  for(let k=0;k<8&&!G.over;k++){await bBoard(p);
    const A=bAttackers(p).filter(u=>!skip.has(u.uid));if(!A.length)break;
    /* the opponent has no Avatar: LIFE, or their Constructs */
    if(!O.field.length){
      const L=A.filter(u=>(power(u,p)>0||prn(u)==="SD05-001")&&!attackCheck(p,u.uid,"life")).sort((a,b)=>bVal(a,p)-bVal(b,p));
      if(L.length){if(!lifePlan)lifePlan=bLifeGo(p,X,L.length);
        if(lifePlan!=="wait"){if(!saidLife){saidLife=true;if(lifePlan==="lethal")bSay(p,"lethal",1);else bSay(p,"life");}await attack(p,L[0].uid,"life");await sleep(600);continue;}
        if(!saidLife){saidLife=true;bSay(p,"nolife",1);}}
      const a=A.sort((x,y)=>power(y,p)-power(x,p))[0],pa=power(a,p);
      const kc=(O.cons||[]).filter(x=>consPower(x)<pa&&!attackCheck(p,a.uid,x.uid)).sort((x,y)=>consPower(y)-consPower(x))[0];
      if(kc){await attack(p,a.uid,kc.uid);await sleep(600);continue;}
      break;}
    /* each target gets the weakest attacker that beats it, so the big ones stay free for big targets */
    let best=null;const oCards=O.hand.length;
    const atk=A.map(a=>{const pa=power(a,p)+(a.print==="SD01-002"?2:0)+(prn(a)==="SD05-001"&&!noAbil(a)?tappedCount()+(a.tapped?0:1):0);
      /* allies with สามัคคี / same-colour แทงหลัง lend their power, as the old bot counted */
      const help=P.field.filter(u=>u!==a&&!u.tapped&&(hasKW(u,"สามัคคี")||(hasKW(u,"แทงหลัง")&&colorsOf(u).some(c=>isCol(a,c))))).reduce((s,u)=>s+power(u,p)+(hasKW(u,"สามัคคี")?0:1),0);
      return {a,pa,help,va:bVal(a,p)};}).sort((x,y)=>x.pa-y.pa);
    const consider=(a,t,s)=>{if(!best||s>best.s)best={a,t,s};};
    for(const t of O.field){const pt=power(t,o),vt=bVal(t,o),clear=O.field.length===1?X.aggro*1.4:0;
      const ok=atk.filter(x=>!attackCheck(p,x.a.uid,t.uid));
      const w=ok.find(x=>x.pa>pt||(x.pa===pt&&hasKW(x.a,"ลูกฮึด")&&!hasKW(t,"ลูกฮึด")));
      if(w){let s=vt*X.removal+clear+1-bTrap(p,w.a,w.pa-pt);if(X.reactKeep&&w.pa-pt<=1&&oCards>0&&ok.some(x=>x.pa-pt>=2))s-=.5;consider(w.a,t.uid,s);continue;}
      const h=ok.find(x=>x.help&&x.pa+x.help>pt);if(h){consider(h.a,t.uid,vt*X.removal+clear+.4-bTrap(p,h.a,h.pa+h.help-pt));continue;}
      /* a tie loses our attacker too: the brave take trades lightly, the careful weigh them heavily */
      const e=ok.find(x=>x.pa===pt);if(e){const ahead=P.field.length-O.field.length;consider(e.a,t.uid,vt*X.removal+clear-e.va*(1+.3*X.trade)+(ahead>0?.8:ahead<0?-.6:0));}}
    for(const x of atk){if(hasKW(x.a,"เตะไข่")&&x.pa>0&&!attackCheck(p,x.a.uid,"life"))consider(x.a,"life",bLife(o)===0?99:1.5+X.aggro-bTrap(p,x.a,9));
      for(const c of O.cons||[])if(consPower(c)<x.pa&&!attackCheck(p,x.a.uid,c.uid))consider(x.a,c.uid,(C(c).cost||1)*.8);}
    if(X.err&&Math.random()<X.err*.5){bSay(p,"oops",.3);break;}
    if(X.err&&best&&Math.random()<X.err){const r=A[Math.floor(Math.random()*A.length)],ts=O.field.filter(t=>!attackCheck(p,r.uid,t.uid));if(ts.length)best={a:r,t:pick(ts).uid,s:0};}
    const need=X.trade<0?-.15:X.trade>=.8?.25:0;
    if(!best||best.s<need)break;
    if(best.t!=="life"){const tu=O.field.find(t=>t.uid===best.t);if(tu&&power(tu,o)===power(best.a,p))bSay(p,"trade",.6);else if(tu&&bVal(tu,o)>=4)bSay(p,"kill",.6);}
    await attack(p,best.a.uid,best.t);await sleep(600);
    if(!P.field.includes(best.a))continue;if(!best.a.tapped)skip.add(best.a.uid);}}
{const _bb=botBattle;botBattle=async function(p=AI){if(!personaOf(p))return _bb.apply(this,arguments);try{return await brainBattle(p);}catch(e){bWarn(e);if(!G.over&&G.phase==="battle")return _bb(p);}};}

/* ---- picking the personality: a new one each match; it is kept in the save for a resumed game ---- */
let PERSONA_NEXT=null;
const personaById=id=>PERSONAS.find(x=>x.id===id)||null;
function personaTag(X){return X?`${X.name} ${"★".repeat(X.stars)}`:"";}
{const _sm=startMatch;startMatch=function(){PERSONA_NEXT=NET.on?null:pick(window.PERSONA_FORCE?PERSONAS.filter(x=>x.stars>=3):PERSONAS);return _sm.apply(this,arguments);};}
/* dev tests set window.__brainP0 / __brainP1 to a personality id ("off" = the old bot) */
{const _ng=newGame;newGame=async function(){BRAIN[AI]=NET.on?null:PERSONA_NEXT||pick(PERSONAS);PERSONA_NEXT=null;delete BRAIN[HUMAN];
  if(window.__brainP1)BRAIN[AI]=personaById(window.__brainP1);if(window.__brainP0)BRAIN[HUMAN]=personaById(window.__brainP0);if(!BRAIN[AI])delete BRAIN[AI];BMEM[0]={seen:[],wipe:0};BMEM[1]={seen:[],wipe:0};
  /* the new G exists as soon as newGame starts; it waits on the mulligan before it returns */
  const r=_ng.apply(this,arguments);if(G&&G.players&&BRAIN[AI]){G.persona=BRAIN[AI].id;/* the personality stays hidden from the player */setTimeout(()=>bSay(AI,"hi",1),1500);}return r;};}
{const _rs=resumeSaved;resumeSaved=function(){const r=_rs.apply(this,arguments);try{if(G&&G.persona)BRAIN[AI]=personaById(G.persona);}catch(e){}return r;};}
/* the personality plays by the brain, not by Claude */
setTimeout(()=>samplePromise.then(()=>{if(aiMode==="claude"){aiMode="bot";try{renderAI();}catch(e){}}}),0);


/* ---- one card popup at a time: a popup opened while another is up waits its turn.
   Before, the second one replaced the first, and whatever waited on the first never went on (the game hung).
   A popup wiped by another window (the attack window shares the spot) counts as closed, so nothing waits on it forever. ---- */
{const _rv=reveal;let q=Promise.resolve();
  const run=(inst,o)=>{const pr=_rv(inst,o),el=$("reveal");let box=el&&!el.hidden?el.querySelector(".rv-box"):null;
    return new Promise(res=>{let done=false;pr.then(v=>{done=true;res(v);},()=>{done=true;res(null);});
      const chk=()=>{if(done)return;if(!box){if(el&&!el.hidden)box=el.querySelector(".rv-box");}
        else if(!box.isConnected){done=true;res(o&&o.choices?null:"ok");return;}setTimeout(chk,300);};setTimeout(chk,300);});};
  reveal=function(inst,o){const go=()=>run(inst,o);const pr=q.then(go,go);q=pr.catch(()=>{});return pr;};}

/* ================= doubled prints (v112) — loads last, after LV_CARDS / PRMO_MAP exist =================
   Each pair below is one card printed twice. The left print is taken off every card list (builder, bag, gacha, salt, starters)
   and owned copies / decks move to the right print. The left print stays in CARDS, since several kept prints use its logic through ALIAS. */
const DUP_GONE={"SD05-019":"BT01-035","SD05-020":"BT01-041","SD06-014":"KD01-018","BT02-054":"KD01-018","BT01-040":"SD07-017",
  "BT05-074":"SD08-021","SD08-022":"BT07-074","SD08-010":"BT03-015"};
ALIAS["KD01-018"]="SD06-014";
/* ไปเลยมอนตี้ now reads like the KD01 print */
for(const o of [CARDS["SD06-014"],CARD_DB.find(c=>c.print==="SD06-014")])if(o){o.subtype="React";o.text="เมื่อ Avatar อีกฝ่ายประกาศโจมตี : Avatar ที่โจมตี POWER ลดลงตามจำนวนการ์ดบนสนามและบนมือฝ่ายเราใบละ 2";}
for(let k=CARD_DB.length-1;k>=0;k--)if(DUP_GONE[CARD_DB[k].print])CARD_DB.splice(k,1);
const dupTo=p=>DUP_GONE[p]||p;
for(const d of Object.values(STARTERS)){const m=new Map();for(const [p,q] of d.main)m.set(dupTo(p),(m.get(dupTo(p))||0)+q);d.main=[...m];d.life=d.life.map(dupTo);}
for(const k in LV_CARDS)LV_CARDS[k]=dupTo(LV_CARDS[k]);
for(const k in PRMO_MAP)PRMO_MAP[k]=dupTo(PRMO_MAP[k]);
/* saved collections and decks */
function dupMigColl(c){let ch=false;
  for(const p of Object.keys(c.cards))if(DUP_GONE[p]){c.cards[DUP_GONE[p]]=(c.cards[DUP_GONE[p]]||0)+c.cards[p];delete c.cards[p];ch=true;}
  /* a secret rare whose kept print has no secret art comes back as a SECR salt card */
  for(const p of Object.keys(c.secr))if(DUP_GONE[p]){const to=DUP_GONE[p];if(CARDS[to]&&CARDS[to].scr)c.secr[to]=(c.secr[to]||0)+c.secr[p];else if(c.secr[p])c.salt.SECR=(c.salt.SECR||0)+c.secr[p];delete c.secr[p];ch=true;}
  for(const k of Object.keys(c.alts)){const i=k.lastIndexOf("-"),p=k.slice(0,i);if(DUP_GONE[p]){const nk=DUP_GONE[p]+k.slice(i);c.alts[nk]=(c.alts[nk]||0)+c.alts[k];delete c.alts[k];ch=true;}}
  return ch;}
function dupMigDeck(d){let ch=false;if(Array.isArray(d.main)){const m=new Map();for(const [p,q] of d.main){if(DUP_GONE[p])ch=true;m.set(dupTo(p),(m.get(dupTo(p))||0)+q);}if(ch)d.main=[...m];}
  if(Array.isArray(d.life)&&d.life.some(p=>DUP_GONE[p])){d.life=d.life.map(dupTo);ch=true;}return ch;}
{const _lc=loadColl;loadColl=function(){const c=_lc();if(dupMigColl(c))saveColl(c);return c;};}
{const _cd=customDecks;customDecks=function(){const L=_cd();if(L.filter(dupMigDeck).length)saveCustomDecks(L);return L;};}
/* BT11 cards load after x_core4, so their two-colour GEM is set here: คนเช็ดโต๊ะอัศวินโต๊ะกลม pays with red or blue GEM */
GEM_COLS_MULTI["BT11-050"]=["แดง","ฟ้า"];
for(const o of [CARDS["BT11-050"],CARD_DB.find(c=>c.print==="BT11-050")])if(o){o.gemColors=GEM_COLS_MULTI["BT11-050"];delete o.gemColor;}
/* BT11 pictures: base cards in pack/BT11.json, secret rares in SECR, the PR / CPR art of BT11-042 in SPEC */
if(!PACK_SETS.includes("BT11"))PACK_SETS.splice(PACK_SETS.indexOf("SECR"),0,"BT11");
for(const k of ["BT11-042-PR","BT11-042-CPR"])if(!SPEC_KEYS.includes(k))SPEC_KEYS.push(k);
/* v130: the starter sets, BT01–02, CC and KD also come in image packs (the website takes at most 1,000 files) */
for(const s of ["SD01","SD02","SD03","SD04","SD05","SD06","SD07","SD08","SD09","BT01","BT02","CC01","CC02","KD01","KD02","KD03","KD04"])if(!PACK_SETS.includes(s))PACK_SETS.splice(PACK_SETS.indexOf("SECR"),0,s);

/* ================= v136: fixes from the test round (loads last) ================= */

/* ---- a new match always shows the board (after the lesson or a room the board was left hidden) ---- */
{const _sm=startMatch;startMatch=function(){const t=$("table");if(t)t.hidden=false;return _sm.apply(this,arguments);};}

/* ---- online: one result per game ----
   The host names each game; a game's result is recorded once on each side, however many times the
   finished board arrives again (a reload, a late update, "เล่นอีกตา" pressed first). */
{const nid=()=>{if(netHost()&&G&&G.players&&!G.netId)G.netId=(NET.code||"x")+"-"+Date.now().toString(36);};
  const _ng=newGame;newGame=function(){const r=_ng.apply(this,arguments);nid();Promise.resolve(r).then(nid,()=>{});return r;};}
const NET_REC_KEY="botcg-netrec";
{const _rm=recordMatch;recordMatch=function(){if(G&&G.netId){const k=G.netId+":"+(NET.role==="host"?"h":"g");let L=[];try{L=JSON.parse(localStorage.getItem(NET_REC_KEY)||"[]");}catch(e){}
    if(L.includes(k))return;L.unshift(k);try{localStorage.setItem(NET_REC_KEY,JSON.stringify(L.slice(0,40)));}catch(e){}}
  return _rm.apply(this,arguments);};}
/* the friend went back to the room: the finished game's board no longer pulls them back */
{const _b=netBackToRoom;netBackToRoom=function(){if(netGuest()||NET.role==="guest")NET.doneId=G&&G.netId||NET.doneId||null;return _b.apply(this,arguments);};}
{const _a=netApplyState;netApplyState=function(v){if(NET.doneId&&typeof v==="string"&&v.includes(NET.doneId))return;return _a.apply(this,arguments);};}
/* the friend's game counts as normal difficulty (no hard-mode bonus left over from a bot game) */
{const _h=NET_H.start;NET_H.start=async function(){UI.diff="normal";return _h.apply(this,arguments);};}

/* ---- online: giving up ends the game for both ---- */
{const _g=giveUp;giveUp=function(){if(netGuest()){if(!G||G.over)return;netSend("giveup",{});zwToast("กำลังยอมแพ้…");return;}return _g.apply(this,arguments);};}
NET_H.giveup=()=>{if(!netHost()||!G||G.over)return;G.giveUp=true;log(PN(AI)+"ยอมแพ้","ai");endGame(HUMAN,PN(AI)+"ยอมแพ้");};

/* ---- the menu's "เกมใหม่": online it means leaving the game (a loss), in the lesson it means leaving the lesson ---- */
document.addEventListener("click",e=>{const b=e.target.closest("#btnNew");if(!b)return;
  if(TUT.on){e.preventDefault();e.stopImmediatePropagation();$("menu").hidden=true;const q=document.querySelector('#tutBox [data-tut="quit"]');if(q)q.click();return;}
  if(!NET.on)return;e.preventDefault();e.stopImmediatePropagation();$("menu").hidden=true;
  if(!G||G.over)return;
  modalAsk("ออกจากเกม?",`<p>ออกตอนนี้นับว่า <b>${esc(PN(AI).trim())}</b> ชนะ</p>`,[["เล่นต่อ",false],["ออกจากเกม",true,"danger"]]).then(v=>{if(v)giveUp();});},true);
setInterval(()=>{const b=$("btnNew");if(!b)return;const t=NET.on?"ออกจากเกม":TUT.on?"ออกจากบทเรียน":"เกมใหม่";if(b.textContent!==t)b.textContent=t;},1000);

/* ---- popups one at a time: a new question waits until the one on screen is answered ----
   (before, a second popup took over the first and the game waited for an answer that could never come) */
/* v154: it only waits while the popup on screen is still one of these questions — a screen that drew its own popup over it (the lesson's deck pick) no longer blocks the next question */
{const _ma=modalAsk;let last=null,seq=0;
  const busy=()=>{const m=$("modal");return !!(m&&!m.hidden&&m.querySelector(".sheet[data-mq]"));};
  const shut=()=>new Promise(r=>{const t=setInterval(()=>{if(!busy()){clearInterval(t);r();}},200);});
  modalAsk=function(){const a=arguments,self=this,prev=last;
    const p=(async()=>{if(prev&&busy())await Promise.race([prev,shut()]);const r=_ma.apply(self,a);const sh=$("modal")&&$("modal").querySelector(".sheet");if(sh)sh.dataset.mq=++seq;return r;})();
    last=p.catch(()=>{});return p;};}

/* ---- v137: the in-game menu has a sound settings button (music on/off and volume, voice volume) ---- */
setTimeout(()=>{const nb=$("btnNew");if(!nb||$("btnSnd"))return;const b=document.createElement("button");b.className="btn sm";b.id="btnSnd";b.type="button";b.textContent="ตั้งค่าเสียง";nb.parentNode.insertBefore(b,nb);},0);
const gsHTML=()=>`<div class="gs-box">
  <div class="gs-row"><span>เพลงพื้นหลัง</span><button type="button" class="gs-sw${SET.music?" on":""}" data-gs="music" aria-pressed="${!!SET.music}">${SET.music?"เปิด":"ปิด"}</button></div>
  <label class="gs-row"><span>ความดังเพลง</span><input type="range" min="0" max="100" step="5" value="${Math.round(SET.mvol*100)}" data-gs="mvol" ${SET.music?"":"disabled"}></label>
  <label class="gs-row"><span>ความดังเสียงพูด</span><input type="range" min="0" max="100" step="5" value="${Math.round((SET.vvol==null?1:SET.vvol)*100)}" data-gs="vvol"></label></div>`;
document.addEventListener("click",e=>{if(!e.target.closest("#btnSnd"))return;e.preventDefault();$("menu").hidden=true;modalAsk("ตั้งค่าเสียง",gsHTML(),[["ปิด",true,"primary"]]);});
document.addEventListener("click",e=>{const b=e.target.closest('#modal [data-gs="music"]');if(!b)return;e.preventDefault();SET.music=!SET.music;saveSet();
  if(SET.music)bgmStart();else bgmStop();const box=b.closest(".gs-box");if(box)box.outerHTML=gsHTML();});
document.addEventListener("input",e=>{const r=e.target.closest('#modal input[data-gs]');if(!r)return;if(r.dataset.gs==="mvol"){SET.mvol=(+r.value)/100;bgmVol();}else SET.vvol=(+r.value)/100;saveSet();});
document.addEventListener("change",e=>{const r=e.target.closest('#modal input[data-gs="vvol"]');if(r)VOICE.play("v03","test");});

/* ---- v138: every level reached gives one free card of the player's choice (C, R, SR or UR); levels already reached count too ---- */
const LVP_RARE=["C","R","SR","UR"];
const lvPickLeft=s=>{s=s||loadStats();return Math.max(0,(s.level||1)-1-(s.lvPickUsed||0));};
{const _b=lvBadgeN;lvBadgeN=function(s){return _b.apply(this,arguments)+lvPickLeft(s);};}
{const _lb=lvBodyHTML;lvBodyHTML=function(){const h=_lb.apply(this,arguments),n=lvPickLeft();
  const row=`<div class="lvp-bar${n?" on":""}"><span class="lvp-ic" aria-hidden="true">🎁</span><span class="lvp-tx"><b>เลือกการ์ดฟรี ${n} ใบ</b><small>ทุกเลเวลเลือกได้ 1 ใบ · ระดับ C ถึง UR ใบไหนก็ได้</small></span>${n?'<button type="button" class="db-btn save" data-lvpick="1">เลือกการ์ด</button>':'<i class="lv-ok">เลือกครบแล้ว</i>'}</div>`;
  return h.replace('<ol class="lv-list">',row+'<ol class="lv-list">');};}
const LVP={r:"all",q:"",fresh:true};
function lvpPool(){const col=loadColl(),q=LVP.q.toLowerCase();return CARD_DB.filter(c=>c.type!=="Token"&&LVP_RARE.includes(c.rare)&&(LVP.r==="all"||c.rare===LVP.r)
  &&(!LVP.fresh||!ownedN(c.print,col))&&(!q||c.name.toLowerCase().includes(q)||c.print.toLowerCase().includes(q))).sort((a,b)=>LVP_RARE.indexOf(b.rare)-LVP_RARE.indexOf(a.rare)||a.print.localeCompare(b.print));}
function lvpGridHTML(){const L=lvpPool(),col=loadColl();if(!L.length)return '<p class="pg-empty">ไม่พบการ์ด</p>';
  return `<div class="bag-grid lvp-grid">${L.slice(0,300).map(c=>`<button type="button" class="bag-card lvp-card r-${c.rare}" data-lvp="${c.print}" title="${esc(c.name)}"><img src="${IMG(c.print)}" alt="${esc(c.name)}" loading="lazy"><span class="lvp-cap"><span class="ga-rare r-${c.rare}">${c.rare}</span>${esc(c.name)}${ownedN(c.print,col)?' <small>(มีแล้ว)</small>':""}</span></button>`).join("")}</div>${L.length>300?`<p class="pg-empty">แสดง 300 ใบแรก — พิมพ์ชื่อเพื่อค้นหา</p>`:""}`;}
function lvpHTML(){const n=lvPickLeft(),chip=(k,t)=>`<button type="button" class="lvp-r${LVP.r===k?" on":""}" data-lvpr="${k}">${t}</button>`;
  return `<div class="pg-panel lvp-top"><p class="lvp-left">เลือกได้อีก <b>${n}</b> ใบ</p>
    <div class="lvp-tools">${chip("all","ทั้งหมด")}${LVP_RARE.map(k=>chip(k,k)).join("")}
      <label class="lvp-fresh"><input type="checkbox" data-lvpfresh="1" ${LVP.fresh?"checked":""}> เฉพาะที่ยังไม่มี</label>
      <input class="db-search lvp-q" id="lvpQ" placeholder="ค้นชื่อการ์ด" value="${esc(LVP.q)}"></div></div>
    <div class="pg-panel" id="lvpGrid">${lvpGridHTML()}</div>`;}
{const _rp=renderPage;renderPage=function(full){if(PG.kind==="lvpick"){if(full||!document.querySelector("#page .lvp-page"))$("page").innerHTML=`<div class="pg-sheet lvp-page"><header class="pg-head"><button type="button" class="db-btn" data-home="home">← หน้าแรก</button><h2 class="db-title"><span>เลือกการ์ดฟรี</span></h2><div class="pg-tools" id="pgTools"></div></header><section class="pg-body" id="pgBody"></section><div id="pgOv"></div></div>`;
    $("pgBody").innerHTML=lvpHTML();const q=$("lvpQ");if(q)q.oninput=e=>{LVP.q=e.target.value.trim();$("lvpGrid").innerHTML=lvpGridHTML();};return;}return _rp.apply(this,arguments);};}
document.addEventListener("click",e=>{const b=e.target.closest("#modal [data-lvpick]");if(!b)return;e.preventDefault();e.stopImmediatePropagation();
  const close=document.querySelector("#modal .row .btn");close&&close.click();for(const s of PACK_SETS)loadPack(s);showPage("lvpick");},true);
document.addEventListener("click",async e=>{if(PG.kind!=="lvpick"||!e.target.closest("#page"))return;
  const r=e.target.closest("[data-lvpr]");if(r){LVP.r=r.dataset.lvpr;renderPage();return;}
  const f=e.target.closest("[data-lvpfresh]");if(f){LVP.fresh=f.checked;$("lvpGrid").innerHTML=lvpGridHTML();return;}
  const c=e.target.closest("[data-lvp]");if(!c)return;const p=c.dataset.lvp,cd=CARDS[p];if(!cd||!lvPickLeft())return;
  const ok=await modalAsk("เลือกการ์ดใบนี้?",`<p><span class="ga-rare r-${cd.rare}">${cd.rare}</span> <b>${esc(cd.name)}</b></p>${ownedN(p)?'<p class="sh-warn">มีการ์ดนี้แล้ว — ได้เป็นการ์ดเกลือแทน</p>':""}`,[["เลือกใหม่",false],["รับการ์ดนี้",true,"primary"]]);
  if(!ok||!lvPickLeft())return;const s=loadStats();s.lvPickUsed=(s.lvPickUsed||0)+1;saveStats(s);
  const col=loadColl(),got=grantPull(col,{rare:cd.rare,print:p});saveColl(col);showReward([got],`เลือกการ์ดฟรี · เหลืออีก ${lvPickLeft()} ใบ`);});

/* ---- v138: a room needs one of the player's own decks ---- */
{const _r=netSetReady;netSetReady=function(on){if(on&&!netMyDeck()){zwToast("จัดเด็คของตัวเองก่อน (ใช้ได้เฉพาะการ์ดที่มี)");return;}return _r.apply(this,arguments);};}

/* ================= v139: someone is looking for a match → the player hears about it ================= */
const WQ={n:0,lastToast:0,bc:null,seen:new Map()};
async function wqCount(){if(MQ.bar||!netAvail())return 0;
  if(NET_DEV){if(!WQ.bc){WQ.bc=new BroadcastChannel("botcg-queue");WQ.bc.onmessage=e=>{const m=e.data;if(!m)return;if(m.kind==="q"&&m.uid!==netTabId()&&!m.room)WQ.seen.set(m.uid,Date.now());if(m.kind==="gone")WQ.seen.delete(m.uid);};}
    let n=0;for(const [u,t] of WQ.seen)if(Date.now()-t<6000)n++;else WQ.seen.delete(u);return n;}
  if(!ONL.user)return 0;
  const B="https://www.gstatic.com/firebasejs/10.12.2/";const [{getApp},F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-firestore.js")]);const fs=F.getFirestore(getApp());
  const q=await F.getDocs(F.query(F.collection(fs,"queue"),F.where("t",">",F.Timestamp.fromMillis(Date.now()-MQ_WAIT)),F.orderBy("t"),F.limit(20)));let n=0;
  q.forEach(d=>{const x=d.data();if(d.id!==ONL.user.uid&&!x.room&&x.seen&&x.seen.toMillis()>Date.now()-MQ_SEEN)n++;});return n;}
function wqPaint(){const b=document.querySelector('#home [data-home="match"]');if(!b)return;let t=b.querySelector(".hm-live");
  if(!WQ.n||MQ.bar){if(t)t.remove();return;}if(!t){t=document.createElement("span");t.className="hm-live";b.appendChild(t);}const s=`🔥 ${WQ.n} คนกำลังหาคู่`;if(t.textContent!==s)t.textContent=s;}
async function wqTick(){if(document.hidden)return;const inGame=G&&G.players&&!G.over&&$("table")&&!$("table").hidden&&(!$("home")||$("home").hidden)&&(!$("page")||$("page").hidden);
  if(inGame||MQ.bar||NET.on){WQ.n=0;wqPaint();return;}let n=0;try{n=await wqCount();}catch(e){netWarn("wq",e);return;}
  const was=WQ.n;WQ.n=n;wqPaint();
  if(n>0&&was===0&&Date.now()-WQ.lastToast>120000){WQ.lastToast=Date.now();zwToast(`🔥 มีคนกำลังหาคู่อยู่ — กด "จับคู่ทันที" แล้วดวลกันเลย`);}}
setInterval(wqTick,NET_DEV?3000:20000);setTimeout(wqTick,4000);
{const _h=showHome;showHome=function(){const r=_h.apply(this,arguments);try{wqPaint();dyPaintBtn();dyAuto();}catch(e){}return r;};}

/* ================= v139: daily check-in — one reward every 24 hours, 30 days a round ================= */
const DAILY=[{c:50},{c:50},{p:1},{c:60},{c:60},{p:1},{r:"SR"},{c:70},{c:70},{p:2},{c:80},{c:80},{p:2},{r:"UR"},{c:100},
  {c:100},{p:2},{c:100},{c:100},{p:3},{r:"UR"},{c:120},{c:120},{p:3},{c:150},{c:150},{p:4},{c:200},{c:200},{r:"SEC"}];

const TC_DAILY_KEY = "botcg_daily_claim_v3";
function tcGetDailyRecord(){
  const u = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || (loadProf()||{}).name || "guest";
  const isLogged = u && u.includes("#");
  const k = TC_DAILY_KEY + "_" + u.toLowerCase();
  let latestRec = { n: 0, claimedAt: 0 };

  const checkCandidate = (cand) => {
    if(cand && typeof cand === "object" && typeof cand.claimedAt === "number"){
      if(cand.claimedAt > (latestRec.claimedAt || 0)){
        latestRec = cand;
      }
    }
  };

  try {
    const raw = localStorage.getItem(k);
    if(raw) checkCandidate(JSON.parse(raw));
  } catch(e){}

  try {
    const s = typeof loadStats === "function" ? loadStats() : {};
    if(s && s.daily) checkCandidate(s.daily);
  } catch(e){}

  try {
    const rawAcc = localStorage.getItem(TC_USERS_KEY);
    if(rawAcc){
      const accounts = JSON.parse(rawAcc) || {};
      const acc = accounts[u.toLowerCase()];
      if(acc && acc.data && acc.data.stats){
        const ast = typeof acc.data.stats === "string" ? JSON.parse(acc.data.stats) : acc.data.stats;
        if(ast && ast.daily) checkCandidate(ast.daily);
      }
    }
  } catch(e){}

  // Only guest accounts should fall back to global TC_DAILY_KEY!
  // Logged-in accounts must strictly use their own record and NEVER leak from previous players
  if(!isLogged){
    try {
      const raw2 = localStorage.getItem(TC_DAILY_KEY);
      if(raw2) checkCandidate(JSON.parse(raw2));
    } catch(e){}
  }

  return latestRec;
}

function tcSaveDailyRecord(rec){
  const u = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || (loadProf()||{}).name || "guest";
  const k = TC_DAILY_KEY + "_" + u.toLowerCase();
  const str = JSON.stringify(rec);
  try { localStorage.setItem(k, str); } catch(e){}
  try { localStorage.setItem(TC_DAILY_KEY, str); } catch(e){}
  try {
    const s = loadStats();
    s.daily = rec;
    saveStats(s);
  } catch(e){}
  if(u && u.includes("#")){
    try {
      const accounts = tcGetAccounts();
      const ak = u.toLowerCase();
      if(accounts[ak]){
        accounts[ak].data = accounts[ak].data || {};
        const st = typeof accounts[ak].data.stats === "string" ? JSON.parse(accounts[ak].data.stats) : (accounts[ak].data.stats || {});
        st.daily = rec;
        accounts[ak].data.stats = JSON.stringify(st);
        tcSaveAccounts(accounts);
      }
    } catch(e){}
  }
}

const dyState = () => {
  const rec = tcGetDailyRecord();
  const day = rec.n || 0;
  const claimedAt = rec.claimedAt || 0;
  const now = Date.now();
  const WAIT_MS = 24 * 60 * 60 * 1000; // 24 Hours wait time
  const diff = now - claimedAt;
  const can = (claimedAt === 0) || (diff >= WAIT_MS);
  const timeLeftMs = Math.max(0, WAIT_MS - diff);
  const remH = Math.floor(timeLeftMs / 3600000);
  const remM = Math.floor((timeLeftMs % 3600000) / 60000);
  const next = (day >= 30) ? 1 : (day + 1);
  return {
    n: day,
    claimedAt,
    next: (day === 0) ? 1 : next,
    can,
    remH,
    remM,
    timeLeftMs
  };
};

const dyLabel=r=>r.c?`${r.c}`:r.p?`สุ่ม ${r.p} ใบ`:r.r==="SEC"?"การ์ด SEC":`การ์ด ${r.r}`;
const dyIcon=r=>r.c?coinIcon:r.r==="SEC"?'<span class="dy-sec">SEC</span>':r.r?`<span class="ga-rare r-${r.r}">${r.r}</span>`:'<span class="dy-pack">🃏</span>';

function dyHTML(){
  const st=dyState(), cur=st.n;
  const cells=DAILY.map((r,i)=>{
    const day=i+1;
    const got = day <= st.n;
    const today = st.can && day === st.next;
    return `<li class="dy-day${got?" got":""}${today?" now":""}${r.r==="SEC"?" big":""}"><small>วันที่ ${day}</small><span class="dy-ic">${dyIcon(r)}</span><b>${dyLabel(r)}</b>${got?'<i class="dy-ok">✓</i>':""}</li>`;
  }).join("");

  let bottomAction = "";
  if(st.can){
    bottomAction = `<button type="button" class="db-btn save dy-go" data-dygo="1">รับรางวัลวันที่ ${st.next}</button>`;
  } else {
    bottomAction = `<div style="text-align:center;padding:10px 12px;background:#f8fafc;border:2px solid #e2e8f0;border-radius:10px;">
      <b style="color:#0f172a;font-size:14px;display:block;margin-bottom:4px;">✓ รับรางวัลวันที่ ${cur} เรียบร้อยแล้ว</b>
      <span style="color:#64748b;font-size:13px;font-weight:700;">⏳ รออีก ${st.remH} ชม. ${st.remM} นาที เพื่อรับรางวัลวันที่ ${st.next}</span>
    </div>`;
  }

  return `<div class="dy-wrap"><p class="dy-sub">เข้าเกมรับรางวัลวันละ 1 ครั้ง · ต้องรอครบ 24 ชั่วโมงเพื่อรับวันถัดไป · ครบ 30 วันได้การ์ด SEC แล้วเริ่มรอบใหม่</p>
    <ol class="dy-grid">${cells}</ol>
    ${bottomAction}</div>`;
}

function showDaily(){
  modalAsk("เช็คอินรายวัน",dyHTML(),[["ปิด",true,"primary"]]).then(()=>{
    if(typeof tcUpdateAllCoinsUI === "function") tcUpdateAllCoinsUI();
    if($("home")&&!$("home").hidden) dyPaintBtn();
  });
}

function dyClaim(){
  const st=dyState();
  if(!st.can) return null;
  const day=st.next, r=DAILY[day-1];
  tcSaveDailyRecord({ n: day, claimedAt: Date.now() });
  const c=loadColl(), cards=[];
  if(r.c) c.coins += r.c;
  if(r.p) for(let i=0;i<r.p;i++){c.pity++;const g=gachaRoll(c.pity>=SEC_PITY);if(SEC_TIER.has(g.rare))c.pity=0;cards.push(grantPull(c,g));}
  if(r.r==="SEC") cards.push(grantPull(c,gachaRoll(true)));
  else if(r.r){const pool=[...new Set(gachaPools()[r.r]||[])].filter(p=>CARDS[p]);if(pool.length)cards.push(grantPull(c,{rare:r.r,print:pool[Math.floor(Math.random()*pool.length)]}));}
  saveColl(c);
  if(typeof tcUpdateAllCoinsUI === "function") tcUpdateAllCoinsUI();
  if(typeof tcForceCloudSave === "function") tcForceCloudSave();
  return {day,r,cards};
}

document.addEventListener("click",e=>{
  const b=e.target.closest("#modal [data-dygo]");
  if(!b)return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const res=dyClaim();
  if(!res)return;
  if(typeof SFX!=="undefined")SFX.play(res.cards.length?"flip":"draw");
  if(typeof tcUpdateAllCoinsUI === "function") tcUpdateAllCoinsUI();
  dyPaintBtn();
  if(res.cards.length){
    const close=document.querySelector("#modal .row .btn");
    close&&close.click();
    showReward(res.cards,`เช็คอินวันที่ ${res.day}`);
  } else if(res.r && typeof res.r.c === "number"){
    const close=document.querySelector("#modal .row .btn");
    close&&close.click();
    modalAsk("🎉 เช็คอินสำเร็จ!", `
      <div style="text-align:center;padding:16px 0;">
        <div style="font-size:52px;line-height:1;margin-bottom:12px;">💰</div>
        <b style="font-size:24px;color:#f59e0b;display:block;margin-bottom:8px;">+${fmtCoin(res.r.c)} Coins!</b>
        <p style="font-size:15px;color:#334155;margin:0 0 8px;">รับรางวัลเช็คอินวันที่ <b>${res.day}</b> เรียบร้อยแล้ว!</p>
        <span style="font-size:13.5px;color:#64748b;font-weight:700;">ยอดเงินปัจจุบันของคุณ: <b style="color:#0f172a;font-size:16px;">${fmtCoin(loadColl().coins)}</b> Coins</span>
      </div>
    `, [["รับทราบ", true, "primary"]]).then(()=>{
      if(typeof tcUpdateAllCoinsUI === "function") tcUpdateAllCoinsUI();
      dyPaintBtn();
    });
  } else {
    const w=document.querySelector("#modal .dy-wrap");
    if(w) w.outerHTML=dyHTML();
    zwToast(`รับรางวัลวันที่ ${res.day} เรียบร้อยแล้ว`);
  }
},true);

/* the calendar button in the home corner, with a red dot until today's reward is taken */
function dyPaintBtn(){
  const cr=document.querySelector("#home .hm-corner");
  if(!cr)return;
  let b=cr.querySelector('[data-home="daily"]');
  if(!b){
    b=document.createElement("button");
    b.type="button";
    b.className="hm-cbtn dy-btn";
    b.dataset.home="daily";
    b.setAttribute("aria-label","เช็คอินรายวัน");
    b.title="เช็คอินรายวัน";
    b.innerHTML='<span aria-hidden="true">📅</span>';
    cr.prepend(b);
  }
  b.classList.toggle("dot", dyState().can);
}

document.addEventListener("click",e=>{
  const b=e.target.closest('#home [data-home="daily"]');
  if(!b)return;
  e.preventDefault();
  e.stopImmediatePropagation();
  showDaily();
},true);

/* opens by itself on the home screen only if can claim */
let DY_AUTO_CHECKED = false;
function dyAuto(){
  if(DY_AUTO_CHECKED) return;
  const st = dyState();
  if(!st.can || MQ.bar) return;
  DY_AUTO_CHECKED = true;
  setTimeout(()=>{
    if($("home") && !$("home").hidden && $("modal").hidden && dyState().can) showDaily();
  }, 700);
}
setInterval(()=>{if($("home")&&!$("home").hidden)dyPaintBtn();},60000);

/* ================= v140: events — a button at the top left of the home screen; each event's gift is taken once per account =================
   To add an event: one more line in GAME_EVENTS. id must be new (it is what remembers who already took it).
   from / to: the days it runs (from 00:00 of "from" to 23:59 of "to"). gift: coins = money, sec = random SEC cards,
   pull = random cards at the normal rates, ur / sr = random cards of that rank, pick = cards the player chooses (any card but SEC), lv = EXP for that many levels.
   until (optional): the exact end, e.g. "2026-10-22T12:00:00+07:00" — then "to" is only shown when until is missing. */
const GAME_EVENTS=[
  {id:"open2026",title:"ฉลองเปิดเกม",text:"ขอบคุณที่มาเล่นด้วยกัน รับของขวัญได้ 1 ครั้งต่อบัญชี",from:"2026-10-20",to:"2026-11-30",gift:{coins:500,sec:1}},
  {id:"lost2026",title:"แจกคืนของหาย",text:"เนื่องจากเซิร์ฟเต็มครับ — รับได้ 1 ครั้งต่อบัญชี เลือกการ์ดที่อยากได้เองได้ 2 ใบ",from:"2026-10-21",to:"2026-10-22",until:"2026-10-22T12:00:00+07:00",gift:{coins:2000,pick:2}},
  {id:"time2026",title:"คืนเวลาให้",text:"เลเวลขึ้นทันที 5 เลเวล — รางวัลเลเวลที่ได้ กดรับต่อได้ที่หน้าโปรไฟล์ · รับได้ 1 ครั้งต่อบัญชี",from:"2026-10-21",to:"2026-10-22",until:"2026-10-22T12:00:00+07:00",gift:{lv:5}}];
const evDay=s=>{const [y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d);};
const evOn=e=>{const now=Date.now();return now>=evDay(e.from).getTime()&&now<(e.until?Date.parse(e.until):evDay(e.to).getTime()+864e5);};
const evGot=e=>!!(loadStats().evGot||{})[e.id];
const evActive=()=>GAME_EVENTS.filter(evOn);
const evThDate=s=>{const d=evDay(s);return d.getDate()+" "+["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."][d.getMonth()]+" "+(d.getFullYear()+543);};
function evGiftHTML(g){const out=[];if(g.coins)out.push(`<span class="ev-g">${coinIcon}<b>${g.coins.toLocaleString("th-TH")}</b></span>`);
  if(g.sec)out.push(`<span class="ev-g"><span class="dy-sec">SEC</span><b>${g.sec} ใบ</b></span>`);if(g.ur)out.push(`<span class="ev-g"><span class="ga-rare r-UR">UR</span><b>${g.ur} ใบ</b></span>`);
  if(g.sr)out.push(`<span class="ev-g"><span class="ga-rare r-SR">SR</span><b>${g.sr} ใบ</b></span>`);if(g.pull)out.push(`<span class="ev-g"><span class="dy-pack">🃏</span><b>สุ่ม ${g.pull} ใบ</b></span>`);
  if(g.lv)out.push(`<span class="ev-g"><span class="dy-pack">⭐</span><b>EXP +${g.lv} เลเวล</b></span>`);
  if(g.pick)out.push(`<span class="ev-g"><span class="dy-pack">👆</span><b>เลือกการ์ด ${g.pick} ใบ</b></span>`);return out.join("");}
/* the end of an event as people read it: the day, and the time when it ends at a set hour */
function evEndTxt(e){if(!e.until)return "ถึง "+evThDate(e.to);const d=new Date(Date.parse(e.until));
  return `หมดเขต ${d.getDate()} ${["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."][d.getMonth()]} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")} น.`;}
function evHTML(){const L=evActive();if(!L.length)return '<p class="pg-empty">ตอนนี้ยังไม่มีอีเวนต์</p>';
  return `<div class="ev-list">${L.map(e=>{const got=evGot(e);return `<div class="ev-card${got?" got":""}"><div class="ev-head"><b>${esc(e.title)}</b><small class="ev-end">${evEndTxt(e)}</small></div>
    ${e.text?`<p>${esc(e.text)}</p>`:""}<div class="ev-gifts">${evGiftHTML(e.gift||{})}</div>
    ${got?'<p class="ev-done">✓ รับแล้ว</p>':`<button type="button" class="db-btn save ev-go" data-evgo="${esc(e.id)}">รับของรางวัล</button>`}</div>`;}).join("")}</div>`;}
function showEvents(){const lv0=loadStats().level;modalAsk("อีเวนต์",evHTML(),[["ปิด",true,"primary"]]).then(()=>{if($("home")&&!$("home").hidden){if(loadStats().level!==lv0)showHome();else evPaintBtn();}});}
function evClaim(id,picks){const e=evActive().find(x=>x.id===id);if(!e||evGot(e))return null;if((e.gift||{}).pick&&!(Array.isArray(picks)&&picks.length===e.gift.pick))return null;const s=loadStats();s.evGot=s.evGot||{};s.evGot[e.id]=Date.now();saveStats(s);
  const g=e.gift||{},c=loadColl(),cards=[];if(g.coins)c.coins+=g.coins;
  for(let i=0;i<(g.sec||0);i++)cards.push(grantPull(c,gachaRoll(true)));
  for(const k of ["ur","sr"])for(let i=0;i<(g[k]||0);i++){const pool=[...new Set(gachaPools()[k.toUpperCase()]||[])].filter(p=>CARDS[p]);if(pool.length)cards.push(grantPull(c,{rare:k.toUpperCase(),print:pool[Math.floor(Math.random()*pool.length)]}));}
  for(let i=0;i<(g.pull||0);i++){c.pity++;const r=gachaRoll(c.pity>=SEC_PITY);if(SEC_TIER.has(r.rare))c.pity=0;cards.push(grantPull(c,r));}
  for(const p of picks||[])if(CARDS[p])cards.push(grantPull(c,{rare:CARDS[p].rare||"C",print:p}));
  /* EXP for g.lv whole levels from where the player is (the bar keeps its progress) */
  let lvUp=0;if(g.lv){const st=loadStats();let xp=0;for(let i=0;i<g.lv;i++)xp+=xpNeed(st.level+i);lvUp=gainXP(st,xp);saveStats(st);}
  saveColl(c);return {e,cards,coins:g.coins||0,lvUp};}
document.addEventListener("click",async e=>{const b=e.target.closest("#modal [data-evgo]");if(!b)return;e.preventDefault();e.stopImmediatePropagation();
  const ev=evActive().find(x=>x.id===b.dataset.evgo);let picks=null;if(ev&&(ev.gift||{}).pick){picks=await evPick(ev);if(!picks)return;}
  const res=evClaim(b.dataset.evgo,picks);if(!res)return;
  if(typeof SFX!=="undefined")SFX.play(res.cards.length?"flip":"draw");if(res.coins)zwToast(`ได้เงิน +${res.coins.toLocaleString("th-TH")}`);
  if(res.lvUp){zwToast(`เลเวลขึ้น ${res.lvUp} เลเวล! ตอนนี้ Lv.${loadStats().level} — รับรางวัลเลเวลได้ที่หน้าโปรไฟล์`);try{if(typeof onlNow==="function")onlNow();}catch(e){}}
  if(res.cards.length){const close=document.querySelector("#modal .row .btn");close&&close.click();showReward(res.cards,`${res.e.title}${res.coins?` · เงิน +${res.coins}`:""}`);}
  else{const w=document.querySelector("#modal .ev-list");if(w)w.outerHTML=evHTML();}},true);
/* the button: removed as requested */
function evPaintBtn(){const h=$("home");if(!h)return;let b=h.querySelector(".ev-btn");if(b)b.remove();}
document.addEventListener("click",e=>{const b=e.target.closest('#home [data-home="events"]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();showEvents();},true);
{const _h=showHome;showHome=function(){const r=_h.apply(this,arguments);try{evPaintBtn();}catch(e){}return r;};}

/* ---- v143: the old lobby is gone: anything that opened it opens the bot's difficulty → deck picker ---- */
showLobby=function(){showPick("bot");};
document.addEventListener("click",async e=>{const b=e.target.closest("#btnNew");if(!b||NET.on||TUT.on)return;e.preventDefault();e.stopImmediatePropagation();$("menu").hidden=true;
  if(G&&G.players&&!G.over){if(UI.aiBusy||G.phase==="setup"){log("รอให้จบตาของ"+PN(AI)+"หรือแจกการ์ดเสร็จก่อน แล้วค่อยเริ่มเกมใหม่","sys");render();return;}
    const ok=await modalAsk("เริ่มเกมใหม่?","<p>ออกจากเกมนี้ แล้วเลือกความยากกับเด็คใหม่</p><p><small>เกมที่เล่นอยู่จะไม่นับผล</small></p>",[["เล่นต่อ",false],["เริ่มเกมใหม่",true,"danger"]]);if(!ok)return;
    try{G.over={winner:null,why:"เริ่มเกมใหม่"};}catch(_){}}
  $("table").hidden=true;showPick("bot");},true);

/* ---- v144: an attacking card flies above the Land cards in the middle (its board half is lifted while it moves) ---- */
{const _l=lungeFx;lungeFx=async function(uid){const a=document.querySelector(`#table [data-uid="${uid}"]`),m=a&&a.closest(".mat,.ddp,.lifep");
  const keep=m?m.style.zIndex:"";if(m)m.style.zIndex="20";try{return await _l.apply(this,arguments);}finally{if(m)m.style.zIndex=keep;}};}

/* ---- v145: a card picture drawn before its picture pack has arrived fills in once the pack is there
   (rewards after a game showed an empty card: those cards come from any set, whose packs were not loaded yet) ---- */
{const PH="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const swap=()=>{document.querySelectorAll(`img[src^="${PH}#"]`).forEach(im=>{const p=im.getAttribute("src").slice(PH.length+1);if(PACK[p])im.src=PACK[p];});};
  const _img=IMG;IMG=function(p){const r=_img.apply(this,arguments);return r===PH?PH+"#"+String(p||""):r;};
  const _lp=loadPack;loadPack=function(s){const fresh=!PACK_ST[s],pr=_lp.apply(this,arguments);if(fresh)Promise.resolve(pr).then(()=>setTimeout(swap,0),()=>{});return pr;};}

/* ---- v146: Token วานร does not count toward the Avatar limit (the zone holds up to 6 with Tokens), so a full set of
   4 Avatars still leaves room for them — before, the Link of หนุมาน + นิลพัท gave no Token when 4 Avatars were out ---- */
summonToken=async function(p,n){const P=G.players[p];let k=0;
  for(;k<n&&P.field.length<Math.max(6,avCap(p))&&!G.over;k++){P.field.push({...mk("SD09-026"),tapped:false,mods:[],buffs:[]});render();await sleep(260);}
  if(k)log(`${PN(p)}อัญเชิญ Token วานร ${k} ใบ`,p===AI?"ai":"me");
  if(k<n&&!G.over)log(`Avatar Zone เต็ม (รวม Token สูงสุด ${Math.max(6,avCap(p))} ใบ) — อัญเชิญ Token ได้ ${k}/${n} ใบ`,"sys");
  await checkLink(p);return k;};

/* ---- v148: a deck's SEC pictures show on its cards during the game (and in every card window, which reads the same picture map) ---- */
{const _np=newPlayer;newPlayer=function(name,deckDef){const P=_np.apply(this,arguments);try{const A=deckDef&&Array.isArray(deckDef.arts)?deckDef.arts:[];
  for(const k of A){const p=artBase(k);if(!p)continue;const plain=i=>{const a=ART[i.uid];return !a||(a===artBase(a)&&!/^PRMO-/.test(a));};const inst=[...P.deck,...P.life].find(i=>(i.print===p||ALIAS[p]===i.print||ALIAS[i.print]===p||(ART[i.uid]&&artBase(ART[i.uid])===p))&&plain(i));if(inst)ART[inst.uid]=k;}}catch(e){}return P;};}

/* ---- v150: the battle music keeps going: if the phone silenced it (screen lock, a call or notification, another sound took the
   audio), it is brought back — every 2 s while a match runs, and at once on the next tap (iPhone only allows it after a tap) ---- */
{const wake=()=>{if(!BGM.want||!SET.music||!BGM.el||document.hidden)return;try{const a=VOICE.ctx();if(a&&a.state!=="running")a.resume().catch(()=>{});}catch(e){}
    if(BGM.el.paused||BGM.el.ended){BGM.el.loop=true;BGM.el.play().catch(()=>{});}};
  setInterval(wake,2000);document.addEventListener("pointerdown",wake,true);
  setTimeout(()=>{const _s=bgmStart;bgmStart=async function(){const r=await _s.apply(this,arguments);if(BGM.el&&!BGM.el.dataset.wake){BGM.el.dataset.wake=1;BGM.el.addEventListener("ended",()=>{if(BGM.want&&SET.music){BGM.el.currentTime=0;BGM.el.play().catch(()=>{});}});}return r;};},0);}

/* ---- v151: ready-made decks (เด็คลิสต์ / โปรไฟล์) have a ดูการ์ด button, like the shared decks ---- */
{const _t=mdTile;mdTile=function(d){const h=_t.apply(this,arguments);if(!d||!d.starter)return h;return h.replace('<div class="md-btns">','<div class="md-btns"><button type="button" class="db-btn" data-mdview="'+esc(d.id)+'">ดูการ์ด</button>');};}
document.addEventListener("click",async e=>{const b=e.target.closest("#page [data-mdview]");if(!b)return;e.preventDefault();e.stopImmediatePropagation();const d=starterDecks().find(x=>x.id===b.dataset.mdview);if(!d)return;
  const fig=(p,q)=>`<figure class="hc">${cardHTML({uid:"mv-"+p,print:p},{big:true})}<figcaption>${q>1?`<b>×${q}</b> `:""}${esc(CARDS[p].name)}</figcaption></figure>`;
  const main=d.main.filter(([p])=>CARDS[p]),life=d.life.filter(p=>CARDS[p]);
  const ok=await modalAsk(`${d.name||d.label||d.id} — เด็คสำเร็จรูป`,`<p class="hell-note">เด็คหลัก ${main.reduce((s,[,q])=>s+q,0)} ใบ</p><div class="hell-cards">${main.map(([p,q])=>fig(p,q)).join("")}</div><p class="hell-note">LIFE ${life.length} ใบ</p><div class="hell-cards">${life.map(p=>fig(p,1)).join("")}</div>`,[["ปิด",false],["คัดลอกไปจัด",true,"primary"]]);
  if(ok){const c=document.querySelector(`#page [data-md="edit"][data-id="${d.id}"]`);if(c)c.click();}},true);

/* ---- v152: React rules review ----
   · React cards used straight from the hand (no trigger: ฮึบ, ธาตุไฟแตก, รหัสดำ, นินจา, มะม่วง …) work in our Battle Phase too, between attacks
   · "เมื่อเข้าสู่ Battle Phase" (ตัดเน็ต) can be answered by the player entering Battle Phase as well, not only the other side ---- */
{const _w=xMagicWhy;xMagicWhy=function(p,inst){const c=C(inst),X=XM[c.print];
  if(c&&c.subtype==="React"&&X&&X.selfUse&&G&&G.active===p&&G.phase==="battle"){const ph=G.phase;G.phase="main";try{return _w.apply(this,arguments);}finally{G.phase=ph;}}
  return _w.apply(this,arguments);};}
X_PHASE.bstart.unshift(async p=>{if(!G.over)await xReactWindow(p,{kind:"battleStart",by:p});});

/* ---- v153: React cards that only answer a destruction / a save (รัททาทุยเกาะหน้า, เอาไปอยู่ด้วย, Skill : Second Energy, ขอจบรายการ …) never show in a React window; before, holding one crashed the window ---- */
for(const k of Object.keys(XR))if(typeof XR[k].when!=="function")XR[k].when=()=>false;

/* ---- v154: an online friend's summon — the card waiting for payment leaves as soon as the host has put it on the board (before, both showed until the host finished the summon) ---- */
{const _r=render;render=function(){const m=UI.mode;
  if(m&&m.kind==="pay"&&m.locked&&G&&G.players&&!G.players[HUMAN].hand.some(i=>i.uid===m.inst.uid))UI.mode=null;
  return _r.apply(this,arguments);};}

/* ---- v154: ตีแม่ / ตีพ่อ flip a LIFE only when they fall to Hell from an Avatar that wore them — not when paid as a cost, discarded or answered ---- */
let B01_WORN=new Set();
{const _r=render;render=function(){const out=_r.apply(this,arguments);
  if(G&&G.players){const w=new Set();for(const P of G.players)for(const u of P.field)for(const m of (u.mods||[]))if(m.print==="BT01-045"||m.print==="BT01-046")w.add(m.uid);B01_WORN=w;}
  return out;};}
{const _h=toHell;toHell=function(p,inst){
  if(inst&&(inst.print==="BT01-045"||inst.print==="BT01-046")){
    const worn=B01_WORN.has(inst.uid)||G.players.some(P=>P.field.some(u=>(u.mods||[]).some(m=>m.uid===inst.uid)));
    if(!worn){B01_MUTE=true;try{return _h.apply(this,arguments);}finally{B01_MUTE=false;}}}
  return _h.apply(this,arguments);};}
let B01_MUTE=false;
{const _f=flipOwnLife;flipOwnLife=function(){if(B01_MUTE)return;return _f.apply(this,arguments);};}

/* ---- v155: พิธีกรสารคดีดวงโบ๋ is Symbol คน on the card (the data said ปลา, so คุณฮาร์วี่ and other ปลา effects could take it) ---- */
{const c=CARD_DB.find(x=>x.print==="SD05-011");if(c)c.symbol="คน";if(typeof CARDS!=="undefined"&&CARDS["SD05-011"])CARDS["SD05-011"].symbol="คน";}

/* ---- v158: a yellow "สั่งใช้" on our own Avatar / Construct cards whose ability can be used now (ขึ้นรถถัง, คุ้มครองเพื่อน, every
   field/Construct ability) — tap it to use, as on Lands; before, these showed only after opening the card ---- */
{const _ta=tableActs;tableActs=function(uid,zone){const out=_ta.apply(this,arguments);if(!G||G.over)return out;const P=G.players[HUMAN];
  if(zone==="field"){const u=P.field.find(x=>x.uid===uid);if(!u||noAbil(u))return out;
    if(RIDERS.has(u.print)&&(G.phase==="main"||G.phase==="battle")){const ts=boardTargets(HUMAN,u);out.push({act:"board",sel:uid,label:u.print==="BT06-032"?"สั่งใช้: สวมใส่ เครื่องบิน Super Air":"สั่งใช้: ขึ้นรถถัง",w:ts.length?null:(u.print==="BT06-032"?"ไม่มี เครื่องบิน Super Air ฝ่ายเรา":"ไม่มีรถถังที่สวมใส่ได้")});}
    if(u.print==="SD05-005")out.push({act:"nurse",sel:uid,label:"สั่งใช้: คุ้มครองเพื่อน",w:nurseWhy(HUMAN,u)});
    for(const {a,i} of abilsFor(HUMAN,u))if((a.zone||"field")==="field")out.push({act:"ab:"+i,sel:uid,label:a.label,w:a.why(HUMAN,u)});}
  if(zone==="cons"){const k=(P.cons||[]).find(x=>x.uid===uid);if(!k)return out;for(const {a,i} of abilsFor(HUMAN,k))if(a.zone==="cons")out.push({act:"ab:"+i,sel:uid,label:a.label,w:a.why(HUMAN,k)});}
  return out;};}
{const _ch=cardHTML;cardHTML=function(inst,o){let h=_ch.apply(this,arguments);
  try{if(o&&(o.zone==="myField"||o.zone==="myCon")&&!o.big&&!o.static&&G&&G.players&&!h.includes('class="c-use"')){const b=useBtnHTML(inst,o.zone==="myField"?"field":"cons");
    if(b){const k=h.lastIndexOf("</");h=h.slice(0,k)+b+h.slice(k);}}}catch(e){}return h;};}

/* ---- v158: ยักษ์หินแผ่นดินใหญ่ (CC01-017) — when the other side's Magic picks one of our ยักษ์, it may lie down and take the Magic instead ---- */
function cc17Wrap(ag,me){if(!ag||ag.__cc17||typeof ag.pickUnit!=="function")return;const f=ag.pickUnit;ag.__cc17=1;
  ag.pickUnit=async function(title,cs,o){const r=await f.apply(this,arguments);
    try{const u=Array.isArray(r)?null:r,res=G&&G.res&&G.res[me];if(!u||!res||C(res).type!=="Magic"||G.over)return r;
      const o2=opp(me),O=G.players[o2];if(!O.field.includes(u)||!hasSym(u,"ยักษ์"))return r;
      const g=O.field.find(x=>x.print==="CC01-017"&&x!==u&&!x.tapped&&!noAbil(x)&&canTarget(x,me));if(!g)return r;
      const ok=await xYes(o2,g,"ยักษ์หินแผ่นดินใหญ่",`${C(res).name} เลือก ${C(u).name} — ให้ ยักษ์หินแผ่นดินใหญ่ นอน แล้วรับผลของ Magic นี้แทนไหม?`,()=>power(u,o2)>=power(g,o2)||(o&&o.kind)!=="buff");
      if(!ok)return r;g.tapped=true;log(`ยักษ์หินแผ่นดินใหญ่: เปลี่ยนเป้าหมายของ ${C(res).name} มาที่ตัวเอง`,o2===AI?"ai":"me");render();return g;}catch(e){return r;}};}
{const _r=render;render=function(){if(typeof agents!=="undefined"&&agents)for(const p of [0,1])cc17Wrap(agents[p],p);return _r.apply(this,arguments);};}

/* ---- v159: React in our own turn is dragged, not asked — when a React window opens in our turn (entering Battle Phase, a fight,
   a tap …) the game waits with a small bar on top: drag a glowing React card from the hand onto our side, or press ผ่าน.
   React cards used straight from the hand can be dragged any time in our Battle Phase too. The other side's turn still asks. ---- */
const RX={on:null};
const RX_WHAT={battleStart:"เข้าสู่ Battle Phase",fight:"กำลังต่อสู้",attack:"ประกาศโจมตี",summon:"อัญเชิญ",tap:"เปลี่ยนสภาพ Avatar",ability:"ใช้ความสามารถ"};
/* humanAgent is set up later in the page, so the hook goes on when a match starts */
function rxPatch(){if(humanAgent.__rx)return;humanAgent.__rx=1;const _cr=humanAgent.chooseReact;humanAgent.chooseReact=function(ev,opts){
  if(!G||G.active!==HUMAN||G.over||!opts||!opts.length||RX.on)return _cr.apply(this,arguments);
  return new Promise(res=>{RX.on={ev,opts,res};rxBar();render();});};}
function rxBar(){let b=$("rxBar");if(!b){b=document.createElement("div");b.id="rxBar";b.setAttribute("role","status");document.body.appendChild(b);}
  const ev=RX.on.ev;b.innerHTML=`<span class="rx-ic" aria-hidden="true">⚡</span><span class="rx-tx"><b>จังหวะใช้ React</b> · ${esc(RX_WHAT[ev.kind]||"ตอนนี้")} — ลากการ์ด React ที่เรืองแสงจากมือมาวางบนสนามเรา</span><button type="button" class="btn rx-pass" data-rxpass="1">ผ่าน</button>`;}
function rxDone(pick){const r=RX.on;if(!r)return;RX.on=null;const b=$("rxBar");if(b)b.remove();render();r.res(pick||null);}
document.addEventListener("click",e=>{if(e.target.closest("#rxBar [data-rxpass]"))rxDone(null);});
{const _cd=canDragNow;canDragNow=function(){if(RX.on)return true;if(G&&G.active===HUMAN&&!G.over&&G.phase==="battle"&&!UI.mode&&!UI.busy)return true;return _cd.apply(this,arguments);};}
{const _dt=dropTargets;dropTargets=function(uid){if(RX.on){if(!RX.on.opts.some(x=>x.uid===uid))return [];
    return ["#mat0 .z-mg","#mat0 .z-av"].map(s=>document.querySelector(s)).filter(Boolean).map(el=>({el,kind:"rx"}));}
  return _dt.apply(this,arguments);};}
{const _oa=onAct;onAct=async function(a){if(RX.on&&(a==="cast"||a==="rx")){const i=RX.on.opts.find(x=>x.uid===UI.selected);UI.selected=null;if(i){rxDone(i);return;}render();return;}return _oa.apply(this,arguments);};}
{const _r=render;render=function(){const out=_r.apply(this,arguments);
  try{const on=RX.on;document.querySelectorAll("#myHand .card[data-uid]").forEach(el=>el.classList.toggle("rx-ok",!!on&&on.opts.some(i=>i.uid===el.dataset.uid)));}catch(e){}return out;};}
/* the match ending or leaving while the bar is up lets the game go on */
{const _sm=startMatch;startMatch=function(){rxPatch();if(RX.on)rxDone(null);return _sm.apply(this,arguments);};}

/* ---- v160: card exits — a Normal Magic dissolves away after it resolves; a sacrificed card is slashed in half on a slant and fades;
   the Hell pile shows the card only once the effect is over ---- */
const XFX_HOLD=[0,0];
const xfxOn=()=>!RM&&!(typeof SET!=="undefined"&&SET&&SET.fx===false);
function xfxGhost(el,cls){const r=el.getBoundingClientRect();if(!r.width)return null;const g=el.cloneNode(true);g.removeAttribute("data-uid");g.classList.add("xfx-ghost");if(cls)g.classList.add(cls);
  Object.assign(g.style,{left:r.left+"px",top:r.top+"px",width:r.width+"px",height:r.height+"px",transform:getComputedStyle(el).transform==="none"?"":getComputedStyle(el).transform});$("fx").appendChild(g);return g;}
function xfxHold(p,ms){XFX_HOLD[p]=Math.max(XFX_HOLD[p],Date.now()+ms);setTimeout(()=>{const z=document.querySelector(`#mat${p} .z-hell`);if(z&&Date.now()>=XFX_HOLD[p])z.classList.remove("xfx-hold");},ms+30);}
{const _r=render;render=function(){const out=_r.apply(this,arguments);try{for(const p of [0,1]){const z=document.querySelector(`#mat${p} .z-hell`);if(z)z.classList.toggle("xfx-hold",Date.now()<XFX_HOLD[p]);}}catch(e){}return out;};}
/* Normal Magic: lifts, blurs and breaks into light */
function xfxDissolve(el,p){const g=xfxGhost(el,"xfx-dis");if(!g)return;const r=el.getBoundingClientRect();
  g.animate([{opacity:1,filter:"none",transform:"scale(1)"},{opacity:.9,filter:"brightness(1.6) saturate(.6)",transform:"scale(1.06) translateY(-6px)",offset:.3},{opacity:0,filter:"brightness(2.2) blur(7px)",transform:"scale(1.14) translateY(-18px)"}],{duration:720,easing:"ease-in",fill:"forwards"}).finished.then(()=>g.remove(),()=>g.remove());
  for(let i=0;i<14;i++){const s=document.createElement("i");s.className="xfx-mote";const x=r.left+Math.random()*r.width,y=r.top+r.height*(.25+Math.random()*.7);
    Object.assign(s.style,{left:x+"px",top:y+"px"});$("fx").appendChild(s);
    s.animate([{opacity:0,transform:"translate(0,0) scale(.6)"},{opacity:1,offset:.25},{opacity:0,transform:`translate(${(Math.random()-.5)*50}px,${-40-Math.random()*60}px) scale(1.2)`}],{duration:650+Math.random()*350,delay:120+Math.random()*200,easing:"ease-out",fill:"forwards"}).finished.then(()=>s.remove(),()=>s.remove());}
  xfxHold(p,820);}
{const _fc=finishCast;finishCast=function(p){try{const inst=G.res[p];if(inst&&xfxOn()&&C(inst).subtype==="Normal"&&!(G.castPend&&G.castPend.uid===inst.uid)){const el=document.querySelector(`#mat${p} .mg-res .card`);if(el)xfxDissolve(el,p);}}catch(e){}return _fc.apply(this,arguments);};}
/* sacrifice: a white slash, the two halves slide apart along the cut and fade */
function xfxSlash(el,p){const A="polygon(0 0,100% 0,100% 30%,0 72%)",B="polygon(0 72%,100% 30%,100% 100%,0 100%)";
  const a=xfxGhost(el,"xfx-half"),b=xfxGhost(el,"xfx-half");if(!a||!b)return;a.style.clipPath=A;b.style.clipPath=B;const r=el.getBoundingClientRect();
  const ln=document.createElement("i");ln.className="xfx-cut";const len=Math.hypot(r.width,r.height*.42)*1.25,ang=Math.atan2(-r.height*.42,r.width)*180/Math.PI;
  Object.assign(ln.style,{left:(r.left+r.width/2)+"px",top:(r.top+r.height*.51)+"px",width:len+"px"});ln.style.setProperty("--a",ang+"deg");$("fx").appendChild(ln);
  ln.animate([{opacity:0,transform:`translate(-50%,-50%) rotate(${ang}deg) scaleX(0)`},{opacity:1,transform:`translate(-50%,-50%) rotate(${ang}deg) scaleX(1)`,offset:.45},{opacity:0,transform:`translate(-50%,-50%) rotate(${ang}deg) scaleX(1.1)`}],{duration:340,easing:"ease-out",fill:"forwards"}).finished.then(()=>ln.remove(),()=>ln.remove());
  const k=[{transform:"translate(0,0) rotate(0)",opacity:1},{transform:"translate(0,0) rotate(0)",opacity:1,offset:.28}];
  a.animate([...k,{transform:"translate(-10px,-16px) rotate(-7deg)",opacity:.9,offset:.6},{transform:"translate(-16px,-26px) rotate(-10deg)",opacity:0}],{duration:900,easing:"ease-out",fill:"forwards"}).finished.then(()=>a.remove(),()=>a.remove());
  b.animate([...k,{transform:"translate(10px,18px) rotate(6deg)",opacity:.9,offset:.6},{transform:"translate(16px,30px) rotate(9deg)",opacity:0}],{duration:900,easing:"ease-out",fill:"forwards"}).finished.then(()=>b.remove(),()=>b.remove());
  try{SFX.play("whoosh");setTimeout(()=>SFX.play("impact"),90);}catch(e){}
  xfxHold(p,960);}
{const _s=sacrifice;sacrifice=function(p,x){try{if(x&&xfxOn()&&G.players[p].field.includes(x)){const el=document.querySelector(`#table [data-uid="${x.uid}"]`);if(el)xfxSlash(el,p);}}catch(e){}return _s.apply(this,arguments);};}

/* ---- v161: more exits — banished cards spin into the Dark Dimension box; cards sent back to the hand spin home ---- */
const XFX_DD={t:0};
{const _r=render;render=function(){const out=_r.apply(this,arguments);try{const d=document.querySelector(".z-dd");if(d)d.classList.toggle("xfx-hold",Date.now()<XFX_DD.t);}catch(e){}return out;};}
function xfxFly(el,to,o){const g=xfxGhost(el,o.cls);if(!g)return null;const r=el.getBoundingClientRect(),t=to.getBoundingClientRect();
  const dx=t.left+t.width/2-(r.left+r.width/2),dy=t.top+t.height/2-(r.top+r.height/2),k=Math.max(.12,Math.min(1,(o.scale||t.height/r.height)));
  const an=g.animate(o.frames(dx,dy,k),{duration:o.ms,easing:o.ease||"cubic-bezier(.5,0,.75,0)",fill:"forwards"});an.finished.then(()=>g.remove(),()=>g.remove());return an;}
function xfxBanish(el){const dd=document.querySelector(".z-dd")||$("darkBox");if(!dd)return;XFX_DD.t=Date.now()+820;
  setTimeout(()=>{const d=document.querySelector(".z-dd");if(d&&Date.now()>=XFX_DD.t)d.classList.remove("xfx-hold");},850);
  const an=xfxFly(el,dd,{cls:"xfx-dark",ms:780,frames:(dx,dy,k)=>[{transform:"translate(0,0) rotate(0) scale(1)",filter:"none",opacity:1},
    {transform:`translate(${dx*.25}px,${dy*.25}px) rotate(200deg) scale(.85)`,filter:"brightness(1.2) hue-rotate(-40deg) saturate(1.6)",opacity:1,offset:.35},
    {transform:`translate(${dx}px,${dy}px) rotate(760deg) scale(${k*.5})`,filter:"brightness(.6) saturate(2) blur(1px)",opacity:0}]});
  if(an)an.finished.then(()=>{const b=dd.getBoundingClientRect(),ring=document.createElement("i");ring.className="xfx-vortex";
    Object.assign(ring.style,{left:(b.left+b.width/2)+"px",top:(b.top+b.height/2)+"px",width:b.width*1.1+"px",height:b.width*1.1+"px"});document.body.appendChild(ring);
    ring.animate([{opacity:.95,transform:"translate(-50%,-50%) scale(.3) rotate(0)"},{opacity:0,transform:"translate(-50%,-50%) scale(1.4) rotate(-180deg)"}],{duration:520,easing:"ease-out",fill:"forwards"}).finished.then(()=>ring.remove(),()=>ring.remove());},()=>{});
  try{SFX.play("wave");}catch(e){}}
{const _b=banishUnit;banishUnit=function(u,why){try{if(u&&xfxOn()&&findUnit(u.uid)){const el=document.querySelector(`#table [data-uid="${u.uid}"]`);if(el)xfxBanish(el);}}catch(e){}return _b.apply(this,arguments);};}
function xfxBounce(el,p){const to=p===HUMAN?$("myHand"):($("oppHand")||$("aiChip"));if(!to)return;
  xfxFly(el,to,{cls:"xfx-home",ms:620,ease:"cubic-bezier(.3,.1,.3,1)",scale:.8,frames:(dx,dy,k)=>[{transform:"translate(0,0) rotate(0) scale(1)",opacity:1},
    {transform:`translate(${dx*.35}px,${dy*.35-40}px) rotate(180deg) scale(1.05)`,opacity:1,offset:.4},
    {transform:`translate(${dx}px,${dy}px) rotate(360deg) scale(${k})`,opacity:0}]});
  try{SFX.play("whoosh");}catch(e){}}
{const _b=bounceUnit;bounceUnit=function(uid){try{const f=findUnit(uid);if(f&&xfxOn()){const el=document.querySelector(`#table [data-uid="${uid}"]`);if(el)xfxBounce(el,f.p);}}catch(e){}return _b.apply(this,arguments);};}

/* ---- v161: สอดแนม / ธรณีสูบ windows — the cards leave the Deck one at a time, turn over big in the middle of the screen, then settle in the window ---- */
const LKF={key:"",run:0};
function lkfOwner(row){const w=row.closest(".sheet")&&row.closest(".sheet").querySelector(".lk-who"),t=w?w.textContent.trim():"";
  for(const p of [0,1])if(t&&t===String(PN(p)).trim())return p;return HUMAN;}
async function lkfPlay(row,sel,owner,alive){const figs=[...row.querySelectorAll(sel||".hc")];if(!figs.length)return;const run=++LKF.run,p=owner!=null?owner:lkfOwner(row);alive=alive||(()=>!$("modal").hidden);
  const deck=document.querySelector(`#mat${p} .z-deck`)||document.querySelector(`#mat${p}`)||document.body;row.classList.add("lkf");figs.forEach(f=>f.classList.add("lkf-wait"));
  await new Promise(r=>setTimeout(r,260));/* the phone fit settles first */
  const vw=innerWidth,vh=innerHeight,H=Math.min(vh*.46,340),W=H*.735;
  for(let i=0;i<figs.length;i++){if(run!==LKF.run||!alive()||!document.body.contains(row))break;const f=figs[i],face=f.querySelector(".lk-front .card")||f.querySelector(".card");
    const d=deck.getBoundingClientRect(),fr=f.getBoundingClientRect();const g=document.createElement("div");g.className="lkf-ghost";
    g.innerHTML=`<div class="lkf-in"><div class="lkf-back"><img src="${BACK_SRC}" alt=""></div><div class="lkf-front"></div></div>`;if(face)g.querySelector(".lkf-front").appendChild(face.cloneNode(true));
    Object.assign(g.style,{left:(vw-W)/2+"px",top:(vh-H)/2+"px",width:W+"px",height:H+"px"});document.body.appendChild(g);
    const sx=d.width/W,fx=fr.width/W,c0=`translate(${d.left+d.width/2-vw/2}px,${d.top+d.height/2-vh/2}px) scale(${sx})`,c2=`translate(${fr.left+fr.width/2-vw/2}px,${fr.top+fr.height/2-vh/2}px) scale(${fx})`;
    try{SFX.play("flip");}catch(e){}
    g.animate([{transform:c0,opacity:.6,easing:"cubic-bezier(.2,.8,.3,1)"},{transform:"translate(0,0) scale(1)",opacity:1,offset:.38},{transform:"translate(0,0) scale(1)",offset:.7,easing:"cubic-bezier(.5,0,.4,1)"},{transform:c2,opacity:1}],{duration:1050,fill:"forwards"});
    g.querySelector(".lkf-in").animate([{transform:"rotateY(180deg)"},{transform:"rotateY(180deg)",offset:.3},{transform:"rotateY(0)",offset:.55},{transform:"rotateY(0)"}],{duration:1050,fill:"forwards"});
    const done=new Promise(r=>setTimeout(r,1050));done.then(()=>{f.classList.remove("lkf-wait");g.remove();});
    await new Promise(r=>setTimeout(r,i<figs.length-1?720:1050));}
  figs.forEach(f=>f.classList.remove("lkf-wait"));document.querySelectorAll(".lkf-ghost").forEach(g=>{if(run===LKF.run)setTimeout(()=>g.remove(),400);});}
new MutationObserver(()=>{const md=$("modal");if(!md||md.hidden){LKF.key="";LKF.run++;document.querySelectorAll(".lkf-ghost").forEach(g=>g.remove());return;}
  const row=md.querySelector(".lk-row");if(!row||row.classList.contains("lkf"))return;
  const key=(md.querySelector("h2")||{}).textContent+"|"+[...row.querySelectorAll(".hc")].length;if(key===LKF.key){row.classList.add("lkf","lkf-done");return;}
  LKF.key=key;if(!xfxOn()){row.classList.add("lkf","lkf-done");return;}lkfPlay(row);}).observe(document.getElementById("modal")||document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden"]});

/* the Hell / Dark Dimension pop-up (ธรณีสูบ, เนรเทศจาก Deck) plays the same way */
{const ZP_OWN=t=>{for(const p of [0,1])if(t.includes(String(PN(p)).trim()))return p;return HUMAN;};let seen=null;
  new MutationObserver(()=>{const el=$("zonePop");if(!el||el.hidden){seen=null;return;}const box=el.querySelector(".zp-cards");if(!box||box===seen)return;seen=box;
    if(!xfxOn())return;box.classList.add("lkf");lkfPlay(box,"figure",ZP_OWN((el.querySelector("h3")||{}).textContent||""),()=>!$("zonePop").hidden);}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden"]});}

/* ---- v165: rewards are sent to the server at once (daily check-in, events, level picks, gacha) ---- */
for(const n of ["dyClaim","evClaim","gachaPull"]){const f=window[n];if(typeof f!=="function")continue;window[n]=function(){const r=f.apply(this,arguments);try{if(typeof onlNow==="function")setTimeout(onlNow,50);}catch(e){}return r;};}
dyClaim=window.dyClaim;evClaim=window.evClaim;gachaPull=window.gachaPull;

/* ---- v173: a Modification is shown being used, as other Magic is — the card sits in the Magic zone a moment with its sound and voice,
   and an online friend gets the "… ใช้ Magic!" window — before it is worn (it used to go straight onto the Avatar) ---- */
async function modCastShow(p,inst){if(!G||G.over)return;await showCast(p,inst);if(G.res&&G.res[p]&&G.res[p].uid===inst.uid)G.res[p]=null;render();}

/* ---- v174: every player has a name online — a player who never set one showed as "ผู้เล่น" to the other side.
   The name is the one set in the game; without it, the Google account's name; without that, "ผู้เล่น" and four letters of the account.
   A signed-in player without a name is asked for one once on the home screen. ---- */
const NAME_NONE=n=>!n||n==="ผู้เล่น"||n==="บอส";
function rawProfName(){
  try{
    const p = JSON.parse(localStorage.getItem("botcg-profile")||"{}");
    return String(p.displayName || p.name || "").trim();
  }catch(e){return "";}
}
function playName(){const raw=rawProfName();if(!NAME_NONE(raw))return raw.slice(0,25);
  const U=typeof ONL!=="undefined"&&ONL.user;if(U&&U.name&&!NAME_NONE(String(U.name).trim()))return String(U.name).trim().slice(0,25);
  return U&&U.uid?"ผู้เล่น "+String(U.uid).slice(-4).toUpperCase():"ผู้เล่น";}
let NAME_ASKED=false;
async function askPlayName(){if(NAME_ASKED||typeof ONL==="undefined"||!ONL.on||!ONL.user||!NAME_NONE(rawProfName()))return;NAME_ASKED=true;
  let v=playName().startsWith("ผู้เล่น ")?"":playName();const id="nmIn"+Date.now();
  const ok=await modalAsk("ตั้งชื่อแสดงในเกม",`<p>ชื่อนี้จะขึ้นให้ผู้เล่นคนอื่นเห็น ตอนจับคู่ เล่นกับเพื่อน แชท และหน้าอันดับ (เปลี่ยนได้ตลอดเวลา)</p><input id="${id}" class="db-name nm-in" maxlength="25" placeholder="ชื่อแสดงในเกม" value="${esc(v)}">`,[["ไว้ทีหลัง",false],["บันทึกชื่อ",true,"primary"]]);
  if(!ok)return;const n=String(NAME_V||"").replace(/\s+/g," ").trim().slice(0,25);if(!n||NAME_NONE(n))return;
  if(typeof tcSetDisplayName==="function"){
    tcSetDisplayName(n);
  } else {
    const p=loadProf();p.displayName=n;p.name=n;saveProf(p);
  }
  if($("home")&&!$("home").hidden)showHome();}
let NAME_V="";
document.addEventListener("input",e=>{const t=e.target;if(t&&t.classList&&t.classList.contains("nm-in"))NAME_V=t.value;});
{const _h=showHome;showHome=function(){const r=_h.apply(this,arguments);if(!NAME_ASKED&&typeof ONL!=="undefined"&&ONL.user&&NAME_NONE(rawProfName()))setTimeout(()=>{NAME_V=playName().startsWith("ผู้เล่น ")?"":playName();askPlayName();},600);return r;};}

/* ---- v175: a long press on a phone opens no "save image / copy" menu over the game (it is how a card is looked at) ---- */
if(window.matchMedia&&matchMedia("(pointer:coarse)").matches)document.addEventListener("contextmenu",e=>{const t=e.target;if(t&&!t.closest("input,textarea,select,[contenteditable='true']"))e.preventDefault();});

/* ---- v176: a card that leaves the Avatar Zone leaves its place empty until the End Phase, so the others do not slide over while the
   effects are still going (each side's row keeps its places through the turn; a newly summoned Avatar takes the first empty place;
   the row closes up in the End Phase). Only the picture changes — the rules see the field as before. ---- */
const FLAY={t:[-1,-1],L:[[],[]]};
{const _rm=renderMat;renderMat=function(p){const r=_rm.apply(this,arguments);try{flayApply(p);}catch(e){netWarn("flay",e);}return r;};}
function flayApply(p){if(!G||!G.players||!G.players[p])return;const P=G.players[p],isTok=u=>C(u).type==="Token",now=P.field.filter(u=>!isTok(u)).map(u=>u.uid);
  if(G.phase==="setup"||G.turnNo<FLAY.t[p])FLAY.L[p]=[];
  const close=G.phase==="end"||!!G.over||FLAY.t[p]!==G.turnNo;
  let L=FLAY.L[p];if(!L.length)L=now.slice();
  const on=new Set(now);L=L.map(x=>x&&on.has(x)?x:null);
  for(const id of now)if(!L.includes(id)){const h=L.indexOf(null);if(h>=0)L[h]=id;else L.push(id);}
  /* the End Phase (or a new turn) closes the gaps: the cards slide left in the order they stand */
  if(close)L=L.filter(Boolean);
  while(L.length&&L[L.length-1]===null)L.pop();
  FLAY.L[p]=L;FLAY.t[p]=G.turnNo;
  if(L.length===now.length&&L.every((x,i)=>x===now[i]))return;
  const mat=$("mat"+p),slots=mat&&mat.querySelector(".z-av .slots"),cols=mat&&mat.querySelector(".z-mg .mg-cols");if(!slots)return;
  const kids=[...slots.children],ck=cols?[...cols.children]:[],n=now.length,byU=new Map(),colU=new Map();
  now.forEach((id,i)=>{byU.set(id,kids[i]);colU.set(id,ck[i]);});
  let rest=kids.slice(n),restC=ck.slice(n);
  /* the card being paid for waits in the first empty place, where it will land */
  let pend=null,pendC=null;if(rest[0]&&rest[0].classList.contains("pending")){pend=rest.shift();pendC=restC.shift();}
  slots.textContent="";if(cols)cols.textContent="";
  for(const id of L){
    if(id){const el=byU.get(id);if(el)slots.appendChild(el);const c=colU.get(id);if(cols&&c)cols.appendChild(c);continue;}
    if(pend){slots.appendChild(pend);if(cols&&pendC)cols.appendChild(pendC);pend=null;pendC=null;continue;}
    const h=document.createElement("div");h.className="slot hole";h.setAttribute("aria-hidden","true");slots.appendChild(h);
    if(cols){const c=document.createElement("div");c.className="mg-col hole";cols.appendChild(c);}}
  if(pend){slots.appendChild(pend);if(cols&&pendC)cols.appendChild(pendC);}
  for(const k of rest)slots.appendChild(k);if(cols)for(const c of restC)cols.appendChild(c);
  const K=Math.max(4,slots.children.length);slots.style.setProperty("--k",K);if(cols)cols.style.setProperty("--k",K);}

/* ---- v177: online, while the other player has to do something because of what we did (pick a card, decide on a React, look at our
   Magic or summon and press ไปต่อ, take an attack, keep or change the opening hand), a banner in the phase banner's style says
   รอคู่ต่อสู้ดำเนินการ and stays until they are done. A wait counts in our own turn, and in theirs when our card (a React, an answer)
   made them act. The host runs the rules, so it decides: its questions to the friend show the banner on its own screen, and its own
   person's choices made because of the friend tell the friend's screen to show it. ---- */
const WB={keys:new Set(),t:new Map(),on:false,cs:[],n:0},WH={n:0,t:null,sent:false,ep:1};
/* whose card is being worked out: the innermost card played, else the turn's player */
const wbCause=()=>WB.cs.length?WB.cs[WB.cs.length-1].p:G.active;
const wbMine=p=>!!G&&!!G.players&&!G.over&&(G.phase==="setup"||G.active===p||wbCause()===p);
const wbCaused=f=>async function(p){const t={p};WB.cs.push(t);try{return await f.apply(this,arguments);}finally{const i=WB.cs.indexOf(t);if(i>=0)WB.cs.splice(i,1);}};
castMagicCore=wbCaused(castMagicCore);useReact=wbCaused(useReact);reactChain=wbCaused(reactChain);richWindow=wbCaused(richWindow);counterWindow=wbCaused(counterWindow);
function wbSet(k,on,delay){const t=WB.t.get(k);if(t!=null){clearTimeout(t);WB.t.delete(k);}
  if(on){WB.keys.add(k);if(delay)WB.t.set(k,setTimeout(()=>{WB.t.delete(k);wbPaint();},delay));}else WB.keys.delete(k);wbPaint();}
function wbClear(){for(const t of WB.t.values())clearTimeout(t);WB.t.clear();WB.keys.clear();wbPaint();}
function wbPaint(){const want=NET.inGame&&!!G&&!G.over&&[...WB.keys].some(k=>!WB.t.has(k));if(want===WB.on)return;WB.on=want;
  let el=$("waitBan");if(!el){el=document.createElement("div");el.id="waitBan";el.setAttribute("role","status");el.setAttribute("aria-live","polite");document.body.appendChild(el);}
  if(want){el.innerHTML=`<div class="bn op"><b>รอคู่ต่อสู้ดำเนินการ</b><span>${esc(NET.peerName||"อีกฝ่าย")} กำลังตัดสินใจ<span class="dots"></span></span></div>`;
    if(!RM)el.firstElementChild.animate([{transform:"rotate(-2deg) scale(.6)",opacity:0},{transform:"rotate(-2deg) scale(1.06)",opacity:1,offset:.6},{transform:"rotate(-2deg) scale(1)",opacity:1}],{duration:340,easing:"ease-out"});return;}
  const bn=el.firstElementChild;if(!bn)return;if(RM){el.textContent="";return;}
  bn.animate([{opacity:1},{transform:"rotate(-2deg) scale(.94)",opacity:0}],{duration:220,easing:"ease-in",fill:"forwards"}).finished.then(()=>{if(!WB.on&&el.firstElementChild===bn)el.textContent="";},()=>{});}
/* host: a question to the friend (answered quickly, it shows nothing) */
{const _nr=netRpc;netRpc=function(){const pr=_nr.apply(this,arguments);
  if(netHost()&&NET.inGame&&wbMine(HUMAN)&&pr&&typeof pr.then==="function"){const k="q"+(++WB.n);wbSet(k,true,450);pr.then(()=>wbSet(k,false),()=>wbSet(k,false));}return pr;};}
/* host: its own person is asked, or looks at the friend's card, because of the friend — the friend's screen waits */
function whBegin(){if(!netHost()||!NET.inGame||!wbMine(AI))return 0;
  if(++WH.n===1&&!WH.sent&&!WH.t)WH.t=setTimeout(()=>{WH.t=null;if(WH.n>0&&!WH.sent&&netHost()&&NET.inGame){WH.sent=true;netFx("wait",[1]);}},400);
  return WH.ep;}
function whEnd(ep){if(!ep||ep!==WH.ep||--WH.n>0)return;WH.n=0;clearTimeout(WH.t);WH.t=null;if(WH.sent){WH.sent=false;netFx("wait",[0]);}}
const whWrap=f=>{if(f.__wh)return f;const w=function(){const ep=whBegin();let r;try{r=f.apply(this,arguments);}catch(e){whEnd(ep);throw e;}
  if(ep){if(r&&typeof r.then==="function")r.then(()=>whEnd(ep),()=>whEnd(ep));else whEnd(ep);}return r;};w.__wh=1;return w;};
reveal=whWrap(reveal);mulligan=whWrap(mulligan);
{const _um=uiModal,_w=whWrap(_um);uiModal=function(p){return (p===HUMAN?_w:_um).apply(this,arguments);};}
function whAgent(){for(const k of Object.keys(humanAgent)){const f=humanAgent[k];if(typeof f==="function"&&!f.__wh)humanAgent[k]=whWrap(f);}}
{const _ns=netStart;netStart=async function(){try{whAgent();}catch(e){netWarn("wait",e);}
  WH.ep++;WH.n=0;WH.sent=false;clearTimeout(WH.t);WH.t=null;WB.cs.length=0;wbClear();return _ns.apply(this,arguments);};}
/* friend: the host says when its person is busy because of us */
{const _fx=NET_H.fx;NET_H.fx=function(d){if(d&&d.fn==="wait"){const a=netDec(d.args)||[];wbSet("peer",!!a[0]);return;}return _fx.apply(this,arguments);};}
{const _rq=NET_H.req;NET_H.req=function(){wbSet("peer",false);return _rq.apply(this,arguments);};}
{const _st=NET_H.start;NET_H.start=function(){wbClear();return _st.apply(this,arguments);};}
{const _rs=netReset;netReset=function(){const r=_rs.apply(this,arguments);wbClear();return r;};}
{const _bk=netBackToRoom;netBackToRoom=function(){const r=_bk.apply(this,arguments);wbClear();return r;};}
{const _r=render;render=function(){const r=_r.apply(this,arguments);if(WB.on&&(!NET.inGame||!G||G.over))wbClear();return r;};}

/* ---- v178: what the other player's move lets us see (a scout, ธรณีสูบ, cards shown from the hand, a look at LIFE…) stays on screen
   until we press ไปต่อ — ไปต่ออัตโนมัติ and the popup's own timer only close the windows of our own moves ---- */
/* whose move it is: the card being worked out, else the turn's player (on the friend's screen: the turn's player) */
function seenBy(){try{return G&&G.players?wbCause():HUMAN;}catch(e){return HUMAN;}}
/* a window says it itself (data-seen); other windows of cards follow whose move it is */
function seenStay(body){const s=String(body);if(s.includes('data-seen="opp"'))return true;if(s.includes('data-seen="own"'))return false;
  return /lk-row|hell-cards/.test(s)&&seenBy()!==HUMAN;}

/* ---- v179: a card window that only says ไปต่อ and was opened in an earlier turn closes when the turn changes — those are the ones the
   game does not wait for (the friend's copies of the host's windows, the Dark Dimension popup), so one left open, or one still waiting
   in the queue, no longer shows up turns later ---- */
function tkNow(){return G&&G.players&&G.phase!=="setup"?String(G.turnNo):"";}
{const _ma=modalAsk;modalAsk=function(title,body,buttons){
  if(Array.isArray(buttons)&&buttons.length===1&&buttons[0][0]==="ไปต่อ"&&/lk-row|hell-cards/.test(String(body))&&tkNow()){const a=[...arguments];a[1]=String(body)+`<i data-tk="${tkNow()}" hidden></i>`;return _ma.apply(this,a);}
  return _ma.apply(this,arguments);};}
function staleSweep(){const k=tkNow();if(!k)return;
  const m=$("modal");if(m&&!m.hidden){const i=m.querySelector(".sheet [data-tk]");if(i&&i.dataset.tk!==k){const b=m.querySelector(".sheet button.primary");if(b)b.click();}}
  const z=$("zonePop");if(z&&!z.hidden){const bx=z.querySelector(".zp-box[data-tk]");if(bx&&bx.dataset.tk&&bx.dataset.tk!==k){const b=bx.querySelector(".zp-ok");if(b)b.click();}}
  /* a card popup that only says ไปต่อ: it gets the turn it was first seen in */
  const r=$("reveal");if(r&&!r.hidden&&!r.classList.contains("atk")){const bx=r.querySelector(".rv-box"),bs=bx?[...bx.querySelectorAll("[data-rv]")]:[];
    if(bs.length&&bs.every(b=>b.dataset.rv==="ok")){if(!bx.dataset.tk)bx.dataset.tk=k;else if(bx.dataset.tk!==k)bs[0].click();}}}
setInterval(()=>{try{staleSweep();}catch(e){}},400);

/* ---- v179: a sound when our turn comes, and when we look at a card, into Hell or into the Dark Dimension ---- */
const SND={turn:null,g:null,det:""};
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{
    if(G&&G.players){if(SND.g!==G){if(G.phase==="setup"||G.turnNo<(SND.turn||0))SND.turn=null;SND.g=G;}
      if(!G.over&&G.phase!=="setup"&&G.active===HUMAN&&SND.turn!==G.turnNo){SND.turn=G.turnNo;SFX.play("myturn");}}
    const d=$("detail"),id=d&&!d.hidden?String(UI.peek||UI.selected||""):"";if(id&&id!==SND.det)SFX.play("peek");SND.det=id;}catch(e){}return r;};}
{const _zp=zoomPrint;zoomPrint=function(){SFX.play("peek");return _zp.apply(this,arguments);};}
{const _sh=showHell;showHell=function(){SFX.play("hell");return _sh.apply(this,arguments);};}
{const _sd=showDark;showDark=function(){SFX.play("dark");return _sd.apply(this,arguments);};}

/* ---- v181: จุติ พระอิศวร (SD01-001) hits only the opponent's Avatars; with none to hit it shows nothing at all (no prompt, no effect) ---- */
{const _ri=resolveIncarnate;resolveIncarnate=function(p,unit){
  if(unit&&unit.print==="SD01-001"&&G&&G.players&&!G.players[opp(p)].field.some(u=>canTarget(u,p)))return Promise.resolve();
  return _ri.apply(this,arguments);};}

/* ---- v182: dice and coins you can see — a die that tumbles and lands on its face, a gold coin that spins up and falls. The result
   stays 5 s (ไปต่อ closes it sooner). Online the host rolls and the friend sees the same roll at the same time. ---- */
const RNG={q:Promise.resolve()};
/* the cube turned so that face n looks at us; the pips of each face on a 3×3 grid */
const DIE_ROT={1:[0,0],2:[90,0],3:[0,-90],4:[0,90],5:[-90,0],6:[0,180]};
const DIE_PIPS={1:[5],2:[3,7],3:[3,5,7],4:[1,3,7,9],5:[1,3,5,7,9],6:[1,3,4,6,7,9]};
function dieHTML(){const f=n=>`<i class="df f${n}">${DIE_PIPS[n].map(k=>`<b style="grid-area:p${k}"></b>`).join("")}</i>`;
  return `<span class="die3"><span class="die-cube">${[1,6,3,4,5,2].map(f).join("")}</span></span>`;}
const coinHTML=()=>`<span class="coin3"><span class="coin-in"><i class="cf ch">${coinSVG("h")}</i><i class="cf ct">${coinSVG("t")}</i></span></span>`;
const rngSpin=()=>360*(2+Math.floor(Math.random()*2));
/* tumble a die in el onto n; resolves when it has landed */
function dieLand(el,n){if(!el)return Promise.resolve();const cube=el.querySelector(".die-cube"),[rx,ry]=DIE_ROT[n]||[0,0],end=`rotateX(${rx+rngSpin()}deg) rotateY(${ry+rngSpin()}deg)`;
  cube.style.transform=end;if(RM)return Promise.resolve();
  const r=()=>Math.floor(Math.random()*360);
  el.animate([{transform:"translateY(-90px) scale(.8)"},{transform:"translateY(0) scale(1)",offset:.45},{transform:"translateY(-26px)",offset:.62},{transform:"translateY(0)",offset:.78},{transform:"translateY(-8px)",offset:.88},{transform:"translateY(0)"}],{duration:1250,easing:"ease-in"});
  /* a hidden or frozen page still goes on after the roll time */
  return Promise.race([cube.animate([{transform:`rotateX(${r()}deg) rotateY(${r()}deg) rotateZ(${r()}deg)`},{transform:end}],{duration:1250,easing:"cubic-bezier(.2,.75,.3,1)"}).finished.catch(()=>{}),sleep(1500)]);}
function coinLand(el,heads){if(!el)return Promise.resolve();const c=el.querySelector(".coin-in"),end=`rotateX(${(heads?0:180)+360*5}deg)`;c.style.transform=end;if(RM)return Promise.resolve();
  el.animate([{transform:"translateY(0)"},{transform:"translateY(-120px)",offset:.45,easing:"ease-in"},{transform:"translateY(0)",offset:.85},{transform:"translateY(-10px)",offset:.92},{transform:"translateY(0)"}],{duration:1400,easing:"ease-out"});
  return Promise.race([c.animate([{transform:"rotateX(0deg)"},{transform:end}],{duration:1400,easing:"cubic-bezier(.3,.6,.4,1)"}).finished.catch(()=>{}),sleep(1650)]);}
/* o: {kind:"die"|"coin", v (die face, or 1 = หัว / 0 = ก้อย), who, title} — queued one after another */
function rngPop(o){if(netHost()&&NET.inGame)netFx("rng",[o]);
  return RNG.q=RNG.q.then(()=>new Promise(res=>{if(!G||!G.players){res();return;}
    let el=$("rngPop");if(!el){el=document.createElement("div");el.id="rngPop";document.body.appendChild(el);}
    const die=o.kind==="die";
    el.innerHTML=`<div class="rng-box felt" role="dialog" aria-label="${esc(o.title||"")}"><h3>${esc(o.title||"")}</h3><p class="rng-who">${esc(PN(o.who))} ${die?"ทอยลูกเต๋า":"ทอยเหรียญ"}</p>
      <div class="rng-stage">${die?dieHTML():coinHTML()}</div><div class="rng-foot"><p class="rng-res" aria-live="polite">&nbsp;</p><button type="button" class="rv-like rng-ok">${ICON.Like}<span>ไปต่อ</span></button></div></div>`;
    el.hidden=false;let t=0,done=false;
    const close=()=>{if(done)return;done=true;clearTimeout(t);el.hidden=true;el.innerHTML="";res();};
    el.querySelector(".rng-ok").onclick=close;SFX.play(die?"dice":"coin");
    const st=el.querySelector(die?".die3":".coin3");
    (die?dieLand(st,o.v):coinLand(st,!!o.v)).then(()=>{if(done)return;const r=el.querySelector(".rng-res");
      if(r)r.innerHTML=die?`ได้ <b>${o.v}</b> (${o.v%2?"คี่":"คู่"})`:`ออก<b>${o.v?"หัว":"ก้อย"}</b>`;el.querySelector(".rng-box").classList.add("landed");t=setTimeout(close,5000);});}));}
async function rngDie(p,label){const n=1+Math.floor(Math.random()*6);log(`${label}: ${PN(p)}ทอยลูกเต๋าได้ ${n}`,xcls(p));await rngPop({kind:"die",v:n,who:p,title:label});return n;}
async function rngCoin(p,label){const h=Math.random()<.5;log(`${label}: ${PN(p)}ทอยเหรียญออก${h?"หัว":"ก้อย"}`,xcls(p));await rngPop({kind:"coin",v:h?1:0,who:p,title:label});return h;}

/* ---- v182: who starts — both players' pictures and names, each rolls a die (rolled for them), the higher wins, a tie rolls again;
   the winner picks to start first or second (the bot starts first). Online the host rolls, the friend sees it and picks when it wins. ---- */
const DUEL={el:null};
function duelOpen(names,avas){let el=$("duel");if(!el){el=document.createElement("div");el.id="duel";document.body.appendChild(el);}
  const side=k=>`<div class="du-side${k?" op":" me"}" data-k="${k}"><i class="du-ava">${avas[k]?`<img src="${avas[k]}" alt="">`:""}</i><b class="du-name">${esc(names[k])}</b>
    <div class="du-die">${dieHTML()}</div><span class="du-num">&nbsp;</span></div>`;
  el.innerHTML=`<div class="du-box felt"><h2>ทอยลูกเต๋า เลือกคนเริ่มก่อน</h2><div class="du-row">${side(0)}<b class="du-vs">VS</b>${side(1)}</div><div class="du-foot"><p class="du-msg" aria-live="polite">กำลังทอย…</p></div></div>`;
  el.hidden=false;DUEL.el=el;}
async function duelRoll(v){const el=DUEL.el;if(!el)return;el.querySelectorAll(".du-side").forEach(s=>{s.classList.remove("win");s.querySelector(".du-num").innerHTML="&nbsp;";});
  duelMsg("กำลังทอย…");SFX.play("dice");
  await Promise.all([0,1].map(k=>dieLand(el.querySelector(`.du-side[data-k="${k}"] .die3`),v[k])));
  if(DUEL.el!==el)return;
  [0,1].forEach(k=>{el.querySelector(`.du-side[data-k="${k}"] .du-num`).textContent=v[k];});
  if(v[0]!==v[1])el.querySelector(`.du-side[data-k="${v[0]>v[1]?0:1}"]`).classList.add("win");}
/* the winner picks in the duel window itself */
function duelAsk(mine,theirs){const el=DUEL.el;if(!el)return Promise.resolve(true);duelMsg("");
  return new Promise(res=>{const d=document.createElement("div");d.className="du-pick";
    d.innerHTML=`<p>เราชนะ ${mine} ต่อ ${theirs} — เลือกว่าจะเริ่มก่อน หรือให้อีกฝ่ายเริ่มก่อน</p><div class="row"><button type="button" class="btn primary" data-du="1">เริ่มก่อน</button><button type="button" class="btn" data-du="0">เริ่มทีหลัง</button></div>`;
    const ft=el.querySelector(".du-foot");ft.classList.add("picking");ft.appendChild(d);d.querySelectorAll("[data-du]").forEach(b=>b.onclick=()=>{d.remove();ft.classList.remove("picking");res(b.dataset.du==="1");});
    const f=d.querySelector("[data-du]");f&&f.focus({preventScroll:true});});}
function duelMsg(t){const m=DUEL.el&&DUEL.el.querySelector(".du-msg");if(m)m.textContent=t;}
function duelClose(){const el=$("duel");if(el){el.hidden=true;el.innerHTML="";}DUEL.el=null;}
const duelFace=d=>d&&d.main?d.face||((d.main.find(([q])=>CARDS[q]&&CARDS[q].ex==="Only #1")||d.main[0]||[""])[0]):"";
/* v207: profile pictures only (empty when there is none) — not the deck's Only #1 card */
async function startDuel(dm,dc){const g=G,ava=pl=>pl&&pl.avatar||"";
  duelOpen([PN(HUMAN).trim(),PN(AI).trim()],[ava(G.players[HUMAN])||(typeof profAvatar==="function"&&profAvatar())||"",ava(G.players[AI])||(NET.on&&NET.peerAva)||""]);netFx("duel",[{ph:"open"}]);
  let a,b;
  try{
    do{a=1+Math.floor(Math.random()*6);b=1+Math.floor(Math.random()*6);netFx("duel",[{ph:"roll",v:[a,b]}]);await duelRoll([a,b]);if(G!==g)return G.active;
      if(a===b){duelMsg(`เสมอ ${a} ต่อ ${b} — ทอยใหม่`);netFx("duel",[{ph:"msg",t:"tie",v:[a,b]}]);await sleep(1300);}}while(a===b);
    const w=a>b?HUMAN:AI;duelMsg(`${PN(w).trim()} ชนะ!${isHum(w)?" กำลังเลือก…":""}`);netFx("duel",[{ph:"msg",t:"win",w}]);await sleep(700);
    let first=true;
    if(w===HUMAN)first=await duelAsk(a,b);
    else if(isHum(w))first=(await uiModal(w,"ทอยลูกเต๋าชนะ!",`<p>ได้ ${w===HUMAN?a:b} ต่อ ${w===HUMAN?b:a} — เลือกว่าจะเริ่มก่อน หรือให้อีกฝ่ายเริ่มก่อน</p>`,[["เริ่มก่อน",true,"primary"],["เริ่มทีหลัง",false]]))!==false;
    if(G!==g)return G.active;
    const s=first?w:opp(w);log(`ทอยลูกเต๋า ${PN(HUMAN).trim()} ${a} · ${PN(AI).trim()} ${b} — ${PN(w).trim()}เลือก${first?"เริ่มก่อน":"เริ่มทีหลัง"}`,"sys");
    duelMsg(`${PN(s).trim()} เริ่มก่อน`);netFx("duel",[{ph:"msg",t:"start",s}]);await sleep(1500);return s;}
  finally{duelClose();netFx("duel",[{ph:"close"}]);}}
/* the friend's copy: its own picture and name on the left */
function duelGuest(d){const f=x=>x===0||x===1?1-x:x,nm=p=>p===HUMAN?netName():(NET.peerName||"อีกฝ่าย");
  if(d.ph==="open"){duelOpen([netName(),NET.peerName||"อีกฝ่าย"],[netAva(),NET.peerAva||""]);return;}
  if(!DUEL.el)return;
  if(d.ph==="roll")duelRoll([d.v[1],d.v[0]]);
  else if(d.ph==="msg")duelMsg(d.t==="tie"?`เสมอ ${d.v[1]} ต่อ ${d.v[0]} — ทอยใหม่`:d.t==="win"?`${nm(f(d.w))} ชนะ!`:`${nm(f(d.s))} เริ่มก่อน`);
  else if(d.ph==="close")duelClose();}
/* the friend won: it picks in its duel window */
{const _rq=NET_H.req;NET_H.req=async function(d){let a=null;try{a=d&&d.fn==="modal"?netDec(d.args):null;}catch(e){}
  if(a&&a[0]==="ทอยลูกเต๋าชนะ!"&&DUEL.el){const m=/ได้ ([0-9]) ต่อ ([0-9])/.exec(String(a[1]||""))||[0,"?","?"];const v=await duelAsk(m[1],m[2]);netSend("res",{id:d.id,v});return;}
  return _rq.apply(this,arguments);};}
{const _fx=NET_H.fx;NET_H.fx=function(d){
  if(d&&d.fn==="rng"){const a=netDec(d.args)||[],o=Object.assign({},a[0]||{});if(o.who===0||o.who===1)o.who=1-o.who;rngPop(o);return;}
  if(d&&d.fn==="duel"){const a=netDec(d.args)||[];try{duelGuest(a[0]||{});}catch(e){netWarn("duel",e);}return;}
  return _fx.apply(this,arguments);};}

/* ---- v185: the coin is a two-colour 10 บาท — a silver ring around a gold centre. หัว: a plain bust with the game's name on the ring;
   ก้อย: the temple (Wat Arun) with ประเทศไทย / พ.ศ. and ๑๐ บาท 10 ---- */
function coinSVG(side){const k="c"+side,temple=side==="t";
  const ring=`<defs><radialGradient id="${k}s" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#fbfcfd"/><stop offset=".55" stop-color="#c3c9d0"/><stop offset="1" stop-color="#8b939c"/></radialGradient>
    <radialGradient id="${k}g" cx="40%" cy="34%" r="72%"><stop offset="0" stop-color="#fff3b8"/><stop offset=".5" stop-color="#e8b84a"/><stop offset="1" stop-color="#b17d17"/></radialGradient>
    <clipPath id="${k}c"><circle cx="100" cy="100" r="60"/></clipPath>
    <path id="${k}t" d="M20,100 A80,80 0 0 1 180,100"/><path id="${k}b" d="M13,100 A87,87 0 0 0 187,100"/></defs>
    <circle cx="100" cy="100" r="98" fill="url(#${k}s)" stroke="#6d757e" stroke-width="2"/><circle cx="100" cy="100" r="93" fill="none" stroke="#9aa2ab" stroke-width="1.2" stroke-dasharray="1.5 2.5"/>
    <circle cx="100" cy="100" r="62" fill="url(#${k}g)" stroke="#8c6512" stroke-width="2.5"/><circle cx="100" cy="100" r="57" fill="none" stroke="#c99a35" stroke-width="1"/>`;
  const txt=(id,t,size,ls)=>`<text font-family="Itim,'Noto Sans Thai',sans-serif" font-size="${size}" fill="#545c66" letter-spacing="${ls}" text-anchor="middle"><textPath href="#${id}" startOffset="50%">${t}</textPath></text>`;
  if(temple)return `<svg viewBox="0 0 200 200" aria-hidden="true">${ring}${txt(k+"t","ประเทศไทย · พ.ศ. ๒๕๖๙",16,1)}${txt(k+"b","๑๐ บาท 10",19,2)}
    <g clip-path="url(#${k}c)" fill="#a8730e" stroke="#ffe29a" stroke-width=".8" stroke-linejoin="round">
      <path d="M100,52 L102.5,66 L105,68 L103.5,73 L108,77 L106,83 L112,88 L110,95 L116,101 L114,108 L120,114 L118,122 L124,129 L76,129 L82,122 L80,114 L86,108 L84,101 L90,95 L88,88 L94,83 L92,77 L96.5,73 L95,68 L97.5,66 Z"/>
      <path d="M74,92 L76,101 L79,104 L77,110 L82,116 L80,129 L66,129 L64,116 L69,110 L67,104 L70,101 Z"/>
      <path d="M126,92 L128,101 L131,104 L129,110 L134,116 L132,129 L118,129 L116,116 L121,110 L119,104 L122,101 Z"/>
      <path d="M58,129 H142 V135 H58 Z"/></g>
    <g clip-path="url(#${k}c)" fill="none" stroke="#a8730e" stroke-width="2.2" stroke-linecap="round"><path d="M50,142 q8,-4 16,0 t16,0 t16,0 t16,0 t16,0 t16,0 t16,0"/><path d="M58,150 q8,-4 16,0 t16,0 t16,0 t16,0 t16,0 t16,0"/></g>
    <g fill="#545c66"><circle cx="38" cy="58" r="2.5"/><circle cx="162" cy="58" r="2.5"/></g></svg>`;
  return `<svg viewBox="0 0 200 200" aria-hidden="true">${ring}${txt(k+"t","BATTLE OF TALINGCHAN",15,2)}${txt(k+"b","เถื่อน · ๑๐ บาท",18,1)}
    <g clip-path="url(#${k}c)" fill="#a8730e" stroke="#ffe29a" stroke-width="1" stroke-linejoin="round">
      <path d="M62,162 Q64,124 100,118 Q136,124 138,162 Z"/><path d="M92,104 h16 v16 h-16 Z"/>
      <ellipse cx="100" cy="86" rx="19" ry="23"/><path d="M83,76 Q86,60 100,60 Q116,60 118,78 Q110,70 100,70 Q90,70 83,76 Z" fill="#8a5d08"/></g></svg>`;}

/* ---- v186: a React offer is never taken by accident — the popup's keyboard focus sits on ผ่าน / ไปต่อ (it was on the first React card,
   so Enter used it), a tap in the first moment after the popup appears is ignored (a tap meant for the board landed on it), and online
   a player who does not answer in time uses no card (before, the bot answered for them and might use one) ---- */
const RVG={at:0,box:null};
function rvSeen(){const el=$("reveal");if(!el||el.hidden)return;const box=el.querySelector(".rv-box");if(!box||box===RVG.box)return;RVG.box=box;RVG.at=performance.now();
  const pass=box.querySelector('.rv-like[data-rv]');if(pass&&box.querySelector(".rv-react,.rv-rcard"))pass.focus({preventScroll:true});rvFit();}
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("#reveal [data-rv]");if(!b||!e.isTrusted)return;
  if(performance.now()-RVG.at<700&&b.closest(".rv-box")===RVG.box){e.stopImmediatePropagation();e.preventDefault();}},true);
{const NET_SAFE={"agent:chooseReact":null,"agent:askReact":false,"agent:onAttacked":null,"agent:decideCounter":false,"agent:decideMedic":false,"agent:askYes":false};
  const _nr=netRpc;netRpc=function(fn,args,fallback){if(Object.prototype.hasOwnProperty.call(NET_SAFE,fn)){const v=NET_SAFE[fn];fallback=()=>v;}return _nr.call(this,fn,args,fallback);};}

/* ---- v186: on a phone the card popup fits the screen — the cards shrink (then the card text) until every button shows, no scrolling ---- */
function rvFit(){if(!document.documentElement.classList.contains("phone"))return;const el=$("reveal");if(!el||el.hidden)return;const box=el.querySelector(".rv-box");if(!box)return;
  const big=[...box.querySelectorAll(".rv-card .card")],small=[...box.querySelectorAll(".rv-rcard .card")],tx=box.querySelector(".rv-text");
  big.concat(small).forEach(c=>c.style.removeProperty("--cw"));if(tx){tx.style.fontSize="";tx.style.maxHeight="";tx.style.overflowY="";}
  const over=()=>box.scrollHeight>box.clientHeight+1;if(!over())return;
  /* layout widths (offsetWidth), not the size mid-animation */
  let w=big[0]?big[0].offsetWidth:0,ws=small[0]?small[0].offsetWidth:0,fs=13.5;
  for(let i=0;i<60&&over();i++){
    const sb=v=>{w=v;big.forEach(c=>c.style.setProperty("--cw",w+"px"));},ss=v=>{ws=v;small.forEach(c=>c.style.setProperty("--cw",ws+"px"));};
    if(ws>64)ss(ws-6);else if(w>100)sb(w-8);else if(ws>52)ss(ws-4);else if(tx&&fs>11.5)tx.style.fontSize=(fs-=.5)+"px";else if(w>80)sb(w-6);
    else break;}
  /* still too tall: the card text scrolls inside its own box, the buttons stay in view */
  if(over()&&tx){const extra=box.scrollHeight-box.clientHeight;tx.style.maxHeight=Math.max(64,tx.getBoundingClientRect().height-extra-4)+"px";tx.style.overflowY="auto";}}
{let t=0;const go=()=>{clearTimeout(t);t=setTimeout(()=>{try{rvSeen();rvFit();}catch(e){}},0);};
  const watch=()=>{const el=$("reveal");if(!el)return setTimeout(watch,500);new MutationObserver(()=>{try{rvSeen();}catch(e){}go();}).observe(el,{childList:true,attributes:true,attributeFilter:["hidden"]});};watch();
  addEventListener("resize",go);}

/* ---- v188: an event gift the player picks — any card in the game but the SEC ranks, as a normal copy. Search by name, filter by set,
   "only cards I don't have" on at first; a long press shows the card big. Nothing is given until the pick is confirmed. ---- */
const EP_BLANK="data:image/gif";
function evPickPool(){const seen=new Set(),out=[];for(const c of CARD_DB){if(seen.has(c.print)||c.type==="Token"||!c.rare||SEC_TIER.has(c.rare)||!CARDS[c.print])continue;seen.add(c.print);out.push(c);}
  const ord={UR:0,SR:1,R:2,C:3};return out.sort((a,b)=>(ord[a.rare]??4)-(ord[b.rare]??4)||a.print.localeCompare(b.print));}
function evPick(ev){const n=ev.gift.pick,pool=evPickPool(),sets=[...new Set(pool.map(c=>c.set))].sort();
  return new Promise(res=>{let el=$("evPick");if(!el){el=document.createElement("div");el.id="evPick";document.body.appendChild(el);}
    const sel=[];let q="",set="",onlyNew=true;
    el.innerHTML=`<div class="ep-box" role="dialog" aria-label="เลือกการ์ด ${n} ใบ"><div class="ep-head"><span class="db-plate">เลือกการ์ด ${n} ใบ</span><small>${esc(ev.title)} · ได้เป็นการ์ดแบบปกติ (ไม่มีระดับ SEC) · กดค้างเพื่อดูการ์ดใหญ่</small></div>
      <div class="ep-tools"><input class="ep-q" type="search" placeholder="ค้นหาชื่อการ์ด" aria-label="ค้นหาชื่อการ์ด"><select class="ep-set" aria-label="ชุดการ์ด"><option value="">ทุกชุด</option>${sets.map(s=>`<option>${esc(s)}</option>`).join("")}</select>
        <label class="ep-newl"><input type="checkbox" class="ep-new" checked> เฉพาะที่ยังไม่มี</label></div>
      <div class="ep-grid"></div><p class="ep-more"></p>
      <div class="ep-foot"><div class="ep-sel"></div><div class="ep-btns"><button type="button" class="btn" data-ep="no">ยกเลิก</button><button type="button" class="btn primary" data-ep="go" disabled>รับการ์ด</button></div></div></div>`;
    el.hidden=false;const grid=el.querySelector(".ep-grid"),coll=loadColl();
    const paint=()=>{const L=pool.filter(c=>(!set||c.set===set)&&(!q||String(c.name).toLowerCase().includes(q))&&(!onlyNew||!ownedN(c.print,coll)||sel.includes(c.print)));
      const shown=L.slice(0,150);
      grid.innerHTML=shown.map(c=>{const on=sel.includes(c.print),own=ownedN(c.print,coll)>0;
        return `<button type="button" class="ep-c${on?" on":""}" data-p="${c.print}" data-zprint="${c.print}" aria-pressed="${on}"><img data-p="${c.print}" src="${IMG(c.print)}" alt="${esc(c.name)}" loading="lazy">
          <span class="ga-rare r-${c.rare}">${c.rare}</span>${own?'<i class="ep-own">มีแล้ว</i>':""}${on?`<b class="ep-no">${sel.indexOf(c.print)+1}</b>`:""}<small>${esc(c.name)}</small></button>`;}).join("")||'<p class="pg-empty">ไม่พบการ์ด</p>';
      el.querySelector(".ep-more").textContent=L.length>shown.length?`แสดง ${shown.length} จาก ${L.length} ใบ — พิมพ์ชื่อหรือเลือกชุดเพื่อหาเพิ่ม`:"";
      el.querySelector(".ep-sel").innerHTML=`เลือกแล้ว <b>${sel.length}/${n}</b>${sel.length?" · "+sel.map(p=>esc(CARDS[p].name)).join(", "):""}`;
      el.querySelector('[data-ep="go"]').disabled=sel.length!==n;};
    paint();
    const swap=setInterval(()=>{for(const im of el.querySelectorAll("img[data-p]"))if(im.src.startsWith(EP_BLANK)){const u=IMG(im.dataset.p);if(!u.startsWith(EP_BLANK))im.src=u;}},400);
    const done=v=>{clearInterval(swap);el.hidden=true;el.innerHTML="";res(v);};
    let qt=0;el.querySelector(".ep-q").addEventListener("input",e=>{clearTimeout(qt);qt=setTimeout(()=>{q=e.target.value.trim().toLowerCase();paint();},200);});
    el.querySelector(".ep-set").addEventListener("change",e=>{set=e.target.value;paint();});
    el.querySelector(".ep-new").addEventListener("change",e=>{onlyNew=e.target.checked;paint();});
    el.addEventListener("click",e=>{if(Date.now()-(ZP.t||0)<600)return;const c=e.target.closest(".ep-c");
      if(c){const p=c.dataset.p,i=sel.indexOf(p);if(i>=0)sel.splice(i,1);else if(sel.length<n)sel.push(p);else zwToast(`เลือกได้ ${n} ใบ — แตะใบที่เลือกแล้วเพื่อเอาออกก่อน`);
        if(typeof SFX!=="undefined")SFX.play("peek");paint();return;}
      const b=e.target.closest("[data-ep]");if(!b)return;if(b.dataset.ep==="no")done(null);else if(sel.length===n)done(sel.slice());});});}

/* ---- v190: a long press on a React card in the popup (how a card is read on a phone) shows the card big — letting go no longer uses it;
   a right click does the same on a computer ---- */
{let lp=null;const zoomOf=b=>{const c=b.querySelector(".card[data-uid]"),i=c&&G&&G.players&&G.players[HUMAN].hand.find(x=>x.uid===c.dataset.uid);if(i)zoomPrint(i.print);};
  document.addEventListener("pointerdown",e=>{const b=e.target.closest&&e.target.closest("#reveal .rv-rcard");if(!b)return;
    lp={b,x:e.clientX,y:e.clientY,timer:setTimeout(()=>{if(lp&&lp.b===b){lp.long=true;zoomOf(b);}},420)};},true);
  document.addEventListener("pointermove",e=>{if(lp&&Math.hypot(e.clientX-lp.x,e.clientY-lp.y)>10){clearTimeout(lp.timer);lp.moved=true;}},true);
  const end=()=>{if(lp)clearTimeout(lp.timer);};document.addEventListener("pointerup",end,true);document.addEventListener("pointercancel",end,true);
  document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("#reveal .rv-rcard");if(!b||!lp||lp.b!==b)return;const bad=lp.long||lp.moved;lp=null;
    if(bad){e.stopImmediatePropagation();e.preventDefault();}},true);
  document.addEventListener("contextmenu",e=>{const b=e.target.closest&&e.target.closest("#reveal .rv-rcard");if(!b)return;e.preventDefault();e.stopImmediatePropagation();zoomOf(b);},true);}

/* ---- v190: abilities usable in the opponent's turn ("ผู้เล่นใดก็ได้" / "ในเทิร์นใครก็ได้": ชิโยเมะ, พระแม่อุมาเทวี) — the game asks the
   other player at set moments of the turn player's Main Phase: after a summon, when a Magic or an ability is used (before it works),
   and before the Battle Phase / the end of the turn. A "ผ่าน" stops the summon/Magic questions for that turn; the last two always ask.
   Bot and online play answer through the agents like any other yes/no question. ---- */
async function foeWindow(p,kind){const o=opp(p),P=G&&G.players&&G.players[o];
  if(!P||G.over||G.active!==p||G.foeWin||netGuest())return;
  if(kind!=="toBattle"&&kind!=="endMain"&&P.foePass===G.turnNo)return;
  const zs=[...P.hand,...P.field,...(P.cons||[]),...P.hell,...mzOf(o),...G.lands,...(P.dark||[])],ev={kind,by:p};
  const T={summon:"อัญเชิญ",magic:"ใช้ Magic",ability:"ใช้ความสามารถ",toBattle:"กำลังเข้า Battle Phase",endMain:"กำลังจบเทิร์น"}[kind]||"";
  G.foeWin=1;
  try{for(const x of zs)for(const {a} of abilsFor(o,x)){if(!a.anyTurn||a.why(o,x)||G.over)continue;
      if(!(await agents[o].askYes(x,`${PN(p)}${T}`,`${a.label} — ใช้ตอนนี้ไหม?`,()=>!!(a.foeBot&&a.foeBot(o,x,ev)),{yes:"ใช้เลย",no:"ผ่าน"}))){P.foePass=G.turnNo;continue;}
      if(a.why(o,x))continue;
      await abFire(o,x,a);await runTriggers();return;}}
  finally{G.foeWin=0;render();save();}}
{const f=summon;summon=async function(p){const r=await f.apply(this,arguments);if(r!==false&&!netGuest()&&G._sumFoe!==arguments[1])await foeWindow(p,"summon");return r;};}
{const f=richWindow;richWindow=async function(p,card,kind){if((kind==="Magic"||kind==="สั่งใช้")&&!netGuest())await foeWindow(p,kind==="Magic"?"magic":"ability");return f.apply(this,arguments);};}
{const f=goBattle;goBattle=async function(){if(G&&!G.over&&G.phase==="main"&&canBattle()&&!netGuest()){await foeWindow(G.active,"toBattle");if(G.over)return;}return f.apply(this,arguments);};}
{const f=endTurn;endTurn=async function(){if(G&&!G.over&&G.phase==="main"&&!netGuest()){await foeWindow(G.active,"endMain");if(G.over)return;}return f.apply(this,arguments);};}

/* ---- v191: starting a search (จับคู่ทันที) or going back to the home screen clears whatever the last match left open — the results
   window, the roll windows, card popups. The match rewards are already in the collection, so closing the results loses nothing. ---- */
function clearMatchScreens(){const g=$("gameover");if(g&&!g.hidden){g.hidden=true;g.innerHTML="";}UI.rewards=[];
  /* a finished match leaves no board behind the home screen (v192: the results window has no ดูกระดาน any more) */
  if(G&&G.over&&$("table"))$("table").hidden=true;
  for(const id of ["rngPop","duel","zonePop","evPick"]){const e=$(id);if(e&&!e.hidden){e.hidden=true;e.innerHTML="";}}
  const c=$("castPend");if(c)c.remove();}
{const _h=showHome;showHome=function(){try{clearMatchScreens();}catch(e){}return _h.apply(this,arguments);};}
{const _p=showPick;showPick=function(kind){if(kind==="match")try{clearMatchScreens();}catch(e){}return _p.apply(this,arguments);};}
{const _s=netStart;netStart=async function(){try{clearMatchScreens();}catch(e){}return _s.apply(this,arguments);};}
{const _h=NET_H.start;NET_H.start=function(){try{clearMatchScreens();}catch(e){}return _h.apply(this,arguments);};}

/* ---- v191: แผนการตู้เย็นทับ — shock waves roll out of the Construct, the target shakes ---- */
async function fxShock(fromUid,toUid){const src=document.querySelector(`.mat [data-uid="${fromUid}"]`),dst=document.querySelector(`.mat [data-uid="${toUid}"]`);
  if(!src||RM){await sleep(200);return;}SFX.play("wave");
  const r=src.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,layer=document.body;
  for(let i=0;i<3;i++){const ring=document.createElement("div");ring.className="fx-shock";ring.style.left=cx+"px";ring.style.top=cy+"px";layer.appendChild(ring);
    ring.animate([{transform:"translate(-50%,-50%) scale(.2)",opacity:.95},{transform:"translate(-50%,-50%) scale(7)",opacity:0}],{duration:900,delay:i*180,easing:"cubic-bezier(.2,.7,.3,1)",fill:"both"}).finished.then(()=>ring.remove(),()=>ring.remove());}
  src.animate([{transform:"scale(1)"},{transform:"scale(1.12)"},{transform:"scale(1)"}],{duration:420,easing:"ease-out"});
  await sleep(380);
  if(dst){const d=dst.getBoundingClientRect(),dx=(d.left+d.width/2-cx),dy=(d.top+d.height/2-cy),k=Math.hypot(dx,dy)||1;
    dst.animate([{transform:"translate(0,0)"},{transform:`translate(${dx/k*14}px,${dy/k*14}px) rotate(4deg)`},{transform:`translate(${-dx/k*8}px,${-dy/k*8}px) rotate(-3deg)`},{transform:"translate(0,0)"}],{duration:420,easing:"ease-out"});}
  await sleep(500);}

/* ---- v191: a Magic or React card leaves the hand the moment it is played and waits big in the middle of its player's field while the
   other side may answer; once it has worked (or been cancelled) it moves into its place, getting smaller — onto the Avatar it is worn by,
   the Land zone, or Hell. The card is kept as G.castPend, so the online friend sees the same. ---- */
const castWrap=f=>async function(p,arg){const P=G&&G.players&&G.players[p],uid=typeof arg==="string"?arg:arg&&arg.uid,inst=P&&P.hand.find(i=>i.uid===uid);
  if(!inst||G.castPend)return f.apply(this,arguments);
  const g=G;G.castPend={p,uid:inst.uid,print:inst.print};render();
  try{return await f.apply(this,arguments);}finally{if(g.castPend&&g.castPend.uid===inst.uid){g.castPend=null;if(G===g)render();}}};
castMagicCore=castWrap(castMagicCore);useReact=castWrap(useReact);
let CAST_LAST=null;
function castPaint(){const cp=G&&G.players?G.castPend:null;let el=$("castPend");
  document.querySelectorAll(".cast-gone").forEach(e=>e.classList.remove("cast-gone"));
  if(cp){const mat=$("mat"+cp.p);if(!mat){if(el)el.remove();return;}
    if(cp.p===HUMAN){const h=document.querySelector(`#myHand [data-uid="${cp.uid}"]`);h&&h.classList.add("cast-gone");}
    mat.querySelectorAll(".mg-res").forEach(e=>e.classList.add("cast-gone"));
    if(!el){el=document.createElement("div");el.id="castPend";el.setAttribute("aria-live","polite");document.body.appendChild(el);}
    if(el.dataset.uid!==cp.uid){el.dataset.uid=cp.uid;el.className=cp.p===HUMAN?"me":"op";
      el.innerHTML=`${cardHTML({uid:cp.uid,print:cp.print,buffs:[],mods:[]},{big:true,static:true})}<small></small>`;
      if(!RM)el.firstElementChild.animate([{transform:"scale(.4) translateY(60px)",opacity:0},{transform:"scale(1.06)",opacity:1,offset:.7},{transform:"none"}],{duration:420,easing:"cubic-bezier(.2,.9,.3,1.2)"});}
    const r=mat.getBoundingClientRect();el.style.left=(r.left+r.width/2)+"px";el.style.top=(r.top+r.height/2)+"px";
    el.querySelector("small").textContent=G.res[cp.p]&&G.res[cp.p].uid===cp.uid?"กำลังใช้":"รอการตอบโต้…";
    const c=el.querySelector(".card");CAST_LAST={uid:cp.uid,print:cp.print,p:cp.p,rect:c?c.getBoundingClientRect():null};return;}
  /* v195: a Magic that went to Hell (used, or cancelled) dissolves where it waited; one worn or placed as a Land flies to its place */
  if(CAST_LAST){const L=CAST_LAST;CAST_LAST=null;const P=G.players[L.p],c=el&&el.querySelector(".card");
    if(c&&xfxOn()&&P.hell.some(h=>h.uid===L.uid)&&!document.querySelector(`.mat [data-uid="${L.uid}"]:not(.z-hell *)`))xfxDissolve(c,L.p);else castFly(L);}
  if(el)el.remove();}
/* where the card went: worn on an Avatar or placed as a Land (its element on the table), else Hell (the Hell zone) — back in the hand: nowhere */
function castFly(L){if(!L.rect||RM||!G||!G.players)return;const P=G.players[L.p];if(P.hand.some(i=>i.uid===L.uid))return;
  let dest=[...document.querySelectorAll(`.mat [data-uid="${L.uid}"],.lands [data-uid="${L.uid}"],#landZ [data-uid="${L.uid}"]`)].find(e=>e.offsetParent);
  const toHell=!dest;if(toHell)dest=document.querySelector(`#mat${L.p} .z-hell`)||document.querySelector(`#mat${L.p} [class*="hell"]`);if(!dest)return;
  const d=dest.getBoundingClientRect(),s=L.rect,fly=document.createElement("div");fly.className="cast-fly";
  fly.innerHTML=cardHTML({uid:L.uid,print:L.print,buffs:[],mods:[]},{big:true,static:true});fly.style.left=s.left+"px";fly.style.top=s.top+"px";fly.style.width=s.width+"px";document.body.appendChild(fly);
  if(!toHell)dest.style.visibility="hidden";
  const k=Math.min(d.width/s.width,d.height/s.height),dx=d.left+d.width/2-(s.left+s.width/2),dy=d.top+d.height/2-(s.top+s.height/2);
  fly.animate([{transform:"none",opacity:1},{transform:`translate(${dx}px,${dy}px) scale(${k})`,opacity:toHell?.15:1}],{duration:520,easing:"cubic-bezier(.55,0,.3,1)",fill:"forwards"})
    .finished.catch(()=>{}).then(()=>{fly.remove();dest.style.visibility="";});}
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{castPaint();}catch(e){}return r;};}
addEventListener("resize",()=>{try{castPaint();}catch(e){}});

/* ---- v194: online, the friend sees the fight effects too — the lunge, the hit, the beam / ripple of an ability, the explosion of a
   destroyed card. They used to play only on the host's screen. Cards are found by uid; a target that is not a card (a house) by side. ---- */
const fxDesc=el=>{if(!el)return null;const u=el.dataset&&el.dataset.uid;if(u)return {u};const m=el.closest&&el.closest("#mat0,#mat1,#life0,#life1");return m?{side:+m.id.slice(-1),life:m.id.startsWith("life")}:null;};
const fxFind=d=>{if(!d)return null;if(d.u)return document.querySelector(`#table [data-uid="${d.u}"]`);const p=d.side===0||d.side===1?1-d.side:d.side;return d.life?$("life"+p):(document.querySelector(`#mat${p} .z-home`)||$("life"+p));};
const fxSend=o=>{if(netHost()&&NET.inGame&&SET.fx)netFx("fx2",[o]);};
{const _l=lungeFx;lungeFx=function(uid,target){fxSend({fn:"lunge",uid,t:fxDesc(target)});return _l.apply(this,arguments);};}
{const _s=fxStrike;fxStrike=function(src,uids,kind){fxSend({fn:"strike",src,uids,kind});return _s.apply(this,arguments);};}
{const _h=hitFx;hitFx=function(uids){if(!fxNow())fxSend({fn:"hit",uids});return _h.apply(this,arguments);};}
{const _p=pulseFx;pulseFx=function(uid){if(!fxNow())fxSend({fn:"pulse",uid});return _p.apply(this,arguments);};}
{const _d=destroyUnits;destroyUnits=function(uids){if((uids||[]).length)fxSend({fn:"boom",uids:uids.slice()});return _d.apply(this,arguments);};}
function fxPlay(o){if(!o||!G||!G.players)return;
  if(o.fn==="lunge")lungeFx(o.uid,fxFind(o.t));
  else if(o.fn==="strike")fxStrike(o.src,o.uids||[],o.kind||"hit");
  else if(o.fn==="hit")hitFx(o.uids||[]);
  else if(o.fn==="pulse")pulseFx(o.uid);
  else if(o.fn==="boom"){SFX.play("boom");if(SET.fx&&!RM)for(const u of o.uids||[]){const t=document.querySelector(`#table [data-uid="${u}"]`);if(t){const b=mid(t);fxBurst(b.x,b.y,"boom",b.w*1.3);}}}}
{const _fx=NET_H.fx;NET_H.fx=function(d){if(d&&d.fn==="fx2"){const a=netDec(d.args)||[];try{fxPlay(a[0]);}catch(e){netWarn("fx2",e);}return;}return _fx.apply(this,arguments);};}

/* ---- v194: playing a Land over a Land sends the old one to Hell at once — even if the new Land is then cancelled ---- */
{const _c=castMagicCore;castMagicCore=async function(p,uid){const P=G&&G.players&&G.players[p],inst=P&&P.hand.find(i=>i.uid===uid);
  if(inst&&C(inst).subtype==="Land"&&!magicCheck(p,inst))while(G.lands.length>=landLimit()){const old=G.lands.shift();toHell(old.owner,old);log(`${C(old).name}เดิมของ${PN(old.owner)}ลงนรก (ลง Land ใหม่ทับ)`,"sys");render();}
  return _c.apply(this,arguments);};}

/* ---- v197: lightning — when a thunder card attacks (ธอร์, ซุส, เทพเจ้าสายฟ้า, 2 แสนโวลต์ …) a bolt falls from above the screen onto the target ---- */
/* v199: also พระอิศวร (4 versions) and พระอินทร์ (2) — the gods of thunder in Thai lore */
const BOLT_CARDS=new Set(["BT02-018","BT09-024","CC02-006","BT11-049","SD08-004","SD01-001","BT09-001","BT10-002","CC01-001","SD01-003","KD01-007",
  /* v200: พระอิศวรปลอม and the electric appliances */"BT06-010","BT11-037","BT11-038","BT11-039","BT11-040","BT11-041"]);
const isBolt=u=>!!u&&(BOLT_CARDS.has(u.print)||/ธอร์|ซุส|สายฟ้า|แสนโวลต์/.test(String(C(u).name||"")));
/* v198: a real-looking bolt — a thin white core with a soft blue glow, many small zigzags (each half split again), thin side
   forks, two quick flickers and a faint flash */
function boltPath(x1,y1,x2,y2,rough,depth){if(depth<=0)return [[x2,y2]];const mx=(x1+x2)/2+(Math.random()-.5)*rough,my=(y1+y2)/2+(Math.random()-.5)*rough*.25;
  return [...boltPath(x1,y1,mx,my,rough*.55,depth-1),...boltPath(mx,my,x2,y2,rough*.55,depth-1)];}
function fxBolt(x,y,w){if(!SET.fx||RM)return;const fx=$("fx");if(!fx)return;SFX.play("thunder");
  const sx=x+(Math.random()-.5)*w*.8,pts=[[sx,-20],...boltPath(sx,-20,x,y,Math.min(160,y*.35),6)];
  const toD=P=>P.map((p,i)=>(i?"L":"M")+p[0].toFixed(1)+" "+p[1].toFixed(1)).join(" ");
  let forks="";for(let k=0;k<3;k++){const a=pts[Math.floor(pts.length*(.25+Math.random()*.5))],len=40+Math.random()*70,dir=Math.random()>.5?1:-1;
    forks+=`<path d="${toD([[a[0],a[1]],...boltPath(a[0],a[1],a[0]+dir*len*.8,a[1]+len,26,3)])}" class="bf"/>`;}
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("class","fx-bolt");svg.setAttribute("width",innerWidth);svg.setAttribute("height",innerHeight);
  svg.innerHTML=`<path d="${toD(pts)}" class="bo"/>${forks}<path d="${toD(pts)}" class="bi"/>`;fx.appendChild(svg);
  svg.animate([{opacity:0},{opacity:1,offset:.04},{opacity:.15,offset:.16},{opacity:1,offset:.24},{opacity:.4,offset:.4},{opacity:0}],{duration:380,easing:"linear",fill:"forwards"}).finished.then(()=>svg.remove(),()=>svg.remove());
  const fl=document.createElement("div");fl.className="fx-flash";fx.appendChild(fl);
  fl.animate([{opacity:0},{opacity:.22,offset:.05},{opacity:0,offset:.18},{opacity:.12,offset:.26},{opacity:0}],{duration:380,fill:"forwards"}).finished.then(()=>fl.remove(),()=>fl.remove());
  const g=document.createElement("div");g.className="fx-zap";g.style.left=x+"px";g.style.top=y+"px";fx.appendChild(g);
  g.animate([{opacity:0,transform:"translate(-50%,-50%) scale(.3)"},{opacity:1,transform:"translate(-50%,-50%) scale(1)",offset:.15},{opacity:0,transform:"translate(-50%,-50%) scale(1.4)"}],{duration:420,easing:"ease-out",fill:"forwards"}).finished.then(()=>g.remove(),()=>g.remove());}
{const _l=lungeFx;lungeFx=function(uid,target){try{const f=findUnit(uid);if(f&&isBolt(f.u)&&target){const r=target.getBoundingClientRect();setTimeout(()=>fxBolt(r.left+r.width/2,r.top+r.height/2,r.width),230);}}catch(e){}
  return _l.apply(this,arguments);};}

/* ---- v197: SEC cards in play sparkle — diamond glitter along an attack's path, a sparkle burst when hit or destroyed, glitter on its beams
   and ripples. A card is SEC when the deck put a SEC picture on it. ---- */
const isSecUid=uid=>{const k=typeof ART!=="undefined"&&ART&&ART[uid];return !!k&&/-(SCR|PR|CPR|USEC)$/.test(k);};
const GLIT_COL=["#ffffff","#ffffff","#e8fbff","#fff6d8","#ffe9fb"];
/* v198: tiny four-point stars that twinkle in place and drift a little (smaller and finer than the first version) */
function glitDot(x,y,o){const fx=$("fx");if(!fx)return;const s=document.createElement("i");s.className="fx-glit";const sz=(o.size||9)*(.6+Math.random()*.6);
  s.style.cssText=`left:${x}px;top:${y}px;width:${sz}px;height:${sz}px;color:${GLIT_COL[Math.floor(Math.random()*GLIT_COL.length)]}`;fx.appendChild(s);
  const dx=(o.dx||0)+(Math.random()-.5)*(o.spread||10),dy=(o.dy||0)+(Math.random()-.5)*(o.spread||10)+(o.fall||10),rot=Math.random()*90;
  s.animate([{opacity:0,transform:`translate(-50%,-50%) rotate(${rot}deg) scale(0)`},{opacity:1,transform:`translate(-50%,-50%) rotate(${rot+20}deg) scale(1)`,offset:.3},
    {opacity:.2,transform:`translate(calc(-50% + ${dx*.5}px),calc(-50% + ${dy*.5}px)) rotate(${rot+35}deg) scale(.5)`,offset:.55},
    {opacity:.9,transform:`translate(calc(-50% + ${dx*.75}px),calc(-50% + ${dy*.75}px)) rotate(${rot+50}deg) scale(.8)`,offset:.7},
    {opacity:0,transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) rotate(${rot+70}deg) scale(0)`}],{duration:(o.dur||800)+Math.random()*500,delay:o.delay||0,easing:"ease-out",fill:"both"}).finished.then(()=>s.remove(),()=>s.remove());}
function glitLine(x1,y1,x2,y2,n,ms){if(!SET.fx||RM)return;for(let i=0;i<n;i++){const t=i/(n-1||1);glitDot(x1+(x2-x1)*t+(Math.random()-.5)*16,y1+(y2-y1)*t+(Math.random()-.5)*16,{delay:t*ms,spread:22,fall:24});}}
function glitBurst(x,y,n,r){if(!SET.fx||RM)return;for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,d=r*(.5+Math.random()*.7);glitDot(x,y,{dx:Math.cos(a)*d,dy:Math.sin(a)*d,spread:10,fall:6,size:10,delay:Math.random()*120,dur:650});}}
const elMid=el=>{const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width};};
const uidEl=u=>document.querySelector(`#table [data-uid="${u}"]`);
{const _l=lungeFx;lungeFx=function(uid,target){try{if(isSecUid(uid)&&target){const a=uidEl(uid);if(a){const p=elMid(a),q=elMid(target);glitLine(p.x,p.y,q.x,q.y,26,480);setTimeout(()=>glitBurst(q.x,q.y,18,q.w*.5),300);}}}catch(e){}
  return _l.apply(this,arguments);};}
{const _h=hitFx;hitFx=function(uids){try{for(const u of uids||[])if(isSecUid(u)){const e=uidEl(u);if(e){const q=elMid(e);glitBurst(q.x,q.y,18,q.w*.8);}}}catch(e){}return _h.apply(this,arguments);};}
{const _d=destroyUnits;destroyUnits=function(uids){try{for(const u of uids||[])if(isSecUid(u)){const e=uidEl(u);if(e){const q=elMid(e);glitBurst(q.x,q.y,26,q.w);}}}catch(e){}return _d.apply(this,arguments);};}
{const _s=fxStrike;fxStrike=function(src,uids,kind){try{if(isSecUid(src)&&SET.fx){const a=uidEl(src);if(a){const p=elMid(a);for(const u of uids||[]){const e=uidEl(u);if(e){const q=elMid(e);glitLine(p.x,p.y,q.x,q.y,14,420);setTimeout(()=>glitBurst(q.x,q.y,12,q.w*.6),420);}}}}}catch(e){}
  return _s.apply(this,arguments);};}

/* ---- v206: the Dark Dimension window gets a "สั่งใช้" button under a card that can be used from there (the ไวรัส cards),
   like the Hell window; the ability tray shows one button per card name instead of one per copy ---- */
{const _sd=showDark;showDark=function(){const r=_sd.apply(this,arguments);try{darkAbilButtons();}catch(e){}return r;};}
function darkAbilButtons(){const md=$("modal");if(!md||md.hidden||!G||!G.players)return;const D=G.players[HUMAN].dark||[];
  for(const fig of md.querySelectorAll(".hell-cards figure")){const el=fig.querySelector("[data-puid],[data-uid]");if(!el)continue;
    const uid=el.dataset.puid||el.dataset.uid,x=D.find(i=>i.uid===uid);if(!x)continue;
    for(const {a,i} of abilsFor(HUMAN,x)){if(a.zone!=="dark")continue;
      const why=G.over?"เกมจบแล้ว":G.active!==HUMAN||UI.busy||UI.mode?"ใช้ได้ในเทิร์นของเรา":a.why(HUMAN,x);
      const b=document.createElement("button");b.type="button";b.className="btn sm hab-btn"+(why?" off":"");b.textContent="สั่งใช้";
      b.title=why||a.label;b.setAttribute("aria-label",(why?"ใช้ไม่ได้: "+why+" · ":"")+a.label);
      if(why){b.disabled=true;fig.insertAdjacentHTML("beforeend",`<small class="hab-why">${esc(why)}</small>`);}
      else b.onclick=()=>{const close=[...md.querySelectorAll("button")].find(y=>y.textContent.trim()==="ปิด");if(close)close.click();else md.hidden=true;setTimeout(()=>onAct("xab:"+i+":"+uid),60);};
      fig.appendChild(b);}}}
{const _t=xTrayHTML;xTrayHTML=function(){const h=_t.apply(this,arguments);if(!h)return h;const seen=new Set();
  return h.replace(/<button class="btn sm" data-act="xab:(\d+):[^"]*">([^<]*)<\/button>/g,(m,i,l)=>{const k=i+"|"+l;if(seen.has(k))return "";seen.add(k);return m;});};}

/* ---- v212: an Avatar whose tribe was changed (วูตาตู → ผี, …) shows the new tribe like a changed POWER: a white box with the
   new tribe picture laid over the tribe box printed at the card's top right ---- */
{const _ch=cardHTML;cardHTML=function(inst,o){const h=_ch.apply(this,arguments);try{if(!inst||!inst.print||!G||!G.players)return h;const c=C(inst);if(!c||c.type!=="Avatar")return h;
  const s=symOf(inst);if(!s||s===c.symbol)return h;
  return h.replace(/<\/(\w+)>\s*$/,`<span class="c-sym" title="เผ่าตอนนี้: ${esc(s)} (พิมพ์บนการ์ด: ${esc(c.symbol||"-")})">${symIcon(s,"c-sym-ic")}</span></$1>`);}catch(e){return h;}};}


/* ---- v214: "ไม่รับผลจาก Magic ฝ่ายตรงข้าม" (วีรชนชีวภาพ, หมีเหลือง, น้องส้ม …) holds against every Magic: Normal, Modification, Land and React,
   อุบัติเหตุ!!! too. While a Magic is cast or a React is used, G.xsrc names it, so a destruction it causes is refused (xSave), its
   target lists leave the Avatar out, and อุบัติเหตุ / จิ้มมันเลย are not offered against it. ---- */
function xPaidEarly(p,pay,u){if(!u||!pay)return;
  if(pay.some(i=>i.print==="BT05-042")&&isCol(u,"เขียว"))u.mproof=G.turnNo+1;
  if(pay.some(i=>i.print==="BT05-009")&&hasSym(u,"เปรต"))u.mproof=G.turnNo+1;}
const xsrcRun=async(p,inst,f)=>{const had=G.xsrc;if(!had&&inst)G.xsrc={p,kind:"magic",sub:C(inst).subtype,print:inst.print};try{return await f();}finally{if(!had&&G)G.xsrc=null;}};
{const _c=castMagicCore;castMagicCore=function(p,uid){const P=G&&G.players&&G.players[p],inst=P&&P.hand.find(i=>i.uid===uid);const a=arguments,t=this;return xsrcRun(p,inst,()=>_c.apply(t,a));};}
{const _u=useReact;useReact=function(p,inst){const a=arguments,t=this;return xsrcRun(p,inst,()=>_u.apply(t,a));};}
{const _t=canTarget;canTarget=function(u,by){if(u&&G&&G.xsrc&&G.xsrc.kind==="magic"&&G.xsrc.p===by&&magicProof(u,by))return false;return _t.apply(this,arguments);};}
{const _m=magicCheck;magicCheck=function(p,inst){if(!G||G.xsrc||!inst)return _m.apply(this,arguments);G.xsrc={p,kind:"magic",sub:C(inst).subtype,print:inst.print,check:true};try{return _m.apply(this,arguments);}finally{G.xsrc=null;}};}
{const _r=reactOptions;reactOptions=function(p,ev){const r=_r.apply(this,arguments);if(ev&&ev.kind==="summon"&&ev.unit&&magicProof(ev.unit,p))return r.filter(i=>i.print!=="SD01-017"&&i.print!=="SD03-020");return r;};}


/* ---- v216: Reacts the rules offer at their own moment (หมอมาแล้วววว, ริกกี้ นักปลอมแปลง, ถวาย, รัททาท่วม, วานรร้อนรัก, เหน็บกินมือ,
   แผนการ : ตอกฝาโลง, ช่างมาแล้วววว, Skill : Second Energy, ขอจบรายการ, เหตุผลที่ยังหายใจ) can be answered like any other React:
   the other side may cancel it with ชายจากอนาคต or อย่าให้มีครั้งที่ 2. A cancelled React is used up and goes to Hell. ---- */
async function reactCancel(q,inst){if(!inst||!G||!G.players||G.over)return false;if(!(await reactChain(q,inst)))return false;
  const Q=G.players[q];Q.used.React=true;if(Q.hand.includes(inst)){takeFromHand(q,inst.uid);toHell(q,inst);}log(`${C(inst).name} ถูกยกเลิก`,"sys");render();return true;}

/* ---- v217: online play can no longer freeze for good, and leaving always works.
   Messages are numbered; one that never arrives used to hold every later one (the board, answers, ยอมแพ้) forever while the
   pings still made the friend look online. Now a gap waits 5 seconds, then the game carries on with the next message (the host
   sends the whole board again anyway). ยอมแพ้ on the friend's side ends the game there if the host does not answer within 5 s,
   and leaving the room never stops half-way. ---- */
setInterval(()=>{try{if(!NET.tr||!NET.hold||!NET.hold.size){NET.gapT=0;return;}if(!NET.gapT){NET.gapT=Date.now();return;}if(Date.now()-NET.gapT<5000)return;
  const ks=[...NET.hold.keys()].sort((a,b)=>a-b);netWarn("gap",new Error(`skip ${NET.rseq+1}..${ks[0]-1}`));if(netGuest())netSend("resync",null);NET.rseq=ks[0]-1;
  while(NET.hold.has(NET.rseq+1)){const x=NET.hold.get(NET.rseq+1);NET.hold.delete(NET.rseq+1);NET.rseq++;try{netHandle(x);}catch(e){netWarn("gap handle",e);}}
  NET.gapT=NET.hold.size?Date.now():0;}catch(e){}},1000);
{const _g=giveUp;giveUp=function(){const r=_g.apply(this,arguments);
  if(netGuest()&&G&&G.players&&!G.over){const g=G;setTimeout(()=>{if(G!==g||!G||G.over||!netGuest())return;const why=PN(HUMAN).trim()+"ยอมแพ้";
    G.over={winner:AI,why};NET.gaveOver=true;try{recordMatch(AI,why);}catch(e){}try{UI.busy=false;UI.mode=null;}catch(e){}showGameOver();},5000);}
  return r;};}
{const _l=netLeave;netLeave=function(){try{return _l.apply(this,arguments);}catch(e){netWarn("leave",e);
  try{NET.tr=null;netReset();}catch(_){}try{UI.busy=false;UI.mode=null;$("reveal").hidden=true;$("modal").hidden=true;$("modal").innerHTML="";}catch(_){}showHome();}};}


/* ---- v219: ไอ้ชิด อโยธยา Express (BT08-002): while it is on our Avatar Zone, our ค่ายบางระจัน cards use their abilities without
   the discard cost (เมือง ช่างใหญ่, ผู้นำของเหล่าวีรชน, วิญญาณวีรชน, กำแพงด่านสุดท้าย, เณรคู) ---- */
function chidFree(p){return !!(G&&G.players&&G.players[p]&&G.players[p].field.some(u=>u.print==="BT08-002"&&!noAbil(u)));}


/* ---- v220: คุณบลูลอบสเตอร์ taken into hand by the ability of a บึงทมิฬ (บึงทมิฬ itself, วิหารเจ้าสมุทร which counts as บึงทมิฬ) is shown
   and summoned, the same as when drawn in the Draw Phase (only its own part of xAfterDraw runs: หมอเลิฟ counts Draw Phase draws only) ---- */
async function swampDrawn(p,cards){const P=G.players[p];if(!cards||!cards.length||!cards.some(c=>c.print==="BT06-013"))return;
  const lv=P.love;P.love=null;try{await xAfterDraw(p,cards.filter(c=>c.print==="BT06-013"));}finally{if(P.love==null)P.love=lv;}}


/* ---- v225: alternate names / tribes from card texts that were missing ---- */
X_SYMS["SD05-006"]=["ปลา"];X_NAMES["SD05-006"]=["บึงทมิฬ People"];
/* ---- v225: one wake rule — an Avatar under น้ำซุปชาบู (noWake), หมวดเงียบ (ccLockBy) or ผนึกเงา (stateLock) does not wake by any
   effect; "POWER +2 จนถึง Draw Phase ถัดไปของเรา" (สไปรท์, นักรบทอง) ends when our next turn starts instead of lasting through it ---- */
function wakeOK(u){return !!u&&!(u.noWake>=G.turnNo)&&!(u.ccLockBy&&findUnit(u.ccLockBy))&&u.stateLock!==G.turnNo;}
{const _st=startTurn;startTurn=async function(){try{if(G&&G.players&&!G.over){const p=G.active;for(const u of allUnits())if(u.tbuffs)u.tbuffs=u.tbuffs.filter(b=>b.draw!==p);}}catch(e){}return _st.apply(this,arguments);};}


/* ---- v229: online, the friend's on-card "สั่งใช้" chip ("use:…") and the Magic Zone buttons ("go:…") ran the ability on the friend's
   screen only — the host never heard of it, and the next board from the host undid it (เมฟิสโตเฟเลส's wipe "came back" at Battle
   Phase, หนุมาน from ตรีเพชร "went back" to Hell). They now go to the host like every other ability. ---- */
{const _oa=onAct;onAct=async function(a){if(netGuest()){const s=String(a);
  if(s.startsWith("go:")){const q=s.split(":"),rest=q.slice(2).join(":");if(rest.startsWith("ab:")){UI.selected=null;netAct("ab",[+rest.slice(3),q[1]]);return;}}
  if(s.startsWith("use:")){const q=s.split(":"),ok=tableActs(q[1],q[2]).filter(t=>!t.w);
    if(ok.length===1&&String(ok[0].act).startsWith("ab:")){UI.selected=null;netAct("ab",[+String(ok[0].act).slice(3),ok[0].sel]);return;}}}
  return _oa.apply(this,arguments);};}


/* ---- v230: an Avatar summoned by the ability of any "นักท่องเรื่องราว" (ขวัญตา BT09-042 or มายา BT11-048) gets the abilities its
   text promises (ขวัญตา ราชาแห่งนาค's POWER per Magic in Hell and its สั่งใช้, …) — มายา used to give nothing ---- */
{const _xs=xSummoned;xSummoned=async function(p,u,info){try{if(u&&info&&info.by&&CARDS[info.by]&&String(CARDS[info.by].name).includes("นักท่องเรื่องราว"))u.storyOn=true;}catch(e){}return _xs.apply(this,arguments);};}


/* ---- v232: the boss's rulings (21 Oct) ----
   · กุ่ย / ฮอล / นาย: the name itself or the name followed by a title ("นาย หน้าตาดี") — นายนิรยบาล, นายพลทหารหิมะ are not "นาย"
   · "บีมมิ" in มีมมิจัง ไอดอล No.1 / โอตะคูลา means "มีมมิจัง"
   · เทิร์นละครั้ง marks kept by uid are cleared once their turn is over ---- */
function trioIs(i,n){if(!i)return false;const one=x=>{x=String(x||"").replace(/\s+/g," ").trim();return x===n||x.startsWith(n+" ");};
  return one(nm(i))||(X_NAMES[i.print]||[]).some(one);}
/* v250 (boss, 23 Oct): "บีมมิ" is มีมมิจัง ไอดอลหน้าใหม่ only — the มีมมิ with the จุติ that wears โอตะ */
{const _hn=hasName;hasName=function(i,s){if(s==="บีมมิ"){if(!i||!C(i))return false;const r=(typeof ALIAS!=="undefined"&&ALIAS[i.print])||i.print;return r==="BT02-009";}return _hn.apply(this,arguments);};}
{const _st=startTurn;startTurn=async function(){try{if(G&&G.once)for(const k of Object.keys(G.once))if(G.once[k]<G.turnNo-1)delete G.once[k];}catch(e){}return _st.apply(this,arguments);};}

/* ---- v233: when a card with an ability we use ourselves (สั่งใช้, เลือกปฏิบัติ, เซ่นไหว้ …) comes onto OUR side of the table, a small
   note next to it says when it can be used ("ใช้ได้ใน Main Phase ของเรา · เทิร์นละครั้ง") and whether it can be used right now.
   The timing comes from the ability's own check (its why()), tried in each phase, so the note says what the game really allows.
   Tap the note to close it; it goes by itself after 6 seconds. It watches our own side of the board after every render, so it works
   offline and for both players online (the guest's G is a new object on every update, so cards are told apart by uid, not by object). ---- */
const AH={live:false,prev:new Set(),queue:[],cur:null,tm:0};
const AH_TIME=/^(สั่ง)?ใช้ได้(ใน|เฉพาะ)|^เทิร์นฝ่ายตรงข้าม|^ในเทิร์นใคร/,AH_USED=/ไปแล้ว|ครบแล้ว/;
/* the base engine's own buttons that are not in ABILS */
function ahLegacy(x,zone,m){const out=[];
  if(zone==="field"&&RIDERS.has(x.print))out.push({label:x.print==="SD06-008"?"สวมให้ Avatar ใบอื่น":x.print==="BT06-032"?"สวมใส่ เครื่องบิน Super Air":"ขึ้นรถถัง",why:(p,u)=>!(G.active===p&&(G.phase==="main"||G.phase==="battle"))?"ใช้ได้ใน Main / Battle Phase ของเรา":boardTargets(p,u).length?null:"ไม่มีรถถังฝ่ายเราที่สวมใส่ได้"});
  if(zone==="field"&&x.print==="SD05-005")out.push({label:"คุ้มครองเพื่อน",why:(p,u)=>nurseWhy(p,u)});
  if(zone==="mod"&&m.print==="SD05-018")out.push({label:"ตรีศูล: หา Land บึงทมิฬ",why:(p,u)=>tridentWhy(p,u)});
  if(zone==="land"&&LEGACY_LANDS.has(x.print))out.push({label:C(x).name,why:(p,l)=>landActWhy(p,l.print)});
  return out;}
function ahWhy(a,x,ph,act){const g=G,sv=[g.phase,g.active];g.phase=ph;g.active=act;
  try{const w=a.why(HUMAN,x);return !w?"ok":AH_USED.test(w)?"?":AH_TIME.test(w)?"no":"?";}catch(e){return "?";}finally{g.phase=sv[0];g.active=sv[1];}}
function abilWhen(a,x){if(typeof a.why!=="function")return "ใช้ได้ในเทิร์นของเรา";
  const H=HUMAN,O=opp(HUMAN),m=ahWhy(a,x,"main",H),b=ahWhy(a,x,"battle",H),v=[m,b,ahWhy(a,x,"end",H),ahWhy(a,x,"main",O),ahWhy(a,x,"battle",O)];
  /* a phase stopped by something else (an empty Hell, no target): when some other phase was turned away for its timing, the timing
     check comes first in that why(), so this phase got past it */
  const timed=v.includes("no"),pass=r=>r==="ok"||(r==="?"&&timed);
  if(!timed&&m==="?"&&b==="?")return a.anyTurn?"ใช้ได้ทุกเทิร์น":"ใช้ได้ในเทิร์นของเรา";
  const M=pass(m),B=pass(b),Op=!!a.anyTurn&&(pass(v[3])||pass(v[4]));
  return Op&&(M||B)?"ใช้ได้ทุกเทิร์น":M&&B?"ใช้ได้ใน Main / Battle Phase ของเรา":M?"ใช้ได้ใน Main Phase ของเรา":B?"ใช้ได้ใน Battle Phase ของเรา":Op?"ใช้ได้ในเทิร์นอีกฝ่าย":"ใช้ได้เมื่อเงื่อนไขบนการ์ดครบ";}
function abilHints(x,zone,m){const c=C(m||x),text=String(c.text||""),out=[];let list=[];
  try{list=abilsFor(HUMAN,x).map(r=>r.a).filter(a=>zone==="mod"?a.mod===m.print&&a.zone==="field":zone==="field"?!a.mod&&a.zone==="field":a.zone===zone&&!a.mod);}catch(e){}
  try{list=list.concat(ahLegacy(x,zone,m));}catch(e){}
  for(const a of list){let lab=String(a.label||"").replace(/^สั่งใช้\s*:?\s*/,"").replace(/^[^:]{1,40}:\s*/,s=>s.replace(/:\s*$/,"")===c.name?"":s);
    if(!lab||lab===c.name)lab=/เลือกปฏิบัติ/.test(text)?"เลือกปฏิบัติ":"สั่งใช้ความสามารถ";
    const src=typeof a.why==="function"?String(a.why):"";
    const once=/ไปแล้วในเทิร์นนี้|usedNow\(|\bonce\(/.test(src)||(list.length===1&&/เทิร์นละครั้ง[^\n]*(สั่งใช้|เลือกปฏิบัติ)/.test(text));
    let now="",st="";try{const w=typeof a.why==="function"?a.why(HUMAN,x):null;if(!w){now="ตอนนี้ใช้ได้เลย: แตะการ์ดแล้วกดปุ่ม";st="ok";}else if(!AH_TIME.test(w)){now="ตอนนี้ยังใช้ไม่ได้: "+String(w).slice(0,70);st="no";}}catch(e){}
    out.push({lab,when:abilWhen(a,x),once,now,st});}
  /* "สั่งใช้ ในช่วง End Phase …", "สั่งใช้ หลังจากจบการต่อสู้ …", "สั่งใช้ : เมื่อ …": not buttons, the game asks about these by itself
     when the moment comes (from-hand and from-Hell ones are not about the card now on the table) */
  if(!out.length&&zone!=="mod")for(const line of text.split(/\n+/)){
    const k=line.match(/(เทิร์นละครั้ง\s*)?(?:อัตโนมัติ\s*)?สั่งใช้(?!งาน)(?!\s*จาก\s*(?:บน|ใน)?\s*(?:มือ|นรก|Magic Zone|มิติมืด))([^:]{0,220})(?::\s*(เมื่อ|หลังจาก))?/);
    if(!k||/อัญเชิญ[^:]{0,30}ใบนี้[^:]{0,10}จาก\s*(บน)?มือ|ใบนี้จาก\s*(บน)?มือ[^:]{0,20}อัญเชิญ/.test(line))continue;
    const pre=k[2],ph=(pre.match(/(Draw|Main|Battle|End) Phase/)||[])[0],any=/ใครก็ได้|ผู้เล่นใดก็ได้/.test(pre),foe=/เทิร์น\s*(ของ)?\s*(ฝ่ายตรงข้าม|อีกฝ่าย)|Phase\s*(ของ)?\s*(ฝ่ายตรงข้าม|อีกฝ่าย)/.test(pre);
    const when=ph?`ใช้ได้ใน ${ph} ${any?"ของผู้เล่นใดก็ได้":foe?"ของอีกฝ่าย":"ของเรา"}`:/เมื่อ|หลังจาก/.test(pre)||k[3]?"ใช้ได้เมื่อเกิดเหตุการณ์ที่เขียนบนการ์ด"+(any?" (เทิร์นใครก็ได้)":foe?" (ในเทิร์นอีกฝ่าย)":""):"";
    if(when){out.push({lab:"สั่งใช้ความสามารถ",when,once:!!k[1],now:"ไม่ต้องกดเอง ระบบจะถามเมื่อถึงจังหวะ",st:""});break;}}
  return out;}
/* what of ours is on the table, by uid: units, what they wear, Constructs, our Lands */
function ahTable(){const P=G.players[HUMAN],s=new Map();
  for(const u of P.field){s.set(u.uid,[u,"field",null]);for(const m of u.mods||[])s.set(m.uid,[u,"mod",m]);}
  for(const k of P.cons||[])s.set(k.uid,[k,"cons",null]);
  for(const l of G.lands)if(l.owner===HUMAN)s.set(l.uid,[l,"land",null]);
  return s;}
const ahEl=uid=>{const e=document.querySelector(`#table [data-uid="${uid}"]`);return e&&e.getClientRects().length?e:null;};
const ahShown=sel=>[...document.querySelectorAll(sel)].some(e=>!e.hidden&&e.getClientRects().length);
const ahBlocked=()=>!!(UI.busy||UI.mode||ahShown(".modal,#duel,#evPick,#zonePop,#rngPop,.tut-box"));
function ahPlace(){const c=AH.cur;if(!c)return;const el=ahEl(c.uid);if(!el){ahClose();return;}
  const r=el.getBoundingClientRect(),d=c.d,w=d.offsetWidth,h=d.offsetHeight;let L,T;
  if(r.right+8+w<=innerWidth-6){L=r.right+8;T=r.top+r.height/2-h/2;}
  else if(r.left-8-w>=6){L=r.left-8-w;T=r.top+r.height/2-h/2;}
  else{L=r.left+r.width/2-w/2;T=r.top-h-8;if(T<6)T=r.bottom+8;}
  d.style.left=Math.max(6,Math.min(innerWidth-w-6,L))+"px";d.style.top=Math.max(6,Math.min(innerHeight-h-6,T))+"px";}
function ahClose(){const c=AH.cur;if(!c)return;AH.cur=null;clearTimeout(AH.tm);c.d.classList.add("out");setTimeout(()=>{c.d.remove();ahNext();},220);}
function ahNext(){if(AH.cur||!AH.queue.length)return;
  if(ahBlocked()){clearTimeout(AH.tm);AH.tm=setTimeout(ahNext,600);return;}
  const q=AH.queue.shift();if(!ahEl(q.uid)){ahNext();return;}
  const d=document.createElement("div");d.className="ab-hint";d.setAttribute("role","status");
  d.innerHTML=`<b>${esc(q.name)}</b>${q.hints.slice(0,3).map(h=>`<span class="ah-row"><i>${esc(h.lab)}</i><em>${esc(h.when)}</em>${h.once?`<em class="o">เทิร์นละครั้ง</em>`:""}${h.now?`<small class="ah-now ${h.st}">${esc(h.now)}</small>`:""}</span>`).join("")}${q.hints.length>3?`<small>และอีก ${q.hints.length-3} ความสามารถ (แตะการ์ดเพื่อดู)</small>`:""}`;
  document.body.appendChild(d);AH.cur={uid:q.uid,d};ahPlace();
  d.addEventListener("click",ahClose);AH.tm=setTimeout(ahClose,6000);}
function ahDrop(){AH.queue=[];if(AH.cur){const c=AH.cur;AH.cur=null;clearTimeout(AH.tm);c.d.remove();}}
function ahScan(){try{
  const live=!!(G&&G.players&&!G.over&&!TUT.on&&ahShown("#table")&&!ahShown("#home,.page,#lobby,#builder,.onl-screen,#gameover"));
  if(!live){AH.live=false;AH.prev=new Set();ahDrop();return;}
  const now=ahTable(),was=AH.live,fresh=[...now.keys()].filter(k=>!AH.prev.has(k));AH.live=true;AH.prev=new Set(now.keys());
  AH.queue=AH.queue.filter(q=>now.has(q.key));
  /* the first look at a game (page load, a saved game, joining online) or a whole new board at once: nothing was just played */
  if(was&&fresh.length<4)for(const k of fresh){const [x,z,m]=now.get(k),hs=abilHints(x,z,m);if(hs.length)AH.queue.push({key:k,uid:x.uid,name:C(m||x).name,hints:hs});}
  ahPlace();ahNext();}catch(e){}}
{const _r=render;render=function(){const r=_r.apply(this,arguments);clearTimeout(AH.st);AH.st=setTimeout(ahScan,350);return r;};}

/* ---- v234: fixes from the boss's list (21 ต.ค. 2569) ---- */
/* ไฮแจ็ค ไฮรีเทิร์น: the attacker it hits does no damage to LIFE this attack, even with POWER added on top of the 0 (attackCore reads hjNoLife) */
{const X=XR["BT11-060"],_r=X.run;X.run=async function(p,i,ev){const r=await _r.apply(this,arguments);if(ev&&ev.attacker&&findUnit(ev.attacker.uid))ev.attacker.hjNoLife=G.turnNo;return r;};}
{const _a=attackCore;attackCore=async function(p,aUid){const u=G.players[p].field.find(x=>x.uid===aUid);if(u)u.hjNoLife=0;return _a.apply(this,arguments);};}
{const _f=xFight;xFight=async function(a){try{return await _f.apply(this,arguments);}finally{if(a)a.hjNoLife=0;}};}
/* a Modification with its own POWER rule (XMOD pow) was also counted by the plain "POWER +X" reading of its text: อาลอนไดร์ท, เอกซ์คาลิเบอร์ … gave +4 */
{const _mp=modPow;modPow=function(m){if(m&&XMOD[m.print]&&XMOD[m.print].pow)return 0;return _mp.apply(this,arguments);};}
/* เหน็บกินมือ: answers every taking of cards from the Deck to the hand by an Avatar's or a Magic's ability — draws by ability, searches,
   scouting into the hand — not the Draw Phase, LIFE cards or Constructs. One question per effect, however it is built inside. */
let DFC=0;
const dfcSkip=r=>{if(!r||typeof r!=="string"||/Draw Phase|LIFE/.test(r))return true;const c=Object.values(CARDS).find(x=>x.name===r)||Object.values(CARDS).find(x=>x.name&&r.startsWith(x.name));return !!c&&(c.type==="Construct"||c.type==="Life");};
{const _c=deckFetchCancel;deckFetchCancel=async function(){if(DFC>0)return false;return _c.apply(this,arguments);};}
const dfcAsk=async(p,title)=>{if(DFC>0)return false;const ok=await deckFetchCancel(p,title||"ความสามารถ");if(ok)log(`${title||"ความสามารถ"}: ถูกยกเลิกด้วย เหน็บกินมือ`,"sys");return ok;};
{const _f=drawCards;drawCards=async function(p,n,reason){if(n>0&&G.players[p].deck.length&&!dfcSkip(reason)&&await dfcAsk(p,reason))return 0;DFC++;try{return await _f.apply(this,arguments);}finally{DFC--;}};}
{const _f=scoutPick;scoutPick=async function(p,n,filter,title){if(G.players[p].deck.slice(0,n).some(filter)&&!dfcSkip(title)&&await dfcAsk(p,title))return;DFC++;try{return await _f.apply(this,arguments);}finally{DFC--;}};}
{const _f=searchToHand;searchToHand=async function(p,filter,title){if(G.players[p].deck.some(filter)&&!dfcSkip(title)&&await dfcAsk(p,title))return;DFC++;try{return await _f.apply(this,arguments);}finally{DFC--;}};}
{const _f=deckToHand;deckToHand=async function(p,filter,title){if(!lockDeckFetch(p)&&!dfcSkip(title)&&await dfcAsk(p,title))return null;DFC++;try{return await _f.apply(this,arguments);}finally{DFC--;}};}
/* ภาคีมะม่วง: คำสั่งเสีย "ถ้าถูกทำลายจาก Avatar Zone โดยการ์ดฝ่ายตรงข้าม หรือการ์ด "มะม่วง"" → Magic Zone; otherwise it stays in Hell */
{const _d=xDestroyed;xDestroyed=async function(p,u,why){if(u)(G.mgWhy=G.mgWhy||{})[u.uid]=String(why||"");return _d.apply(this,arguments);};}
mangoLast=async function(p,u){const m=G.b11Opp||{},byOpp=m[u.uid]!=null?m[u.uid]:G.active!==p,byMango=/มะม่วง/.test((G.mgWhy||{})[u.uid]||"");
  if(!byOpp&&!byMango){log(`${C(u).name}: ไม่ได้ถูกทำลายโดยการ์ดฝ่ายตรงข้ามหรือการ์ดมะม่วง — อยู่ในนรก`,"sys");return;}
  const P=G.players[p],h=P.hell.find(i=>i.uid===u.uid);if(h){P.hell.splice(P.hell.indexOf(h),1);toMZ(p,h);log(`${C(h).name} ไปวางบน Magic Zone`,"sys");render();}};
if(XC["BT11-046"])XC["BT11-046"].last=(p,u)=>mangoLast(p,u);
/* ผู้พิทักษ์แห่งภาคีมะม่วง: while it is on our Magic Zone, our ต้นมะม่วง there are not destroyed by the other side's card abilities */
{const _d=destroyFieldCard;destroyFieldCard=async function(x,why){if(x)for(const q of [0,1]){const e=mzOf(q).find(y=>y.uid===x.uid);
    if(e&&hasName(e,"ต้นมะม่วง")&&mzOf(q).some(y=>y.print==="BT10-042")&&(G.xsrc?G.xsrc.p:G.active)!==q){log(`ผู้พิทักษ์แห่งภาคีมะม่วง: ${C(e).name} บน Magic Zone ไม่ถูกทำลายจากความสามารถการ์ดฝ่ายตรงข้าม`,"sys");return false;}}
  return _d.apply(this,arguments);};}

/* ---- v234: ประกาศ — what changed in each update, a button under อีเวนต์ on the home screen (red dot until the newest one is read).
   Add the newest round at the top of NOTICES. ---- */
const NOTICES=[
  {id:"2569-10-21",title:"อัปเดต 21 ต.ค. 2569",gift:{id:"nt-2569-10-21",coins:1000},
    msg:"สวัสดีแฟนตลิ่งชันทุกท่าน ผมทำเกมนี้ทีแรกว่าจะเอาไว้เล่นคนเดียวแก้เหงา แต่ลองทำแบบออนไลน์ไว้เล่นกับเพื่อน ปรากฏว่ามีคนเล่นเพิ่มขึ้นเรื่อยๆ บั๊กก็เจอเรื่อยๆ เหมือนกัน เนื่องจากทำอยู่คนเดียว ขออภัยในความผิดพลาดที่เกิดขึ้นด้วย จะเร่งแก้ไขให้ครับ อยากให้อยู่ด้วยกันไปนานๆ นะครับ",
    groups:[
    ["ของใหม่",["ป้ายบอกเฟส: ลงการ์ดที่มีความสามารถสั่งใช้แล้ว จะมีป้ายขึ้นข้างการ์ด บอกว่าใช้ได้ในเฟสไหม เทิร์นละครั้งหรือเปล่า และตอนนี้ใช้ได้หรือยัง (แตะป้ายเพื่อปิด)",
      "หน้าประกาศนี้ ดูได้ที่ปุ่ม ประกาศ ใต้ปุ่มอีเวนต์",
      "ก่อสร้าง Construct สำเร็จ การ์ดจะค่อยๆ โผล่จากพื้นแล้วสั่น · Construct ที่ถูกทำลายจะจมลงดิน แล้วกองนรกเด้ง",
      "สถานะคู่หู (Link): มีป้ายสีขาว ลิงก์ บนการ์ด · ถ้าคู่ออกจากสนาม สถานะและความสามารถส่วนนั้นหายทันที",
      "การสอดแนม (เช่น นครทิเนนทอล): เปิดโชว์การ์ดทุกใบที่สอดแนม แล้วแตะเลือกใบที่ใช้ได้ (ใบที่ไม่ตรงเงื่อนไขเป็นสีเทา) ทั้งเล่นกับบอทและออนไลน์"]],
    ["แก้บั๊ก",["อย่าให้มีครั้งที่ 2: ใช้แล้วนับเป็น React ของเทิร์นนั้น ใช้ React ใบอื่นต่อไม่ได้ · หลังใช้ React ไปแล้ว ใช้ต่อได้เฉพาะ อย่าให้มีครั้งที่ 2 เทิร์นละ 1 ใบ",
      "ไฮแจ็ค ไฮรีเทิร์น: Avatar ที่โดนจะทำความเสียหายกับ LIFE ไม่ได้ แม้มี POWER เพิ่มจากสามัคคีหรือการ์ดอื่น",
      "สัญญาเลือด: อัญเชิญ นายนิรยบาล แว่น จากนรกได้แล้ว",
      "การ์ดสวมที่ POWER ถูกนับซ้ำ 2 รอบ (เช่น ดาบศักดิ์สิทธิ์ อาลอนไดร์ท / เอกซ์คาลิเบอร์ เคยได้ +4) ตอนนี้ได้ตามการ์ด: อาลอนไดร์ท, เอกซ์คาลิเบอร์, ลูกแก้วนาคา, ค้อนโยเนียร์, หอกศักดิ์สิทธิ์ เอ็ดดา, ดาบมารไร้พ่าย, อีโบล่า ซอร์ด",
      "เหน็บกินมือ: ยกเลิกได้ทั้งการจั่ว การค้นการ์ด และการสอดแนมขึ้นมือ ที่มาจากความสามารถ Avatar หรือ Magic ของอีกฝ่าย",
      "ภาคีมะม่วง: คำสั่งเสียไป Magic Zone เฉพาะตอนถูกทำลายโดยการ์ดอีกฝ่าย หรือการ์ด \"มะม่วง\" ตามที่เขียนบนการ์ด",
      "ผู้พิทักษ์แห่งภาคีมะม่วง: ต้นมะม่วงบน Magic Zone เราไม่ถูกทำลายจากความสามารถการ์ดอีกฝ่าย (เดิมยังไม่ทำงาน)",
      "ผู้คุมกฎแห่งภาคีมะม่วง / มาโกะ: ไม่หยิบ Land มะม่วงดราชิลด์ มาเป็น Avatar มะม่วงอีกแล้ว",
      "เฮือกสุดท้าย: หลังใช้แล้ว ใช้ Normal Magic ได้อีก 1 ใบจริง (เดิมการ์ด Normal บางใบยังขึ้นว่าใช้ไปแล้ว)",
      "ฮอล: จุติหา Avatar ที่มีชื่อ นาย ได้ทุกใบ รวมถึง ผู้เจริญ นาย (มีหลายใบให้เลือกเอง) · นาย และ กุ่ย ใช้กฎเดียวกัน",
      "ดาบศักดิ์สิทธิ์ เอกซ์คาลิเบอร์: กันการออกจากสนามได้ทุกแบบ ทั้งกลับขึ้นมือ ส่งลงนรก เนรเทศ กลับเข้า Deck และถูกแย่งควบคุม",
      "สถานะสาหัส: คว่ำ LIFE กลับไม่ได้แล้ว ไม่ว่าจะจากการ์ดใบไหน (ยกเว้น LIFE ที่หงายชั่วคราว กลับคว่ำตามเดิม)",
      "ลูกแม่ศรีนวล และการ์ดที่คว่ำ LIFE: คว่ำใบแรกที่หงายอยู่ (เดิมสุ่ม)",
      "ออนไลน์: มิติมืดของฝ่ายที่เข้าห้องแสดงไม่ขึ้น (อาวุธนคร ไวรัส ฯลฯ) แก้แล้ว",
      "ออนไลน์: จับคู่แล้วบางครั้งขึ้นสนามของเกมเก่าพร้อมหน้าสรุปผล แก้แล้ว",
      "จอมเวทย์ โกลเด้น: ตอนเข้าสถานะ Link ถ้าก่อสร้าง Construct จอมเวทย์ ไม่ได้ จะบอกเหตุผลในบันทึก (ไม่มีในเด็ค/นรก หรือ Construct Zone เต็ม)",
      "บีมมมมมมมมมม: ทำลายได้ทั้ง Avatar, Construct และการ์ดบน Magic Zone ฝ่ายตรงข้าม",
      "ไต้ฝุ่น: มีให้เลือกทั้ง 2 แบบเสมอ (บอกจำนวนเป้าหมาย) · การ์ดที่สวมอยู่ทุกใบนับเป็นการ์ดบน Magic Zone · ใช้เป็น React ในเทิร์นอีกฝ่ายได้ (เกมจะถามตอนอีกฝ่ายอัญเชิญ ใช้ Magic ใช้ความสามารถ ก่อนเข้า Battle และก่อนจบเทิร์น) · เพ้อเจ้อ และ หนังมนุษย์ ชุดแก้แค้น ใช้แบบนี้ได้ด้วย",
      "คาถา เสกควายเข้าท้อง: นับการทำลาย Avatar ด้วยคาถานี้และความสามารถจอมเวทย์ (บอกในบันทึก 1/3 2/3 3/3) ครบ 3 แล้วเปลี่ยนเป็นความสามารถเนรเทศ",
      "หน้าจัดเด็ค: เปิดเด็คที่บันทึกไว้มาแก้แล้ว ภาพการ์ด SEC ไม่หลุดหายอีก",
      "จบเทิร์นอัตโนมัติ: ไม่จบเทิร์นเองแล้วถ้ายังมีความสามารถที่ใช้จากนรกหรือมิติมืดได้ (เช่น มีมมิ นักเรียนดีเด่น, ไวรัส) — เดิมเทิร์นจบไปก่อนกดปุ่มสั่งใช้ทัน",
      "อัญเชิญด้วยความสามารถที่ต้องจ่าย Cost (นักรบ ฮอล, จ่ามะนาวแขนเหล็ก, จูล่ง, โรงเรียนเวทย์มนต์, ใบรับสมัครพนักงาน ทุกสี): ผู้เล่นเลือกการ์ดจ่าย Cost เอง ไม่เลือกให้อัตโนมัติแล้ว",
      "เซอร์นัท สวม ไอ้นัท คนบ้าจั่ว 2 ใบ: โจมตีแล้วจั่ว 2 ใบ (ใบละ 1) ไม่ใช่ 1 ใบ",
      "สัญญาเลือด: แก้ GEM เป็น ม่วง 2 ตามการ์ดจริง ใช้จ่าย Cost ได้แล้ว",
      "Only #1 (เช่น ป่าพงไพร เผ่าพงศ์พันธุ์): เด็คที่จัดไว้ก่อนกติกานี้ (ใส่เกิน 1 ใบ หรือมี Only #1 หลายใบ) ตอนเริ่มเกมจะถูกตัดให้เหลือ 1 ใบ และบอกในบันทึกเกม ทั้งเล่นกับบอทและออนไลน์",
      "ออนไลน์เสถียรขึ้น: ส่งกระดานไม่สำเร็จจะส่งใหม่เอง · ส่งข้อความไม่สำเร็จจะลองซ้ำ · ฝ่ายที่เข้าห้องขอกระดานใหม่เองเมื่อข้อมูลขาด กด รอต่อ หรือกลับเข้าแอป · ลด ping ที่ไม่จำเป็น · ไม่เซฟข้อมูลที่ไม่ได้เปลี่ยน",
      "ออนไลน์: จับคู่แล้วค้างที่หน้าต่างเปลี่ยนการ์ด (โชว์ 7 ใบจากเกมก่อน) แก้แล้ว · เล่นกับคนที่ยังไม่รีเฟรชเวอร์ชันเก่าได้ และเกมจะเตือนให้อีกฝ่ายรีเฟรชหน้าเว็บ",
      "ระบบชื่อการ์ดใหม่: กุ่ย / ฮอล / นาย นับเป็นคำชื่อ (นักรบ ฮอล, ฮอล หน้าตาดี, ผู้เจริญ นาย นับด้วย แต่ นายนิรยบาล ไม่นับ) · การ์ดที่ #ถือว่ามีชื่อ ครบทุกใบ (MEGA ROR.DOR = รถถัง, บิฟร็อสต์ ฯลฯ) · วอเตอร์แมน และ เลอร์ติ๊ก ได้ชื่อที่สองเฉพาะตอนอยู่บนสนาม · ชื่อสะกดต่างนับเป็นชื่อเดียวกัน (รัทาทุย/รัททาทุย, ทศกัณฐ์/ทศกัณฑ์/ทศกัณท์, ฤษี/ฤๅษี) · บึงทมิฬ People ที่ชื่อมีเว้นวรรค 2 ช่องนับถูกแล้ว",
      "นักรบ ฮอล: แลนด์ สมชาย ห้องเช่าถูกๆ ให้ POWER แล้ว และใช้ กุ่ย/ฮอล/นาย หน้าตาดี จ่าย Cost ได้",
      "การ์ดที่ถูกทำลายตอน End Phase (ความกล้าหาญ ฯลฯ): คำสั่งเสียทำงานแล้ว (เช่น นักรบ ฮอล จั่ว 1 ใบ)",
      "ศาสตราจารย์วานร: จั่ว 2 ใบในช่วง End Phase ของทั้งสองฝ่าย (เทิร์นละครั้ง)"]]]}
];
const NT_KEY="ttc-notice-seen";
const ntSeen=()=>{try{return localStorage.getItem(NT_KEY)||"";}catch(e){return "";}};
/* a gift at the bottom of a notice: once per player (kept with the stats, so it follows the account like event gifts) */
const ntGot=g=>!!(loadStats().ntGot||{})[g.id];
function ntGiftHTML(g){return `<div class="nt-gift"><b>🎁 แจกเงิน ${g.coins.toLocaleString("th-TH")}</b>${ntGot(g)?`<button type="button" class="btn sm" disabled>รับแล้ว</button>`:`<button type="button" class="btn sm primary" data-nt-gift="${esc(g.id)}">รับเงิน</button>`}</div>`;}
function ntHTML(){return `<div class="nt-list">${NOTICES.map((n,k)=>`<section class="nt-item${k?"":" new"}"><h3>${esc(n.title)}${k?"":`<em>ล่าสุด</em>`}</h3>${n.msg?`<div class="nt-msg"><h4>ข้อความจากผู้พัฒนา</h4><p>${esc(n.msg)}</p></div>`:""}${n.groups.map(([g,xs])=>`<h4>${esc(g)}</h4><ul>${xs.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`).join("")}${n.gift?ntGiftHTML(n.gift):""}</section>`).join("")}</div>`;}
document.addEventListener("click",e=>{const b=e.target.closest("[data-nt-gift]");if(!b)return;e.preventDefault();e.stopImmediatePropagation();
  const g=NOTICES.map(n=>n.gift).find(x=>x&&x.id===b.dataset.ntGift);if(!g||ntGot(g))return;
  const s=loadStats();s.ntGot=s.ntGot||{};s.ntGot[g.id]=Date.now();saveStats(s);const c=loadColl();c.coins+=g.coins;saveColl(c);
  if(typeof SFX!=="undefined")SFX.play("draw");zwToast(`ได้เงิน +${g.coins.toLocaleString("th-TH")}`);b.outerHTML=`<button type="button" class="btn sm" disabled>รับแล้ว</button>`;
  try{if($("home")&&!$("home").hidden)showHome();}catch(_){}},true);
function showNotices(){try{localStorage.setItem(NT_KEY,NOTICES[0].id);}catch(e){}ntPaintBtn();modalAsk("ประกาศ",ntHTML(),[["ปิด",true,"primary"]]);}
function ntPaintBtn(){const h=$("home");if(!h||!NOTICES.length)return;let b=h.querySelector(".nt-btn");
  if(!b){b=document.createElement("button");b.type="button";b.className="nt-btn";b.dataset.home="notices";b.setAttribute("aria-label","ประกาศ");b.innerHTML='<span aria-hidden="true">📢</span><small>ประกาศ</small>';(h.querySelector(".hm-inner")||h).appendChild(b);}
  b.classList.toggle("dot",ntSeen()!==NOTICES[0].id);b.classList.toggle("solo",!h.querySelector(".ev-btn"));}
document.addEventListener("click",e=>{const b=e.target.closest('#home [data-home="notices"]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();showNotices();},true);
{const _h=showHome;showHome=function(){const r=_h.apply(this,arguments);try{ntPaintBtn();}catch(e){}return r;};}
{const _p=evPaintBtn;evPaintBtn=function(){const r=_p.apply(this,arguments);try{ntPaintBtn();}catch(e){}return r;};}

/* ---- v234: ผู้พัฒนา — a name saved as "ชื่อ#รหัสลับ" keeps only "ชื่อ", shown in red with a star wherever it appears on the
   home / profile / game / match screens, and to the other player online. The code itself is not in this file: only a hash of a hash.
   The profile keeps the first hash (DEV.tok); the other side checks it against DEV_H. ---- */
const DEV_H="946a5295c1487e71a69d17c541d70f8b7b394ff381cb5385740d4aab5beef5ee";
const DEV={ok:new Map(),names:new Set(),me:false,peer:false,peerTok:""};
async function devHash(s){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
async function devCheck(t){if(t==="owner_token"||(typeof loadProf==="function"&&loadProf().isOwner))return true;if(!t||typeof t!=="string"||t.length!==64)return false;if(DEV.ok.has(t))return DEV.ok.get(t);let v=false;try{v=(await devHash(t))===DEV_H;}catch(e){}DEV.ok.set(t,v);return v;}
async function devRefresh(){DEV.me=await devCheck(loadProf().dev);DEV.peer=await devCheck(DEV.peerTok);
  DEV.names=new Set();if(DEV.me)DEV.names.add(playName());if(DEV.peer&&NET.room&&NET.room.peer&&NET.room.peer.name)DEV.names.add(String(NET.room.peer.name));devPaintSoon();}
/* saving the name: "ชื่อ#รหัส" with the right code → ชื่อ + the developer mark (the profile page's own handler is skipped) */
document.addEventListener("click",e=>{if(!e.target.closest("[data-prof-name]"))return;const el=$("prName"),raw=el?String(el.value||"").trim():"",k=raw.lastIndexOf("#");if(k<0)return;
  e.preventDefault();e.stopImmediatePropagation();const base=raw.slice(0,k).trim().slice(0,20)||"บอส",code=raw.slice(k+1);
  (async()=>{let tok="";try{tok=await devHash("ttc-dev|"+code);}catch(_){}const p=loadProf();
    const oldFull=String(p.name||tcGetActiveUser()||"").trim();
    const hashIdx=oldFull.lastIndexOf("#");
    const tag=hashIdx>=0?oldFull.slice(hashIdx):("#"+String(Math.floor(1000+Math.random()*9000)));
    const isDev=await devCheck(tok);
    const newBase=isDev?base:raw.slice(0,20);
    const newFull=newBase+tag;
    if(isDev){p.dev=tok;}
    if(oldFull&&oldFull!==newFull&&typeof tcRenamePlayer==="function"){
      tcRenamePlayer(oldFull,newFull,false);
    }else{
      p.name=newFull;
      saveProf(p);
    }
    if(isDev) zwToast("ตั้งชื่อผู้พัฒนาแล้ว ★");
    await devRefresh();renderPage(true);})();},true);
/* online: the mark goes with the name in the join / room messages */
{const _s=netSend;netSend=function(kind,data){try{const t=loadProf().dev||"";if(t&&data){if(kind==="join")data=Object.assign({},data,{dev:t});else if(kind==="room"&&data.host)data=Object.assign({},data,{host:Object.assign({},data.host,{dev:t})});}}catch(e){}return _s.call(this,kind,data);};}
{const _h=netHandle;netHandle=function(m){try{const d=m&&m.d?JSON.parse(m.d):null;const t=m&&m.kind==="join"?d&&d.dev:m&&m.kind==="room"?d&&d.host&&d.host.dev:null;if(t!==null&&t!==undefined&&t!==DEV.peerTok){DEV.peerTok=String(t||"");setTimeout(devRefresh,0);}}catch(e){}return _h.apply(this,arguments);};}
{const _r=netReset;netReset=function(){const r=_r.apply(this,arguments);DEV.peerTok="";DEV.peer=false;setTimeout(devRefresh,0);return r;};}
/* paint: a text node that is exactly a developer's name, on the screens where names are shown */
const DEV_ROOTS="#home,#table,#duel,.countdown,.onl-screen,#lobby,.page,#gameover,#modal";
function devPaint(){if(!DEV.names.size){document.querySelectorAll(".dev-nm").forEach(e=>e.classList.remove("dev-nm"));return;}
  for(const root of document.querySelectorAll(DEV_ROOTS)){const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
    while(n=w.nextNode()){const t=n.nodeValue.trim();if(!t||!DEV.names.has(t))continue;const el=n.parentElement;if(!el||el.closest("input,textarea,.log,#log,.lg")||el.classList.contains("dev-nm"))continue;el.classList.add("dev-nm");}}}
let devT=0;function devPaintSoon(){clearTimeout(devT);devT=setTimeout(()=>{try{devPaint();}catch(e){}},150);}
new MutationObserver(()=>{if(DEV.names.size && !(typeof tcIsDevMarking !== "undefined" && tcIsDevMarking))devPaintSoon();}).observe(document.documentElement,{childList:true,subtree:true});
setTimeout(devRefresh,300);

/* ---- v235: เฮือกสุดท้าย — a first-engine Normal Magic played as the extra one uses the extra up (its own cast code only marks used.Normal) ---- */
{const _c=castMagicCore;castMagicCore=async function(p,uid){const P=G.players[p],inst=P.hand.find(i=>i.uid===uid),c=inst&&C(inst);
  const extra=!!(c&&c.subtype==="Normal"&&P.used.Normal&&P.extraNormal===G.turnNo&&!P.extraNormalUsed&&xExtraOK(p,inst));
  const r=await _c.apply(this,arguments);if(extra&&!P.hand.includes(inst))P.extraNormalUsed=true;return r;};}

/* ---- v236 ---- */
/* สถานะสาหัส (every LIFE face up): no LIFE goes back face down. healLife turns the first face-up one (it used to pick at random) */
healLife=function(p){if(lifeLocked()){log("โรงบาลรัฐ: LIFE เปลี่ยนเป็นสภาพคว่ำไม่ได้","sys");return null;}
  if(crit(p)){log(`${PN(p)}อยู่ในสถานะสาหัส — คว่ำ LIFE ไม่ได้`,"sys");return null;}
  const ups=G.players[p].life.filter(l=>l.up);if(!ups.length)return null;const l=ups[0];l.up=false;log(`คว่ำ LIFE "${C(l).name}" ของ${PN(p)}กลับคืน 1 ใบ`,"sys");return l;};
/* ดาบศักดิ์สิทธิ์ เอกซ์คาลิเบอร์: also when its wearer would leave the Avatar Zone without being destroyed (back to the hand, sent to Hell,
   banished, back into the Deck, taken over) by the other side — the sword is destroyed instead and the Avatar stays */
function exSave(u,how){const f=u&&findUnit(u.uid);if(!f)return false;const m=(f.u.mods||[]).find(x=>x.print==="BT08-060");if(!m)return false;
  if((G.xsrc?G.xsrc.p:G.active)===f.p)return false;
  f.u.mods=f.u.mods.filter(x=>x!==m);toHell(f.p,m);log(`เอกซ์คาลิเบอร์ ถูกทำลายแทน — ${nm(f.u)} ไม่${how}`,"sys");render();return true;}
{const _b=bounceUnit;bounceUnit=function(uid){const f=findUnit(uid);if(f&&exSave(f.u,"กลับขึ้นมือ"))return null;return _b.apply(this,arguments);};}
{const _s=sendToHellFrom;sendToHellFrom=function(uid,why){const f=findUnit(uid);if(f&&exSave(f.u,"ถูกส่งลงนรก"))return;return _s.apply(this,arguments);};}
{const _x=banishUnit;banishUnit=function(u){if(exSave(u,"ถูกเนรเทศ"))return;return _x.apply(this,arguments);};}
for(const n of ["toDeckTop","toDeckBottom","toDeckShuffle"])if(typeof window[n]==="function"){const _f=window[n];window[n]=function(u){if(exSave(u,"กลับเข้า Deck"))return;return _f.apply(this,arguments);};}
toDeckTop=window.toDeckTop;toDeckBottom=window.toDeckBottom;toDeckShuffle=window.toDeckShuffle;
{const _t=takeControl;takeControl=function(p,u){if(u&&findUnit(u.uid)&&findUnit(u.uid).p!==p&&(u.mods||[]).some(x=>x.print==="BT08-060")){const f=findUnit(u.uid),m=u.mods.find(x=>x.print==="BT08-060");u.mods=u.mods.filter(x=>x!==m);toHell(f.p,m);log(`เอกซ์คาลิเบอร์ ถูกทำลายแทน — ${nm(u)} ไม่ถูกแย่งควบคุม`,"sys");render();return false;}return _t.apply(this,arguments);};}

/* ---- v238 ---- */
/* scouting: a pick that comes with the scouted cards (o.look) opens one window with all of them — the ones that fit can be tapped,
   the rest are grey. It travels with the question online, so the friend sees every scouted card too. */
/* humanAgent is made further down the page: wrap it once the page has run */
setTimeout(()=>{const _pc=humanAgent.pickCards;humanAgent.pickCards=function(title,list,o){
  if(o&&Array.isArray(o.look)&&list&&list.length&&o.look.length>=list.length&&list.every(x=>o.look.some(c=>c&&c.uid===x.uid))){
    if(LOOK_PEND){clearTimeout(LOOK_PEND.timer);LOOK_PEND=null;}lookFlips(o.look.length);return lookPick({p:HUMAN,title,cards:o.look.filter(Boolean)},title,list,o);}
  return _pc.apply(this,arguments);};},0);
/* คู่หู (Link): only while both partners stand on our Avatar Zone — the moment one leaves, the other loses the Link (and what it gives) */
function linkSync(){if(!G||!G.players)return;for(const q of [0,1])for(const u of G.players[q].field)if(u.linked&&!inLink(u,q))u.linked=false;}
for(const n of ["destroyUnit","bounceUnit","sendToHellFrom","leaveField","takeControl","sacrifice"])if(typeof window[n]==="function"){const _f=window[n];window[n]=function(){const r=_f.apply(this,arguments);try{linkSync();}catch(e){}return r;};}
destroyUnit=window.destroyUnit;bounceUnit=window.bounceUnit;sendToHellFrom=window.sendToHellFrom;leaveField=window.leaveField;takeControl=window.takeControl;sacrifice=window.sacrifice;
{const _d=destroyUnits;destroyUnits=async function(){const r=await _d.apply(this,arguments);try{linkSync();}catch(e){}return r;};}
/* the Link tag on the card, like โล่มนุษย์ / สามัคคี: a white box that says ลิงก์ */
{const _ch=cardHTML;cardHTML=function(inst){let h=_ch.apply(this,arguments);
  try{if(inst&&inst.linked&&G&&G.players&&findUnit(inst.uid)&&inLink(inst)){const tag='<i class="k-link">ลิงก์</i>';
    if(h.includes('<span class="c-kw">'))h=h.replace('<span class="c-kw">','<span class="c-kw">'+tag);
    else{const k=h.lastIndexOf("</");h=h.slice(0,k)+`<span class="c-kw">${tag}</span>`+h.slice(k);}}}catch(e){}return h;};}
/* จอมเวทย์ โกลเด้น: entering the Link builds a Construct "จอมเวทย์" from the Deck or Hell — a choice when there are several, and a line
   in the log when there is none or it cannot be built */
if(XC["BT10-025"])XC["BT10-025"].linkEnter=async p=>{const P=G.players[p],pool=[...P.deck,...P.hell].filter(i=>C(i).type==="Construct"&&isMage(i));
  if(!pool.length){log("จอมเวทย์ โกลเด้น: ไม่มี Construct จอมเวทย์ ใน Deck หรือนรก","sys");return;}
  const ok=pool.filter(c=>canPlaceCons(p,c));if(!ok.length){log("จอมเวทย์ โกลเด้น: ก่อสร้างไม่ได้ (Construct Zone เต็ม หรือมีใบชื่อนี้อยู่แล้ว)","sys");return;}
  const c=ok.length>1?await pickFrom(p,ok,"จอมเวทย์ โกลเด้น: เลือก Construct จอมเวทย์ ที่จะก่อสร้าง"):ok[0];if(!c)return;
  const fromDeck=P.deck.includes(c);await placeConstruct(p,c,fromDeck?"deck":"hell");if(fromDeck)shuffle(P.deck);render();};

/* ---- v238: a card that comes onto the Avatar / Construct Zone rises out of the ground and shakes; a card destroyed there sinks back
   into the ground, then the Hell pile it went to pops. Read from the board after each render (both sides, offline and online), so it
   never holds the game up. ---- */
const GF={live:false,prev:new Map(),rise:new Map(),st:0};
const gfShown=sel=>[...document.querySelectorAll(sel)].some(e=>!e.hidden&&e.getClientRects().length);
/* v245: Constructs only (the boss: the ground effect is for building a Construct and for a Construct destroyed) */
function gfTable(){const m=new Map();for(const q of [0,1]){const Q=G.players[q];for(const k of Q.cons||[])m.set(k.uid,q);}return m;}
function gfSink(node,rect,q){if(!node||!rect||!rect.width)return;const g=node.cloneNode(true);g.classList.add("gf-ghost","gf-sink");g.removeAttribute("data-uid");g.removeAttribute("data-act");
  Object.assign(g.style,{position:"fixed",left:rect.left+"px",top:rect.top+"px",width:rect.width+"px",height:rect.height+"px",margin:"0",zIndex:24,pointerEvents:"none"});
  document.body.appendChild(g);setTimeout(()=>{g.remove();const h=document.querySelector(`#mat${q} .z-hell`);if(h){h.classList.remove("gf-hellpop");void h.offsetWidth;h.classList.add("gf-hellpop");setTimeout(()=>h.classList.remove("gf-hellpop"),700);}},620);}
function gfScan(){try{
  const live=!!(G&&G.players&&!(typeof TUT!=="undefined"&&TUT.on)&&SET.fx!==false&&gfShown("#table")&&!gfShown("#home,.page,#lobby,#builder,.onl-screen"));
  if(!live){GF.live=false;GF.prev=new Map();return;}
  const now=gfTable(),seen=new Map();
  for(const [uid,q] of now){const el=document.querySelector(`#table [data-uid="${uid}"]`);if(el)seen.set(uid,{q,el,rect:el.getBoundingClientRect()});}
  if(GF.live){
    const fresh=[...seen.keys()].filter(k=>!GF.prev.has(k));
    if(fresh.length<5)for(const k of fresh)GF.rise.set(k,Date.now());
    for(const [uid,o] of GF.prev)if(!now.has(uid)&&G.players[o.q].hell.some(i=>i.uid===uid))gfSink(o.el,o.rect,o.q);}
  /* a render may rebuild the card mid-rise: it carries on from where it was */
  for(const [uid,t] of GF.rise){const age=Date.now()-t,o=seen.get(uid);if(age>900||!o){GF.rise.delete(uid);continue;}
    if(!o.el.classList.contains("gf-rise")){o.el.style.animationDelay=(-age)+"ms";o.el.classList.add("gf-rise");}}
  GF.live=true;GF.prev=seen;}catch(e){}}
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{gfScan();}catch(e){}return r;};}

/* ---- v239 ---- */
/* the other side's cards on the field that a "การ์ดบนสนาม" effect can pick: Avatars (that can be targeted), Constructs, the cards on the
   Magic Zone (worn ones and the ones resting there) */
function foeFieldCards(p,o){o=o||{};const q=opp(p),Q=G.players[q],out=[];
  if(o.av!==false)for(const u of Q.field)if(canTarget(u,p))out.push(u);
  if(o.cons!==false)for(const k of Q.cons||[])out.push(k);
  if(o.mz!==false){for(const u of Q.field)for(const m of u.mods||[])out.push(m);for(const e of mzOf(q))out.push(e);}
  return out;}
async function destroyFoeCard(p,c,why){const q=opp(p);if(!c)return;if(mzOf(q).includes(c)){mzToHell(q,c,why);render();return;}if(findUnit(c.uid)){await xKill([c.uid],why);return;}await destroyFieldCard(c,why);render();}
/* บีมมมมมมมมมม: also a Construct or a card on the Magic Zone (the boss's ruling) */
if(XM["BT04-044"]){const X=XM["BT04-044"];
  X.why=p=>G.players[p].hand.length<2?"ต้องมีการ์ดบนมือให้ทิ้ง":!foeFieldCards(p).length?"ฝ่ายตรงข้ามไม่มีการ์ดบนสนาม":null;
  X.run=async(p,i,c)=>{if(G.players[p].hand.includes(c.d)){takeFromHand(p,c.d.uid);toHell(p,c.d);}
    const t=await pickFrom(p,foeFieldCards(p),"บีมมม: เลือกการ์ดบนสนามฝ่ายตรงข้ามที่จะทำลาย (Avatar / Construct / Magic Zone)",{prefer:"enemy"});if(!t)return;
    /* a Construct is otherwise only destroyed by an attack — บีม breaks it anyway */
    const fc=findCons(t.uid);if(fc){await hitFx([t.uid]);destroyCons(t.uid,"บีมมมมมมมมมม",true);render();return;}await destroyFoeCard(p,t,"บีมมมมมมมมมม");};}
/* ไต้ฝุ่น: both choices are on offer (each says how many cards it can hit); every card on the other side's Magic Zone counts, worn
   Avatar cards too. A choice with nothing to hit asks again. It can be answered like a React in the other side's turn (below). */
if(XM["BT09-057"]){const X=XM["BT09-057"];
  X.run=async p=>{const o=opp(p),mz=foeFieldCards(p,{av:false,cons:false});
    for(let k=0;k<2&&!G.over;k++){const v=await choose(p,"ไต้ฝุ่น",[{label:`1) ทำลายการ์ดบน Magic Zone ฝ่ายตรงข้าม (${mz.length} ใบ)`,v:1,score:mz.length?2:0},{label:`2) ทำลายการ์ดบน Land Magic Zone (${G.lands.length} ใบ)`,v:2,score:G.lands.some(l=>l.owner!==p)?3:G.lands.length?1:0}]);
      if(v===1&&mz.length){const c=await pickFrom(p,mz,"ไต้ฝุ่น: เลือกการ์ดบน Magic Zone ฝ่ายตรงข้าม",{prefer:"enemy"});if(c)await destroyFoeCard(p,c,"ไต้ฝุ่น");return;}
      if(v===2&&G.lands.length){const l=await pickFrom(p,G.lands.slice(),"ไต้ฝุ่น: เลือก Land");if(l)await destroyFieldCard(l,"ไต้ฝุ่น");return;}
      if(!v)return;log(v===1?"ไต้ฝุ่น: ไม่มีการ์ดบน Magic Zone ฝ่ายตรงข้าม — เลือกใหม่":"ไต้ฝุ่น: ไม่มี Land — เลือกใหม่","sys");}};}
/* Magic usable "as a React" (asReact: ไต้ฝุ่น, เพ้อเจ้อ, หนังมนุษย์ ชุดแก้แค้น) can be played in the other side's turn: the game offers
   them at the same moments as the other "ในเทิร์นใครก็ได้" abilities (a summon, a Magic, an ability, before Battle, before the end) */
{const _fw=foeWindow;foeWindow=async function(p,kind){await _fw.apply(this,arguments);
  try{const o=opp(p),P=G&&G.players&&G.players[o];if(!P||G.over||G.active!==p||G.foeWin||netGuest())return;
    if(kind!=="toBattle"&&kind!=="endMain"&&P.rxPass===G.turnNo)return;
    const T={summon:"อัญเชิญ",magic:"ใช้ Magic",ability:"ใช้ความสามารถ",toBattle:"กำลังเข้า Battle Phase",endMain:"กำลังจบเทิร์น"}[kind]||"";
    G.foeWin=1;try{for(const c of P.hand.slice()){const X=XM[c.print];if(!X||!X.asReact||magicCheck(o,c))continue;
        const yes=await agents[o].askYes(c,`${PN(p)}${T}`,`ใช้ ${C(c).name} เป็น React ตอนนี้ไหม?`,()=>!!(X.bot&&X.bot(o)),{yes:"ใช้เลย",no:"ผ่าน"});
        if(!yes){P.rxPass=G.turnNo;continue;}if(!P.hand.includes(c)||magicCheck(o,c))continue;G.foeWin=0;await castMagicCore(o,c.uid);await runTriggers();return;}}
    finally{G.foeWin=0;render();}}catch(e){netWarn("asReact",e);}};}
/* คาถา เสกควายเข้าท้อง: counts the Avatars it and the "จอมเวทย์" abilities destroy (for its user, the whole game); from the 3rd on, the
   card works with its second text — banish a card on the other side's field and/or one in their Hell and/or one at random from their hand */
const kwaiN=p=>(G.players[p].kwai||0);
{const _d=xDestroyed;xDestroyed=async function(p,u,why,byP){try{const w=String(why||"");if(u&&!/แพ้การต่อสู้|เสมอ/.test(w)&&(/เสกควาย/.test(w)||/จอมเวทย์/.test(w))){
      const by=byP!=null?byP:G.xsrc?G.xsrc.p:G.active;if(by!==p&&G.players[by]){const B=G.players[by];if(B.kwaiSeq===ACT_SEQ&&B.kwaiT===G.turnNo)return _d.apply(this,arguments);B.kwaiSeq=ACT_SEQ;B.kwaiT=G.turnNo;B.kwai=(B.kwai||0)+1;
        if(B.kwai<=3)log(`คาถา เสกควายเข้าท้อง: ทำลาย Avatar ด้วยคาถานี้/จอมเวทย์ ${Math.min(B.kwai,3)}/3${B.kwai===3?" — ความสามารถของการ์ดเปลี่ยนแล้ว":""}`,xcls(by));}}}catch(e){}
  return _d.apply(this,arguments);};}
function kwaiBanish(q,c){const D=G.players[q].dark=G.players[q].dark||[];
  if(findUnit(c.uid)){banishUnit(c,"เสกควายเข้าท้อง");return;}
  if(mzOf(q).includes(c)){leaveMZ(q,c);D.push({uid:c.uid,print:c.print});log(`${C(c).name} ถูกเนรเทศ`,"sys");return;}
  const ci=(G.players[q].cons||[]).indexOf(c);if(ci>=0){G.players[q].cons.splice(ci,1);D.push({uid:c.uid,print:c.print});log(`${C(c).name} ถูกเนรเทศ`,"sys");return;}
  for(const u of G.players[q].field){const k=u.mods.indexOf(c);if(k>=0){u.mods.splice(k,1);D.push({uid:c.uid,print:c.print});log(`${C(c).name} ที่สวมอยู่ ถูกเนรเทศ`,"sys");return;}}
  const li=G.lands.indexOf(c);if(li>=0){G.lands.splice(li,1);G.players[c.owner].dark.push({uid:c.uid,print:c.print});log(`${C(c).name} (Land) ถูกเนรเทศ`,"sys");}}
if(XM["BT09-055"]){const X=XM["BT09-055"],_run=X.run,_bot=X.bot;
  X.run=async function(p,inst){if(kwaiN(p)<3)return _run.apply(this,arguments);const q=opp(p),Q=G.players[q];log("คาถา เสกควายเข้าท้อง (ความสามารถที่เปลี่ยนแล้ว)",xcls(p));
    const fld=[...foeFieldCards(p),...G.lands.filter(l=>l.owner===q)];
    if(fld.length){const c=await pickFrom(p,fld,"เสกควายเข้าท้อง: เนรเทศการ์ดบนสนามฝ่ายตรงข้าม 1 ใบ (ข้ามได้)",{min:0,prefer:"enemy"});if(c)kwaiBanish(q,c);render();}
    if(Q.hell.length&&!G.over){const h=await pickFrom(p,Q.hell.slice(),"เสกควายเข้าท้อง: เนรเทศการ์ดในนรกฝ่ายตรงข้าม 1 ใบ (ข้ามได้)",{min:0});if(h)banishFromHell(q,h);render();}
    if(Q.hand.length&&!G.over&&await xYes(p,inst||Q.hand[0],"เสกควายเข้าท้อง","สุ่มเนรเทศการ์ดบนมือฝ่ายตรงข้าม 1 ใบไหม?",()=>true)){const c=pick(Q.hand);takeFromHand(q,c.uid);(Q.dark=Q.dark||[]).push({uid:c.uid,print:c.print});log(`สุ่มเนรเทศ ${C(c).name} จากมือ${PN(q)}`,"sys");render();}};
  X.bot=p=>kwaiN(p)>=3?(foeFieldCards(p).length+G.players[opp(p)].hand.length>0):_bot?_bot(p):true;}
/* the card text in the game says which side of it is in use */
{const _cl=abilityBlocks;abilityBlocks=function(c){const out=_cl.apply(this,arguments);try{if(c&&c.print==="BT09-055"&&G&&G.players&&kwaiN(HUMAN)>=3&&Array.isArray(out))out.unshift({cls:"gen",tag:"ใช้อยู่",body:"ทำลายครบ 3 ครั้งแล้ว — ใช้ความสามารถที่เปลี่ยนแล้ว (เนรเทศ)"});}catch(e){}return out;};}
/* the deck builder: a saved deck opened again kept its main cards but lost its SEC pictures (they were then gone on the next save) */
{const _ob=openBuilder;openBuilder=function(id){const r=_ob.apply(this,arguments);try{const src=id?deckById(id):null;if(src&&!src.starter&&Array.isArray(src.arts)&&src.arts.length&&BD.deck){BD.deck.arts=src.arts.slice();renderBuilder(true);}}catch(e){}return r;};}

/* ---- v240: จบเทิร์นอัตโนมัติ also looks at abilities used from Hell and the Dark Dimension (มีมมิ นักเรียนดีเด่น, the viruses, …) —
   before, a turn whose only move was one of those ended by itself after the countdown, so the button went away before it could be tapped ---- */
{const _n=nothingToDo;nothingToDo=function(){if(!_n.apply(this,arguments))return false;
  try{const P=G.players[HUMAN];for(const x of [...P.hell,...(P.dark||[])])for(const {a} of abilsFor(HUMAN,x)){let w="x";try{w=a.why(HUMAN,x);}catch(e){}if(!w)return false;}}catch(e){}
  return true;};}

/* ---- v241 ---- */
/* paying a Cost for a summon that an ability starts (นักรบ ฮอล, จ่ามะนาวแขนเหล็ก, จูล่ง, โรงเรียนเวทย์มนต์, ใบรับสมัครพนักงาน …):
   the player picks the cards to pay with, like a normal summon — the bot still pays the way it always did */
async function choosePay(p,cost,inst,title,suggest){if(!(cost>0))return [];if(!isHum(p))return suggest||autoPay(p,cost,inst.uid);
  const P=G.players[p],pool=P.hand.filter(i=>i.uid!==inst.uid&&gemOf(i,inst)>0&&(typeof gemOK!=="function"||gemOK(i,inst)));if(!pool.length)return null;
  for(let k=0;k<3&&!G.over;k++){const pk=await agents[p].pickCards(`${title}: เลือกการ์ดบนมือจ่าย Cost ${cost} (${C(inst).name})`,pool,{min:0,max:pool.length,prefer:"low"});
    if(!pk||!pk.length)return null;const got=pk.filter(x=>P.hand.includes(x));if(payValid(cost,got,C(inst).color,inst))return got;
    log(`${title}: GEM ที่เลือกยังไม่พอ หรือสีไม่ตรง — เลือกใหม่`,"sys");}
  return null;}
/* เซอร์นัท wearing more than one ไอ้นัท คนบ้าจั่ว: each one gives its own draw when it attacks (once a turn each) */
{const nut8=async(p,a)=>{for(const m of (a.mods||[]).filter(x=>x.print==="BT10-008"))if(once(m,"nut8s"))await drawCards(p,1,"เซอร์นัท (ไอ้นัท คนบ้าจั่ว)");};
  for(const k of ["BT08-010","BT11-003"])if(XC[k])XC[k].atk=nut8;}
/* สัญญาเลือด: GEM ม่วง 2 on the real card (the card data had 0, so it could not pay a Cost) */
if(CARDS["KD02-014"])Object.assign(CARDS["KD02-014"],{gem:2,gemColor:"ม่วง"});

/* ---- v242: Only #1 in decks made before the rule (ป่าพงไพร ×4, two Only #1 cards …): the builder stops new ones, but saved decks were
   still played as they were — online and against the bot. Every deck that starts a game now keeps one copy of its first Only #1 card;
   the log says what was taken out (both players' decks, so online it holds for the other side too). ---- */
function onlyTrim(deckDef){if(!deckDef||!Array.isArray(deckDef.main))return {d:deckDef,cut:[]};let seen=false;const cut=[],main=[];
  for(const [p,q] of deckDef.main){const c=CARDS[p]||CARDS[ALIAS[p]];if(c&&c.ex==="Only #1"){if(seen){cut.push(`${c.name} ×${q}`);continue;}seen=true;const lim=(p==="BT11-056"||ALIAS[p]==="BT11-056")?3:1;if(q>lim)cut.push(`${c.name} ×${q-lim}`);main.push([p,Math.min(q,lim)]);}else main.push([p,q]);}
  return {d:cut.length?Object.assign({},deckDef,{main}):deckDef,cut};}
{const _np=newPlayer;newPlayer=function(name,deckDef){const t=onlyTrim(deckDef);
  if(t.cut.length)setTimeout(()=>{try{if(G&&G.players)log(`เด็คของ${name}: Only #1 ใส่ได้ 1 ใบ — ตัดออก ${t.cut.join(", ")}`,"sys");render();}catch(e){}},0);
  return _np.call(this,name,t.d);};}
/* the builder says so when such a deck is opened */
{const _ob=openBuilder;openBuilder=function(id){const r=_ob.apply(this,arguments);try{const t=onlyTrim(BD.deck);if(t.cut.length)zwToast(`เด็คนี้มี Only #1 เกิน 1 ใบ (${t.cut.join(", ")}) — ตอนเล่นจะถูกตัดออก แก้เด็คแล้วบันทึกใหม่ได้`);}catch(e){}return r;};}

/* ---- v243: สถานะสาหัส, for every card at once: a LIFE card of a player whose LIFE is all face up cannot be turned face down, whatever
   card or rule tries it (only the end of a "หงายชั่วคราว" turns its own cards back). Guarded on the LIFE cards themselves, so no path
   can slip past. ---- */
function lifeGuard(l){if(!l||typeof l!=="object"||Object.getOwnPropertyDescriptor(l,"up")&&Object.getOwnPropertyDescriptor(l,"up").get)return;let v=!!l.up;
  Object.defineProperty(l,"up",{enumerable:true,configurable:true,get(){return v;},set(x){x=!!x;
    if(!x&&v&&G&&G.players){const q=[0,1].find(k=>G.players[k].life.includes(l));if(q!=null){const Q=G.players[q];
      const temp=Q.lifeTemp&&Array.isArray(Q.lifeTemp.ids)&&Q.lifeTemp.ids.includes(l.uid);
      if(!temp&&Q.life.every(y=>y.up)){if(G.critMsg!==G.turnNo+"|"+q){G.critMsg=G.turnNo+"|"+q;try{log(`${PN(q)}อยู่ในสถานะสาหัส — คว่ำ LIFE ไม่ได้`,"sys");}catch(e){}}return;}}}
    v=x;}});}
{const _np=newPlayer;newPlayer=function(){const P=_np.apply(this,arguments);try{for(const l of P.life)lifeGuard(l);}catch(e){}return P;};}
/* a saved game that is opened again: its LIFE cards are guarded too */
{const _r=render;render=function(){try{if(G&&G.players&&!netGuest())for(const Q of G.players)for(const l of Q.life)lifeGuard(l);}catch(e){}return _r.apply(this,arguments);};}

/* ---- v244: online play keeps itself in step (from a code review) ----
   · a board write that fails is sent again; a message write that fails is written again (in the transport)
   · when the friend's side skipped a missing message, chose "รอต่อ" after a silence, or came back to the page, it asks the host for the
     whole board again ("resync") instead of carrying on with what it had
   · the board itself counts as hearing from the host, and a ping only goes out after 12 s with nothing else sent (fewer writes) ---- */
NET_H.resync=()=>{if(netHost()&&NET.inGame&&G&&G.players){NET.stateSig=null;netPush();}};
{const _s=netSend;netSend=function(kind){if(kind==="ping"&&Date.now()-(NET.lastSent||0)<25000)return;NET.lastSent=Date.now();return _s.apply(this,arguments);};}
{const _a=netApplyState;netApplyState=function(){NET.lastPeer=Date.now();return _a.apply(this,arguments);};}
document.addEventListener("visibilitychange",()=>{try{if(document.visibilityState==="visible"&&netGuest()&&NET.inGame&&NET.tr&&NET.peer)netSend("resync",null);}catch(e){}});

/* ---- v246: the two sides say which version of the game they run; when the other side's is older (or says nothing — older than v246),
   a notice asks to refresh the page, since mixed versions are what left boards and windows stuck ---- */
const GAME_VER=339;
{const _s=netSend;netSend=function(kind,data){try{if(data&&typeof data==="object"&&(kind==="join"||kind==="room"))data=Object.assign({},data,{ver:GAME_VER});}catch(e){}return _s.call(this,kind,data);};}
{const _h=netHandle;netHandle=function(m){try{if(m&&(m.kind==="join"||m.kind==="room")){const d=m.d?JSON.parse(m.d):null,v=d&&+d.ver||0;
      if(v<GAME_VER&&NET.verWarn!==NET.code){NET.verWarn=NET.code;zwToast(`${NET.peerName||"อีกฝ่าย"}ใช้เกมเวอร์ชันเก่า — ให้อีกฝ่ายรีเฟรชหน้าเว็บก่อน ไม่งั้นอาจค้าง`);}
      if(v>GAME_VER&&NET.verWarn!==NET.code){NET.verWarn=NET.code;zwToast("มีเกมเวอร์ชันใหม่ — รีเฟรชหน้าเว็บก่อนเล่นออนไลน์");}}}catch(e){}return _h.apply(this,arguments);};}
/* the mulligan question can reach the friend before the new game's first board: it waits (up to 8 s) for that board, so the window shows
   the new starting hand — not the hand left from the last match (7 cards) */
{const _q=NET_H.req;NET_H.req=async function(d){try{if(d&&d.fn==="mulligan"&&netGuest()){for(let k=0;k<40&&!(G&&G.players&&G.phase==="setup"&&!G.over);k++)await new Promise(r=>setTimeout(r,200));}}catch(e){}return _q.apply(this,arguments);};}

/* ==== v248: preparing the card overhaul, step 1 + 2 ====
   1) cards with no ability at all are marked (CARDS[p].plain, PLAIN_CARDS) — nothing to fix there
   2) one name rule for every ability that calls a card by name:
      · second names — "#ถือว่ามีชื่อ …" / "นับเป็นชื่อ …" (X_NAMES), plus the ones that hold only while the card is on our Avatar Zone
        (วอเตอร์แมน, เลอร์ติ๊ก), ชู้รักรัททาทุย (once รัททาทุย นางพญา was summoned this game) and พญายม With The Shotgun (our Hell's
        นรก Avatars are นายนิรยบาล while it is on the field)
      · กุ่ย / ฮอล / นาย are whole words: นักรบ ฮอล, ฮอล หน้าตาดี, ผู้เจริญ นาย are them; นายนิรยบาล, มือปืนนคร นายหัว are not
      · spellings that mean the same name: รัทาทุย = รัททาทุย, ทศกัณฑ์ / ทศกัณท์ = ทศกัณฐ์, ฤๅษี = ฤษี, เลอร์ติ๊ก = เลอติ๊ก */
const PLAIN_CARDS=new Set(Object.keys(CARDS).filter(k=>{const c=CARDS[k];return c&&c.type!=="Life"&&!String(c.text==null?"":c.text).trim();}));
for(const k of PLAIN_CARDS)CARDS[k].plain=true;
const NAME_FAMILY=new Set(["กุ่ย","ฮอล","นาย"]);
const nameNorm=x=>String(x==null?"":x).replace(/รัทาทุย/g,"รัททาทุย").replace(/ทศกัณ[ฑท]์/g,"ทศกัณฐ์").replace(/ฤๅษี/g,"ฤษี").replace(/เลอร์ติ๊ก/g,"เลอติ๊ก").replace(/\s+/g," ").trim();
Object.assign(X_NAMES,{"SD04-005":["รถถัง"],"BT08-063":["แอสการ์ดคือสถานที่ไม่ใช่ผู้คน"]});
const NAME_ON_FIELD={"SD05-006":["บึงทมิฬ People"],"BT11-033":["เลอร์ติ๊ก เด็กไม่ชอบแดรคคูลา"]};
for(const k of Object.keys(NAME_ON_FIELD))delete X_NAMES[k];
function namesOf(i){const out=[nm(i),...(X_NAMES[i.print]||[])];
  try{if(G&&G.players){const f=findUnit(i.uid);
    if(f&&NAME_ON_FIELD[i.print])out.push(...NAME_ON_FIELD[i.print]);
    if(f&&i.print==="CC01-009"&&(G.players[f.p].everNames||[]).some(n=>nameNorm(n)==="รัททาทุย นางพญา"))out.push("รัททาทุย นางพญา");
    if(!f)for(const q of [0,1]){const Q=G.players[q];if(Q.hell.some(x=>x.uid===i.uid)&&C(i).type==="Avatar"&&hasSym(i,"นรก")&&Q.field.some(x=>x.print==="CC01-011"&&!noAbil(x)))out.push("นายนิรยบาล");}}}catch(e){}
  return out;}
{const _hn=hasName;hasName=function(i,s){if(!i||!C(i))return false;const S=nameNorm(s);let ns;try{ns=namesOf(i).map(nameNorm);}catch(e){return _hn.apply(this,arguments);}
  if(NAME_FAMILY.has(S))return ns.some(n=>n.split(" ").includes(S));
  if(S&&ns.some(n=>n.includes(S)))return true;
  return _hn.apply(this,arguments);};}
trioIs=function(i,n){return !!i&&!!C(i)&&hasName(i,n);};
/* the names a player has summoned this game (for ชู้รักรัททาทุย) */
{const _s=xSummoned;xSummoned=async function(p,u){try{if(u&&G&&G.players&&G.players[p])(G.players[p].everNames=G.players[p].everNames||[]).push(nm(u));}catch(e){}return _s.apply(this,arguments);};}

/* ==== v249: step 3 — one Symbol rule ====
   ผู้กองอึ่งอ่าง (CC01-020): "ตราบเท่าที่ Avatar ใบนี้อยู่บน Avatar Zone Avatar ใบนี้จะนับเป็นทุก Symbol" */
{const _hs=hasSym;hasSym=function(i,s){if(!i)return false;
  try{if(i.print==="CC01-020"&&s&&G&&G.players&&findUnit(i.uid)&&!noAbil(i))return true;}catch(e){}
  return _hs.apply(this,arguments);};}

/* ---- v249: the other side's Magic is shown once. The popup that showed it (the React offer, or the one with only ไปต่อ) is enough:
   once it is closed the card no longer waits big in the middle of their field as "กำลังใช้", and no second popup of the same card follows
   (the bot's own reveal, or online the host's "ใช้ Magic!" after we were already asked about that card) ---- */
const CV_DONE=new Map();
const cvShown=uid=>{const t=uid&&CV_DONE.get(uid);return !!t&&Date.now()-t<20000;};
{const _rv=reveal;reveal=function(inst,o){const pr=_rv.apply(this,arguments);
  try{const u=inst&&inst.uid;if(u)Promise.resolve(pr).then(()=>{CV_DONE.set(u,Date.now());try{castPaint();}catch(e){}},()=>{});}catch(e){}
  return pr;};}
{const _cp=castPaint;castPaint=function(){const r=_cp.apply(this,arguments);
  try{const cp=G&&G.players?G.castPend:null,el=$("castPend");
    /* invisible but kept in place: when it is done, the card still dissolves into sparks (or flies to where it went) — only the ending shows, no "กำลังใช้" */
    if(cp&&cp.p!==HUMAN&&cvShown(cp.uid)){if(el)el.style.visibility="hidden";}
    else if(el&&el.style.visibility==="hidden")el.style.visibility="";}catch(e){}
  return r;};}
{const _ar=aiCastReveal;aiCastReveal=async function(p,inst){if(inst&&p!==HUMAN&&cvShown(inst.uid)){if(G._shown===inst.uid)G._shown=null;return;}return _ar.apply(this,arguments);};}
{const _fx=NET_H.fx;NET_H.fx=function(d){try{if(d&&d.fn==="reveal"){const a=netDec(d.args)||[];
      if(a[0]&&cvShown(a[0].uid)&&/ใช้ (Magic|React)!/.test(String(a[1]&&a[1].title||"")))return;}}catch(e){}
  return _fx.apply(this,arguments);};}

/* ==== v249: step 4 — one way to use a "สั่งใช้" ability ====
   check → the other side may answer (เชาว์ปัญญาลิง, พระพิฆเนศ, คนรวย, abilities usable in their turn) → check again → the ability works.
   · used twice at once (double tap, a repeated online message): the second does nothing
   · after the other side answered, the ability works only if it still can (its card still there, its conditions still true)
   · cancelled: a "เทิร์นละครั้ง" ability counts as used this turn — it used to be free to try again */
const OTA_RIDE=new Set(["BT02-010","BT03-014","BT08-021","KD03-002"]);
const AB_BUSY=new Set();
const abIdx=ab=>ABILS.indexOf(ab);
const abOnce=ab=>{const c=CARDS[ab.mod||ab.print];return !!c&&/เทิร์นละครั้ง/.test(String(c.text||""));};
async function abFire(p,obj,ab){
  if(!ab||!obj||!G||G.over)return false;
  if(ab.why(p,obj))return false;
  const k=obj.uid+"|"+abIdx(ab);if(AB_BUSY.has(k))return false;
  AB_BUSY.add(k);
  try{const had=abilsFor(p,obj).some(o=>o.a===ab);
    if(await richWindow(p,obj,"สั่งใช้")){
      if(abOnce(ab)){(G.abCx=G.abCx||{})[k]=G.turnNo;log("ความสามารถที่ถูกยกเลิก นับว่าใช้ไปแล้วในเทิร์นนี้ (เทิร์นละครั้ง)","sys");}
      render();return true;}
    if(G.over)return false;
    const w=ab.why(p,obj),gone=had&&!abilsFor(p,obj).some(o=>o.a===ab);
    if(w||gone){log(`${C(obj)?C(obj).name:"ความสามารถ"}: ใช้ไม่ได้แล้ว${w?" ("+w+")":" (การ์ดไม่อยู่ที่เดิม)"}`,"sys");render();return false;}
    return await ab.run(p,obj);
  }finally{AB_BUSY.delete(k);}}
/* the extra checks every ability gets on its button too (it greys out with the reason) */
const HELL_SELF=new Set(["BT05-033","BT06-022","BT10-029","BT10-032","CC02-002","BT11-025"]);
function abPatch(ab){if(!ab||ab.__v249)return;ab.__v249=1;const _w=ab.why;
  ab.why=function(p,x){
    try{if(x&&G&&G.abCx){const t=G.abCx[x.uid+"|"+abIdx(ab)];if(t===G.turnNo)return "ใช้ไปแล้วในเทิร์นนี้ (ถูกยกเลิก)";}
      if(ab.zone==="hell"&&HELL_SELF.has(ab.print)){if(noHellSummon())return "อัญเชิญ Avatar จากนรกไม่ได้ (เจนนี่ อย่าบู้บี้เลขา)";
        if(ab.print!=="BT06-022"&&!fieldRoom(p))return "Avatar Zone เต็ม";}}catch(e){}
    return _w.apply(this,arguments);};}
setTimeout(()=>{try{ABILS.forEach(abPatch);}catch(e){}},0);
{const _af=abilsFor;abilsFor=function(){const r=_af.apply(this,arguments);try{for(const o of r)abPatch(o.a);}catch(e){}return r;};}

/* v249: this update's notice (newest first) */
NOTICES.unshift({id:"2569-10-22",title:"อัปเดต 22 ต.ค. 2569",groups:[
  ["ระบบเผ่า (Symbol)",["การ์ดที่ #นับเป็น Symbol อื่นด้วย นับถูกทุกจุดแล้ว เช่น วิลโล่ ปลาแกะ = สัตว์, มณโฑ ราชินีเหล่ายักษ์ = ยักษ์, นักดาบตะวันแดง = หุ่นยนต์ (ใช้ได้ทั้งการค้นจาก Deck/นรก, Modification ที่สวมได้เฉพาะเผ่า, ทุ่งนาแดนนี้ ฯลฯ)",
    "ผู้กองอึ่งอ่าง: นับเป็นทุก Symbol ขณะอยู่บน Avatar Zone"]],
  ["ความสามารถสั่งใช้",["ความสามารถสั่งใช้ทุกแบบ (ของเรา บอท ออนไลน์ และที่ใช้ในเทิร์นอีกฝ่าย) ทำงานผ่านขั้นตอนเดียวกันแล้ว",
    "กดสั่งใช้ซ้ำเร็วๆ จะทำงานครั้งเดียว",
    "ถ้าอีกฝ่ายตอบโต้จนการ์ดที่สั่งใช้ไม่อยู่ที่เดิม หรือเงื่อนไขไม่ครบแล้ว ความสามารถจะไม่ทำงาน",
    "ความสามารถ เทิร์นละครั้ง ที่ถูกยกเลิก (พระพิฆเนศ, คนรวย ฯลฯ) นับว่าใช้ไปแล้วในเทิร์นนั้น",
    "แบงค์ผู้พิชิต, ลุงไนท์, พี่ซี๊ด, บัมเบิ้ลแบงค์, ซัวเจ๋ง, ซีเกิร์ด (สั่งใช้จากนรก): ถ้ามี เจนนี่ อย่าบู้บี้เลขา บนสนาม จะกดใช้ไม่ได้ ไม่เสียการ์ดฟรีแล้ว",
    "โอตะ (รุ่นก่อตั้ง, โอตะปุส, ท๊อปโดเนท, โอตะคูลา): ขึ้นไปสวมไอดอลแล้ว ลงมาในเทิร์นเดียวกันไม่ได้ (เทิร์นละครั้ง)"]],
  ["หน้าจอ",["อีกฝ่ายใช้ Magic: เห็นในหน้าต่างแล้วกด ไปต่อ (หรือไม่ใช้ React) การ์ดใบนั้นจะไม่ขึ้นกลางสนามว่า กำลังใช้ ซ้ำอีก"]]]});

/* ==== v250 ==== */
/* พระไตรปิฎก: one tap adds all 3 copies to the deck, and the minus takes the 3 out together */
{const _a=bdAdd;bdAdd=function(p){if(p!=="BT11-056")return _a.apply(this,arguments);if(dbCanAdd(p)){zwToast(dbCanAdd(p));return;}const r=BD.deck.main.find(x=>x[0]===p);if(r)r[1]=3;else BD.deck.main.push([p,3]);};}
{const _s=bdSub;bdSub=function(p){if(p!=="BT11-056")return _s.apply(this,arguments);BD.deck.main=BD.deck.main.filter(x=>x[0]!==p);};}
/* จอมเวทย์ โกลเด้น (linked): steps in also when another จอมเวทย์ would leave the field without being destroyed — back to the hand,
   to Hell, banished, back into the Deck, taken over — by the other side's card. These moves happen at once, so it steps in by itself. */
function goldenSave(u,how){try{const f=u&&findUnit(u.uid);if(!f||!isMage(f.u)||f.u.print==="BT10-025")return false;
    if((f.u.mods||[]).some(x=>x.print==="BT08-060"))return false;
    if((G.xsrc?G.xsrc.p:G.active)===f.p)return false;
    const x=G.players[f.p].field.find(g=>g.print==="BT10-025"&&g!==f.u&&g.linked&&!noAbil(g));if(!x)return false;
    destroyUnit(x.uid,"โกลเด้น รับแทน",true);log(`จอมเวทย์ โกลเด้น ถูกทำลายแทน — ${nm(f.u)} ไม่${how}`,"sys");render();return true;}catch(e){return false;}}
{const _b=bounceUnit;bounceUnit=function(uid){const f=findUnit(uid);if(f&&goldenSave(f.u,"กลับขึ้นมือ"))return null;return _b.apply(this,arguments);};}
{const _s=sendToHellFrom;sendToHellFrom=function(uid,why){const f=findUnit(uid);if(f&&goldenSave(f.u,"ถูกส่งลงนรก"))return;return _s.apply(this,arguments);};}
{const _x=banishUnit;banishUnit=function(u){if(goldenSave(u,"ถูกเนรเทศ"))return;return _x.apply(this,arguments);};}
for(const n of ["toDeckTop","toDeckBottom","toDeckShuffle"])if(typeof window[n]==="function"){const _f=window[n];window[n]=function(u){if(goldenSave(u,"กลับเข้า Deck"))return;return _f.apply(this,arguments);};}
toDeckTop=window.toDeckTop;toDeckBottom=window.toDeckBottom;toDeckShuffle=window.toDeckShuffle;
{const _t=takeControl;takeControl=function(p,u){const f=u&&findUnit(u.uid);if(f&&f.p!==p&&goldenSave(u,"ถูกแย่งควบคุม"))return false;return _t.apply(this,arguments);};}
/* โอตะคูลา / มีมมิจัง ไอดอล No.1: the card text says "มีมมิ" (it was printed as "บีมมิ"); the rule still means มีมมิจัง */
for(const c of [...Object.values(CARDS),...(typeof CARD_DB!=="undefined"?CARD_DB:[])])if(c&&typeof c.text==="string"&&c.text.includes("บีมมิ"))c.text=c.text.replace(/บีมมิ/g,"มีมมิ");
for(const a of ABILS)if(a&&typeof a.label==="string"&&a.label.includes("บีมมิ"))a.label=a.label.replace(/บีมมิ/g,"มีมมิ");
/* the rarity "CPR" is called CBR on screen (the card codes keep CPR, so collections and pictures stay the same) */
const RAR_TXT=s=>s.replace(/(^|[^A-Za-z])CPR(?![A-Za-z])/g,"$1CBR");
function rarFix(n){if(!n)return;if(n.nodeType===3){const pe=n.parentNode&&n.parentNode.nodeName;if(n.nodeValue.includes("CPR")&&pe!=="TEXTAREA"&&pe!=="SCRIPT"&&pe!=="STYLE")n.nodeValue=RAR_TXT(n.nodeValue);return;}
  if(n.nodeType!==1||n.nodeName==="TEXTAREA"||n.nodeName==="SCRIPT"||n.nodeName==="STYLE"||!n.textContent||!n.textContent.includes("CPR"))return;
  const w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);let t;while(t=w.nextNode()){const pe=t.parentNode&&t.parentNode.nodeName;if(t.nodeValue.includes("CPR")&&pe!=="TEXTAREA"&&pe!=="SCRIPT"&&pe!=="STYLE")t.nodeValue=RAR_TXT(t.nodeValue);}}
try{new MutationObserver(ms=>{for(const m of ms){if(m.type==="characterData")rarFix(m.target);else for(const n of m.addedNodes)rarFix(n);}}).observe(document.body,{childList:true,subtree:true,characterData:true});rarFix(document.body);}catch(e){}
NOTICES.unshift({id:"2569-10-23",title:"อัปเดต 23 ต.ค. 2569",groups:[
  ["แก้บั๊กการ์ด",["สุวรรณ: สอดแนมเจอ เมฟิสโตเฟเลส นำขึ้นมือได้แล้ว",
    "พระไตรปิฎก: ใส่ในเด็คได้ 3 ใบ (กดใส่ครั้งเดียวได้ 3 ใบ) และเข้าเกมแล้วอยู่ครบ 3 ใบ ไม่ถูกตัดเหลือใบเดียว",
    "คาถา เสกควายเข้าท้อง (ความสามารถที่เปลี่ยนแล้ว): สุ่มเนรเทศการ์ดบนมือฝ่ายตรงข้ามได้แล้ว",
    "มีมมิจัง ไอดอลหน้าใหม่: จุติแล้วเลือกเองได้ว่าจะเอา โอตะ ใบไหนมาสวม",
    "ดาบศักดิ์สิทธิ์ แกลลาติน: กัน Avatar ที่สวม (สภาพตื่น) จากการถูกทำลายตอน End Phase ของ ความกล้าหาญ / ซุปเปอร์สแน็ค ได้แล้ว",
    "งี่เง่า และ งอแง: ข้อ 2 (ได้รับ เตะไข่) ใช้ได้ใน Battle Phase เท่านั้น · ข้อ 1 (เซ่นไหว้ จั่ว 2) ใช้ใน Main Phase",
    "โกเอมอน นินจาจอมโจร: ขโมยได้เฉพาะ Normal Magic และ Modification Magic (ไม่รวม React)",
    "จอมเวทย์ โกลเด้น (ลิงก์อยู่): ถูกทำลายแทนจอมเวทย์ใบอื่นได้ ทั้งตอนถูกทำลาย เด้งขึ้นมือ ส่งลงนรก เนรเทศ กลับเข้า Deck และถูกแย่งควบคุม จากการ์ดฝ่ายตรงข้าม",
    "โอตะคูลา / มีมมิจัง ไอดอล No.1: ข้อความการ์ดแก้คำว่า บีมมิ เป็น มีมมิ · ที่การ์ดเรียกว่า มีมมิ คือ มีมมิจัง ไอดอลหน้าใหม่ (ใบที่มีจุติสวมโอตะ) เท่านั้น"]],
  ["หน้าจอ",["ระดับการ์ด CPR เปลี่ยนชื่อเป็น CBR","หน้าแลกการ์ดเกลือบนมือถือ: เลื่อนดูการ์ดลงไปได้แล้ว (เดิมเลื่อนไม่ได้หลังค้นหา)"]]]});

/* ==== v251 ==== */
/* พระถังซัมจั๋ง: the button says why when there is no พระไตรปิฎก left in the Deck or Hell (it used to work and find nothing) */
setTimeout(()=>{try{const ab=ABILS.find(a=>a.print==="BT11-047"&&a.zone!=="hell");if(ab&&!ab.__tri){ab.__tri=1;const _w=ab.why;ab.why=function(p,u){const w=_w.apply(this,arguments);if(w)return w;const P=G.players[p];
  return P.deck.some(i=>i.print==="BT11-056")||P.hell.some(i=>i.print==="BT11-056")?null:"ไม่มี พระไตรปิฎก เหลือใน Deck หรือนรก";};}}catch(e){}},0);
NOTICES.unshift({id:"2569-10-23b",title:"อัปเดต 23 ต.ค. 2569 (รอบ 2)",groups:[
  ["มิติมืด",["แต่ละฝ่ายมีมิติมืดของตัวเองแล้ว (เดิมใช้กองเดียวร่วมกัน) · การ์ดที่ถูกเนรเทศไปอยู่มิติมืดของเจ้าของการ์ด",
    "แตะมิติมืดกลางสนาม: ด้านบนมีปุ่มสลับ ฝ่ายเรา / คู่ต่อสู้ · ช่องมิติมืดบนสนามแสดงของเรา และบอกจำนวนของคู่ต่อสู้",
    "การ์ดที่ใช้มิติมืด (ไวรัส, อาวุธนคร, ภูติผลไม้, ฟูมะ, เมย์ ฯลฯ) ใช้มิติมืดของฝ่ายตัวเองตามที่การ์ดเขียน"]],
  ["แก้บั๊กการ์ด",["โฮคุ โพลิกอน (คู่หู): มี โฮคุ 2 ใบบนสนาม ฝ่ายตรงข้ามโจมตีอะไรไม่ได้เลย — แก้ให้โจมตี โฮคุ ใบไหนก็ได้",
    "รัททาทุยเกาะหน้า: ขึ้นให้ใช้แล้วแม้ฝ่ายตรงข้ามไม่มี Avatar บนสนาม (ยังเรียกรัททาทุยจาก Deck ได้)",
    "จอมเวทย์ เดสสึหวา (คู่หู): มี เดสสึหวา 2 ใบ ฝ่ายตรงข้ามโจมตีอะไรไม่ได้เลย — แก้ให้โจมตี เดสสึหวา ใบไหนก็ได้",
    "พระถังซัมจั๋ง: ถ้าไม่มี พระไตรปิฎก เหลือใน Deck หรือนรก ปุ่มจะบอกเหตุผล (เดิมกดได้แต่ไม่ได้อะไร)"]]]});

/* ==== v252: fewer online writes ====
   The phase banners (MAIN / BATTLE / END …) and the "รอคู่ต่อสู้ดำเนินการ" banner used to go to the friend as messages of their own
   (each one a write, a read and a delete). They now ride with the board the host sends anyway: the host keeps the last few in
   G.fxq, and the friend plays the ones it has not played yet when a board arrives. A friend on an older version simply sees no banner. */
const FXQ_RIDE=new Set(["banner","wait"]);
{const _nf=netFx;netFx=function(fn,args){
  if(FXQ_RIDE.has(fn)&&netHost()&&NET.inGame&&G&&G.players){try{const q=G.fxq=G.fxq||{n:0,l:[]};q.n++;q.l.push({n:q.n,fn,args:netEnc(args)});if(q.l.length>8)q.l.shift();netPush();return;}catch(e){netWarn("fxq",e);}}
  return _nf.apply(this,arguments);};}
{const _a=netApplyState;netApplyState=function(){const r=_a.apply(this,arguments);
  try{if(netGuest()&&G&&G.fxq&&Array.isArray(G.fxq.l)){const q=G.fxq;if(q.n<(NET.fxqN||0))NET.fxqN=0;
      for(const e of q.l)if(e&&e.n>(NET.fxqN||0)){NET.fxqN=e.n;try{NET_H.fx({fn:e.fn,args:e.args});}catch(err){netWarn("fxq-play",err);}}}}catch(e){}
  return r;};}
{const _st=NET_H.start;NET_H.start=function(){NET.fxqN=0;return _st.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-23c",title:"อัปเดต 23 ต.ค. 2569 (รอบ 3)",groups:[
  ["ออนไลน์",["ลดข้อมูลที่ส่งระหว่างแข่ง: ป้ายเฟส (MAIN / BATTLE / END) และป้าย รอคู่ต่อสู้ดำเนินการ ส่งไปพร้อมกระดาน ไม่ส่งแยกแล้ว · ส่งกระดานวินาทีละครั้ง · เช็คการเชื่อมต่อห่างขึ้น",
    "ถ้าเห็นป้ายเฟสหายไป หรือกระดานอีกฝ่ายช้ากว่าเดิม ให้รีเฟรชหน้าเว็บทั้งสองฝ่าย (ต้องใช้เกมเวอร์ชันเดียวกัน)"]]]});

/* ==== v253: a page older than the game on the website asks to be refreshed ====
   The website has version.json next to index.html (tools/build-deploy.js writes it from GAME_VER). The page reads it now and then; when the
   website has a newer version than the one running here, a window says so with a refresh button — once per account for each version (kept
   with the stats, which follow the account), never in the middle of a match (it waits until the match is over) and only once the account
   is loaded. A page opened after the update already runs the new version and shows nothing. */
const UPD={busy:false,pend:0};
const updLabel=v=>"V"+Math.floor(v/100)+"."+String(v%100).padStart(2,"0");
const updReady=()=>{try{if(typeof ONL!=="undefined"&&ONL.on&&!(ONL.user&&ONL.pulled))return false;
  if(typeof NET!=="undefined"&&NET.inGame)return false;if(G&&G.players&&!G.over&&$("table")&&!$("table").hidden)return false;return true;}catch(e){return false;}};
function updShow(v){if($("updPop"))return;const s=loadStats();if((s.updSeen||0)>=v)return;s.updSeen=v;saveStats(s);
  const el=document.createElement("div");el.id="updPop";el.className="upd-pop";el.setAttribute("role","dialog");el.setAttribute("aria-modal","true");el.setAttribute("aria-label","เกมมีการอัปเดต");
  el.innerHTML=`<div class="upd-box"><div class="upd-ic" aria-hidden="true">⟳</div><h2>เกมมีการอัปเดต ${esc(updLabel(v))}</h2><p>กรุณารีเฟรชหน้าจอ เพื่อเล่นเวอร์ชันล่าสุด</p>
    <div class="upd-btns"><button type="button" class="btn" data-upd="later">ไว้ทีหลัง</button><button type="button" class="btn primary" data-upd="go">รีเฟรชหน้าจอ</button></div></div>`;
  document.body.appendChild(el);
  el.addEventListener("click",e=>{const b=e.target.closest("[data-upd]");if(!b)return;if(b.dataset.upd==="go"){b.disabled=true;b.textContent="กำลังโหลด…";location.reload();return;}el.remove();});}
async function updCheck(){if(UPD.busy||document.visibilityState==="hidden"||!/^https?:$/.test(location.protocol))return;UPD.busy=true;
  try{const r=await fetch("version.json?t="+Date.now(),{cache:"no-store"});if(!r.ok)return;const j=await r.json();const v=+(j&&j.ver)||0;
    if(!(v>GAME_VER))return;UPD.pend=Math.max(UPD.pend,v);}catch(e){}finally{UPD.busy=false;}
  updTry();}
function updTry(){const v=UPD.pend;if(!v||!updReady())return;if((loadStats().updSeen||0)>=v){UPD.pend=0;return;}UPD.pend=0;updShow(v);}
setTimeout(updCheck,15000);setInterval(updCheck,180000);setInterval(updTry,5000);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")updCheck();});
NOTICES.unshift({id:"2569-10-23d",title:"อัปเดต 23 ต.ค. 2569 (รอบ 4)",groups:[
  ["ของใหม่",["หน้าต่างแจ้งอัปเดต: ถ้าเปิดเกมค้างไว้ตอนที่มีเวอร์ชันใหม่ จะมีหน้าต่างบอกให้รีเฟรช พร้อมปุ่มรีเฟรช (บัญชีละครั้งต่อการอัปเดต และไม่ขึ้นระหว่างแข่ง)"]]]});

/* ==== v254 ==== */
/* ของขวัญที่เมียทิ้งไว้ให้: the old "สั่งใช้: อัญเชิญฟรี" button is no longer listed — the ordinary summon is free under the same condition */
{const _af=abilsFor;abilsFor=function(p,x){const r=_af.apply(this,arguments);try{if(x&&x.print==="BT05-018")return r.filter(o=>!(o.a&&o.a.print==="BT05-018"&&o.a.zone==="hand"));}catch(e){}return r;};}
NOTICES.unshift({id:"2569-10-23e",title:"อัปเดต 23 ต.ค. 2569 (รอบ 5)",groups:[
  ["แก้บั๊กการ์ด",["ของขวัญที่เมียทิ้งไว้ให้: ถ้ามี เจค นักฆ่ามือเก๋า บนสนามเรา และยังไม่มีของขวัญฯ บนสนาม กดอัญเชิญหรือลากลงสนามได้เลยแบบ Cost 0 (ไม่ต้องจ่าย GEM)",
    "เตียวคับ: ลงสนามด้วยความสามารถของ อ้วนเสี้ยว (สอดแนมเจอแล้วอัญเชิญ) ได้ POWER +2 และตี LIFE สำเร็จทำความเสียหาย 2 ใบแล้ว"]]]});

/* ==== v255 ==== */
/* ---- พอดี: the cards whose ability needs the Cost paid with exactly that much GEM ---- */
const PODEE=new Set(Object.keys(CARDS).filter(k=>CARDS[k]&&CARDS[k].type==="Avatar"&&/พอดี/.test(String(CARDS[k].text||""))&&k!=="BT08-029"));
const hasPodee=i=>!!i&&PODEE.has((typeof ALIAS!=="undefined"&&ALIAS[i.print])||i.print);
/* on the field: a tag that says พอดี on the cards that got it, next to โล่มนุษย์ / ลิงก์ */
{const _ch=cardHTML;cardHTML=function(inst){let h=_ch.apply(this,arguments);
  try{if(inst&&inst.exact&&hasPodee(inst)&&G&&G.players&&findUnit(inst.uid)){const tag='<i class="k-podee" title="อัญเชิญแบบจ่าย GEM พอดีกับ Cost — ได้ความสามารถ พอดี">พอดี</i>';
    if(h.includes('<span class="c-kw">'))h=h.replace('<span class="c-kw">','<span class="c-kw">'+tag);
    else{const k=h.lastIndexOf("</");h=h.slice(0,k)+`<span class="c-kw">${tag}</span>`+h.slice(k);}}}catch(e){}return h;};}
/* the COST box says what paying exactly gives, and warns when the GEM picked is more than the Cost */
{const _pz=payZoneHTML;payZoneHTML=function(){let h=_pz.apply(this,arguments);
  try{const m=UI.mode;if(m&&!m.build&&m.inst&&hasPodee(m.inst)&&m.cost>0){const P=G.players[HUMAN],sel=P.hand.filter(i=>m.sel.has(i.uid)),sum=sel.reduce((a,i)=>a+gemOf(i,m.inst),0);
    const cls=sum===m.cost?"ok":sum>m.cost?"over":"",txt=sum===m.cost?"✓ จ่ายพอดี — ได้ความสามารถ พอดี":sum>m.cost?"จ่ายเกิน — จะไม่ได้ความสามารถ พอดี":`จ่าย GEM พอดี ${m.cost} เพื่อได้ความสามารถ พอดี`;
    h=h.replace(/(<div class="pz-sum[^"]*">[\s\S]*?<\/div>)/,`$1<div class="pz-podee ${cls}">${txt}</div>`);}}catch(e){}return h;};}
/* paying by itself (the bot, or อัญเชิญ with nothing picked): for a พอดี card, an exact payment when the hand has one */
{const _ap=autoPay;autoPay=function(p,cost,ex){const r=_ap.apply(this,arguments);
  try{if(!r||!(cost>0)||!G||!G.players)return r;const P=G.players[p],tgt=P.hand.find(i=>i.uid===ex);if(!tgt||!hasPodee(tgt))return r;
    if(r.reduce((s,i)=>s+gemOf(i,tgt),0)===cost)return r;
    const col=C(tgt).color;
    const pool=P.hand.filter(i=>i.uid!==ex&&C(i).subtype!=="React"&&gemOf(i,tgt)>0&&!(i.print==="SD08-010"&&!(isAv(tgt)&&isRat(tgt)))&&!(PAY_ONLY[i.print]&&!PAY_ONLY[i.print](tgt))&&(!C(i).gemColor||!col||C(i).gemColor===col||xGemColorless(i,tgt)));
    const n=Math.min(pool.length,14);let best=null,bs=Infinity;
    for(let m=1;m<(1<<n);m++){const set=[];let s=0;for(let k=0;k<n;k++)if(m&(1<<k)){set.push(pool[k]);s+=gemOf(pool[k],tgt);}
      if(s!==cost||!payValid(cost,set,col,tgt))continue;const sc=set.reduce((a,i)=>a+keepValue(i,p)+0.6,0);if(sc<bs){bs=sc;best=set;}}
    return best||r;}catch(e){return r;}};}
/* ---- คุณปลาชด: "ผู้เล่นทุกคน ควบคุม Avatar ที่ไม่ใช่ปลา ได้เพียง 1 ใบ" (while บึงทมิฬ is on the Land Magic Zone) — it was checked only for a
   summon paid from the hand; a summon by a card's ability (from the Deck, Hell, the hand for free …) and taking control went past it ---- */
const pladBlock=(p,inst)=>{try{return !!inst&&!!C(inst)&&!hasSym(inst,"ปลา")&&G.lands.some(l=>hasName(l,"บึงทมิฬ"))&&allUnits().some(u=>u.print==="CC02-009"&&!noAbil(u))&&G.players[p].field.some(u=>!hasSym(u,"ปลา"));}catch(e){return false;}};
{const _sf=summonFree;summonFree=async function(p,inst,from,opt){if(G&&G.players&&pladBlock(p,inst)){log(`คุณปลาชด: ${PN(p)}ควบคุม Avatar ที่ไม่ใช่ปลาได้ 1 ใบ — อัญเชิญ ${C(inst).name} ไม่ได้`,"sys");render();return false;}return _sf.apply(this,arguments);};}
{const _tc=takeControl;takeControl=function(p,u){const f=u&&findUnit(u.uid);if(f&&f.p!==p&&pladBlock(p,u)){log(`คุณปลาชด: ${PN(p)}ควบคุม Avatar ที่ไม่ใช่ปลาได้ 1 ใบ — แย่งควบคุม ${nm(u)} ไม่ได้`,"sys");render();return false;}return _tc.apply(this,arguments);};}
/* ---- the money in the after-match reward draw: 50–100 (it was 20–50); 100 is the jackpot ---- */
const REW_COIN_V255=[[50,.5],[70,.3],[85,.15],[100,.05]];
rewardRoll=function(c){if(Math.random()<.5){const v=pickW(REW_COIN_V255);c.coins+=v;return {kind:"coin",v,jack:v===100};}return Object.assign(grantPull(c,gachaRoll(false)),{kind:"card"});};
NOTICES.unshift({id:"2569-10-23f",title:"อัปเดต 23 ต.ค. 2569 (รอบ 6)",groups:[
  ["ของใหม่",["การ์ดที่มีความสามารถ พอดี: ช่องจ่าย Cost บอกว่าต้องจ่าย GEM เท่าไหร่ถึงได้ และเตือนเมื่อจ่ายเกิน · ตัวที่ได้ พอดี มีป้าย พอดี บนการ์ดในสนาม · บอทพยายามจ่ายพอดีด้วย",
    "เงินรางวัลหลังจบเกม: 50–100 (จากเดิม 20–50) · 100 คือ JACKPOT"]],
  ["แก้บั๊กการ์ด",["คุณปลาชด (มี บึงทมิฬ บน Land): ห้ามควบคุม Avatar ที่ไม่ใช่ปลาเกิน 1 ใบ ครบทุกทางแล้ว — รวมการอัญเชิญด้วยความสามารถการ์ด (จาก Deck / นรก / มือแบบฟรี) และการแย่งควบคุม"]]]});

/* ==== v256 ==== */
/* ---- "มีมมิ" (printed "บีมมิ") on โอตะคูลา / มีมมิจัง ไอดอล No.1 means every card named มีมมิ, the Only #1 one too (boss, 23 Oct —
   it replaces the v250 rule that kept it to มีมมิจัง ไอดอลหน้าใหม่): worn on a มีมมิ, โอตะคูลา gives POWER +2 (a ไอดอล +1) ---- */
{const _hn=hasName;hasName=function(i,s){if(s==="บีมมิ")return _hn.call(this,i,"มีมมิ");return _hn.apply(this,arguments);};}
/* ---- โอตะคูลา: its two parts are two abilities — (1) เทิร์นละครั้ง เลือกปฏิบัติ: board / step down; (2) เทิร์นละครั้ง สั่งใช้: banish it,
   discard 1, a มีมมิ from the Deck to the hand. (2) works on the Avatar Zone and while it is worn, once a turn for the player ---- */
const kulaWhy=(p)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(G.players[p],"kula")?"ใช้ไปแล้วในเทิร์นนี้ (เทิร์นละครั้ง)":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":null;
async function kulaRun(p,take){if(!(await discardN(p,1,"โอตะคูลา: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;once(G.players[p],"kula");take();
  await deckToHand(p,i=>xAv(i)&&hasName(i,"มีมมิ"),"โอตะคูลา");shuffle(G.players[p].deck);render();return true;}
{const ab=ABILS.find(a=>a.print==="KD03-002"&&!a.mod);if(ab){ab.label="สั่งใช้ (เทิร์นละครั้ง): เนรเทศใบนี้ ทิ้ง 1 ใบ หา มีมมิ จาก Deck";ab.why=(p,u)=>kulaWhy(p);ab.run=async(p,u)=>await kulaRun(p,()=>banishUnit(u,"โอตะคูลา"));}}
ABILS.push({mod:"KD03-002",zone:"field",label:"สั่งใช้ โอตะคูลา (ที่สวมอยู่): เนรเทศใบนี้ ทิ้ง 1 ใบ หา มีมมิ จาก Deck",
  why:(p,u)=>kulaWhy(p)||(!(u.mods||[]).some(m=>m.print==="KD03-002")?"ไม่มี โอตะคูลา สวมอยู่":null),
  run:async(p,u)=>{const m=(u.mods||[]).find(x=>x.print==="KD03-002");if(!m)return false;
    return await kulaRun(p,()=>{u.mods=u.mods.filter(x=>x!==m);(G.players[p].dark=G.players[p].dark||[]).push({uid:m.uid,print:m.print});log(`โอตะคูลา (ที่สวมให้ ${nm(u)}) ถูกเนรเทศ`,xcls(p));});},
  bot:p=>G.players[p].deck.some(i=>hasName(i,"มีมมิ"))});
/* ---- 1 - 2 - 2: "ไม่สามารถนำการ์ดจากใน Deck ขึ้นมือด้วยความสามารถ … จนจบเทิร์นถัดไปของเรา" — a draw by a card (ความเจริญ …), a scout to
   the hand and a search are all taking cards from the Deck, so none of them works until the end of our next turn; LIFE cards still draw.
   Before, only searches were stopped. ---- */
const lock122On=p=>{try{const P=G.players[p];return P.lock122!=null&&P.lock122>=G.turnNo;}catch(e){return false;}};
{const _dc=drawCards;drawCards=async function(p,n,reason){if(G&&G.players&&lock122On(p)&&!/LIFE/.test(String(reason||""))){log(`${reason?reason+": ":""}${PN(p)}จั่วการ์ดไม่ได้ (1 - 2 - 2 จนจบเทิร์นถัดไป)`,"sys");return 0;}return _dc.apply(this,arguments);};}
{const _sp=scoutPick;scoutPick=function(p,n,filter,title,toHand){if(G&&G.players&&lock122On(p)){log(`${title}: นำการ์ดจาก Deck ขึ้นมือไม่ได้ (1 - 2 - 2)`,"sys");return _sp.call(this,p,n,()=>false,title,toHand);}return _sp.apply(this,arguments);};}
{const _sx=scoutX;scoutX=function(p,n,o){if(G&&G.players&&lock122On(p)&&o&&(!o.dest||o.dest==="hand")){log(`${o.title||"สอดแนม"}: นำการ์ดจาก Deck ขึ้นมือไม่ได้ (1 - 2 - 2)`,"sys");return _sx.call(this,p,n,Object.assign({},o,{filter:()=>false}));}return _sx.apply(this,arguments);};}
{const _st=searchToHand;searchToHand=async function(p,filter,title){if(G&&G.players&&lock122On(p)){log(`${title}: นำการ์ดจาก Deck ขึ้นมือไม่ได้ (1 - 2 - 2)`,"sys");return null;}return _st.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-23g",title:"อัปเดต 23 ต.ค. 2569 (รอบ 7)",groups:[
  ["แก้บั๊กการ์ด",["โอตะคูลา: สวมให้ มีมมิ ทุกใบได้ POWER +2 (ไอดอลอื่น +1) · ความสามารถแยก 2 ส่วน: เลือกปฏิบัติ (ขึ้นสวม/ลงสนาม) เทิร์นละครั้ง และ สั่งใช้ เนรเทศตัวเอง หา มีมมิ จาก Deck เทิร์นละครั้ง (ใช้ได้ทั้งตอนอยู่บนสนามและตอนสวมอยู่) · เลือก มีมมิ ได้ทุกใบ รวม Only #1",
    "1 - 2 - 2: จนจบเทิร์นถัดไปของเรา จั่วด้วยความสามารถการ์ดไม่ได้ (เช่น ความเจริญ) และนำการ์ดจาก Deck ขึ้นมือไม่ได้ทุกวิธี (ค้นหา / สอดแนม) · การจั่วจาก LIFE ยังได้ตามปกติ"]]]});

/* ==== v257 ==== */
NOTICES.unshift({id:"2569-10-23h",title:"อัปเดต 23 ต.ค. 2569 (รอบ 8)",groups:[
  ["แก้บั๊กการ์ด",["ระเบิด Very Fat Man: ใช้ กุ่ย / ฮอล / นาย ชื่ออื่นได้แล้ว (นักรบ ฮอล, ฮอล หน้าตาดี, ผู้เจริญ นาย ฯลฯ)",
    "รังรักรัททาทุย / รัททาทุย นางพญา และการ์ดที่เรียก รัททาทุย Cost 1 GEM 1 POWER 1: เลือกเองได้ว่าจะเรียกใบไหน (เดิมเกมเลือกให้)"]]]});

/* ==== v258 ==== */
/* สุวรรณ → เมฟิสโตเฟเลส ("ถ้าการ์ดใบนี้ถูกสอดแนมด้วยความสามารถของ สุวรรณ: สามารถนำการ์ดใบนี้ขึ้นมือได้"): after สุวรรณ's own pick, each
   เมฟิสโตเฟเลส it scouted may also go to the hand */
{const _ri=resolveIncarnate;resolveIncarnate=async function(p,u){const P=G&&G.players&&G.players[p];
  const meph=u&&prn(u)==="BT01-016"&&P&&!noAbil(u)?P.deck.slice(0,5).filter(i=>i.print==="KD02-001"):[];
  const r=await _ri.apply(this,arguments);
  try{for(const m of meph){if(G.over||!P.deck.includes(m))continue;
    if(typeof lock122On==="function"&&lock122On(p)){log("เมฟิสโตเฟเลส: นำการ์ดจาก Deck ขึ้นมือไม่ได้ (1 - 2 - 2)","sys");continue;}
    if(!(await xYes(p,m,"เมฟิสโตเฟเลส","ถูกสอดแนมด้วยความสามารถของ สุวรรณ — นำการ์ดใบนี้ขึ้นมือไหม?",()=>true,{yes:"ขึ้นมือ",no:"ไม่"})))continue;
    P.deck.splice(P.deck.indexOf(m),1);P.hand.push(m);log(`เมฟิสโตเฟเลส: ${PN(p)}นำขึ้นมือ (ถูกสอดแนมโดย สุวรรณ)`,xcls(p));render();}}catch(e){}
  return r;};}
/* มฤตยูเทวี: the ability it copies works — สุวาน's POWER per นายนิรยบาล name in our Hell (it copied only a จุติ) */
{const _pp=powerParts;powerParts=function(u,owner){const r=_pp.apply(this,arguments);
  try{if(u&&u.copyAbil==="SD03-005"&&!noAbil(u)){const f=findUnit(u.uid),o=owner!=null?owner:f&&f.p;const n=o!=null?nirayNames(o):0;if(n)r.push(["สุวาน (มฤตยูเทวี)",n]);}}catch(e){}
  return r;};}
/* YaiMakMak: usable with 3 สมาชม on our Avatar Zone (YaiMakMak and 2 others); it destroys one per other สมาชม, Cost 4, then 3, then 2 … */
{const ab=ABILS.find(a=>a.print==="BT11-028"&&!a.mod);if(ab){const _w=ab.why;ab.label="สั่งใช้: ทำลาย Avatar ฝ่ายตรงข้าม 1 ใบต่อ สมาชม ใบอื่น (Cost 4, 3, 2 …)";
  ab.why=function(p,u){const w=_w.apply(this,arguments);if(w)return w;return b11SamaN(p)<2?"ต้องมี สมาชม บน Avatar Zone 2 ใบขึ้นไป (ใบนี้ + ใบอื่นอย่างน้อย 1 ใบ)":null;};}}
/* สมาชม: one of each name on our Avatar Zone */
const samaDup=(p,inst)=>{try{return !!inst&&b11Sama(inst)&&G.players[p].field.some(u=>u.uid!==inst.uid&&nm(u)===nm(inst));}catch(e){return false;}};
{const _xw=xSumWhy;xSumWhy=function(p,inst){const w=_xw.apply(this,arguments);if(w)return w;return samaDup(p,inst)?"สมาชม ชื่อนี้อยู่บน Avatar Zone แล้ว (ชื่อละ 1 ใบ)":null;};}
{const _sf=summonFree;summonFree=async function(p,inst){if(G&&G.players&&samaDup(p,inst)){log(`${C(inst).name}: สมาชม ชื่อนี้อยู่บน Avatar Zone แล้ว (ชื่อละ 1 ใบ)`,"sys");return false;}return _sf.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-23i",title:"อัปเดต 23 ต.ค. 2569 (รอบ 9)",groups:[
  ["แก้บั๊กการ์ด",["ขวัญตา เรื่องราว ครุฑเจ้าเวหา: เลือกเองได้ว่าจะส่ง Skill ใบไหนจาก Deck ลงนรก",
    "มฤตยูเทวี: เลือกความสามารถของ สุวาน แล้ว POWER เพิ่มตามจำนวน นายนิรยบาล ชื่อต่างกันในนรกแล้ว",
    "สุวรรณ: สอดแนมเจอ เมฟิสโตเฟเลส นำขึ้นมือได้ด้วย (ความสามารถของเมฟิสโต) นอกจาก พญายม / นายนิรยบาล ที่เลือกตามปกติ",
    "YaiMakMak: ต้องมี สมาชม 3 ใบ (ใบนี้ + อีก 2) ถึงใช้ได้ · ทำลายได้เท่าจำนวน สมาชม ใบอื่น Cost 4, 3, 2 ตามลำดับ · สมาชม ลงได้ชื่อละ 1 ใบ"]]]});

/* ==== v259 ==== */
NOTICES.unshift({id:"2569-10-23j",title:"อัปเดต 23 ต.ค. 2569 (รอบ 10)",groups:[
  ["แก้บั๊ก",["อัญเชิญจากมือ: ฝ่ายตรงข้ามได้ตอบโต้ (ความสามารถที่ใช้ในเทิร์นอีกฝ่าย / Magic ที่ใช้เป็น React) หลังจาก Avatar ลงสนาม และก่อนจุติทำงาน — เดิมจุติทำงานไปก่อน (เช่น อู๊ด ประธาน สอดแนมแล้วทำลายไปแล้ว)",
    "เซอร์นัท ผู้นำแห่งอัศวินตลิ่งชัน: ยกเลิก React ที่อีกฝ่ายใช้ตอบโต้ได้แล้ว (ความสามารถสั่งใช้บนสนาม/บนมือ และ Magic ยกเลิกได้อยู่แล้ว)"]]]});

/* ==== v260 ==== */
/* the end of a match: the board fades to dark and is cleared away first, then the reward window opens */
{const _sg=showGameOver;showGameOver=function(){const t=$("table"),args=arguments,self=this;
  if(!t||t.hidden||window.__goFade||RM)return _sg.apply(self,args);window.__goFade=1;
  let ov=$("endFade");if(!ov){ov=document.createElement("div");ov.id="endFade";ov.className="end-fade";document.body.appendChild(ov);}
  void ov.offsetWidth;ov.classList.add("on");
  setTimeout(()=>{try{t.hidden=true;const c=$("castPend");if(c)c.remove();for(const id of ["reveal","zonePop","rngPop"]){const e=$(id);if(e&&!e.hidden){e.hidden=true;e.innerHTML="";}}}catch(e){}
    window.__goFade=0;let r;try{r=_sg.apply(self,args);}catch(e){console.warn(e);}
    setTimeout(()=>{ov.classList.remove("on");setTimeout(()=>{if(!ov.classList.contains("on"))ov.remove();},600);},80);},900);};}
/* online, the friend's side: the table of the next match opens with the new board — never the last match's */
{const _ns=netShowTable;netShowTable=function(){if(G&&G.players&&G.over){NET.waitFresh=true;const cd=$("countdown");if(cd){cd.hidden=true;cd.innerHTML="";}hideScreens();return;}NET.waitFresh=false;return _ns.apply(this,arguments);};}
{const _a=netApplyState;netApplyState=function(){const r=_a.apply(this,arguments);try{if(G&&G.players&&!G.over){NET.waitFresh=false;const t=$("table");if(t)t.hidden=false;}}catch(e){}return r;};}
NOTICES.unshift({id:"2569-10-23k",title:"อัปเดต 23 ต.ค. 2569 (รอบ 11)",groups:[
  ["หน้าจอ",["จบเกม / ยอมแพ้: กระดานค่อยๆ มืดแล้วเคลียร์ก่อน จากนั้นค่อยขึ้นหน้าต่างรางวัล · แข่งรอบต่อไปจะไม่เห็นสนามของเกมก่อน",
    "ปุ่ม สั่งใช้ บน Land: อยู่แนวนอนตลอด ไม่เด้งกลับแนวตั้งตอนชี้หรือกด"]],
  ["แก้บั๊กการ์ด",["จอมเวทย์ กาลู: มี 2 ใบก็ใช้ความสามารถได้เทิร์นละ 1 ครั้ง (รวมการจั่วเมื่อใช้ คาถา)"]]]});

/* ==== v261 ==== */
/* the Dark Dimension box on the board is split in two — the other side's pile on top, ours below — so each player's pile is seen apart;
   the box shows no counts (they are in the window that opens when a half is tapped) */
renderDark=function(){
  const b=document.querySelector("#table .board");if(!b||!G||!G.players)return;
  let el=$("darkZ");
  if(!el){el=document.createElement("button");el.type="button";el.id="darkZ";el.className="darkz";b.appendChild(el);
    el.addEventListener("click",e=>{e.stopPropagation();const h=e.target.closest&&e.target.closest("[data-dkh]");showDark(h?+h.dataset.dkh:HUMAN);});}
  const top=q=>{const X=G.players[q].dark||[];return X[X.length-1]||null;},tm=top(HUMAN),to=top(AI);
  const key=(tm?tm.uid:"-")+":"+(to?to.uid:"-");
  if(el.dataset.key===key&&el.querySelector("[data-dkh]"))return;el.dataset.key=key;
  el.setAttribute("aria-label","มิติมืด — แตะครึ่งบนเพื่อดูของคู่ต่อสู้ แตะครึ่งล่างเพื่อดูของเรา");
  const half=(q,t,lab)=>`<span class="z z-dd dd-h${t?"":" empty"}" data-dkh="${q}" role="button" aria-label="มิติมืด${lab}">${t?cardHTML(t,{static:true}):""}<span class="dd-lab">${lab}</span></span>`;
  el.innerHTML=half(AI,to,"คู่ต่อสู้")+half(HUMAN,tm,"ของเรา");
};
try{if(G&&G.players)renderDark();}catch(e){}
NOTICES.unshift({id:"2569-10-23l",title:"อัปเดต 23 ต.ค. 2569 (รอบ 12)",groups:[
  ["มิติมืด",["กล่องมิติมืดบนกระดานแบ่งเป็น 2 ช่อง: ครึ่งบน = ของคู่ต่อสู้ · ครึ่งล่าง = ของเรา — แตะช่องไหนก็เปิดดูของฝั่งนั้น",
    "บนกระดานไม่แสดงจำนวนใบในมิติมืดแล้ว (ดูจำนวนได้ตอนแตะเปิด)"]]]});

/* ==== v262 ==== */
/* online turn clock (2½ min): it stood still for nobody — the time the turn's player spent waiting for the other side (a React, an answer,
   a pick) was taken from their turn, and the moment the wait ended the turn could end at once. The clock now stops while the turn's
   player waits on the other side, and a wait never leaves them less than 20 seconds. */
{let wasW=false;setInterval(()=>{try{if(!netHost()||!NET.inGame||!G||!G.players||G.over){wasW=false;return;}
  const w=(G.active===HUMAN&&NET.pend.size>0)||(G.active===AI&&WH.n>0);
  if(w&&NET_TT.t<Date.now()+1e8)NET_TT.t+=1000;
  if(wasW&&!w&&NET_TT.t<Date.now()+1e8&&Date.now()-NET_TT.t>NET_TURN-20000){NET_TT.t=Date.now()-(NET_TURN-20000);NET_TT.warned=true;}
  wasW=w;}catch(e){}},1000);}
/* จบเทิร์นอัตโนมัติ waits too while the other side is deciding (the friend's screen could count down and end the turn during the wait) */
{const _af=aeFree;aeFree=function(){if(typeof WB!=="undefined"&&WB.on)return false;if(typeof NET_ACTW!=="undefined"&&NET_ACTW.size)return false;return _af.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-23m",title:"อัปเดต 23 ต.ค. 2569 (รอบ 13)",groups:[
  ["ออนไลน์",["เวลาเทิร์น (2 นาทีครึ่ง) หยุดนับระหว่างรออีกฝ่ายตัดสินใจ · รอเสร็จแล้วเหลือเวลาอย่างน้อย 20 วินาที — เดิมรอนานแล้วจบเทิร์นเราไปเลย",
    "จบเทิร์นอัตโนมัติ ไม่นับถอยหลังระหว่างรอคู่ต่อสู้ดำเนินการ"]],
  ["แก้บั๊กการ์ด",["ลูเซเน่ โพลีกอน: ใช้ความสามารถแล้วนับเป็นการใช้ Normal Magic ของเทิร์นนั้น — ใช้ Normal Magic เพิ่มไม่ได้ (และถ้าใช้ไปแล้วก็ใช้ความสามารถนี้ไม่ได้)"]]]});

/* ==== v263: คู่หู (Link) by a press ====
   Partners on our Avatar Zone are moved side by side, and a white ลิงก์ button between them starts the Link (in our Main Phase). Until it
   is pressed there is no Link and nothing "เมื่อเข้าสู่สถานะ คู่หู" happens. A partner leaving ends it; together again, it is pressed again.
   G.lArm: the uids pressed into a Link. The bot presses at once (its summons, and the start of its Main Phase). */
const lkPair=(u,x)=>!!u&&!!x&&u!==x&&((XC[u.print]&&XC[u.print].link||[]).some(n=>hasName(x,n))||(XC[x.print]&&XC[x.print].link||[]).some(n=>hasName(u,n)));
function lkArm(){if(!G)return {};if(!G.lArm){G.lArm={};if(G.players)for(const Q of G.players)for(const u of Q.field)if(u.linked)G.lArm[u.uid]=1;}return G.lArm;}
/* an armed card keeps its Link only while an armed partner stands with it */
function lkSweep(){if(!G||!G.players)return;const A=lkArm();
  for(const id of Object.keys(A)){let keep=false;for(const Q of G.players){const u=Q.field.find(x=>x.uid===id);if(u){keep=Q.field.some(x=>A[x.uid]&&lkPair(u,x));break;}}if(!keep)delete A[id];}}
/* pairs on one side that stand together but are not linked yet */
function lkPairs(p){const F=G.players[p].field,A=lkArm(),out=[],seen=new Set();
  for(const u of F)for(const x of F){if(!lkPair(u,x)||seen.has(u.uid)||seen.has(x.uid))continue;if(A[u.uid]||A[x.uid])continue;seen.add(u.uid);seen.add(x.uid);out.push([u,x]);}
  return out;}
/* partners side by side: the partner swaps places with whatever stands next to its pair */
function lkArrange(p){const F=G.players[p].field;
  for(let i=0;i<F.length;i++)for(let j=i+2;j<F.length;j++)if(lkPair(F[i],F[j])&&!lkPair(F[i],F[i+1])&&!(i>0&&lkPair(F[i],F[i-1]))){const t=F[i+1];F[i+1]=F[j];F[j]=t;break;}}
{const _il=inLink;inLink=function(u){if(!_il.apply(this,arguments))return false;const A=lkArm();return !!A[u.uid];};}
{const _ls=linkSync;linkSync=function(){try{lkSweep();}catch(e){}return _ls.apply(this,arguments);};}
const lkBot=p=>p===AI&&!NET.on;
let LK_BOT=0;
async function lkBotGo(p){if(LK_BOT||!lkBot(p)||G.over||G.active!==p||G.phase!=="main")return;LK_BOT=1;
  try{for(const [u,x] of lkPairs(p)){if(G.over)break;await linkDo(p,u.uid,x.uid);}}finally{LK_BOT=0;}}
{const _xl=xLinkCheck;xLinkCheck=async function(p){try{lkSweep();lkArrange(p);}catch(e){}const r=await _xl.apply(this,arguments);try{await lkBotGo(p);}catch(e){}return r;};}
/* หนุมาน + นิลพัท: the Link (and the 2 Token วานร) after the press too */
checkLink=async function(p){const P=G.players[p],A=lkArm(),a=P.field.find(u=>prn(u)==="SD09-001"),b=P.field.find(u=>prn(u)==="SD09-002"),on=!!(a&&b&&A[a.uid]&&A[b.uid]);
  if(on&&!P.linkOn){P.linkOn=true;log(`หนุมาน + นิลพัท ลิงก์แล้ว — นิลพัทอัญเชิญ Token วานร 2 ใบ`,xcls(p));await summonToken(p,2);}
  else if(!on)P.linkOn=false;
  await xLinkCheck(p);};
function linkWhy(p,u,x){if(!G||G.over)return "เกมจบแล้ว";if(!u||!x)return "การ์ดไม่อยู่บน Avatar Zone";if(G.active!==p||G.phase!=="main")return "ลิงก์ได้ใน Main Phase ของเรา";
  if(!lkPair(u,x))return "การ์ด 2 ใบนี้ไม่ใช่คู่หูกัน";const A=lkArm();if(A[u.uid]||A[x.uid])return "ลิงก์ไปแล้ว (กดลิงก์ได้ครั้งเดียว)";return null;}
async function linkDo(p,a,b){const P=G.players[p],u=P.field.find(i=>i.uid===a),x=P.field.find(i=>i.uid===b),w=linkWhy(p,u,x);if(w){log(w,"sys");return false;}
  const A=lkArm();A[a]=1;A[b]=1;log(`${nm(u)} + ${nm(x)}: ลิงก์!`,xcls(p));try{SFX.play("summon");}catch(e){}render();
  await checkLink(p);render();return true;}
window.linkPress=async function(...a){if(netGuest())return netAct("linkPress",a);return linkDo(...a);};
NET_ACTS.push("linkPress");
{const _am=aiMain;aiMain=async function(){try{await lkBotGo(AI);}catch(e){}return _am.apply(this,arguments);};}
/* the white ลิงก์ button, centred between the two cards */
function lkPaint(){let L=$("lkLayer");if(!L){L=document.createElement("div");L.id="lkLayer";document.body.appendChild(L);}
  const show=G&&G.players&&!G.over&&$("table")&&!$("table").hidden&&G.active===HUMAN&&G.phase==="main"&&!UI.busy&&!UI.mode&&$("modal").hidden;
  const pairs=show?lkPairs(HUMAN):[];const want=[];
  for(const [u,x] of pairs){const eu=document.querySelector(`#mat0 [data-uid="${u.uid}"]`),ex=document.querySelector(`#mat0 [data-uid="${x.uid}"]`);if(!eu||!ex)continue;
    const r1=eu.getBoundingClientRect(),r2=ex.getBoundingClientRect();if(!r1.width||!r2.width)continue;
    want.push({k:u.uid+":"+x.uid,a:u.uid,b:x.uid,x:(r1.left+r1.right+r2.left+r2.right)/4,y:(r1.top+r1.bottom+r2.top+r2.bottom)/4,lab:`ลิงก์ ${nm(u)} กับ ${nm(x)}`});}
  const have=new Map([...L.children].map(e=>[e.dataset.k,e]));
  for(const [k,e] of have)if(!want.some(w=>w.k===k))e.remove();
  for(const w of want){let e=have.get(w.k);
    if(!e){e=document.createElement("button");e.type="button";e.className="link-go";e.dataset.k=w.k;e.innerHTML='<b>ลิงก์</b>';e.setAttribute("aria-label",w.lab);
      e.addEventListener("click",async ev=>{ev.stopPropagation();ev.preventDefault();if(UI.busy||UI.mode)return;e.remove();const g=netGuest();if(!g)UI.busy=true;
        try{await window.linkPress(HUMAN,w.a,w.b);}catch(er){console.warn(er);}finally{if(!g)UI.busy=false;render();}});L.appendChild(e);}
    e.style.left=w.x+"px";e.style.top=w.y+"px";}}
{const _r=render;render=function(){try{lkSweep();}catch(e){}const r=_r.apply(this,arguments);setTimeout(()=>{try{lkPaint();}catch(e){}},0);return r;};}
setInterval(()=>{try{if(G&&G.players)lkPaint();}catch(e){}},500);
window.addEventListener("resize",()=>{try{lkPaint();}catch(e){}});
NOTICES.unshift({id:"2569-10-23n",title:"อัปเดต 23 ต.ค. 2569 (รอบ 14)",groups:[
  ["คู่หู (Link)",["การ์ดคู่หูต้องกดปุ่ม ลิงก์ (ปุ่มสีขาวระหว่างการ์ด 2 ใบ) ใน Main Phase ของเรา ถึงจะเข้าสถานะคู่หู — ความสามารถ \"เมื่อเข้าสู่สถานะคู่หู\" ทำงานตอนกด",
    "ลงการ์ดที่เป็นคู่กัน ระบบสลับที่ให้มาวางติดกัน",
    "คู่ใดคู่หนึ่งออกจากสนาม สถานะคู่หูหายทันที — กลับมาครบคู่ต้องกดลิงก์ใหม่",
    "หนุมาน + นิลพัท: ต้องกดลิงก์ก่อน ถึงจะได้ Token วานร 2 ใบ",
    "บอทกดลิงก์เองเมื่อครบคู่"]]]});

/* ==== v264 ==== */
/* a card already in a Link is not offered another one (a second partner coming in showed the button again) */
NOTICES.unshift({id:"2569-10-23o",title:"อัปเดต 23 ต.ค. 2569 (รอบ 15)",groups:[
  ["คู่หู (Link)",["กดลิงก์ได้ครั้งเดียว — ลิงก์แล้วปุ่มไม่ขึ้นอีก ทั้งเทิร์นถัดไป และตอนมีการ์ดคู่ใบที่ 2 ลงมา · ความสามารถสั่งใช้หลังเข้าสถานะคู่หูยังใช้ได้ตามปกติ"]]]});

/* ==== v265 ==== */
/* a fight outside the Battle Phase (โคกอีสานนูน …): neither player may use React during it — React windows were still offered */
{const _qf=xQuickFight;xQuickFight=async function(){const keep=G.players.map(P=>P.noReact);for(const P of G.players)P.noReact=G.turnNo;
  try{return await _qf.apply(this,arguments);}finally{if(G&&G.players)G.players.forEach((P,i)=>{P.noReact=keep[i];});}};}
/* คุณปลาชด: while บึงทมิฬ is on the Land Magic Zone, each player controls only 1 Avatar that is not ปลา — the moment it applies (ปลาชด
   comes in with บึงทมิฬ there, or บึงทมิฬ comes while ปลาชด stands), a player with more picks the one to keep and the others are destroyed
   (before, only new summons were stopped) */
let PLAD_BUSY=0;
async function pladEnforce(){if(!G||!G.players||G.over||PLAD_BUSY)return;
  if(!(G.lands.some(l=>hasName(l,"บึงทมิฬ"))&&allUnits().some(u=>u.print==="CC02-009"&&!noAbil(u))))return;
  PLAD_BUSY=1;try{for(const q of [G.active,opp(G.active)]){if(G.over)break;const nf=G.players[q].field.filter(u=>!hasSym(u,"ปลา"));if(nf.length<=1)continue;
    let k=await pickOwn(q,u=>!hasSym(u,"ปลา"),`คุณปลาชด: ${PN(q)}เลือก Avatar ที่ไม่ใช่ปลา ที่จะเก็บไว้ 1 ใบ (ใบอื่นถูกทำลาย)`,{kind:"buff"});
    if(!k||!nf.includes(k))k=nf.slice().sort((a,b)=>power(b,q)-power(a,q))[0];
    const kill=nf.filter(u=>u!==k).map(u=>u.uid);log(`คุณปลาชด: ${PN(q)}เก็บ ${nm(k)} ไว้ — Avatar ที่ไม่ใช่ปลาใบอื่นถูกทำลาย`,"sys");await xKill(kill,"คุณปลาชด");}}
  finally{PLAD_BUSY=0;}}
{const _cl=checkLink;checkLink=async function(){const r=await _cl.apply(this,arguments);try{await pladEnforce();}catch(e){console.warn(e);}return r;};}
{const _cm=castMagicCore;castMagicCore=async function(){const r=await _cm.apply(this,arguments);try{await pladEnforce();}catch(e){console.warn(e);}return r;};}
{const _af=abFire;abFire=async function(){const r=await _af.apply(this,arguments);try{await pladEnforce();}catch(e){console.warn(e);}return r;};}
NOTICES.unshift({id:"2569-10-23p",title:"อัปเดต 23 ต.ค. 2569 (รอบ 16)",groups:[
  ["แก้บั๊กการ์ด",["โคกอีสานนูน: การต่อสู้ที่เกิดจากความสามารถนี้ ทั้ง 2 ฝ่ายใช้ React ไม่ได้",
    "คุณปลาชด: เมื่อมี บึงทมิฬ บน Land Magic Zone ผู้เล่นที่มี Avatar ที่ไม่ใช่ปลามากกว่า 1 ใบ เลือกเก็บไว้ 1 ใบ ใบอื่นถูกทำลาย (ทั้งตอนปลาชดลงสนาม และตอน บึงทมิฬ ลงทีหลัง)"]]]});

/* ==== v266 ==== */
/* วิชานินจา รุกรับพลิกผัน: GEM 1 สีแดง (the data said 2) */
for(const o of [CARDS["BT10-065"],CARD_DB.find(c=>c.print==="BT10-065")])if(o){o.gem=1;o.gemColor="แดง";}
/* วีรชนชีวภาพ (and the other "ไม่รับผล Magic ฝ่ายตรงข้าม" cards): besides targets and destruction, the opponent's Magic no longer lowers its
   POWER, sends it back to the hand / Deck / Hell or takes control of it */
const mpBlock=u=>{try{const f=u&&findUnit(u.uid);return !!f&&!!G.xsrc&&G.xsrc.kind==="magic"&&G.xsrc.p!==f.p&&magicProof(u,G.xsrc.p);}catch(e){return false;}};
const mpSay=u=>log(`${nm(u)} ไม่รับผล Magic ของฝ่ายตรงข้าม`,"sys");
{const _b=xBuff;xBuff=async function(u,v){if(v<0&&mpBlock(u)){mpSay(u);return;}return _b.apply(this,arguments);};}
{const _b=bounceUnit;bounceUnit=function(uid){const f=findUnit(uid);if(f&&mpBlock(f.u)){mpSay(f.u);return null;}return _b.apply(this,arguments);};}
{const _t=takeControl;takeControl=function(p,u){if(u&&mpBlock(u)){mpSay(u);return false;}return _t.apply(this,arguments);};}
{const _s=sendToHellFrom;sendToHellFrom=function(){const a=arguments,u=[...a].find(x=>x&&typeof x==="object"&&x.uid)||(typeof a[0]==="string"?(findUnit(a[0])||{}).u:null);if(u&&mpBlock(u)){mpSay(u);return null;}return _s.apply(this,a);};}
{const _d=toDeckBottom;toDeckBottom=function(u){if(u&&mpBlock(u)){mpSay(u);return;}return _d.apply(this,arguments);};}
/* คนแก่สติเลอะเลือนผู้รู้ความจริง: scouted by any Avatar "ผู้รู้ความจริง" (อู๊ด ประธาน, น้องสาม, HR, แบงค์ …) it comes down onto our Avatar Zone —
   only one way of scouting knew it */
const RUU_N={"BT04-020":2,"BT04-021":2,"CC01-015":2,"BT02-022":3};
async function ruuOld(p,seen){const P=G.players[p];for(const c of seen){if(G.over)break;if(c.print!=="BT04-019"||!P.deck.includes(c)||!fieldRoom(p))continue;
  log("คนแก่สติเลอะเลือน ถูกสอดแนมโดยผู้รู้ความจริง — อัญเชิญลงสนาม","sys");await summonFree(p,c,"deck");}}
{const _ri=resolveIncarnate;resolveIncarnate=async function(p,u){const n=u&&RUU_N[u.print];const seen=n&&G&&G.players?G.players[p].deck.slice(0,n):[];
  const r=await _ri.apply(this,arguments);try{if(seen.length&&!noAbil(u))await ruuOld(p,seen);}catch(e){console.warn(e);}return r;};}
{const X=XC["BT04-021"];if(X&&X.atk){const _a=X.atk;X.atk=async function(p,a){const seen=G.players[p].deck.slice(0,2);const r=await _a.apply(this,arguments);try{await ruuOld(p,seen);}catch(e){}return r;};}}
NOTICES.unshift({id:"2569-10-23q",title:"อัปเดต 23 ต.ค. 2569 (รอบ 17)",groups:[
  ["แก้บั๊กการ์ด",["อีสานสลิงเกอร์ ปิ๊ก: จุติใช้ได้เหมือนเดิม ไม่ต้องมี โคกอีสานนูน",
    "YaiMakMak: นับตัวเองด้วย — มี สมาชม 2 ใบ ทำลายได้ 1 · 3 ใบ ทำลาย 2 · 4 ใบ ทำลาย 3 (Cost 4, 3, 2 ตามลำดับ)",
    "วิชานินจา รุกรับพลิกผัน: GEM 1 สีแดง",
    "วีรชนชีวภาพ: Avatar ที่อัญเชิญ ไม่รับผล Magic ฝ่ายตรงข้ามครบทุกแบบ (ลด POWER · เด้งขึ้นมือ · ลง Deck / นรก · ยึดการควบคุม) ไม่ใช่แค่การเลือกเป้าและการทำลาย",
    "คนแก่สติเลอะเลือนผู้รู้ความจริง: ถูกสอดแนมโดย อู๊ด ประธาน / น้องสาม / HR / แบงค์ ผู้รู้ความจริง ก็อัญเชิญลงสนาม"]]]});

/* ==== v267 ==== */
/* an Avatar that takes no effect from the opponent's Magic (วีรชนชีวภาพ …): no React Magic of the opponent is offered against its summon
   (only อุบัติเหตุ and one other were left out) */
{const _r=reactOptions;reactOptions=function(p,ev){const r=_r.apply(this,arguments);try{if(ev&&ev.kind==="summon"&&ev.unit&&magicProof(ev.unit,p))return r.filter(i=>C(i).type!=="Magic");}catch(e){}return r;};}
/* ---- announcements: a chat message "+#<code> text #<code>" shows to everyone for 3 minutes, under the match bar, and never in the chat
   list. Only the hashes of the two codes are here. Everyone listens to these messages only (a range on the text), not to the whole chat. ---- */
const ANN_H=["eb6fa6bd43538fd76b519aaff753afa195951fe10e2e0ebac7fa286503a1aa88","2944a9755910a1efd963674afd4320661dc8a0c8853f306dada46c3cc282eb19"],ANN_MS=180000;
const ANN={on:false,un:null,ok:new Map(),shown:null,tm:null,closed:new Set()};
const annRe=/^\+#(\S+)\s+([\s\S]+?)\s*#(\S+)$/;
async function annHash(t){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
async function annValid(x){if(ANN.ok.has(x.id))return ANN.ok.get(x.id);const m=annRe.exec(String(x.text||""));let v=null;
  if(m){try{if(await annHash(m[1])===ANN_H[0]&&await annHash(m[3])===ANN_H[1])v=m[2].trim();}catch(e){}}ANN.ok.set(x.id,v);return v;}
async function annApi(){
  if(window.FB_CONFIG==="mock")return {listen(f){const go=()=>{let d;try{d=JSON.parse(localStorage.getItem("mock-fb")||"{}");}catch(e){d={};}f((d.chat||[]).filter(x=>String(x.text||"").startsWith("+#")));};go();const iv=setInterval(go,1500);return ()=>clearInterval(iv);}};
  const B="https://www.gstatic.com/firebasejs/10.12.2/";const [{getApp},F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-firestore.js")]);const fs=F.getFirestore(getApp()),C=F.collection(fs,"chat");
  return {listen(f){return F.onSnapshot(F.query(C,F.where("text",">=","+#"),F.where("text","<","+$")),q=>{const out=[];q.forEach(d=>{const x=d.data();out.push({id:d.id,text:x.text,t:x.t?x.t.toMillis():Date.now()});});f(out);},e=>netWarn("ann",e));}};}
async function annGot(L){let best=null;for(const x of L){if(Date.now()-x.t>=ANN_MS||ANN.closed.has(x.id))continue;const v=await annValid(x);if(v&&(!best||x.t>best.t))best={id:x.id,t:x.t,text:v};}annShow(best);}
function annShow(a){let el=$("annBan");clearTimeout(ANN.tm);
  if(!a){if(el)el.remove();ANN.shown=null;return;}
  if(!el){el=document.createElement("div");el.id="annBan";el.setAttribute("role","status");el.setAttribute("aria-live","polite");document.body.appendChild(el);
    el.addEventListener("click",e=>{if(!e.target.closest("[data-ann-x]"))return;if(ANN.shown)ANN.closed.add(ANN.shown.id);annShow(null);});}
  if(!ANN.shown||ANN.shown.id!==a.id){el.innerHTML=`<span class="ann-ic" aria-hidden="true">📢</span><span class="ann-tx"><b>ประกาศ</b><span>${esc(a.text)}</span></span><button type="button" class="ann-x" data-ann-x aria-label="ปิดประกาศ">×</button>`;
    if(!RM)el.animate([{transform:"translateX(-50%) translateY(-12px)",opacity:0},{transform:"translateX(-50%)",opacity:1}],{duration:260,easing:"ease-out"});}
  ANN.shown=a;ANN.tm=setTimeout(()=>{if(ANN.shown&&ANN.shown.id===a.id)annShow(null);},Math.max(1000,a.t+ANN_MS-Date.now()));}
async function annStart(){if(ANN.on||!wcOn())return;ANN.on=true;try{const api=await annApi();ANN.un=api.listen(L=>{annGot(L).catch(()=>{});});}catch(e){ANN.on=false;netWarn("ann",e);}}
setInterval(()=>{try{annStart();}catch(e){}},5000);
/* the chat list leaves the announcement messages out */
{const _p=wcPaint;wcPaint=function(){try{if(Array.isArray(WC.list))WC.list=WC.list.filter(x=>!String(x.text||"").startsWith("+#"));}catch(e){}return _p.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-23r",title:"อัปเดต 23 ต.ค. 2569 (รอบ 18)",groups:[
  ["ใหม่",["ป้ายประกาศจากผู้พัฒนา: ขึ้นให้ทุกคนเห็น 3 นาที ใต้แถบจับคู่ (กด × ปิดได้)"]],
  ["แก้บั๊กการ์ด",["คิงคา วานรเจ้าป่า: จุติเลือกเองได้ว่าจะแสดง วานร จากในนรกหรือบนมือ แล้วเลือกใบที่จะแสดง",
    "วีรชนชีวภาพ: Avatar ที่อัญเชิญ อีกฝ่ายใช้ React Magic ตอบโต้การอัญเชิญไม่ได้ทุกใบ (อุบัติเหตุ ฯลฯ)"]]]});

/* ==== v268: เด็คลิสต์ — sort and filter the shared decks ====
   Sort: most liked / newest / name / author. Filter: a search over deck name, author and card names, a colour, only the decks we liked.
   "มาใหม่" loads the 60 newest decks as well (the list held only the 60 most liked). */
Object.assign(SH,{sort:"likes",q:"",col:"",mineOnly:false,newList:null,newAt:0,newBusy:false});
const SH_SORTS=[["likes","ถูกใจมากสุด"],["new","มาใหม่"],["name","ชื่อเด็ค ก–ฮ"],["author","ชื่อผู้จัด ก–ฮ"]];
const shT=x=>x&&x.t?(typeof x.t==="number"?x.t:x.t.toMillis?x.t.toMillis():x.t.seconds?x.t.seconds*1000:0):0;
function shPool(){const m=new Map();for(const L of [SH.list,SH.newList])for(const x of L||[])m.set(x.id,x);return [...m.values()];}
function shFiltered(){let L=shPool();const q=SH.q.trim().toLowerCase(),liked=shLiked();
  if(q)L=L.filter(x=>(String(x.name||"")+" "+String(x.author||"")).toLowerCase().includes(q)||Object.keys(x.main||{}).some(p=>CARDS[p]&&String(CARDS[p].name).toLowerCase().includes(q)));
  if(SH.col)L=L.filter(x=>deckColors(shDeck(x)).includes(SH.col));
  if(SH.mineOnly)L=L.filter(x=>liked.has(x.id));
  const th=(a,b)=>String(a||"").localeCompare(String(b||""),"th");
  const by={likes:(a,b)=>(b.likes||0)-(a.likes||0)||shT(b)-shT(a),new:(a,b)=>shT(b)-shT(a),name:(a,b)=>th(a.name,b.name),author:(a,b)=>th(a.author,b.author)||(b.likes||0)-(a.likes||0)}[SH.sort]||(()=>0);
  return L.sort(by);}
shFind=function(id){return shPool().find(x=>x.id===id);};
{const _a=shApi;shApi=async function(){const api=await _a.apply(this,arguments);
  if(window.FB_CONFIG==="mock")api.listNew=async()=>{return tcGetSharedDecks().sort((a,b)=>shT(b)-shT(a)).slice(0,60);};
  else{const B="https://www.gstatic.com/firebasejs/10.12.2/";const [{getApp},F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-firestore.js")]);const fs=F.getFirestore(getApp());
    api.listNew=async()=>{const q=await F.getDocs(F.query(F.collection(fs,"decks"),F.orderBy("t","desc"),F.limit(60)));const out=[];q.forEach(d=>out.push(Object.assign({id:d.id},d.data())));return out;};}
  return api;};}
async function shLoadNew(force){if(SH.newBusy||!shOn())return;if(!force&&SH.newList&&Date.now()-SH.newAt<30000)return;SH.newBusy=true;
  try{SH.newList=await (await shA()).listNew();SH.newAt=Date.now();}catch(e){SH.err="โหลดเด็คไม่ได้: "+shErr(e);}finally{SH.newBusy=false;}
  if(PG.kind==="decklist")renderPage();}
{const _l=shLoad;shLoad=async function(force){const r=await _l.apply(this,arguments);if(SH.sort==="new"||force&&SH.newList)await shLoadNew(force);return r;};}
function shGridHTML(){const L=shFiltered(),liked=shLiked();
  return L.length?L.map(x=>shTile(x,liked)).join(""):`<p class="pg-empty sh-none">ไม่พบเด็คที่ตรงกับตัวกรอง</p>`;}
function shToolsHTML(){const cols=[...new Set(shPool().flatMap(x=>deckColors(shDeck(x))))].filter(k=>COLOR_HEX[k]);
  return `<div class="sh-tools">
    <label class="sh-sort"><span>เรียงตาม</span><select data-shsort aria-label="เรียงเด็คตาม">${SH_SORTS.map(([v,l])=>`<option value="${v}"${SH.sort===v?" selected":""}>${l}</option>`).join("")}</select></label>
    <input type="search" class="sh-q" data-shq value="${esc(SH.q)}" placeholder="ค้นหา: ชื่อเด็ค ผู้จัด หรือชื่อการ์ด" aria-label="ค้นหาเด็ค">
    <div class="sh-chips" role="group" aria-label="กรองตามสี"><button type="button" class="sh-chip${!SH.col?" on":""}" data-shcol="" aria-pressed="${!SH.col}">ทุกสี</button>${cols.map(k=>`<button type="button" class="sh-chip${SH.col===k?" on":""}" data-shcol="${esc(k)}" aria-pressed="${SH.col===k}"><i style="background:${COLOR_HEX[k]}"></i>${esc(k)}</button>`).join("")}
      <button type="button" class="sh-chip${SH.mineOnly?" on":""}" data-shmine aria-pressed="${SH.mineOnly}">❤️ ที่ถูกใจ</button></div></div>`;}
shPanelHTML=function(){
  if(!ONL.on)return `<div class="pg-panel dl-soon"><span class="db-plate">เด็คที่ผู้เล่นเผยแพร่</span><div class="dl-soon-in">${HM_IC.deck}<p><b>เล่นบนเว็บเพื่อดู</b>เด็คที่ผู้เล่นเผยแพร่ดูได้บนเว็บของเกม หลังล็อกอิน</p></div></div>`;
  if(!ONL.user)return `<div class="pg-panel dl-soon"><span class="db-plate">เด็คที่ผู้เล่นเผยแพร่</span><div class="dl-soon-in">${HM_IC.deck}<p><b>ล็อกอินก่อน</b>ล็อกอินแล้วจะเห็นเด็คที่ผู้เล่นเผยแพร่</p></div></div>`;
  const L=SH.sort==="new"?SH.newList:SH.list,n=shFiltered().length;
  const body=SH.err?`<p class="pg-empty">${esc(SH.err)} <button type="button" class="db-btn" data-shreload="1">ลองใหม่</button></p>`
    :!L?`<p class="pg-empty">กำลังโหลด…</p>`:!shPool().length?`<p class="pg-empty">ยังไม่มีใครเผยแพร่เด็ค — ไปที่หน้าโปรไฟล์ แล้วกด "เผยแพร่" ที่เด็คของเรา</p>`
    :`<p class="sh-note" data-shcount>แสดง ${n} เด็ค</p><div class="md-grid" id="shGrid">${shGridHTML()}</div>`;
  return `<div class="pg-panel sh-panel"><span class="db-plate">เด็คที่ผู้เล่นเผยแพร่ ${L?`<b>${shPool().length}</b>`:""}</span>${L&&shPool().length?shToolsHTML():""}${body}</div>`;};
document.addEventListener("change",e=>{const s=e.target.closest&&e.target.closest("[data-shsort]");if(!s)return;SH.sort=s.value;if(SH.sort==="new"&&!SH.newList)shLoadNew();if(PG.kind==="decklist")renderPage();});
document.addEventListener("input",e=>{const i=e.target.closest&&e.target.closest("[data-shq]");if(!i)return;SH.q=i.value;const g=$("shGrid"),c=document.querySelector("[data-shcount]");if(g)g.innerHTML=shGridHTML();if(c)c.textContent=`แสดง ${shFiltered().length} เด็ค`;});
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-shcol],[data-shmine]");if(!b||!$("page")||$("page").hidden)return;e.preventDefault();
  if(b.hasAttribute("data-shmine"))SH.mineOnly=!SH.mineOnly;else SH.col=b.dataset.shcol;if(PG.kind==="decklist")renderPage();},true);
NOTICES.unshift({id:"2569-10-23s",title:"อัปเดต 23 ต.ค. 2569 (รอบ 19)",groups:[
  ["เด็คลิสต์",["เรียงเด็คได้: ถูกใจมากสุด · มาใหม่ · ชื่อเด็ค · ชื่อผู้จัด",
    "ค้นหาด้วยชื่อเด็ค ชื่อผู้จัด หรือชื่อการ์ดในเด็ค · กรองตามสีเด็ค · ดูเฉพาะเด็คที่เราถูกใจ"]]]});

/* ==== v269: BT09–BT11 audit, group A ==== */
/* 3 ผู้มาเยือน: worn by the Avatar it brought (it no longer also goes to Hell); leaving the field sends that Avatar to Hell; it needs
   another เอเลี่ยน card in the hand to discard */
{const X=XM["BT10-060"];if(X){let att=false;
  X.why=p=>G.players[p].hand.filter(i=>hasSym(i,"เอเลี่ยน")).length<(hasSym({print:"BT10-060"},"เอเลี่ยน")?2:1)?"ต้องมีการ์ดเอเลี่ยนใบอื่นบนมือให้ทิ้ง":!fieldRoom(p)?"Avatar Zone เต็ม":null;
  X.run=async(p,i,c)=>{const P=G.players[p];att=false;if(P.hand.includes(c.d)){takeFromHand(p,c.d.uid);toHell(p,c.d);}
    const t=await summonPick(p,"deck",x=>hasSym(x,"เอเลี่ยน")&&(C(x).cost||0)<=4,"ผู้มาเยือน");if(t){t.mods.push({uid:i.uid,print:i.print});t.visitor=i.uid;att=true;log(`ผู้มาเยือน สวมใส่ให้ ${nm(t)}`,xcls(p));render();}};
  X.stay=(p,r)=>{if(!att&&r)toHell(p,r);att=false;};}}
{const _r=render;render=function(){try{if(G&&G.players&&!G.over)for(const q of [0,1])for(const u of G.players[q].field.slice())if(u.visitor&&!u.mods.some(m=>m.uid===u.visitor)){delete u.visitor;log(`ผู้มาเยือน ถูกนำออกจากสนาม — ${nm(u)} ลงนรก`,"sys");sacrifice(q,u);}}catch(e){}return _r.apply(this,arguments);};}
/* 5 ด่านตรวจเข้าเมือง (2 a turn), ตัวอะไรสักอย่างที่เป็นมิตรฯ (only blue เอเลี่ยน), วินดิโก้ (only by its own ability): also for summons
   made by card abilities, not only from the hand */
{const _sf=summonFree;summonFree=async function(p,inst,from,opt){if(G&&G.players&&inst&&C(inst)){const P=G.players[p];let w=null;
    if(G.lands.some(l=>l.print==="BT09-069")&&sumActs(p)>=2)w="ด่านตรวจเข้าเมือง: อัญเชิญได้ 2 ครั้งต่อเทิร์น";
    else if(P.onlyBlueAlien&&C(inst).type!=="Token"&&!(hasSym(inst,"เอเลี่ยน")&&isCol(inst,"ฟ้า")))w="เกมนี้อัญเชิญได้แค่ Avatar เอเลี่ยน สีฟ้า (ตัวอะไรสักอย่าง)";
    else if(inst.print==="BT09-032"&&!(opt&&opt.by==="BT09-032"))w="วินดิโก้ อัญเชิญได้จากความสามารถของตัวเองเท่านั้น";
    if(w){log(`${w} — อัญเชิญ ${C(inst).name} ไม่ได้`,"sys");render();return false;}}
  return _sf.apply(this,arguments);};}
/* 6 K-BO: while เพมมุ / สไปรท์ fights an Avatar after the K-BO was banished, the other side uses no React, no Avatar ability, and no card or
   ability that saves from destruction, until that fight is over */
{const _at=attack;attack=async function(p,aUid,target){const P=G&&G.players&&G.players[p],a=P&&P.field.find(x=>x.uid===aUid);
  if(!(a&&P.kboTurn===G.turnNo&&target!=="life"&&(isPemmu(a)||hasName(a,"สไปรท์"))))return _at.apply(this,arguments);
  const O=G.players[opp(p)],nr=O.noReact;G.kboFight={p};O.noReact=G.turnNo;
  try{return await _at.apply(this,arguments);}finally{G.kboFight=null;O.noReact=nr;}};}
{const _f=abFire;abFire=async function(p,obj){if(G&&G.kboFight&&p!==G.kboFight.p&&obj&&findUnit(obj.uid)){log("K-BO: ใช้ความสามารถของ Avatar ไม่ได้จนจบการต่อสู้นี้","sys");return false;}return _f.apply(this,arguments);};}
for(const n of ["primalSave","hanumanSave"])if(typeof window[n]==="function"){const _s=window[n];window[n]=async function(f){if(G&&G.kboFight&&f&&f.p!==G.kboFight.p)return false;return _s.apply(this,arguments);};}
primalSave=window.primalSave;hanumanSave=window.hanumanSave;
/* 7 คราเค่น: the Avatar it sends to the Magic Zone gains "สั่งใช้ จาก Magic Zone ทิ้งการ์ดบนมือ 2 ใบ : อัญเชิญ Avatar ใบนี้จาก Magic Zone" */
const KRAKEN_AB={print:"__kraken",zone:"mz",label:"สั่งใช้ (คราเค่น): ทิ้ง 2 ใบ อัญเชิญใบนี้จาก Magic Zone",
  why:(p,e)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":G.players[p].hand.length<2?"ต้องมีการ์ดบนมือให้ทิ้ง 2 ใบ":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  run:async(p,e)=>{if(!(await discardN(p,2,"คราเค่น: ทิ้งการ์ดบนมือ 2 ใบ",null,{cancellable:true})))return false;const u=await mzSummon(p,e);if(u)delete u.kraken;return !!u;},bot:p=>G.players[p].hand.length>=4};
ABILS.push(KRAKEN_AB);
{const _a=abilsFor;abilsFor=function(p,x){const r=_a.apply(this,arguments);try{if(x&&x.kraken&&mzOf(p).includes(x)){const i=ABILS.indexOf(KRAKEN_AB);if(!r.some(o=>o.i===i))r.push({a:KRAKEN_AB,i});}}catch(e){}return r;};}
/* 8 ขวัญตา เรื่องราว ครุฑเจ้าเวหา (from นักท่องเรื่องราว): one more React "Skill" a turn, of a name not used yet this turn */
const krutOn=p=>G.players[p].field.some(u=>u.print==="BT09-044"&&u.storyOn&&!noAbil(u))&&G.players[p].krutT!==G.turnNo;
const skillUsed=(p,i)=>{const S=G.players[p].skillN;return !!S&&S.t===G.turnNo&&S.n.includes(C(i).name);};
const skillNote=(p,i)=>{if(!i||!hasName(i,"Skill"))return;const P=G.players[p];if(!P.skillN||P.skillN.t!==G.turnNo)P.skillN={t:G.turnNo,n:[]};if(!P.skillN.n.includes(C(i).name))P.skillN.n.push(C(i).name);};
{const _r=reactOptions;reactOptions=function(p,ev){const r=_r.apply(this,arguments);const P=G&&G.players&&G.players[p];
  try{if(!r.length&&P&&P.used.React&&!G.over&&P.noReact!==G.turnNo&&krutOn(p)){P.used.React=false;let r2;try{r2=_r.apply(this,arguments);}finally{P.used.React=true;}
    return r2.filter(i=>C(i).type==="Magic"&&hasName(i,"Skill")&&!skillUsed(p,i));}}catch(e){}return r;};}
{const _u=useReact;useReact=async function(p,inst){const P=G.players[p];let extra=false;
  if(P.used.React&&inst&&C(inst).type==="Magic"&&hasName(inst,"Skill")&&krutOn(p)&&!skillUsed(p,inst)){extra=true;P.used.React=false;}
  let r;try{r=await _u.apply(this,arguments);}finally{if(extra){P.used.React=true;if(r){P.krutT=G.turnNo;log("ครุฑเจ้าเวหา: ใช้ React Skill เพิ่มได้อีก 1 ใบ","sys");}}}
  if(r)skillNote(p,inst);return r;};}
{const _m=xMagicUsed;xMagicUsed=async function(p,inst){try{skillNote(p,inst);}catch(e){}return _m.apply(this,arguments);};}
/* 9 อาวุธของเพมมุ: only 1 under our control */
{const _x=xModAllowed;xModAllowed=function(inst,u){if(inst&&hasName(inst,"อาวุธของเพมมุ")){const f=u&&findUnit(u.uid);if(f&&G.players[f.p].field.some(x=>x.mods.some(m=>m.uid!==inst.uid&&hasName(m,"อาวุธของเพมมุ"))))return false;}return _x.apply(this,arguments);};}
/* 11 ปืนพกงูเห่า: the คำสั่งเสีย is off only for the Avatar that its wearer destroyed in that fight — one that lived on keeps it */
{const _af=xAfterFight;xAfterFight=async function(a,p,t,o){const r=await _af.apply(this,arguments);try{for(const u of [a,t])if(u&&u.b11NoLast===G.turnNo&&findUnit(u.uid))delete u.b11NoLast;}catch(e){}return r;};}
NOTICES.unshift({id:"2569-10-23t",title:"อัปเดต 23 ต.ค. 2569 (รอบ 20) — ตรวจการ์ด BT09–BT11 ชุด A",groups:[
  ["แก้บั๊กการ์ด",["ลุกซุเรีย โปรดิวเซอร์ปีศาจ: ใช้จากมือตอนมีโอตะใบเดียว เกมไม่ค้างแล้ว",
    "หอสมุดจอมเวทย์ / จอมเวทย์ อะปัด: ใช้ คาถา เพิ่มได้เฉพาะเทิร์นนั้น ไม่สะสมข้ามเทิร์น",
    "ผู้มาเยือน: สวมใส่ให้ตัวที่เรียกมา (ไม่ลงนรกซ้ำ) · ถ้าการ์ดนี้ถูกนำออกจากสนาม ตัวที่สวมใส่ลงนรก · ต้องมีเอเลี่ยนใบอื่นบนมือให้ทิ้ง",
    "การอัญเชิญจากการสอดแนม จำได้ว่าการ์ดใบไหนเรียก (ราชาสิ่งปฏิกูล ที่ถูก สิ่งปฏิกูลมีชีวิต เรียก ทำงานแล้ว)",
    "ด่านตรวจเข้าเมือง / ตัวอะไรสักอย่างที่เป็นมิตรฯ / วินดิโก้: นับและห้ามการอัญเชิญด้วยความสามารถการ์ดด้วย",
    "K-BO: ความสามารถเนรเทศได้เฉพาะ K-BO ที่ลงด้วยความสามารถจากมือ · ส่งอาวุธลงนรก (ไม่ใช่ทำลาย) · เพมมุ/สไปรท์ โจมตี Avatar: อีกฝ่ายใช้ React ความสามารถ Avatar และการกันถูกทำลายไม่ได้จนจบการต่อสู้",
    "คราเค่น: Avatar ที่ถูกส่งไป Magic Zone ได้ความสามารถ ทิ้ง 2 ใบ อัญเชิญตัวเองกลับ",
    "ขวัญตา เรื่องราว ครุฑเจ้าเวหา: ใช้ React Skill ชื่อที่ยังไม่ได้ใช้ เพิ่มได้อีก 1 ใบ",
    "อาวุธของเพมมุ: ควบคุมได้ทีละ 1 ใบ",
    "มิสทรอม่า: ทำลาย Land ตามปกติ (การป้องกันของ Land มีผล)",
    "ปืนพกงูเห่า: ปิดคำสั่งเสียเฉพาะตัวที่ถูกทำลายในการต่อสู้นั้น"]]]});

/* ==== v270: BT09–BT11 audit, group B ==== */
/* (v275) ACT_SEQ: one number per player action — summons or kills inside one action count once where a card says "ครั้ง" */
let ACT_SEQ=0;
function sumActs(p){const P=G.players[p],A=P.sumA;return A&&A.t===G.turnNo?A.n:0;}
/* AFTER: work that must wait (a choice, a draw) after a move that happens at once — run when the action is over */
const AFTER=[];let AFTER_ON=false;
async function afterRun(){if(AFTER_ON)return;AFTER_ON=true;try{while(AFTER.length&&G&&!G.over){const f=AFTER.shift();try{await f();}catch(e){console.warn(e);}}}finally{AFTER_ON=false;}}
{const _t=runTriggers;runTriggers=async function(){const r=await _t.apply(this,arguments);await afterRun();return r;};}
{const _f=abFire;abFire=async function(){const r=await _f.apply(this,arguments);await afterRun();return r;};}
{const _c=castMagicCore;castMagicCore=async function(){const r=await _c.apply(this,arguments);await afterRun();return r;};}
{const _l=checkLink;checkLink=async function(){const r=await _l.apply(this,arguments);await afterRun();return r;};}
/* leaving the field in other ways than destruction (back to hand, banished, sent to Hell / Deck, taken) */
function leftWatch(name,getU){const _f=window[name];if(typeof _f!=="function")return;window[name]=function(){const u=getU(arguments),f=u&&findUnit(u.uid);const r=_f.apply(this,arguments);
  try{if(f&&!G.players[f.p].field.includes(f.u))onLeft(f.p,f.u,name);}catch(e){}return r;};}
function onLeft(p,u,how){
  /* 13 รัททาทุย นินจา: "ถูกนำออกจากสนาม" — not only destroyed */
  if(how!=="destroy"&&G.players[p].hand.some(i=>i.print==="BT09-016")&&XC["BT09-016"]&&XC["BT09-016"].handAllyDied)
    AFTER.push(async()=>{for(const i of G.players[p].hand.filter(x=>x.print==="BT09-016"))if(!G.over)await XC["BT09-016"].handAllyDied(p,i,u,"ถูกนำออกจากสนาม");});
  /* 12 นักท่องเรื่องราว ขวัญตา: banished from the Avatar Zone — draw 1 */
  if(how==="banishUnit"&&u.print==="BT09-042"&&!noAbil(u))AFTER.push(async()=>{await drawCards(p,1,"ขวัญตา (ถูกเนรเทศ)");});}
leftWatch("bounceUnit",a=>findUnit(a[0])&&findUnit(a[0]).u);leftWatch("banishUnit",a=>a[0]);leftWatch("sendToHellFrom",a=>findUnit(a[0])&&findUnit(a[0]).u);
leftWatch("takeControl",a=>a[1]);leftWatch("sacrifice",a=>a[1]);for(const n of ["toDeckTop","toDeckBottom","toDeckShuffle"])leftWatch(n,a=>a[0]);
bounceUnit=window.bounceUnit;banishUnit=window.banishUnit;sendToHellFrom=window.sendToHellFrom;takeControl=window.takeControl;sacrifice=window.sacrifice;toDeckTop=window.toDeckTop;toDeckBottom=window.toDeckBottom;toDeckShuffle=window.toDeckShuffle;
/* 16 ตัวอะไรสักอย่างที่คล้ายกระรอกฯ: a real สั่งใช้ from the hand after a blue เอเลี่ยน Cost 5+ came this turn (once a turn) */
{const _s=xSummoned;xSummoned=async function(p,u){if(G&&G.players&&u&&isCol(u,"ฟ้า")&&hasSym(u,"เอเลี่ยน")&&(C(u).cost||0)>=5)G.players[p].blueAlien5=G.turnNo;return _s.apply(this,arguments);};}
ABILS.push({print:"BT10-016",zone:"hand",label:"สั่งใช้ (จากมือ): อัญเชิญใบนี้",why:p=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":G.players[p].blueAlien5!==G.turnNo?"ต้องอัญเชิญ Avatar เอเลี่ยน สีฟ้า Cost 5 ขึ้นไปในเทิร์นนี้ก่อน":usedNow(G.players[p],"squir")?"ใช้ไปแล้วในเทิร์นนี้":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  run:async(p,x)=>{once(G.players[p],"squir");return await summonFree(p,x,"hand",{by:"BT10-016"});},bot:()=>true});
/* 17 โวลุสปา: usable from Hell only if this very card went there by ธรณีสูบ this turn */
{const _m=mill;mill=async function(p){const r=await _m.apply(this,arguments);try{const P=G.players[p];if(!P.milledU||P.milledU.t!==G.turnNo)P.milledU={t:G.turnNo,ids:[]};for(const c of r||[])P.milledU.ids.push(c.uid);}catch(e){}return r;};}
{const ab=ABILS.find(a=>a.print==="BT10-067"&&a.zone==="hell");if(ab){const _w=ab.why;ab.why=function(p,x){const w=_w.apply(this,arguments);if(w)return w;const M=G.players[p].milledU;return !(M&&M.t===G.turnNo&&x&&M.ids.includes(x.uid))?"ใบนี้ต้องลงนรกด้วย ธรณีสูบ ในเทิร์นนี้":null;};}}
/* 18 หอสมุดจอมเวทย์: with a จอมเวทย์ on its side, the other side's card abilities cannot pick it */
{const _f=foeFieldCards;foeFieldCards=function(p){const r=_f.apply(this,arguments);try{const q=opp(p);if(G.players[q].field.some(isMage))return r.filter(k=>k.print!=="BT10-072");}catch(e){}return r;};}
/* 19 จอมเวทย์ โกลเด้น: "สามารถทำลายการ์ดใบนี้แทน" — a switch on the card says whether it steps in (on by default) */
{const _g=goldenSave;goldenSave=function(u){try{const f=u&&findUnit(u.uid);if(f&&G.players[f.p].field.filter(g=>g.print==="BT10-025").every(g=>g.goldOff))return false;}catch(e){}return _g.apply(this,arguments);};}
ABILS.push({print:"BT10-025",zone:"field",label:"ตั้งค่า โกลเด้น: รับแทน จอมเวทย์ ใบอื่น (เปิด/ปิด)",why:(p,u)=>null,run:async(p,u)=>{u.goldOff=!u.goldOff;log(`จอมเวทย์ โกลเด้น: รับแทน${u.goldOff?"ปิด":"เปิด"}`,xcls(p));render();return true;},bot:()=>false,free:true});
/* 21 หนึ่งเดียวเพื่อทุกอย่าง: the player chooses the new wearer (it moves at once to the strongest, then may be moved to another) */
function oneForAllWatch(m,p,from){if(!m||!G||!G.players)return;const f=findUnit(m.b11Host||"");const cur=G.players[p].field.find(x=>x.mods.includes(m));
  if(!cur||(G.players[p].field.length<2)||(!NET.on&&p===AI))return;
  AFTER.push(async()=>{const now=G.players[p].field.find(x=>x.mods.includes(m));if(!now)return;const t=await pickOwn(p,x=>x!==now||true,"หนึ่งเดียวเพื่อทุกอย่าง: เลือก Avatar ที่จะสวมใส่การ์ดใบนี้",{kind:"buff"});
    if(t&&t!==now&&findUnit(t.uid)){now.mods=now.mods.filter(x=>x!==m);t.mods.push(m);m.b11Host=t.uid;log(`หนึ่งเดียวเพื่อทุกอย่าง ย้ายไปสวมใส่ ${nm(t)}`,xcls(p));render();}});}
{const _h=toHell;toHell=function(p,inst){const was=inst&&inst.print==="BT11-068"?inst.b11Host:null;const r=_h.apply(this,arguments);try{if(was&&inst.b11Host!==was)oneForAllWatch(inst,p);}catch(e){}return r;};}
{const _l=leaveField;leaveField=function(u){const keep=(u&&u.mods||[]).filter(m=>m.print==="BT11-068"),f=u&&findUnit(u.uid);const r=_l.apply(this,arguments);try{if(f)for(const m of keep)oneForAllWatch(m,f.p);}catch(e){}return r;};}
/* 22 ออส่วนบอย: the other side cannot attack LIFE either while กิมมิคแมน stands */
{const _a=attackCheck;attackCheck=function(p,aUid,target){if(target==="life"&&G&&G.players){const O=G.players[opp(p)];if(O.field.some(x=>x.print==="BT11-008"&&x.linked&&!noAbil(x))&&O.field.some(y=>hasName(y,"กิมมิคแมน")))return "ออส่วนบอย: ต้องเลือก กิมมิคแมน เป็นเป้าหมาย";if(O.field.some(x=>x.print==="BT10-026"&&x.linked&&!noAbil(x)))return "จอมเวทย์ เดสสึหวา: ต้องเลือก เดสสึหวา เป็นเป้าหมาย";}return _a.apply(this,arguments);};}
/* 23 บ่าวจุ้ย: cannot wear two อาวุธนคร of one name */
{const _x=xModAllowed;xModAllowed=function(inst,u){if(u&&u.print==="BT11-004"&&inst&&b11Wpn(inst)&&(u.mods||[]).some(m=>m.uid!==inst.uid&&C(m).name===C(inst).name))return false;return _x.apply(this,arguments);};}
/* 24 ไม้กวาดปีกปักษา: every face-up card on the other side's Magic Zone (worn cards of any kind too); the draw is a choice */
if(XM["BT09-051"])XM["BT09-051"].run=async p=>{const o=opp(p),O=G.players[o];const list=[...O.field.flatMap(u=>u.mods.slice()),...mzOf(o).filter(e=>!e.faceDown)];let n=0;
  for(const x of list){if(mzOf(o).includes(x))mzToHell(o,x,"ไม้กวาดปีกปักษา");else await destroyFieldCard(x,"ไม้กวาดปีกปักษา");if(!mzOf(o).includes(x)&&!O.field.some(u=>u.mods.includes(x)))n++;}
  log(`ไม้กวาดปีกปักษา: ทำลาย ${n} ใบ`,xcls(p));const d=Math.floor(n/2);if(d&&await xYes(p,{print:"BT09-051",uid:"broom"},"ไม้กวาดปีกปักษา",`จั่วการ์ด ${d} ใบไหม?`,()=>true))await drawCards(p,d,"ไม้กวาดปีกปักษา");render();};
NOTICES.unshift({id:"2569-10-23u",title:"อัปเดต 23 ต.ค. 2569 (รอบ 21) — ตรวจการ์ด BT09–BT11 ชุด B",groups:[
  ["แก้บั๊กการ์ด",["นักท่องเรื่องราว ขวัญตา: ถูกเนรเทศจาก Avatar Zone ด้วยการ์ดใดก็จั่ว 1 ใบ",
    "รัททาทุย นินจา: ทำงานเมื่อ รัททาทุย/นินจา ถูกนำออกจากสนามทุกแบบ (เด้ง เนรเทศ ยึด ลง Deck) ไม่ใช่แค่ถูกทำลาย",
    "ลาพิเน่ โพลีกอน: ไม่จำกัดเทิร์นละครั้งแล้ว (การ์ดไม่ได้เขียน)",
    "ท้าวเวสสุวรรณ: เช็ค \"ถูกทำลายโดยการ์ดฝ่ายตรงข้าม\" ถูกต้อง (รวมแพ้การต่อสู้ทุกเทิร์น) · การทำลายหลังลงสนามกดข้ามได้",
    "ตัวอะไรสักอย่างที่คล้ายกระรอกฯ: มีปุ่มสั่งใช้จากมือ ใช้ได้ทั้งเทิร์นหลังอัญเชิญเอเลี่ยนฟ้า Cost 5+ (เทิร์นละครั้ง)",
    "ศาสตราวุธศักดิ์สิทธิ์ โวลุสปา: ใช้จากนรกได้เฉพาะเมื่อใบนี้ลงนรกด้วยธรณีสูบในเทิร์นนี้",
    "หอสมุดจอมเวทย์: มีจอมเวทย์อยู่ ฝ่ายตรงข้ามเลือกเป็นเป้าความสามารถการ์ดไม่ได้",
    "จอมเวทย์ โกลเด้น: มีปุ่มตั้งค่า เปิด/ปิด การรับแทน (ค่าเริ่มต้นเปิด)",
    "มะม่วงดราชิลด์ (4 ใบ): เลือกได้เฉพาะ Avatar มะม่วง",
    "หนึ่งเดียวเพื่อทุกอย่าง: ผู้เล่นเลือกเองว่าจะย้ายไปสวมใส่ตัวไหน",
    "ออส่วนบอย: ฝ่ายตรงข้ามโจมตี LIFE ไม่ได้ด้วย ต้องโจมตีกิมมิคแมน",
    "มือปืนนคร บ่าวจุ้ย: สวมอาวุธนครชื่อซ้ำไม่ได้",
    "ไม้กวาดปีกปักษา: ทำลายการ์ดที่สวมใส่ทุกแบบ (รวม Avatar ที่ถูกสวม) · การจั่วเลือกได้",
    "ลูเซเน่ โพลีกอน: เลือก Magic ในนรกได้ทุกประเภท นับเป็นการใช้ Magic ประเภทนั้น"]]]});

/* ==== v271: BT09–BT11 audit, group C ==== */
/* 27 พระไตรปิฎก: the win is checked in our Draw Phase (it was the start of the Main Phase) */
if(XC["BT11-056"])delete XC["BT11-056"].mz_mstart;
{const _s=startTurn;startTurn=async function(){try{if(G&&G.players&&!G.over){const p=G.active,P=G.players[p];
  if(mzOf(p).filter(x=>x.print==="BT11-056").length>=3&&P.field.some(b11Tang)&&P.field.some(b11Wu)&&P.field.some(b11Pig)&&P.field.some(b11Sand)){endGame(p,"พระไตรปิฎก 3 ใบ + พระถังซัมจั๋ง ซุนหงอคง ตือโป๊ยก่าย ซัวเจ๋ง (Draw Phase)");return;}}}catch(e){}
  return _s.apply(this,arguments);};}
/* 30 แบงค์ Miner (8 แบงค์ names in Hell): no Magic Card touches it — ours as well */
const minerOn=u=>{try{const f=u&&findUnit(u.uid);return !!f&&u.print==="BT10-038"&&!noAbil(u)&&bankNames(f.p)>=8;}catch(e){return false;}};
{const _t=canTarget;canTarget=function(u,by){if(u&&G&&G.xsrc&&G.xsrc.kind==="magic"&&minerOn(u))return false;return _t.apply(this,arguments);};}
{const _b=xBuff;xBuff=async function(u){if(u&&G&&G.xsrc&&G.xsrc.kind==="magic"&&minerOn(u)){log(`${nm(u)} ไม่รับผล Magic Card`,"sys");return;}return _b.apply(this,arguments);};}
/* 30 ดวงจันทร์วันเพ็ญ: every Avatar with "ค่ายบางระจัน" in its text — on both sides — gets +1 (the other side's ones too) */
X_POW.push((u,owner)=>{try{if(!hasCampText(u))return null;const n=(G.players[opp(owner)].cons||[]).filter(k=>k.print==="BT10-073").length;return n?["ดวงจันทร์วันเพ็ญ (ฝ่ายตรงข้าม)",n]:null;}catch(e){return null;}});
/* 31 bots that never used these */
{const set=(pr,zone,f)=>{const a=ABILS.find(x=>x.print===pr&&(!zone||x.zone===zone));if(a)a.bot=f;};
  set("BT09-003","hell",p=>G.players[p].field.some(u=>!u.tapped)&&G.players[opp(p)].field.length>0);
  set("BT09-072","cons",p=>G.players[p].hand.some(i=>keepValue(i,p)<1));
  set("BT10-002","field",p=>G.players[p].hand.length<=1);
  set("BT10-009","hand",()=>true);
  set("BT10-050","field",p=>G.players[p].field.some(u=>(C(u).cost||0)-power(u,p)>=2));
  if(XM["BT10-056"])XM["BT10-056"].bot=p=>G.players[p].hand.length>=4;
  if(XM["BT10-064"])XM["BT10-064"].bot=p=>G.players[opp(p)].field.some(u=>u.tapped);}
NOTICES.unshift({id:"2569-10-23v",title:"อัปเดต 23 ต.ค. 2569 (รอบ 22) — ตรวจการ์ด BT09–BT11 ชุด C",groups:[
  ["แก้บั๊กการ์ด",["พระไตรปิฎก: เช็คชนะใน Draw Phase ตามการ์ด",
    "โทรจัน / ครีปเปอร์: ผลที่เป็น \"สามารถ\" กดข้ามได้ · นักรบทองแห่งภาคีมะม่วง: เลือกได้ว่าจะตื่น / POWER +2 / ทั้งคู่",
    "เบเซอร์ โหมด เฟเธอร์: เสียความสามารถแล้วไม่ได้ +5 · กิมมิคแมน: สอดแนมไม่ได้เมื่อโดน Overdose",
    "ซีเกิร์ด: Deck เหลือ 9 ใบใช้จากนรกได้ · Ah-ah, ah!: Deck เหลือ 5 ใบใช้ได้ · พี่โปจิ: ต้องเนรเทศได้จริงถึงอัญเชิญ",
    "พระอิศวร วีลแชร์: ลด POWER เท่ากับ POWER จริงของตัวเอง · เตียวคับ 2 ใบไม่บังกันเอง · ราชาสิ่งปฏิกูล เลือกตัวเองได้",
    "แบงค์ Miner (8 ชื่อ): ไม่รับผล Magic ทั้งของเราและฝ่ายตรงข้าม · ดวงจันทร์วันเพ็ญ: +1 ให้ Avatar ค่ายบางระจัน ทั้ง 2 ฝ่าย"]],
  ["บอท",["บอทใช้ความสามารถเหล่านี้แล้ว: นางฟ้าลูกซอง โพเดียมฯ พระอิศวร นักเต้น K-BO (จากมือ) ชิบาตะ โบตัน ชีวิตที่พอดี วิชานินจา ผนึกเงา"]]]});

/* ==== v272 ==== */
/* พี่หน่วง พิธีกรผมสวย: when it leaves the field (any way), every Avatar it took to our Magic Zone goes back to its owner's hand */
function nongBack(p,u){if(!G||!G.players||!u)return;const Z=mzOf(p).filter(e=>e.by023===u.uid);for(const e of Z){leaveMZ(p,e);const o=e.owner!=null?e.owner:opp(p);G.players[o].hand.push({uid:e.uid,print:e.print});log(`พี่หน่วง พิธีกรผมสวย ออกจากสนาม — ${C(e).name} กลับขึ้นมือ${PN(o)}`,"sys");}if(Z.length)render();}
{const _o=onLeft;onLeft=function(p,u,how){try{if(u&&u.print==="BT07-023")nongBack(p,u);}catch(e){}return _o.apply(this,arguments);};}
{const _d=xDestroyed;xDestroyed=async function(p,u){try{if(u&&u.print==="BT07-023")nongBack(p,u);}catch(e){}return _d.apply(this,arguments);};}
if(XC["BT07-023"])delete XC["BT07-023"].last;
NOTICES.unshift({id:"2569-10-23w",title:"อัปเดต 23 ต.ค. 2569 (รอบ 23)",groups:[
  ["แก้บั๊กการ์ด",["พี่หน่วง พิธีกรผมสวย: ออกจากสนามด้วยวิธีใดก็ตาม Avatar ที่พี่หน่วงยึดมาไว้ใน Magic Zone กลับขึ้นมือเจ้าของเดิมทั้งหมด",
    "ซีเกิร์ด และความสามารถที่ใช้จากนรก / Magic Zone / Land: บนมือถือ ปุ่มสั่งใช้ล้นออกนอกจอทางซ้าย กดไม่ได้ — แก้ให้อยู่ในกรอบแล้ว"]]]});

/* ==== v273: audit round 2 — group A ==== */
/* 1 the AFTER queue: emptied when a new game starts; a task that hangs no longer blocks the rest (3 s) */
{const _n=newGame;newGame=function(){AFTER.length=0;AFTER_ON=false;return _n.apply(this,arguments);};}
afterRun=async function(){if(AFTER_ON)return;AFTER_ON=true;const g=G;try{while(AFTER.length&&G===g&&G&&!G.over){const f=AFTER.shift();try{await f();}catch(e){console.warn(e);}}}finally{AFTER_ON=false;if(G&&G.over)AFTER.length=0;}};
/* 4 หอสมุดจอมเวทย์: no card ability of the other side picks it while a จอมเวทย์ stands with it */
{const _f=fieldCards;fieldCards=function(){const r=_f.apply(this,arguments);try{if(!G||!G.players)return r;const act=G.xsrc?G.xsrc.p:G.active;
  return r.filter(k=>{if(k.print!=="BT10-072")return true;const q=[0,1].find(i=>(G.players[i].cons||[]).includes(k));return q==null||q===act||!G.players[q].field.some(isMage);});}catch(e){return r;}};}
/* 5 ผู้พิทักษ์แห่งภาคีมะม่วง: our ต้นมะม่วง on the Magic Zone are not sent away by the other side's card abilities in any way */
{const _m=mzToHell;mzToHell=function(q,e,why){try{const act=G.xsrc?G.xsrc.p:G.active;if(e&&hasName(e,"ต้นมะม่วง")&&mzOf(q).includes(e)&&mzOf(q).some(y=>y.print==="BT10-042")&&act!==q&&!/^(แพ้การต่อสู้|เสมอ)$/.test(why||"")){log(`ผู้พิทักษ์แห่งภาคีมะม่วง: ${C(e).name} ไม่ถูกทำลาย`,"sys");return false;}}catch(x){}return _m.apply(this,arguments);};}
/* 6 ดินแดนยุติธรรม and 7 Skill : Second Energy: "ไม่ถูกนำออกจากสนาม" — bounce, banish, send to Hell / Deck and take control by the other
   side's card are stopped too (not only destruction). Second Energy is asked once the action is over; "no" lets the move happen then. */
const seOK=(q,u)=>{try{const Q=G.players[q],act=G.xsrc?G.xsrc.p:G.active;return isStory(u)&&act!==q&&!Q.used.React&&Q.noReact!==G.turnNo&&Q.hand.some(i=>i.print==="BT09-060");}catch(e){return false;}};
function leaveGuard(name,getU){const _f=window[name];if(typeof _f!=="function")return;window[name]=function(){const a=arguments,u=getU(a),f=u&&findUnit(u.uid);
  if(f&&G&&!G.over){const act=G.xsrc?G.xsrc.p:G.active;
    if(act!==f.p&&pemmuShield(f.p,f.u,""))return name==="takeControl"?false:null;
    if(seOK(f.p,f.u)){const q=f.p,unit=f.u,self=this;AFTER.push(async()=>{const Q=G.players[q],i=Q.hand.find(x=>x.print==="BT09-060");
        if(i&&findUnit(unit.uid)&&!Q.used.React&&await xYes(q,i,`${nm(unit)} กำลังจะออกจากสนาม`,"ใช้ Skill : Second Energy ป้องกันไหม?",()=>true)&&!(await reactCancel(q,i))){
          Q.used.React=true;takeFromHand(q,i.uid);toHell(q,i);log(`${PN(q)}ใช้ Skill : Second Energy — ${nm(unit)} ไม่ออกจากสนาม`,xcls(q));try{skillNote(q,{print:"BT09-060"});}catch(e){}if(magicsInHell(q)>=8){const o=opp(q),c=await pickFrom(o,G.players[o].hell.slice(),"Second Energy: เลือกการ์ดในนรกของตัวเองที่จะเนรเทศ");if(c)banishFromHell(o,c);}render();return;}
        if(findUnit(unit.uid))_f.apply(self,a);render();});return name==="takeControl"?false:null;}}
  return _f.apply(this,a);};}
leaveGuard("bounceUnit",a=>findUnit(a[0])&&findUnit(a[0]).u);leaveGuard("banishUnit",a=>a[0]);leaveGuard("sendToHellFrom",a=>findUnit(a[0])&&findUnit(a[0]).u);
leaveGuard("takeControl",a=>a[1]);for(const n of ["toDeckTop","toDeckBottom","toDeckShuffle"])leaveGuard(n,a=>a[0]);
bounceUnit=window.bounceUnit;banishUnit=window.banishUnit;sendToHellFrom=window.sendToHellFrom;takeControl=window.takeControl;toDeckTop=window.toDeckTop;toDeckBottom=window.toDeckBottom;toDeckShuffle=window.toDeckShuffle;
/* 8 ออส่วนบอย: the target lock works while in Link */
if(XC["BT11-008"]){const X=XC["BT11-008"],_g=X.guard,_u=X.untargetable;if(_g)X.guard=function(t,o,a,p,x){return x&&x.linked?_g.apply(this,arguments):null;};if(_u)X.untargetable=function(t){return t&&t.linked?_u.apply(this,arguments):null;};}
/* 9 a borrowed / taken Avatar sent to Hell by sacrifice (แอชลีย์ End Phase, ระเบิดความเกลียดชัง) goes to its owner's Hell */
let SAC_TO=null;
{const _h=toHell;toHell=function(p,inst){if(SAC_TO&&inst&&inst.uid===SAC_TO.uid)p=SAC_TO.to;return _h.call(this,p,inst);};}
{const _s=sacrifice;sacrifice=function(p,x){const own=x&&x.ownerP!=null&&x.ownerP!==p?x.ownerP:null;if(own==null)return _s.apply(this,arguments);SAC_TO={uid:x.uid,to:own};try{return _s.apply(this,arguments);}finally{SAC_TO=null;}};}
/* 11 Overdose (ชาโค่ล): scouting by any Avatar's ability is stopped (the BT11 ones did not say whose it was); the virus ธรณีสูบ both sides
   stops whole when ours cannot be done */
const AVSRC=[];
{const _r=resolveIncarnate;resolveIncarnate=async function(p,u){AVSRC.push(u&&u.print);try{return await _r.apply(this,arguments);}finally{AVSRC.pop();}};}
{const _x=xAtk;xAtk=async function(p,a){AVSRC.push(a&&a.print);try{return await _x.apply(this,arguments);}finally{AVSRC.pop();}};}
{const _f=abFire;abFire=async function(p,obj){const av=obj&&findUnit(obj.uid)&&CARDS[obj.print]&&CARDS[obj.print].type==="Avatar";if(av)AVSRC.push(obj.print);try{return await _f.apply(this,arguments);}finally{if(av)AVSRC.pop();}};}
{const _s=scoutX;scoutX=async function(p,n,o){if(o&&!o.src&&AVSRC.length&&AVSRC[AVSRC.length-1])o=Object.assign({},o,{src:AVSRC[AVSRC.length-1]});return _s.call(this,p,n,o);};}
{const _m=b11MillBoth;b11MillBoth=async function(p,n,src){if(src&&scoutBlocked(p,src)){log("ธรณีสูบไม่ได้ (Overdose) — ความสามารถนี้ไม่ทำงาน","sys");return 0;}return _m.apply(this,arguments);};}
/* 12 K-BO: in that fight the other side cannot save its Avatars from destruction in any way */
{const _s=xSave;xSave=async function(f){if(G&&G.kboFight&&f&&f.p!==G.kboFight.p)return false;return _s.apply(this,arguments);};}
/* 13 summon limits also for a summon from the Magic Zone (คราเค่น …) */
function sumBlockWhy(p,inst,opt){const P=G.players[p];if(!inst||!C(inst))return null;
  if(G.lands.some(l=>l.print==="BT09-069")&&sumActs(p)>=2)return "ด่านตรวจเข้าเมือง: อัญเชิญได้ 2 ครั้งต่อเทิร์น";
  if(P.onlyBlueAlien&&C(inst).type!=="Token"&&!(hasSym(inst,"เอเลี่ยน")&&isCol(inst,"ฟ้า")))return "เกมนี้อัญเชิญได้แค่ Avatar เอเลี่ยน สีฟ้า (ตัวอะไรสักอย่าง)";
  if(inst.print==="BT09-032"&&!(opt&&opt.by==="BT09-032"))return "วินดิโก้ อัญเชิญได้จากความสามารถของตัวเองเท่านั้น";return null;}
{const _m=mzSummon;mzSummon=async function(p,e,o){const w=G&&G.players&&sumBlockWhy(p,e,o);if(w){log(`${w} — อัญเชิญ ${C(e).name} ไม่ได้`,"sys");render();return null;}return _m.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-23x",title:"อัปเดต 23 ต.ค. 2569 (รอบ 24) — ตรวจการ์ดรอบ 2 ชุด A",groups:[
  ["แก้บั๊ก",["คุณเค้นท์: ตี LIFE แล้วใช้ความสามารถไม่ได้ (ตี LIFE ไม่นับเป็นการต่อสู้)",
    "คุณจิระ: บอทนับพลังที่ได้ตอนโจมตีแล้ว — พลังเหลือ 0 ก็ยังตี LIFE",
    "ซีเกิร์ด (จากนรก): ไม่จำกัดจำนวน Deck ตามการ์ด (ธรณีสูบจน Deck หมดก็แพ้ตามกติกา)",
    "Land: ใช้ สั่งใช้ ได้ทั้ง 2 ฝ่ายเมื่อตรงเงื่อนไข · ความสามารถต่อเนื่องของ Land มีผลกับทั้ง 2 ฝ่าย (มะม่วงดราชิลด์ ดินแดนยุติธรรม เมืองลกเอี๋ยง พิภพรัททาทุย โรงเรียนเวทย์มนต์ โรงเรียนฝึกหน่วยรบ)",
    "หอสมุดจอมเวทย์: ความสามารถการ์ดฝ่ายตรงข้ามเลือกไม่ได้ทุกทาง",
    "ผู้พิทักษ์แห่งภาคีมะม่วง: ต้นมะม่วงบน Magic Zone ไม่ถูกการ์ดฝ่ายตรงข้ามส่งลงนรกทุกทาง",
    "ดินแดนยุติธรรม / Skill : Second Energy: กันการถูกนำออกจากสนามทุกแบบ (เด้ง เนรเทศ ลงนรก ลง Deck ยึด) ไม่ใช่แค่ถูกทำลาย",
    "ออส่วนบอย: ล็อกเป้าเฉพาะตอนลิงก์ · เดสสึหวา (ลิงก์): ตี LIFE ไม่ได้",
    "Avatar ที่ยืม/ยึดมา ลงนรกของเจ้าของ (แอชลีย์ ระเบิดความเกลียดชัง)",
    "อัญเชิญจากการสอดแนมตอน Avatar Zone เต็ม: การ์ดไม่เข้ามือแล้ว",
    "Overdose: ห้ามการสอดแนมด้วยความสามารถ Avatar ทุกใบ · ไวรัสธรณีสูบไม่ได้ก็ไม่ทำงานทั้งหมด",
    "K-BO: ในการต่อสู้นั้น อีกฝ่ายกันการถูกทำลายไม่ได้ทุกแบบ",
    "คราเค่น: อัญเชิญกลับจาก Magic Zone ตามข้อจำกัดการอัญเชิญ (ด่านตรวจ ฯลฯ)"]]]});

/* ==== v274: audit round 2 — group B ==== */
/* 14 an Avatar destroyed in a fight keeps the POWER it fought with (ดาบมารไร้พ่าย, ปืนพกรุ่น 19, เนฟิล read it after it is gone) */
{const _d=destroyUnits;destroyUnits=async function(uids,why){try{if(/^(แพ้การต่อสู้|เสมอ)$/.test(why||""))for(const id of uids||[]){const f=findUnit(id);if(f)f.u.deathPow=power(f.u,f.p);}}catch(e){}return _d.apply(this,arguments);};}
{const _p=power;power=function(u){if(u&&u.deathPow!=null&&G&&G.players&&!findUnit(u.uid))return u.deathPow;return _p.apply(this,arguments);};}
/* 15 ปืนพกงูเห่า: the คำสั่งเสีย of the older cards (written straight into the trigger list) are stopped too */
const OLD_LAST=new Set(["lastwords","sunjian","parasite","SD09-006","SD09-010","BT01-012","BT01-013","BT02-013"]);
{const _d=destroyUnit;destroyUnit=function(uid){const f=findUnit(uid),n0=(G&&G.trig||[]).length;const r=_d.apply(this,arguments);
  try{if(f&&f.u.b11NoLast===G.turnNo&&G.trig&&G.trig.length>n0){const cut=G.trig.slice(n0).filter(t=>OLD_LAST.has(t.kind));if(cut.length){G.trig=G.trig.filter((t,i)=>i<n0||!OLD_LAST.has(t.kind));log(`${nm(f.u)}: คำสั่งเสียไม่ทำงาน (ปืนพกงูเห่า)`,"sys");}}}catch(e){}return r;};}
/* 16 เซอร์นัท (both) wearing ไอ้นัท - คนใจเด็ด gets "ไม่ถูกเปลี่ยนการควบคุม" */
{const _c=cantSteal;cantSteal=function(u){if(u&&(prn(u)==="BT11-003"||prn(u)==="BT08-010")&&(u.mods||[]).some(m=>m.print==="BT04-003")&&!xStealBy&&!noAbil(u))return true;return _c.apply(this,arguments);};}
/* 17 ผนึกเงา: the Avatar cannot change state at all this turn — no โล่มนุษย์ / สามัคคี, and nothing wakes or taps it */
{const _r=render;render=function(){try{if(G&&G.players)for(const Q of G.players)for(const u of Q.field)if(u.stateLock===G.turnNo&&u.lockTapped!=null&&!!u.tapped!==u.lockTapped)u.tapped=u.lockTapped;}catch(e){}return _r.apply(this,arguments);};}
{const _k=hasKW;hasKW=function(u,k){if(u&&u.stateLock===G.turnNo&&(k==="โล่มนุษย์"||k==="สามัคคี"||k==="แทงหลัง"))return false;
  if(u&&k==="โล่มนุษย์"&&!xKWOff(u,k)){try{const f=findUnit(u.uid);if(f&&hasCampText(u)&&(G.players[opp(f.p)].cons||[]).some(x=>x.print==="BT10-073"))return true;}catch(e){}}
  return _k.apply(this,arguments);};}
/* 18 พระพิฆเนศ: cancels Avatar abilities and Magic (React Magic too) — not Construct / Land abilities */
{const _g=ganeshaCancel;ganeshaCancel=async function(p,card,kind){if(kind!=="Magic"&&kind!=="React"&&!(card&&CARDS[card.print]&&CARDS[card.print].type==="Avatar"))return false;return _g.apply(this,arguments);};}
{const _u=useReact;useReact=async function(p,inst){const P=G.players[p];if(inst&&P.hand.includes(inst)&&!P.used.React&&C(inst).type==="Magic"&&await ganeshaCancel(p,inst,"React")){P.used.React=true;takeFromHand(p,inst.uid);toHell(p,inst);log(`${C(inst).name} ถูกยกเลิก (พระพิฆเนศ)`,"sys");render();return true;}return _u.apply(this,arguments);};}
/* 20 ครุฑเจ้าเวหา: the extra React "Skill" also for Skill : Second Energy and for a React played from the hand in our turn */
{const X=XR["BT09-060"];if(X&&X.save){const _s=X.save;X.save=async function(q){const Q=G.players[q];let extra=false;if(Q.used.React&&krutOn(q)&&!skillUsed(q,{print:"BT09-060"})){extra=true;Q.used.React=false;}
  let r;try{r=await _s.apply(this,arguments);}finally{if(extra){if(Q.used.React)Q.krutT=G.turnNo;Q.used.React=true;}}if(r)skillNote(q,{print:"BT09-060"});return r;};}}
{const _w=reactWhy;reactWhy=function(p,inst){const P=G.players[p];if(P.used.React&&inst&&hasName(inst,"Skill")&&krutOn(p)&&!skillUsed(p,inst)){P.used.React=false;try{return _w.apply(this,arguments);}finally{P.used.React=true;}}return _w.apply(this,arguments);};}
{const _o=seOK;}
/* 21 an ability the other side cancelled is locked for the turn only when it really is once a turn */
{const _f=abFire;abFire=async function(p,obj,ab){const r=await _f.apply(this,arguments);try{if(G&&G.abCx&&obj&&ab){const k=obj.uid+"|"+abIdx(ab);if(G.abCx[k]===G.turnNo&&!/\bonce\(|b11Once\(|usedNow\(|b11Used\(/.test(String(ab.run)+String(ab.why)))delete G.abCx[k];}}catch(e){}return r;};}
/* 22 แบงค์ Miner (8 names): no Magic Card destroys it or is worn by it — ours included */
{const _s=xSave;xSave=async function(f){if(f&&G&&G.xsrc&&G.xsrc.kind==="magic"&&minerOn(f.u)){log(`${nm(f.u)} ไม่รับผล Magic Card`,"sys");return true;}return _s.apply(this,arguments);};}
{const _x=xModAllowed;xModAllowed=function(inst,u){if(u&&minerOn(u)&&inst&&C(inst).type==="Magic")return false;return _x.apply(this,arguments);};}
/* 24 ธรณีสูบ as a cost cannot be paid under Overdose (ซีเกิร์ด, นายนิรยบาล ดาร์กช็อก …): the ability cannot be used */
for(const a of ABILS)if(a&&(a.print==="BT10-029"||a.print==="BT10-027")){const _w=a.why;a.why=function(p){const w=_w.apply(this,arguments);if(w)return w;return scoutBlocked(p,a.print)?"ธรณีสูบไม่ได้ (Overdose)":null;};}
/* 25 หนึ่งเดียวเพื่อทุกอย่าง knows its wearer from the moment it is worn; waiting choices run at turn changes too */
{const _r=render;render=function(){try{if(G&&G.players)for(const Q of G.players)for(const u of Q.field)for(const m of u.mods)if(m.print==="BT11-068")m.b11Host=u.uid;}catch(e){}return _r.apply(this,arguments);};}
{const _s=startTurn;startTurn=async function(){try{await afterRun();}catch(e){}return _s.apply(this,arguments);};}
/* 26 being taken over is not leaving the field; being moved to a Magic Zone is */
{const _o=onLeft;onLeft=function(p,u,how){if(how==="takeControl")return;return _o.apply(this,arguments);};}
let LW_IN=0;
for(const n of ["bounceUnit","banishUnit","sendToHellFrom","takeControl","sacrifice","toDeckTop","toDeckBottom","toDeckShuffle"]){const _f=window[n];if(typeof _f!=="function")continue;window[n]=function(){LW_IN++;try{return _f.apply(this,arguments);}finally{LW_IN--;}};}
bounceUnit=window.bounceUnit;banishUnit=window.banishUnit;sendToHellFrom=window.sendToHellFrom;takeControl=window.takeControl;sacrifice=window.sacrifice;toDeckTop=window.toDeckTop;toDeckBottom=window.toDeckBottom;toDeckShuffle=window.toDeckShuffle;
{const _l=leaveField;leaveField=function(u){const f=u&&findUnit(u.uid);const r=_l.apply(this,arguments);
  try{if(f&&!LW_IN&&!G.players[f.p].field.includes(f.u))AFTER.push(async()=>{if([0,1].some(q=>mzOf(q).some(e=>e.uid===f.u.uid)))onLeft(f.p,f.u,"toMZ");});}catch(e){}return r;};}
NOTICES.unshift({id:"2569-10-23y",title:"อัปเดต 23 ต.ค. 2569 (รอบ 25) — ตรวจการ์ดรอบ 2 ชุด B",groups:[
  ["แก้บั๊กการ์ด",["ดาบมารไร้พ่าย / ปืนพกรุ่น 19 / เนฟิล: ใช้ POWER ตอนต่อสู้ของตัวที่ถูกทำลาย · ดาบมารเลือกตาม POWER ตั้งต้นจริง",
    "ปืนพกงูเห่า: ปิดคำสั่งเสียของการ์ดรุ่นเก่าได้ด้วย",
    "เซอร์นัท: สวมไอ้นัท คนใจเด็ด แล้วไม่ถูกเปลี่ยนการควบคุม",
    "วิชานินจา ผนึกเงา: ตัวที่โดนเปลี่ยนสภาพไม่ได้จริง (ใช้โล่มนุษย์/สามัคคีไม่ได้ ปลุก/ทำให้นอนไม่ได้)",
    "พระพิฆเนศ: ยกเลิกได้เฉพาะความสามารถ Avatar และ Magic (รวม React) — ไม่ยกเลิก Construct / Land",
    "ครุฑเจ้าเวหา: React Skill เพิ่มใช้กับ Second Energy และ React ที่ใช้จากมือได้",
    "ความสามารถที่ไม่ใช่เทิร์นละครั้ง ถูกยกเลิกแล้วกดใหม่ได้ (ซีเกิร์ดจากนรก มาโกะ ฯลฯ)",
    "แบงค์ Miner (8 ชื่อ): Magic ของเราก็ทำลาย/สวมใส่ไม่ได้",
    "ดวงจันทร์วันเพ็ญ: Avatar ค่ายบางระจันฝั่งตรงข้ามได้โล่มนุษย์ด้วย",
    "ซีเกิร์ด / ดาร์กช็อก: โดน Overdose ธรณีสูบไม่ได้ ก็ใช้ความสามารถไม่ได้",
    "หนึ่งเดียวเพื่อทุกอย่าง: ย้ายได้ทุกครั้ง หน้าต่างเลือกไม่ค้างข้ามเทิร์น",
    "รัททาทุย นินจา: ถูกยึดไม่นับว่าออกจากสนาม · ถูกส่งไป Magic Zone นับ"]]]});

/* ==== v275: audit round 2 — group C ==== */
for(const n of ["summon","castMagicCore","abFire","resolveIncarnate","attack","build"]){const _f=window[n];if(typeof _f!=="function")continue;window[n]=function(){ACT_SEQ++;return _f.apply(this,arguments);};}
summon=window.summon;castMagicCore=window.castMagicCore;abFire=window.abFire;resolveIncarnate=window.resolveIncarnate;attack=window.attack;build=window.build;
{const _s=xSummoned;xSummoned=async function(p,u,info){try{const P=G.players[p];if(!P.sumA||P.sumA.t!==G.turnNo)P.sumA={t:G.turnNo,n:0,seq:-1,by:null};
  const by=info&&info.by||null;if(!(by&&P.sumA.seq===ACT_SEQ&&P.sumA.by===by)){P.sumA.n++;P.sumA.seq=ACT_SEQ;P.sumA.by=by;}}catch(e){}return _s.apply(this,arguments);};}
/* 28 มะม่วงดราชิลด์ (3 ต้นมะม่วง): the มะม่วง Avatars on our Magic Zone are not picked by the other side's card abilities either */
{const _f=foeFieldCards;foeFieldCards=function(p){const r=_f.apply(this,arguments);try{const q=opp(p);if(G.lands.some(l=>l.print==="BT11-070")&&b11Mangos(q)>=3)return r.filter(e=>!(mzOf(q).includes(e)&&xAv(e)&&hasName(e,"มะม่วง")&&hasSym(e,"ต้นไม้")));}catch(e){}return r;};}
/* 31 a Magic whose cost is a discard / sacrifice pays it when it is used (a cancelled one stays paid) */
for(const k of ["BT10-054","BT10-061","BT10-056","BT10-062","BT10-060"]){const X=XM[k];if(!X||!X.pre)continue;const _p=X.pre;X.pre=async function(p,i){const c=await _p.apply(this,arguments);try{if(c){const P=G.players[p];
  const ds=[...(c.d?[c.d]:[]),...(c.pk||[])].filter(d=>P.hand.includes(d));for(const d of ds){takeFromHand(p,d.uid);toHell(p,d);}if(ds.length){log(`${PN(p)}ทิ้ง ${ds.map(d=>C(d).name).join(", ")} (${C(i).name})`,xcls(p));await xDiscarded(p,ds);}
  if(c.v&&findUnit(c.v.uid)){sacrifice(p,c.v);c.v={uid:"_paid"};}}}catch(e){console.warn(e);}return c;};}
/* 31 1 - 2 - 2: building a Construct from the hand is "using a card" of the Main Phase too */
{const _b=placeConstruct;placeConstruct=async function(p,card,zone){const r=await _b.apply(this,arguments);try{if(r&&zone==="hand"&&G.active===p&&G.phase==="main")G.players[p].lastPlay=G.turnNo;}catch(e){}return r;};}
/* 32 bots: พระอิศวร นักเต้น gives itself away only when it has already attacked and the hand is empty; ผนึกเงา before a Battle Phase, on an
   Avatar that could tap to protect (โล่มนุษย์) */
{const a=ABILS.find(x=>x.print==="BT10-002"&&x.zone==="field");if(a)a.bot=p=>{const u=G.players[p].field.find(x=>x.print==="BT10-002");return !!u&&u.tapped&&G.players[p].hand.length===0;};}
if(XM["BT10-064"])XM["BT10-064"].bot=p=>G.phase==="main"&&canBattle()&&G.players[opp(p)].field.some(u=>!u.tapped&&hasKW(u,"โล่มนุษย์"));
NOTICES.unshift({id:"2569-10-23z",title:"อัปเดต 23 ต.ค. 2569 (รอบ 26) — ตรวจการ์ดรอบ 2 ชุด C",groups:[
  ["แก้บั๊กการ์ด",["Hypersense (ทำลาย) / Full Drive (จั่ว): กดเลือกได้ตามการ์ด · ชานน / แตงกวา / ไมยราพ (ใบที่ 2): บังคับตามการ์ด",
    "คุณคำดี: นับ Avatar ในนรกทั้ง 2 ฝ่าย · เหตุผลที่ยังหายใจ: ทำลายพร้อมกันหลายใบก็ใช้ได้ เนรเทศการ์ดใดในนรกเราก็ได้ · มาโกะ: อัญเชิญ Avatar มะม่วงทุกแบบ",
    "มะม่วงดราชิลด์ (3 ต้น): มะม่วงบน Magic Zone ก็ไม่ถูกเล็งเป้า",
    "ด่านตรวจเข้าเมือง: การ์ดใบเดียวอัญเชิญ 2 ตัวพร้อมกัน นับเป็น 1 ครั้ง · เสกควายเข้าท้อง: ใช้ครั้งเดียวทำลายหลายใบ นับ 1 ครั้ง",
    "ไม้กวาดปีกปักษา: นับจั่วเฉพาะใบที่ถูกทำลายจริง · ลาพิเน่: Deck 3 ใบใช้ได้ และนับการทิ้งเป็นค่าใช้จ่ายด้วย",
    "กระรอกฯ: หน้าต่างถามเดิมขึ้นแค่ Main Phase · ซัลลี่วอดก้า: เทิร์นละครั้งต่อใบ · Magic ที่ต้องทิ้ง/เซ่นไหว้ จ่ายตอนใช้ (ถูกยกเลิกก็เสีย) · 1-2-2: ก่อสร้างจากมือนับเป็นการ์ดใบแรก · ใช้คาถา กินสิทธิ์คาถาก่อน",
    "บอท: พระอิศวร นักเต้น / ผนึกเงา ใช้ฉลาดขึ้น · จัดเด็คเพมมุ: เช็ค Avatar ที่นับเป็นคน/ต่างชาติด้วย"]]]});

/* ==== v276 ==== */
/* ONLINE, the friend's side: a card in a question from the host (React window, yes/no, picks) may arrive before the board does — it came
   without its POWER lists and the window broke and answered "pass" by itself (อุบัติเหตุ, Second Energy, เชาว์ปัญญาลิง …) */
{const _d=netDec;netDec=function(){const r=_d.apply(this,arguments);try{const fix=(o,k)=>{if(!o||typeof o!=="object"||k>4)return;if(Array.isArray(o)){for(const x of o)fix(x,k+1);return;}
    if(typeof o.uid==="string"&&o.print&&CARDS[o.print]){if(!Array.isArray(o.buffs))o.buffs=[];if(!Array.isArray(o.mods))o.mods=[];}else for(const v of Object.values(o))fix(v,k+1);};fix(r,0);}catch(e){}return r;};}
/* the cost of a cancelled Magic */
function magicCostN(inst){const t=String(C(inst).text||"").trim();let m=/^ทิ้งการ์ด(?:จาก)?บนมือ(?:เรา)?\s*(\d+)\s*ใบ/.exec(t);if(m)return +m[1];if(/^ทิ้งการ์ด(?:จาก)?บนมือ(?:เรา)?ทั้งหมด/.test(t))return "all";return 0;}
async function magicCostOnCancel(p,inst){try{const n=magicCostN(inst),P=G.players[p];if(!n||!P.hand.length)return;
  if(n==="all"){const ds=P.hand.slice();for(const d of ds){takeFromHand(p,d.uid);toHell(p,d);}log(`${PN(p)}ทิ้งการ์ดบนมือทั้งหมด (ค่าใช้จ่ายของ ${C(inst).name})`,xcls(p));await xDiscarded(p,ds);render();return;}
  const k=Math.min(n,P.hand.length);await discardN(p,k,`${C(inst).name} ถูกยกเลิก — ยังต้องจ่าย: ทิ้งการ์ดบนมือ ${k} ใบ`);}catch(e){console.warn(e);}}
/* พระอิศวร เทพผู้ทำลาย: any card on the field — Avatar, Construct, worn card, card on the Magic Zone, Land */
ccShivaKill=async function(p,src){const out=[];for(const q of [0,1]){const Q=G.players[q];for(const u of Q.field){if(q===p||canTarget(u,p))out.push(u);for(const m of u.mods)out.push(m);}for(const k of Q.cons||[])out.push(k);for(const e of mzOf(q))out.push(e);}for(const l of G.lands)out.push(l);
  if(!out.length)return;const t=await pickFrom(p,out,`${src}: เลือกการ์ดบนสนามที่จะทำลาย`,{prefer:"enemy"});if(!t)return;
  const mq=[0,1].find(q=>mzOf(q).includes(t));if(mq!=null){mzToHell(mq,t,src);render();return;}if(findUnit(t.uid)){await xKill([t.uid],src);return;}await destroyFieldCard(t,src);render();};
{const ab=ABILS.find(a=>a.print==="CC01-001");if(ab){const _w=ab.why;ab.why=function(p,u){const w=_w.apply(this,arguments);return w==="ไม่มีเป้าหมาย"?null:w;};}}
/* โลกิ เทพแอสการ์ด: moves once in each End Phase (it moved over and straight back) */
{const X=XC["BT03-023"];if(X&&X.end){const _e=X.end;X.end=async function(p,u){if(u.lokiEnd===G.turnNo)return;u.lokiEnd=G.turnNo;return _e.apply(this,arguments);};}}
/* ลูเซเน่ โพลีกอน: also the Magic of the first sets (their effect lives in the cast itself) — the card is played from Hell, then banished */
const luceneLegacy=(i,p)=>{if(!(C(i).type==="Magic"&&C(i).subtype==="Normal"&&!XM[i.print]))return false;const P=G.players[p];P.hand.push(i);try{return !magicCheck(p,i);}catch(e){return false;}finally{const k=P.hand.indexOf(i);if(k>=0)P.hand.splice(k,1);}};
const lucenePool=p=>{const P=G.players[p];return P.hell.filter(i=>C(i).type==="Magic"&&C(i).ex!=="Only #1"&&!P.used[C(i).subtype]&&((XM[i.print]&&XM[i.print].run)||luceneLegacy(i,p)));};
{const ab=ABILS.find(a=>a.print==="BT09-031");if(ab){
  ab.why=(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u, "lucene")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!lucenePool(p).length?"ไม่มี Magic ในนรกที่ใช้ผลได้":null;
  ab.run=async(p,u)=>{const P=G.players[p],c=await pickFrom(p,lucenePool(p),"ลูเซเน่: เลือก Magic ในนรก",{cancellable:true});if(!c)return false;
    const X=XM[c.print];if(X&&X.why&&X.why(p,c)){log(`ใช้ ${C(c).name} ไม่ได้: ${X.why(p,c)}`,"sys");return false;}
    if(!(await discardN(p,1,"ลูเซเน่: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;once(u,"lucene");
    if(X&&X.run){P.used[C(c).subtype]=true;banishFromHell(p,c);const ctx=X.pre?await X.pre(p,c):{};if(ctx){log(`ลูเซเน่: ใช้ผล ${C(c).name}`,xcls(p));G.xsrc={p,kind:"magic",print:c.print};try{await X.run(p,c,ctx||{});}finally{G.xsrc=null;}await xMagicUsed(p,c);}return true;}
    /* the first sets: play it from the hand side, then send it to the Dark Dimension */
    const k=P.hell.indexOf(c);if(k<0)return true;P.hell.splice(k,1);P.hand.push(c);log(`ลูเซเน่: ใช้ผล ${C(c).name}`,xcls(p));
    let ok=false;try{ok=await castMagicCore(p,c.uid);}catch(e){console.warn(e);}
    if(P.hand.includes(c)){takeFromHand(p,c.uid);toHell(p,c);}
    const h=P.hell.find(i=>i.uid===c.uid);if(h)banishFromHell(p,h);render();return true;};}}
/* "ไม่รับผล Magic ฝ่ายตรงข้าม": a box on the card in the summon window, and a glass frame on the board; the cards paid for the summon
   are shown small under the card in the summon window */
const mpOn=u=>{try{if(!u||!G||!G.players)return false;const f=findUnit(u.uid);if(!f)return u.mproof!=null&&u.mproof>=G.turnNo;return magicProof(u,opp(f.p))||minerOn(u);}catch(e){return false;}};
{const _c=cardHTML;cardHTML=function(inst,o){let h=_c.apply(this,arguments);try{if(inst&&findUnit(inst.uid)&&mpOn(inst)){h=h.replace('class="card','class="card mproof');const k=h.lastIndexOf("</");h=h.slice(0,k)+'<span class="c-glass" aria-hidden="true"></span>'+h.slice(k);}}catch(e){}return h;};}
{const _r=reveal;reveal=function(inst,o){const pr=_r.apply(this,arguments);try{if(inst&&inst.uid&&o&&o.unit){let n=0;const go=()=>{const el=$("reveal");const box=el&&!el.hidden&&el.querySelector(".rv-box");
      const card=box&&box.querySelector(`.rv-card [data-puid="${inst.uid}"],.rv-card [data-uid="${inst.uid}"]`);
      if(!card){if(++n<30)setTimeout(go,60);return;}if(box.dataset.mpDone===inst.uid)return;box.dataset.mpDone=inst.uid;
      const rc=box.querySelector(".rv-card");const u=findUnit(inst.uid)?findUnit(inst.uid).u:inst;
      if(mpOn(u))rc.insertAdjacentHTML("beforeend",'<span class="rv-mp">🛡️ ไม่รับผล Magic<br>ฝ่ายตรงข้าม</span>');
      const paid=(u.paid||[]).filter(x=>x&&CARDS[x.print]);if(paid.length&&/อัญเชิญ/.test(String(o.title||"")))rc.insertAdjacentHTML("afterend",`<div class="rv-paid"><span>จ่าย Cost ด้วย</span>${paid.map((x,i)=>`<i>${cardHTML({uid:"pd"+i+"-"+x.uid,print:x.print},{static:true})}</i>`).join("")}</div>`);};
    setTimeout(go,0);}}catch(e){}return pr;};}
NOTICES.unshift({id:"2569-10-24a",title:"อัปเดต 24 ต.ค. 2569",groups:[
  ["ออนไลน์",["แก้ใหญ่: ฝั่งผู้เข้าห้องใช้ อุบัติเหตุ / Second Energy / React อื่นๆ ไม่ได้ (หน้าต่างถามพังแล้วตอบผ่านเอง) — แก้แล้ว"]],
  ["ใหม่",["การ์ดที่ไม่รับผล Magic ฝ่ายตรงข้าม: มีป้ายบอกบนการ์ดตอนประกาศอัญเชิญ และมีกรอบกระจกบนกระดาน",
    "หน้าต่างอัญเชิญ: แสดงการ์ดที่ใช้จ่าย Cost เป็นการ์ดเล็กด้านล่าง"]],
  ["แก้บั๊กการ์ด",["ขอให้ทั้งตัวมีแต่---: เลือกได้เฉพาะ Avatar ฝ่ายตรงข้าม",
    "ลูเซเน่ โพลีกอน: ใช้ Magic ชุดแรกๆ (SD/BT01–02) จากนรกได้ด้วย",
    "ชายจากอนาคต (และการยกเลิก Magic อื่นๆ): Magic ที่ถูกยกเลิกยังต้องจ่ายค่าใช้จ่าย (ทิ้งการ์ดบนมือ) — ยกเลิกแค่ผล",
    "พระอิศวร เทพผู้ทำลาย: ทำลายการ์ดใดก็ได้บนสนาม (Magic Construct Land การ์ดที่สวมใส่)",
    "พระพรหม: เซ่นไหว้ตัวเองได้",
    "โลกิ เทพแอสการ์ด: ย้ายฝั่งทุก End Phase (เดิมย้ายไปแล้วย้ายกลับทันที)"]]]});

/* ==== v277 ==== */
/* สถานะสาหัส: once every LIFE of a player is face up, nothing turns one face down again — every LIFE card guards its own "up" (น้องนาว
   ชู้วันชัย turned its two back down at the end of the turn; other effects did the same) */
function lifeOwner(l){if(!G||!G.players)return -1;return G.players.findIndex(P=>P.life.includes(l));}
function lifeGuard(){if(!G||!G.players)return;for(const P of G.players)for(const l of P.life){if(l.__lg)continue;let v=!!l.up;
  try{Object.defineProperty(l,"__lg",{value:1,enumerable:false,configurable:true});
    Object.defineProperty(l,"up",{enumerable:true,configurable:true,get(){return v;},set(x){x=!!x;if(!x&&v){const q=lifeOwner(l);if(q>=0&&!G.lgBypass&&G.players[q].life.every(y=>y.up)&&!G.over){if(G.lgSaid!==G.turnNo+":"+q){G.lgSaid=G.turnNo+":"+q;log(`${PN(q)}อยู่ในสถานะสาหัส — คว่ำ LIFE ไม่ได้`,"sys");}return;}}v=x;}});}catch(e){}}}
{const _r=render;render=function(){try{lifeGuard();}catch(e){}return _r.apply(this,arguments);};}
{const _e=endTurn;endTurn=async function(){try{lifeGuard();}catch(e){}return _e.apply(this,arguments);};}
/* สุมาอี้ กุนซือเจ้าเล่ห์แห่งวุยก๊ก: with โจโฉ ผู้นำเบ็ดเสร็จ and only blue ขุนพล ต่างชาติ beside them, the other player must attack at least once
   in their turn when they can (it was not in the game) */
function sumaOn(q){const F=G.players[q].field;const s=F.find(u=>u.print==="BT08-019"&&!noAbil(u));if(!s)return false;if(!F.some(u=>hasName(u,"โจโฉ ผู้นำเบ็ดเสร็จ")))return false;
  return F.every(u=>u===s||hasName(u,"โจโฉ ผู้นำเบ็ดเสร็จ")||(isKhunphon(u)&&isCol(u,"ฟ้า")&&hasSym(u,"ต่างชาติ")));}
function sumaCanAtk(p){if(typeof canBattle==="function"&&!canBattle())return null;const ph=G.phase;G.phase="battle";try{const O=G.players[opp(p)],tg=["life",...O.field.map(u=>u.uid),...(O.cons||[]).map(k=>k.uid)];
  for(const u of G.players[p].field){if(u.tapped)continue;const t=tg.find(x=>!attackCheck(p,u.uid,x));if(t)return {u,t};}}finally{G.phase=ph;}return null;}
function sumaNeed(p){try{return !!G&&!!G.players&&!G.over&&G.active===p&&sumaOn(opp(p))&&G.players[p].atkTurn!==G.turnNo&&!!sumaCanAtk(p);}catch(e){return false;}}
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("#btnEnd");if(!b||!G||!G.players)return;if(G.active===HUMAN&&sumaNeed(HUMAN)){e.stopImmediatePropagation();e.preventDefault();log("สุมาอี้ กุนซือเจ้าเล่ห์: ต้องสั่ง Avatar โจมตีอย่างน้อย 1 ครั้งก่อนจบเทิร์น","sys");render();try{zwToast("ต้องสั่ง Avatar โจมตีอย่างน้อย 1 ครั้งก่อน (สุมาอี้)");}catch(x){}}},true);
/* the bot attacks once before it ends its turn when it must */
{const _e=endTurn;endTurn=async function(){try{const p=G&&G.active;if(G&&G.players&&!G.over&&!NET.on&&p===AI&&sumaNeed(AI)){const a=sumaCanAtk(AI);if(a){if(G.phase!=="battle"&&typeof goBattle==="function")await goBattle();if(!G.over&&G.phase==="battle"){log("สุมาอี้: บอทต้องโจมตีอย่างน้อย 1 ครั้ง","sys");await attack(AI,a.u.uid,a.t);}}}}catch(e){console.warn(e);}return _e.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-24b",title:"อัปเดต 24 ต.ค. 2569 (รอบ 2)",groups:[
  ["กติกา",["สถานะสาหัส: เมื่อ LIFE หงายครบทุกใบแล้ว จะไม่มีการ์ดใดคว่ำ LIFE กลับได้อีก (เช่น น้องนาว ชู้วันชัย ตอนจบเทิร์น)"]],
  ["แก้บั๊กการ์ด",["นักข่าวสาว เดย์วัน: ช่องจ่าย Cost นับ GEM 5 เมื่ออัญเชิญ ตำรวจ (เดิมแสดงเป็น 1)",
    "สุมาอี้ กุนซือเจ้าเล่ห์แห่งวุยก๊ก: เงื่อนไขครบ ฝ่ายตรงข้ามต้องสั่งโจมตีอย่างน้อย 1 ครั้งก่อนจบเทิร์น (ถ้าโจมตีได้)"]]]});

/* ==== v278 ==== */
/* สตีฟ (Tank Ranger): the tank wearing it must attack — ending the turn from the Main Phase (skipping Battle) slipped past the check */
{const _m=mustAttack;mustAttack=function(p){if(G&&G.players&&G.phase==="main"&&G.active===p&&(typeof canBattle!=="function"||canBattle())){G.phase="battle";try{return _m.apply(this,arguments);}finally{G.phase="main";}}return _m.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-24c",title:"อัปเดต 24 ต.ค. 2569 (รอบ 3)",groups:[["แก้บั๊กการ์ด",["สตีฟ (Tank Ranger): รถถังที่สวมใส่ต้องโจมตี — กดจบเทิร์นจาก Main Phase (ข้าม Battle) ก็ไม่ได้แล้ว"]]]});

/* ==== v279 ==== */
/* ด่านตรวจเข้าเมือง: helpers for summons that do not go through summonFree */
function gateFull(q){try{return G.lands.some(l=>l.print==="BT09-069")&&sumActs(q)>=2;}catch(e){return false;}}
function gateBump(q){try{const P=G.players[q];if(!P.sumA||P.sumA.t!==G.turnNo)P.sumA={t:G.turnNo,n:0,seq:-1,by:null};P.sumA.n++;P.sumA.seq=-2;}catch(e){}}
/* a summon from the hand by a card's own ability (ninja swaps …) is refused up front when a summon limit stops it — the ninja on the field
   was already sent back to the hand before the summon failed */
for(const a of ABILS)if(a&&a.zone==="hand"&&/อัญเชิญ|สลับ/.test(String(a.label||""))){const _w=a.why;a.why=function(p,x){const w=_w.apply(this,arguments);if(w)return w;try{return x?sumBlockWhy(p,x,{by:a.print}):null;}catch(e){return null;}};}
/* นรกในกรง: an Avatar Zone holds 3 — no 4th summon (only the extra ones were sent away afterwards) */
{const _c=avCap;avCap=function(p){const c=_c.apply(this,arguments);try{if(G.lands.some(l=>l.print==="BT06-059"))return Math.min(c,3);}catch(e){}return c;};}
/* คุณบลูลอบสเตอร์: brought to the hand by the ability of any "บึงทมิฬ" card (คุณฮาร์วี่ and the other บึงทมิฬ People too) */
async function swampSrc(p,src,f){const P=G.players[p],h0=new Set(P.hand.map(i=>i.uid));const r=await f();try{if(src&&hasName(src,"บึงทมิฬ")){const nw=P.hand.filter(i=>!h0.has(i.uid)&&i.print==="BT06-013");if(nw.length)await swampDrawn(p,nw);}}catch(e){console.warn(e);}return r;}
{const _r=resolveIncarnate;resolveIncarnate=async function(p,u){const a=arguments,t=this;return swampSrc(p,u,()=>_r.apply(t,a));};}
{const _f=abFire;abFire=async function(p,obj){const a=arguments,t=this;return swampSrc(p,obj,()=>_f.apply(t,a));};}
{const _x=xAtk;xAtk=async function(p,u){const a=arguments,t=this;return swampSrc(p,u,()=>_x.apply(t,a));};}
/* phones / tablets: a pinch on a window could zoom the page and leave it stuck — no pinch zoom (the page sets the viewport too) */
try{for(const n of ["gesturestart","gesturechange"])document.addEventListener(n,e=>{e.preventDefault();},{passive:false});
  {const m=document.querySelector('meta[name="viewport"]');if(m&&!/maximum-scale/.test(m.content))m.content=m.content+",maximum-scale=1,user-scalable=no";}}catch(e){}
NOTICES.unshift({id:"2569-10-24d",title:"อัปเดต 24 ต.ค. 2569 (รอบ 4)",groups:[
  ["มือถือ / iPad",["แตะหน้าต่างแจ้งแล้วจอซูมค้าง กดออกไม่ได้ — ปิดการซูมของหน้าเว็บแล้ว (ช่องพิมพ์ใช้ตัวอักษรขนาดที่ไม่ทำให้จอซูม)"]],
  ["แก้บั๊กการ์ด",["คุณบลูลอบสเตอร์: ถูกนำขึ้นมือด้วยความสามารถการ์ด บึงทมิฬ ทุกใบ (คุณฮาร์วี่ ฯลฯ) ก็แสดงแล้วอัญเชิญ",
    "ด่านตรวจเข้าเมือง: นินจาที่ลงจากมือ (สลับตัว) หรือกลับจากมิติมืด นับเป็นการอัญเชิญ และถูกจำกัด 2 ครั้ง",
    "นรกในกรง: อัญเชิญ Avatar ใบที่ 4 ไม่ได้แล้ว"]]]});

/* ==== v280 ==== */
/* พาลี วานรแห่งเมืองขีดขิน (the owner's ruling): the turn it comes down in our Main Phase it destroys twice — its จุติ, then its Main Phase
   ability once more; from the next turn on, once at the start of each of our Main Phases */
{const _r=resolveIncarnate;resolveIncarnate=async function(p,u){const r=await _r.apply(this,arguments);
  try{if(u&&prn(u)==="SD09-004"&&!noAbil(u)&&findUnit(u.uid)&&G.active===p&&G.phase==="main"&&u.paliMainT!==G.turnNo&&!G.over){u.paliMainT=G.turnNo;log("พาลี: ความสามารถเมื่อเริ่ม Main Phase ทำงานอีกครั้ง","sys");await paliStrike(p);}}catch(e){console.warn(e);}return r;};}
NOTICES.unshift({id:"2569-10-24e",title:"อัปเดต 24 ต.ค. 2569 (รอบ 5)",groups:[["แก้บั๊กการ์ด",["พาลี วานรแห่งเมืองขีดขิน: เทิร์นที่ลงสนาม ทำลาย 2 รอบ (จุติ + ความสามารถ Main Phase) · เทิร์นต่อไปทำลายตอนเริ่ม Main Phase ตามปกติ"]]]});

/* ==== v281: online feels slow ====
   1) on the friend's side the COST box stayed until the host had finished the whole summon (React questions, จุติ …) — it closes as soon
      as the payment is sent; 2) after a move of the friend the host sends the board at once (not up to 1 second later) */
{const _o=onAct;onAct=function(a){const m=UI.mode;const r=_o.apply(this,arguments);
  try{if(a==="payOk"&&netGuest()&&m&&m.kind==="pay"){const go=()=>{if(m.locked&&UI.mode===m){UI.mode=null;render();}};setTimeout(go,0);setTimeout(go,150);}}catch(e){}return r;};}
let NET_FAST=0;
{const _p=netPush;netPush=function(){if(NET_FAST&&netHost()&&!NET.stateT)NET.stateAt=0;return _p.apply(this,arguments);};}
{const _r=netRunAct;netRunAct=async function(){NET_FAST++;try{return await _r.apply(this,arguments);}finally{NET_FAST--;}};}
NOTICES.unshift({id:"2569-10-24f",title:"อัปเดต 24 ต.ค. 2569 (รอบ 6)",groups:[["ออนไลน์",["ฝั่งผู้เข้าห้อง: กดอัญเชิญแล้วหน้าต่างใส่ GEM ปิดทันที (เดิมค้างจนการอัญเชิญจบทั้งหมด)","หลังผู้เข้าห้องทำอะไร กระดานอัปเดตทันที (เดิมรอสูงสุด 1 วินาที)"]]]});

/* ==== v282 ==== */
/* ONLINE: the host's Magic was only flashed to the friend while its effect went on at once — the friend saw the result before pressing
   ไปต่อ. The host now waits for the friend's ไปต่อ (or 8 seconds) before the effect, the same as a Magic of the bot offline. */
setTimeout(()=>{try{humanAgent.castSeen=async function(inst,title){try{await reveal(inst,{title,owner:AI,auto:8000});}catch(e){}return true;};}catch(e){}},0);
{const _sc=showCast;showCast=async function(p,inst){try{if(p===HUMAN&&netHost()&&NET.inGame&&inst&&!G.over&&agents[AI]&&agents[AI]!==humanAgent&&typeof agents[AI].castSeen==="function"){
    const t=`${PN(HUMAN)}ใช้ ${C(inst).subtype==="React"?"React":"Magic"}!`;G.res[p]=inst;render();netPush();
    await Promise.race([agents[AI].castSeen(inst,t),new Promise(r=>setTimeout(r,12000))]);try{CV_DONE.set(inst.uid,Date.now());}catch(e){}}}catch(e){console.warn(e);}
  return _sc.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-24g",title:"อัปเดต 24 ต.ค. 2569 (รอบ 7)",groups:[["ออนไลน์",["Magic ของอีกฝ่าย: ผลของการ์ดจะเกิดหลังเรากด ไปต่อ (หรือครบ 8 วินาที) — เดิมผลเกิดไปก่อนที่เราจะอ่านการ์ดจบ"]]]});

/* ==== v283 ==== */
/* the Dark Dimension window shows only the pile of the half that was tapped — no switch between the two sides any more (the board has a
   half for each side) */
{const _sd=showDark;showDark=function(side){const r=_sd.apply(this,arguments);const q=side===AI?AI:HUMAN;
  const tidy=()=>{const md=$("modal");if(!md||md.hidden)return false;const tabs=md.querySelector(".dk-tabs");if(!tabs)return false;tabs.remove();
    md.querySelectorAll("[data-dkpane]").forEach(x=>{if(+x.dataset.dkpane!==q)x.remove();else x.hidden=false;});return true;};
  if(!tidy()){let n=0;const t=()=>{if(!tidy()&&++n<20)setTimeout(t,30);};setTimeout(t,0);}return r;};}
NOTICES.unshift({id:"2569-10-24h",title:"อัปเดต 24 ต.ค. 2569 (รอบ 8)",groups:[["มิติมืด",["หน้าต่างมิติมืดแสดงเฉพาะฝั่งที่แตะ (ครึ่งบน = คู่ต่อสู้ · ครึ่งล่าง = ของเรา) ไม่มีปุ่มสลับฝั่งแล้ว"]]]});

/* ==== v284 ==== */
/* พญายม With The Shotgun is Only #1 (the data left it out — several could go in a deck and on the field) */
for(const o of [CARDS["CC01-011"],CARD_DB.find(c=>c.print==="CC01-011")])if(o)o.ex="Only #1";
/* ดาบศักดิ์สิทธิ์ แกลลาติน: the Avatar was awake when ความกล้าหาญ (or ซุปเปอร์สแน็ค) hit it — the End Phase destruction of that Magic does not
   take it, even if it attacked in between */
if(XMOD["BT06-058"]){const _s=XMOD["BT06-058"].save;XMOD["BT06-058"].save=async function(p,u,why,how){
  if(G.xsrc&&G.xsrc.kind==="magic"&&u&&u.doomTurn===G.turnNo&&u.doomAwake&&G.xsrc.print===u.doomMagic){log(`${nm(u)} ไม่ถูกทำลายด้วย Magic (แกลลาติน)`,"sys");return true;}
  return _s?_s.apply(this,arguments):false;};}
NOTICES.unshift({id:"2569-10-24i",title:"อัปเดต 24 ต.ค. 2569 (รอบ 9)",groups:[["แก้บั๊กการ์ด",["พญายม With The Shotgun: เป็น Only #1 (ใส่เด็คและลงสนามได้ใบเดียว)",
  "ดาบศักดิ์สิทธิ์ แกลลาติน + ความกล้าหาญ: Avatar ที่ตื่นอยู่ตอนโดน ความกล้าหาญ ไม่ถูกทำลายตอน End Phase (แม้โจมตีไปแล้ว)",
  "ปีศาจแห่งพันรเลือด เมฟิสโตเฟเลส: ทำลายเฉพาะ Avatar ที่อยู่ก่อนใช้ความสามารถ — ตัวที่ลงมาจากการธรณีสูบไม่โดนทำลาย"]]]});

/* ==== v285 ==== */
/* หนึ่งเดียวเพื่อทุกอย่าง: POWER +1, and +1 more for every move — the +1 of the card itself was left out (moved 5 times gave +5, not +6) */
if(XMOD["BT11-068"])XMOD["BT11-068"].pow=(u,o,m)=>{m.b11Host=u.uid;return 1+(m.b11Moves||0);};
NOTICES.unshift({id:"2569-10-24j",title:"อัปเดต 24 ต.ค. 2569 (รอบ 10)",groups:[["แก้บั๊กการ์ด",["หนึ่งเดียวเพื่อทุกอย่าง: POWER +1 ของการ์ดเองหายไป (ย้าย 5 ครั้งได้แค่ +5) — ตอนนี้ได้ +1 บวกจำนวนครั้งที่ย้าย"]]]});

/* ==== v286 ==== */
/* มีมมิ นักเรียนดีเด่น: the purple lasts only to the end of that fight — it stayed for the rest of the turn, so a later fight of the same
   Avatar was purple again (เซอร์นัท +3). A fight started by an ability (no G.xfight) did not make it purple at all. */
let QF_ON=0;
{const _q=xQuickFight;xQuickFight=async function(p,a,t){QF_ON++;try{return await _q.apply(this,arguments);}finally{QF_ON--;for(const u of [a,t])if(u)delete u.b11Purple;}};}
{const _af=xAfterFight;xAfterFight=async function(a,p,t,o){try{return await _af.apply(this,arguments);}finally{for(const u of [a,t])if(u)delete u.b11Purple;}};}
{const _c=colorsOf;colorsOf=function(i){const r=_c.apply(this,arguments);if(i&&QF_ON&&!G.xfight&&i.b11Purple===(G&&G.turnNo)&&!r.includes("ม่วง"))return [...r,"ม่วง"];return r;};}
NOTICES.unshift({id:"2569-10-24k",title:"อัปเดต 24 ต.ค. 2569 (รอบ 11)",groups:[["แก้บั๊กการ์ด",["มีมมิ นักเรียนดีเด่น: Avatar ที่ต่อสู้ด้วยเป็นสีม่วงแค่จนจบการต่อสู้นั้น (เดิมค้างทั้งเทิร์น ทำให้ต่อสู้ครั้งต่อไปยังโดน เซอร์นัท +3) และการต่อสู้ที่เกิดจากความสามารถการ์ดก็เปลี่ยนเป็นสีม่วงด้วย"]]]});

/* ==== v287 ==== */
/* คาถา เสกควายเข้าท้อง (the boss's ruling): its destruction reaches every card on the other side's field — Avatars, Constructs and the
   cards on the Magic Zone (worn cards too), the POWER of the chosen cards adding up to 4 or less. Destroying a Construct or a Magic Zone
   card with it or with a "จอมเวทย์" ability counts toward the 3 times as well. */
function kwaiCount(by,owner,why){try{if(by==null||by===owner||!G.players[by]||!/เสกควาย|จอมเวทย์/.test(String(why||"")))return;const B=G.players[by];
  if(B.kwaiSeq===ACT_SEQ&&B.kwaiT===G.turnNo)return;B.kwaiSeq=ACT_SEQ;B.kwaiT=G.turnNo;B.kwai=(B.kwai||0)+1;
  if(B.kwai<=3)log(`คาถา เสกควายเข้าท้อง: ทำลายด้วยคาถานี้/จอมเวทย์ ${Math.min(B.kwai,3)}/3${B.kwai===3?" — ความสามารถของการ์ดเปลี่ยนแล้ว":""}`,xcls(by));}catch(e){}}
const kwaiBy=()=>G.xsrc?G.xsrc.p:G.active;
const kwaiOwner=c=>{for(const q of [0,1]){const Q=G.players[q];if((Q.cons||[]).includes(c)||mzOf(q).includes(c)||Q.field.some(u=>(u.mods||[]).includes(c)))return q;}return null;};
{const _dc=destroyCons;destroyCons=function(uid,why){const k=findCons(uid);const q=k?kwaiOwner(k.k||k):null;const r=_dc.apply(this,arguments);if(q!=null&&!findCons(uid))kwaiCount(kwaiBy(),q,why);return r;};}
{const _mh=mzToHell;mzToHell=function(p,e,why){const was=mzOf(p).includes(e);const r=_mh.apply(this,arguments);if(was&&!mzOf(p).includes(e))kwaiCount(kwaiBy(),p,why);return r;};}
{const _df=destroyFieldCard;destroyFieldCard=async function(x,why){const q=x?kwaiOwner(x):null;const r=await _df.apply(this,arguments);if(q!=null&&kwaiOwner(x)==null)kwaiCount(kwaiBy(),q,why);return r;};}
if(XM["BT09-055"]){const X=XM["BT09-055"],_r=X.run;X.run=async function(p,inst){if(kwaiN(p)>=3)return _r.apply(this,arguments);
  const W="คาถา เสกควายเข้าท้อง",pw=c=>findUnit(c.uid)?power(c):(C(c).power||0);let b=4;
  while(b>=0&&!G.over){const pool=foeFieldCards(p).filter(c=>pw(c)<=b);if(!pool.length)break;
    const t=await pickFrom(p,pool,`เสกควายเข้าท้อง: เลือกการ์ดบนสนามฝ่ายตรงข้ามที่จะทำลาย (POWER รวมเหลือ ${b}) — ไม่เลือกเพื่อหยุด`,{min:0,prefer:"enemy"});
    if(!t||!foeFieldCards(p).includes(t))break;b-=pw(t);
    if(findCons(t.uid)){await hitFx([t.uid]);destroyCons(t.uid,W,true);}else await destroyFoeCard(p,t,W);render();}};}
NOTICES.unshift({id:"2569-10-24l",title:"อัปเดต 24 ต.ค. 2569 (รอบ 12)",groups:[["แก้บั๊กการ์ด",[
  "คาถา เสกควายเข้าท้อง: ทำลายการ์ดบนสนามฝ่ายตรงข้ามได้ทุกแบบ (Avatar / Construct / การ์ดใน Magic Zone และการ์ดที่สวมใส่) POWER รวมไม่เกิน 4 — การทำลาย Construct หรือการ์ดใน Magic Zone ด้วยคาถานี้หรือ จอมเวทย์ ก็นับเข้า 3 ครั้งด้วย",
  "ริกกี้ นักปลอมแปลง: เลือก Avatar ที่สวม ปลอกคอซื่อสัตย์ (หรือ Avatar ที่เปลี่ยนการควบคุมไม่ได้) ไม่ได้แล้ว"]]]});

/* ==== v288 ==== */
/* วัดคู่บ้านคู่เมือง: the สอดแนม of every Construct on our side looks at 2 more cards — only กำแพงด่านสุดท้าย had it */
const WAT_SCOUT=new Set(["รูปปั้นพระอิศวร","เรือรบโบราณ","นครทิเนนทอล","แป้นสกุล อิเล็กทรอนิกส์"]);
{const _s=scoutX;scoutX=function(p,n,o){try{if(o&&WAT_SCOUT.has(o.title)&&(G.players[p].cons||[]).some(k=>k.print==="SD06-019")){n+=2;log(`วัดคู่บ้านคู่เมือง: ${o.title} สอดแนมเพิ่ม 2 ใบ`,xcls(p));}}catch(e){}return _s.call(this,p,n,o);};}
NOTICES.unshift({id:"2569-10-24m",title:"อัปเดต 24 ต.ค. 2569 (รอบ 13)",groups:[["แก้บั๊กการ์ด",["วัดคู่บ้านคู่เมือง: สอดแนมของ Construct ฝ่ายเราทุกใบเพิ่ม 2 ใบ (เรือรบโบราณ / รูปปั้นพระอิศวร / นครทิเนนทอล / แป้นสกุล อิเล็กทรอนิกส์) — เดิมได้แค่ กำแพงด่านสุดท้าย"]]]});

/* ==== v289 ==== */
/* หนึ่งเดียวเพื่อทุกอย่าง: the card on the Magic Zone shows the POWER it gives now (top right) and the POWER of the Avatar wearing it */
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{if(G&&G.players)for(const q of [0,1])for(const u of G.players[q].field)for(const m of u.mods||[]){
    if(m.print!=="BT11-068")continue;const plus=1+(m.b11Moves||0),pw=power(u,q);
    for(const el of document.querySelectorAll(`[data-uid="${m.uid}"]`)){el.querySelectorAll(".m68-plus,.m68-pow,.m68-kw").forEach(x=>x.remove());
      el.insertAdjacentHTML("beforeend",`<span class="c-kw m68-kw" title="POWER ที่ให้ ${esc(nm(u))} ตอนนี้"><i class="k-pow">POWER +${plus}</i></span>`);}}}catch(e){}return r;};}
/* พญายม With The Shotgun: a deck with it must also hold สุวาน (also Only #1) — the two Only #1 cards go together */
{const _d=deckProblems;deckProblems=function(d){const out=_d.apply(this,arguments);try{if(!d||!d.main||!d.main.some(([p])=>p==="CC01-011"))return out;
    const n=p=>d.main.filter(x=>x[0]===p).reduce((s,x)=>s+x[1],0),others=d.main.filter(([p])=>p!=="CC01-011"&&p!=="SD03-005"&&CARDS[p]&&CARDS[p].ex==="Only #1").reduce((s,x)=>s+x[1],0);
    const r=out.filter(s=>!/^ต้องมีการ์ด Only #1/.test(s));
    if(n("SD03-005")!==1)r.push("ใส่ พญายม With The Shotgun ต้องใส่ สุวาน (Only #1) ในเด็ค 1 ใบด้วย");
    if(n("CC01-011")!==1||others)r.push(`มี พญายม With The Shotgun ใส่ Only #1 ได้แค่ พญายม 1 ใบ + สุวาน 1 ใบ`);
    return r;}catch(e){return out;}};}
/* redeem code (this device only, usable again until the next update): one card of any kind into the collection */
const RDM_H="e48a674685bd5eebb5f678f2f852bef19bdab10c18cf858c7f15868e7d5014ef";
function rdmList(q){q=String(q||"").trim();if(!q)return [];return CARD_DB.filter(c=>!ALIAS[c.print]&&(c.name.includes(q)||c.print.toLowerCase().includes(q.toLowerCase()))).slice(0,40);}
function rdmBind(b){const box=b.querySelector("#rdmBox");if(!box)return;
  box.querySelector("#rdmGo").onclick=async()=>{const v=box.querySelector("#rdmCode").value.trim().toUpperCase();if(!v)return;
    if(await annHash(v)!==RDM_H){zwToast("โค้ดไม่ถูกต้อง");return;}
    box.querySelector("#rdmPick").hidden=false;box.querySelector("#rdmQ").focus();zwToast("โค้ดถูกต้อง — เลือกการ์ด 1 ใบ");};
  const q=box.querySelector("#rdmQ"),res=box.querySelector("#rdmRes");
  q.oninput=()=>{res.innerHTML=rdmList(q.value).map(c=>`<button type="button" class="rdm-c" data-rdm="${c.print}"><img src="${IMG(c.print)}" alt="" loading="lazy"><span>${esc(c.name)}<small>${c.print}</small></span></button>`).join("")||(q.value.trim()?"<p class='rdm-none'>ไม่พบการ์ด</p>":"");};
  res.onclick=e=>{const t=e.target.closest("[data-rdm]");if(!t)return;const p=t.dataset.rdm,c=loadColl();c.cards[p]=(c.cards[p]||0)+1;saveColl(c);
    zwToast(`ได้รับ ${CARDS[p].name} 1 ใบ (มี ${ownedN(p)} ใบ)`);box.querySelector("#rdmPick").hidden=true;box.querySelector("#rdmCode").value="";q.value="";res.innerHTML="";};}

NOTICES.unshift({id:"2569-10-24n",title:"อัปเดต 24 ต.ค. 2569 (รอบ 14)",groups:[["แก้ไข",["หนึ่งเดียวเพื่อทุกอย่าง: แสดง POWER ที่เพิ่มอยู่ตอนนี้ (มุมขวาบน) และ POWER ของ Avatar ที่สวมอยู่ (ด้านล่าง) บนการ์ด",
  "พญายม With The Shotgun: ต้องใส่ สุวาน ในเด็คด้วย (ใส่ Only #1 ได้ 2 ใบคู่นี้)"]]]});
/* v289: the deck builder lets พญายม With The Shotgun and สุวาน in together (the one pair of Only #1 cards) */
{const _c=dbCanAdd;dbCanAdd=function(p){const r=_c.apply(this,arguments);try{if(r!=="มีการ์ด Only #1 แล้ว (ใส่ได้ 1 ใบ)")return r;
    const others=BD.deck.main.filter(([q])=>CARDS[q].ex==="Only #1"&&q!==p).map(x=>x[0]);
    const pair=(p==="SD03-005"&&others.length&&others.every(q=>q==="CC01-011"))||(p==="CC01-011"&&others.every(q=>q==="SD03-005"));if(!pair)return r;
    if(bdCount(p)>=1)return "Only #1 ใส่ได้ 1 ใบ";const b=typeof banCanAdd==="function"?banCanAdd(p):null;if(b)return b;
    return ownedN(p,BD.coll||loadColl())?null:"ยังไม่มีการ์ดนี้ — สุ่มการ์ดก่อน";}catch(e){return r;}};}

/* ==== v290 ==== */
/* ONLINE, the friend's summon: the cost is paid when อัญเชิญ is pressed, so the card stays on the Avatar Zone (and the paid cards in Hell)
   while the host runs the React window — it went back to the hand until the host's board arrived */
let NET_PSUM=null;
{const _na=netAct;netAct=function(name,args){const r=_na.apply(this,arguments);try{if(name==="summon"&&netGuest()&&Array.isArray(args)){
      NET_PSUM={uid:args[1],pay:Array.isArray(args[2])?args[2].slice():[],t:Date.now()};render();
      Promise.resolve(r).then(ok=>{if(!ok&&NET_PSUM&&NET_PSUM.uid===args[1]){NET_PSUM=null;render();}});}}catch(e){}return r;};}
{const _r=render;render=function(){try{const s=NET_PSUM;if(s&&G&&G.players&&netGuest()){const P=G.players[HUMAN];
      if(Date.now()-s.t>25000||P.field.some(u=>u.uid===s.uid)||!P.hand.some(i=>i.uid===s.uid))NET_PSUM=null;
      else{const c=P.hand.find(i=>i.uid===s.uid);P.hand=P.hand.filter(i=>i!==c);P.field.push({uid:c.uid,print:c.print,tapped:false,mods:[],buffs:[],pend:true});
        for(const id of s.pay){const k=P.hand.findIndex(i=>i.uid===id);if(k>=0)P.hell.push(P.hand.splice(k,1)[0]);}}}}catch(e){}
  return _r.apply(this,arguments);};}
/* จับคู่ทันที: the search bar says which step the match is at, the wait before searching again is longer (the website's server is slower
   than a test on one computer), and a match the host cannot start says why instead of waiting forever */
{const _p=mqBarPaint;mqBarPaint=function(){const r=_p.apply(this,arguments);try{const el=document.getElementById("mqBar"),f=MQ.found;if(el&&f&&!MQ.msg){const R=NET.room;
      const st=R&&R.err?R.err:f.role==="host"?(!R||!R.peer?"สร้างห้องแล้ว · รอคู่แข่งเข้าห้อง…":!R.peer.ready?"คู่แข่งเข้าห้องแล้ว · รอเลือกเด็ค…":"กำลังเริ่มเกม…")
        :(!NET.peer?"กำลังเข้าห้อง…":!R||!R.me.ready?"เข้าห้องแล้ว · กำลังส่งเด็ค…":"พร้อมแล้ว · รอเจ้าของห้องเริ่มเกม…");
      const tx=el.querySelector(".mqb-tx");if(tx){let s=tx.querySelector(".mqb-step");if(!s){s=document.createElement("small");s.className="mqb-step";tx.appendChild(s);}s.textContent=st;}}}catch(e){}return r;};}
setInterval(()=>{try{if(MQ.bar&&MQ.found&&!NET.inGame&&!NET.on)mqBarPaint();}catch(e){}},1000);
{const _h=NET_H.ready;NET_H.ready=function(){const r=_h.apply(this,arguments);try{setTimeout(()=>{if(NET.match&&NET.role==="host"&&NET.room&&NET.room.peer&&NET.room.peer.ready&&!NET.on&&!NET.inGame){
      const why=!netMyDeck()?"ไม่พบเด็คของเรา":!NET.room.peer.deck?"ไม่พบเด็คของคู่แข่ง":"";if(why){MQ.bar=true;MQ.on=false;MQ.found=null;MQ.msg="เริ่มเกมไม่ได้: "+why+" — ลองใหม่";mqDrop();mqBarPaint();}}},1500);}catch(e){}return r;};}
NOTICES.unshift({id:"2569-10-24o",title:"อัปเดต 24 ต.ค. 2569 (รอบ 15)",groups:[["ออนไลน์",["อัญเชิญ (ฝั่งเพื่อน): การ์ดลงสนามทันทีหลังจ่าย Cost ไม่เด้งกลับมือระหว่างรออีกฝ่ายตอบโต้",
  "จับคู่ทันที: แถบหาคู่บอกขั้นตอน (สร้างห้อง / คู่แข่งเข้าห้อง / รอเริ่มเกม) และถ้าเริ่มเกมไม่ได้จะบอกสาเหตุ"]]]});

/* ==== v291 ==== */
/* บึงทมิฬ People - คุณบลูลอบสเตอร์ (the boss's ruling): drawn in the Draw Phase with no บึงทมิฬ Land yet — once a บึงทมิฬ Land is on the
   Land Magic Zone in that turn, the card can still be shown and summoned (and destroys 1 opposing Avatar) from the hand */
{const _ad=xAfterDraw;xAfterDraw=async function(p,drawn){try{if(G&&G.phase==="draw")for(const c of drawn||[])if(c&&c.print==="BT06-013")c.lobT=G.turnNo;}catch(e){}return _ad.apply(this,arguments);};}
ABILS.push({print:"BT06-013",zone:"hand",label:"สั่งใช้: แสดงแล้วอัญเชิญ (จั่วใน Draw Phase + มี บึงทมิฬ)",
  why:(p,x)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":x.lobT!==G.turnNo?"ต้องจั่วขึ้นมือใน Draw Phase ของเทิร์นนี้":!swampLand()?"ต้องมี บึงทมิฬ ใน Land Magic Zone":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  run:async(p,x)=>{const P=G.players[p];if(!P.hand.includes(x))return false;delete x.lobT;
    await handShow(p,[x],{head:"คุณบลูลอบสเตอร์!",why:"บึงทมิฬ: แสดงใบนี้ให้ฝ่ายตรงข้ามดู แล้วอัญเชิญลงสนาม · ทำลาย Avatar ฝ่ายตรงข้าม 1 ใบ",played:p===AI});
    if(await summonFree(p,x,"hand",{by:"BT06-013"})){const u=findUnit(x.uid);if(u){const t=await pickOpp(p,null,"คุณบลูลอบสเตอร์: เลือก Avatar ฝ่ายตรงข้ามที่จะทำลาย");if(t)await xKill([t.uid],"คุณบลูลอบสเตอร์");}}return true;},
  bot:()=>true});
NOTICES.unshift({id:"2569-10-24p",title:"อัปเดต 24 ต.ค. 2569 (รอบ 16)",groups:[["แก้บั๊กการ์ด",["บึงทมิฬ People - คุณบลูลอบสเตอร์: จั่วใน Draw Phase แล้วค่อยลง Land บึงทมิฬ ในเทิร์นเดียวกัน ก็กด สั่งใช้ บนมือเพื่อแสดงและอัญเชิญได้"]]]});

/* ==== v292 ==== */
/* สุมาอี้: "attacked at least once" read P.atkTurn, which is only written while มวยทะเล is on the field — after one attack the player was
   still held back from ending the turn until every Avatar that could attack had attacked. Every declared attack is counted now. */
{const _ac=attackCore;attackCore=async function(p,aUid,target){try{if(G&&G.players&&!attackCheck(p,aUid,target))G.players[p].sumaAtkT=G.turnNo;}catch(e){}return _ac.apply(this,arguments);};}
sumaNeed=function(p){try{const P=G&&G.players&&G.players[p];return !!P&&!G.over&&G.active===p&&sumaOn(opp(p))&&P.atkTurn!==G.turnNo&&P.sumaAtkT!==G.turnNo&&!!sumaCanAtk(p);}catch(e){return false;}};
/* the auto end-turn countdown does not run while the attack is still owed */
{const _n=nothingToDo;nothingToDo=function(){if(G&&G.players&&sumaNeed(HUMAN))return false;return _n.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-24q",title:"อัปเดต 24 ต.ค. 2569 (รอบ 17)",groups:[["แก้บั๊กการ์ด",["สุมาอี้ กุนซือเจ้าเล่ห์: โจมตีครบ 1 ครั้งแล้วจบเทิร์นได้ — เดิมถูกบังคับให้ Avatar ทุกตัวที่โจมตีได้ต้องโจมตีก่อน"]]]});

/* ==== v293 ==== */
/* a Link: one fire frame around both partners (both sides) */
function lkFirePaint(){let L=$("lkFire");if(!L){L=document.createElement("div");L.id="lkFire";document.body.appendChild(L);}
  const want=[];try{const show=G&&G.players&&!G.over&&$("table")&&!$("table").hidden;if(show){const A=lkArm();
    for(const q of [0,1]){const F=G.players[q].field,seen=new Set(),mat=q===HUMAN?"#mat0":"#mat1";
      for(const u of F)for(const x of F){if(u===x||seen.has(u.uid)||seen.has(x.uid)||!A[u.uid]||!A[x.uid]||!lkPair(u,x))continue;seen.add(u.uid);seen.add(x.uid);
        const eu=document.querySelector(`${mat} [data-uid="${u.uid}"]`),ex=document.querySelector(`${mat} [data-uid="${x.uid}"]`);if(!eu||!ex)continue;
        const r1=eu.getBoundingClientRect(),r2=ex.getBoundingClientRect();if(!r1.width||!r2.width)continue;
        want.push({k:u.uid+":"+x.uid,l:Math.min(r1.left,r2.left)-7,t:Math.min(r1.top,r2.top)-7,r:Math.max(r1.right,r2.right)+7,b:Math.max(r1.bottom,r2.bottom)+7});}}}}catch(e){}
  const have=new Map([...L.children].map(e=>[e.dataset.k,e]));for(const [k,e] of have)if(!want.some(w=>w.k===k))e.remove();
  for(const w of want){let e=have.get(w.k);if(!e){e=document.createElement("div");e.className="lk-fire";e.dataset.k=w.k;e.innerHTML='<i></i>';L.appendChild(e);}
    Object.assign(e.style,{left:w.l+"px",top:w.t+"px",width:(w.r-w.l)+"px",height:(w.b-w.t)+"px"});}}
{const _r=render;render=function(){const r=_r.apply(this,arguments);setTimeout(()=>{try{lkFirePaint();}catch(e){}},0);return r;};}
setInterval(()=>{try{lkFirePaint();}catch(e){}},400);window.addEventListener("resize",()=>{try{lkFirePaint();}catch(e){}});
/* วีรชนชีวภาพ: the Avatar that takes no effect from the other side's Magic is not a choice for their React Magic when it uses an ability
   either (เชาว์ปัญญาลิง and the like) — only the summon was covered */
{const _r=reactOptions;reactOptions=function(p,ev){const r=_r.apply(this,arguments);try{if(ev&&ev.kind==="ability"&&ev.unit&&findUnit(ev.unit.uid)&&magicProof(ev.unit,p))return r.filter(i=>C(i).type!=="Magic");}catch(e){}return r;};}
/* พญายม With The Shotgun in the deck builder: สุวาน comes in with it (the builder's own Only #1 check sent สุวาน away) */
{const _ad=bdAdd;bdAdd=function(p){try{if(p==="CC01-011"||p==="SD03-005"){const others=BD.deck.main.filter(([q])=>CARDS[q]&&CARDS[q].ex==="Only #1"&&q!=="CC01-011"&&q!=="SD03-005");
      if(!others.length&&(p==="CC01-011"||bdCount("CC01-011"))){const why=dbCanAdd(p);if(why){zwToast(why);return;}if(!bdCount(p))BD.deck.main.push([p,1]);
        if(p==="CC01-011"&&!bdCount("SD03-005")){const w2=dbCanAdd("SD03-005");if(!w2){BD.deck.main.push(["SD03-005",1]);zwToast("ใส่ สุวาน ให้ด้วยแล้ว (คู่กับ พญายม)");}else zwToast("ต้องใส่ สุวาน ด้วย: "+w2);}return;}}}catch(e){console.warn(e);}
  return _ad.apply(this,arguments);};}
/* พระอิศวร วีลแชร์: a "พระอิศวร" of ours destroyed on the other side's Avatar Zone (พระอิศวร นักเต้น gives itself away) lands in our Hell —
   the วีลแชร์ in our hand was not asked. And one that lands in the other side's Hell does not count. */
if(XC["BT09-001"]){const _h=XC["BT09-001"].handAllyDied;XC["BT09-001"].handAllyDied=async function(p,i,u){if(!G.players[p].hell.some(x=>x.uid===u.uid))return;return _h.apply(this,arguments);};}
{const _xd=xDestroyed;xDestroyed=async function(p,u,why,byP){const r=await _xd.apply(this,arguments);try{const o=opp(p),O=G.players[o];
    if(!G.over&&u&&O.hell.some(x=>x.uid===u.uid))for(const i of O.hand.filter(x=>x.print==="BT09-001"))if(!G.over)await XC["BT09-001"].handAllyDied(o,i,u,why,byP);}catch(e){console.warn(e);}return r;};}
NOTICES.unshift({id:"2569-10-24r",title:"อัปเดต 24 ต.ค. 2569 (รอบ 18)",groups:[["คู่หู (Link)",["กดลิงก์แล้ว มีกรอบไฟล้อมการ์ดคู่หูทั้ง 2 ใบเป็นกรอบเดียว (ทั้งฝั่งเราและฝั่งตรงข้าม)"]],
  ["แก้บั๊กการ์ด",["วีรชนชีวภาพ: Avatar ที่ไม่รับผล Magic ฝ่ายตรงข้าม ใช้ความสามารถแล้วโดน React Magic (เช่น เชาว์ปัญญาลิง) ไม่ได้",
    "พญายม With The Shotgun: กดใส่เด็คแล้ว สุวาน เข้ามาด้วยอัตโนมัติ (เดิมหน้าจัดเด็คกันไม่ให้ใส่ สุวาน)",
    "พระอิศวร วีลแชร์: พระอิศวร นักเต้น ที่ย้ายไปฝั่งตรงข้ามแล้วถูกทำลาย (ลงนรกเรา) ก็อัญเชิญ วีลแชร์ ได้"]]]});

/* ==== v294 ==== */
/* ของขวัญจากโอตะ: the draw said nothing (the card just appeared in the hand), and the card worn on a "ไอดอล" any other way (from the Deck or
   Hell by an ability) did not draw at all. Each new wearer draws once, with a line in the log. */
async function otaDraw(q,u,m){if(G.over)return;m.otaW=u.uid;if(!G.players[q].deck.length)return;log(`ของขวัญจากโอตะ (สวมใส่ ${nm(u)}): ${PN(q)}จั่ว 1 ใบ`,xcls(q));await drawCards(q,1,"ของขวัญจากโอตะ");render();}
if(XM["BT04-054"])XM["BT04-054"].worn=async function(p,t,inst){const m=t&&(t.mods||[]).find(x=>x.uid===inst.uid);if(!m||m.otaW===t.uid||!hasName(t,"ไอดอล"))return;const f=findUnit(t.uid);await otaDraw(f?f.p:p,t,m);};
async function otaSweep(){if(!G||!G.players||G.over)return;for(const q of [0,1])for(const u of G.players[q].field.slice())if(hasName(u,"ไอดอล"))for(const m of (u.mods||[]).slice())if(m.print==="BT04-054"&&m.otaW!==u.uid&&!G.over)await otaDraw(q,u,m);}
/* a game already running when this update came: the worn copies count as drawn */
{let seeded=false;const seed=()=>{if(seeded||!G||!G.players)return;seeded=true;for(const Q of G.players)for(const u of Q.field)for(const m of u.mods||[])if(m.print==="BT04-054"&&m.otaW==null)m.otaW=u.uid;};
  const _rt=runTriggers;runTriggers=async function(){seed();const r=await _rt.apply(this,arguments);try{if(!netGuest())await otaSweep();}catch(e){console.warn(e);}return r;};
  const _ng=newGame;newGame=function(){seeded=true;return _ng.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-24s",title:"อัปเดต 24 ต.ค. 2569 (รอบ 19)",groups:[["แก้บั๊กการ์ด",["ของขวัญจากโอตะ: สวมใส่ ไอดอล แล้วจั่ว 1 ใบ มีข้อความแจ้งใน log — และสวมด้วยวิธีอื่น (จาก Deck / นรก ด้วยความสามารถการ์ด) ก็จั่วด้วย"]]]});

/* ==== v295 ==== */
/* ตรีศูล ไตรตัน: any Land that counts as "บึงทมิฬ" (วิหารเจ้าสมุทร too) can be the one taken from the Deck — only บึงทมิฬ itself could */
const isSwampLand=i=>!!i&&C(i).type==="Magic"&&C(i).subtype==="Land"&&(i.print==="SD05-014"||(typeof X_NAMES!=="undefined"&&(X_NAMES[i.print]||[]).includes("บึงทมิฬ"))||hasName(i,"บึงทมิฬ"));
tridentWhy=function(p,u){if(G.active!==p||G.phase!=="main")return "สั่งใช้ได้ใน Main Phase ของเรา";if(G.players[p].used.Land)return "ใช้ Land Magic ไปแล้วในเทิร์นนี้";
  if(!G.players[p].deck.some(isSwampLand))return "ไม่มี บึงทมิฬ ใน Deck";if(!u.mods.some(m=>m.print==="SD05-018"))return "ไม่ได้สวม ตรีศูล";return null;};
NET_ORIG.trident=async function(p,uid){const P=G.players[p],u=P.field.find(x=>x.uid===uid);if(!u||tridentWhy(p,u))return false;
  const seen=new Set(),pool=P.deck.filter(i=>isSwampLand(i)&&!seen.has(i.print)&&seen.add(i.print));
  const land=pool.length===1?pool[0]:await pickFrom(p,pool,"ตรีศูล ไตรตัน: เลือก Land บึงทมิฬ จาก Deck",{min:1});
  if(!land||!P.deck.includes(land)||!findUnit(u.uid))return false;
  const m=u.mods.find(x=>x.print==="SD05-018");if(!m)return false;u.mods=u.mods.filter(x=>x!==m);toHell(p,m);
  P.deck.splice(P.deck.indexOf(land),1);shuffle(P.deck);P.used.Land=true;placeLand(p,land);
  log(`${PN(p)}ส่ง ตรีศูล ไตรตัน ลงนรก — วาง Land ${C(land).name} จาก Deck`,p===AI?"ai":"me");
  if(p===AI)await reveal(land,{title:(PN(AI)+"วาง Land!"),owner:AI});
  try{const X=XM[land.print];if(X&&X.placed)await X.placed(p,G.lands.find(l=>l.uid===land.uid));}catch(e){console.warn(e);}
  render();save();return true;};
NOTICES.unshift({id:"2569-10-24t",title:"อัปเดต 24 ต.ค. 2569 (รอบ 20)",groups:[["แก้บั๊กการ์ด",["ตรีศูล ไตรตัน: เลือก วิหารเจ้าสมุทร (นับเป็นชื่อ บึงทมิฬ) จาก Deck ได้ — มีหลายแบบให้เลือกเอง"]]]});

/* ==== v296 ==== */
/* Every card goes to its owner's Hell. G.cardOwner remembers, from the deal, whose deck each card came from — a card taken from the other
   side (โกเอมอน steals a Magic from their Hell, a card taken into the hand or put on our Magic Zone …) went to the Hell of whoever held it. */
function ownSeed(){if(!G||!G.players||G.cardOwner)return;const M={};
  for(const q of [0,1]){const Q=G.players[q];for(const k of ["deck","hand","life","hell","field","cons","mz","dark"])for(const c of Q[k]||[])if(c&&c.uid!=null&&M[c.uid]==null)M[c.uid]=q;}
  G.cardOwner=M;}
{const _ng=newGame;newGame=function(){const r=_ng.apply(this,arguments);try{ownSeed();}catch(e){}return r;};}
const cardOwnerOf=c=>{try{const o=G&&G.cardOwner&&c?G.cardOwner[c.uid]:null;return o===0||o===1?o:null;}catch(e){return null;}};
{const _th=toHell;toHell=function(p,inst){const o=cardOwnerOf(inst);if(o!=null&&(o!==p||(inst.own!=null&&inst.own!==o)))return _th.call(this,o,Object.assign({},inst,{own:o}));return _th.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-24u",title:"อัปเดต 24 ต.ค. 2569 (รอบ 21)",groups:[["แก้บั๊กการ์ด",["การ์ดที่เอามาจากฝ่ายตรงข้าม (เช่น Magic ที่ โกเอมอน ขโมยจากนรกฝ่ายตรงข้าม) ใช้แล้ว / ทิ้ง / ถูกทำลาย จะลงนรกของเจ้าของเดิม — เดิมลงนรกคนที่ถืออยู่"]]]});

/* ==== v297 ==== */
/* ONLINE: the host's Magic was shown to the friend twice — first in the React offer ("ตอบโต้ไหม?" with the card), then again as "ใช้ Magic!"
   when its effect began. A card the friend has just seen in a popup is not shown again. */
setTimeout(()=>{try{const _cs=humanAgent.castSeen;humanAgent.castSeen=async function(inst){try{if(inst&&cvShown(inst.uid))return true;}catch(e){}return _cs.apply(this,arguments);};}catch(e){}},30);
/* offline and for the host the same: the bot's "ใช้ Magic!" is not shown again after its card was in our React offer */
{const _ar=aiCastReveal;aiCastReveal=async function(p,inst){try{if(inst&&cvShown(inst.uid))return;}catch(e){}return _ar.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-24v",title:"อัปเดต 24 ต.ค. 2569 (รอบ 22)",groups:[["ออนไลน์",["Magic ของอีกฝ่าย: ถ้าเห็นการ์ดแล้วในหน้าต่าง React (ตอบโต้ไหม?) จะไม่ขึ้นหน้าต่าง \"ใช้ Magic!\" ซ้ำอีกรอบตอนผลการ์ดทำงาน"]]]});

/* ==== v298 ==== */
/* ขอให้ทั้งตัวมีแต่--- (and every React offered in a fight): the offer showed OUR fighting Avatar big, as if the card would hit it — it
   shows the other side's Avatar now ("X ต่อสู้กับ Y"), the one the card is used on */
setTimeout(()=>{try{const _cr=humanAgent.chooseReact;humanAgent.chooseReact=async function(ev,opts){try{if(ev&&ev.kind==="fight"&&ev.unit&&ev.foe){
      const fu=findUnit(ev.unit.uid),ff=findUnit(ev.foe.uid);const mine=fu&&fu.p===HUMAN?ev.unit:ff&&ff.p===HUMAN?ev.foe:null,theirs=mine===ev.unit?ev.foe:ev.unit;
      if(mine&&theirs&&findUnit(theirs.uid)){const choices=[...opts.map((i,k)=>({v:"r"+k,cls:"rv-react",icon:ICON.React,label:"ใช้ "+C(i).name})),{v:"no",cls:"rv-like",icon:ICON.Like,label:"ผ่าน"}];
        const v=await reveal(theirs,{title:`${nm(theirs)} ต่อสู้กับ ${nm(mine)}`,owner:findUnit(theirs.uid).p,unit:true,ask:"เรามีการ์ด React ตอบโต้ได้ (ใช้กับ Avatar ฝ่ายตรงข้ามที่กำลังต่อสู้)",choices});
        const m=/^r([0-9]+)$/.exec(String(v));return m?opts[+m[1]]:null;}}}catch(e){console.warn(e);}return _cr.apply(this,arguments);};}catch(e){}},40);
/* the card itself: the other side's fighting Avatar is always found, whoever asked */
if(XR["CC01-046"]){XR["CC01-046"].run=async(p,i,ev)=>{const xf=G.xfight||{};const cs=[ev.attacker,ev.foe,xf.a,xf.t,ev.unit].filter(u=>u&&findUnit(u.uid)&&findUnit(u.uid).p!==p);const fs=[...new Set(cs.map(u=>findUnit(u.uid).u))];
  const t=fs.length===1?fs[0]:fs.length?await pickFrom(p,fs,"ขอให้ทั้งตัวมีแต่---: เลือก Avatar ฝ่ายตรงข้ามที่กำลังต่อสู้"):null;if(!t)return;const f=findUnit(t.uid);if(!f)return;
  const b=xBase(t,f.p)!=null?xBase(t,f.p):(C(t).power||0);await xBuff(t,-b,"ขอให้ทั้งตัวมีแต่---",{fight:true});log(`${nm(t)} POWER ตั้งต้นเป็น 0`,xcls(p));};}
NOTICES.unshift({id:"2569-10-24w",title:"อัปเดต 24 ต.ค. 2569 (รอบ 23)",groups:[["แก้บั๊กการ์ด",["ขอให้ทั้งตัวมีแต่---: หน้าต่างถาม React ตอนต่อสู้ แสดง Avatar ฝ่ายตรงข้ามที่การ์ดจะไปใช้ใส่ — เดิมแสดง Avatar ของเราเอง ดูเหมือนจะใส่ฝั่งเรา"]]]});

/* ==== v299 ==== */
/* ช่วยโลกใบนี้ไว้: 4 GEM, no colour (the data had 1) */
for(const o of [CARDS["BT02-041"],CARD_DB.find(c=>c.print==="BT02-041")])if(o){o.gem=4;delete o.gemColor;}
/* ดาบศักดิ์สิทธิ์ อาลอนไดร์ท: POWER +1 as printed (an older patch had made it +2) */
for(const o of [CARDS["BT05-064"],CARD_DB.find(c=>c.print==="BT05-064")])if(o&&o.text)o.text=o.text.replace("ใบนี้ POWER +2","ใบนี้ POWER +1");
if(XMOD["BT05-064"])XMOD["BT05-064"].pow=()=>1;
NOTICES.unshift({id:"2569-10-24x",title:"อัปเดต 24 ต.ค. 2569 (รอบ 24)",groups:[["แก้ข้อมูลการ์ด",["ช่วยโลกใบนี้ไว้: ใช้ 4 GEM ไร้สี (เดิม 1)","ดาบศักดิ์สิทธิ์ อาลอนไดร์ท: POWER +1 (เดิม +2)"]]]});

/* ==== v300 ==== */
/* Skill : Second Energy (the boss's ruling): losing a fight to the other side's Avatar counts as leaving the field by their card — it can be
   saved too, whoever attacked */
{const X=XR["BT09-060"];if(X&&X.save){const _s=X.save;X.save=async function(q,i,u,p,why,how){if(/แพ้การต่อสู้|เสมอ/.test(String(why||""))&&q===p){
    const keep=G.xsrc;G.xsrc={p:opp(q),kind:"fight"};try{return await _s.call(this,q,i,u,p,"ต่อสู้",how);}finally{G.xsrc=keep;}}
  return _s.apply(this,arguments);};}}
NOTICES.unshift({id:"2569-10-24y",title:"อัปเดต 24 ต.ค. 2569 (รอบ 25)",groups:[["แก้บั๊กการ์ด",["Skill : Second Energy: Avatar เรื่องราว ที่แพ้การต่อสู้ (ทั้งตอนโจมตีและตอนถูกโจมตี) ใช้ป้องกันไม่ให้ออกจากสนามได้"]]]});

/* ==== v301: จับคู่ทันที, made sturdier ====
   What went wrong on the website: (1) "is this player still here?" compared the server's clock with the phone's — on a phone whose clock is
   off, players who had left long ago still looked present and were claimed, and the search then waited for nobody; (2) a player who was
   setting up a match could still be claimed by a third one, so two searches waited on each other; (3) a claim that nobody answered held the
   search for 45 seconds with "พบคู่แข่ง" on screen.
   Now: times are read on the server's clock; claiming the other player also marks us taken in the same step (nobody can claim a player who is
   busy); a player must have answered in the last 25 s to be claimed; a match that does not start quickly is dropped without a word and the
   search goes on; the bar says "กำลังหาคู่แข่ง…" until the game really begins; a hidden page leaves the queue and comes back when shown. */
const MQ_LIVE=25000;
const MQ2={pairing:null,tried:new Set(),hide:0,beatT:0,waitT:0,hideT:0};
mqFS=async function(){const B="https://www.gstatic.com/firebasejs/10.12.2/";
  const [{getApp},F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-firestore.js")]);
  const fs=F.getFirestore(getApp()),me=ONL.user.uid,Q=F.collection(fs,"queue"),mine=F.doc(fs,"queue",me);
  const ms=v=>v&&typeof v.toMillis==="function"?v.toMillis():0;let off=0,cache=null,unL=null;
  const rows=s=>{const out=[];s.forEach(d=>{const x=d.data();out.push({uid:x.uid,name:x.name,t:ms(x.t),seen:ms(x.seen),room:x.room||null,by:x.by||null});});return out.sort((p,q)=>p.t-q.t);};
  const api={me,beatMs:8000,scanMs:1500,nowS:()=>Date.now()+off,
    async join(name){const t0=Date.now();await F.setDoc(mine,{uid:me,name,t:F.serverTimestamp(),seen:F.serverTimestamp(),room:null,by:null});
      try{const d=await F.getDoc(mine),t1=Date.now(),st=d.exists()?ms(d.data().t):0;if(st)off=st-(t0+t1)/2;}catch(e){}},
    async beat(){await F.updateDoc(mine,{seen:F.serverTimestamp()});},
    async myT(){const d=await F.getDoc(mine);return d.exists()&&d.data().t?ms(d.data().t):api.nowS();},
    live(){if(unL)return;const q=F.query(Q,F.where("t",">",F.Timestamp.fromMillis(api.nowS()-MQ_WAIT)),F.orderBy("t","desc"),F.limit(60));
      unL=F.onSnapshot(q,s=>{cache=rows(s);},e=>{netWarn("queue-live",e);try{unL&&unL();}catch(x){}unL=null;cache=null;});},
    async list(){if(cache)return cache;const s=await F.getDocs(F.query(Q,F.where("t",">",F.Timestamp.fromMillis(api.nowS()-MQ_WAIT)),F.orderBy("t","desc"),F.limit(60)));return rows(s);},
    /* one step: the other player is ours only if they are free and we are still free */
    async pair(uid,code){return await F.runTransaction(fs,async tx=>{const r=F.doc(fs,"queue",uid),a=await tx.get(r),b=await tx.get(mine);
        if(!a.exists()||a.data().room||!b.exists()||b.data().room)return false;tx.update(r,{room:code,by:me});tx.update(mine,{room:code,by:me});return true;});},
    async claim(uid,code){return api.pair(uid,code);},
    watch(f){return F.onSnapshot(mine,d=>{if(d.exists())f(d.data());},e=>netWarn("queue",e));},
    async leave(){try{unL&&unL();}catch(e){}unL=null;cache=null;try{await F.deleteDoc(mine);}catch(e){}}};
  return api;};
/* the test channel (two tabs, ?net=bc) with the same rules */
mqBC=function(){const ch=new BroadcastChannel("botcg-queue"),me=netTabId(),mine={t:Date.now(),room:null,by:null,busy:false},peers=new Map(),pend=new Map();let wf=null;
  const send=()=>{try{ch.postMessage({kind:"q",uid:me,t:mine.t,name:MQ.name,seen:Date.now(),room:mine.room});}catch(e){}};
  ch.onmessage=e=>{const m=e.data;if(!m)return;
    if(m.kind==="q"&&m.uid!==me)peers.set(m.uid,m);
    if(m.kind==="gone")peers.delete(m.uid);
    if(m.kind==="claim"&&m.to===me){const ok=!mine.room&&!mine.busy&&MQ.on&&!MQ2.hide;if(ok){mine.room=m.room;mine.by=m.from;send();}ch.postMessage({kind:ok?"ok":"no",to:m.from,from:me,id:m.id});if(ok&&wf)wf({room:mine.room,by:mine.by});}
    if((m.kind==="ok"||m.kind==="no")&&m.to===me&&pend.has(m.id)){const r=pend.get(m.id);pend.delete(m.id);r(m.kind==="ok");}};
  const api={me,beatMs:2000,scanMs:1200,nowS:()=>Date.now(),
    async join(){mine.t=Date.now();mine.room=null;mine.by=null;mine.busy=false;send();},async beat(){send();},async myT(){return mine.t;},live(){},
    async list(){return [...peers.values()].map(p=>({uid:p.uid,name:p.name,t:p.t,seen:p.seen,room:p.room||null}));},
    async pair(uid,code){if(mine.room||mine.busy)return false;mine.busy=true;const id=Math.random().toString(36).slice(2);
      const ok=await new Promise(res=>{pend.set(id,res);ch.postMessage({kind:"claim",to:uid,from:me,room:code,id});setTimeout(()=>{if(pend.has(id)){pend.delete(id);res(false);}},2000);});
      mine.busy=false;if(ok){mine.room=code;mine.by=me;send();}return ok;},
    async claim(uid,code){return api.pair(uid,code);},
    watch(f){wf=f;return ()=>{wf=null;};},async leave(){try{ch.postMessage({kind:"gone",uid:me});ch.close();}catch(e){}}};
  return api;};
mqStart=async function(deck,keepT0){
  if(typeof tcStartQuickMatch==="function")return tcStartQuickMatch(deck);
  if(MQ.on||!netAvail())return;netReset();
  Object.assign(MQ,{bar:true,on:true,t0:keepT0||Date.now(),deck,claimed:false,found:null,foundAt:0,pendRoom:null,msg:"",name:netName(),lastBeat:Date.now()});
  MQ2.pairing=null;MQ2.tried=new Set();MQ2.hide=0;if(!keepT0)showHome();mqBarPaint();
  try{MQ.api=NET_DEV?mqBC():await mqFS();await MQ.api.join(MQ.name);MQ.myT=await MQ.api.myT();if(MQ.api.live)MQ.api.live();
    MQ.un=MQ.api.watch(d=>{if(!d||!d.room||!MQ.api||d.by===MQ.api.me||!MQ.on||MQ.claimed||MQ2.pairing||MQ2.tried.has(d.room))return;if(MQ_BUSY)MQ.pendRoom=d.room;else mqGuest2(d.room);});}
  catch(e){netWarn("queue",e);MQ.msg=netErrText(e);MQ.on=false;mqBarPaint();return;}
  clearInterval(MQ.loop);MQ.loop=setInterval(mqTick,MQ.api.scanMs);
  clearInterval(MQ2.beatT);MQ2.beatT=setInterval(()=>{if(MQ.on&&MQ.api&&!MQ2.hide&&!MQ2.pairing&&!MQ.claimed)MQ.api.beat().catch(()=>{});},MQ.api.beatMs||8000);
  mqTick();};
mqTick=async function(){if(!MQ.on||!MQ.api||MQ_BUSY||MQ.claimed||MQ.found||MQ2.pairing||MQ2.hide)return;MQ_BUSY=true;
  try{mqBarPaint();
    if(Date.now()-MQ.t0>MQ_WAIT){await mqBot();return;}
    const now=MQ.api.nowS?MQ.api.nowS():Date.now();
    const L=(await MQ.api.list()).filter(x=>x.uid!==MQ.api.me&&!x.room&&x.seen>now-MQ_LIVE&&x.t&&x.t<MQ.myT);
    for(const x of L.slice(0,2)){if(!MQ.on||MQ.pendRoom||MQ2.pairing)break;await netCreate();
      if(!MQ.on||MQ.pendRoom||MQ2.pairing){mqDrop();break;}if(!NET.code){netReset();break;}
      const ok=MQ.api?await MQ.api.pair(x.uid,NET.code).catch(e=>{netWarn("pair",e);return false;}):false;
      if(ok&&MQ.on){MQ.claimed=true;mqHost2(x);break;}mqDrop();if(!MQ.on)break;}}
  catch(e){netWarn("tick",e);}
  finally{MQ_BUSY=false;if(MQ.pendRoom){const r=MQ.pendRoom;MQ.pendRoom=null;if(MQ.on&&!MQ.claimed&&!MQ2.pairing)mqGuest2(r);}}};
/* a match being set up — nothing on screen changes until the game starts */
function mqHost2(x){MQ2.pairing={role:"host",at:Date.now(),code:NET.code};NET.match=true;if(NET.room){NET.room.me.deckId=MQ.deck.id;NET.room.me.ready=true;}mqWatchPair();mqBarPaint();}
async function mqGuest2(code){if(!code||MQ2.tried.has(code))return;MQ2.tried.add(code);MQ2.pairing={role:"guest",at:Date.now(),code};mqWatchPair();mqBarPaint();
  try{await netJoin(code);}catch(e){netWarn("join",e);}if(MQ2.pairing&&MQ2.pairing.code===code)NET.match=true;mqBarPaint();}
function mqWatchPair(){clearInterval(MQ2.waitT);MQ2.waitT=setInterval(()=>{const pr=MQ2.pairing;if(!pr){clearInterval(MQ2.waitT);return;}
    if(!MQ.bar||NET.on||NET.inGame||MQ.msg){clearInterval(MQ2.waitT);MQ2.pairing=null;return;}
    const age=Date.now()-pr.at,R=NET.room;
    if(R&&R.err&&age>1500){mqRequeue2();return;}
    if((!R||!R.peer)&&age>12000){mqRequeue2();return;}
    if(age>(R&&R.peer&&R.me&&R.me.ready?45000:25000))mqRequeue2();},1000);}
/* drop the match quietly and keep searching (a new place in line: we are the newest now, so we claim the next player who is free) */
function mqRequeue2(){clearInterval(MQ2.waitT);MQ2.pairing=null;MQ.claimed=false;MQ.found=null;MQ.pendRoom=null;
  try{mqDrop();}catch(e){}
  if(!MQ.bar||MQ.msg)return;
  if(!MQ.on||!MQ.api){const t0=MQ.t0,d=MQ.deck;MQ.on=false;mqStart(d,t0);return;}
  MQ.api.join(MQ.name).then(async()=>{if(MQ.api)MQ.myT=await MQ.api.myT();}).catch(e=>netWarn("queue",e));mqBarPaint();}
mqRequeue=mqRequeue2;
{const _s=mqStop;mqStop=async function(){if(typeof TC_NET!=="undefined"&&TC_NET.matchQueue){TC_NET.matchQueue.on=false;TC_NET.matchQueue=null;}clearInterval(MQ2.beatT);clearTimeout(MQ2.hideT);return _s.apply(this,arguments);};}
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("#mqBar [data-mqb='cancel']");if(b){clearInterval(MQ2.waitT);MQ2.pairing=null;}},true);
/* a hidden page cannot play: it leaves the queue (after a few seconds) and comes back when shown again */
document.addEventListener("visibilitychange",()=>{try{if(!MQ.bar||!MQ.on||!MQ.api)return;
  if(document.hidden){clearTimeout(MQ2.hideT);MQ2.hideT=setTimeout(()=>{if(document.hidden&&MQ.on&&MQ.api&&!MQ2.pairing&&!MQ.claimed){MQ2.hide=1;MQ.api.leave().catch(()=>{});}},4000);}
  else{clearTimeout(MQ2.hideT);if(MQ2.hide){MQ2.hide=0;MQ.api.join(MQ.name).then(async()=>{if(MQ.api){MQ.myT=await MQ.api.myT();if(MQ.api.live)MQ.api.live();}}).catch(e=>netWarn("queue",e));}}}catch(e){}});
NOTICES.unshift({id:"2569-10-24z",title:"อัปเดต 24 ต.ค. 2569 (รอบ 26)",groups:[["จับคู่ทันที",["จับคู่เร็วขึ้นและเสถียรขึ้น — ไม่จับคู่กับผู้เล่นที่ออกไปแล้ว ถ้าอีกฝ่ายไม่พร้อม ระบบหาคนใหม่ให้เองทันที",
  "แถบด้านบนขึ้น \"กำลังหาคู่แข่ง…\" จนกว่าเกมจะเริ่มจริง (ไม่ขึ้นว่าเจอใครแล้วค้าง)","ระหว่างหาคู่ ต้องเปิดหน้าเกมค้างไว้ — ถ้าสลับไปแอปอื่น ระบบพักคิวไว้ กลับมาแล้วหาต่อเอง"]]]});

/* ==== v302 ==== */
/* คู่หู: a partner coming onto the Avatar Zone moves next to its partner at once — in the picture too. The rows keep their places through
   the turn (v176), so the swap is made in that kept order as well; a card that stood between them takes the partner's old place. */
lkArrange=function(p){try{const P=G.players[p],F=P.field,isTok=u=>C(u).type==="Token",byId=new Map(F.map(u=>[u.uid,u]));
    const ids=F.filter(u=>!isTok(u)).map(u=>u.uid);if(ids.length<2)return false;
    let L=(FLAY.t[p]===G.turnNo&&Array.isArray(FLAY.L[p])&&FLAY.L[p].length)?FLAY.L[p].slice():ids.slice();
    const on=new Set(ids);L=L.map(x=>x&&on.has(x)?x:null);for(const id of ids)if(!L.includes(id)){const h=L.indexOf(null);if(h>=0)L[h]=id;else L.push(id);}
    const pr=(x,y)=>!!x&&!!y&&x!==y&&lkPair(byId.get(x),byId.get(y));let moved=false;
    for(let i=0;i<L.length;i++){if(!L[i]||pr(L[i],L[i-1])||pr(L[i],L[i+1]))continue;
      const j=L.findIndex((x,k)=>k!==i&&x&&pr(L[i],x)&&!pr(x,L[k-1])&&!pr(x,L[k+1]));if(j<0)continue;
      const t=i+1<L.length?i+1:i-1;if(t<0||t===j)continue;const tmp=L[t];L[t]=L[j];L[j]=tmp;moved=true;}
    if(!moved)return false;while(L.length&&L[L.length-1]===null)L.pop();
    FLAY.L[p]=L;FLAY.t[p]=G.turnNo;const ord=new Map(L.filter(Boolean).map((id,k)=>[id,k]));
    P.field=[...F.filter(u=>!isTok(u)).sort((x,y)=>ord.get(x.uid)-ord.get(y.uid)),...F.filter(isTok)];return true;}catch(e){console.warn(e);return false;}};
/* … and a Link shows as one chain joining the two cards (instead of the fire frame) */
function lkChainSVG(w,h){const r=h/2,n=Math.max(3,Math.round(w/(h*0.95))),st=w/n,sw=Math.max(1.6,h*0.16);let rings="",bars="";
  for(let k=0;k<=n;k++){const x=k*st;if(k%2===0)rings+=`<ellipse cx="${x.toFixed(1)}" cy="${r}" rx="${(st*0.66).toFixed(1)}" ry="${(r*0.62).toFixed(1)}" fill="none" stroke="#262a31" stroke-width="${(sw+1.8).toFixed(1)}"/><ellipse cx="${x.toFixed(1)}" cy="${r}" rx="${(st*0.66).toFixed(1)}" ry="${(r*0.62).toFixed(1)}" fill="none" stroke="url(#lkMetal)" stroke-width="${sw.toFixed(1)}"/>`;
    else bars+=`<rect x="${(x-st*0.62).toFixed(1)}" y="${(r-r*0.26).toFixed(1)}" width="${(st*1.24).toFixed(1)}" height="${(r*0.52).toFixed(1)}" rx="${(r*0.26).toFixed(1)}" fill="url(#lkMetal)" stroke="#262a31" stroke-width="1.1"/>`;}
  return `<svg viewBox="${(-st*0.7).toFixed(1)} 0 ${(w+st*1.4).toFixed(1)} ${h}" width="${(w+st*1.4).toFixed(1)}" height="${h}" aria-hidden="true">${rings}${bars}</svg>`;}
function lkChainDefs(){if(document.getElementById("lkDefs"))return;const s=document.createElementNS("http://www.w3.org/2000/svg","svg");s.id="lkDefs";s.setAttribute("width","0");s.setAttribute("height","0");s.style.position="absolute";
  s.innerHTML='<defs><linearGradient id="lkMetal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#c3cad3"/><stop offset=".55" stop-color="#8d96a1"/><stop offset="1" stop-color="#e6eaef"/></linearGradient></defs>';document.body.appendChild(s);}
lkFirePaint=function(){let L=$("lkFire");if(!L){L=document.createElement("div");L.id="lkFire";document.body.appendChild(L);}lkChainDefs();
  const want=[];try{const show=G&&G.players&&!G.over&&$("table")&&!$("table").hidden;if(show){const A=lkArm();
    for(const q of [0,1]){const F=G.players[q].field,seen=new Set(),mat=q===HUMAN?"#mat0":"#mat1";
      for(const u of F)for(const x of F){if(u===x||seen.has(u.uid)||seen.has(x.uid)||!A[u.uid]||!A[x.uid]||!lkPair(u,x))continue;seen.add(u.uid);seen.add(x.uid);
        const eu=document.querySelector(`${mat} [data-uid="${u.uid}"]`),ex=document.querySelector(`${mat} [data-uid="${x.uid}"]`);if(!eu||!ex)continue;
        let r1=eu.getBoundingClientRect(),r2=ex.getBoundingClientRect();if(!r1.width||!r2.width)continue;if(r2.left<r1.left){const t=r1;r1=r2;r2=t;}
        const h=Math.max(10,Math.round(r1.width*0.27)),x1=r1.right-r1.width*0.24,x2=r2.left+r2.width*0.24,y=r1.top+r1.height*0.24-h/2;
        if(x2-x1<6)continue;want.push({k:"c:"+u.uid+":"+x.uid,l:x1,t:y,w:x2-x1,h});}}}}catch(e){}
  const have=new Map([...L.children].map(e=>[e.dataset.k,e]));for(const [k,e] of have)if(!want.some(w=>w.k===k))e.remove();
  for(const w of want){let e=have.get(w.k);if(!e){e=document.createElement("div");e.className="lk-chain";e.dataset.k=w.k;L.appendChild(e);}
    const sig=Math.round(w.w)+"x"+w.h;if(e.dataset.sig!==sig){e.dataset.sig=sig;e.innerHTML=lkChainSVG(Math.round(w.w),w.h);}
    Object.assign(e.style,{left:w.l+"px",top:w.t+"px",width:w.w+"px",height:w.h+"px"});}};
/* เชาว์ปัญญาลิง (and Skill : Hypersense): the other side's AUTOMATIC abilities can be answered too — when one of their Avatars' "อัตโนมัติ"
   abilities is about to work (จอมหักกระดูก in a fight, an attack trigger, an End Phase trigger …), the React is offered; used, that ability
   does not happen and the Avatar has no abilities at all (continuous, activated, automatic) until the end of this turn only. */
const ABIL_RX=new Set(["BT04-050","BT09-059"]);
async function autoAbilWindow(p,u){try{if(!G||!G.players||G.over||!u||noAbil(u))return false;const o=opp(p),O=G.players[o];if(O.used.React||O.noReact===G.turnNo)return false;
    if(!O.hand.some(i=>ABIL_RX.has(i.print)))return false;const ev={kind:"ability",unit:u,card:u,by:p,abil:"อัตโนมัติ"};if(!reactOptions(o,ev).length)return false;
    await xReactWindow(o,ev);if(ev.cancelled){log(`ความสามารถอัตโนมัติของ ${nm(u)} ถูกยกเลิก`,"sys");render();return true;}}catch(e){console.warn(e);}return false;}
{const AUTO_HOOKS={atk:1,summoned:1,kill:1,afterFight:1,fight:1,atked:1,linkEnter:1,end:1,bstart:1,mstart:1,foeAtk:3,allyKill:3,allyAtk:3,allyDied:3};
  for(const h of Object.values(XC)){if(!h)continue;for(const [k,idx] of Object.entries(AUTO_HOOKS)){const f=h[k];if(typeof f!=="function"||f.__aw)continue;
    const w=async function(...a){const u=a[idx];let fu=null;try{fu=u&&u.uid!=null?findUnit(u.uid):null;}catch(e){}
      if(fu&&fu.u===u&&XC[u.print]===h&&await autoAbilWindow(fu.p,u))return;return f.apply(this,a);};w.__aw=1;h[k]=w;}}}
NOTICES.unshift({id:"2569-10-24za",title:"อัปเดต 24 ต.ค. 2569 (รอบ 27)",groups:[
  ["คู่หู (Link)",["ลงการ์ดคู่หู ระบบย้ายมาวางติดกับคู่ของมันทันที (การ์ดที่คั่นกลางย้ายไปแทนที่)","กดลิงก์แล้ว มีโซ่เชื่อมการ์ดคู่หูทั้ง 2 ใบ (แทนกรอบไฟ)"]],
  ["แก้ไข",["หนึ่งเดียวเพื่อทุกอย่าง: POWER ที่เพิ่มอยู่ แสดงเป็นป้ายกลางการ์ดเหมือนป้ายสถานะอื่น (เอาป้ายมุมและป้ายดาบออก)"]],
  ["แก้บั๊กการ์ด",["เชาว์ปัญญาลิง: ใช้ตอบโต้ความสามารถอัตโนมัติของ Avatar ฝ่ายตรงข้ามได้ด้วย (เช่น จอมหักกระดูก ตอนต่อสู้) — Avatar ใบนั้นเสียความสามารถทุกแบบ (ต่อเนื่อง / สั่งใช้ / อัตโนมัติ) จนจบเทิร์นนั้นเท่านั้น"]]]});

/* ==== v303 ==== */
/* ช่วยโลกใบนี้ไว้ (the boss's ruling): after the LIFE cards are turned up, EVERY เปรต of ours gets เตะไข่ for the turn and the other side
   cannot block its attacks with โล่มนุษย์ — before, only the เปรต summoned after the card had it */
const swOn=u=>{try{if(!u||!G||!G.players||!hasSym(u,"เปรต"))return false;const f=findUnit(u.uid);return !!f&&G.players[f.p].saveWorld===G.turnNo;}catch(e){return false;}};
{const _k=hasKW;hasKW=function(u,k){if(k==="เตะไข่"&&swOn(u))return true;return _k.apply(this,arguments);};}
{const _x=xAtk;xAtk=async function(p,a,ev){try{if(ev&&swOn(a)){ev.noShield=true;}}catch(e){}return _x.apply(this,arguments);};}
/* อีช่า - สาวน้อยคนเก่ง: the จุติ still asks when she comes in; if it was not used then (no other Avatar to give up, no target yet, or
   "ไม่ใช้"), it can be used later with สั่งใช้ — once for this อีช่า: give up one of our other Avatars, then take an opposing Avatar
   คน / เทพ / นรก onto our Avatar Zone (when it leaves, it goes to its owner's Hell) */
const ishaTargets=p=>G.players[opp(p)].field.filter(x=>canTarget(x,p)&&(hasSym(x,"คน")||hasSym(x,"เทพ")||hasSym(x,"นรก"))&&!cantStealX(x,true));
async function ishaUse(p,u,ask){const P=G.players[p],own=P.field.filter(x=>x!==u),ts=ishaTargets(p);if(!own.length||!ts.length||u.ishaDone)return false;
  if(ask&&!(await xYes(p,u,"จุติ อีช่า","เซ่นไหว้ Avatar ใบอื่น 1 ใบ เพื่อควบคุม Avatar คน/เทพ/นรก ของฝ่ายตรงข้ามไหม? (ไม่ใช้ตอนนี้ — กดสั่งใช้ทีหลังได้)",()=>ts.some(t=>keepValue(t,opp(p))>=3))))return false;
  const v=await pickOwn(p,x=>own.includes(x),"อีช่า: เลือก Avatar ที่จะเซ่นไหว้",{kind:"sacrifice",cancellable:true});if(!v||!P.field.includes(v))return false;
  u.ishaDone=true;sacrifice(p,v);render();
  const left=ishaTargets(p);if(!left.length){log("อีช่า: ไม่มี Avatar ฝ่ายตรงข้ามที่เลือกได้แล้ว","sys");return true;}
  const t=await pickOpp(p,x=>left.includes(x),"อีช่า: เลือก Avatar ที่จะควบคุม");if(t&&findUnit(t.uid)){xStealBy=true;try{takeControl(p,t);}finally{xStealBy=null;}log(`อีช่า: ${PN(p)}ควบคุม ${nm(t)}`,xcls(p));render();}
  return true;}
if(XC["BT04-004"])XC["BT04-004"].inc=async(p,u)=>{await ishaUse(p,u,true);};
ABILS.push({print:"BT04-004",zone:"field",label:"สั่งใช้ อีช่า: เซ่นไหว้ 1 ใบ แล้วควบคุม Avatar คน / เทพ / นรก ฝ่ายตรงข้าม",
  why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":u.ishaDone?"ใช้ความสามารถนี้ไปแล้ว":!G.players[p].field.some(x=>x!==u)?"ต้องมี Avatar ใบอื่นให้เซ่นไหว้":!ishaTargets(p).length?"ฝ่ายตรงข้ามไม่มี Avatar คน / เทพ / นรก ที่เลือกได้":null,
  run:async(p,u)=>await ishaUse(p,u,false),bot:p=>ishaTargets(p).some(t=>keepValue(t,opp(p))>=3)});
NOTICES.unshift({id:"2569-10-24zb",title:"อัปเดต 24 ต.ค. 2569 (รอบ 28)",groups:[["แก้บั๊กการ์ด",[
  "ช่วยโลกใบนี้ไว้: หงาย LIFE แล้ว เปรตทุกตัวของเราได้ เตะไข่ จนจบเทิร์น และฝ่ายตรงข้ามใช้ โล่มนุษย์ รับการโจมตีของเปรตแทนไม่ได้ (เดิมได้เฉพาะเปรตที่อัญเชิญหลังใช้การ์ด)",
  "อีช่า - สาวน้อยคนเก่ง: ถ้าไม่ได้ใช้ตอนจุติ กด สั่งใช้ ที่การ์ดได้ทีหลัง (ครั้งเดียว) — เลือก Avatar เราที่จะเซ่นไหว้ แล้วเลือก Avatar คน/เทพ/นรก ฝ่ายตรงข้ามมาควบคุม · ตายแล้วลงนรกเจ้าของเดิม"]]]});

/* ==== v304 ==== */
/* อีช่า - สาวน้อยคนเก่ง (the boss's ruling): only at จุติ, right when she comes in — no สั่งใช้ later. A window lists our Avatars to give up,
   อีช่า herself included (when she is alone she can give up herself); then the opposing Avatar คน / เทพ / นรก comes onto our Avatar Zone. */
{const k=ABILS.findIndex(x=>x&&x.print==="BT04-004"&&x.zone==="field");if(k>=0)ABILS.splice(k,1);}
if(XC["BT04-004"])XC["BT04-004"].inc=async(p,u)=>{const P=G.players[p];if(G.over||!P.field.includes(u))return;const ts=ishaTargets(p);
  if(!ts.length){log("จุติ อีช่า: ฝ่ายตรงข้ามไม่มี Avatar คน / เทพ / นรก ที่เลือกได้","sys");return;}
  let v=null;
  if(p===AI&&!NET.on){if(!ts.some(t=>keepValue(t,opp(p))>=3))return;v=P.field.slice().sort((x,y)=>keepValue(x,p)-keepValue(y,p))[0];}
  else v=await pickFrom(p,P.field.slice(),"จุติ อีช่า: เลือก Avatar ที่จะเซ่นไหว้ (เลือกอีช่าเองได้) — ไม่เลือก = ไม่ใช้",{min:0});
  if(!v||!P.field.includes(v))return;sacrifice(p,v);render();
  const left=ishaTargets(p);if(!left.length){log("อีช่า: ไม่มี Avatar ฝ่ายตรงข้ามที่เลือกได้แล้ว","sys");return;}
  const t=await pickOpp(p,x=>left.includes(x),"อีช่า: เลือก Avatar ที่จะควบคุม");if(t&&findUnit(t.uid)){xStealBy=true;try{takeControl(p,t);}finally{xStealBy=null;}log(`อีช่า: ${PN(p)}ควบคุม ${nm(t)}`,xcls(p));render();}};
NOTICES.unshift({id:"2569-10-24zc",title:"อัปเดต 24 ต.ค. 2569 (รอบ 29)",groups:[["แก้บั๊กการ์ด",["อีช่า - สาวน้อยคนเก่ง: จุติทันทีที่ลงสนาม (ไม่มีสั่งใช้ทีหลัง) — มีหน้าต่างให้เลือก Avatar ที่จะเซ่นไหว้ เลือกอีช่าเองได้ (ไม่มีตัวอื่นก็เซ่นไหว้ตัวเอง) แล้วเลือก Avatar คน/เทพ/นรก ฝ่ายตรงข้ามมาควบคุม"]]]});

/* ==== v305 ==== */
function hospStrip(p,list,say){try{const ns=G.players[p].noSummon;if(!ns||ns.turn!==G.turnNo||!Array.isArray(list))return list;const out=list.filter(i=>C(i).name!==ns.name);
    if(say&&out.length<list.length)log(`โรงบาล: ${ns.name} จ่ายเป็น Cost ได้อย่างเดียว — ไม่มีความสามารถในเทิร์นนี้`,"sys");return out;}catch(e){return list;}}
{const _pe=xPaidEarly;xPaidEarly=function(p,pay,u){return _pe.call(this,p,hospStrip(p,pay,false),u);};}
/* งี่เง่า และ งอแง: both choices in our Main Phase or Battle Phase (เตะไข่ could only be picked in the Battle Phase) */
{const ab=ABILS.find(x=>x&&x.print==="BT06-031");if(ab)ab.run=async(p,u)=>{const v=await choose(p,"งี่เง่า และ งอแง",[{label:"เซ่นไหว้ใบนี้ จั่ว 2 ใบ",v:1,ok:true,score:2},{label:"ได้รับ เตะไข่ จนจบเทิร์น แล้วถูกทำลายตอน End Phase",v:2,ok:true,score:1},{label:"ยกเลิก",v:0,score:-1}]);if(!v)return false;once(u,"ngi");
    if(v===1){sacrifice(p,u);render();await drawCards(p,2,"งี่เง่า และ งอแง");}else{grantKW(u,"เตะไข่",G.turnNo);u.doomMagic=null;u.doomTurn=G.turnNo;render();}return true;};}
/* พระพิฆเนศ answers the other side's automatic abilities too, in either player's turn (like เชาว์ปัญญาลิง) */
autoAbilWindow=async function(p,u){try{if(!G||!G.players||G.over||!u||noAbil(u))return false;const o=opp(p),O=G.players[o];
    if(!O.used.React&&O.noReact!==G.turnNo&&O.hand.some(i=>ABIL_RX.has(i.print))){const ev={kind:"ability",unit:u,card:u,by:p,abil:"อัตโนมัติ"};
      if(reactOptions(o,ev).length){await xReactWindow(o,ev);if(ev.cancelled){log(`ความสามารถอัตโนมัติของ ${nm(u)} ถูกยกเลิก`,"sys");render();return true;}}}
    if(O.field.some(x=>x.print==="BT10-001"&&!noAbil(x))&&findUnit(u.uid)&&await ganeshaCancel(p,u,"อัตโนมัติ")){render();return true;}}catch(e){console.warn(e);}return false;};
/* พี่หน่วง พิธีกรผมสวย, คำสั่งเสีย: the other side picks one Avatar card in our Magic Zone — worn ones like วูตาตู too — and it goes back to its
   owner's hand (the cards พี่หน่วง itself took still go back first) */
if(XC["BT07-023"])XC["BT07-023"].last=async function(p,u){const o=opp(p),Z=[];
  for(const e of mzOf(p))if(xAv(e))Z.push({c:e,from:"mz"});
  for(const x of G.players[p].field)for(const m of x.mods||[])if(C(m).type==="Avatar")Z.push({c:m,from:"mod",host:x});
  if(!Z.length)return;const pick=await pickFrom(o,Z.map(z=>z.c),"คำสั่งเสีย พี่หน่วง พิธีกรผมสวย: เลือก Avatar ใน Magic Zone ฝ่ายตรงข้าม 1 ใบ กลับขึ้นมือเจ้าของ",{min:1,prefer:"high"});
  const z=Z.find(q=>q.c===pick);if(!z)return;const own=cardOwnerOf(z.c)!=null?cardOwnerOf(z.c):(z.c.owner!=null?z.c.owner:p);
  if(z.from==="mz")leaveMZ(p,z.c);else z.host.mods=z.host.mods.filter(m=>m!==z.c);
  G.players[own].hand.push({uid:z.c.uid,print:z.c.print});log(`คำสั่งเสีย พี่หน่วง: ${C(z.c).name} กลับขึ้นมือ${PN(own)}`,"sys");render();};
/* พาลี วานรแห่งเมืองขีดขิน: the lowest Cost counts the Avatars on the other side's Magic Zone too, and those are destroyed as well */
paliStrike=async function(p){const q=opp(p),O=G.players[q],mzA=mzOf(q).filter(e=>xAv(e));if(!O.field.length&&!mzA.length)return;
  const mn=Math.min(...O.field.map(costOf),...mzA.map(e=>C(e).cost||0)),vs=O.field.filter(x=>costOf(x)===mn).map(x=>x.uid),ms=mzA.filter(e=>(C(e).cost||0)===mn);
  log(`พาลี: ทำลาย Avatar ที่ Cost ต่ำสุด (${mn}) ของ${PN(q)} ${vs.length+ms.length} ใบ`,p===AI?"ai":"me");
  if(vs.length){await hitFx(vs);await destroyUnits(vs,"พาลี");}for(const e of ms)if(mzOf(q).includes(e))mzToHell(q,e,"พาลี");render();};
/* กวนอู ขุนพลภักดีแห่งจ๊กก๊ก: a React that aims at an Avatar the user cannot choose (อุบัติเหตุ on another ขุนพล ต่างชาติ …) is not offered */
const AIM_RX=new Set(["SD01-017","SD03-020","BT04-050","BT09-059"]);
{const _r=reactOptions;reactOptions=function(p,ev){const r=_r.apply(this,arguments);try{if(ev&&ev.unit&&findUnit(ev.unit.uid)&&!canTarget(ev.unit,p))return r.filter(i=>!AIM_RX.has(i.print));}catch(e){}return r;};}
NOTICES.unshift({id:"2569-10-24zd",title:"อัปเดต 24 ต.ค. 2569 (รอบ 30)",groups:[["แก้บั๊กการ์ด",[
  "โรงเรียนเวทย์มนต์: เลือกเองว่า Magic ใบไหนในนรกจะวางคว่ำ (เดิมหยิบใบล่าสุด — คาถาที่เพิ่งใช้ หายจากนรก)",
  "งี่เง่า และ งอแง: เลือก เตะไข่ ได้ทั้ง Main Phase และ Battle Phase",
  "พระพิฆเนศ: ยกเลิกความสามารถอัตโนมัติของ Avatar ฝ่ายตรงข้ามได้ด้วย ทั้งเทิร์นเราและเทิร์นฝ่ายตรงข้าม",
  "พี่หน่วง พิธีกรผมสวย: คำสั่งเสีย ฝ่ายตรงข้ามเลือก Avatar ใน Magic Zone เรา 1 ใบ (รวมการ์ดที่สวมใส่ เช่น วูตาตู) กลับขึ้นมือเจ้าของ",
  "โรงบาล: การ์ดชื่อที่เก็บขึ้นมา ใช้จ่าย Cost ได้แต่ไม่มีความสามารถในเทิร์นนั้น (โจอี้ / พระลักษมี / วีรชนชีวภาพ …)",
  "พาลี วานรแห่งเมืองขีดขิน: ทำลาย Avatar Cost ต่ำสุดใน Magic Zone ฝ่ายตรงข้ามด้วย",
  "กวนอู ขุนพลภักดีแห่งจ๊กก๊ก: อุบัติเหตุ และ React ที่เล็งเป้าใช้กับขุนพลต่างชาติใบอื่นไม่ได้"]]]});

/* ==== v306 ==== */
/* โฮคุ โพลีกอน (the boss ruling): POWER +1 only while another "โพลิกอน" stands on our Avatar Zone — it counted itself and was always +1 */
if(XC["BT09-007"])XC["BT09-007"].pow=(u,o)=>G.players[o].field.some(x=>x!==u&&isPoly(x))?[["โพลิกอน ใบอื่น",1]]:null;
NOTICES.unshift({id:"2569-10-24ze",title:"อัปเดต 24 ต.ค. 2569 (รอบ 31)",groups:[["แก้บั๊กการ์ด",["โฮคุ โพลีกอน: POWER +1 เฉพาะตอนมี โพลิกอน ใบอื่นบน Avatar Zone เรา (เดิมนับตัวเอง ได้ +1 ตลอด)"]]]});

/* ==== v307 ==== */
/* ท้าวเวสสุวรรณ (the boss ruling): the +2 for our ยักษ์ is in OUR Battle Phase only, not in the other side s */
if(XC["BT09-041"]){XC["BT09-041"].aura=(u,o)=>G.active===o&&G.phase==="battle"&&hasSym(u,"ยักษ์")?2:0;XC["BT09-041"].pow=(u,o)=>G.active===o&&G.phase==="battle"?[["ท้าวเวสสุวรรณ (Battle)",2]]:null;}
/* POWER on the cards follows every change at once (หนึ่งเดียวเพื่อทุกอย่าง moving to a new Avatar did not redraw the board, so its number
   stayed old until something else happened) */
{let sig="";setInterval(()=>{try{if(!G||!G.players||G.over)return;let s="";for(const q of [0,1])for(const u of G.players[q].field)s+=u.uid+":"+power(u,q)+":"+(u.mods||[]).length+",";
    if(s!==sig){const first=!sig;sig=s;if(!first)render();}}catch(e){}},500);}
NOTICES.unshift({id:"2569-10-24zf",title:"อัปเดต 24 ต.ค. 2569 (รอบ 32)",groups:[["แก้บั๊กการ์ด",["ท้าวเวสสุวรรณ: ยักษ์ได้ POWER +2 เฉพาะ Battle Phase ของเราเท่านั้น","หนึ่งเดียวเพื่อทุกอย่าง: ย้ายไปสวมตัวใหม่แล้ว ตัวเลข POWER บนการ์ดเปลี่ยนทันที (เดิมค้างค่าเก่า)"]]]});

/* ==== v308 ==== */
/* the Avatar Zone holds at most 6 with Tokens: Avatars brought in by a way that does not check the room (taking control, coming back from
   the Magic Zone …) could push the row past 6 next to Token วานร — the newest Tokens leave the game until the row fits */
function tokenCap(){try{if(!G||!G.players)return;for(const q of [0,1]){const P=G.players[q],cap=Math.max(6,avCap(q));let n=0;
    while(P.field.length>cap){let k=-1;for(let i=P.field.length-1;i>=0;i--)if(C(P.field[i]).type==="Token"){k=i;break;}if(k<0)break;P.field.splice(k,1);n++;}
    if(n)log(`Avatar Zone ${PN(q)}เต็ม (สูงสุด ${cap} ใบ รวม Token) — Token ${n} ใบ ออกจากเกม`,"sys");}}catch(e){}}
{const _r=render;render=function(){tokenCap();return _r.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-24zg",title:"อัปเดต 24 ต.ค. 2569 (รอบ 33)",groups:[["แก้บั๊ก",["Avatar Zone รวม Token วานร มีได้สูงสุด 6 ใบ — ถ้าเกิน Token ใบล่าสุดออกจากเกมจนเหลือ 6"]]]});

/* ==== v309 ==== */
/* แอสการ์ดคือสถานที่ไม่ใช่ผู้คน: every Avatar on the Avatar Zone is a เทพ — an Avatar that dies there was no ยักษ์, so ท้าวเวสสุวรรณ cannot
   come in for it (the check looked at the card in Hell, where its printed ยักษ์ shows again) */
if(XC["BT09-041"]&&XC["BT09-041"].handAllyDied){const _h=XC["BT09-041"].handAllyDied;XC["BT09-041"].handAllyDied=async function(p,i,u){if(G.lands.some(l=>l.print==="BT02-060"))return;return _h.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-24zh",title:"อัปเดต 24 ต.ค. 2569 (รอบ 34)",groups:[["แก้บั๊กการ์ด",["ท้าวเวสสุวรรณ: ขณะมี แอสการ์ดคือสถานที่ไม่ใช่ผู้คน (ทุกใบเป็นเทพ) ไม่มียักษ์ให้ถูกทำลาย — สั่งใช้จากมือไม่ได้"]]]});

/* ==== v310 ==== */
/* อีสานสลิงเกอร์ ปิ๊ก: the จุติ works only when a โคกอีสานนูน is in our Deck or Hell (no copy there — nothing happens, no ธรณีสูบ); and a
   card that is already on the Land Magic Zone is never taken again from a Deck / Hell list */
const onLand=c=>!!c&&G.lands.some(l=>l.uid===c.uid);
if(XC["BT08-024"])XC["BT08-024"].inc=async(p,u)=>{const P=G.players[p],has=x=>x.print==="BT08-065"&&!onLand(x);
  if(!P.deck.some(has)&&!P.hell.some(has)){log("จุติ ปิ๊ก: ไม่มี โคกอีสานนูน ใน Deck หรือนรก — ไม่ทำความสามารถ","sys");return;}if(P.deck.length<4)return;
  if(!(await xYes(p,u,"จุติ ปิ๊ก","ธรณีสูบ 3 ใบ เพื่อนำ โคกอีสานนูน ขึ้นมือไหม?",()=>!G.lands.some(l=>l.print==="BT08-065"))))return;
  await mill(p,3,"BT08-024");if(!G.over)await deckOrHellToHand(p,has,"ปิ๊ก");};
{const _d=deckOrHellToHand;deckOrHellToHand=function(p,filter,title){return _d.call(this,p,i=>!onLand(i)&&filter(i),title);};}
NOTICES.unshift({id:"2569-10-24zi",title:"อัปเดต 24 ต.ค. 2569 (รอบ 35)",groups:[["แก้บั๊กการ์ด",["อีสานสลิงเกอร์ ปิ๊ก: จุติทำงานเฉพาะตอนมี โคกอีสานนูน ใน Deck หรือนรก — ไม่มีก็ไม่ทำ (ไม่ธรณีสูบ) และไม่หยิบใบที่อยู่บน Land Magic Zone ซ้ำ"]]]});

/* ==== v311 ==== */
/* อาวุธหุ่นนักรบผู้กล้า "GHD โคลค": the Avatar wearing it keeps its Symbol (แอสการ์ด, วูตาตู … do not change it) */
{const _s=symOf;symOf=function(i){try{if(i&&i.mods&&i.mods.some(m=>m.print==="BT05-063")&&findUnit(i.uid))return C(i).symbol;}catch(e){}return _s.apply(this,arguments);};}
/* แอสการ์ดคือสถานที่ไม่ใช่ผู้คน: a Modification that may only be worn by a Symbol (หุ่นยนต์, เครื่องจักร …) falls off to its owner's Hell
   when แอสการ์ด makes the wearer a เทพ — only those that แอสการ์ด itself broke (checked with and without the Land) */
const ASG="BT02-060";let ASG_BUSY=0;
function asgardCheck(){if(ASG_BUSY||!G||!G.players||G.over||!G.lands.some(l=>l.print===ASG))return;ASG_BUSY=1;
  try{for(const q of [0,1])for(const u of G.players[q].field)for(const m of (u.mods||[]).slice()){const c=C(m);if(!c||c.type!=="Magic"||c.subtype!=="Modification")continue;
      if(xModAllowed(m,u))continue;const keep=G.lands;let ok=false;try{G.lands=keep.filter(l=>l.print!==ASG);ok=xModAllowed(m,u);}finally{G.lands=keep;}
      if(!ok)continue;u.mods=u.mods.filter(x=>x!==m);toHell(m.own!=null?m.own:q,m);log(`แอสการ์ด: ${nm(u)} เป็นเทพ — ${c.name} สวมใส่ต่อไม่ได้ ลงนรก`,"sys");}}
  catch(e){console.warn(e);}finally{ASG_BUSY=0;}}
{const _r=render;render=function(){asgardCheck();return _r.apply(this,arguments);};}
/* พิภพรัททาทุย: when it is gone (or the row is no longer all รัททาทุย) the Avatar Zone holds 4 again — the owner chooses which Avatars
   beyond 4 are destroyed (like คุณปลาชด) */
let RATCAP_BUSY=0;
async function ratCapEnforce(){if(RATCAP_BUSY||!G||!G.players||G.over)return;RATCAP_BUSY=1;
  try{for(const q of [G.active,opp(G.active)]){if(G.over)break;const F=G.players[q].field.filter(u=>C(u).type!=="Token"),cap=avCap(q);if(F.length<=4||F.length<=cap)continue;
      const n=F.length-cap;let pk=await agents[q].pickCards(`Avatar Zone รับได้ ${cap} ใบ — ${PN(q)}เลือก Avatar ที่จะทำลาย ${n} ใบ`,F,{min:n,max:n,prefer:"low"});
      pk=(pk||[]).filter(x=>F.includes(x));if(pk.length<n){const rest=F.filter(x=>!pk.includes(x)).sort((a,b)=>keepValue(a,q)-keepValue(b,q));pk=pk.concat(rest.slice(0,n-pk.length));}
      log(`พิภพรัททาทุย หมดผล: ${PN(q)}ทำลาย Avatar ส่วนที่เกิน ${n} ใบ`,"sys");await xKill(pk.map(x=>x.uid),"Avatar Zone เต็ม");}}
  catch(e){console.warn(e);}finally{RATCAP_BUSY=0;}}
{const _rt=runTriggers;runTriggers=async function(){const r=await _rt.apply(this,arguments);try{await ratCapEnforce();}catch(e){}return r;};}
{const _cm=castMagicCore;castMagicCore=async function(){const r=await _cm.apply(this,arguments);try{await ratCapEnforce();}catch(e){}return r;};}
NOTICES.unshift({id:"2569-10-24zj",title:"อัปเดต 24 ต.ค. 2569 (รอบ 36)",groups:[["แก้บั๊กการ์ด",[
  "ร้อนมากก็เปิดหน้าต่างสิว๊ากกกก / เมตตาระยะยาว: ใช้กับ Avatar ใน Magic Zone ฝ่ายตรงข้ามได้ด้วย (เช่น อินาริ)",
  "แอสการ์ดคือสถานที่ไม่ใช่ผู้คน: Modification ที่สวมได้เฉพาะ Symbol (เช่น อาวุธหุ่นนักรบผู้กล้า ที่ต้องเป็นหุ่นยนต์) หลุดลงนรกเมื่อแอสการ์ดเปลี่ยนเป็นเทพ",
  "อาวุธหุ่นนักรบผู้กล้า \"GHD โคลค\": Avatar ที่สวมใส่ไม่ถูกเปลี่ยน Symbol (แอสการ์ด / วูตาตู)",
  "พิภพรัททาทุย: ถ้าแลนด์หายไป Avatar ที่เกิน 4 ใบ เจ้าของเลือกทำลายจนเหลือ 4"]]]});

/* ==== v312 ==== */
/* อู๊ด ประธานผู้รู้ความจริง: a Magic Card has no Cost — only the other cards shown add up; when only Magic was shown nothing is destroyed */
if(XC["BT04-020"])XC["BT04-020"].inc=async(p,u)=>{const P=G.players[p],look=P.deck.slice(0,2);if(!look.length)return;await lookShow(p,"จุติ อู๊ด ประธาน: สอดแนม 2 ใบ",look);
  const cs=look.filter(i=>C(i).type!=="Magic"),sum=cs.reduce((s2,i)=>s2+(C(i).cost||0),0);await scoutRest(p,look,"อู๊ด ประธาน");
  if(!cs.length){log("อู๊ด ประธาน: การ์ดที่แสดงเป็น Magic ทั้งหมด (Magic ไม่มี Cost) — ทำลายไม่ได้","sys");return;}
  if(!G.players[opp(p)].field.some(x=>costOf(x)<=sum&&canTarget(x,p))){log(`อู๊ด ประธาน: Cost รวม ${sum} — ไม่มี Avatar ฝ่ายตรงข้ามที่ทำลายได้`,"sys");return;}
  const t=await pickOpp(p,x=>costOf(x)<=sum,`อู๊ด ประธาน: เลือก Avatar Cost ≤${sum} ที่จะทำลาย`);if(t)await xKill([t.uid],"อู๊ด ประธานผู้รู้ความจริง");};
/* an Avatar under the other side's control that goes back to the hand goes to its OWNER's hand (บีมมม / ร้อนมากก็เปิดหน้าต่าง … on a card
   that was taken) — the Hell already went to the owner */
{const _b=bounceUnit;bounceUnit=function(uid){let own=null;try{const f0=findUnit(uid);if(f0){const o=cardOwnerOf(f0.u);own=o!=null?o:(f0.u.ownerP!=null?f0.u.ownerP:f0.p);}}catch(e){}
  const r=_b.apply(this,arguments);
  try{if(r&&own!=null&&own!==r.p){const H=G.players[r.p].hand,k=H.findIndex(i=>i.uid===uid);if(k>=0){const c=H.splice(k,1)[0];G.players[own].hand.push(c);log(`${C(c).name} กลับขึ้นมือเจ้าของ (${PN(own)})`,"sys");}}}catch(e){}
  return r;};}
{const _th=toHell;toHell=function(p,inst){try{if(inst&&cardOwnerOf(inst)==null&&inst.ownerP!=null&&inst.ownerP!==p&&C(inst).type!=="Token")return _th.call(this,inst.ownerP,inst);}catch(e){}return _th.apply(this,arguments);};}
/* เชาว์ปัญญาลิง / Hypersense / คนรวย / พระพิฆเนศ: an Avatar with no จุติ is not "using an ability" when it comes in — no window for it.
   These two Reacts do not choose a target, so an Avatar that cannot be chosen (กวนอู …) can still be answered. */
const hasIncAbil=c=>{try{if(!c)return false;if(c.copyAbil)return true;if(XC[c.print]&&XC[c.print].inc)return true;return /จุติ/.test(String(C(c).text||""));}catch(e){return true;}};
{const _rw=richWindow;richWindow=async function(p,card,kind){if(kind==="จุติ"&&!hasIncAbil(card))return false;return _rw.apply(this,arguments);};}
try{AIM_RX.delete("BT04-050");AIM_RX.delete("BT09-059");}catch(e){}
/* ตีแม่ / ตีพ่อ: a card that was worn still counts as worn while its wearer leaves (the screen may redraw before it reaches Hell) */
const B01_STICK=new Set();
{const _r=render;render=function(){const out=_r.apply(this,arguments);try{if(G&&G.players){for(const u of B01_WORN)B01_STICK.add(u);
    for(const P of G.players)for(const k of ["hand","deck","hell","life","dark"])for(const c of P[k]||[])B01_STICK.delete(c.uid);
    for(const q of [0,1])for(const e of mzOf(q))B01_STICK.delete(e.uid);for(const u of B01_STICK)B01_WORN.add(u);}}catch(e){}return out;};}
{const _ng=newGame;newGame=function(){B01_STICK.clear();return _ng.apply(this,arguments);};}
/* ONLINE: the friend's "สั่งใช้" names a card by its id — it is looked up in the real zones first (a copy of the same card kept in a record
   could be found before it, and ซีเกิร์ด in Hell / on the field said "ใช้ไม่ได้") */
{const _no=netObj;netObj=function(uid){const id=typeof uid==="object"&&uid?uid.uid:uid;
  try{if(G&&G.players&&id!=null){for(const P of G.players)for(const k of ["field","cons","hand","hell","dark","life","deck"])for(const c of P[k]||[])if(c&&c.uid===id)return c;
    for(const q of [0,1])for(const e of mzOf(q))if(e&&e.uid===id)return e;for(const l of G.lands||[])if(l&&l.uid===id)return l;}}catch(e){}
  return _no.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-25a",title:"อัปเดต 25 ต.ค. 2569 (รอบ 37)",groups:[["แก้บั๊กการ์ด",[
  "ไปเลยมอนตี้: นับตัวการ์ดเองด้วย",
  "อู๊ด ประธานผู้รู้ความจริง: Magic ไม่มี Cost — สอดแนมเจอแต่ Magic ทำลายไม่ได้",
  "การ์ดที่ถูกฝ่ายตรงข้ามควบคุมไป ถ้าถูกเด้งขึ้นมือ (เช่น ร้อนมากก็เปิดหน้าต่าง) กลับขึ้นมือเจ้าของ · ถูกทำลาย (เช่น บีมมม) ลงนรกเจ้าของ",
  "เชาว์ปัญญาลิง / Skill : Hypersense: ไม่เด้งให้ใช้กับ Avatar ที่ไม่มีจุติ และใช้กับ Avatar ที่เลือกเป็นเป้าหมายไม่ได้ (เช่น ขุนพลที่ กวนอู คุ้มกัน) ได้",
  "ตีแม่ / ตีพ่อ: ลงนรกจากตัวที่สวมใส่ หงาย LIFE เสมอ",
  "ออนไลน์: ซีเกิร์ด สั่งใช้ / สั่งใช้จากนรก จากฝั่งเพื่อนใช้ได้"]]]});

/* ==== v313: BT07 audit ==== */
/* ตั๊กแตนหยิน: turn up the top LIFE, then choose one of ours to turn face down — allowed in สถานะสาหัส too (only โรงบาลรัฐ stops it) */
if(XC["BT07-036"])XC["BT07-036"].inc=async p=>{flipTopLife(p,"ตั๊กแตนหยิน");render();const ups=G.players[p].life.filter(l=>l.up);if(!ups.length)return;
  if(lifeLocked()){log("โรงบาลรัฐ: LIFE เปลี่ยนเป็นสภาพคว่ำไม่ได้","sys");return;}
  const l=ups.length===1?ups[0]:await pickFrom(p,ups,"ตั๊กแตนหยิน: เลือก LIFE ที่จะคว่ำ (คว่ำได้แม้อยู่ในสถานะสาหัส)",{min:1});if(!l||!G.players[p].life.includes(l))return;
  G.lgBypass=1;try{l.up=false;}finally{G.lgBypass=0;}log(`ตั๊กแตนหยิน: คว่ำ LIFE "${C(l).name}"`,"sys");render();};
/* เพ้อเจ้อ: a Normal Magic of our Main Phase; in the other side's turn only while a "ตำรวจ" is on our Avatar Zone (then it counts as a React) */
if(XM["BT07-049"])XM["BT07-049"].why=p=>G.active===p?(G.phase!=="main"?"ใช้ได้เฉพาะ Main Phase ของเรา":null):(!G.players[p].field.some(u=>hasName(u,"ตำรวจ"))?"ใช้ในเทิร์นฝ่ายตรงข้ามได้เมื่อมี ตำรวจ บน Avatar Zone ฝ่ายเรา":null);
/* พี่วัฒน์ BGN choice 3: back to the owner when the owner's next Draw Phase is over */
X_PHASE.mstart.push(async p=>{for(const q of [0,1]){const Q=G.players[q];for(const u of Q.field.slice())if(u.watHold&&u.borrowed===p){Q.field=Q.field.filter(x=>x!==u);delete u.borrowed;delete u.watHold;delete u.borrowUntil;
  if(fieldRoom(p)){G.players[p].field.push(u);log(`พี่วัฒน์ BGN: ${C(u).name} กลับไปหา${PN(p)}`,"sys");}else{for(const m of u.mods)toHell(p,m);toHell(p,{uid:u.uid,print:u.print});log(`${C(u).name} กลับไม่ได้ (สนามเต็ม) — ลงนรก`,"sys");}}}render();});
/* ขนมณี แฟลร์: also when the wearer would leave the field by the other side's card ability without being destroyed (back to the hand / Deck,
   sent to Hell, banished) — the card goes to Hell instead and the Avatar stays */
function flairSave(u,how){try{const f=u&&findUnit(u.uid);if(!f)return false;const m=(f.u.mods||[]).find(x=>x.print==="BT07-062");if(!m||noAbil(f.u))return false;
  if((G.xsrc?G.xsrc.p:G.active)===f.p)return false;f.u.mods=f.u.mods.filter(x=>x!==m);toHell(m.own!=null?m.own:f.p,m);log(`ขนมณี แฟลร์ ลงนรกแทน — ${nm(f.u)} ไม่${how}`,"sys");render();return true;}catch(e){return false;}}
{const _b=bounceUnit;bounceUnit=function(uid){const f=findUnit(uid);if(f&&flairSave(f.u,"กลับขึ้นมือ"))return null;return _b.apply(this,arguments);};}
{const _s=sendToHellFrom;sendToHellFrom=function(uid,why){const f=findUnit(uid);if(f&&flairSave(f.u,"ถูกส่งลงนรก"))return;return _s.apply(this,arguments);};}
{const _x=banishUnit;banishUnit=function(u){if(flairSave(u,"ถูกเนรเทศ"))return;return _x.apply(this,arguments);};}
for(const n of ["toDeckTop","toDeckBottom","toDeckShuffle"])if(typeof window[n]==="function"){const _f=window[n];window[n]=function(u){if(flairSave(u,"กลับเข้า Deck"))return;return _f.apply(this,arguments);};}
toDeckTop=window.toDeckTop;toDeckBottom=window.toDeckBottom;toDeckShuffle=window.toDeckShuffle;
/* หมอเลิฟ ฟันเหยิน: the card it sent to Hell cannot leave Hell in any way until it comes back to the hand in our 2nd Draw Phase */
const loveLocked=c=>{try{if(!c||!G||!G.players)return false;for(const q of [0,1]){const L=G.players[q].love;if(L&&L.uid===c.uid&&G.players[q].hell.some(x=>x.uid===c.uid))return true;}}catch(e){}return false;};
{const _f=fromHellTo;fromHellTo=function(p,c){if(loveLocked(c)){log(`${C(c).name} ถูกล็อกในนรก (หมอเลิฟ) — นำออกไม่ได้`,"sys");return false;}return _f.apply(this,arguments);};}
{const _f=banishFromHell;banishFromHell=function(p,c){if(loveLocked(c)){log(`${C(c).name} ถูกล็อกในนรก (หมอเลิฟ) — เนรเทศไม่ได้`,"sys");return false;}return _f.apply(this,arguments);};}
{const _f=summonFree;summonFree=async function(p,c,zone){if(zone==="hell"&&loveLocked(c)){log(`${C(c).name} ถูกล็อกในนรก (หมอเลิฟ) — อัญเชิญไม่ได้`,"sys");return false;}return _f.apply(this,arguments);};}
{const _f=ccSummonFromHell;ccSummonFromHell=async function(p,c){if(loveLocked(c))return null;return _f.apply(this,arguments);};}
{const _f=pickFrom;pickFrom=async function(p,list,title,o){if(Array.isArray(list)&&list.some(loveLocked)){const l2=list.filter(c=>!loveLocked(c));if(!l2.length)return o&&o.max>1?[]:null;return _f.call(this,p,l2,title,o);}return _f.apply(this,arguments);};}
/* พันปักษา: the other side's Avatars that cannot be chosen are left out even when there are only 2; a ครุฑปรเมศวร given up for it fetches
   ขนมณี แฟลร์ (it was used as the Cost of a สัตว์วิเศษ card) */
if(XR["BT07-059"])XR["BT07-059"].run=async(p,i,ev)=>{const v=await pickOwn(p,u=>hasName(u,"ครุฑ"),"พันปักษา: เลือกครุฑที่จะทำลาย",{kind:"sacrifice"});if(!v)return;const wasP=v.print;
  await xKill([v.uid],"พันปักษา");if(wasP==="BT07-016"&&!findUnit(v.uid))await deckToHand(p,x=>x.print==="BT07-062","ครุฑปรเมศวร (ถูกใช้เป็นค่า Cost)",{optional:true});
  const ts=G.players[opp(p)].field.filter(u=>canTarget(u,p));if(!ts.length)return;
  const pk=ts.length<=2?ts.slice():await pickFrom(p,ts,"พันปักษา: เลือก Avatar ฝ่ายตรงข้าม (สูงสุด 2)",{min:1,max:2,prefer:"enemy"});if(pk&&pk.length)await xKill(pk.map(u=>u.uid),"พันปักษา");};
/* ราคาชาติที่คุณขาย: we choose which 2 ทหารหิมะ go to Hell */
if(XM["BT07-050"])XM["BT07-050"].run=async p=>{const P=G.players[p],pool=P.deck.filter(isSnowSoldier);let pk=pool.length<=2?pool.slice():await pickFrom(p,pool,"ราคาชาติที่คุณขาย: เลือก ทหารหิมะ 2 ใบ จาก Deck ลงนรก",{min:2,max:2,prefer:"low"});
  if(!Array.isArray(pk))pk=pk?[pk]:[];for(const c of pk){if(!P.deck.includes(c))continue;P.deck.splice(P.deck.indexOf(c),1);P.hell.push({uid:c.uid,print:c.print});}shuffle(P.deck);
  log(`ราคาชาติที่คุณขาย: ทหารหิมะ ${pk.length} ใบ ลงนรก`,"sys");if(P.hell.filter(i=>xAv(i)&&hasName(i,"หิมะ")).length>=10)await drawCards(p,1,"ราคาชาติที่คุณขาย");render();};
/* คุณเก่งพลังช้าง: the จุติ Cost is optional */
if(XC["BT07-024"])XC["BT07-024"].inc=async(p,u)=>{const Z=mzOf(p).filter(e=>e.owner!==p&&xAv(e));if(!Z.length)return;const e=await pickFrom(p,Z,"จุติ คุณเก่ง: เลือก Avatar ฝ่ายตรงข้ามใน Magic Zone ที่จะทำลาย (ไม่เลือก = ไม่ใช้)",{min:0});
  if(e&&mzOf(p).includes(e)){mzToHell(p,e,"คุณเก่งพลังช้าง");await xBuff(u,3,"คุณเก่งพลังช้าง",{perm:true});}};
/* ไอ้แม๊ก ขยะสังคม: a worn card goes back to its owner's hand */
if(XC["BT07-011"])XC["BT07-011"].last=async p=>{const o=opp(p),O=G.players[o],list=[...O.field.flatMap(u=>u.mods),...mzOf(o)];if(!list.length)return;
  const c=await pickFrom(p,list,"คำสั่งเสีย ไอ้แม๊ก: เลือกการ์ดใน Magic Zone ฝ่ายตรงข้ามกลับขึ้นมือเจ้าของ",{prefer:"enemy"});if(!c)return;
  const ow=x=>cardOwnerOf(x)!=null?cardOwnerOf(x):(x.owner!=null?x.owner:(x.own!=null?x.own:o));let to=null;
  if(mzOf(o).includes(c)){to=ow(c);leaveMZ(o,c);G.players[to].hand.push({uid:c.uid,print:c.print});}
  else for(const u of O.field){const k=u.mods.indexOf(c);if(k>=0){u.mods.splice(k,1);to=ow(c);G.players[to].hand.push({uid:c.uid,print:c.print});break;}}
  if(to!=null)log(`ไอ้แม๊ก: ${C(c).name} กลับขึ้นมือ${PN(to)}`,"sys");render();};
/* เจมี่ (คำสั่งเสีย) / แมรี่: their scouting is the Avatar's ability (Overdose stops it) */
{const SX={"คำสั่งเสีย เจมี่":"BT07-009","แมรี่ พนักงานต้อนรับ":"BT07-043"};const _f=scoutX;scoutX=async function(p,n,o){if(o&&!o.src&&SX[o.title])o=Object.assign({},o,{src:SX[o.title]});return _f.call(this,p,n,o);};}
/* อาคารผู้โดยสารชั้นต่ำ: needs a ผู้โดยสาร Super Air in Hell or Deck; with both, we choose where from */
{const ab=ABILS.find(x=>x&&x.print==="BT07-066");if(ab){const _w=ab.why;ab.why=function(p,l){const w=_w.apply(this,arguments);if(w)return w;const P=G.players[p];return !P.hell.some(i=>i.print==="BT05-038")&&!P.deck.some(i=>i.print==="BT05-038")?"ไม่มี ผู้โดยสาร Super Air ในนรกหรือ Deck":null;};
  ab.run=async(p,l)=>{const P=G.players[p],h=P.hell.find(i=>i.print==="BT05-038"),d=P.deck.find(i=>i.print==="BT05-038");if(!h&&!d)return false;
    if(!(await discardN(p,1,"อาคารผู้โดยสาร: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;once(l,"term");
    let useH=!!h;if(h&&d)useH=!!(await xYes(p,h,"อาคารผู้โดยสารชั้นต่ำ","อัญเชิญ ผู้โดยสาร Super Air จากไหน?",()=>true,{yes:"จากนรก",no:"จาก Deck"}));
    const c=useH?P.hell.find(i=>i.print==="BT05-038"):P.deck.find(i=>i.print==="BT05-038");if(c){await summonFree(p,c,useH?"hell":"deck");if(!useH)shuffle(P.deck);}render();return true;};}}
/* พรีวิวบอย: it may choose itself (the boss's ruling) */
{const ab=ABILS.find(x=>x&&x.print==="BT07-004");if(ab)ab.run=async(p,u)=>{const t=await pickOwn(p,null,"พรีวิวบอย: เลือก Avatar (เลือกตัวเองได้)",{cancellable:true});if(!t)return false;once(u,"prev");await xBuff(u,power(t,p),"พรีวิวบอย ("+nm(t)+")");return true;};}
/* พี่หน่วง พิธีกรผมสวย (the boss's ruling): leaving the field does nothing by itself — only its คำสั่งเสีย works */
nongBack=function(){};
/* card text: เพนกวินหิมะ เหลียง → ราชินีหิมะ ชีหลิน · เก้าอี้ เฟิร์สคลาส → ได้รับชื่อ "Super Air" */
for(const o of [CARDS["BT09-015"],CARD_DB.find(c=>c.print==="BT09-015")])if(o&&o.text)o.text=o.text.replace(/ชีหลิง/g,"ชีหลิน");
for(const o of [CARDS["BT07-064"],CARD_DB.find(c=>c.print==="BT07-064")])if(o&&o.text&&!/Super Air"/.test(o.text))o.text=o.text.replace(/ได้รับชื่อ "Super Air\s*$/,'ได้รับชื่อ "Super Air"');
NOTICES.unshift({id:"2569-10-25b",title:"อัปเดต 25 ต.ค. 2569 (รอบ 38)",groups:[["แก้บั๊กการ์ด BT07",[
  "ตั๊กแตนหยิน: คว่ำ LIFE ได้แม้อยู่ในสถานะสาหัส",
  "เพ้อเจ้อ: ใช้ในเทิร์นฝ่ายตรงข้ามได้เฉพาะเมื่อมี ตำรวจ บน Avatar Zone เรา (เทิร์นเราใช้ได้แค่ Main Phase)",
  "พี่วัฒน์ BGN ข้อ 3: ควบคุม Avatar ได้จนจบ Draw Phase ถัดไปของเจ้าของ และโจมตี LIFE ได้",
  "ขนมณี แฟลร์: กันการถูกนำออกจากสนามด้วยความสามารถการ์ดฝ่ายตรงข้ามทุกแบบ (เด้งขึ้นมือ / กลับ Deck / ส่งลงนรก / เนรเทศ)",
  "หมอเลิฟ ฟันเหยิน: การ์ดที่ส่งลงนรก นำออกจากนรกไม่ได้ทุกกรณี จนกว่าจะกลับขึ้นมือ",
  "พันปักษา: เลือกเป้าได้เฉพาะ Avatar ที่เลือกได้ · ครุฑปรเมศวร ที่ถูกทำลายเป็นค่า Cost หา ขนมณี แฟลร์ ขึ้นมือ",
  "ราคาชาติที่คุณขาย: เลือก ทหารหิมะ ที่จะลงนรกเอง",
  "คุณเก่งพลังช้าง: จุติ เลือกไม่ใช้ได้",
  "ไอ้แม๊ก ขยะสังคม: การ์ดที่สวมใส่กลับขึ้นมือเจ้าของ",
  "อาคารผู้โดยสารชั้นต่ำ: เลือกอัญเชิญจากนรกหรือ Deck · ไม่มีผู้โดยสารกดใช้ไม่ได้",
  "พรีวิวบอย: เลือกตัวเองได้",
  "พี่หน่วง พิธีกรผมสวย: ออกจากสนามแล้วทำแค่คำสั่งเสีย (ไม่คืนการ์ดทั้งหมด)",
  "แก้ข้อความการ์ด: เพนกวินหิมะ เหลียง (ราชินีหิมะ ชีหลิน) · เก้าอี้ เฟิร์สคลาส (ชื่อ \"Super Air\")"]]]});

/* ==== v314: BT08 audit ==== */
/* มฤตยูเทวี: the copied card's abilities work on it — its สั่งใช้ (a button on มฤตยูเทวี) and its other abilities (attack, kill, POWER …) */
{const _a=abilsFor;abilsFor=function(p,x){const r=_a.apply(this,arguments);
  try{if(x&&x.print==="BT08-023"&&x.copyAbil&&!noAbil(x)&&G.players[p].field.includes(x))ABILS.forEach((ab,i)=>{if(ab&&!ab.mod&&ab.print===x.copyAbil&&(ab.zone||"field")==="field"&&!r.some(o=>o.i===i))r.push({a:ab,i});});}catch(e){}
  return r;};}
{const T=XC["BT08-023"];if(T){const anyCopy=k=>{try{if(!G||!G.players)return false;for(const q of [0,1])for(const u of G.players[q].field)if(u.print==="BT08-023"&&u.copyAbil&&!noAbil(u)){const hc=XC[u.copyAbil];if(hc&&hc!==XC["BT08-023"]&&typeof hc[k]==="function")return true;}}catch(e){}return false;};
  XC["BT08-023"]=new Proxy(T,{get(t,k){if(typeof k!=="string"||k in t)return t[k];if(!anyCopy(k))return undefined;
    return function(...args){let self=null;for(let i=args.length-1;i>=0;i--){const x=args[i];if(x&&typeof x==="object"&&x.print==="BT08-023"&&x.copyAbil){self=x;break;}}
      if(!self||noAbil(self))return undefined;const hc=XC[self.copyAbil];if(!hc||typeof hc[k]!=="function")return undefined;return hc[k].apply(this,args);};}});}}
/* โรงเรียนเวทย์มนต์ (สั่งใช้): we choose how many face-down Magic Cards pay (0 up to all), and the จอมเวทย์ is summoned with its จุติ */
{const ab=ABILS.find(x=>x&&x.print==="BT08-064"&&x.zone==="land");if(ab)ab.run=async(p,l)=>{const P=G.players[p],c=await pickFrom(p,P.hand.filter(i=>xAv(i)&&isMage(i)),"โรงเรียนเวทย์มนต์: เลือกจอมเวทย์บนมือ",{cancellable:true});if(!c)return false;
  const cost=handCost(p,c),down=P.mzDown||[],mx=Math.min(cost,down.length);let use=mx;
  if(mx>0){const opts=[];for(let k=mx;k>=0;k--){const rest=cost-k;opts.push({label:`ใช้ Magic คว่ำ ${k} ใบ${rest>0?` + จ่าย GEM ${rest}`:""}`,v:k+1,ok:rest<=0||!!autoPay(p,rest,c.uid),score:k});}
    const v=await choose(p,"โรงเรียนเวทย์มนต์: ใช้ Magic ที่คว่ำอยู่เป็น GEM กี่ใบ",[...opts,{label:"ยกเลิก",v:0,score:-1}]);if(!v)return false;use=v-1;}
  const rest=cost-use,pay0=rest>0?autoPay(p,rest,c.uid):[];if(rest>0&&!pay0){log("GEM ไม่พอ","sys");return false;}const pay=rest>0?await choosePay(p,rest,c,"โรงเรียนเวทย์มนต์",pay0):[];if(!pay)return false;
  once(l,"school");for(const d of down.splice(0,use))toHell(p,d);for(const d of pay||[]){takeFromHand(p,d.uid);toHell(p,d);}log(`โรงเรียนเวทย์มนต์: ใช้ Magic คว่ำ ${use} ใบเป็น GEM`,xcls(p));
  const ok=await summonFree(p,c,"hand");const f=ok&&findUnit(c.uid);if(f)await resolveIncarnate(p,f.u);return ok;};}
/* จิวท่าย: also when the red ขุนพล would be sent back to the hand by the other side's card */
{const _b=bounceAsk;bounceAsk=async function(uid){try{const f=findUnit(uid);if(f&&!G.over&&(G.xsrc?G.xsrc.p:G.active)!==f.p){const P=G.players[f.p],i=P.hand.find(x=>x.print==="BT08-007");
    if(i&&XC["BT08-007"]&&await XC["BT08-007"].handSave(f.p,i,f.u,"ถูกเด้งขึ้นมือ","bounce"))return;}}catch(e){console.warn(e);}return _b.apply(this,arguments);};}
/* เณรคู: the Avatars it protects also take no POWER lowering, no return to the hand / Deck, no banish from the other side's React */
const rpBlock=(u,how)=>{try{const f=u&&findUnit(u.uid);if(!f||u.reactProof!==G.turnNo||!G.xsrc||G.xsrc.sub!=="React"||G.xsrc.p===f.p)return false;log(`${nm(u)} ไม่รับผลจาก React ฝ่ายตรงข้าม (เณรคู) — ไม่${how}`,"sys");return true;}catch(e){return false;}};
{const _d=xDebuff;xDebuff=async function(u){if(rpBlock(u,"ลด POWER"))return;return _d.apply(this,arguments);};}
{const _b=bounceUnit;bounceUnit=function(uid){const f=findUnit(uid);if(f&&rpBlock(f.u,"กลับขึ้นมือ"))return null;return _b.apply(this,arguments);};}
{const _s=sendToHellFrom;sendToHellFrom=function(uid){const f=findUnit(uid);if(f&&rpBlock(f.u,"ถูกส่งลงนรก"))return;return _s.apply(this,arguments);};}
{const _x=banishUnit;banishUnit=function(u){if(rpBlock(u,"ถูกเนรเทศ"))return;return _x.apply(this,arguments);};}
for(const n of ["toDeckTop","toDeckBottom","toDeckShuffle"])if(typeof window[n]==="function"){const _f=window[n];window[n]=function(u){if(rpBlock(u,"กลับเข้า Deck"))return;return _f.apply(this,arguments);};}
toDeckTop=window.toDeckTop;toDeckBottom=window.toDeckBottom;toDeckShuffle=window.toDeckShuffle;
/* เล่าปี่: not chosen as a target of the other side's Magic while another green ขุนพล ต่างชาติ is with it; its own "จ๊กก๊ก POWER +1" counts itself */
{const _t=canTarget;canTarget=function(u,by){try{if(u&&u.print==="BT08-035"&&!noAbil(u)&&G.xsrc&&G.xsrc.kind==="magic"){const f=findUnit(u.uid);
    if(f&&f.p!==by&&G.players[f.p].field.some(x=>x!==u&&isKhunphon(x)&&isCol(x,"เขียว")))return false;}}catch(e){}return _t.apply(this,arguments);};}
if(XC["BT08-035"]){const _p=XC["BT08-035"].pow;XC["BT08-035"].pow=function(u,o){const r=_p?(_p.apply(this,arguments)||[]):[];return isShu(u)?[...r,["เล่าปี่ (จ๊กก๊ก)",1]]:(r.length?r:null);};}
/* น้าเอี๊ยด: its own worn Modifications with ค่ายบางระจัน give it POWER +1 each */
if(XC["BT08-004"]){const _p=XC["BT08-004"].pow;XC["BT08-004"].pow=function(u,o){const r=_p?(_p.apply(this,arguments)||[]):[];const n=(u.mods||[]).filter(m=>/ค่ายบางระจัน/.test(C(m).text||"")&&isModM(m)).length;return n?[...r,["น้าเอี๊ยด (Modification ค่ายบางระจัน)",n]]:(r.length?r:null);};}
/* โคกอีสานนูน (2nd ability): every card put back from Hell into the Deck this turn counts, from any card */
{const _f=fromHellTo;fromHellTo=function(p,c,where){const r=_f.apply(this,arguments);try{if(r&&where!=="hand"){const P=G.players[p];P.hellBack={t:G.turnNo,n:((P.hellBack&&P.hellBack.t===G.turnNo)?P.hellBack.n:0)+1};}}catch(e){}return r;};}
/* บัลลังก์โอดิน: once per turn, and the โอดิน it brings back is not this card */
{const ab=ABILS.find(x=>x&&x.print==="BT08-069"&&x.zone==="cons");if(ab){const odin=i=>i.print!=="BT08-069"&&xAv(i)&&hasName(i,"โอดิน");
  ab.why=(p,k)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(G.players[p],"odinThrone")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hell.some(odin)?"ไม่มีโอดินในนรก":null;
  ab.run=async(p,k)=>{once(G.players[p],"odinThrone");destroyCons(k.uid,"บัลลังก์โอดิน",false);await hellToHand(p,odin,"บัลลังก์โอดิน");return true;};}}
/* โจมตีตัวฉันให้โดนถ้าหากเธอทำได้: needs another Avatar of ours to move the attack to */
if(XR["BT08-054"])XR["BT08-054"].when=(p,ev)=>ev.kind==="attack"&&ev.by!==p&&G.players[p].field.some(u=>u.uid!==ev.target);
/* โอตะท๊อปโดเนท (2): stepping down onto the Avatar Zone is a summon — "when summoned" abilities answer it */
{const ab=ABILS.find(x=>x&&x.mod==="BT08-021"&&x.zone==="field");if(ab){const _r=ab.run;ab.run=async function(p,u){if(!fieldRoom(p))return false;const m=(u.mods||[]).find(x=>x.print==="BT08-021");const ok=await _r.apply(this,arguments);
  try{const f=ok&&m&&findUnit(m.uid);if(f)await xSummoned(p,f.u,{from:"mod"});}catch(e){console.warn(e);}return ok;};}}
NOTICES.unshift({id:"2569-10-25c",title:"อัปเดต 25 ต.ค. 2569 (รอบ 39)",groups:[["แก้บั๊กการ์ด BT08",[
  "ขงเบ้ง: ตัวขงเบ้งเองไม่ต้องเป็นขุนพลสีเขียว",
  "มฤตยูเทวี: ใช้ความสามารถของการ์ดที่คัดลอกได้ครบ (สั่งใช้ / อัตโนมัติ / POWER)",
  "โรงเรียนเวทย์มนต์: เลือกจำนวน Magic คว่ำที่ใช้เป็น GEM ได้ · จอมเวทย์ที่อัญเชิญ จุติ ทำงาน",
  "จิวท่าย: ป้องกันการถูกเด้งขึ้นมือด้วย",
  "นายพลทหารหิมะ หลินอัน: เปลี่ยนเฉพาะการลด POWER จากความสามารถ Avatar ฝ่ายตรงข้าม (ไม่รวม Magic)",
  "มอเดรด: ดาบศักดิ์สิทธิ์ที่สวมจากนรก นับว่าสวมใส่ (ใช้ความสามารถได้)",
  "โคกอีสานนูน: นับการ์ดที่กลับจากนรกเข้า Deck จากทุกการ์ดในเทิร์นนั้น",
  "เณรคู: ป้องกัน React ฝ่ายตรงข้ามที่ลด POWER / เด้งขึ้นมือ / กลับ Deck / เนรเทศ ด้วย",
  "เล่าปี่: ไม่ใช่กัน Magic ทั้งหมด — แค่ไม่ถูกเลือกเป็นเป้าหมายของ Magic ฝ่ายตรงข้าม · POWER +1 นับตัวเองด้วย",
  "บัลลังก์โอดิน: เทิร์นละครั้ง และนำตัวเองกลับขึ้นมือไม่ได้",
  "น้าเอี๊ยด นักบรรเลง: Modification ค่ายบางระจันที่สวมตัวเอง +1 ด้วย",
  "พูรินอล: สุ่ม LIFE ที่จะคว่ำ",
  "โจมตีตัวฉันให้โดนถ้าหากเธอทำได้: ต้องมี Avatar ใบอื่นให้เปลี่ยนเป้า",
  "โจโฉ: สอดแนมไม่ได้เมื่อโดน Overdose",
  "Overdose: Avatar Overdose ที่เสียความสามารถ ไม่ส่งผล Overdose",
  "โอตะท๊อปโดเนท: ลงจากไอดอลนับเป็นการอัญเชิญ",
  "อีวิลไมเกรน: Deck เหลือ 5 ใบ ใช้จุติได้"]]]});

/* ==== v315: BT09 audit ==== */
/* "ธอร์" is a whole word of the name: อาเธอร์, เฟเธอร์ are not ธอร์ (Ah-ah, ah!, ค้อนโยเนียร์, โลกิ's สามัคคี …) */
try{NAME_FAMILY.add("ธอร์");}catch(e){}
/* โลกิ เจ้าชายยักษ์น้ำแข็ง: its Link partner is ธอร์ บุตรแห่งโอดิน */
if(XC["BT09-025"])XC["BT09-025"].link=["ธอร์ บุตรแห่งโอดิน"];
/* leaving to a Magic Zone (กัล / คราเค่น) can be stopped like any other leaving */
async function mzGuard(t){try{const f=t&&findUnit(t.uid);if(!f||G.over)return true;const q=f.p;if((G.xsrc?G.xsrc.p:G.active)===q)return false;if(pemmuShield(q,f.u,""))return true;
  const i=G.players[q].hand.find(x=>x.print==="BT09-060");if(i&&seOK(q,f.u)&&XR["BT09-060"]&&XR["BT09-060"].save&&await XR["BT09-060"].save(q,i,f.u,q,"ถูกส่งไป Magic Zone","mz"))return true;}catch(e){console.warn(e);}return false;}
NOTICES.unshift({id:"2569-10-25d",title:"อัปเดต 25 ต.ค. 2569 (รอบ 40)",groups:[["แก้บั๊กการ์ด BT09",[
  "ชื่อ ธอร์: อาเธอร์ / เฟเธอร์ ไม่นับเป็นธอร์แล้ว (Ah-ah, ah! / ค้อนโยเนียร์ / สามัคคีของโลกิ)",
  "โลกิ เจ้าชายยักษ์น้ำแข็ง: คู่หูคือ ธอร์ บุตรแห่งโอดิน",
  "แบงค์ ตัวแดง / วินดิโก้: ส่ง Avatar ฝ่ายตรงข้ามลงนรก (การ์ดป้องกันใช้ได้ ลงนรกเจ้าของ)",
  "กัล มนุษย์ดาว R18 / คราเค่น: ส่งไป Magic Zone ป้องกันได้ด้วย Skill : Second Energy และแลนด์เพมมุ",
  "Skill : Second Energy: ผลที่ 2 (นรกมี Magic 8 ใบ ฝ่ายตรงข้ามเนรเทศนรก 1 ใบ) ทำงานทุกกรณี",
  "ธอร์ บุตรแห่งโอดิน: เลือกเป้าแล้วทำลายไม่สำเร็จ หงาย LIFE ฝ่ายตรงข้าม",
  "ลาพิเน่ โพลีกอน: ทำงานเมื่อทิ้งการ์ดด้วยความสามารถการ์ดฝ่ายเราเท่านั้น",
  "พระอิศวร วีลแชร์: เลือกได้เฉพาะ Avatar พระอิศวร ในนรก",
  "นักท่องเรื่องราว ขวัญตา: เสียความสามารถแล้วไม่จั่ว",
  "โซน่า โพลีกอน: จั่วเมื่อ โฮคุ ลงสนามจริงเท่านั้น",
  "สไปรท์ ยอดสุนัข: End Phase เลือกได้ — ตื่น / POWER +2 / ทั้งสองอย่าง"]]]});

/* ==== v316 ==== */
/* ธรณีสูบ order: while a card's own effect is resolving (สั่งใช้ / จุติ / Magic / คำสั่งเสีย / ไวรัส), the milled cards wait; their effects
   run when it is finished (ซีเกิร์ด from Hell is on the Avatar Zone before นายนิรยบาล แว่น / ไวรัส … that it milled do anything) */
const MILL_DEFER={d:0,q:[]};
async function millScope(fn,self,args){MILL_DEFER.d++;try{return await fn.apply(self,args);}finally{MILL_DEFER.d--;
  if(!MILL_DEFER.d){while(MILL_DEFER.q.length){const t=MILL_DEFER.q.shift();if(!G||G.over){MILL_DEFER.q.length=0;break;}try{await t();}catch(e){console.warn(e);}}}}}
{const _f=abFire;abFire=async function(){return millScope(_f,this,arguments);};}
{const _f=resolveIncarnate;resolveIncarnate=async function(){return millScope(_f,this,arguments);};}
{const _f=castMagicCore;castMagicCore=async function(){return millScope(_f,this,arguments);};}
{const _f=xRunLast;xRunLast=async function(){return millScope(_f,this,arguments);};}
for(const [pr,k] of [["BT11-020","last"],["BT11-021","summoned"],["BT11-022","atk"]])if(XC[pr]&&typeof XC[pr][k]==="function"){const _f=XC[pr][k];XC[pr][k]=async function(){return millScope(_f,this,arguments);};}
{const _n=newGame;newGame=function(){MILL_DEFER.d=0;MILL_DEFER.q.length=0;return _n.apply(this,arguments);};}
/* ระเบิดVery Fat Man: cancelled or not, กุ่ย / ฮอล / นาย are still sent to Hell (they are its Cost) */
async function bombPay(p){try{const P=G.players[p],ag=agents[p],set=[];
  for(const n of TRIO){const cands=[...P.hand.filter(i=>isAv(i)&&trioIs(i,n)),...P.field.filter(u=>trioIs(u,n))].filter(x=>!set.includes(x));if(!cands.length)continue;
    const pk=cands.length===1?cands:await ag.pickCards(`ระเบิดVery Fat Man (ถูกยกเลิก): เลือก ${n} ที่ต้องส่งลงนรกเป็นค่า Cost`,cands,{min:1,max:1,prefer:"low"});const x=(pk&&pk[0])||cands[0];set.push(x);}
  for(const x of set)sacrifice(p,x);if(set.length)log(`ระเบิดVery Fat Man ถูกยกเลิก — ${PN(p)}ยังต้องส่ง ${set.map(x=>C(x).name).join(", ")} ลงนรก`,"sys");render();}catch(e){console.warn(e);}}
{const _rc=reactChain;reactChain=async function(p,inst){const r=await _rc.apply(this,arguments);if(r&&inst&&inst.print==="SD02-016")await bombPay(p);return r;};}
if(typeof b11SirCancel==="function"){const _s=b11SirCancel;b11SirCancel=async function(p,inst){const r=await _s.apply(this,arguments);if(r&&inst&&inst.print==="SD02-016")await bombPay(p);return r;};}
{const _x=xMagicCancel;xMagicCancel=async function(p,inst){const r=await _x.apply(this,arguments);if(r&&inst&&inst.print==="SD02-016")await bombPay(p);return r;};}
/* รัททาทุยเกาะหน้า after ไพรมอล gives up a รัททาทุย */
async function ratSacReact(p,v){try{const X=XR["BT08-058"];if(!X||!X.died||G.over)return;const i=G.players[p].hand.find(x=>x.print==="BT08-058");if(i)await X.died(p,i,v,p,"เซ่นไหว้","sacrifice");}catch(e){console.warn(e);}}
/* พระถังซัมจั๋ง: says why the จุติ cannot work, and does not ask for a discard when no ซุนหงอคง / ตือโป๊ยก่าย / ซัวเจ๋ง is left in the Deck */
if(XC["BT11-047"])XC["BT11-047"].inc=async(p,u)=>{const P=G.players[p],ok=i=>xAv(i)&&(b11Wu(i)||b11Pig(i)||b11Sand(i));
  if(!P.hand.some(xAv)){log("จุติ พระถังซัมจั๋ง: ไม่มี Avatar บนมือให้ทิ้ง","sys");return;}if(!fieldRoom(p)){log("จุติ พระถังซัมจั๋ง: Avatar Zone เต็ม","sys");return;}
  if(!P.deck.some(ok)){log("จุติ พระถังซัมจั๋ง: ไม่มี ซุนหงอคง / ตือโป๊ยก่าย / ซัวเจ๋ง ใน Deck","sys");return;}
  if(!(await xYes(p,u,"จุติ พระถังซัมจั๋ง","ทิ้ง Avatar 1 ใบ เพื่ออัญเชิญ ซุนหงอคง / ตือโป๊ยก่าย / ซัวเจ๋ง จาก Deck ไหม?",()=>true)))return;
  if(!(await discardN(p,1,"พระถังซัมจั๋ง: ทิ้ง Avatar 1 ใบ",xAv)))return;await summonPick(p,"deck",ok,"พระถังซัมจั๋ง");shuffle(P.deck);render();};
/* โอตะปุส (and any worn Avatar with a คำสั่งเสีย): destroyed together with the Avatar it is worn by, or destroyed by itself — its คำสั่งเสีย works */
function wornLastQ(m,owner){try{const h=XC[m.print];if(!h||!h.last||C(m).type!=="Avatar")return;const inHell=[0,1].some(q=>G.players[q].hell.some(x=>x.uid===m.uid));if(!inHell)return;
  if(G.players[opp(owner)].field.some(x=>x.print==="BT08-031"&&overdose(x))){log(`${C(m).name}: คำสั่งเสียทำงานไม่ได้ (Overdose)`,"sys");return;}
  (G.trig=G.trig||[]).push({kind:"x",print:m.print,p:owner,u:{uid:m.uid,print:m.print},turn:G.turnNo});}catch(e){console.warn(e);}}
const wornLastList=u=>(u&&u.mods||[]).filter(m=>{const h=XC[m.print];return h&&h.last&&C(m).type==="Avatar";});
{const _d=destroyUnits;destroyUnits=async function(uids){const W=[];try{for(const id of uids||[]){const f=findUnit(id);if(f)for(const m of wornLastList(f.u))W.push({m,o:cardOwnerOf(m)!=null?cardOwnerOf(m):f.p});}}catch(e){}
  const r=await _d.apply(this,arguments);for(const w of W)if(!allUnits().some(u=>(u.mods||[]).some(x=>x.uid===w.m.uid)))wornLastQ(w.m,w.o);return r;};}
{const _d=destroyFieldCard;destroyFieldCard=async function(x){let o=null;try{if(x&&C(x).type==="Avatar"&&XC[x.print]&&XC[x.print].last){const w=allUnits().find(u=>(u.mods||[]).includes(x));if(w){const f=findUnit(w.uid);o=cardOwnerOf(x)!=null?cardOwnerOf(x):f.p;}}}catch(e){}
  const r=await _d.apply(this,arguments);if(o!=null&&!allUnits().some(u=>(u.mods||[]).some(y=>y.uid===x.uid)))wornLastQ(x,o);return r;};}
/* พีเจี้ยน 3000: เครื่องบิน Super Air on the Avatar Zone is a Magic Card turned into an Avatar — it can be worn on it */
{const _c=canBoard;canBoard=function(tank,rider){if(rider&&rider.print==="BT06-032")return !!tank&&tank.uid!==rider.uid&&(isAv(tank)||!!tank.asAvatar)&&isPlane(tank);return _c.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-25e",title:"อัปเดต 25 ต.ค. 2569 (รอบ 41)",groups:[["แก้บั๊กการ์ด",[
  "ธรณีสูบ: การ์ดที่สั่งธรณีสูบ ทำผลของตัวเองให้เสร็จก่อน แล้วค่อยทำผลของการ์ดที่ถูกสูบ (ซีเกิร์ดจากนรก อัญเชิญตัวเองก่อน / การ์ดไวรัส ทำผลตัวเองก่อน)",
  "ระเบิดVery Fat Man: ถูกยกเลิก ก็ยังต้องส่ง กุ่ย ฮอล นาย ลงนรก",
  "รัททาทุยเกาะหน้า: ใช้ได้เมื่อ ไพรมอล เซ่นไหว้รัททาทุย",
  "พระถังซัมจั๋ง: บอกเหตุผลเมื่อจุติทำงานไม่ได้ และไม่ให้ทิ้งการ์ดถ้าไม่มีลูกศิษย์ใน Deck",
  "พีเจี้ยน 3000: สวมใส่ เครื่องบิน Super Air ได้ (กระเป๋า / หมาเครื่องบิน ไม่นับเป็นเครื่องบิน)",
  "โอตะปุส: ถูกทำลายขณะสวมใส่ไอดอล คำสั่งเสีย (จั่ว 1 ใบ) ทำงาน",
  "พิภพรัททาทุย: ป้าย MAX บน Avatar Zone แสดง 6 · การ์ดพิมพ์ BT04-059 ใช้ได้เหมือนกัน"]]]});

/* ==== v317 ==== */
/* ranking, new season "s2": counted only from matchmaking games (a room with a friend can be used to pump the score); the stats start from 0.
   score = win rate (%) × plays ÷ (plays + 10) — more games and a higher win rate both lift it */
const RK2_SEASON="s2",RK2={mute:0};
const rk2Stats=()=>{const v=loadStats().rk2;return v&&v.season===RK2_SEASON?{plays:v.plays||0,wins:v.wins||0,streak:v.streak||0,best:v.best||0}:{plays:0,wins:0,streak:0,best:0};};
const rk2Score=v=>v.plays?Math.round(v.wins/v.plays*100*v.plays/(v.plays+10)*10)/10:0;
rkPush=function(){if(RK2.mute||typeof ONL==="undefined"||!ONL.on||!ONL.user)return;const v=rk2Stats();
  const o={name:(onlName()||"ผู้เล่น").slice(0,20),plays:v.plays,wins:v.wins,best:v.best,rate:v.plays>=RK_MIN?1000+rk2Score(v):-1};
  rkA().then(x=>x.push(o)).catch(e=>netWarn("rank",e));};
{const _rm=recordMatch;recordMatch=function(winner){let ranked=false;try{ranked=rkPvpNow()&&NET.lastKind==="match"&&!!G&&(G.turnNo||0)>=1;}catch(e){}
  RK2.mute=1;let r;try{r=_rm.apply(this,arguments);}finally{RK2.mute=0;}
  if(ranked)try{const s=loadStats();let v=s.rk2;if(!v||v.season!==RK2_SEASON)v=s.rk2={season:RK2_SEASON,plays:0,wins:0,streak:0,best:0};
    v.plays++;if(winner===HUMAN){v.wins++;v.streak++;v.best=Math.max(v.best,v.streak);}else v.streak=0;saveStats(s);rkPush();}catch(e){console.warn(e);}
  return r;};}
/* event: รางวัลรีเซ็ทอันดับ — money 1000 and one Promo card the player chooses */
GAME_EVENTS.push({id:"rkreset2026",title:"รางวัลรีเซ็ทอันดับ",text:"อันดับเริ่มนับใหม่ เนื่องจากเปลี่ยนระบบคำนวณคะแนนใหม่ (นับเฉพาะจับคู่อัตโนมัติ) — รับได้ 1 ครั้งต่อบัญชี เลือกการ์ด Promo ได้ 1 ใบ",
  from:"2026-10-23",to:"2026-10-24",until:"2026-10-24T11:59:00+07:00",gift:{coins:1000,promoPick:1}});
{const _g=evGiftHTML;evGiftHTML=function(g){let s=_g.apply(this,arguments);if(g&&g.promoPick)s+=`<span class="ev-g"><span class="ga-rare r-PRMO">PRMO</span><b>เลือก Promo ${g.promoPick} ใบ</b></span>`;return s;};}
{const _h=evHTML;evHTML=function(){let s=_h.apply(this,arguments);for(const e of GAME_EVENTS)if(e.gift&&e.gift.promoPick)s=s.split(`data-evgo="${esc(e.id)}"`).join(`data-evpromo="${esc(e.id)}"`);return s;};}
function evPromoPick(ev){const pool=Object.keys(PRMO_MAP).filter(k=>CARDS[PRMO_MAP[k]]);
  return new Promise(res=>{let el=$("evPick");if(!el){el=document.createElement("div");el.id="evPick";document.body.appendChild(el);}let sel=null,q="",onlyNew=true;const coll=loadColl();
    el.innerHTML=`<div class="ep-box" role="dialog" aria-label="เลือกการ์ด Promo 1 ใบ"><div class="ep-head"><span class="db-plate">เลือกการ์ด Promo 1 ใบ</span><small>${esc(ev.title)} · กดค้างเพื่อดูการ์ดใหญ่</small></div>
      <div class="ep-tools"><input class="ep-q" type="search" placeholder="ค้นหาชื่อการ์ด" aria-label="ค้นหาชื่อการ์ด"><label class="ep-newl"><input type="checkbox" class="ep-new" checked> เฉพาะที่ยังไม่มี</label></div>
      <div class="ep-grid"></div><div class="ep-foot"><div class="ep-sel"></div><div class="ep-btns"><button type="button" class="btn" data-ep="no">ยกเลิก</button><button type="button" class="btn primary" data-ep="go" disabled>รับการ์ด</button></div></div></div>`;
    el.hidden=false;const grid=el.querySelector(".ep-grid");
    const paint=()=>{const L=pool.filter(k=>(!q||String(CARDS[PRMO_MAP[k]].name).toLowerCase().includes(q))&&(!onlyNew||!promoOwned(coll,k)||sel===k));
      grid.innerHTML=L.map(k=>{const c=CARDS[PRMO_MAP[k]],on=sel===k,own=promoOwned(coll,k);return `<button type="button" class="ep-c${on?" on":""}" data-k="${k}" data-zprint="${c.print}" aria-pressed="${on}"><img src="${IMG(k)}" alt="${esc(c.name)}" loading="lazy"><span class="ga-rare r-PRMO">PRMO</span>${own?'<i class="ep-own">มีแล้ว</i>':""}${on?'<b class="ep-no">1</b>':""}<small>${esc(c.name)}</small></button>`;}).join("")||'<p class="pg-empty">ไม่พบการ์ด</p>';
      el.querySelector(".ep-sel").innerHTML=sel?`เลือกแล้ว <b>${esc(CARDS[PRMO_MAP[sel]].name)}</b>`:"ยังไม่ได้เลือก";el.querySelector('[data-ep="go"]').disabled=!sel;};
    paint();
    el.querySelector(".ep-q").oninput=e=>{q=e.target.value.trim().toLowerCase();paint();};el.querySelector(".ep-new").onchange=e=>{onlyNew=e.target.checked;paint();};
    const done=v=>{el.hidden=true;el.innerHTML="";el.onclick=null;res(v);};
    el.onclick=e=>{const b=e.target.closest("[data-k]");if(b){sel=sel===b.dataset.k?null:b.dataset.k;paint();return;}const x=e.target.closest("[data-ep]");if(!x)return;if(x.dataset.ep==="no")done(null);else if(sel)done(sel);};});}
function evPromoClaim(id,k){const e=evActive().find(x=>x.id===id);if(!e||evGot(e)||!PRMO_MAP[k])return null;const s=loadStats();s.evGot=s.evGot||{};s.evGot[e.id]=Date.now();saveStats(s);
  const c=loadColl(),g=e.gift||{};if(g.coins)c.coins+=g.coins;c.promo=c.promo||{};c.alts=c.alts||{};const base=PRMO_MAP[k],isNew=!c.promo[k];let refund=0;
  if(isNew){c.promo[k]=1;c.alts[base+"-PRMO"]=(c.alts[base+"-PRMO"]||0)+1;}else{refund=DUP_REFUND.SEC;c.coins+=refund;}saveColl(c);
  try{if(typeof onlNow==="function")setTimeout(onlNow,50);}catch(e){}return {e,coins:g.coins||0,cards:[{rare:"PRMO",print:base,alt:k,isNew,refund:refund||undefined}]};}
document.addEventListener("click",async e=>{const b=e.target.closest("#modal [data-evpromo]");if(!b)return;e.preventDefault();e.stopImmediatePropagation();
  const ev=evActive().find(x=>x.id===b.dataset.evpromo);if(!ev||evGot(ev))return;const k=await evPromoPick(ev);if(!k)return;const res=evPromoClaim(ev.id,k);if(!res)return;
  if(typeof SFX!=="undefined")SFX.play("flip");if(res.coins)zwToast(`ได้เงิน +${res.coins.toLocaleString("th-TH")}`);
  const close=document.querySelector("#modal .row .btn");close&&close.click();showReward(res.cards,`${res.e.title} · เงิน +${res.coins}`);},true);
/* "ไม่รับผลจากความสามารถ Magic Card ของฝ่ายตรงข้าม" (วีรชนชีวภาพ, ริกกี้ คุณตา …): whatever a Magic of the other side does to it straight away
   — POWER lowered for good (ไปเลยมอนตี้), lost abilities, cannot attack / change state — is undone at once */
function mpSnap(p){try{const o=opp(p);return G.players[o].field.filter(u=>magicProof(u,p)).map(u=>({u,perm:(u.perm||[]).slice(),buffs:(u.buffs||[]).slice(),tb:(u.tbuffs||[]).slice(),na:u.noAbilUntil,ca:u.cantAtk,sl:u.stateLock}));}catch(e){return [];}}
function mpRestore(S){let paint=false;for(const s of S){const u=s.u;if(!findUnit(u.uid))continue;let any=false;
    for(const [k,old] of [["perm",s.perm],["buffs",s.buffs],["tbuffs",s.tb]]){const cur=Array.isArray(u[k])?u[k]:[];const added=cur.filter(b=>!old.includes(b)&&b&&b.v<0),lost=old.filter(b=>!cur.includes(b));
      if(added.length||lost.length){u[k]=[...lost,...cur.filter(b=>!added.includes(b))];any=true;}}
    if(u.noAbilUntil!==s.na){u.noAbilUntil=s.na;any=true;}if(u.cantAtk!==s.ca){u.cantAtk=s.ca;any=true;}if(u.stateLock!==s.sl){u.stateLock=s.sl;any=true;}
    if(any){paint=true;log(`${nm(u)} ไม่รับผล Magic ของฝ่ายตรงข้าม`,"sys");}}if(paint)render();}
{const _u=useReact;useReact=async function(p,inst){const S=mpSnap(p);try{return await _u.apply(this,arguments);}finally{mpRestore(S);}};}
{const _c=castMagicCore;castMagicCore=async function(p){const S=mpSnap(p);try{return await _c.apply(this,arguments);}finally{mpRestore(S);}};}
NOTICES.unshift({id:"2569-10-25f",title:"ประกาศจากผู้พัฒนา + อัปเดต (รอบ 42)",groups:[
  ["รีเซ็ทอันดับ",["ระบบอันดับนับเฉพาะเกมจาก จับคู่อัตโนมัติ — ห้องเล่นกับเพื่อนไม่นับแล้ว (ป้องกันการปั๊มคะแนน)",
    "คะแนนคิดใหม่: อัตราชนะ × เกมที่เล่น ÷ (เกมที่เล่น + 10) — ให้น้ำหนักคนที่แข่งเยอะและชนะเยอะ",
    "อันดับเดิมรีเซ็ทแล้ว ทุกคนเริ่มนับใหม่ · เล่นจับคู่อัตโนมัติครบ 5 เกม ขึ้นตารางอันดับ",
    "อีเวนต์ รางวัลรีเซ็ทอันดับ: เงิน 1,000 + เลือกการ์ด Promo 1 ใบ — หมดเขต 24 ต.ค. 2569 เวลา 11:59 น. (กดที่ปุ่มอีเวนต์หน้าแรก)"]],
  ["จากผู้พัฒนา",["ขอบคุณผู้เล่นใหม่ทุกท่านครับ",
    "ตอนนี้ไม่มีโค้ดแจกนะครับ",
    "ขอความร่วมมืองดแชร์เกมให้คนอื่นก่อน เพราะไม่มีเงินจ่ายค่าเซิร์ฟเวอร์แล้วครับ",
    "ขอบคุณที่สนใจครับ อย่าลืมอุดหนุน BT11 และการ์ดใหม่ๆ กันนะครับ"]],
  ["แก้บั๊กการ์ด",["วีรชนชีวภาพ (และการ์ดที่ไม่รับผล Magic ฝ่ายตรงข้าม): กัน ไปเลยมอนตี้ และผลของ Magic ฝ่ายตรงข้ามทุกแบบ (ลด POWER ถาวร / เสียความสามารถ / ห้ามโจมตี)"]]]});

/* ==== v318 ==== */
/* ลงกาโพรเทคชั่น: the whole card text (it was cut after "{Symbol ยักษ์") */
for(const o of [CARDS["BT09-063"],CARD_DB.find(c=>c.print==="BT09-063")])if(o)o.text="เมื่อ Avatar {Symbol ยักษ์} บน Avatar Zone ฝ่ายเราต่อสู้ : เลือก Avatar {Symbol ยักษ์} 1 ใบ ที่ไม่ได้ต่อสู้และอยู่ในสภาพตื่น บน Avatar Zone ฝ่ายเรา เปลี่ยน Avatar ใบที่เลือกเป็น สภาพนอน และนำ POWER ของ Avatar ใบที่เลือก เพิ่มให้ Avatar {Symbol ยักษ์} ที่กำลังต่อสู้";
/* มายา เรื่องราว เทพเจ้าสายฟ้า: 2 GEM สีเขียว */
for(const o of [CARDS["BT11-049"],CARD_DB.find(c=>c.print==="BT11-049")])if(o){o.gem=2;o.gemColor="เขียว";}
/* บีมมมมมมมมมม (official Q&A): destroys an AVATAR of the other side in any Zone — the Avatar Zone, an Avatar on the Magic Zone or worn by
   another Avatar — not a Construct or a Magic Card */
const beamPool=p=>{const q=opp(p),O=G.players[q];return [...O.field.filter(u=>canTarget(u,p)),...mzOf(q).filter(e=>xAv(e)),...O.field.flatMap(u=>(u.mods||[]).filter(m=>C(m).type==="Avatar"))];};
if(XM["BT04-044"]){const X=XM["BT04-044"];
  X.why=p=>G.players[p].hand.length<2?"ต้องมีการ์ดบนมือให้ทิ้ง":!beamPool(p).length?"ฝ่ายตรงข้ามไม่มี Avatar ที่เลือกได้":null;
  X.run=async(p,i,c)=>{if(G.players[p].hand.includes(c.d)){takeFromHand(p,c.d.uid);toHell(p,c.d);}const L=beamPool(p);if(!L.length)return;
    const t=L.length===1?L[0]:await pickFrom(p,L,"บีมมม: เลือก Avatar ฝ่ายตรงข้ามที่จะทำลาย (Avatar Zone / Magic Zone / ที่สวมใส่อยู่)",{prefer:"enemy"});if(!t)return;await destroyFoeCard(p,t,"บีมมมมมมมมมม");};
  X.bot=p=>beamPool(p).some(u=>keepValue(u,opp(p))>=2.5);}
NOTICES.unshift({id:"2569-10-25g",title:"อัปเดต 25 ต.ค. 2569 (รอบ 43)",groups:[["แก้บั๊กการ์ด",[
  "ลงกาโพรเทคชั่น: POWER ที่เพิ่มเป็นแบบถาวร และใช้ซ้ำให้ POWER ต่อกันได้ (ตามคำตอบ Q&A) · แก้ข้อความการ์ดที่ขาด",
  "40ดีกรีแมน: ฝ่ายที่ถูกโจมตีเลือกให้โจมตี LIFE ได้ด้วย",
  "ลาพิเน่ โพลีกอน: ทิ้งการ์ด 1 ครั้ง ใช้ลาพิเน่ในนรกได้ 1 ใบ (ตามคำตอบ Q&A)",
  "มายา เรื่องราว เทพเจ้าสายฟ้า: 2 GEM สีเขียว",
  "บีมมมมมมมมมม: ทำลายได้เฉพาะ Avatar ฝ่ายตรงข้าม ทุก Zone (Avatar Zone / Magic Zone / ที่สวมใส่อยู่) — Construct และ Magic ไม่ได้"]]]});

/* ==== v319 ==== */
NOTICES.unshift({id:"2569-10-25h",title:"อัปเดต 25 ต.ค. 2569 (รอบ 44)",groups:[["แก้บั๊ก",[
  "Token วานร (และ Token ทุกแบบ): แสดง POWER ปัจจุบันบนการ์ด — POWER ที่ได้จาก Land / การ์ดอื่น ขึ้นบนการ์ดแล้ว"]]]});

/* ==== v320 ==== */
/* ตุ๊กตางูพันคอ: the Avatar wearing it must attack when it can (an Avatar, a Construct or the LIFE) — the turn cannot end before; the bot attacks too */
const MUST_ATK_MODS=new Set(["CC01-047","CC02-048"]);const snakeUnits=p=>G.players[p].field.filter(u=>!u.tapped&&(u.mods||[]).some(m=>MUST_ATK_MODS.has(m.print)));
function snakeTarget(p,u){try{if(typeof canBattle==="function"&&!canBattle())return null;if(u.tapped||!G.players[p].field.includes(u))return null;const ph=G.phase;G.phase="battle";
  try{const O=G.players[opp(p)],tg=["life",...O.field.map(x=>x.uid),...(O.cons||[]).map(k=>k.uid)];return tg.find(t=>!attackCheck(p,u.uid,t))||null;}finally{G.phase=ph;}}catch(e){return null;}}
{const _m=mustAttack;mustAttack=function(p){const r=_m.apply(this,arguments);if(r)return r;try{if(!G||!G.players||G.over||G.active!==p)return null;return snakeUnits(p).find(u=>snakeTarget(p,u))||null;}catch(e){return null;}};}
{const _e=endTurn;endTurn=async function(){try{const p=G&&G.active;if(G&&G.players&&!G.over&&!NET.on&&p===AI){for(let k=0;k<8&&!G.over;k++){const u=snakeUnits(AI).find(x=>snakeTarget(AI,x));if(!u)break;
      if(G.phase!=="battle"&&typeof goBattle==="function")await goBattle();if(G.over||G.phase!=="battle")break;const t=snakeTarget(AI,u);if(!t)break;log(`${(u.mods||[]).some(m=>m.print==="CC02-048")?"ปืนจักรวุทธ":"ตุ๊กตางูพันคอ"}: ${nm(u)} ต้องโจมตี`,"sys");const _cw=G.chakraWake|0;await attack(AI,u.uid,t);if(G.players[AI].field.includes(u)&&!u.tapped&&(G.chakraWake|0)===_cw)break;}}}catch(e){console.warn(e);}
  return _e.apply(this,arguments);};}
/* ยาแก้ไอน้ำดำ: the Avatar wearing it never goes below — no POWER lowered in any way (minus effects, a lower POWER ตั้งต้น, fighting with
   the POWER ตั้งต้น / the Cost …); gains still count */
const yaaOn=u=>!!u&&(u.mods||[]).some(m=>m.print==="BT03-053");
{const _pp=powerParts;powerParts=function(u,owner){const r=_pp.apply(this,arguments);try{if(yaaOn(u)&&Array.isArray(r)&&r.length){const pr=C(u).power||0;if(r[0]&&r[0][1]<pr)r[0]=[r[0][0],pr];
  for(let k=r.length-1;k>0;k--)if(r[k][1]<0)r.splice(k,1);}}catch(e){}return r;};}
{const _p=power;power=function(u,owner){const v=_p.apply(this,arguments);try{if(yaaOn(u)&&findUnit(u.uid)){const o=owner!=null?owner:findUnit(u.uid).p;const s=powerParts(u,o).reduce((a,x)=>a+x[1],0);return Math.max(v,s);}}catch(e){}return v;};}
NOTICES.unshift({id:"2569-10-25i",title:"อัปเดต 25 ต.ค. 2569 (รอบ 45)",groups:[["แก้บั๊กการ์ด",[
  "ตุ๊กตางูพันคอ: Avatar ที่สวมใส่ ถ้าโจมตีได้ต้องสั่งโจมตี (โจมตี LIFE ก็ได้) — จบเทิร์นไม่ได้จนกว่าจะโจมตี",
  "ยาแก้ไอน้ำดำ: POWER ไม่ลดในทุกกรณี (ทั้งการลด POWER, การตั้ง POWER ตั้งต้นให้ต่ำลง, การต่อสู้ด้วย POWER ตั้งต้น) แต่ยังเพิ่มได้"]]]});

/* ==== v321 ==== */
/* จับคู่: after a match is over the room is no longer "the room to come back to" — a reload (e.g. for a new version) used to join it again
   and show the old result (แพ้) at once, counting it again */
{const _g=showGameOver;showGameOver=function(){try{if(typeof NET!=="undefined"&&(NET.on||NET.inGame))sessionStorage.removeItem("botcg-netroom");}catch(e){}return _g.apply(this,arguments);};}
{const _a=netApplyState;netApplyState=function(v){const r=_a.apply(this,arguments);try{if(G&&G.over)sessionStorage.removeItem("botcg-netroom");}catch(e){}return r;};}
{const _f=NET_H.full;NET_H.full=function(d){const r=_f.apply(this,arguments);try{if(d&&d.over){try{sessionStorage.removeItem("botcg-netroom");}catch(e){}if(NET.room)NET.room.err="";showHome();zwToast("เกมในห้องนั้นจบไปแล้ว");}}catch(e){}return r;};}
NOTICES.unshift({id:"2569-10-25j",title:"อัปเดต 25 ต.ค. 2569 (รอบ 46)",groups:[["จับคู่ / ออนไลน์",[
  "แก้: เจอห้องแล้วขึ้นว่าแพ้ทันที — เกิดตอนรีเฟรชหน้าเว็บหลังเกมจบ ระบบพากลับเข้าห้องเดิมแล้วแสดงผลเกมเก่าซ้ำ (และนับอันดับซ้ำ) ตอนนี้ไม่เกิดแล้ว",
  "อันดับ: นับเฉพาะเกมจับคู่ที่เริ่มเล่นจริง (จบตั้งแต่ยังไม่เริ่มเทิร์นไม่นับ)",
  "จับคู่: รอเจ้าของห้องเริ่มเกมนานขึ้น ไม่หลุดออกก่อนเกมเริ่ม"]]]});

/* ==== v322 ==== */
/* SEC / special pictures of a card with two prints are kept under one of them (ไปเลยมอนตี้ SEC is BT02-054-SCR, the card is KD01-018 now):
   a picture not found under its own print is taken from the other print */
const imgAlts=k=>{const m=/^(.*)-(SCR|PR|CPR|USEC)$/.exec(k);if(!m)return [];const p=m[1],s=m[2],A=new Set();
  if(ALIAS[p])A.add(ALIAS[p]);if(DUP_GONE[p])A.add(DUP_GONE[p]);for(const [a,b] of Object.entries(DUP_GONE))if(b===p)A.add(a);for(const [a,b] of Object.entries(ALIAS))if(b===p)A.add(a);A.delete(p);return [...A].map(x=>x+"-"+s);};
{const _i=IMG;IMG=function(k){try{const s=String(k||"");if(s&&!PACK[s])for(const a of imgAlts(s))if(PACK[a])return PACK[a];}catch(e){}return _i.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-25k",title:"อัปเดต 25 ต.ค. 2569 (รอบ 47)",groups:[
  ["แก้บั๊ก",["การ์ด SEC บางใบไม่ขึ้นรูปในเกม (ไปเลยมอนตี้, ชายจากอนาคต และการ์ดที่มี 2 รหัส) — ขึ้นแล้ว"]],
  ["ปรับรางวัล",["เล่นกับบอทระดับยาก: รางวัลเท่ากับเล่นกับคน (ชนะ 3 ใบ / แพ้ 1 ใบ · EXP 100 / 40)"]]]});

/* ==== v323 ==== */
/* ไปเลยมอนตี้ has a SEC (its picture is the old BT02-054 SEC): KD01-018 is a SEC card again — it is in the SEC draws of the general box,
   the SD-KD box and the BT02 box (where it came from) */
for(const o of [CARDS["KD01-018"],CARD_DB.find(c=>c.print==="KD01-018")])if(o)o.scr=1;
GA_POOLS=null;for(const k of Object.keys(GA_SETP))delete GA_SETP[k];
{const _g=gaSetPools;gaSetPools=function(set){const o=_g.apply(this,arguments);try{if(set==="BT02"&&o&&Array.isArray(o.SECR)&&!o.SECR.includes("KD01-018"))o.SECR.push("KD01-018");}catch(e){}return o;};}
NOTICES.unshift({id:"2569-10-25l",title:"อัปเดต 25 ต.ค. 2569 (รอบ 48)",groups:[["กล่องสุ่มการ์ด",["SEC ไปเลยมอนตี้ กลับมาสุ่มได้แล้ว (กล่องทั่วไป / กล่อง SD-KD / กล่อง BT02)"]]]});

/* ==== v324 ==== */
/* a keyword ability being used (สามัคคี): the other side's React that answers an ability (เชาว์ปัญญาลิง, Skill : Hypersense) and พระพิฆเนศ */
async function kwAbilWindow(p,u,abil){try{if(!G||!G.players||G.over||!u||noAbil(u)||!findUnit(u.uid))return false;const o=opp(p),O=G.players[o];
    if(!O.used.React&&O.noReact!==G.turnNo&&O.hand.some(i=>ABIL_RX.has(i.print))){const ev={kind:"ability",unit:u,card:u,by:p,abil};
      if(reactOptions(o,ev).length){await xReactWindow(o,ev);if(ev.cancelled){render();return true;}}}
    if(O.field.some(x=>x.print==="BT10-001"&&!noAbil(x))&&findUnit(u.uid)&&await ganeshaCancel(p,u,abil)){render();return true;}}catch(e){console.warn(e);}return false;}
NOTICES.unshift({id:"2569-10-25m",title:"อัปเดต 25 ต.ค. 2569 (รอบ 49)",groups:[["แก้บั๊กการ์ด",[
  "เชาว์ปัญญาลิง / Skill : Hypersense: ใช้ตอบโต้ตอนฝ่ายตรงข้ามใช้ สามัคคี ได้ด้วย (ถูกยกเลิก Avatar นั้นนอนแต่ไม่ได้เพิ่ม POWER) — สั่งใช้ / อัตโนมัติ ใช้ได้เหมือนเดิม",
  "จอมเวทย์ เดสสึหวา: ทิ้งการ์ดตอนจุติ ลาพิเน่ โพลีกอน ในนรกใช้ความสามารถต่อได้"]]]});

/* ==== v325 ==== */
/* พระนารายณ์ เทพผู้พิทักษ์: its "halve the POWER ตั้งต้น instead of being destroyed" is an automatic ability being used — เชาว์ปัญญาลิง /
   Hypersense / พระพิฆเนศ can answer it; answered, the Avatar has no abilities and is destroyed */
if(XC["KD01-005"]&&XC["KD01-005"].saveSelf){const _s=XC["KD01-005"].saveSelf;XC["KD01-005"].saveSelf=async function(p,u,why,how){
  try{if(!u.kd5&&(!how||how==="destroy")&&!noAbil(u)&&await kwAbilWindow(p,u,"อัตโนมัติ")){log(`${nm(u)}: ความสามารถถูกยกเลิก — ถูกทำลาย`,"sys");return false;}}catch(e){console.warn(e);}
  if(noAbil(u))return false;return _s.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-25n",title:"อัปเดต 25 ต.ค. 2569 (รอบ 50)",groups:[["แก้บั๊กการ์ด",[
  "น้องสาม ผู้รู้ความจริง: POWER จากการสอดแนมไม่สะสมแล้ว — โจมตีครั้งใหม่ POWER กลับเป็นตั้งต้นก่อนสอดแนมรอบใหม่",
  "เชาว์ปัญญาลิง: ใช้ตอบโต้ความสามารถของ พระนารายณ์ เทพผู้พิทักษ์ (ลด POWER ตั้งต้นแทนการถูกทำลาย) ได้ — ใช้แล้วพระนารายณ์ไม่มีความสามารถและถูกทำลาย"]]]});

/* ==== v326 ==== */
/* ONLINE: the friend's "สั่งใช้" sends the ability's number; number 0 (ไพรมอล รัททาทุย — the first ability in the list) was read as "me"
   (player 0) on the way and the host used the wrong ability, so nothing happened. The number now goes as text, and the host also reads an
   old friend's "me" in that place as ability 0. */
{const _a=netAct;netAct=function(name,args){if(name==="ab"&&Array.isArray(args)&&typeof args[0]==="number")args=[String(args[0]),...args.slice(1)];return _a.call(this,name,args);};}
{const _r=netRunAct;netRunAct=function(d){try{if(d&&d.name==="ab"&&Array.isArray(d.args)&&d.args[0]==="__me")d=Object.assign({},d,{args:[0,...d.args.slice(1)]});}catch(e){}return _r.call(this,d);};}
NET_H.act=d=>{NET.acts=NET.acts.then(()=>netRunAct(d)).catch(e=>netWarn("act",e));};
NOTICES.unshift({id:"2569-10-25o",title:"อัปเดต 25 ต.ค. 2569 (รอบ 51)",groups:[["ออนไลน์",["ไพรมอล รัททาทุย: ฝั่งผู้เข้าห้องกด สั่งใช้ เรียกรัททาทุย แล้วไม่มีอะไรเกิดขึ้น — แก้แล้ว"]]]});

/* ================= Manual Cloud Save System (Save มือ พร้อม Cooldown 1 นาที) ================= */
const TC_MANUAL_SAVE_COOLDOWN_MS = 60000;
let tcLastSaveTimestamp = 0;
let tcSaveCooldownInterval = null;

function tcUpdateSaveButtonUI(){
  const btn = document.getElementById("tcHomeSaveBtn");
  if(!btn) return;
  const txt = document.getElementById("tcSaveBtnTxt");
  const elapsed = Date.now() - tcLastSaveTimestamp;
  const remaining = Math.ceil((TC_MANUAL_SAVE_COOLDOWN_MS - elapsed) / 1000);

  if(remaining > 0){
    btn.classList.add("cooldown");
    if(txt) txt.textContent = `${remaining}s`;
    btn.title = `กำลังรอคูลดาวน์ (${remaining} วินาที) ก่อนจะบันทึกได้อีกครั้ง`;
  } else {
    btn.classList.remove("cooldown");
    if(txt) txt.textContent = "บันทึก";
    btn.title = "กดเพื่อบันทึกข้อมูล (Save) ขึ้น Cloudflare D1";
    if(tcSaveCooldownInterval){
      clearInterval(tcSaveCooldownInterval);
      tcSaveCooldownInterval = null;
    }
  }
}

async function tcHandleManualSave(){
  const elapsed = Date.now() - tcLastSaveTimestamp;
  const remaining = Math.ceil((TC_MANUAL_SAVE_COOLDOWN_MS - elapsed) / 1000);
  if(remaining > 0){
    if(typeof zwToast === "function"){
      zwToast(`⏳ กรุณารอคูลดาวน์อีก ${remaining} วินาที ก่อนกดบันทึกใหม่`);
    }
    return;
  }

  const active = typeof tcGetActiveUser === "function" ? tcGetActiveUser() : null;
  if(!active){
    if(typeof zwToast === "function") zwToast("กรุณาเข้าสู่ระบบก่อนบันทึกข้อมูล");
    return;
  }

  const btn = document.getElementById("tcHomeSaveBtn");
  const txt = document.getElementById("tcSaveBtnTxt");
  if(txt) txt.textContent = "กำลังเซฟ...";
  if(btn) btn.classList.add("cooldown");

  try {
    // 1. Sync active account localStorage data bundle to memory (including profile avatar)
    const curP = (typeof loadProf === "function") ? loadProf() : {};
    const curDisp = curP.displayName || curP.name || (active ? active.split("#")[0] : "ผู้เล่น");
    curP.displayName = curDisp;
    curP.name = curDisp;
    if(typeof saveProf === "function") saveProf(curP);

    const accounts = typeof tcGetAccounts === "function" ? tcGetAccounts() : {};
    const ak = active.toLowerCase();
    if(accounts[ak]){
      accounts[ak].displayName = curDisp;
      accounts[ak].name = curDisp;
      accounts[ak].data = accounts[ak].data || {};
      accounts[ak].data.profile = JSON.stringify(curP);
      tcSaveAccounts(accounts);
    }
    tcSyncActiveAccountData(false);

    // 2. Push active user data to Cloudflare D1
    const pushRes = await TC_CLOUD.pushActiveData(false);
    if(!pushRes || !pushRes.ok){
      if(btn) btn.classList.remove("cooldown");
      tcUpdateSaveButtonUI();
      if(typeof zwToast === "function"){
        zwToast(`❌ ไม่สามารถบันทึกขึ้น Cloud ได้: ${(pushRes && pushRes.err) || 'network error'}`);
      }
      return;
    }

    // Set cooldown only upon confirmed success
    tcLastSaveTimestamp = Date.now();
    if(tcSaveCooldownInterval) clearInterval(tcSaveCooldownInterval);
    tcSaveCooldownInterval = setInterval(tcUpdateSaveButtonUI, 1000);
    tcUpdateSaveButtonUI();

    // 4. SHOW GUI MODAL NOTIFYING SAVE COMPLETE!
    tcShowSaveSuccessModal(pushRes);
  } catch(e){
    if(btn) btn.classList.remove("cooldown");
    if(typeof zwToast === "function") zwToast("⚠️ เกิดข้อผิดพลาดในการเชื่อมต่อ Cloud: " + (e.message || e));
    tcUpdateSaveButtonUI();
  }
}

function tcShowSaveSuccessModal(saveRes){
  let ov = document.getElementById("tcSaveSuccessModal");
  if(ov) ov.remove();

  ov = document.createElement("div");
  ov.id = "tcSaveSuccessModal";
  ov.style.cssText = "position:fixed;inset:0;z-index:999999;background:rgba(15,23,42,0.8);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;";

  const active = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "ผู้เล่น";
  const p = (typeof loadProf === "function" ? loadProf() : {}) || {};
  const dispName = p.displayName || p.name || active;
  const c = (typeof loadColl === "function" ? loadColl() : {}) || {};
  const s = (typeof loadStats === "function" ? loadStats() : {}) || {};
  const cardCount = (saveRes && typeof saveRes.cardCount === "number") ? saveRes.cardCount : Object.keys(c.cards || {}).length;
  const deckCount = (saveRes && typeof saveRes.deckCount === "number") ? saveRes.deckCount : (typeof customDecks === "function" ? customDecks().length : 0);
  const coins = (saveRes && typeof saveRes.coins === "number") ? saveRes.coins : (c.coins || 0);
  const lv = s.level || 1;
  const xp = s.xp || 0;
  const timeStr = new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  ov.innerHTML = `
    <div style="background:#fffdf9;border:3.5px solid var(--ink);border-radius:22px;box-shadow:8px 8px 0 var(--ink);width:100%;max-width:440px;overflow:hidden;box-sizing:border-box;animation:tcSlideRight 0.15s ease-out;display:flex;flex-direction:column;">
      <div style="background:linear-gradient(135deg, #10b981, #059669);color:#fff;padding:14px 18px;border-bottom:3.5px solid var(--ink);display:flex;align-items:center;justify-content:space-between;">
        <div style="font-size:16.5px;font-weight:800;display:flex;align-items:center;gap:8px;">
          <span>☁️</span> บันทึกข้อมูลขึ้น Cloud สำเร็จ!
        </div>
        <button type="button" id="tcSaveSuccessCloseX" style="background:transparent;border:none;color:#fff;font-size:22px;font-weight:700;cursor:pointer;padding:0 4px;line-height:1;">✕</button>
      </div>

      <div style="padding:20px 20px 16px;display:flex;flex-direction:column;align-items:center;text-align:center;">
        ${p.avatar ? `
          <div style="position:relative;width:64px;height:64px;margin-bottom:12px;">
            <img src="${p.avatar}" alt="" style="width:64px;height:64px;border-radius:50%;border:3px solid #16a34a;object-fit:cover;box-shadow:0 3px 0 var(--ink);">
            <span style="position:absolute;bottom:-2px;right:-2px;width:22px;height:22px;border-radius:50%;background:#16a34a;color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:900;">✓</span>
          </div>
        ` : `
          <div style="width:58px;height:58px;border-radius:50%;background:#dcfce7;border:3px solid #16a34a;color:#15803d;display:flex;align-items:center;justify-content:center;font-size:30px;margin-bottom:12px;box-shadow:0 3px 0 var(--ink);">
            ✓
          </div>
        `}
        
        <h3 style="margin:0 0 4px;font-size:18px;font-weight:800;color:#0f172a;">บันทึกข้อมูลเรียบร้อย 100%</h3>
        <p style="margin:0 0 16px;font-size:12.5px;color:#64748b;line-height:1.45;">
          ข้อมูลของคุณถูกอัปโหลดขึ้น Cloudflare D1 สำเร็จ สามารถใช้ไอดีนี้เล่นข้ามอุปกรณ์หรือเบราว์เซอร์อื่นได้ทันที
        </p>

        <div style="width:100%;background:#f8fafc;border:2px solid #e2e8f0;border-radius:14px;padding:12px 14px;box-sizing:border-box;margin-bottom:16px;text-align:left;display:grid;grid-template-columns:1fr 1fr;gap:8px 14px;font-size:13px;">
          <div><span style="color:#64748b;">👤 ไอดี:</span> <b style="color:#0f172a;word-break:break-all;">${esc(active)}</b></div>
          <div><span style="color:#64748b;">🏷️ ชื่อ:</span> <b style="color:#0f172a;">${esc(dispName)}</b></div>
          <div><span style="color:#64748b;">🪙 เหรียญ:</span> <b style="color:#b45309;">${fmtCoin(coins)}</b></div>
          <div><span style="color:#64748b;">🌟 เลเวล:</span> <b style="color:#2563eb;">Lv.${lv} (${fmtCoin(xp)} XP)</b></div>
          <div><span style="color:#64748b;">🃏 การ์ดทั้งหมด:</span> <b style="color:#15803d;">${cardCount} แบบ</b></div>
          <div><span style="color:#64748b;">🎴 เด็คที่เซฟ:</span> <b style="color:#7c3aed;">${deckCount} เด็ค</b></div>
          <div style="grid-column:1 / -1;display:flex;align-items:center;gap:8px;background:#fff;border:1.5px solid #e2e8f0;padding:6px 10px;border-radius:10px;">
            <span style="color:#64748b;">🖼️ รูปโปรไฟล์:</span>
            ${p.avatar ? `
              <img src="${p.avatar}" alt="" style="width:24px;height:24px;border-radius:50%;border:1.5px solid #16a34a;object-fit:cover;">
              <b style="color:#15803d;font-size:12.5px;">บันทึกรูปโปรไฟล์ขึ้น Cloud สำเร็จ ✓</b>
            ` : `
              <b style="color:#64748b;font-size:12.5px;">รูปโปรไฟล์เริ่มต้น</b>
            `}
          </div>
          <div style="grid-column:1 / -1;border-top:1px dashed #cbd5e1;padding-top:6px;margin-top:2px;display:flex;justify-content:space-between;color:#64748b;font-size:11.5px;">
            <span>🕒 เวลาที่บันทึก: <b>${timeStr} น.</b></span>
            <span>⏳ คูลดาวน์: <b>1 นาที</b></span>
          </div>
        </div>

        <button type="button" id="tcSaveSuccessOkBtn" style="width:100%;padding:12px;font-size:15px;font-weight:800;background:linear-gradient(135deg, #10b981, #059669);color:#fff;border:2.5px solid var(--ink);border-radius:12px;cursor:pointer;box-shadow:0 3px 0 var(--ink);">
          ตกลง (เข้าใจแล้ว)
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(ov);
  const close = () => { if(ov) ov.remove(); };
  document.getElementById("tcSaveSuccessCloseX").onclick = close;
  document.getElementById("tcSaveSuccessOkBtn").onclick = close;
  ov.onclick = e => { if(e.target === ov) close(); };
}

/* ==== v327 ==== */
/* Discord and Event removed from home; Manual Save button under ประกาศ; Admin button sits under Save button */
{const _p=ntPaintBtn;ntPaintBtn=function(){const r=_p.apply(this,arguments);try{const h=$("home");if(!h)return r;
    let d=h.querySelector(".dc-btn");if(d)d.remove();
    let eb=h.querySelector(".ev-btn");if(eb)eb.remove();
    const nt=h.querySelector(".nt-btn");if(nt)nt.classList.add("solo");

    // 1. Manual Cloud Save Button (ฝั่งซ้ายด้านล่างของประกาศ)
    let saveBtn=h.querySelector(".tc-save-btn");
    if(!saveBtn){
      saveBtn=document.createElement("button");
      saveBtn.type="button";
      saveBtn.id="tcHomeSaveBtn";
      saveBtn.className="tc-save-btn";
      saveBtn.setAttribute("aria-label","บันทึกข้อมูล (Save Cloud)");
      saveBtn.innerHTML='<span class="tc-save-ic" aria-hidden="true">💾</span><small id="tcSaveBtnTxt">บันทึก</small>';
      (h.querySelector(".hm-inner")||h).appendChild(saveBtn);
    }
    tcUpdateSaveButtonUI();

    // 2. Admin Button (เลื่อนลงมาอยู่ใต้ปุ่มบันทึก)
    let adm=h.querySelector(".adm-btn");
    if(!adm){adm=document.createElement("button");adm.type="button";adm.className="adm-btn";adm.setAttribute("aria-label","เมนูผู้ดูแล (Admin)");
      adm.innerHTML='<span class="adm-ic" aria-hidden="true">👑</span><small>แอดมิน</small>';(h.querySelector(".hm-inner")||h).appendChild(adm);}
    adm.classList.toggle("lo",!!nt);
    adm.style.display = (typeof tcIsAdmin==="function" && tcIsAdmin()) ? "flex" : "none";
  }catch(e){}return r;};}

document.addEventListener("click",e=>{
  const s=e.target.closest("#tcHomeSaveBtn, .tc-save-btn");
  if(s){
    e.preventDefault();
    e.stopImmediatePropagation();
    tcHandleManualSave();
    return;
  }
  const b=e.target.closest(".adm-btn");
  if(b){
    e.preventDefault();
    e.stopImmediatePropagation();
    if(typeof tcIsAdmin==="function" && tcIsAdmin())showOwnerPanel();else promptAdminCode();
    return;
  }
},true);
let tcLogoClicks = 0, tcLogoTimer = null;
document.addEventListener("click", e => {
  if(e.target.closest(".lb-logo")){
    tcLogoClicks++;
    clearTimeout(tcLogoTimer);
    tcLogoTimer = setTimeout(()=>{ tcLogoClicks = 0; }, 2000);
    if(tcLogoClicks >= 5){
      tcLogoClicks = 0;
      promptAdminCode();
    }
  }
});
{const _h=ntHTML;ntHTML=function(){return _h.apply(this,arguments)+`<a class="nt-dc" href="${DISCORD_URL}" target="_blank" rel="noopener">💬 เข้ากลุ่ม Discord ของเกม</a>`;};}
NOTICES.unshift({id:"2569-10-25p",title:"อัปเดต 25 ต.ค. 2569 (รอบ 52)",groups:[["ใหม่",["ปุ่ม Discord ใต้ปุ่มประกาศ (หน้าแรก) — เข้ากลุ่มพูดคุย แจ้งบั๊ก ติดตามข่าว"]]]});

/* ==== v328 ==== */
/* ชื่อผู้พัฒนา everywhere: the name that goes out to the world chat, the ranking and the profile carries an invisible mark at its end; every
   screen that shows a name with the mark shows it red with the star (the mark itself is never shown). A name typed by a player cannot carry
   the mark — it is removed when the name is saved and from chat text. */
const DEV_MK="⁣";
const devOut=n=>{n=String(n||"").split(DEV_MK).join("");return DEV.me&&n?n.slice(0,19)+DEV_MK:n;};
{const _o=onlName;onlName=function(){return devOut(_o.apply(this,arguments));};}
{const _d=pfDoc;pfDoc=function(){const o=_d.apply(this,arguments);try{if(o&&o.name)o.name=devOut(o.name);}catch(e){}return o;};}
{const _s=saveProf;saveProf=function(p){try{if(p&&typeof p.name==="string")p.name=p.name.split(DEV_MK).join("");}catch(e){}return _s.apply(this,arguments);};}
/* the mark is pushed again once the developer check has finished (ranking / profile written before it) */
{const _r=devRefresh;let was=false;devRefresh=async function(){const r=await _r.apply(this,arguments);try{if(DEV.me&&!was){was=true;try{rkPush();}catch(e){}try{if(typeof pfSchedule==="function")pfSchedule();}catch(e){}}}catch(e){}return r;};}
let tcIsDevMarking = false;
function devMarkPaint(){
  if(tcIsDevMarking) return;
  const b=document.body;if(!b||!b.textContent.includes(DEV_MK))return;
  tcIsDevMarking = true;
  try {
    const w=document.createTreeWalker(b,NodeFilter.SHOW_TEXT);let n;const hit=[];
    while(n=w.nextNode()){const v=n.nodeValue;if(v&&v.includes(DEV_MK))hit.push(n);}
    for(const t of hit){
      const el=t.parentElement,v=t.nodeValue.trim(),isName=v.endsWith(DEV_MK)||v.includes(DEV_MK+" (");
      t.nodeValue=t.nodeValue.split(DEV_MK).join("");
      if(!el||el.closest("input,textarea")||!isName)continue;
      if(t.nodeValue.trim().length<=40 && !el.classList.contains("dev-nm")) el.classList.add("dev-nm");
    }
  } finally {
    setTimeout(()=>{ tcIsDevMarking = false; }, 150);
  }
}
let devMkT=0;
new MutationObserver(()=>{
  if(tcIsDevMarking) return;
  clearTimeout(devMkT);
  devMkT=setTimeout(()=>{try{devMarkPaint();}catch(e){}},150);
}).observe(document.documentElement,{childList:true,subtree:true});
NOTICES.unshift({id:"2569-10-25q",title:"อัปเดต 25 ต.ค. 2569 (รอบ 53)",groups:[["แก้บั๊ก",["ชื่อผู้พัฒนา (สีแดง + ดาว): ผู้เล่นคนอื่นเห็นในแชทโลก ตารางอันดับ และหน้าโปรไฟล์ด้วย"]]]});

/* ==== v329 ==== */
/* ONLINE: the host gives every card its picture. A host still on an older version did not put a SEC / PRMO picture on a card with two prints
   (ชายจากอนาคต PRMO-056, ไปเลยมอนตี้ …), so the friend saw a normal card. The friend now puts its own deck's pictures on its own cards
   (kept per card, so the same copies keep them all game) when the host's board left them plain. */
const MY_ART={g:null,map:new Map()};
function myArtsApply(){try{if(!netGuest()||!G||!G.players)return false;const d=netMyDeck(),A=d&&Array.isArray(d.arts)?d.arts:[];if(!A.length)return false;
  if(MY_ART.g!==NET.pep){MY_ART.g=NET.pep;MY_ART.map=new Map();}
  const P=G.players[0],pool=[...P.deck,...P.hand,...P.life,...P.field,...P.hell,...(P.dark||[]),...(P.cons||[])];
  const plain=i=>{const x=ART[i.uid];return !x||(x===artBase(x)&&!/^PRMO-/.test(x));};let ch=false;
  for(const i of pool){const k=MY_ART.map.get(i.uid);if(k&&plain(i)){ART[i.uid]=k;ch=true;}}
  const cnt={};for(const i of pool){const x=ART[i.uid];if(x)cnt[x]=(cnt[x]||0)+1;}const need={};for(const k of A)need[k]=(need[k]||0)+1;
  for(const k of Object.keys(need)){let miss=need[k]-(cnt[k]||0);if(miss<=0)continue;const p=artBase(k);if(!p)continue;
    for(const i of pool){if(miss<=0)break;const x=ART[i.uid];if(plain(i)&&(i.print===p||ALIAS[p]===i.print||ALIAS[i.print]===p||(x&&artBase(x)===p))){ART[i.uid]=k;MY_ART.map.set(i.uid,k);miss--;ch=true;}}}
  return ch;}catch(e){return false;}}
{const _a=netApplyState;netApplyState=function(v){const r=_a.apply(this,arguments);try{if(myArtsApply())render();}catch(e){}return r;};}
NOTICES.unshift({id:"2569-10-25r",title:"อัปเดต 25 ต.ค. 2569 (รอบ 54)",groups:[["ออนไลน์",["รูป SEC / Promo ของการ์ดที่มี 2 รหัส (เช่น ชายจากอนาคต) ขึ้นในเกมออนไลน์ แม้อีกฝ่ายยังใช้เวอร์ชันเก่า"]]]});

/* ==== v330 ==== */
/* จอมเวทย์ กาลู (อัตโนมัติ): a คาถา used in any way — cast from the hand, or used by another card's ability — draws 1 (once per turn) */
{const _c=castMagicCore;castMagicCore=async function(p,uid){let ins=null,inHand=false;try{const P0=G.players[p];ins=P0.hand.find(i=>i.uid===uid)||P0.hell.find(i=>i.uid===uid)||mzOf(p).find(i=>i.uid===uid)||null;inHand=!!P0.hand.find(i=>i.uid===uid);}catch(e){}
  const r=await _c.apply(this,arguments);
  try{if(ins&&hasName(ins,"คาถา")&&!G.over&&(r||(inHand&&!G.players[p].hand.includes(ins)))){const P=G.players[p];
      if(P.field.some(x=>x.print==="BT07-029"&&!noAbil(x))&&once(P,"kaluDraw")){log("จอมเวทย์ กาลู: ใช้คาถา — จั่ว 1 ใบ","sys");await drawCards(p,1,"กาลู");}}}catch(e){console.warn(e);}
  return r;};}
/* ประกันชั้นต่ำ first: an Avatar wearing it that loses a fight is kept by it — จอมเวทย์ โกลเด้น / other savers are not asked (they used to
   step in before it and were lost for nothing) */
{const _s=xSave;xSave=async function(f,why,how){try{if(f&&f.u&&/^(แพ้การต่อสู้|เสมอ)$/.test(why||"")&&f.u._ins&&(f.u.mods||[]).some(m=>m.print==="BT02-055")){
      log(`${C(f.u).name} ไม่ถูกทำลาย (ประกันชั้นต่ำ)`,"sys");return true;}}catch(e){}return _s.apply(this,arguments);};}
/* the bot reads the other player: Reacts it has seen them use against attacks this match, their hand, and whether a React is still possible
   this turn (one per turn — once used, attack freely) */
{const _u=useReact;useReact=async function(p,inst,ev){const r=await _u.apply(this,arguments);try{if(r&&ev&&(ev.kind==="attack"||ev.kind==="fight")&&G){G.rxSeen=G.rxSeen||[0,0];G.rxSeen[p]++;}}catch(e){}return r;};}
function bTrap(p,a,margin){try{const o=opp(p),O=G.players[o];if(!O||O.used.React||O.noReact===G.turnNo||!O.hand.length)return 0;
  const X=typeof personaOf==="function"?personaOf(p):null,seen=(G.rxSeen||[0,0])[o]||0;
  let risk=Math.min(1,seen*.3+(O.hand.length>=4?.15:0)+(O.hand.length>=2?.1:0));if(!risk)return 0;risk*=X&&(X.look||X.reactKeep)?1:.6;
  return Math.min(1,risk*((bVal(a,p)||0)*.15+(margin<2?.6:margin<3?.25:0)));}catch(e){return 0;}}
/* decks people like: the most liked shared decks (read at most once every 6 hours, kept on this device) */
const HOT_KEY="botcg-hotdecks";
function hotDecks(){try{const x=JSON.parse(localStorage.getItem(HOT_KEY)||"null");return x&&Array.isArray(x.list)?x:null;}catch(e){return null;}}
async function hotRefresh(){try{const x=hotDecks();if(x&&Date.now()-x.t<6*3600e3)return;if(typeof shOn!=="function"||!shOn())return;
  const L=(await (await shApi()).list()).filter(d=>(d.likes||0)>0).slice(0,15).map(d=>({id:d.id,name:d.name,main:d.main,life:d.life,face:d.face,likes:d.likes||0,uid:d.uid}));
  localStorage.setItem(HOT_KEY,JSON.stringify({t:Date.now(),list:L}));}catch(e){netWarn("hot",e);}}
function hotDeckPick(){try{if(Math.random()>=.6)return null;const x=hotDecks();if(!x)return null;const me=typeof ONL!=="undefined"&&ONL.user?ONL.user.uid:null;
  const ok=x.list.filter(d=>d.uid!==me).map(d=>({id:"hot-"+d.id,name:d.name,main:Object.entries(d.main||{}).filter(([p])=>CARDS[p]),life:(d.life||[]).filter(p=>CARDS[p]),face:d.face,w:Math.sqrt(d.likes||1)})).filter(d=>!deckProblems(d).length);
  if(!ok.length)return null;let r=Math.random()*ok.reduce((s,d)=>s+d.w,0);for(const d of ok){r-=d.w;if(r<=0)return d;}return ok[0];}catch(e){return null;}}
setTimeout(hotRefresh,20000);setInterval(hotRefresh,3600e3);
NOTICES.unshift({id:"2569-10-25s",title:"อัปเดต 25 ต.ค. 2569 (รอบ 55)",groups:[
  ["แก้บั๊กการ์ด",["จอมเวทย์ กาลู: จั่วเมื่อมีการใช้ คาถา ทุกทาง (รวมคาถาที่ใช้จากความสามารถการ์ดอื่น) · สั่งใช้ได้ทุกช่วงในเทิร์นเรา",
    "ประกันชั้นต่ำ: ทำงานก่อน จอมเวทย์ โกลเด้น — ไม่เสียโกลเด้นไปเปล่าๆ"]],
  ["บอท",["บอทระดับยาก: ชนะได้รางวัล 4 ใบเหมือนเดิม",
    "บอทฉลาดขึ้น: มักใช้เด็คยอดนิยมที่ผู้เล่นกดถูกใจเยอะ · จำ React ที่เราเคยใช้ตอนถูกโจมตี แล้วระวังการโจมตีมากขึ้น (ใช้ตัวคุ้มกว่า ตีให้ขาดกว่า) — แต่ถ้าเราใช้ React ไปแล้วในเทิร์นนั้น บอทจะบุกเต็มที่"]]]});

/* ==== v331 ==== */
/* จอมเวทย์ โกลเด้น (the boss's ruling, as for Skill : Second Energy): losing a fight to the other side's Avatar is leaving the field by their
   card — the linked โกลเด้น can be destroyed instead then too (ประกันชั้นต่ำ still goes first) */
if(XC["BT10-025"]&&XC["BT10-025"].saveAlly){const _s=XC["BT10-025"].saveAlly;XC["BT10-025"].saveAlly=async function(p,u,why,how,x){
  try{if(/^(แพ้การต่อสู้|เสมอ)$/.test(String(why||""))){if(!x||!x.linked||!isMage(u)||u===x||noAbil(x)||x.goldOff||!findUnit(x.uid))return false;
      if(!(await xYes(p,x,`${nm(u)} กำลังจะถูกทำลาย (แพ้การต่อสู้)`,"ทำลาย จอมเวทย์ โกลเด้น แทนไหม?",()=>keepValue(u,p)>keepValue(x,p))))return false;
      destroyUnit(x.uid,"โกลเด้น รับแทน",true);log(`จอมเวทย์ โกลเด้น ถูกทำลายแทน — ${nm(u)} ไม่ถูกทำลาย`,"sys");render();return true;}}catch(e){console.warn(e);}
  return _s.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-25t",title:"อัปเดต 25 ต.ค. 2569 (รอบ 56)",groups:[["แก้บั๊กการ์ด",["จอมเวทย์ โกลเด้น (ลิงก์อยู่): รับแทน จอมเวทย์ ใบอื่นตอนแพ้การต่อสู้ได้ด้วย (นับว่าออกจากสนามด้วยการ์ดฝ่ายตรงข้าม) — ประกันชั้นต่ำยังทำงานก่อน"]]]});

/* ==== v332: ไมเกรน audit ==== */
/* ไบโพล่า ชิลด์ (KD04-014): its data name lacks "หุ่น" ("อาวุธนักรบผู้กล้า") — it IS an "อาวุธหุ่นนักรบผู้กล้า" (ไมเกรน draws, อีวิลไมเกรน,
   ซีทันยาน, อีวิลไมเกรน's จุติ … all look for that name) */
X_NAMES["KD04-014"]=[...(X_NAMES["KD04-014"]||[]),"อาวุธหุ่นนักรบผู้กล้า \" ไบโพล่า ชิลด์ \""];
/* ไบโพล่า ชิลด์ (both prints): losing a fight to the other side's Avatar is leaving by their card too (the boss's ruling) — and a bounce /
   return to the Deck / sent to Hell / banish / take-over by the other side's card is answered as well (die: even = it stays) */
const SHIELDS=["BT04-053","KD04-014"];
for(const pr of SHIELDS)if(XMOD[pr]){XMOD[pr].save=async(p,u,why,how,m)=>{const battle=/^(แพ้การต่อสู้|เสมอ)$/.test(String(why||""));
    const byOpp=battle||(G.xsrc?G.xsrc.p!==p:G.active!==p);if(!byOpp||!once(m,"bipolar"))return false;
    const d=await rollDie(p,"ไบโพล่า ชิลด์");if(d%2===0){log(`ไบโพล่า ชิลด์: ทอยได้ ${d} — ${nm(u)} ไม่ถูกนำออกจากสนาม`,xcls(p));return true;}log(`ไบโพล่า ชิลด์: ทอยได้ ${d}`,"sys");return false;};}
function shieldSave(u,how){try{const f=u&&findUnit(u.uid);if(!f)return false;const m=(f.u.mods||[]).find(x=>SHIELDS.includes(x.print));if(!m||(G.xsrc?G.xsrc.p:G.active)===f.p)return false;
  if(!once(m,"bipolar"))return false;const d=1+Math.floor(Math.random()*6);if(d%2===0){log(`ไบโพล่า ชิลด์: ทอยได้ ${d} — ${nm(f.u)} ไม่${how}`,xcls(f.p));render();return true;}log(`ไบโพล่า ชิลด์: ทอยได้ ${d}`,"sys");return false;}catch(e){return false;}}
{const _b=bounceUnit;bounceUnit=function(uid){const f=findUnit(uid);if(f&&shieldSave(f.u,"กลับขึ้นมือ"))return null;return _b.apply(this,arguments);};}
{const _s=sendToHellFrom;sendToHellFrom=function(uid){const f=findUnit(uid);if(f&&shieldSave(f.u,"ถูกส่งลงนรก"))return;return _s.apply(this,arguments);};}
{const _x=banishUnit;banishUnit=function(u){if(shieldSave(u,"ถูกเนรเทศ"))return;return _x.apply(this,arguments);};}
for(const n of ["toDeckTop","toDeckBottom","toDeckShuffle"])if(typeof window[n]==="function"){const _f=window[n];window[n]=function(u){if(shieldSave(u,"กลับเข้า Deck"))return;return _f.apply(this,arguments);};}
toDeckTop=window.toDeckTop;toDeckBottom=window.toDeckBottom;toDeckShuffle=window.toDeckShuffle;
{const _t=takeControl;takeControl=function(p,u){const f=u&&findUnit(u.uid);if(f&&f.p!==p&&shieldSave(u,"ถูกแย่งควบคุม"))return false;return _t.apply(this,arguments);};}
/* สุดยอดท่าไม้ตายผู้กล้า THE END: scouted by our ไมเกรน (จุติ หุ่นนักรบผู้กล้า : ไมเกรน …) it goes to the hand */
{const _f=scoutX;scoutX=async function(p,n,o){let ends=[];try{const s=o&&o.src;if(s&&CARDS[s]&&CARDS[s].type==="Avatar"&&isMigraine(CARDS[s]))ends=G.players[p].deck.slice(0,n).filter(i=>i.print==="KD04-012");}catch(e){}
  const r=await _f.apply(this,arguments);
  try{const P=G.players[p];for(const c of ends){const k=P.deck.indexOf(c);if(k<0)continue;P.deck.splice(k,1);P.hand.push(c);log("THE END ถูกสอดแนมด้วย ไมเกรน — ขึ้นมือ","sys");}if(ends.length)render();}catch(e){}
  return r;};}
NOTICES.unshift({id:"2569-10-25u",title:"อัปเดต 25 ต.ค. 2569 (รอบ 57)",groups:[["แก้บั๊กการ์ด (ไมเกรน)",[
  "อาวุธนักรบผู้กล้า ไบโพล่า ชิลด์ (KD04-014): นับเป็น อาวุธหุ่นนักรบผู้กล้า แล้ว — ไมเกรนจั่ว / อีวิลไมเกรน / ซีทันยาน ทำงานกับโล่ใบนี้",
  "ไบโพล่า ชิลด์ (ทั้ง 2 ใบ): ป้องกันตอนแพ้การต่อสู้ และตอนถูกเด้งขึ้นมือ / กลับ Deck / ส่งลงนรก / เนรเทศ / ถูกแย่งควบคุม ด้วย (ทอยได้เลขคู่ไม่ออกจากสนาม)",
  "สุดยอดท่าไม้ตายผู้กล้า THE END: ถูกสอดแนมด้วย ไมเกรน (เช่น จุติ หุ่นนักรบผู้กล้า : ไมเกรน) ขึ้นมือ"]]]});

/* ==== v333 ==== */
/* คนแก่สติเลอะเลือนผู้รู้ความจริง: POWER 6 (the data said 5) */
for(const o of [CARDS["BT04-019"],CARD_DB.find(c=>c.print==="BT04-019")])if(o)o.power=6;
NOTICES.unshift({id:"2569-10-25v",title:"อัปเดต 25 ต.ค. 2569 (รอบ 58)",groups:[["แก้ไขการ์ด",[
  "น้องสาม ผู้รู้ความจริง: กลับไปเป็นแบบเดิม — POWER ที่ได้จากการสอดแนมเป็นแบบถาวร สะสมทุกครั้งที่โจมตี",
  "คนแก่สติเลอะเลือนผู้รู้ความจริง: POWER 6 (เดิมแสดง 5)"]]]});

/* ==== v334 ==== */
NOTICES.unshift({id:"2569-10-25w",title:"อัปเดต 25 ต.ค. 2569 (รอบ 59)",groups:[["แก้บั๊กการ์ด",["ปืนจักรวุทธ: Avatar ที่สวมใส่ต้องโจมตีเสมอถ้าทำได้ (เหมือน ตุ๊กตางูพันคอ) — จบเทิร์นไม่ได้จนกว่าจะโจมตี"]]]});

/* ==== v335 ==== */
/* ไต้ฝุ่น: its targets are only cards that STAY — the other side's Magic Zone (worn Modifications included) or a Land. A Normal Magic being
   cast goes straight to Hell, so ไต้ฝุ่น isn't offered as a React to it, and it can't be used at all with nothing to hit */
{const _rw=richWindow;richWindow=async function(p,card,kind){const prev=G._castNow;G._castNow=kind==="Magic"?card:null;try{return await _rw.apply(this,arguments);}finally{G._castNow=prev;}};}
if(XM["BT09-057"]){const X=XM["BT09-057"],_w=X.why;
  X.why=(p,c)=>{const w=_w&&_w(p,c);if(w)return w;
    if(!foeFieldCards(p,{av:false,cons:false}).length&&!G.lands.length)return "ไม่มีการ์ดบน Magic Zone ฝ่ายตรงข้าม หรือ Land ให้ทำลาย";
    const k=G._castNow;if(k&&G.active!==p&&["Normal","React"].includes(C(k).subtype))return "ไต้ฝุ่นทำลายได้เฉพาะการ์ดที่อยู่บน Magic Zone หรือ Land — Normal Magic ที่กำลังใช้ไม่ใช่เป้าหมาย";
    return null;};}
NOTICES.unshift({id:"2569-10-25x",title:"อัปเดต 25 ต.ค. 2569 (รอบ 60)",groups:[["แก้บั๊กการ์ด",["ไต้ฝุ่น: ไม่เด้งให้ใช้ตอนฝ่ายตรงข้ามใช้ Normal Magic แล้ว — เป้าหมายมีแค่การ์ดที่ค้างอยู่บน Magic Zone ฝ่ายตรงข้าม หรือ Land · ถ้าไม่มีเป้าหมายจะใช้ไม่ได้"]]]});

/* ==== v336 ==== */
/* sound comes only in some matches: the effects, the voices and the music each make their own AudioContext, made lazily outside a tap
   (iPhone keeps such a context silent until a tap resumes it), and after a screen lock / app switch iPhone leaves it "interrupted" —
   the code only woke "suspended" ones, so the sound was gone for good. Every AudioContext is now kept in a list, and every tap / key /
   return to the page resumes all of them (plus a silent 1-sample clip, which is what unlocks iPhone audio) */
{const AC=window.AudioContext||window.webkitAudioContext;
  if(AC&&!AC.__kept){const ALL=[];
    class KeptAC extends AC{constructor(...x){super(...x);ALL.push(this);}}
    KeptAC.__kept=true;window.AudioContext=KeptAC;if(window.webkitAudioContext)window.webkitAudioContext=KeptAC;
    const wakeAll=gesture=>{for(const c of ALL){try{if(c.state!=="running"&&c.state!=="closed")c.resume().catch(()=>{});
      if(gesture&&!c.__unlocked){const b=c.createBuffer(1,1,22050),s=c.createBufferSource();s.buffer=b;s.connect(c.destination);s.start(0);c.__unlocked=true;}}catch(e){}}};
    for(const ev of ["pointerdown","touchend","click","keydown"])document.addEventListener(ev,()=>wakeAll(true),{capture:true,passive:true});
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)wakeAll(false);});
    window.addEventListener("pageshow",()=>wakeAll(false));
    /* an iPhone context that comes back from "interrupted" by itself loses the unlock — allow it again */
    setInterval(()=>{for(const c of ALL)if(c.state==="interrupted")c.__unlocked=false;},1500);
    window.__audioCtxs=ALL;}}
NOTICES.unshift({id:"2569-10-25y",title:"อัปเดต 25 ต.ค. 2569 (รอบ 61)",groups:[["แก้บั๊ก",["เสียงเกมมาแค่บางเกม (โดยเฉพาะบน iPhone / iPad และหลังล็อกจอหรือสลับแอป): ตอนนี้แตะจอครั้งเดียว เสียงเอฟเฟกต์ เสียงพูด และเพลงพื้นหลังกลับมาทั้งหมด"]]]});

/* ==== v337 ==== */
/* a Modification put on the OTHER side's Avatar (ตุ๊กตางูพันคอ, ปืนจักรวุทธ …) still belongs to the player who played it: its "สั่งใช้"
   is that player's, not the wearer's — the wearer could take ปืนจักรวุทธ into its own hand with "นำการ์ดใบนี้ขึ้นมือ" */
const modOwnerOf=(m,u)=>m&&m.own!=null?m.own:(u?unitOwner(u):null);
function unitOwner(u){for(const q of [0,1])if(G.players[q].field.includes(u))return q;return null;}
{const _af=abilsFor;abilsFor=function(p,x){let r=_af.apply(this,arguments);
  try{if(!x||!x.mods||!x.mods.length)return r;
    /* a worn card that someone else put here: not ours to use */
    r=r.filter(({a})=>!a.mod||x.mods.some(m=>m.print===a.mod&&modOwnerOf(m,x)===p));
    /* our card worn by the other side's Avatar: ours to use */
    if(G.players[opp(p)].field.includes(x))ABILS.forEach((a,i)=>{if(a.mod&&(a.zone||"field")==="field"&&x.mods.some(m=>m.print===a.mod&&m.own===p)&&!r.some(o=>o.i===i))r.push({a,i});});}catch(e){}
  return r;};}
{const _ta=tableActs;tableActs=function(uid,zone){const out=_ta.apply(this,arguments);
  try{if(zone!=="magic"||!G||G.over)return out;
    const mine=G.players[HUMAN].field.find(x=>x.mods.some(m=>m.uid===uid));
    if(mine){const m=mine.mods.find(x=>x.uid===uid);if(m&&m.own!=null&&m.own!==HUMAN)return out.filter(t=>!String(t.act).startsWith("ab:"));return out;}
    const u=G.players[opp(HUMAN)].field.find(x=>x.mods.some(m=>m.uid===uid));if(!u)return out;const m=u.mods.find(x=>x.uid===uid);if(!m||m.own!==HUMAN)return out;
    ABILS.forEach((a,i)=>{if(a.mod===m.print&&(a.zone||"field")==="field")out.push({act:"ab:"+i,sel:u.uid,label:a.label,w:a.why(HUMAN,u)});});}catch(e){}
  return out;};}
{const ab=ABILS.find(a=>a.mod==="CC02-048");if(ab)ab.run=async(p,u)=>{const m=u.mods.find(x=>x.print==="CC02-048");if(!m)return false;const o=modOwnerOf(m,u);
  once(G.players[p],"chakraB");u.mods=u.mods.filter(x=>x!==m);G.players[o].hand.push({uid:m.uid,print:m.print});u.tapped=false;log(`ปืนจักรวุทธ กลับขึ้นมือ${PN(o)}`,xcls(p));render();return true;};}
NOTICES.unshift({id:"2569-10-25z",title:"อัปเดต 25 ต.ค. 2569 (รอบ 62)",groups:[["แก้บั๊กการ์ด",["ปืนจักรวุทธ (และการ์ดสวมใส่ทุกใบ) ที่เราให้ Avatar ฝ่ายตรงข้ามสวม: ความสามารถ \"สั่งใช้\" เป็นของเรา ฝ่ายตรงข้ามใช้ไม่ได้แล้ว (เดิมฝ่ายตรงข้ามนำปืนขึ้นมือตัวเองได้) · นำขึ้นมือแล้วกลับมือเจ้าของการ์ด"]]]});

/* ==== v338 ==== */
/* ปืนจักรวุทธ: once its "destroyed an Avatar → wake up" ability has been used, the wearer stays asleep at every turn start while it
   still wears the card (startTurn checks chakraLock) */
function chakraLock(u){return !!(u&&(u.mods||[]).some(m=>m.print==="CC02-048"&&m.lock));}
if(XMOD["CC02-048"])XMOD["CC02-048"].kill=async(p,u,foe,fown,att,m)=>{if(!att||!once(m,"chakra"))return;u.tapped=false;m.lock=true;G.chakraWake=(G.chakraWake|0)+1;
  log("ปืนจักรวุทธ: กลับมาตื่น — หลังจบ Battle Phase นี้ Avatar ที่สวมใส่จะไม่ตื่นอีก (ยกเว้นความสามารถของปืนจักรวุทธ)",xcls(p));render();};
/* the must-attack (ตุ๊กตางูพันคอ / ปืนจักรวุทธ / สตีฟ) is also checked by the host when the online friend presses จบเทิร์น — before, only the
   friend's own screen checked it */
{const _nr=netRunAct;netRunAct=async function(d){try{if(d&&d.name==="endTurn"&&G&&G.players&&!G.over&&G.active===AI){const mt=mustAttack(AI);
    if(mt){log(`${nm(mt)} ต้องโจมตีก่อนจบเทิร์น`,"sys");render();netPush();netSend("actDone",{id:d.id,ok:false,err:`${C(mt).name} ต้องโจมตีก่อนจบเทิร์น (โจมตี LIFE ก็ได้)`});return;}}}catch(e){netWarn("mustAtk",e);}
  return _nr.apply(this,arguments);};}
NOTICES.unshift({id:"2569-10-25za",title:"อัปเดต 25 ต.ค. 2569 (รอบ 63)",groups:[["แก้บั๊กการ์ด",[
  "ปืนจักรวุทธ: หลังใช้ความสามารถ \"ทำลาย Avatar แล้วกลับมาตื่น\" Avatar ที่สวมใส่จะไม่ตื่นตอนเริ่มเทิร์นอีกเลย (จนกว่าจะถอดปืนออก) ตามข้อความการ์ด",
  "ปืนจักรวุทธ: บอทที่ทำลาย Avatar แล้วกลับมาตื่น ต้องโจมตีต่ออีกครั้ง",
  "ตุ๊กตางูพันคอ / ปืนจักรวุทธ ตอนเล่นออนไลน์: เครื่องเจ้าห้องตรวจการบังคับโจมตีด้วย — อีกฝ่ายกดจบเทิร์นโดยไม่โจมตีไม่ได้แล้ว"]]]});

/* ==== v339 ==== */
NOTICES.unshift({id:"2569-10-25zb",title:"อัปเดต 25 ต.ค. 2569 (รอบ 64)",groups:[["แก้บั๊กการ์ด",["เซอร์นัท ผู้นำแห่งอัศวินตลิ่งชัน: ตอนใช้ความสามารถยกเลิก ฝ่ายที่ถูกยกเลิกใช้ เชาว์ปัญญาลิง (หรือ React ที่ตอบโต้ความสามารถ Avatar) ตอบโต้ได้ — ถ้าตอบโต้ เซอร์นัทเสียการ์ดที่สวมใส่ 2 ใบแต่ยกเลิกไม่สำเร็จ"]]]});

/* ================= v156/v163: ส่องโปรไฟล์ — tap a name on the ranking to open that player's profile page; สมุดโชว์ is a page of shelves =================
   Server: profiles/{uid} = {name, ava, lv, plays, wins, best, deck:{name,face,main:{print:qty},life:[...]}, sec:["v2", 40 slots "print|rare" or ""], t}
   Each player writes only their own; anyone signed in reads. The doc is sent again only when something in it changed. */
const PF_RARE=["SECR","PR","CPR","USEC"],PF_SHOW=10;
const PF_ORD=(()=>{let m=null;return p=>{if(!m){m=new Map();CARD_DB.forEach((c,i)=>m.set(c.print,i));}return m.has(p)?m.get(p):1e9;};})();
const pfSeries=p=>String(p).split("-")[0];
const pfSort=L=>L.slice().sort((a,b)=>{const [pa,ra]=a.split("|"),[pb,rb]=b.split("|");return PF_ORD(pa)-PF_ORD(pb)||PF_RARE.indexOf(ra)-PF_RARE.indexOf(rb);});
/* every SEC this player owns, as "print|rare" */
function pfOwnedSec(c){c=c||loadColl();const out=[];for(const x of CARD_DB){const p=x.print;if(c.secr[p])out.push(p+"|SECR");for(const r of ["PR","CPR","USEC"])if(c.alts[p+"-"+r])out.push(p+"|"+r);}return out;}
/* v163: what others see is the สมุดโชว์ shelves — 4 shelves (SEC, PR, CPR, USEC), 10 slots each; before any is set, each shelf fills with the first 10 of that kind by series */
const SB_N=10;
const sbOkKey=(k,r)=>typeof k==="string"&&k.endsWith("|"+r)&&!!CARDS[k.split("|")[0]];
function sbFill(list){const o={};for(const r of PF_RARE){const L=pfSort(list.filter(k=>sbOkKey(k,r))).slice(0,SB_N);while(L.length<SB_N)L.push(null);o[r]=L;}return o;}
function pfShelf(){const own=pfOwnedSec(),has=new Set(own),p=loadProf();
  if(p.shelf&&typeof p.shelf==="object"){const o={};for(const r of PF_RARE){const L=(Array.isArray(p.shelf[r])?p.shelf[r]:[]).slice(0,SB_N).map(k=>k&&has.has(k)&&sbOkKey(k,r)?k:null);while(L.length<SB_N)L.push(null);o[r]=L;}return o;}
  return sbFill(Array.isArray(p.show)?p.show.filter(k=>has.has(k)):own);}
const sbFlat=o=>["v2",...PF_RARE.flatMap(r=>o[r].map(k=>k||""))];
function sbFromDoc(sec){if(!Array.isArray(sec))return sbFill([]);if(sec[0]!=="v2")return sbFill(sec);const o={};
  PF_RARE.forEach((r,j)=>{o[r]=sec.slice(1+j*SB_N,1+(j+1)*SB_N).map(k=>sbOkKey(k,r)?k:null);while(o[r].length<SB_N)o[r].push(null);});return o;}
const pfImg=k=>{const [p,r]=k.split("|");return IMG(altKey(p,r));};
const pfTag=r=>r==="SECR"?"SEC":r;

/* ---- the server: profiles/{uid} (or the local stand-in) ---- */
async function pfApi(){
  if(window.FB_CONFIG==="mock"){const db=()=>{try{return JSON.parse(localStorage.getItem("mock-fb")||"{}");}catch(e){return {};}},put=d=>localStorage.setItem("mock-fb",JSON.stringify(d));
    return {async push(o){const d=db();d.profiles=d.profiles||{};d.profiles[ONL.user.uid]=Object.assign({},o,{t:Date.now()});put(d);},
      async get(uid){const d=db();return (d.profiles||{})[uid]||null;}};}
  const B="https://www.gstatic.com/firebasejs/10.12.2/";const [{getApp},F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-firestore.js")]);const fs=F.getFirestore(getApp());
  return {async push(o){await F.setDoc(F.doc(fs,"profiles",ONL.user.uid),Object.assign({},o,{t:F.serverTimestamp()}));},
    async get(uid){const s=await F.getDoc(F.doc(fs,"profiles",uid));return s.exists()?s.data():null;}};}
let PF_API=null;const pfA=async()=>PF_API||(PF_API=await pfApi());
const pfOn=()=>typeof ONL!=="undefined"&&ONL.on&&!!ONL.user;
function pfDoc(){const p=loadProf(),s=loadStats(),v=rkStats(),st=lobbyState(),d=deckById(st.mine);
  const o={name:String(p.name||"ผู้เล่น").slice(0,20),lv:s.level||1,plays:v.plays,wins:v.wins,best:v.best,sec:sbFlat(pfShelf())};
  if(p.avatar&&String(p.avatar).length<=110000)o.ava=p.avatar;
  if(d&&d.main&&d.main.length){const pk=shPack(d);o.deck={name:pk.name,face:pk.face,main:pk.main,life:pk.life};}
  return o;}
let PF_SIG="",PF_T=null;
function pfSchedule(){if(!pfOn())return;clearTimeout(PF_T);PF_T=setTimeout(()=>{if(!pfOn())return;let o;try{o=pfDoc();}catch(e){return;}
  const sig=JSON.stringify(o);if(sig===PF_SIG)return;PF_SIG=sig;pfA().then(a=>a.push(o)).catch(e=>{PF_SIG="";netWarn("profile",e);});},2500);}
{const _s=saveProf;saveProf=function(){const r=_s.apply(this,arguments);pfSchedule();return r;};}
{const _s=saveColl;saveColl=function(){const r=_s.apply(this,arguments);pfSchedule();return r;};}
{const _s=setLobbyState;setLobbyState=function(){const r=_s.apply(this,arguments);pfSchedule();return r;};}
{const _s=saveStats;saveStats=function(){const r=_s.apply(this,arguments);pfSchedule();return r;};}
{const _h=showHome;showHome=function(){const r=_h.apply(this,arguments);pfSchedule();return r;};}


/* card pictures drawn before their packs arrived fill in for a while (pop-ups and these pages) */
function pfSwap(){const PH="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";let n=0;
  const t=setInterval(()=>{document.querySelectorAll("#modal img[src^=\""+PH+"#\"],#page img[src^=\""+PH+"#\"]").forEach(im=>{const p=im.getAttribute("src").slice(PH.length+1);if(PACK[p])im.src=PACK[p];});if(++n>80)clearInterval(t);},400);}

/* ---- the shelves: SEC, PR, CPR, USEC — 10 slots each ---- */
function sbShelvesHTML(o,edit){const rows=PF_RARE.filter(r=>edit||o[r].some(Boolean));
  if(!rows.length)return '<p class="pg-empty">ยังไม่มีการ์ด SEC ในสมุดโชว์</p>';
  return `<div class="sb-case">${rows.map(r=>`<section class="sb-shelf sb-${r}"><div class="sb-lab"><span class="ga-rare r-SECR">${pfTag(r)}</span><small>${o[r].filter(Boolean).length}/${SB_N}</small></div>
    <div class="sb-row">${o[r].map((k,i)=>k?`<button type="button" class="sb-slot full" ${edit?`data-sbslot="${r}:${i}"`:`data-sbz="${esc(k)}"`} aria-label="${esc(CARDS[k.split("|")[0]].name)} ${pfTag(r)}"><img src="${pfImg(k)}" alt="" loading="lazy"></button>`
      :edit?`<button type="button" class="sb-slot empty" data-sbslot="${r}:${i}" aria-label="ช่องว่างที่ ${i+1} ชั้น ${pfTag(r)}"><span aria-hidden="true">+</span></button>`:`<span class="sb-slot empty" aria-hidden="true"></span>`).join("")}</div></section>`).join("")}</div>`;}
function sbZoom(k){const [p,r]=k.split("|"),o=document.createElement("div");o.className="sp-zoom";
  o.innerHTML=`<img src="${pfImg(k)}" alt=""><b>${esc(CARDS[p]?CARDS[p].name:p)}</b><span class="ga-rare r-SECR">${pfTag(r)}</span><small>แตะเพื่อปิด</small>`;o.onclick=()=>o.remove();document.body.appendChild(o);}

/* ---- another player's profile: a page like our own, read-only, only what is worth knowing ---- */
const PV={uid:null,x:null,row:null,busy:false};
async function pfView(uid){if(!pfOn())return;PV.uid=uid;PV.row=(RK.list||[]).find(r=>r.uid===uid)||{};PV.x=null;PV.busy=true;
  for(const s of PACK_SETS)loadPack(s);showPage("pview");
  PV.err=null;try{PV.x=await (await pfA()).get(uid);}catch(e){netWarn("profile",e);PV.err=e&&(e.code||e.message)||String(e);}
  /* v175: our own profile not on the server yet: send it now (it normally goes up by itself a moment after anything changes) */
  if(!PV.x&&ONL.user&&uid===ONL.user.uid){try{await (await pfA()).push(pfDoc());PF_SIG=JSON.stringify(pfDoc());PV.x=await (await pfA()).get(uid);PV.err=null;}catch(e){netWarn("profile",e);PV.err=e&&(e.code||e.message)||String(e);}}
  PV.busy=false;if(PG.kind==="pview"&&PV.uid===uid)renderPage();}
const pvAva=x=>x&&x.ava&&/^data:image\//.test(x.ava)?`<img src="${esc(x.ava)}" alt="">`:`<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="11" r="6.5"/><path d="M4 30c0-7.4 5.4-12 12-12s12 4.6 12 12z"/></svg>`;
function pvHTML(){const x=PV.x,row=PV.row||{};if(PV.busy)return '<p class="pg-empty">กำลังโหลดโปรไฟล์…</p>';
  const plays=x?x.plays||0:row.plays||0,wins=x?x.wins||0:row.wins||0,best=x?x.best||0:row.best||0,rate=plays?Math.round(wins/plays*1000)/10:0,name=(x&&x.name)||row.name||"ผู้เล่น";
  const card=`<div class="pg-panel pr-card pv-card"><span class="pr-avabtn pv-ava">${`<span class="pr-ava big">${pvAva(x)}</span>`}</span>
    <div class="pr-info"><b class="pv-name">${esc(name)}${PV.uid===ONL.user.uid?" (เรา)":""}</b>${x?`<span class="pv-lv"><span class="pr-lvb">Lv.<b>${x.lv||1}</b></span></span>`:""}
      <div class="pr-stats"><span>ชนะ <b>${wins}</b></span><span>เล่น <b>${plays}</b></span><span>อัตราชนะ <b>${rate}%</b></span><span>ชนะติดกันสูงสุด <b>${best}</b></span></div></div></div>`;
  if(!x){const mine=ONL.user&&PV.uid===ONL.user.uid,perm=/permission/.test(String(PV.err||""));
    const why=mine?(perm?"ส่งโปรไฟล์ขึ้นเซิร์ฟเวอร์ไม่ได้ เพราะ Firebase ยังไม่มีกฎ profiles — เพิ่มกฎตามไฟล์ ตั้งค่าออนไลน์.md ข้อ A4 แล้วเปิดหน้านี้ใหม่":PV.err?"ส่งโปรไฟล์ขึ้นเซิร์ฟเวอร์ไม่สำเร็จ ("+esc(String(PV.err).slice(0,60))+") ลองเปิดหน้านี้ใหม่อีกครั้ง":"ยังไม่มีข้อมูลโปรไฟล์บนเซิร์ฟเวอร์ ลองเปิดหน้านี้ใหม่อีกครั้ง")
      :"ยังไม่มีเด็คหลักและสมุดโชว์ของผู้เล่นคนนี้ — จะขึ้นเมื่อเขาเปิดเกมเวอร์ชันล่าสุด (เกมส่งข้อมูลโปรไฟล์ขึ้นเซิร์ฟเวอร์ให้เอง)";
    return card+'<div class="pg-panel"><p class="pg-empty">'+why+'</p></div>';}
  const d=x.deck?shDeck(x.deck):null,dn=d?d.main.reduce((s,[,q])=>s+q,0):0,face=d&&x.deck.face&&CARDS[x.deck.face]?x.deck.face:d&&d.main[0]?d.main[0][0]:null;
  const fig=(p,q)=>`<figure class="hc">${cardHTML({uid:"pf-"+p,print:p},{big:true})}<figcaption>${q>1?`<b>×${q}</b> `:""}${esc(CARDS[p].name)}</figcaption></figure>`;
  const deck=`<div class="pg-panel pv-deckp"><span class="db-plate">เด็คหลัก</span>${d&&dn?`<div class="sp-deck">${face?`<span class="sp-face"><img src="${IMG(face)}" alt=""></span>`:""}<div><b>${esc(x.deck.name||"เด็ค")}</b><small>เด็คหลัก ${dn} ใบ · LIFE ${d.life.length} ใบ</small>
      <div class="pv-btns"><button type="button" class="db-btn" data-pfdeck="1">ดูการ์ดในเด็ค</button><button type="button" class="db-btn go" data-pfcopy="1">คัดลอกไปจัด</button></div></div></div>
    <div class="sp-deckcards" hidden><div class="hell-cards">${d.main.map(([p,q])=>fig(p,q)).join("")}</div><p class="hell-note">LIFE</p><div class="hell-cards">${d.life.map(p=>fig(p,1)).join("")}</div></div>`:'<p class="pg-empty">ยังไม่ได้ตั้งเด็คหลัก</p>'}</div>`;
  return card+deck+`<div class="pg-panel"><span class="db-plate">สมุดโชว์</span>${sbShelvesHTML(sbFromDoc(x.sec),false)}</div>`;}
function pfCopy(x){const d=shDeck(x.deck);if(!d.main.length)return;
  BD.deck={id:"u-"+Date.now(),name:`${String(x.deck.name||"เด็ค").slice(0,28)} (จาก ${String(x.name||"ผู้เล่น").slice(0,12)})`,main:d.main.map(([p,q])=>[p,q]),life:d.life.slice()};
  BD.isNew=true;BD.ret="pview";$("page").hidden=true;$("lobby").hidden=true;$("builder").hidden=false;renderBuilder(true);}
{const _db=dbBack;dbBack=function(){if(BD.ret==="pview"||BD.ret==="rank"){const k=BD.ret;BD.ret=null;showPage(k==="pview"&&PV.uid?"pview":"rank");return;}return _db.apply(this,arguments);};}

/* ---- สมุดโชว์ (our own): the shelves; tap a slot, then the card to put there ---- */
function pbHTML(){const own=pfOwnedSec();
  return `<div class="pg-panel"><span class="db-plate">สมุดโชว์</span><p class="sb-note">แตะช่องบนชั้น แล้วเลือกการ์ดที่จะวาง · คนอื่นเห็นชั้นนี้ตอนกดชื่อเราในหน้าอันดับ</p>
    ${own.length?sbShelvesHTML(pfShelf(),true):'<p class="pg-empty">ยังไม่มีการ์ด SEC — สุ่มกาชาหรือรับรางวัล แล้วการ์ด SEC จะมาวางบนชั้นนี้ได้</p>'}</div>`;}
function sbPick(r,i){const sh=pfShelf(),cur=sh[r][i],used=new Set(PF_RARE.flatMap(x=>sh[x]).filter(Boolean)),own=pfSort(pfOwnedSec().filter(k=>sbOkKey(k,r)));
  $("pgOv").innerHTML=`<div class="sb-ov" data-sbclose="1"><div class="sb-drawer" role="dialog" aria-label="เลือกการ์ดวางช่องที่ ${i+1}">
    <div class="sb-dh"><span class="ga-rare r-SECR">${pfTag(r)}</span><b>ช่องที่ ${i+1} · เลือกการ์ดที่จะวาง</b><button type="button" class="db-btn" data-sbclose="1">ปิด</button></div>
    ${cur?`<button type="button" class="db-btn sb-rm" data-sbrm="${r}:${i}">เอาการ์ดออกจากช่องนี้</button>`:""}
    <div class="sb-pick">${own.length?own.map(k=>`<button type="button" class="sb-c${k===cur?" cur":used.has(k)?" used":""}" data-sbput="${r}:${i}:${esc(k)}" aria-label="${esc(CARDS[k.split("|")[0]].name)}"><img src="${pfImg(k)}" alt="" loading="lazy">${k===cur?"<small>อยู่ช่องนี้</small>":used.has(k)?"<small>วางแล้ว · แตะเพื่อย้าย</small>":""}</button>`).join("")
      :`<p class="pg-empty">ยังไม่มีการ์ด ${pfTag(r)}</p>`}</div></div></div>`;pfSwap();}
function sbSave(sh){const p=loadProf();p.shelf=sh;delete p.show;saveProf(p);$("pgOv").innerHTML="";renderPage();}

/* ---- the two pages ---- */
{const _rp=renderPage;renderPage=function(full){const k=PG.kind;if(k!=="pview"&&k!=="pbook")return _rp.apply(this,arguments);
  if(full||!document.querySelector("#page .pf-page"))$("page").innerHTML=`<div class="pg-sheet pf-page"><header class="pg-head"><button type="button" class="db-btn" data-pfback="1">← ${k==="pview"?"อันดับ":"โปรไฟล์"}</button><h2 class="db-title"><span>${k==="pview"?"โปรไฟล์ผู้เล่น":"สมุดโชว์"}</span></h2><div class="pg-tools" id="pgTools"></div></header><section class="pg-body" id="pgBody"></section><div id="pgOv"></div></div>`;
  $("pgBody").innerHTML=k==="pview"?pvHTML():pbHTML();pfSwap();};}
document.addEventListener("click",e=>{const pg=e.target.closest("#page .pf-page");if(!pg)return;
  if(e.target.closest("[data-pfback]")){$("pgOv").innerHTML="";showPage(PG.kind==="pview"?"rank":"mydeck");return;}
  if(e.target.closest("[data-pfdeck]")){const c=pg.querySelector(".sp-deckcards"),b=e.target.closest("[data-pfdeck]");c.hidden=!c.hidden;b.textContent=c.hidden?"ดูการ์ดในเด็ค":"ซ่อนการ์ด";return;}
  if(e.target.closest("[data-pfcopy]")){if(PV.x&&PV.x.deck)pfCopy(PV.x);return;}
  const z=e.target.closest("[data-sbz]");if(z){sbZoom(z.dataset.sbz);return;}
  const s=e.target.closest("[data-sbslot]");if(s){const [r,i]=s.dataset.sbslot.split(":");sbPick(r,+i);return;}
  const put=e.target.closest("[data-sbput]");if(put){const q=put.dataset.sbput.split(":"),r=q[0],i=+q[1],k=q.slice(2).join(":"),sh=pfShelf();
    for(const x of PF_RARE)sh[x]=sh[x].map(v=>v===k?null:v);sh[r][i]=k;sbSave(sh);return;}
  const rm=e.target.closest("[data-sbrm]");if(rm){const [r,i]=rm.dataset.sbrm.split(":"),sh=pfShelf();sh[r][+i]=null;sbSave(sh);return;}
  if(e.target.closest("[data-sbclose]")&&(e.target.closest("button")||e.target.classList.contains("sb-ov")))$("pgOv").innerHTML="";});

/* ranking: every name opens that player's page */
{const _rk=rkHTML;rkHTML=function(){let h=_rk.apply(this,arguments);if(!RK.list||!pfOn())return h;let i=0;
  return h.replace(/<b class="rk-name">([\s\S]*?)<\/b>/g,(m,inner)=>{const x=RK.list[i++];return x?`<b class="rk-name"><button type="button" class="rk-pf" data-pfview="${esc(x.uid)}">${inner}</button></b>`:m;});};}
document.addEventListener("click",e=>{const b=e.target.closest('#page [data-pfview]');if(!b)return;e.preventDefault();pfView(b.dataset.pfview);});

/* ---- the สมุดโชว์ button on our own profile (next to ผลงาน) ---- */
const PF_BOOK_IC='<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 6c4-1.5 8-1.5 12 1v20c-4-2.5-8-2.5-12-1z"/><path d="M28 6c-4-1.5-8-1.5-12 1v20c4-2.5 8-2.5 12-1z" opacity=".75"/></svg>';
{const _rmd=renderMyDeck;renderMyDeck=function(){_rmd();const a=document.querySelector("#pgBody .pr-card .pr-ach");if(!a||a.parentElement.classList.contains("pr-achrow"))return;
  const w=document.createElement("div");w.className="pr-achrow";a.parentNode.insertBefore(w,a);w.appendChild(a);
  w.insertAdjacentHTML("beforeend",`<button type="button" class="db-btn pr-book" data-pfbook="1">${PF_BOOK_IC}<span>สมุดโชว์</span></button>`);};}
document.addEventListener("click",e=>{if(!e.target.closest('#page [data-pfbook]'))return;e.preventDefault();for(const s of PACK_SETS)loadPack(s);showPage("pbook");});

/* ================= v171: Supabase — the server for everything the game writes =================
   Sign-in stays with Firebase. Supabase checks each Firebase token (Third-Party Auth) and its row rules read the Firebase user id
   from it (supabase-setup.sql), so no Firebase plan or extra function is needed.
   · saves, the list of players, ranking, profiles, published decks and likes, world chat → Supabase tables (no daily write count)
   · rooms, matchmaking and "who is online" → Supabase Realtime channels (live messages, nothing stored)
   · the first time a player opens the game on Supabase, their saved data (and their own published decks) is copied from Firebase,
     read only — Firebase keeps everything as it was.
   On only when deploy/firebase-config.js sets window.SB_CONFIG {url, key} and either SB_CONFIG.on or ?sb in the address (to try it first).
   ?mock&sb on localhost runs all of it on a stand-in kept in this browser (two tabs for online play). */
const SB_V="2.117.0",SB_JS=`https://cdn.jsdelivr.net/npm/@supabase/supabase-js@${SB_V}/+esm`,SB_FB="https://www.gstatic.com/firebasejs/10.12.2/";
const SB_MOCK=window.FB_CONFIG==="mock"&&/[?&]sb\b/.test(location.search);
const SB_ON=SB_MOCK||!!(window.SB_CONFIG&&window.SB_CONFIG.url&&window.SB_CONFIG.key&&(window.SB_CONFIG.on||/[?&]sb\b/.test(location.search)));
const sbErr=e=>{const x=new Error((e&&e.message)||String(e));x.code=e&&e.code==="42501"?"permission-denied":(e&&e.code)||"sb-error";return x;};

/* ---- the two clients: tables (with the player's Firebase token) and live channels ---- */
let SB_CL=null;
async function sbClients(){if(SB_CL)return SB_CL;
  const [m,{getApp},A]=await Promise.all([import(SB_JS),import(SB_FB+"firebase-app.js"),import(SB_FB+"firebase-auth.js")]);
  const auth=A.getAuth(getApp()),{url,key}=window.SB_CONFIG;
  const db=m.createClient(url,key,{accessToken:async()=>auth.currentUser?await auth.currentUser.getIdToken(false):null});
  const rt=m.createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:"sb-rt"},realtime:{params:{eventsPerSecond:40}}});
  return SB_CL={db,rt};}
const SBDB_REAL={
  async sel(t,o){o=o||{};const {db}=await sbClients();let r=db.from(t).select(o.cols||"*");
    for(const [k,v] of Object.entries(o.eq||{}))r=r.eq(k,v);for(const [k,asc] of o.order||[])r=r.order(k,{ascending:!!asc});if(o.limit)r=r.limit(o.limit);
    const {data,error}=await r;if(error)throw sbErr(error);return data||[];},
  async up(t,rows,on){const {db}=await sbClients();const {error}=await db.from(t).upsert(rows,{onConflict:on});if(error)throw sbErr(error);},
  async ins(t,row){const {db}=await sbClients();const {data,error}=await db.from(t).insert(row).select().single();if(error)throw sbErr(error);return data;},
  async rpc(f,a){const {db}=await sbClients();const {data,error}=await db.rpc(f,a);if(error)throw sbErr(error);return data;}};
async function sbChanReal(name,onMsg,o){o=o||{};const {rt}=await sbClients();
  const ch=rt.channel("tc-"+name,{config:{broadcast:{self:false,ack:false},presence:{key:o.key||""}}});
  ch.on("broadcast",{event:"m"},x=>{try{onMsg(x.payload);}catch(e){netWarn("rt-msg",e);}});
  if(o.onSync)ch.on("presence",{event:"sync"},()=>{try{o.onSync(ch.presenceState());}catch(e){}});
  const ready=new Promise((res,rej)=>{let done=false;ch.subscribe(st=>{if(done)return;
    if(st==="SUBSCRIBED"){done=true;res();}else if(st==="CHANNEL_ERROR"||st==="TIMED_OUT"){done=true;const e=new Error("realtime "+st);e.code="realtime-"+st.toLowerCase();rej(e);}});});
  return {ready,send:p=>ch.send({type:"broadcast",event:"m",payload:p}),track:s=>ch.track(s),state:()=>ch.presenceState(),close:()=>{try{rt.removeChannel(ch);}catch(e){}}};}

/* ---- the stand-in for testing on localhost (?mock&sb): tables in this browser, channels between its tabs ---- */
const sbMockDb=()=>{try{return JSON.parse(localStorage.getItem("mock-sb")||"{}");}catch(e){return {};}},sbMockPut=d=>localStorage.setItem("mock-sb",JSON.stringify(d));
const SB_PK={saves:["uid","key"],players:["uid"],ranks:["uid"],profiles:["uid"],decks:["id"],deck_likes:["deck_id","uid"],chat:["id"]};
const sbMockDenied=()=>{const e=new Error("row rule");e.code="permission-denied";return e;};
const SBDB_MOCK={
  async sel(t,o){o=o||{};const d=sbMockDb();let L=(d[t]||[]).filter(r=>Object.entries(o.eq||{}).every(([k,v])=>r[k]===v));
    if(t==="saves"||t==="players"||t==="deck_likes")L=L.filter(r=>r.uid===ONL.user.uid);
    for(const [k,asc] of (o.order||[]).slice().reverse())L.sort((a,b)=>(a[k]>b[k]?1:a[k]<b[k]?-1:0)*(asc?1:-1));
    if(o.limit)L=L.slice(0,o.limit);return JSON.parse(JSON.stringify(L));},
  async up(t,rows){const d=sbMockDb(),L=d[t]=d[t]||[],pk=SB_PK[t],now=new Date().toISOString();
    for(const r0 of rows){if(r0.uid!==ONL.user.uid)throw sbMockDenied();const r=Object.assign({},r0,{t:now});
      const i=L.findIndex(x=>pk.every(k=>x[k]===r[k]));if(i>=0)L[i]=Object.assign(L[i],r);else L.push(r);}sbMockPut(d);},
  async ins(t,row){const d=sbMockDb(),L=d[t]=d[t]||[];if(row.uid!==ONL.user.uid)throw sbMockDenied();const r=Object.assign({},row,{t:new Date().toISOString()});
    if(t==="decks"){r.id="d"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);r.likes=0;}
    if(t==="chat"){if(L.some(x=>x.uid===r.uid&&Date.now()-Date.parse(x.t)<5000)){const e=new Error("ส่งถี่เกินไป รอสักครู่");e.code="P0001";throw e;}d.chatN=(d.chatN||0)+1;r.id=d.chatN;}
    L.push(r);sbMockPut(d);return r;},
  async rpc(f,a){const d=sbMockDb(),me=ONL.user.uid;
    if(f==="deck_like"){d.deck_likes=d.deck_likes||[];const D=(d.decks||[]).find(x=>x.id===a.p_id);if(!D)return 0;const i=d.deck_likes.findIndex(x=>x.deck_id===a.p_id&&x.uid===me);
      if(a.p_on&&i<0){d.deck_likes.push({deck_id:a.p_id,uid:me});D.likes++;}if(!a.p_on&&i>=0){d.deck_likes.splice(i,1);D.likes=Math.max(0,D.likes-1);}sbMockPut(d);return D.likes;}
    if(f==="import_my_deck"){d.decks=d.decks||[];if(d.decks.some(x=>x.id===a.p_id))return false;
      d.decks.push({id:a.p_id,uid:me,author:a.p_author,name:a.p_name,main:a.p_main,life:a.p_life,face:a.p_face,likes:a.p_likes||0,t:a.p_t||new Date().toISOString()});sbMockPut(d);return true;}
    throw new Error("rpc "+f);}};
function sbChanMock(name,onMsg,o){o=o||{};const bc=new BroadcastChannel("sbrt-"+name),pres=new Map();let mine=null,closed=false,iv=0;
  const state=()=>{const out={},now=Date.now();for(const [k,v] of pres)if(now-v.at<6000)out[k]=[v.s];if(mine)out[o.key]=[mine];return out;};
  bc.onmessage=e=>{const m=e.data;if(!m||closed)return;
    if(m.__pres){if(m.gone)pres.delete(m.key);else pres.set(m.key,{s:m.s,at:Date.now()});if(o.onSync)o.onSync(state());return;}
    try{onMsg(m.p);}catch(err){netWarn("rt-msg",err);}};
  const beat=()=>{if(mine&&!closed)bc.postMessage({__pres:1,key:o.key,s:mine});};
  return {ready:Promise.resolve(),send:p=>{if(!closed)bc.postMessage({p});return Promise.resolve("ok");},
    track:s=>{mine=s;beat();clearInterval(iv);iv=setInterval(beat,2000);if(o.onSync)o.onSync(state());return Promise.resolve("ok");},state,
    close:()=>{closed=true;clearInterval(iv);try{if(mine)bc.postMessage({__pres:1,key:o.key,gone:1});bc.close();}catch(e){}}};}
const SBDB=SB_MOCK?SBDB_MOCK:SBDB_REAL;
const sbChan=SB_MOCK?async(n,f,o)=>sbChanMock(n,f,o):sbChanReal;

/* ---- a BroadcastChannel look-alike on a live channel, for the room and the queue: messages sent to someone ("to") are
   acknowledged and sent again until they are (a live message can be lost on a weak connection), and never handled twice ---- */
function sbBC(name,me){const obj={onmessage:null},L=new Set(),seen=new Set(),seenQ=[],out=new Map(),q=[],sid=Math.random().toString(36).slice(2,8);let n=0,closed=false,ch=null;
  const raw=p=>{if(closed)return;if(!ch){q.push(p);return;}try{const r=ch.send(p);if(r&&r.catch)r.catch(()=>{});}catch(e){}};
  const recv=p=>{if(closed||!p||p.__from===me)return;
    if(p.__ack){if(p.__to===me)out.delete(p.__ack);return;}
    if(p.__id&&p.to===me){raw({__ack:p.__id,__to:p.__from});const k=p.__from+"/"+p.__id;if(seen.has(k))return;seen.add(k);seenQ.push(k);if(seenQ.length>4000)seen.delete(seenQ.shift());}
    const m=Object.assign({},p);delete m.__id;delete m.__from;const ev={data:m};
    if(obj.onmessage)try{obj.onmessage(ev);}catch(e){netWarn("rt",e);}for(const f of [...L])try{f(ev);}catch(e){netWarn("rt",e);}};
  sbChan(name,recv).then(c=>{if(closed){c.close();return;}return c.ready.then(()=>{if(closed){c.close();return;}ch=c;for(const p of q.splice(0))raw(p);});}).catch(e=>netWarn("rt-open",e));
  const iv=setInterval(()=>{for(const [id,x] of out){if(++x.tries>15){out.delete(id);continue;}raw(x.p);}},1500);
  obj.postMessage=m=>{if(closed)return;const p=Object.assign({},m,{__id:sid+":"+(++n),__from:me});if(m&&m.to)out.set(p.__id,{p,tries:0});raw(p);};
  obj.addEventListener=(t,f)=>{if(t==="message")L.add(f);};obj.removeEventListener=(t,f)=>{L.delete(f);};
  obj.close=()=>{if(closed)return;closed=true;clearInterval(iv);try{ch&&ch.close();}catch(e){}};
  return obj;}
/* the player on this channel (two test tabs on localhost share one account, so each tab is its own player there) */
const sbMe=()=>ONL.user.uid+(SB_MOCK?"-"+netTabId():"");

/* ---- rooms (เล่นกับเพื่อน): as the two-tab version, on a live channel ---- */
function trSB(code){const me=sbMe(),ch=sbBC("room-"+code,me);let onM=null,onS=null;
  ch.onmessage=e=>{const m=e.data;if(!m)return;if(m.kind==="__state"){if(onS&&m.to===me)onS(m.v);return;}if(m.to===me&&onM)onM(m);};
  return {me,async open(asHost){if(asHost){ch.addEventListener("message",e=>{const m=e.data;if(m&&m.kind==="__probe")ch.postMessage({kind:"__room",to:m.from,host:me,open:!NET.peer||NET.peer===m.from});});return true;}
      return await new Promise(res=>{const f=e=>{const m=e.data;if(m&&m.kind==="__room"&&m.to===me){ch.removeEventListener("message",f);res(m.open?m.host:false);}};ch.addEventListener("message",f);
        ch.postMessage({kind:"__probe",from:me});setTimeout(()=>{ch.removeEventListener("message",f);res(null);},7000);});},
    send(to,m){ch.postMessage(Object.assign({},m,{from:me,to}));},onMsg(f){onM=f;},
    setState(to,v){ch.postMessage({kind:"__state",to,v});},onState(f){onS=f;},accept(){},close(){ch.close();},closeQuiet(){ch.close();}};}
/* ---- จับคู่ทันที: as the two-tab queue, on a live channel ---- */
function mqSB(){const me=sbMe(),ch=sbBC("mq",me),t=Date.now(),mine={room:null},peers=new Map();let wf=null,pend=null;
  ch.onmessage=e=>{const m=e.data;if(!m)return;
    if(m.kind==="q"&&m.uid!==me)peers.set(m.uid,Object.assign({},m,{seen:Date.now()}));
    if(m.kind==="gone")peers.delete(m.uid);
    if(m.kind==="claim"&&m.to===me){const ok=!mine.room&&MQ.on;if(ok){mine.room=m.room;mine.by=m.from;}ch.postMessage({kind:ok?"ok":"no",to:m.from,from:me});if(ok&&wf)wf(Object.assign({},mine));}
    if((m.kind==="ok"||m.kind==="no")&&m.to===me&&pend){const p=pend;pend=null;p(m.kind==="ok");}};
  const send=()=>ch.postMessage({kind:"q",uid:me,t,name:MQ.name,room:mine.room});
  return {me,beatMs:3000,scanMs:3500,async join(){mine.room=null;mine.by=null;send();},async beat(){send();},async myT(){return t;},
    async list(){return [...peers.values()].map(p=>({uid:p.uid,name:p.name,t:p.t,seen:p.seen,room:p.room}));},
    async claim(uid,code){return await new Promise(res=>{pend=res;ch.postMessage({kind:"claim",to:uid,from:me,room:code});setTimeout(()=>{if(pend===res){pend=null;res(false);}},6000);});},
    watch(f){wf=f;return ()=>{wf=null;};},async leave(){try{ch.postMessage({kind:"gone",uid:me});setTimeout(()=>ch.close(),400);}catch(e){}}};}

/* ---- who is online: everyone signed in sits on one live channel; the count is how many are there ---- */
const SBP={ch:null,key:null,count:null};
async function sbPresence(uid){if(!SBP.ch||SBP.key!==uid){if(SBP.ch)SBP.ch.close();SBP.key=uid;SBP.count=null;
    SBP.ch=await sbChan("online",()=>{},{key:uid,onSync:st=>{SBP.count=Object.keys(st).length;}});}
  await SBP.ch.ready;await SBP.ch.track({t:Date.now()});}
async function sbOnline(){for(let i=0;i<30&&SBP.count==null;i++)await new Promise(r=>setTimeout(r,100));
  return SBP.count!=null?SBP.count:SBP.ch?Object.keys(SBP.ch.state()).length:0;}

/* ---- saved data: Supabase rows; the first time, the player's data comes over from Firebase ---- */
let SB_META="";
async function sbLoad(uid,fbLoad){const rows=await SBDB.sel("saves",{eq:{uid}}),out={},times={};
  for(const r of rows){out[r.key]=r.v;times[r.key]=Date.parse(r.t)||0;}
  if(!rows.length){/* a read that fails stops the sign-in with "try again" — nothing is written over */
    const old=await fbLoad(uid),ot=old.__t||{},ks=Object.keys(old).filter(k=>ONL_KEYS.includes(k)&&typeof old[k]==="string");
    if(ks.length){await SBDB.up("saves",ks.map(k=>({uid,key:k,v:old[k]})),"uid,key");for(const k of ks){out[k]=old[k];times[k]=ot[k]||Date.now();}console.info("supabase: moved",ks.length,"saved keys from Firebase");}
    sbImportMyDecks(uid).catch(e=>netWarn("sb-decks",e));}
  Object.defineProperty(out,"__t",{value:times,enumerable:false});return out;}
async function sbSave(uid,kv){const rows=Object.entries(kv).map(([key,v])=>({uid,key,v:v==null?"":String(v)}));if(rows.length)await SBDB.up("saves",rows,"uid,key");
  const nm=onlName();if(SB_META!==uid+"|"+nm){SB_META=uid+"|"+nm;SBDB.up("players",[{uid,email:(ONL.user&&ONL.user.email)||"",name:String(nm||"").slice(0,20)}],"uid").catch(()=>{SB_META="";});}}
/* the player's own published decks (with their like counts) come over once */
async function sbImportMyDecks(uid){let list=[];
  if(SB_MOCK){const d=JSON.parse(localStorage.getItem("mock-fb")||"{}");list=Object.entries(d.decks||{}).filter(([,x])=>x.uid===uid).map(([id,x])=>Object.assign({id},x,{t:new Date(x.t||Date.now()).toISOString()}));}
  else{const [{getApp},F]=await Promise.all([import(SB_FB+"firebase-app.js"),import(SB_FB+"firebase-firestore.js")]);const fs=F.getFirestore(getApp());
    const q=await F.getDocs(F.query(F.collection(fs,"decks"),F.where("uid","==",uid)));q.forEach(d=>{const x=d.data();list.push(Object.assign({id:d.id},x,{t:x.t&&x.t.toDate?x.t.toDate().toISOString():null}));});}
  for(const x of list)await SBDB.rpc("import_my_deck",{p_id:x.id,p_author:String(x.author||"").slice(0,20),p_name:String(x.name||"เด็ค").slice(0,40),p_main:x.main||{},p_life:x.life||[],p_face:String(x.face||""),p_likes:x.likes|0,p_t:x.t||null});}

if(SB_ON){
  /* the account's saves, check-in and count */
  {const _oa=onlApi;onlApi=async function(){const api=await _oa.apply(this,arguments);if(!api||api.__sb)return api;api.__sb=true;const fbLoad=api.load.bind(api);
    api.load=uid=>sbLoad(uid,fbLoad);api.save=(uid,kv)=>sbSave(uid,kv);api.ping=uid=>sbPresence(uid);api.online=()=>sbOnline();return api;};}
  /* rooms and matchmaking */
  trFS=async code=>trSB(code);
  mqFS=async()=>mqSB();
  /* ranking */
  rkApi=async function(){return {async push(o){await SBDB.up("ranks",[Object.assign({uid:ONL.user.uid},o)],"uid");},
    async top(){return (await SBDB.sel("ranks",{order:[["rate",false],["wins",false]],limit:100})).map(x=>({uid:x.uid,name:x.name,plays:x.plays,wins:x.wins,best:x.best,rate:+x.rate}));}};};
  /* profiles */
  pfApi=async function(){return {async push(o){await SBDB.up("profiles",[Object.assign({uid:ONL.user.uid},o)],"uid");},
    async get(uid){const r=(await SBDB.sel("profiles",{eq:{uid}}))[0];return r||null;}};};
  /* published decks */
  shApi=async function(){return {
    async publish(o){const r=await SBDB.ins("decks",{uid:o.uid,author:o.author,name:o.name,main:o.main,life:o.life,face:o.face});return r.id;},
    async list(){return (await SBDB.sel("decks",{order:[["likes",false],["t",false]],limit:60})).map(x=>({id:x.id,uid:x.uid,author:x.author,name:x.name,main:x.main,life:x.life,face:x.face,likes:x.likes,t:Date.parse(x.t)||0}));},
    async like(id,on){return await SBDB.rpc("deck_like",{p_id:id,p_on:!!on});},
    async iLike(id){return (await SBDB.sel("deck_likes",{eq:{deck_id:id,uid:ONL.user.uid}})).length>0;},
    async delete(id){return await SBDB.del("decks",{eq:{id}});}};};
  /* world chat: the table holds the messages; a live channel tells the others to look again */
  wcApi=async function(){let ch=null;return {
    async send(text){await SBDB.ins("chat",{uid:ONL.user.uid,name:(onlName()||"ผู้เล่น").slice(0,20),text});if(ch)ch.send({kind:"new"});},
    listen(f){let stop=false;const pull=async()=>{if(stop)return;try{const L=await SBDB.sel("chat",{order:[["t",false]],limit:50});
        f(L.map(x=>({id:String(x.id),uid:x.uid,name:x.name,text:x.text,t:Date.parse(x.t)||Date.now()})).reverse());}catch(e){WC.err="โหลดแชทไม่ได้";wcPaint();netWarn("chat",e);}};
      pull();sbChan("chat",()=>pull()).then(c=>{if(stop){c.close();return;}ch=c;}).catch(e=>netWarn("chat-live",e));const iv=setInterval(pull,20000);
      return ()=>{stop=true;clearInterval(iv);try{ch&&ch.close();}catch(e){}ch=null;};},
    async sweep(){}};};
}
