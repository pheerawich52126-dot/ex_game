/**
 * ============================================================================
 * 01-state-and-rules.js (ต้นฉบับ index.html บรรทัด 3267–5479)
 * ============================================================================
 * หน้าที่:
 *   ศูนย์กลางของ Game State และ Rules Engine พื้นฐานสำหรับชุด SD01–SD09, BT01–BT02 และ Construct
 *
 * หลักการทำงาน:
 *   1) STATE (G, UI): เก็บสถานะแมตช์ทั้งหมดในตัวแปร G (players, turnNo, phase, active, lands, log, over)
 *      พร้อมตัวช่วยจัดการการ์ด (mk, shuffle, newPlayer, save/clearSave ลง localStorage)
 *   2) คำนวณพลัง/คีย์เวิร์ด/ค่าใช้จ่าย:
 *      - power(u), powerParts(u): คำนวณ POWER รวมจากฐาน + Mod + Land + Aura/Buff
 *      - hasKW(u, kw), unitKWs(u): รวม Keyword ติดตัว + Keyword ที่ได้รับจากสวมใส่/บัฟ
 *      - payValid(), autoPay(), summonCheck(), magicCheck(): ตรวจเงื่อนไขการทิ้งไพ่จากมือจ่าย GEM
 *   3) กฎความสามารถการ์ด: ผูก Logic ความสามารถของแต่ละชุด (SD01–SD09, BT01–BT02) และสิ่งก่อสร้าง (Construct)
 *      เข้ากับ Hook ของจังหวะเกม (อัญเชิญ, โจมตี, ต่อสู้, ตกนรก, สั่งใช้, Land)
 *
 * สัญลักษณ์สำคัญ:
 *   G, UI, C, newPlayer, findUnit, allUnits, power, gemOf, payValid, autoPay,
 *   summonCheck, magicCheck, hasKW, unitKWs, isGenericMod
 * ============================================================================
 */

/* ================= STATE ================= */
let G=null, uidN=1;
const UI={mode:null,selected:null,busy:false,aiBusy:false,thinking:false,flash:new Set()};
const C=i=>CARDS[i.print];
const opp=p=>1-p;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const esc=s=>String(s).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
function mk(print){return {uid:"c"+(uidN++),print};}
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function newPlayer(name,deckDef){
  const deck=shuffle(deckDef.main.flatMap(([p,q])=>Array.from({length:q},()=>mkA(p))));
  const life=shuffle(deckDef.life.map(p=>({...mkA(p),up:false})));
  const face=deckDef.face||((deckDef.main.find(([q])=>CARDS[q]&&CARDS[q].ex==="Only #1")||deckDef.main[0]||[""])[0]);
  return {name,deckName:deckDef.name||deckDef.label,face,deck,hand:[],field:[],cons:[],dark:[],hell:[],life,pendingDraw:0,used:{}};
}
const PN=p=>{const n=G.players[p].name;return n.includes(" ")?n+" ":n;};
function log(text,cls){G.log.unshift({text,cls:cls||"sys"});if(G.log.length>120)G.log.length=120;}
function save(){if(!G||G.phase==="setup")return;try{localStorage.setItem(KEY,JSON.stringify({G,uidN}));}catch(e){}}
function clearSave(){try{localStorage.removeItem(KEY);}catch(e){}}

/* ================= RULES ENGINE ================= */
const isAv=i=>C(i).type==="Avatar";
function symOf(i){const c=C(i);if(!c)return "";if(i.mods&&i.mods.some(m=>m.print==="BT03-021"))return "ผี";if(i.copy&&i.copy.turn===G.turnNo&&i.copy.sym)return i.copy.sym;if(i.symAs)return i.symAs;if(i.mods&&i.mods.some(m=>m.print==="BT05-066")&&!i.mods.some(m=>m.print==="BT05-063"))return "เครื่องจักร";if(G&&G.lands&&G.lands.some(l=>l.print==="BT02-060")&&c.type==="Avatar"&&findUnit(i.uid))return "เทพ";return c.symbol;}
/* an Avatar whose own abilities are switched off (ขวานเงิน, กระแสอัปมงคล) */
function noAbil(u){if(!u||!G||!G.players)return false;if(u.noAbilUntil!=null&&u.noAbilUntil>=G.turnNo)return true;if(G.netCut===G.turnNo&&findUnit(u.uid))return true;
  {const f=findUnit(u.uid);if(f&&!String(C(u).name).includes("Overdose")&&G.players[f.p].field.some(x=>String(C(x).name).includes("Overdose")))return true;}if((u.mods||[]).some(m=>m.print==="BT02-056"))return true;const f=findUnit(u.uid);return !!f&&G.players[f.p].negTurn===G.turnNo;}
const prn=x=>x&&!noAbil(x)?x.print:"#";
const isTep=i=>hasSym(i,"เทพ");
function findUnit(uid){for(const p of [0,1]){const u=G.players[p].field.find(x=>x.uid===uid);if(u)return {u,p};}return null;}
function allUnits(){return [...G.players[0].field,...G.players[1].field];}
function powerParts(u,owner){
  const sp=prn(u);
  const parts=[["ค่าพลังตั้งต้น",C(u).power]];
  for(const m of u.mods){const n=m.print==="BT02-056"?2:m.print==="BT02-028"&&isTank(u)?2:m.print==="BT01-045"?2:m.print==="SD08-016"?G.players[owner].field.filter(x=>isAv(x)&&isRat(x)).length:m.print==="SD07-018"?(String(C(u).name).includes("กวนอู")?2:1):m.print==="SD04-003"?1:m.print==="SD06-008"?(controlsCamp(owner)?2:1):m.print==="SD04-019"?(m.trayTotal||0):C(m).type==="Avatar"?0:modPow(m);if(n)parts.push([C(m).name,n]);}
  if(isTep(u)){
    const n=G.players[owner].field.filter(x=>x.print==="SD01-004"&&!noAbil(x)).length;
    if(n)parts.push(["นนทก",n]);
    const kl=G.lands.filter(l=>l.print==="SD01-020").length;if(kl)parts.push(["เขาไกรลาส",kl]);
  }
  if(isHellSym(u)){const n=G.lands.filter(l=>l.print==="SD03-019").length;if(n)parts.push(["สิมพลีนรก",n]);}
  if(sp==="SD03-005"){const n=nirayNames(owner);if(n)parts.push(["นายนิรยบาลต่างชื่อในนรก",n]);}
  if(hasCampText(u)&&campOwn(owner))parts.push(["ค่ายบางระจัน",1]);
  if(isKhunphon(u)&&isCol(u,"ม่วง")&&(G.players[owner].cons||[]).some(k=>k.print==="SD07-020"))parts.push(["ด่านเฮาโลก๋วน",1]);
  {const n=G.lands.filter(l=>l.print==="SD07-019").length;
   if(n&&new Set(G.players[owner].field.flatMap(x=>colorsOf(x))).size>=4)parts.push(["เมืองลกเอี๋ยง (4 สี)",2*n]);}
  if(timedPow(u))parts.push(["ซุนเกี๋ยน (คำสั่งเสีย)",timedPow(u)]);
  if(isRat111(u)){const n=(G.players[owner].cons||[]).filter(k=>k.print==="SD08-019").length;if(n)parts.push(["วงล้อรัททาทุย",n]);}
  if(sp==="SD09-002"&&G.players[owner].field.some(x=>x.print==="SD09-001")){const n=G.players[owner].field.filter(x=>x.print==="SD09-026").length;if(n)parts.push(["Token วานร",n]);}
  if(sp==="BT02-001"){const n=G.players.reduce((s2,Q)=>s2+Q.life.filter(l=>l.up).length,0);if(n)parts.push(["LIFE หงายทั้ง 2 ฝ่าย",n]);}
  if(isTrio(u)){const n=G.players[owner].field.filter(x=>x.print==="BT02-014"&&!noAbil(x)).length;if(n)parts.push(["ซันนี่",n]);}
  if(sp==="BT01-002"){const n=G.players[owner].life.filter(l=>l.up).length;if(n)parts.push(["LIFE หงาย ×2",2*n]);}
  if(sp==="BT01-004"){const n=G.players[owner].field.filter(x=>x!==u&&isTep(x)).length;if(n)parts.push(["เทพบนสนาม",n]);}
  if(u.permPow)parts.push(["สะสม (แม่กบ)",u.permPow]);
  {const t=(u.perm||[]).reduce((s2,b)=>s2+b.v,0);if(t)parts.push(["ถาวร ("+[...new Set(u.perm.map(b=>b.src))].join(", ")+")",t]);}
  {const n=G.lands.filter(l=>l.print==="BT01-048").length;if(n&&[...LAND48].some(y=>hasSym(u,y)))parts.push(["ทุ่งนาแดนนี้",n]);}
  if(sp==="SD06-001"&&G.players[owner].life.every(l=>l.up))parts.push(["สถานะสาหัส",1]);
  if(sp==="SD06-002"&&controlsCamp(owner))parts.push(["อิน + ค่ายบางระจัน",2]);
  if(sp==="SD06-005"&&G.active!==owner)parts.push(["เทิร์นฝ่ายตรงข้าม",2]);
  for(const x of xPow(u,owner))parts.push(x);
  {const t=(u.tbuffs||[]).filter(b=>b.src);for(const b of t)parts.push([b.src,b.v]);}
  for(const b of u.buffs)parts.push([b.src,b.v]);
  {const bs=xBase(u,owner);if(bs!=null)parts[0]=["ค่าพลังตั้งต้น",bs];}
  if(u.mods.some(m=>m.print==="BT03-053"))for(let k=parts.length-1;k>0;k--)if(parts[k][1]<0)parts.splice(k,1);
  if(G.lands.some(l=>l.print==="BT07-067")&&!u.mods.some(m=>m.print==="BT03-053")){const b0=Math.max(0,parts[0]?parts[0][1]:0),h=Math.floor(b0/2);if(b0-h>0)parts.push(["หมู่บ้านเห็ด (POWER ตั้งต้นลดครึ่ง)",h-b0]);}
  return parts;
}
function power(u,owner){if(owner==null){const f=findUnit(u.uid);if(!f)return Math.max(0,C(u).power||0);owner=f.p;}
  if(u.baseFight)return Math.max(0,xBase(u,owner)!=null?xBase(u,owner):(C(u).power||0));
  if(u.swapFight)return Math.max(0,costOf(u));
  let v=powerParts(u,owner).reduce((s,x)=>s+x[1],0);
  return Math.max(0,v);}
/* POWER ตั้งต้น set by an ability (null = printed POWER) */
function xBase(u,owner){if(u.swapCP&&u.swapCP.turn===G.turnNo)return u.swapCP.pow;if(u.copy&&u.copy.turn===G.turnNo)return u.copy.pow;if(u.baseSet!=null)return u.baseSet;
  if(u.print==="BT06-008"&&!noAbil(u)&&u.mods.filter(m=>hasName(m,"น้ำใจ")).length>=4)return 10;
  if(u.print==="BT09-010"&&!noAbil(u)&&inLink(u,owner))return 5;
  return null;}
function gemOf(i,target){
  const P=G&&G.players.find(P=>P.hand.includes(i));
  if(P&&P.noPay&&P.noPay.includes(C(i).name))return 0;
  if(P&&i.stolen&&i.stolen.turn===G.turnNo&&target&&C(target).type==="Construct")return 0;
  {const x=G&&target?xGem(i,target):null;if(x!=null)return x;}
  if(G&&target&&G.lands.some(l=>l.print==="BT05-069")&&isAv(i)&&hasSym(i,"ยักษ์")&&isAv(target)&&hasSym(target,"ยักษ์"))return Math.max(C(i).gem||0,C(i).power||0);
  return C(i).gem||0;
}
function payValid(cost,insts,forColor,target){
  if(target&&insts.some(i=>i.print==="SD08-010")&&!(isAv(target)&&isRat(target)))return false;
  if(target&&insts.some(i=>PAY_ONLY[i.print]&&!PAY_ONLY[i.print](target)))return false;
  if(cost<=0)return insts.length===0;
  if(!insts.length||insts.some(i=>gemOf(i,target)<=0))return false;
  // coloured GEM pays only for a card of the same colour; colourless GEM pays for anything
  if(forColor&&insts.some(i=>C(i).gemColor&&C(i).gemColor!==forColor&&!xGemColorless(i,target)))return false;
  const gems=insts.map(i=>gemOf(i,target)),s=gems.reduce((a,b)=>a+b,0);
  return s>=cost && s-Math.min(...gems)<cost;
}
function payWhy(cost,insts,forColor,target){
  if(target&&insts.some(i=>i.print==="SD08-010")&&!(isAv(target)&&isRat(target)))return "ตุ๊กตารัททาทุย จ่ายได้เฉพาะการอัญเชิญ Avatar รัททาทุย";
  if(target&&insts.some(i=>PAY_ONLY[i.print]&&!PAY_ONLY[i.print](target)))return "มีการ์ดที่ใช้จ่ายให้การ์ดนี้ไม่ได้ (ดูเงื่อนไขในการ์ด)";
  if(insts.some(i=>gemOf(i,target)<=0))return "การ์ด GEM 0 ใช้จ่ายไม่ได้";
  if(forColor&&insts.some(i=>C(i).gemColor&&C(i).gemColor!==forColor))return "GEM สีนี้จ่ายให้การ์ดสีอื่นไม่ได้";
  const s=insts.reduce((a,i)=>a+gemOf(i,target),0);
  if(s<cost)return `GEM ยังไม่พอ (${s}/${cost})`;
  return "จ่ายเกินไม่ได้ เอาใบที่ไม่จำเป็นออก";
}
function keepValue(i,p){
  const c=C(i);
  if(c.type==="Avatar"||c.type==="Token"){
    const bonus={"SD01-001":4,"SD01-002":3,"SD01-003":2,"SD01-004":2.5,"SD01-005":5,"SD01-006":-1.5,"SD02-001":2,"SD02-002":2,"SD02-003":2,"SD02-004":1,"SD02-005":3,"SD03-001":2,"SD03-002":1,"SD03-003":-3.5,"SD03-004":1,"SD03-005":3,"SD04-001":2,"SD04-002":2,"SD04-003":2,"SD04-005":3,"SD05-001":1.5,"SD05-002":1,"SD05-003":1,"SD05-004":1,"SD05-005":1,"SD05-006":4,"SD06-001":3,"SD06-002":1,"SD06-003":1.5,"SD06-004":2,"SD06-005":1.5,"SD06-006":1,"SD06-008":1.5,"SD07-001":1.5,"SD07-002":1,"SD07-005":1,"SD07-007":4,"SD07-008":2,"BT02-001":1,"BT02-004":1,"BT02-005":1,"BT02-006":2,"BT02-008":3,"BT02-009":1.5,"BT02-012":1,"BT02-015":1,"BT02-016":1,"BT02-017":-1,"BT02-018":2,"BT02-019":2,"BT02-020":1,"BT02-021":1.5,"BT02-023":1,"BT02-024":1.5,"BT02-027":1,"BT02-028":2,"BT01-001":2,"BT01-002":1,"BT01-003":1,"BT01-004":1,"BT01-005":1,"BT01-008":1.5,"BT01-009":1.5,"BT01-011":1,"BT01-012":0.5,"BT01-013":0.5,"BT01-017":3,"BT01-020":1.5,"SD09-001":2,"SD09-002":2,"SD09-003":1,"SD09-004":5,"SD09-005":1,"SD09-006":0.5,"SD09-007":0.5,"SD09-008":1,"SD09-009":1,"SD09-010":1,"SD08-001":4,"SD08-003":0.5,"SD08-005":1,"SD08-006":1,"SD08-007":1,"SD08-010":-0.5}[c.print]||0;
    return (c.power||0)+bonus+innateKW(c).size*1.2-(c.cost>=4?0.5:0)+(c.power===0&&(c.gem||0)>=3?-1.5:0);
  }
  if(c.type==="Construct")return 3;
  if(c.print==="SD01-020")return hasLand("SD01-020")&&G.lands.length>=landLimit()?0.5:2.5;
  const sd1={"SD01-016":2,"SD01-017":4,"SD01-018":2.5,"SD01-019":2.5,"SD02-016":3.5,"SD02-017":2,"SD02-018":2,"SD02-019":3,"SD02-020":2,"SD03-016":2,"SD03-017":2.5,"SD03-018":2,"SD03-019":2,"SD03-020":3.5,"SD04-014":3,"SD04-015":1.5,"SD04-016":2,"SD04-017":3.5,"SD04-018":3.5,"SD04-019":1,"SD04-020":1.5,"SD05-014":2,"SD05-015":2.5,"SD05-016":3,"SD05-017":2,"SD05-018":2,"SD05-019":0.8,"SD05-020":3.5,"SD06-012":2,"SD06-013":2,"SD06-014":3,"SD06-015":3.5,"SD06-016":2,"SD06-017":2,"SD07-013":2.5,"SD07-014":2,"SD07-015":2,"SD07-016":3,"SD07-017":3.5,"SD07-018":2,"SD07-019":1.5,"SD08-012":2,"SD08-013":2.5,"SD08-014":2,"SD08-015":3,"SD08-016":2,"SD08-017":2,"SD09-013":3,"SD09-014":2,"SD09-015":1,"SD09-016":3,"SD09-017":2.5,"SD09-018":1.5,"SD09-019":2,"SD09-020":1.5,"BT01-036":4,"BT01-037":1.5,"BT01-038":2,"BT01-039":3.5,"BT01-042":3,"BT01-043":1,"BT01-045":1.5,"BT01-046":1.5,"BT01-047":0.5,"BT01-048":1.5,"BT01-049":0.5,"BT01-050":1.5,"BT02-041":0.3,"BT02-042":2,"BT02-043":2.5,"BT02-044":1,"BT02-045":1.5,"BT02-046":3,"BT02-047":1.5,"BT02-048":2,"BT02-049":2,"BT02-050":2,"BT02-051":2,"BT02-052":2.5,"BT02-053":2.5,"BT02-055":2,"BT02-056":2,"BT02-057":2,"BT02-058":1.5,"BT02-059":1.5,"BT02-060":2}[c.print];
  if(sd1!=null)return sd1;
  if(c.subtype==="Modification"&&isGenericMod(c))return 2;
  return effectAuto(c)?2:0.8; // Magic whose ability is not automated yet is cheap payment
}
function autoPay(p,cost,excludeUid){
  if(cost<=0)return [];
  const tgt=G.players[p].hand.find(i=>i.uid===excludeUid),col=tgt?C(tgt).color:null;
  const pool=G.players[p].hand.filter(i=>i.uid!==excludeUid&&gemOf(i,tgt)>0&&!(i.print==="SD08-010"&&tgt&&!(isAv(tgt)&&isRat(tgt)))&&!(tgt&&PAY_ONLY[i.print]&&!PAY_ONLY[i.print](tgt))&&(!C(i).gemColor||!col||C(i).gemColor===col||xGemColorless(i,tgt)));
  const n=Math.min(pool.length,14);let best=null,bestScore=Infinity;
  for(let m=1;m<(1<<n);m++){
    const set=[];for(let k=0;k<n;k++)if(m&(1<<k))set.push(pool[k]);
    if(!payValid(cost,set,col,tgt))continue;
    const sc=set.reduce((a,i)=>a+keepValue(i,p)+0.6,0);
    if(sc<bestScore){bestScore=sc;best=set;}
  }
  return best;
}
function summonCheck(p,inst){
  if(G.over)return "เกมจบแล้ว";
  if(inst.print==="SD03-003")return "แว่น ลงสนามจากบนมือไม่ได้ (ลงได้เมื่อถูกธรณีสูบ)";
  {const P=G.players[p];
   if(P.onlyAnimal===G.turnNo&&!hasSym(inst,"สัตว์"))return "เทิร์นนี้อัญเชิญได้แค่ Avatar สัตว์ (เพื่อลูกค้า)";
   if(P.noSummon&&P.noSummon.turn===G.turnNo&&P.noSummon.name===C(inst).name)return "การ์ดชื่อนี้อัญเชิญไม่ได้ในเทิร์นนี้ (โรงบาล)";}
  if(G.active!==p||G.phase!=="main")return "อัญเชิญได้เฉพาะ Main Phase ของเรา";
  {const w=xSumWhy(p,inst);if(w)return w;}
  const F=G.players[p].field;
  {const cap=avCap(p,inst);if(F.filter(u=>C(u).type!=="Token").length>=cap||F.length>=Math.max(6,cap))return `Avatar Zone เต็มแล้ว (Avatar สูงสุด ${cap} ใบ)`;}
  {const hc=handCost(p,inst);if(hc>0&&!autoPay(p,hc,inst.uid))return "GEM บนมือไม่พอจ่าย Cost";}
  return null;
}
function magicCheck(p,inst){
  const c=C(inst),P=G.players[p];
  if(G.over)return "เกมจบแล้ว";
  if(c.subtype==="React"&&(c.print==="SD01-017"||c.print==="SD03-020"))return "ใช้ได้ตอนมี Avatar อัญเชิญลงสนาม (ระบบจะถามเอง)";
  if(c.subtype==="React"&&(c.print==="SD04-017"||c.print==="SD04-018"||c.print==="SD05-016"))return "ใช้ได้ตอนอีกฝ่ายประกาศโจมตี (ระบบจะถามเอง)";
  if(c.print==="SD05-020")return "ใช้ตอบโต้ได้เมื่ออีกฝ่ายใช้ Magic (ระบบจะถามเอง)";
  if(c.print==="SD06-014"||c.print==="SD07-016")return "ใช้ได้ตอนอีกฝ่ายประกาศโจมตี (ระบบจะถามเอง)";
  if(c.print==="SD07-017")return "ใช้ได้ตอนมี Avatar จะถูกทำลาย (ระบบจะถามเอง)";
  if(c.print==="SD08-015")return "ใช้ได้ตอนรัททาทุยฝ่ายเราถูกทำลาย (ระบบจะถามเอง)";
  if(c.print==="SD09-016"||c.print==="SD09-017")return "ใช้ได้ตอนต่อสู้/ถูกโจมตี (ระบบจะถามเอง)";
  if(c.print==="BT01-039"||c.print==="BT02-049"||c.print==="BT02-052"||c.print==="BT02-053")return "ใช้ได้ตอนอีกฝ่ายประกาศโจมตี (ระบบจะถามเอง)";
  if(c.print==="BT02-050")return "ใช้ได้ตอนมี Avatar อัญเชิญลงสนาม (ระบบจะถามเอง)";
  if(c.print==="BT02-051")return "ใช้ได้ตอนมี Avatar จะถูกทำลาย (ระบบจะถามเอง)";
  if(c.print==="BT02-042"&&!P.field.length)return "ต้องมี Avatar บนสนามฝ่ายเรา";
  if((c.print==="BT02-043")&&!allUnits().length)return "ไม่มี Avatar บนสนาม";
  if(c.print==="BT02-044"&&!G.players[opp(p)].hand.length)return "ฝ่ายตรงข้ามไม่มีการ์ดบนมือ";
  if(c.print==="BT02-045"&&!P.field.length)return "ต้องมี Avatar บนสนามฝ่ายเรา";
  if(c.print==="BT02-046"&&!G.players[opp(p)].field.some(u=>canTarget(u,p))&&!mzOf(opp(p)).some(e=>xAv(e)))return "ฝ่ายตรงข้ามไม่มี Avatar ที่เลือกได้";
  if(c.print==="BT02-047"&&!P.field.some(isBug))return "ต้องมี Avatar แมลง บนสนามให้เซ่นไหว้";
  if((c.print==="BT02-055"||c.print==="BT02-056"||c.print==="BT02-057")&&!P.field.length)return "ต้องมี Avatar บนสนามฝ่ายเรา";
  if(c.print==="BT01-042")return "ใช้ได้ตอน Avatar เราถูกทำลายจากการต่อสู้ (ระบบจะถามเอง)";
  if(c.print==="BT01-036"&&!G.players[opp(p)].field.length&&!mzOf(opp(p)).some(e=>xAv(e)))return "ฝ่ายตรงข้ามไม่มี Avatar";
  if(c.print==="BT01-037"&&!P.field.some(u=>hasSym(u,"สัตว์")))return "ต้องมี Avatar สัตว์ บนสนามให้เซ่นไหว้";
  if((c.print==="BT01-043"||c.print==="BT01-045"||c.print==="BT01-046")&&!P.field.length)return "ต้องมี Avatar บนสนามฝ่ายเรา";
  if(c.print==="SD09-013"&&(!P.hand.some(i=>i.uid!==inst.uid&&isWanorn(i))||!G.players[opp(p)].field.some(u=>canTarget(u,p))))return !P.hand.some(i=>i.uid!==inst.uid&&isWanorn(i))?"ต้องมีการ์ดวานรบนมือให้ทิ้ง":"ฝ่ายตรงข้ามไม่มี Avatar ที่เลือกได้";
  if(c.print==="SD09-014"&&!P.field.some(isWanorn))return "ต้องมีวานรบนสนามให้เซ่นไหว้";
  if(c.print==="SD09-015"&&!G.players.some(Q=>Q.hell.some(i=>isAv(i)&&(C(i).cost||0)<=4&&C(i).ex!=="Only #1")))return "ไม่มี Avatar ในนรกที่เข้าเงื่อนไข";
  if(c.print==="SD08-012"&&!P.hell.some(i=>C(i).type==="Construct"&&C(i).ex!=="Only #1"&&(C(i).cost||0)<=5&&canPlaceCons(p,i)))return "ไม่มี Construct ในนรกที่ก่อสร้างได้";
  if(c.print==="SD08-013"&&!ratPoolHell(p).length&&!ratPoolDeck(p).length)return "ไม่มี Avatar Cost 5 หรือต่ำกว่าในนรกหรือ Deck";
  if(c.print==="SD08-014"&&(!P.hand.some(i=>isAv(i)&&isRat(i))||!fieldRoom(p)))return !fieldRoom(p)?"Avatar Zone เต็ม":"ต้องมี Avatar รัททาทุยบนมือให้ทิ้ง";
  if(c.print==="SD08-016"&&!P.field.some(u=>isRat(u)))return "ต้องมี Avatar รัททาทุยบนสนาม";
  if(c.print==="SD07-013"&&!swornOptions(p).length)return "ยังไม่มีขุนพลที่เข้าเงื่อนไข (บนสนาม + ใน Deck)";
  if(c.print==="SD07-014"&&(!P.field.some(isKhunphon)||P.hand.length<2||!stealTargets(p).length||!fieldRoom(p)))return !P.field.some(isKhunphon)?"ต้องมีขุนพลบนสนามฝ่ายเรา":P.hand.length<2?"ต้องมีการ์ดบนมือให้ทิ้งอีก 1 ใบ":!fieldRoom(p)?"Avatar Zone เต็ม":"ฝ่ายตรงข้ามไม่มี Avatar ที่สวม Modification";
  if(c.print==="SD06-015")return "ใช้ได้ตอนอีกฝ่ายอัญเชิญ Avatar (ระบบจะถามเอง)";
  if(c.subtype==="React"&&SD01_IMPL.has(c.print)){
    if(G.active!==p||(G.phase!=="main"&&G.phase!=="battle"))return "ในเทิร์นเราใช้ได้ช่วง Main/Battle Phase · ตอนฝ่ายตรงข้ามอัญเชิญหรือโจมตี ระบบจะถามเอง";
    return reactWhy(p,inst);
  }
  if(XM[c.print]||isXNew(c))return xMagicWhy(p,inst);
  if(!SD01_IMPL.has(c.print)&&!(c.subtype==="Modification"&&isGenericMod(c)))return "ความสามารถของการ์ดนี้ยังไม่ทำงานอัตโนมัติ (มาในรอบถัดไป) — ใช้เป็นการ์ดจ่าย GEM ได้";
  if(G.active!==p||G.phase!=="main")return "ใช้ได้เฉพาะ Main Phase ของเรา";
  if(P.used[c.subtype]&&!(c.print==="SD04-016"&&valleyOn(p))&&!xExtraOK(p,inst))return `ใช้ ${c.subtype} Magic ไปแล้วในเทิร์นนี้`;
  if(c.subtype==="Modification"&&isGenericMod(c)&&!modCands(p,inst,u=>xModAllowed(inst,u)).length)return "ไม่มี Avatar ที่สวมใส่การ์ดนี้ได้";
  if(c.print==="SD01-018"&&!P.hand.some(i=>isAv(i)&&isTep(i)))return "ต้องมี Avatar เทพ บนมือให้ทิ้ง";
  if(c.print==="SD02-018"&&!P.hand.some(i=>isAv(i)&&isTrio(i)))return "ต้องมี กุ่ย ฮอล หรือ นาย บนมือให้ส่งลงนรก";
  if(c.print==="SD03-016"&&!P.hand.some(i=>isAv(i)&&isHellSym(i)))return "ต้องมี Avatar นรก บนมือให้ส่งลงนรก";
  if(c.print==="SD04-014"&&(!fieldRoom(p)||!P.deck.some(i=>isAv(i)&&isTank(i)&&(C(i).cost||0)<=5)))return !fieldRoom(p)?"Avatar Zone เต็ม":"ไม่มีรถถัง Cost 5 หรือต่ำกว่าใน Deck";
  if(c.print==="SD04-015"&&!P.life.some(l=>l.up))return "ยังไม่มี LIFE ที่ถูกหงาย";
  if(c.print==="SD04-016"&&!P.deck.length)return "Deck หมด";
  if(c.print==="SD04-019"&&!P.field.length)return "ต้องมี Avatar บนสนามฝ่ายเรา";
  if((c.print==="SD05-017"||c.print==="SD05-018"||c.print==="SD06-017")&&!modCands(p,inst,u=>xModAllowed(inst,u)).length)return "ไม่มี Avatar ที่สวมใส่การ์ดนี้ได้";
  if(c.print==="SD06-012"&&((P.hand.length<3&&!chidFree(p))||!P.deck.some(hasCampText)))return P.hand.length<3&&!chidFree(p)?"ต้องมีการ์ดบนมือให้ทิ้งอีก 2 ใบ":"ไม่มี Avatar (มี ค่ายบางระจัน ในข้อความ) ใน Deck";
  if(c.print==="SD06-013"&&((P.hand.length<2&&!chidFree(p))||!P.hell.some(hasCampText)||!fieldRoom(p)))return P.hand.length<2&&!chidFree(p)?"ต้องมีการ์ดบนมือให้ทิ้งอีก 1 ใบ":!fieldRoom(p)?"Avatar Zone เต็ม":"ไม่มี Avatar (มี ค่ายบางระจัน ในข้อความ) ในนรก";
  if(c.print==="SD05-015"&&(!fieldRoom(p)||!P.hell.some(i=>isAv(i)&&isFish(i))))return !fieldRoom(p)?"Avatar Zone เต็ม":"ไม่มี Avatar ปลา ในนรกเรา";
  if(c.print==="SD03-017"&&!P.deck.some(i=>isAv(i)&&isNiray(i)&&(C(i).cost||0)<=4))return "ไม่มี นายนิรยบาล Cost 4 หรือต่ำกว่าใน Deck";
  if(c.print==="SD01-019"&&!allUnits().some(isTep))return "ไม่มี Avatar เทพ บนสนาม";
  return null;
}
/* ---- Land Magic Zone ----
   SD01 rules: one Land at a time (a new Land sends the old one to Hell).
   Future cards can widen the zone by carrying landSlots:N in their card data while they are on the field or in the zone. */
const LAND_SLOTS_BASE=1;
function landLimit(){
  let n=LAND_SLOTS_BASE;
  for(const p of [0,1])for(const u of G.players[p].field)n=Math.max(n,C(u).landSlots||0);
  for(const l of G.lands)n=Math.max(n,C(l).landSlots||0);
  return n;
}
function hasLand(print){return G.lands.some(l=>l.print===print);}
/* ---- keywords ---- */
const KW_LIST=["สามัคคี","โล่มนุษย์","เตะไข่","ลูกฮึด","แทงหลัง"];
function innateKW(c){
  if(!c._kw){c._kw=new Set();for(const line of String(c.text||"").split("\n")){const t=line.trim().replace(/^["“”']+/,"");for(const k of KW_LIST)if(t.startsWith(k))c._kw.add(k);const ws=t.replace(/["“”']+$/,"").split(/\s+/).filter(Boolean);if(ws.length>1&&ws.every(w=>KW_LIST.includes(w)))ws.forEach(w=>c._kw.add(w));}}
  return c._kw;
}
function grantsKW(m,k){const c=C(m),t=c.text||"";return c.subtype==="Modification"&&t.includes("ได้รับความสามารถ")&&t.includes(k);}
function hasKW(u,k){
  if(xKWOff(u,k))return false;
  if(k==="เตะไข่"&&u.sw===G.turnNo)return true;
  if(k==="สามัคคี"&&isBug(u)&&G.lands.some(l=>l.print==="BT02-059")){const f=findUnit(u.uid);if(f&&!(G.players[opp(f.p)].cons||[]).some(x=>x.print==="SD07-020"))return true;}
  if(k==="ลูกฮึด"&&isWanorn(u)){const f=findUnit(u.uid);if(f&&G.players[f.p].field.some(x=>x.print==="SD09-008"&&!noAbil(x)))return true;}
  if(k==="สามัคคี"){const f=findUnit(u.uid);if(f&&(G.players[opp(f.p)].cons||[]).some(x=>x.print==="SD07-020"))return false;}
  if(k==="โล่มนุษย์"&&G.phase==="battle"){const f=findUnit(u.uid);if(f&&G.players[opp(f.p)].field.some(x=>x.print==="SD07-007"&&!noAbil(x)))return true;}
  if((!noAbil(u)&&innateKW(C(u)).has(k))||(u.mods||[]).some(m=>grantsKW(m,k)))return true;
  if(xKW(u,k))return true;
  // ค่ายบางระจัน gives its Avatars โล่มนุษย์ and สามัคคี
  if((k==="โล่มนุษย์"||k==="สามัคคี")&&hasCampText(u)){const f=findUnit(u.uid);return !!f&&campOwn(f.p);}
  return false;
}
function unitKWs(u){return KW_LIST.filter(k=>hasKW(u,k));}
/* ---- generic Modification Magic: "Avatar ที่สวมใส่การ์ดใบนี้ POWER +N" and/or a granted keyword ---- */
function modPow(m){const t=String(C(m).text||"");const r=t.match(/สวมใส่การ์ดใบนี้[^\n]*?POWER\s*\+\s*(\d+)/)||t.match(/POWER\s*\+\s*(\d+)\s*ให้\s*Avatar[^\n]*?ที่สวมใส่/);if(!r)return 0;
  /* v226: a POWER that comes only "เมื่อ …" (when attacking, when a คาถา is used, …) is not a POWER the card always gives */
  const line=(t.slice(0,r.index).split("\n").pop()||"")+r[0];return /เมื่อ|อัตโนมัติ/.test(line)?0:+r[1];}
function isGenericMod(c){const t=String(c.text||"");return c.subtype==="Modification"&&(/สวมใส่การ์ดใบนี้[^\n]*?POWER\s*\+\s*\d+/.test(t)||/POWER\s*\+\s*\d+\s*ให้\s*Avatar[^\n]*?ที่สวมใส่/.test(t)||(t.includes("ได้รับความสามารถ")&&KW_LIST.some(k=>t.includes(k))));}
function modAllowed(m,u){
  if(m.print==="SD08-016")return isRat(u);
  const sm=String(C(m).text||"").match(/ให้\s*Avatar\s*\{symbol\s*([^}]+)\}\s*ที่สวมใส่/);
  if(sm&&!hasSym(u,sm[1].trim()))return false;
  const line=String(C(m).text||"").split("\n").find(l=>l.includes("สวมใส่ได้เฉพาะ"));if(!line)return true;
  const qs=[...line.matchAll(/["“”]([^"“”]+)["“”]/g)].map(x=>x[1].trim().replace(/\s+/g," "));const cu=C(u);
  if(qs.some(q=>q==="บึงทมิฬ People"))return isPeople(u);
  if(qs.length)return qs.some(q=>cu.name.includes(q)||String(cu.text||"").includes(q));
  const rest=line.split("สวมใส่ได้เฉพาะ")[1].replace(/เท่านั้น/g,"").trim();
  return !rest||cu.name.includes(rest)||rest.includes(cu.name);
}
/* ---- which abilities run automatically this round (the rest act as plain stats + keywords) ---- */
const SD01_IMPL=new Set(["SD01-001","SD01-002","SD01-003","SD01-004","SD01-005","SD01-016","SD01-017","SD01-018","SD01-019","SD01-020",
  "SD02-001","SD02-002","SD02-003","SD02-004","SD02-005","SD02-016","SD02-017","SD02-018","SD02-019","SD02-020",
  "SD03-001","SD03-002","SD03-003","SD03-004","SD03-005","SD03-016","SD03-017","SD03-018","SD03-019","SD03-020",
  "SD04-001","SD04-002","SD04-003","SD04-004","SD04-005","SD04-014","SD04-015","SD04-016","SD04-017","SD04-018","SD04-019","SD04-020",
  "SD05-001","SD05-002","SD05-003","SD05-004","SD05-005","SD05-006","SD05-014","SD05-015","SD05-016","SD05-017","SD05-018","SD05-019","SD05-020",
  "SD06-001","SD06-002","SD06-003","SD06-004","SD06-005","SD06-006","SD06-007","SD06-008","SD06-012","SD06-013","SD06-014","SD06-015","SD06-016","SD06-017",
  "SD06-018","SD06-019","SD06-020","SD06-021","SD06-022","SD06-023","SD06-024","SD06-025",
  "SD07-001","SD07-002","SD07-003","SD07-004","SD07-005","SD07-006","SD07-007","SD07-008","SD07-009","SD07-013","SD07-014","SD07-015","SD07-016","SD07-017",
  "SD07-018","SD07-019","SD07-020","SD07-021","SD07-022","SD07-023","SD07-024","SD07-025",
  "SD08-001","SD08-002","SD08-003","SD08-004","SD08-005","SD08-006","SD08-007","SD08-008","SD08-010","SD08-012","SD08-013","SD08-014","SD08-015","SD08-016",
  "SD08-017","SD08-018","SD08-019","SD08-020","SD08-021","SD08-022","SD08-023","SD08-024","SD08-025",
  "SD09-001","SD09-002","SD09-003","SD09-004","SD09-005","SD09-006","SD09-007","SD09-008","SD09-009","SD09-010","SD09-013","SD09-014","SD09-015","SD09-016",
  "SD09-017","SD09-018","SD09-019","SD09-020","SD09-021","SD09-022","SD09-023","SD09-024","SD09-025","SD09-026",
  "BT01-001","BT01-002","BT01-003","BT01-004","BT01-005","BT01-006","BT01-007","BT01-008","BT01-009","BT01-010","BT01-011","BT01-012","BT01-013","BT01-015",
  "BT01-016","BT01-017","BT01-018","BT01-019","BT01-020","BT01-021","BT01-035","BT01-036","BT01-037","BT01-038","BT01-039","BT01-040","BT01-041","BT01-042",
  "BT01-043","BT01-045","BT01-046","BT01-047","BT01-048","BT01-049","BT01-050",
  ...Array.from({length:60},(_,i)=>"BT02-"+String(i+1).padStart(3,"0"))]);
/* ---- BT02 ---- */
const isBug=i=>hasSym(i,"แมลง");
async function chooseField(p,list,title,kind){return list.length===1?list[0]:await agents[p].pickUnit(title,list,{kind:kind||"debuff"});}
async function rps(p){
  const o=opp(p),H=["✊ ค้อน","✋ กระดาษ","✌️ กรรไกร"];
  for(let round=1;round<=5;round++){
    const pick=async q=>isHum(q)?await uiModal(q,"เป่ายิ้งฉุบ!","<p>เลือกออก</p>",[[H[0],0,""],[H[1],1,""],[H[2],2,""]]):Math.floor(Math.random()*3);
    const a=await pick(p),b=await pick(o);
    log(`เป่ายิ้งฉุบ: ${PN(p)} ${H[a]} · ${PN(o)} ${H[b]}`,"sys");
    if(a===b){log("เสมอ — เป่าใหม่","sys");continue;}
    return (a+1)%3===b?o:p; // ค้อน<กระดาษ<กรรไกร<ค้อน
  }
  return p;
}
/* ---- BT01 ---- */
// reprints play exactly like the card they reprint; only the picture differs
const ALIAS={"BT01-035":"SD05-019","BT01-040":"SD07-017","BT01-041":"SD05-020","BT02-054":"SD06-014","BT04-046":"SD08-013","BT05-074":"SD08-021","BT07-074":"SD08-022","BT04-059":"SD08-017"};
let ART={};
function mkA(print){const real=ALIAS[print];const i=mk(real||print);if(real)ART[i.uid]=print;return i;}
const LAND48=new Set(["แมลง","สัตว์","รัททาทุย","คน"]);
function sendToHellFrom(uid,why){
  const f=findUnit(uid);if(!f)return;const P=G.players[f.p];P.field=P.field.filter(x=>x!==f.u);
  const hp=f.u.borrowed!=null?f.u.borrowed:f.u.ownerP!=null?f.u.ownerP:f.p;
  for(const m of f.u.mods)toHell(hp,m);if(C(f.u).type!=="Token")toHell(hp,{uid:f.u.uid,print:f.u.print});
  log(`${C(f.u).name} ถูกส่งลงนรก${why?" ("+why+")":""}`,"sys");
}
// ตีแม่ / ตีพ่อ: when they reach Hell, their owner flips their own top LIFE
function flipOwnLife(p,why){
  const P=G.players[p],l=P.life.find(x=>!x.up);if(!l){log(`${why}: LIFE ของ${PN(p)}หงายหมดแล้ว`,"sys");return;}
  l.up=true;log(`${why}: หงาย LIFE "${C(l).name}" ของ${PN(p)}`,"sys");
  if(P.life.every(x=>x.up))log(`${PN(p)}เข้าสู่สถานะสาหัส! โดนตี LIFE อีกครั้งแพ้ทันที`,"sys");
}
/* cards looked at / taken from a Deck are shown to both players:
   - the player doing it sees all of them first (before choosing)
   - the other player sees all of them afterwards, with what happened to each (and the order under the Deck) */
async function lookShow(p,title,cards,marks,always){
  if(!cards||!cards.length||G.over)return;
  if(!always){if(marks&&p===HUMAN)return;if(!marks&&p!==HUMAN)return;}
  const fig=c=>{const m=marks&&marks[c.uid];return `<figure class="hc lk${m?" marked":""}">${cardHTML(c,{big:true})}${m?`<span class="lk-tag${/#\d/.test(m)?" ord":""}">${esc(m)}</span>`:""}<figcaption>${esc(C(c).name)}</figcaption></figure>`;};
  await modalAsk(title,`<p class="lk-note">${marks?(p===AI?"ซีทำแบบนี้กับการ์ดจาก Deck":"การ์ดจาก Deck ที่เปิดให้ทุกคนเห็น"):"การ์ดที่เปิดดูจาก Deck (ฝ่ายตรงข้ามจะเห็นการ์ดชุดนี้ด้วย)"}</p><div class="hell-cards lk-row">${cards.map(fig).join("")}</div>`,[["ไปต่อ",true,"primary"]]);
}
const lkMarks=(got,lab,rest,restLab,ordered)=>{const m={};if(got)m[got.uid]=lab;(rest||[]).forEach((c,i)=>{if(c!==got)m[c.uid]=ordered&&rest.length>1?`${restLab} #${i+1}`:restLab;});return m;};
async function scoutPick(p,n,filter,title,toHand){
  const P=G.players[p],look=P.deck.slice(0,n),ok=look.filter(filter);
  log(`${title}: สอดแนม ${look.length} ใบ`,p===AI?"ai":"me");
  if(!ok.length)await lookShow(p,`${title}: สอดแนม ${look.length} ใบ`,look);
  const pk=ok.length?await agents[p].pickCards(`${title}: เลือกการ์ดขึ้นมือ`,ok,{min:0,max:1,prefer:"high",preselect:ok.length===1,look}):null;
  const got=pk&&pk[0];
  if(got&&P.deck.includes(got)){P.deck.splice(P.deck.indexOf(got),1);P.hand.push(got);log(`${PN(p)}นำ ${C(got).name} ขึ้นมือ`,p===AI?"ai":"me");}
  else log(`${title}: ไม่ได้นำการ์ดขึ้นมือ`,"sys");
  const rest=look.filter(c=>c!==got&&P.deck.includes(c));
  const ord=rest.length>1?await agents[p].orderCards(`${title}: เรียงการ์ดที่จะใส่ใต้ Deck`,rest):rest;
  const fin=ord&&ord.length===rest.length?ord:rest;toBottom(p,fin);render();
  await lookShow(p,`${PN(p)}: ${title}`,[...(got?[got]:[]),...fin],lkMarks(got,"ขึ้นมือ",fin,"ใต้ Deck",true));
}
async function searchToHand(p,filter,title,optional){
  const P=G.players[p],seen=new Set(),pool=P.deck.filter(i=>filter(i)&&!seen.has(C(i).name)&&seen.add(C(i).name));
  if(!pool.length){log(`${title}: ไม่มีการ์ดที่เข้าเงื่อนไขใน Deck`,"sys");shuffle(P.deck);return;}
  const pk=await agents[p].pickCards(`${title}: เลือกการ์ดจาก Deck ขึ้นมือ`,pool,{min:optional?0:1,max:1,prefer:"high"});
  const got=pk&&pk[0];if(got&&P.deck.includes(got)){P.deck.splice(P.deck.indexOf(got),1);P.hand.push(got);log(`${title}: ${PN(p)}นำ ${C(got).name} ขึ้นมือ`,p===AI?"ai":"me");}
  shuffle(P.deck);render();
  if(got)await lookShow(p,`${PN(p)}ค้นหาจาก Deck: ${title}`,[got],{[got.uid]:"ขึ้นมือ"});
}
/* ---- SD09: วานร ---- */
const isWanorn=i=>String(C(i).name).includes("วานร");
const wanornHell=p=>G.players[p].hell.filter(i=>isAv(i)&&isWanorn(i));
function costOf(u){return u.costOv&&u.costOv.turn===G.turnNo?u.costOv.v:xFieldCost(u,C(u).cost||0);}
async function summonToken(p,n){
  const P=G.players[p];let k=0;
  for(;k<n&&fieldRoom(p)&&!G.over;k++){P.field.push({...mk("SD09-026"),tapped:false,mods:[],buffs:[]});render();await sleep(260);}
  if(k)log(`${PN(p)}อัญเชิญ Token วานร ${k} ใบ`,p===AI?"ai":"me");
  await checkLink(p);return k;
}
/* [Link]: หนุมาน + นิลพัท together on our field */
async function checkLink(p){
  const P=G.players[p],on=P.field.some(u=>u.print==="SD09-001")&&P.field.some(u=>u.print==="SD09-002");
  if(on&&!P.linkOn){P.linkOn=true;log("หนุมาน + นิลพัท เข้าสู่สถานะ Link! นิลพัทอัญเชิญ Token วานร 2 ใบ",p===AI?"ai":"me");if(P.field.some(u=>prn(u)==="SD09-002"))await summonToken(p,2);}
  else if(!on)P.linkOn=false;
  await xLinkCheck(p);
}
/* หนุมาน: once per turn, when the opponent would take it off the field — scout 1, a วานร keeps it */
async function hanumanSave(f){
  if(prn(f.u)!=="SD09-001"||!G.players[f.p].field.some(x=>x.print==="SD09-002"))return false;
  const P=G.players[f.p];if(P.used.hanuman||!P.deck.length)return false;
  P.used.hanuman=true;const top=P.deck.shift();P.hell.push({uid:top.uid,print:top.print});
  const ok=isAv(top)&&isWanorn(top);
  log(`หนุมาน วานรวายุ: สอดแนม ${C(top).name}${ok?" — เป็นวานร หนุมานไม่ออกจากสนาม":" — ไม่ใช่วานร"} (ทิ้งการ์ดที่สอดแนม)`,"sys");
  await lookShow(f.p,`หนุมาน วานรวายุ: สอดแนม 1 ใบของ${PN(f.p)}`,[top],{[top.uid]:ok?"วานร! หนุมานอยู่ต่อ (ทิ้งใบนี้)":"ไม่ใช่วานร (ทิ้งใบนี้)"},true);
  checkDeckOut();render();return ok;
}
async function paliStrike(p){
  const O=G.players[opp(p)];if(!O.field.length)return;
  const mn=Math.min(...O.field.map(costOf)),vs=O.field.filter(x=>costOf(x)===mn).map(x=>x.uid);
  log(`พาลี: ทำลาย Avatar ที่ Cost ต่ำสุด (${mn}) ของ${PN(opp(p))} ${vs.length} ใบ`,p===AI?"ai":"me");
  await hitFx(vs);await destroyUnits(vs,"พาลี");render();
}
async function mainStartTriggers(p){
  const P=G.players[p],O=G.players[opp(p)];
  for(const u of P.field.filter(x=>x.print==="SD09-003"&&!noAbil(x))){
    const cs=O.field.filter(x=>canTarget(x,p));if(cs.length<2||G.over)break;
    const pk=await agents[p].pickCards("สุครีพ: เลือก Avatar ฝ่ายตรงข้าม 2 ใบ — Cost จะกลายเป็นค่าที่ต่ำสุดของ 2 ใบนี้",cs,{min:2,max:2,prefer:"cost"});
    if(pk&&pk.length===2){const v=Math.min(...pk.map(costOf));for(const x of pk)x.costOv={v,turn:G.turnNo};log(`สุครีพ: ${pk.map(x=>C(x).name).join(" และ ")} Cost เป็น ${v} จนจบเทิร์น`,p===AI?"ai":"me");render();}
  }
  for(const u of P.field.filter(x=>x.print==="SD09-004"&&!noAbil(x)))if(!G.over)await paliStrike(p);
  for(const u of P.field.filter(x=>x.print==="BT02-020"&&!noAbil(x))){const n=u.mods.filter(m=>C(m).subtype==="Modification").length;if(n&&!G.over){log(`นินจินแมน: จั่ว ${n} ใบ`,"sys");await drawCards(p,n,"นินจินแมน");}}
}
/* ---- SD08: รัททาทุย ---- */
const isRat=i=>hasSym(i,"รัททาทุย");
const isRat111=i=>isAv(i)&&isRat(i)&&C(i).cost===1&&(C(i).gem||0)===1&&C(i).power===1;
const MAX_COPIES={"รัททาทุย พาหะ":50,"รัททาทุย":50,"พลทหารหิมะ":12,"เอเจ้นท์สมูท":50};
function avCap(p,inst){
  const F=G.players[p].field;
  return G.lands.some(l=>(l.print==="SD08-017"||l.print==="BT04-059")&&(l.owner==null||l.owner===p))&&F.every(u=>isRat(u))&&(!inst||isRat(inst))?6:4;
}
async function summonRat111(p,from){
  const P=G.players[p];if(!fieldRoom(p))return false;
  const Z=from==="hell"?P.hell:P.deck,_seen=new Set(),_uniq=Z.filter(isRat111).filter(i=>!_seen.has(C(i).name)&&_seen.add(C(i).name)),c=_uniq.length>1?await pickFrom(p,_uniq,"เลือก รัททาทุย Cost 1 GEM 1 POWER 1 ที่จะอัญเชิญ",{}):_uniq[0];
  if(!c){log(`ไม่มีรัททาทุย Cost1 GEM1 POWER1 ใน${from==="hell"?"นรก":"Deck"}`,"sys");return false;}
  const ok=await summonFree(p,c,from==="hell"?"hell":"deck");if(from!=="hell")shuffle(P.deck);return ok;
}
function exileFromHell(p,cards){const P=G.players[p];P.dark=P.dark||[];for(const c of cards){const k=P.hell.indexOf(c);if(k>=0){P.hell.splice(k,1);P.dark.push(c);}}}
function canPlaceCons(p,card){const P=G.players[p],same=(P.cons||[]).filter(k=>C(k).name===C(card).name).length;return (P.cons||[]).length<3&&(card.print==="BT08-066"?same<3:!same);}
async function placeConstruct(p,card,zone){
  const P=G.players[p];if(!canPlaceCons(p,card))return false;
  const Z=zone==="hell"?P.hell:zone==="deck"?P.deck:P.hand,k0=Z.findIndex(x=>x.uid===card.uid);if(k0<0)return false;Z.splice(k0,1);
  const k={uid:card.uid,print:card.print,buffs:[]};P.cons.push(k);
  log(`${PN(p)}ก่อสร้าง ${C(k).name}${zone==="hell"?" จากนรก":zone==="deck"?" จาก Deck":""}`,p===AI?"ai":"me");render();
  if(p===AI)await reveal(k,{title:(PN(AI)+"ก่อสร้าง!"),owner:AI});
  await onBuilt(p,k);return true;
}
async function onBuilt(p,k){if(k.print==="SD08-018"){log("รังรักรัททาทุย: อัญเชิญรัททาทุย 1/1/1 จาก Deck","sys");await summonRat111(p,"deck");}}
/* ไพรมอล: once per turn, exile 5 รัททาทุย cards from Hell to stay on the field */
async function primalSave(f,why){
  if(prn(f.u)!=="SD08-001")return false;
  const P=G.players[f.p],pool=P.hell.filter(isRat);
  if(P.used.primal||pool.length<5)return false;
  if(!(await agents[f.p].askYes(f.u,`ไพรมอล รัททาทุย กำลังจะ${why}`,`เนรเทศรัททาทุยในนรก 5 ใบ เพื่อไม่ออกจากสนามไหม? (ในนรกมี ${pool.length} ใบ)`,()=>true)))return false;
  const pk=await agents[f.p].pickCards("ไพรมอล: เลือกรัททาทุยในนรก 5 ใบที่จะเนรเทศ",pool,{min:5,max:5,prefer:"low"});
  if(!pk||pk.length<5)return false;
  P.used.primal=true;exileFromHell(f.p,pk);log("ไพรมอล รัททาทุย เนรเทศ 5 ใบ — ไม่ออกจากสนาม",f.p===AI?"ai":"me");render();return true;
}
async function bounceAsk(uid){const f=findUnit(uid);if(!f)return;if(await primalSave(f,"ถูกเด้งขึ้นมือ"))return;if(await hanumanSave(f))return;bounceUnit(uid);}
/* activated abilities ("สั่งใช้") — one list for the card window, the bot and Cee */
const ABILS=[
  {print:"SD08-001",zone:"field",label:"สั่งใช้: เรียกรัททาทุย 1/1/1",
   why:(p,u)=>G.active!==p||G.phase!=="main"?"ใช้ได้ใน Main Phase ของเรา":u.ab001===G.turnNo?"ใช้ไปแล้วในเทิร์นนี้":!fieldRoom(p)?"Avatar Zone เต็ม":!(G.players[p].deck.some(isRat111)||G.players[p].hell.some(isRat111))?"ไม่มีรัททาทุย 1/1/1 ใน Deck หรือนรก":null,
   run:async(p,u)=>{const P=G.players[p];u.ab001=G.turnNo;
     let from=P.deck.some(isRat111)?"deck":"hell";
     if(P.deck.some(isRat111)&&P.hell.some(isRat111))from=(await agents[p].askYes(u,"ไพรมอล: เรียกรัททาทุย 1/1/1","เอาจาก Deck ไหม? (ไม่ = เอาจากนรก)",()=>false,{yes:"จาก Deck",no:"จากนรก"}))?"deck":"hell";
     return await summonRat111(p,from);},
   bot:(p,u)=>true},
  {print:"SD08-005",zone:"field",label:"สั่งใช้: เนรเทศรัททาทุยในนรก เพิ่ม POWER",
   why:(p,u)=>G.active!==p||G.phase!=="main"?"ใช้ได้ใน Main Phase ของเรา":u.ab005===G.turnNo?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hell.some(i=>isAv(i)&&isRat(i))?"ไม่มี Avatar รัททาทุยในนรก":null,
   run:async(p,u)=>{const P=G.players[p],seen=new Set(),pool=P.hell.filter(i=>isAv(i)&&isRat(i)&&!seen.has(C(i).name)&&seen.add(C(i).name));
     const pk=await agents[p].pickCards("รัททาทุยกินซาก: เลือก Avatar รัททาทุยในนรก (ชื่อไม่ซ้ำ) ที่จะเนรเทศ",pool,{min:1,max:pool.length,prefer:"high",preselect:true});
     if(!pk||!pk.length)return false;u.ab005=G.turnNo;exileFromHell(p,pk);u.buffs.push({v:pk.length,src:"กินซาก"});
     log(`รัททาทุยกินซาก เนรเทศ ${pk.length} ใบ — POWER +${pk.length} จนจบเทิร์น`,p===AI?"ai":"me");render();await pulseFx(u.uid);return true;},
   bot:(p,u)=>canBattle()&&!u.tapped},
  {print:"SD08-003",zone:"field",label:"สั่งใช้: เซ่นไหว้ ก่อสร้าง Construct รัททาทุย",
   why:(p,u)=>G.active!==p||G.phase!=="main"?"ใช้ได้ใน Main Phase ของเรา":!G.players[p].hand.some(i=>C(i).type==="Construct"&&isRat(i)&&canPlaceCons(p,i))?"ไม่มี Construct รัททาทุยบนมือที่ก่อสร้างได้":null,
   run:async(p,u)=>{const P=G.players[p],pool=P.hand.filter(i=>C(i).type==="Construct"&&isRat(i)&&canPlaceCons(p,i));
     const c=await showFromHand(p,pool,"สั่งใช้ โดมรัททาทุย: แตะ Construct รัททาทุยบนมือเพื่อแสดง แล้วก่อสร้าง (ใบนี้ถูกเซ่นไหว้)",{cancellable:true,played:true});if(!c||!P.field.includes(u))return false;
     sacrifice(p,u);log(`${PN(p)}เซ่นไหว้ โดมรัททาทุย`,p===AI?"ai":"me");render();return await placeConstruct(p,c,"hand");},
   bot:(p,u)=>true},
  {print:"SD08-018",zone:"cons",label:"สั่งใช้: เรียกรัททาทุย 1/1/1",
   why:(p,k)=>G.active!==p||G.phase!=="main"?"ใช้ได้ใน Main Phase ของเรา":k.ab018===G.turnNo?"ใช้ไปแล้วในเทิร์นนี้":!fieldRoom(p)?"Avatar Zone เต็ม":!G.players[p].deck.some(isRat111)?"ไม่มีรัททาทุย 1/1/1 ใน Deck":null,
   run:async(p,k)=>{k.ab018=G.turnNo;return await summonRat111(p,"deck");},bot:(p,k)=>true}
];
function abilsFor(p,x){return ABILS.map((a,i)=>({a,i})).filter(({a})=>!(a.zone==="field"&&!a.mod&&noAbil(x))&&(a.mod?(x.mods||[]).some(m=>m.print===a.mod):a.print===x.print)&&((a.zone==="field"&&G.players[p].field.includes(x))||(a.zone==="hell"&&G.players[p].hell.includes(x))||(a.zone==="mz"&&mzOf(p).includes(x))||(a.zone==="land"&&G.lands.includes(x))||(a.zone==="cons"&&(G.players[p].cons||[]).includes(x))||(a.zone==="hand"&&G.players[p].hand.includes(x))||(a.zone==="dark"&&(G.players[p].dark||[]).includes(x))));}
const myMain=p=>G.active===p&&G.phase==="main";
ABILS.push({mod:"BT02-010",zone:"field",label:"สั่งใช้: ให้โอตะลงสนาม",
  why:(p,u)=>!myMain(p)?"ใช้ได้ใน Main Phase ของเรา":!fieldRoom(p)?"Avatar Zone เต็ม":(u.mods.find(m=>m.print==="BT02-010")||{}).otTurn===G.turnNo?"ใช้ไปแล้วในเทิร์นนี้":null,
  run:async(p,u)=>{const m=u.mods.find(x=>x.print==="BT02-010");if(!m)return false;u.mods=u.mods.filter(x=>x!==m);
    G.players[p].field.push({uid:m.uid,print:m.print,tapped:false,mods:[],buffs:[],otTurn:G.turnNo});log("โอตะ รุ่นก่อตั้ง ลงจากไอดอลมาที่ Avatar Zone",p===AI?"ai":"me");render();return true;},
  bot:(p,u)=>false});
for(const pr of ["SD09-001","SD09-002"])ABILS.push({print:pr,zone:"hand",label:"สั่งใช้: ทำลายวานร 2 ใบ เพื่ออัญเชิญใบนี้",
  why:(p,x)=>!myMain(p)?"ใช้ได้ใน Main Phase ของเรา":G.players[p].field.filter(isWanorn).length<2?"ต้องมีวานรบนสนามฝ่ายเรา 2 ใบ":null,
  run:async(p,x)=>{const P=G.players[p],cs=P.field.filter(isWanorn);
    const pk=await agents[p].pickCards(`${C(x).name}: เลือกวานรฝ่ายเรา 2 ใบที่จะทำลาย`,cs,{min:2,max:2,prefer:"low",cancellable:true});
    if(!pk||pk.length<2||!P.hand.includes(x))return false;
    await hitFx(pk.map(u=>u.uid));for(const u of pk)destroyUnit(u.uid,"สั่งใช้ "+C(x).name);render();
    return await summonFree(p,x,"hand");},
  bot:(p,x)=>G.players[p].field.filter(u=>isWanorn(u)&&keepValue(u,p)<2.5).length>=2});
ABILS.push({print:"SD09-009",zone:"field",label:"สั่งใช้: เซ่นไหว้สัตว์ 2 ใบ อัญเชิญพาลีจากนรก",
  why:(p,u)=>!myMain(p)?"ใช้ได้ใน Main Phase ของเรา":u.ab009===G.turnNo?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hell.some(i=>i.print==="SD09-004")?"ไม่มี พาลี ในนรก":G.players[p].field.filter(x=>x!==u&&hasSym(x,"สัตว์")).length<2?"ต้องมี Avatar สัตว์ 2 ใบให้เซ่นไหว้":null,
  run:async(p,u)=>{const P=G.players[p],cs=P.field.filter(x=>x!==u&&hasSym(x,"สัตว์"));
    const pk=await agents[p].pickCards("ดารา: เลือก Avatar สัตว์ 2 ใบที่จะเซ่นไหว้",cs,{min:2,max:2,prefer:"low",cancellable:true});
    if(!pk||pk.length<2)return false;u.ab009=G.turnNo;for(const x of pk)sacrifice(p,x);log(`ดารา เซ่นไหว้ ${pk.map(x=>C(x).name).join(", ")}`,p===AI?"ai":"me");render();
    const pali=P.hell.find(i=>i.print==="SD09-004");return pali?await summonFree(p,pali,"hell"):false;},
  bot:(p,u)=>G.players[p].field.filter(x=>x!==u&&hasSym(x,"สัตว์")&&keepValue(x,p)<3).length>=2});
ABILS.push({mod:"SD09-018",zone:"field",label:"สั่งใช้ ตรีเพชร: ทำลายตัวนี้ อัญเชิญหนุมาน/นิลพัทจากนรก",
  why:(p,u)=>!myMain(p)?"ใช้ได้ใน Main Phase ของเรา":!G.players[p].hell.some(i=>i.print==="SD09-001"||i.print==="SD09-002")?"ไม่มี หนุมาน หรือ นิลพัท ในนรก":null,
  run:async(p,u)=>{const P=G.players[p];await hitFx([u.uid]);destroyUnit(u.uid,"ตรีเพชร");render();
    const pool=P.hell.filter(i=>i.print==="SD09-001"||i.print==="SD09-002");
    const pk=await agents[p].pickCards("ตรีเพชร: เลือก หนุมาน หรือ นิลพัท จากนรก",pool,{min:1,max:1,prefer:"high"});
    return pk&&pk[0]?await summonFree(p,pk[0],"hell"):false;},
  bot:(p,u)=>keepValue(u,p)<3});
/* ---- SD07: สามก๊ก ---- */
const isKhunphon=i=>isAv(i)&&hasName(i,"ขุนพล")&&hasSym(i,"ต่างชาติ");
const LIFE_SUMMON={"SD07-021":"เขียว","SD07-022":"ฟ้า","SD07-023":"แดง","SD08-021":"*"};
// กวนอู: the opponent's abilities cannot pick our other ขุนพล
function ratPoolHell(p){return G.players[p].hell.filter(i=>isAv(i)&&(C(i).cost||0)<=5&&C(i).ex!=="Only #1");}
function ratPoolDeck(p){const seen=new Set();return G.players[p].deck.filter(i=>isAv(i)&&(C(i).cost||0)<=5&&C(i).ex!=="Only #1"&&!seen.has(C(i).name)&&seen.add(C(i).name));}
function swornOptions(p){
  const P=G.players[p],out=[],mine=P.field.filter(isKhunphon);
  const p1=P.deck.filter(i=>isKhunphon(i)&&C(i).ex!=="Only #1"&&mine.some(m=>C(m).color===C(i).color&&C(m).name!==C(i).name));
  if(p1.length){const seen=new Set();out.push({mode:1,pool:p1.filter(i=>!seen.has(C(i).name)&&seen.add(C(i).name))});}
  const cols=[...new Set(mine.map(m=>C(m).color))].filter(col=>new Set(mine.filter(m=>C(m).color===col).map(m=>C(m).name)).size>=2);
  const p2=P.deck.filter(i=>isKhunphon(i)&&C(i).ex==="Only #1"&&cols.includes(C(i).color));
  if(p2.length)out.push({mode:2,pool:p2});
  return out;
}
function stealTargets(p){return G.players[opp(p)].field.filter(u=>prn(u)!=="SD07-001"&&u.borrowed==null&&canTarget(u,p)&&u.mods.some(m=>C(m).subtype==="Modification"));}
function canTarget(u,by){
  const f=findUnit(u.uid);if(!f||f.p===by)return true;
  if(u.sw===G.turnNo)return false;
  if(!xCanTarget(u,by))return false;
  return !(isKhunphon(u)&&u.print!=="SD07-001"&&G.players[f.p].field.some(x=>x.print==="SD07-001"&&!noAbil(x)));
}
/* every destruction that can be answered: หมอมาแล้วววว (React) saves an Avatar on either side */
async function destroyUnits(uids,why){
  const lost=[];
  for(const id of uids){
    const f=findUnit(id);if(!f||G.over)continue;
    let saved=await xSave(f,why,"destroy")||await primalSave(f,"ถูกทำลาย");
    if(!saved)saved=await hanumanSave(f);
    for(const q of [f.p,opp(f.p)]){
      const Q=G.players[q],md=Q.hand.find(i=>i.print==="SD07-017");
      if(saved||!md||Q.used.React||Q.noReact===G.turnNo)continue;
      if(await agents[q].decideMedic(f.u,f.p,why)){
        if(!Q.hand.includes(md)||Q.used.React||!findUnit(id))continue;
        if(await reactCancel(q,md))continue;Q.used.React=true;takeFromHand(q,md.uid);
        if(q===AI)await aiCastReveal(AI,md,(PN(AI)+"ตอบโต้!"));
        await showCast(q,md);log(`${PN(q)}ใช้ หมอมาแล้วววว — ${C(f.u).name} ไม่ถูกทำลาย`,q===AI?"ai":"me");finishCast(q);saved=true;render();
      }
    }
    const battle=why==="แพ้การต่อสู้"||why==="เสมอ";
    if(!saved&&!battle&&f.u.sw===G.turnNo){log(`${C(f.u).name} ไม่รับผลความสามารถการ์ด (ช่วยโลกใบนี้ไว้)`,"sys");saved=true;}
    if(!saved&&battle&&f.u._ins&&f.u.mods.some(m=>m.print==="BT02-055")){log(`${C(f.u).name} ไม่ถูกทำลาย (ประกันชั้นต่ำ)`,"sys");saved=true;}
    for(const q of [f.p,opp(f.p)]){
      const Q=G.players[q],tw=Q.hand.find(i=>i.print==="BT02-051");
      if(saved||!tw||Q.used.React||Q.noReact===G.turnNo||G.over)continue;
      if(await agents[q].askYes(f.u,`${C(f.u).name} กำลังจะถูกทำลาย`,`ใช้ ถวาย (ทิ้งการ์ดบนมือทั้งหมด ${Q.hand.length} ใบ) เพื่อไม่ให้ถูกทำลายไหม?`,()=>q===f.p&&keepValue(f.u,q)>=4&&Q.hand.length<=3,{yes:"ถวาย",no:"ไม่"})){
        Q.used.React=true;const all=Q.hand.splice(0);for(const x of all)toHell(q,x);if(await reactCancel(q,tw))continue;
        if(q===AI)await aiCastReveal(AI,tw,(PN(AI)+"ตอบโต้!"));log(`${PN(q)}ใช้ ถวาย ทิ้งการ์ด ${all.length} ใบ — ${C(f.u).name} ไม่ถูกทำลาย`,q===AI?"ai":"me");saved=true;render();await rishiUsed(q);
      }
    }
    if(!saved&&findUnit(id)){const rat=isRat(f.u),own=f.p;destroyUnit(id,why);if(!findUnit(id))(destroyUnits._died=destroyUnits._died||[]).push([own,f.u,why]);if(!findUnit(id)&&rat)lost.push(own);if(!findUnit(id)&&(why==="แพ้การต่อสู้"||why==="เสมอ"))(destroyUnits._battle=destroyUnits._battle||[]).push(own);}
  }
  for(const [q,u,w] of (destroyUnits._died||[]).splice(0))if(!G.over)await xDestroyed(q,u,w);
  const bl=[...new Set(destroyUnits._battle||[])];destroyUnits._battle=[];
  for(const q of bl){
    const Q=G.players[q],o2=opp(q),rk=Q.hand.find(i=>i.print==="BT01-042"),cs=G.players[o2].field.filter(u=>u.tapped&&prn(u)!=="SD07-001"&&canTarget(u,q)&&C(u).type!=="Token"&&!cantSteal(u));
    if(!rk||Q.used.React||!cs.length||!fieldRoom(q)||G.over)continue;
    if(!(await agents[q].askYes(rk,"Avatar ของ"+PN(q)+"ถูกทำลายจากการต่อสู้","ใช้ ริกกี้ นักปลอมแปลง ควบคุม Avatar ที่นอนอยู่ของฝ่ายตรงข้ามไหม?",()=>cs.some(u=>power(u,o2)>=3))))continue;
    const t=cs.length===1?cs[0]:await agents[q].pickUnit("ริกกี้ นักปลอมแปลง: เลือก Avatar ที่นอนอยู่ของฝ่ายตรงข้าม",cs,{kind:"debuff"});
    if(!t||!G.players[o2].field.includes(t)||!Q.hand.includes(rk))continue;
    if(await reactCancel(q,rk))continue;Q.used.React=true;takeFromHand(q,rk.uid);if(q===AI)await aiCastReveal(AI,rk,(PN(AI)+"ตอบโต้!"));
    G.players[o2].field=G.players[o2].field.filter(x=>x!==t);t.ownerP=t.ownerP!=null?t.ownerP:o2;Q.field.push(t);t.mods.push({uid:rk.uid,print:rk.print});
    log(`${PN(q)}ใช้ ริกกี้ นักปลอมแปลง: ควบคุม ${C(t).name} (ถ้าริกกี้ถูกทำลาย จะกลับขึ้นมือเจ้าของ)`,q===AI?"ai":"me");render();await pulseFx(t.uid);
  }
  for(const q of [...new Set(lost)]){
    if(G.over)break;const Q=G.players[q];
    const pond=(Q.cons||[]).find(k=>k.print==="SD08-020");
    if(pond&&!Q.used.pond){Q.used.pond=true;log("บ่อหมัก รัททาทุย: รัททาทุยถูกทำลาย — จั่ว 1 ใบ","sys");await drawCards(q,1,"บ่อหมัก");}
    const fl=Q.hand.find(i=>i.print==="SD08-015");
    if(fl&&!Q.used.React&&fieldRoom(q)&&Q.deck.some(isRat111)&&await agents[q].askYes(fl,"รัททาทุยถูกทำลาย!","ใช้ รัททาท่วม อัญเชิญรัททาทุย 1/1/1 จาก Deck 2 ใบไหม?",()=>true)){
      if(await reactCancel(q,fl))continue;Q.used.React=true;takeFromHand(q,fl.uid);
      if(q===AI)await aiCastReveal(AI,fl,(PN(AI)+"ตอบโต้!"));
      await showCast(q,fl);log(`${PN(q)}ใช้ รัททาท่วม`,q===AI?"ai":"me");
      for(let i=0;i<2;i++)if(!(await summonRat111(q,"deck")))break;
      finishCast(q);
    }
  }
}
/* "ทำลายการ์ดบนสนาม 1 ใบ": any Avatar, Construct, Land or worn card */
function fieldCards(){
  const out=[];
  for(const p of [0,1]){for(const u of G.players[p].field){out.push(u);for(const m of u.mods)out.push(m);}for(const k of G.players[p].cons||[])out.push(k);}
  for(const l of G.lands)out.push(l);
  return out;
}
async function destroyFieldCard(x,why){
  if(findUnit(x.uid)){await hitFx([x.uid]);await destroyUnits([x.uid],why);return;}
  if(findCons(x.uid)){const fc=findCons(x.uid);if(await xConsSave(fc.k,fc.p,true))return;destroyCons(x.uid,why,true);return;}
  const li=G.lands.indexOf(G.lands.find(l=>l.uid===x.uid));
  if(li>=0){const l=G.lands.splice(li,1)[0];toHell(l.owner,l);log(`${C(l).name} (Land) ถูกทำลาย`,"sys");return;}
  for(const p of [0,1])for(const u of G.players[p].field){const k=u.mods.findIndex(m=>m.uid===x.uid);if(k>=0){const m=u.mods.splice(k,1)[0];toHell(p,m);log(`${C(m).name} ที่สวมอยู่กับ ${C(u).name} ถูกทำลาย`,"sys");
    if(m.print==="BT01-042"&&u.ownerP!=null){const o2=u.ownerP;G.players[p].field=G.players[p].field.filter(x=>x!==u);for(const mm of u.mods)toHell(p,mm);G.players[o2].hand.push({uid:u.uid,print:u.print});log(`${C(u).name} กลับขึ้นมือ${PN(o2)} (ริกกี้ถูกทำลาย)`,"sys");}
    return;}}
}
/* abilities of Avatars summoned by a ขุนพล ability */
async function onKhunphonSummon(p,u){if(noAbil(u))return;
  if(u.print==="SD07-004"){log("แฮหัวเอี๋ยน: จั่ว 1 ใบ","sys");await drawCards(p,1,"แฮหัวเอี๋ยน");}
  if(u.print==="SD07-003"){
    const list=fieldCards().filter(x=>x.uid!==u.uid&&(!findUnit(x.uid)||canTarget(findUnit(x.uid).u,p)));if(!list.length)return;
    const pk=await agents[p].pickCards("แฮหัวตุ้น: เลือกการ์ดบนสนาม 1 ใบที่จะทำลาย",list,{min:1,max:1,prefer:"enemy"});
    if(pk&&pk[0])await destroyFieldCard(pk[0],"แฮหัวตุ้น");
  }
}
function timedPow(u){return (u.tbuffs||[]).filter(b=>!b.src).reduce((s,b)=>s+b.v,0);}
/* ---- SD06: ค่ายบางระจัน ---- */
const hasCampText=i=>isAv(i)&&String(C(i).text||"").includes("ค่ายบางระจัน");
const isCampCard=k=>!!k&&(k.print==="SD06-018"||hasName(k,"ค่ายบางระจัน"));
const controlsCamp=p=>(G.players[p].cons||[]).some(isCampCard);
const campOwn=p=>(G.players[p].cons||[]).some(k=>k.print==="SD06-018");
const LIFE_FX=new Set(["SD06-022","SD06-023","SD06-024","SD08-022","SD09-023","SD09-024"]);
/* abilities that fire after a card leaves (คำสั่งเสีย) wait here until the current action is done */
async function runTriggers(){
  while(G&&G.trig&&G.trig.length&&!G.over){const t=G.trig.shift();if(t.kind==="lifeFlip")await xLifeFlipped(t.p);else if(t.kind==="lastwords")await lastWords(t.p);else if(t.kind==="sunjian")await sunjianLast(t.p);else if(t.kind==="SD09-006"){if(wanornHell(t.p).length>=4){log("คำสั่งเสีย วานรกินซาก: นรกมีวานร 4 ใบขึ้นไป — อัญเชิญ Token วานร","sys");await summonToken(t.p,1);}}
    else if(t.kind==="SD09-010")await caesarLast(t.p);
    else if(t.kind==="BT02-013"){const mags=fieldCards().filter(x=>C(x).type==="Magic");if(mags.length){const pk=await agents[t.p].pickCards("คำสั่งเสีย แมลงปอ เปื้อนรังสี: เลือก Magic บนสนามที่จะทำลาย",mags,{min:1,max:1,prefer:"enemy"});if(pk&&pk[0])await destroyFieldCard(pk[0],"แมลงปอ เปื้อนรังสี");}}
    else if(t.kind==="BT01-012"){const L=G.players[t.p].life,ups=L.filter(l=>l.up);if(ups.length&&crit(t.p))log("คำสั่งเสีย ลูกแม่ศรีนวล: อยู่ในสถานะสาหัส คว่ำ LIFE ไม่ได้","sys");else if(ups.length){const l=ups[0];l.up=false;log(`คำสั่งเสีย ลูกแม่ศรีนวล: คว่ำ LIFE "${C(l).name}" กลับ`,"sys");render();}}
    else if(t.kind==="BT01-013"){const P=G.players[t.p],pool=P.hell.filter(i=>isAv(i)&&hasSym(i,"สัตว์")&&(C(i).cost||0)<=4);
      if(pool.length){const pk=await agents[t.p].pickCards("คำสั่งเสีย พ่อบุญใหญ่: เลือก Avatar สัตว์ (Cost ไม่เกิน 4) จากนรกขึ้นมือ",pool,{min:1,max:1,prefer:"high"});const g=pk&&pk[0];if(g&&P.hell.includes(g)){P.hell.splice(P.hell.indexOf(g),1);P.hand.push({uid:g.uid,print:g.print});log(`พ่อบุญใหญ่: ${PN(t.p)}นำ ${C(g).name} ขึ้นมือ`,"sys");}}}
    else if(t.kind==="x")await xRunLast(t);
    else if(t.kind==="parasite"){log("คำสั่งเสีย รัททาทุย พาราไซท์: อัญเชิญรัททาทุย 1/1/1 จาก Deck","sys");await summonRat111(t.p,"deck");}}
}
async function caesarLast(p){
  const P=G.players[p],look=P.deck.slice(0,3),ok=look.filter(i=>isAv(i)&&isWanorn(i)&&(C(i).cost||0)<=4);
  log(`คำสั่งเสีย วานร ซีซ่าสลัด: สอดแนม ${look.length} ใบ`,p===AI?"ai":"me");
  await lookShow(p,`ซีซ่าสลัด: สอดแนม ${look.length} ใบ`,look);
  const pk=ok.length&&fieldRoom(p)?await agents[p].pickCards("ซีซ่าสลัด: เลือกวานร (Cost 4 หรือต่ำกว่า) ลงสนาม",ok,{min:0,max:1,prefer:"high",preselect:ok.length===1}):null;
  const got=pk&&pk[0];if(got&&P.deck.includes(got))await summonFree(p,got,"deck");
  const rest=look.filter(c=>c!==got&&P.deck.includes(c));
  const ord=rest.length>1?await agents[p].orderCards("ซีซ่าสลัด: เรียงการ์ดที่จะใส่ใต้ Deck",rest):rest;
  const fin=ord&&ord.length===rest.length?ord:rest;toBottom(p,fin);render();
  await lookShow(p,`${PN(p)}: ซีซ่าสลัด สอดแนม`,[...(got?[got]:[]),...fin],lkMarks(got,"ลงสนาม",fin,"ใต้ Deck",true));
}
async function sunjianLast(p){
  const P=G.players[p],cs=P.field.filter(isKhunphon);
  if(!cs.length){log("คำสั่งเสีย ซุนเกี๋ยน: ไม่มีขุนพลบนสนาม","sys");return;}
  const t=cs.length===1?cs[0]:await agents[p].pickUnit("คำสั่งเสีย ซุนเกี๋ยน: เลือกขุนพลฝ่ายเรา POWER +2",cs,{kind:"buff"});
  if(!t||!P.field.includes(t))return;
  const until=G.active===p?G.turnNo+1:G.turnNo+2;
  (t.tbuffs=t.tbuffs||[]).push({v:2,until});
  log(`คำสั่งเสีย ซุนเกี๋ยน: ${C(t).name} POWER +2 จนจบเทิร์นถัดไปของ${PN(opp(p))}`,p===AI?"ai":"me");render();await pulseFx(t.uid);
}
async function lastWords(p){
  const P=G.players[p],look=P.deck.slice(0,5),ok=look.filter(i=>hasCampText(i)&&i.print!=="SD06-006");
  log(`คำสั่งเสีย พ่อแท่น: ${PN(p)}สอดแนม ${look.length} ใบ`,p===AI?"ai":"me");
  await lookShow(p,`คำสั่งเสีย พ่อแท่น: สอดแนม ${look.length} ใบ`,look);
  const pk=ok.length?await agents[p].pickCards("คำสั่งเสีย พ่อแท่น: เลือก Avatar (มี ค่ายบางระจัน ในข้อความ) ขึ้นมือ",ok,{min:1,max:1,prefer:"high"}):null;
  const got=pk&&pk[0];
  if(got&&P.deck.includes(got)){P.deck.splice(P.deck.indexOf(got),1);P.hand.push(got);log(`${PN(p)}นำ ${C(got).name} ขึ้นมือ`,p===AI?"ai":"me");}
  else log("ไม่พบการ์ดที่เข้าเงื่อนไข","sys");
  shuffle(P.deck);render();save();
  await lookShow(p,`${PN(p)}: คำสั่งเสีย พ่อแท่น`,look,lkMarks(got,"ขึ้นมือ",look,"กลับเข้า Deck (สับ)"));
}
/* ---- SD05: บึงทมิฬ ---- */
const normName=i=>String(C(i).name).replace(/\s+/g," ");
const isPeople=u=>normName(u).includes("บึงทมิฬ People")||(u.print==="SD05-006"&&!!findUnit(u.uid));
const isFish=i=>hasSym(i,"ปลา")||i.print==="SD05-006";
const tappedCount=()=>allUnits().filter(u=>u.tapped).length;
const swampLand=()=>G.lands.some(l=>l.print==="SD05-014"||(typeof X_NAMES!=="undefined"&&(X_NAMES[l.print]||[]).includes("บึงทมิฬ")));
/* ชายจากอนาคต: the other player may cancel a Magic Card as it is used */
async function rishiUsed(by){
  for(const q of [0,1])for(const u of G.players[q].field.filter(x=>x.print==="BT02-016"&&!noAbil(x))){
    const t=await chooseField(q,allUnits(),"ฤษี โคบุตร: เลือก Avatar 1 ใบ POWER +1","buff");
    if(t&&findUnit(t.uid)){(t.perm=t.perm||[]).push({v:1,src:"ฤษี โคบุตร"});log(`ฤษี โคบุตร: ${C(t).name} POWER +1`,"sys");render();}
  }
}
async function richWindow(p,card,kind){
  if((kind==="สั่งใช้"||kind==="จุติ")&&await xAbilWindow(p,card,kind))return true;
  const o=opp(p),O=G.players[o];if(G.over||O.used.rich||!O.hand.length)return false;
  const rich=O.field.find(u=>u.print==="BT02-006"&&!noAbil(u));if(!rich)return false;
  if(!(await agents[o].askYes(card,`คนรวย: ${PN(p)}ใช้ ${C(card).name}`,"ให้การ์ดบนมือ 1 ใบกับอีกฝ่าย เพื่อยกเลิกความสามารถนี้ไหม? (เทิร์นนี้จะใช้ React ไม่ได้)",()=>keepValue(card,p)>=3.5||(C(card).cost||0)>=6,{yes:"ยกเลิก",no:"ปล่อยไป"})))return false;
  const g=await agents[o].pickHandCard("คนรวย: เลือกการ์ดบนมือที่จะให้อีกฝ่าย",O.hand.slice(),{});
  if(!g||!O.hand.includes(g))return false;
  takeFromHand(o,g.uid);G.players[p].hand.push(g);O.used.rich=true;O.noReact=G.turnNo;
  log(`คนรวย: ${PN(o)}ให้ ${C(g).name} กับ${PN(p)} — ยกเลิก ${C(card).name} (${kind})`,o===AI?"ai":"me");render();return true;
}
async function counterWindow(p,inst){
  const o=opp(p),O=G.players[o];if(G.over||O.used.React||O.noReact===G.turnNo)return false;
  const fm=O.hand.find(i=>i.print==="SD05-020");if(!fm)return false;
  const use=await agents[o].decideCounter(inst,p);
  if(!use||!O.hand.includes(fm)||O.used.React)return false;
  O.used.React=true;takeFromHand(o,fm.uid);
  log(`${PN(o)}ใช้ ชายจากอนาคต ยกเลิก ${C(inst).name}`,o===AI?"ai":"me");
  if(o===AI){render();await aiCastReveal(AI,fm,(PN(AI)+"ยกเลิก Magic!"));}
  await showCast(o,fm);finishCast(o);render();await sleep(300);
  return true;
}
/* คุณพยาบาล: tap it to protect another บึงทมิฬ People once, until the end of the opponent's next turn */
function nurseWhy(p,u){
  if(G.active!==p||G.phase!=="main")return "สั่งใช้ได้ใน Main Phase ของเรา";
  if(u.tapped)return "ต้องอยู่ในสภาพตื่น";
  if(u.nurseTurn===G.turnNo)return "ใช้ไปแล้วในเทิร์นนี้";
  if(!G.players[p].field.some(x=>x!==u&&isPeople(x)))return "ต้องมี บึงทมิฬ People ใบอื่นบนสนามฝ่ายเรา";
  return null;
}
async function nurse(p,uid,tUid){
  const P=G.players[p],u=P.field.find(x=>x.uid===uid);if(!u||u.print!=="SD05-005"||nurseWhy(p,u))return false;
  const ts=P.field.filter(x=>x!==u&&isPeople(x));
  const t=(tUid&&ts.find(x=>x.uid===tUid))||(ts.length===1?ts[0]:await agents[p].pickUnit("คุณพยาบาล: เลือก บึงทมิฬ People ที่จะคุ้มครอง",ts,{kind:"buff",cancellable:true}));
  if(!t||!P.field.includes(t)||u.tapped)return false;
  u.tapped=true;u.nurseTurn=G.turnNo;t.guardUntil=G.turnNo+1;
  log(`คุณพยาบาล คุ้มครอง ${C(t).name} — ไม่ถูกทำลาย 1 ครั้ง จนจบเทิร์นถัดไปของ${PN(opp(p))}`,p===AI?"ai":"me");
  render();await pulseFx(t.uid);save();return true;
}
/* ตรีศูล ไตรตัน: send it to Hell to fetch Land บึงทมิฬ from the deck (counts as using Land Magic) */
function tridentWhy(p,u){
  if(G.active!==p||G.phase!=="main")return "สั่งใช้ได้ใน Main Phase ของเรา";
  if(G.players[p].used.Land)return "ใช้ Land Magic ไปแล้วในเทิร์นนี้";
  if(!G.players[p].deck.some(i=>i.print==="SD05-014"))return "ไม่มี บึงทมิฬ ใน Deck";
  if(!u.mods.some(m=>m.print==="SD05-018"))return "ไม่ได้สวม ตรีศูล";
  return null;
}
async function trident(p,uid){
  const P=G.players[p],u=P.field.find(x=>x.uid===uid);if(!u||tridentWhy(p,u))return false;
  const m=u.mods.find(x=>x.print==="SD05-018");u.mods=u.mods.filter(x=>x!==m);toHell(p,m);
  const land=P.deck.find(i=>i.print==="SD05-014");P.deck.splice(P.deck.indexOf(land),1);shuffle(P.deck);
  P.used.Land=true;placeLand(p,land);
  log(`${PN(p)}ส่ง ตรีศูล ไตรตัน ลงนรก — วาง Land บึงทมิฬ จาก Deck`,p===AI?"ai":"me");
  if(p===AI)await reveal(land,{title:(PN(AI)+"วาง Land!"),owner:AI});
  render();save();return true;
}
/* ---- SD04: Tank Ranger — Avatars that ride ("สวมใส่") a รถถัง ---- */
const RIDERS=new Set(["SD04-001","SD04-002","SD04-003","SD06-008","BT02-010","BT02-028","BT03-014","BT08-021","BT04-030","BT05-041","BT06-032","KD03-002"]);
const isTank=u=>u.print==="SD04-005"||(isAv(u)&&String(C(u).name).includes("รถถัง"));
const isRanger=i=>String(C(i).name).includes("Tank Ranger");
const isKon=i=>hasSym(i,"คน");
const ridersOf=u=>(u.mods||[]).filter(m=>C(m).type==="Avatar");
function canBoard(tank,rider){if(rider.print==="SD06-008")return isAv(tank)&&tank.uid!==rider.uid;
  if(rider.print==="BT02-010"||rider.print==="BT03-014"||rider.print==="BT08-021")return isAv(tank)&&tank.uid!==rider.uid&&hasName(tank,"ไอดอล");
  if(rider.print==="BT06-032")return isAv(tank)&&hasName(tank,"เครื่องบิน Super Air");
  if(rider.print==="KD03-002")return isAv(tank)&&tank.uid!==rider.uid&&(hasName(tank,"ไอดอล")||hasName(tank,"บีมมิ"));
  return isTank(tank)&&((tank.print!=="SD04-004"&&tank.print!=="BT02-029")||!(tank.mods||[]).some(m=>C(m).name===C(rider).name));}
function boardTargets(p,unit){return G.players[p].field.filter(t=>t!==unit&&canBoard(t,unit));}
function attachRider(tank,card){tank.mods.push({uid:card.uid,print:card.print});}
// "สอดแนม": look at the top n cards of p's deck
function scoutTop(p,n){return G.players[p].deck.slice(0,n);}
function toBottom(p,cards){const D=G.players[p].deck;for(const c of cards){const k=D.indexOf(c);if(k>=0){D.splice(k,1);D.push(c);}}}
function healLife(p){
  if(lifeLocked()){log("โรงบาลรัฐ: LIFE เปลี่ยนเป็นสภาพคว่ำไม่ได้","sys");return null;}
  const ups=G.players[p].life.filter(l=>l.up);if(!ups.length)return null;
  const l=pick(ups);l.up=false;log(`คว่ำ LIFE "${C(l).name}" ของ${PN(p)}กลับคืน 1 ใบ`,"sys");return l;
}
/* a rider on the field climbs into a tank (เทิร์นละครั้ง สั่งใช้) */
async function board(p,uid,tankUid){
  const P=G.players[p],u=P.field.find(x=>x.uid===uid);
  if(!u||!RIDERS.has(u.print)||G.active!==p||(G.phase!=="main"&&G.phase!=="battle")||G.over)return false;
  if((u.print==="BT02-010"||u.print==="BT03-014"||u.print==="BT08-021"||u.print==="KD03-002")&&u.otTurn===G.turnNo)return false;
  if((u.print==="BT04-030"||u.print==="BT05-041"||u.print==="BT06-032")&&usedNow(u,"board"))return false;
  const ts=boardTargets(p,u);if(!ts.length)return false;
  const t=(tankUid&&ts.find(x=>x.uid===tankUid))||(ts.length===1?ts[0]:await agents[p].pickUnit(`${C(u).name}: เลือกรถถังที่จะขึ้น`,ts,{kind:"equip",cancellable:true}));
  if(!t||!P.field.includes(t)||!P.field.includes(u))return false;
  P.field=P.field.filter(x=>x!==u);for(const m of u.mods)toHell(p,m);
  attachRider(t,u);if(OTA_RIDE.has(u.print)){const m=t.mods[t.mods.length-1];if(m&&m.uid===u.uid)m.otTurn=G.turnNo;}
  log(`${C(u).name} ขึ้น ${C(t).name}`,p===AI?"ai":"me");render();await pulseFx(t.uid);save();return true;
}
/* ถาดหลุม: once per turn in its owner's Main Phase, a coin decides +2 or -2 */
async function flipTrays(p){
  for(const u of G.players[p].field)for(const m of u.mods)if(m.print==="SD04-019"&&m.flipTurn!==G.turnNo&&!G.over){
    m.flipTurn=G.turnNo;const heads=await rngCoin(p,"ถาดหลุม");
    m.trayTotal=(m.trayTotal||0)+(heads?2:-2);
    log(`ถาดหลุม ทอยเหรียญ: ออก${heads?"หัว":"ก้อย"} — ${C(u).name} POWER ${heads?"+2":"-2"} ถาวร (รวม ${m.trayTotal>0?"+":""}${m.trayTotal})`,"sys");
    render();await pulseFx(u.uid);
  }
}
/* เขาชนไก่ (Land): its owner taps a คน Avatar to scout 1 and keep it on top or put it under */
function landActWhy(p,print){
  print=print||"SD04-020";
  if(!G.lands.some(l=>l.print===print))return "ไม่มี Land นี้บนสนาม";
  if(G.active!==p||G.phase!=="main")return "สั่งใช้ได้ใน Main Phase ของเรา";
  if(G.players[p].used["land_"+print])return "ใช้ไปแล้วในเทิร์นนี้";
  if(print==="SD09-020")return G.players[p].field.some(isWanorn)?null:"ต้องมีวานรบนสนามให้เซ่นไหว้";
  if(print==="BT02-058")return !G.players[p].hand.some(i=>isAv(i)&&hasSym(i,"นรก"))?"ต้องมี Avatar นรก บนมือให้ทิ้ง":!fieldRoom(p)?"Avatar Zone เต็ม":!G.players[p].hell.some(i=>isAv(i)&&isNiray(i)&&(C(i).cost||0)<=4)?"ไม่มี นายนิรยบาล Cost 4 หรือต่ำกว่าในนรก":null;
  if(print==="BT02-060")return !G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!fieldRoom(p)?"Avatar Zone เต็ม":!G.players[opp(p)].field.some(u=>u.tapped&&(C(u).cost||0)<=3&&canTarget(u,p)&&prn(u)!=="SD07-001")?"ฝ่ายตรงข้ามไม่มี Avatar นอนที่ Cost ไม่เกิน 3":null;
  if(print==="BT01-050")return !G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!G.players[p].hell.some(i=>isAv(i)&&(C(i).cost||0)<=3)?"ไม่มี Avatar Cost 3 หรือต่ำกว่าในนรก":null;
  if(print==="SD05-014"){
    if(!G.players[p].field.some(u=>!u.tapped))return "ต้องมี Avatar ที่ตื่นอยู่";
    if(!G.players[p].deck.length)return "Deck หมด";
    return null;
  }
  if(!G.players[p].field.some(u=>isKon(u)&&!u.tapped))return "ต้องมี Avatar คน ที่ตื่นอยู่";
  if(!G.players[p].deck.length)return "Deck หมด";
  return null;
}
async function landAct(p,print){
  print=print||"SD04-020";
  if(landActWhy(p,print))return false;
  if(print==="BT02-058"){
    const P=G.players[p],d=await agents[p].pickHandCard("ประตูนรก: เลือก Avatar นรก บนมือที่จะทิ้ง",P.hand.filter(i=>isAv(i)&&hasSym(i,"นรก")),{cancellable:true});
    if(!d||!P.hand.includes(d))return false;
    const pool=P.hell.filter(i=>isAv(i)&&isNiray(i)&&(C(i).cost||0)<=4);
    const pk=await agents[p].pickCards("ประตูนรก: เลือก นายนิรยบาล (Cost ไม่เกิน 4) จากนรก ลงสนาม",pool,{min:1,max:1,prefer:"high"});
    if(!pk||!pk[0])return false;P.used["land_BT02-058"]=true;takeFromHand(p,d.uid);toHell(p,d);await summonFree(p,pk[0],"hell");render();save();return true;
  }
  if(print==="BT02-060"){
    const P=G.players[p],O2=G.players[opp(p)],cs=O2.field.filter(u=>u.tapped&&(C(u).cost||0)<=3&&canTarget(u,p)&&prn(u)!=="SD07-001");
    const t=cs.length===1?cs[0]:await agents[p].pickUnit("แอสการ์ด: เลือก Avatar นอนของฝ่ายตรงข้าม (Cost ไม่เกิน 3)",cs,{kind:"debuff",cancellable:true});
    if(!t||!O2.field.includes(t))return false;
    const d=await agents[p].pickHandCard("แอสการ์ด: เลือกการ์ดที่จะทิ้ง",P.hand.slice(),{cancellable:true});if(!d||!P.hand.includes(d))return false;
    P.used["land_BT02-060"]=true;takeFromHand(p,d.uid);toHell(p,d);O2.field=O2.field.filter(x=>x!==t);t.borrowed=opp(p);t.tapped=true;P.field.push(t);
    log(`${PN(p)}ใช้ แอสการ์ด: ควบคุม ${C(t).name} จนจบเทิร์น`,p===AI?"ai":"me");render();save();return true;
  }
  if(print==="BT01-050"){
    const P=G.players[p],pool=P.hell.filter(i=>isAv(i)&&(C(i).cost||0)<=3);
    const pk=await agents[p].pickCards("โรงบาล: เลือก Avatar (Cost ไม่เกิน 3) จากนรกขึ้นมือ",pool,{min:1,max:1,prefer:"high",cancellable:true});
    const got=pk&&pk[0];if(!got||!P.hell.includes(got))return false;
    const d=await agents[p].pickHandCard("โรงบาล: เลือกการ์ดบนมือ 1 ใบที่จะทิ้ง",P.hand.slice(),{cancellable:true});
    if(!d||!P.hand.includes(d))return false;
    P.used["land_BT01-050"]=true;takeFromHand(p,d.uid);toHell(p,d);
    P.hell.splice(P.hell.indexOf(got),1);P.hand.push({uid:got.uid,print:got.print});P.noSummon={name:C(got).name,turn:G.turnNo};
    log(`${PN(p)}ใช้ โรงบาล: ทิ้ง ${C(d).name} นำ ${C(got).name} ขึ้นมือ (ชื่อนี้อัญเชิญไม่ได้ในเทิร์นนี้)`,p===AI?"ai":"me");render();save();return true;
  }
  if(print==="SD09-020"){
    const P=G.players[p],cs=P.field.filter(isWanorn);
    const u=cs.length===1?cs[0]:await agents[p].pickUnit("ป่าแห่งเมืองขีดขิน: เลือกวานรที่จะเซ่นไหว้",cs,{kind:"sacrifice",cancellable:true});
    if(!u||!P.field.includes(u))return false;
    P.used["land_SD09-020"]=true;sacrifice(p,u);log(`${PN(p)}ใช้ ป่าแห่งเมืองขีดขิน: เซ่นไหว้ ${C(u).name} · จั่ว 1 ใบ`,p===AI?"ai":"me");render();
    await drawCards(p,1,"ป่าแห่งเมืองขีดขิน");render();save();return true;
  }
  if(print==="SD05-014"){
    const P=G.players[p],cs=P.field.filter(u=>!u.tapped);
    const u=await agents[p].pickUnit("บึงทมิฬ: เลือก Avatar ฝ่ายเราที่จะเปลี่ยนเป็นสภาพนอน",cs,{kind:"tap",cancellable:true});
    if(!u||!P.field.includes(u)||u.tapped)return false;
    P.used["land_SD05-014"]=true;u.tapped=true;render();
    log(`${PN(p)}ใช้ บึงทมิฬ: ${C(u).name} นอน · จั่ว 1 ใบ`,p===AI?"ai":"me");
    {const h0=P.hand.slice();await drawCards(p,1,"บึงทมิฬ");await swampDrawn(p,P.hand.filter(i=>!h0.includes(i)));}render();save();return true;
  }
  const P=G.players[p],ag=agents[p],cs=P.field.filter(u=>isKon(u)&&!u.tapped);
  const u=await ag.pickUnit("เขาชนไก่: เลือก Avatar คน ฝ่ายเราที่จะเปลี่ยนเป็นสภาพนอน",cs,{kind:"tap",cancellable:true});
  if(!u||!P.field.includes(u)||u.tapped)return false;
  P.used["land_SD04-020"]=true;u.tapped=true;render();
  const top=P.deck[0];
  const keep=await ag.askYes(top,"เขาชนไก่: สอดแนม 1 ใบ","เก็บการ์ดนี้ไว้บนสุดของ Deck ไหม? (ไม่ = ใส่ใต้ Deck)",()=>keepValue(top,p)>=3,{yes:"บนสุด",no:"ใต้ Deck"});
  if(!keep)toBottom(p,[top]);
  await lookShow(p,`${PN(p)}: เขาชนไก่ สอดแนม 1 ใบ`,[top],{[top.uid]:keep?"เก็บไว้บนสุด":"ใส่ใต้ Deck"});
  log(`${PN(p)}ใช้ เขาชนไก่: ${C(u).name} นอน · สอดแนมแล้ว${keep?"เก็บไว้บนสุด":"ใส่ใต้ Deck"}`,p===AI?"ai":"me");
  render();save();return true;
}
/* ---- SD03: นายนิรยบาล / ธรณีสูบ ---- */
const isNiray=i=>String(C(i).name).startsWith("นายนิรยบาล")||hasName(i,"นายนิรยบาล");
const isHellSym=i=>hasSym(i,"นรก");
function nirayNames(p){return new Set(G.players[p].hell.filter(i=>isAv(i)&&isNiray(i)).map(i=>C(i).name)).size;}
function fieldRoom(p,inst){const F=G.players[p].field,cap=avCap(p,inst);return F.filter(u=>C(u).type!=="Token").length<cap&&F.length<Math.max(6,cap);}
function jimCands(p,unit){return G.players[p].hand.filter(i=>isAv(i)&&isHellSym(i)&&(C(i).cost||0)>=(C(unit).cost||0));}
/* put a card from Hell straight onto the Avatar Zone (not a paid summon: no จุติ) */
async function summonFree(p,inst,from,opt){
  const P=G.players[p];if(!fieldRoom(p)||G.over)return false;
  const Z=from==="deck"?P.deck:from==="hand"?P.hand:from==="dark"?(P.dark=P.dark||[]):P.hell;
  const k=Z.findIndex(x=>x.uid===inst.uid);if(k<0)return false;Z.splice(k,1);
  if((from==="hell"||!from)&&noHellSummon()){Z.splice(k,0,inst);log("อัญเชิญจากนรกไม่ได้ (เจนนี่ อย่าบู้บี้เลขา)","sys");return false;}
  const unit={uid:inst.uid,print:inst.print,tapped:!!(opt&&opt.tapped),mods:[],buffs:[]};unit.from=from||"hell";if(opt&&opt.by)unit.by=opt.by;P.field.push(unit);
  log(`${PN(p)}อัญเชิญ ${C(unit).name}${unit.tapped?" (สภาพนอน)":""} จาก${from==="deck"?"Deck":from==="hand"?"มือ (ฟรี)":"นรก"}`,p===AI?"ai":"me");render();await sleep(420);
  const o=opp(p),ev={kind:"summon",unit,by:p},can=reactOptions(o,ev).length>0;
  if(p===AI&&!can&&!G.over)await reveal(unit,{title:from==="deck"?(PN(AI)+"อัญเชิญจาก Deck!"):from==="hand"?(PN(AI)+"อัญเชิญจากมือ!"):(PN(AI)+"อัญเชิญจากนรก!"),owner:AI,unit:true});
  if(can)await reactWindow(o,ev);
  await checkLink(p);
  await xSummoned(p,unit,{from:from||"hell",by:opt&&opt.by});
  render();save();return true;
}
/* ธรณีสูบ: the top n cards of p's deck go to Hell, then cards that care about it may act */
async function mill(p,n,src){
  const P=G.players[p];if(G.over)return [];
  if(src&&CARDS[src]&&CARDS[src].type==="Avatar"&&G.players[opp(p)].field.some(x=>x.print==="BT08-032"&&overdose(x))){log("ธรณีสูบไม่ได้ (Overdose)","sys");return [];}
  P.milledTurn=G.turnNo;
  const fat=src==="SD03-004"?0:P.field.filter(u=>u.print==="SD03-004"&&!noAbil(u)).length;
  if(fat){n+=2*fat;log(`นายนิรยบาล อ้วน ×${fat}: ธรณีสูบเพิ่ม ${2*fat} ใบ`,"sys");}
  const got=[];
  for(let k=0;k<n&&P.deck.length;k++){const c=P.deck.shift();got.push(c);render();await sleep(170);}
  log(`ธรณีสูบ ${got.length} ใบของ${PN(p)}: ${got.map(c=>C(c).name).join(", ")||"-"}`,"sys");
  if(got.length)await zpShow("hell",`ธรณีสูบ ${got.length} ใบของ${PN(p)}`,got,"ตกนรกทั้งหมด");
  for(const c of got)P.hell.push({uid:c.uid,print:c.print});render();
  checkDeckOut();if(G.over)return got;
  const __tail=async()=>{for(const c of got){
    const h=P.hell.find(x=>x.uid===c.uid);if(!h||G.over)continue;
    if(XC[c.print]&&XC[c.print].milled&&await XC[c.print].milled(p,h,src))continue;
    if(c.print==="BT01-018"){P.hell.splice(P.hell.indexOf(h),1);P.deck.push({uid:h.uid,print:h.print});shuffle(P.deck);log("นีโม่ ถูกธรณีสูบ — กลับเข้า Deck แล้วสับ","sys");continue;}
    if(c.print==="BT01-015"){log("นายนิรยบาล เต๋า ถูกธรณีสูบ — ทั้งสองฝ่ายธรณีสูบ 2 ใบ","sys");await mill(p,2,"BT01-015");if(!G.over)await mill(opp(p),2,"BT01-015");continue;}
    if(c.print==="SD03-003"&&fieldRoom(p)){
      if(await agents[p].askYes(h,"นายนิรยบาล แว่น ถูกธรณีสูบ!","อัญเชิญ แว่น จากนรกลงสนามไหม?",()=>true))await summonFree(p,h);
    }else if(c.print==="SD03-018"&&!P.used.Modification&&P.field.some(isHellSym)){
      if(await agents[p].askYes(h,"หอกแหลมแทงทุกวัน ถูกธรณีสูบ!","ใช้หอกจากนรก สวมให้ Avatar นรก ฝ่ายเราไหม?",()=>true)){
        const t=await agents[p].pickUnit("หอกแหลมแทงทุกวัน: เลือก Avatar นรก ฝ่ายเราที่จะสวมใส่",P.field.filter(isHellSym),{kind:"equip"});
        const k=P.hell.indexOf(h);
        if(t&&P.field.includes(t)&&k>=0&&!P.used.Modification){P.hell.splice(k,1);P.used.Modification=true;t.mods.push({uid:h.uid,print:h.print});
          log(`${PN(p)}ใช้ หอกแหลมแทงทุกวัน จากนรก ให้ ${C(t).name} (POWER +1)`,p===AI?"ai":"me");render();await pulseFx(t.uid);}
      }
    }
  }
  if(got.length&&!G.over)for(const l of G.lands.filter(x=>x.print==="BT08-063")){const t=await pickOwn(l.owner,null,"บิฟร็อสต์: เลือก Avatar ที่จะได้รับ สามัคคี");if(t)grantKW(t,"สามัคคี",G.turnNo);}
  render();};if(MILL_DEFER.d>0)MILL_DEFER.q.push(__tail);else await __tail();return got;
}
/* ---- SD02: กุ่ย ฮอล นาย ---- */
const TRIO=["กุ่ย","ฮอล","นาย"];
const isTrio=i=>TRIO.some(n=>trioIs(i,n));
function trioPool(p){const P=G.players[p];return [...P.hand.filter(i=>isAv(i)&&isTrio(i)),...P.field.filter(isTrio)];}
// one of each name for ระเบิด Very Fat Man: hand copies first, then tapped units, then the weakest untapped
function bombSet(p){
  const P=G.players[p],out=[];
  for(const n of TRIO){
    const h=P.hand.find(i=>isAv(i)&&trioIs(i,n));
    const f=P.field.filter(u=>trioIs(u,n)).sort((a,b)=>(b.tapped-a.tapped)||power(a,p)-power(b,p))[0];
    const x=h||f;if(!x)return null;out.push(x);
  }
  return out;
}
// send a card from hand or field to Hell as a cost (not "destroyed")
function sacrifice(p,x){
  const P=G.players[p];
  if(P.hand.includes(x)){takeFromHand(p,x.uid);toHell(p,x);return;}
  if(P.field.includes(x)){P.field=P.field.filter(u=>u!==x);for(const m of x.mods||[])toHell(p,m);if(C(x).type!=="Token")toHell(p,{uid:x.uid,print:x.print});}
}
function bounceUnit(uid){
  const f=findUnit(uid);if(!f)return null;
  const P=G.players[f.p];P.field=P.field.filter(x=>x.uid!==uid);
  for(const m of f.u.mods)toHell(f.p,m);
  if(C(f.u).type==="Token"){log(`${C(f.u).name} (Token) ออกจากเกม`,"sys");return f;}
  P.hand.push({uid:f.u.uid,print:f.u.print});
  log(`${C(f.u).name} กลับขึ้นมือ${PN(f.p)}`,"sys");return f;
}
function reactWhy(p,inst){
  const pr=inst.print,P=G.players[p],O=G.players[opp(p)];
  if(P.used.React)return "ใช้ React Magic ไปแล้วในเทิร์นนี้";
  if(pr==="SD02-016"){if(!bombSet(p))return "ต้องมี กุ่ย ฮอล นาย ครบอย่างละ 1 ใบ (บนมือหรือบนสนามเรา)";if(!O.field.length)return "ฝ่ายตรงข้ามไม่มี Avatar";return null;}
  if(pr==="SD02-019"){const pool=trioPool(p);if(!pool.length)return "ต้องมี กุ่ย ฮอล หรือ นาย บนมือหรือบนสนามเรา";if(!allUnits().some(u=>!(pool.length===1&&pool[0]===u)))return "ไม่มี Avatar บนสนามให้นำกลับขึ้นมือ";return null;}
  return "ใช้ได้ตอนฝ่ายตรงข้ามอัญเชิญ Avatar เท่านั้น (ระบบจะถามเอง)";
}
/* React cards p may answer an event with: {kind:"summon",unit} | {kind:"attack",attacker,target} */
function reactOptions(p,ev){
  const P=G.players[p];if(G.over||P.used.React||P.noReact===G.turnNo)return [];
  return P.hand.filter(i=>(C(i).subtype==="React"||XR[i.print])&&(XR[i.print]?!!XR[i.print].when(p,ev,i):i.print==="SD01-017"?ev.kind==="summon":i.print==="SD03-020"?ev.kind==="summon"&&jimCands(p,ev.unit).length>0:
    i.print==="SD06-014"?ev.kind==="attack"&&ev.by!==p:
    i.print==="SD07-016"?ev.kind==="attack"&&ev.by!==p&&P.field.some(u=>u.uid===ev.target):
    i.print==="SD09-016"?ev.kind==="attack"&&ev.by!==p&&P.field.some(isWanorn):
    i.print==="BT02-049"?ev.kind==="attack"&&ev.by!==p:
    i.print==="BT02-052"?ev.kind==="attack"&&ev.by!==p&&P.field.some(u=>u.uid===ev.target):
    i.print==="BT02-053"?ev.kind==="attack"&&ev.by!==p&&P.field.some(u=>u.uid===ev.target)&&P.field.some(u=>u.uid!==ev.target):
    i.print==="BT02-050"?ev.kind==="summon"&&P.field.length>0&&P.hand.some(h=>isAv(h)&&h.uid!==i.uid):
    i.print==="BT02-051"?false:
    i.print==="BT01-039"?ev.kind==="attack"&&ev.by!==p&&!!findUnit(ev.attacker.uid):
    i.print==="BT01-042"?false:
    i.print==="SD09-017"?ev.kind==="attack"&&ev.by!==p&&P.field.some(u=>u.uid===ev.target&&isWanorn(u))&&P.field.some(u=>u.uid!==ev.target&&isWanorn(u)):
    i.print==="SD07-017"?false:
    i.print==="SD06-015"?ev.kind==="summon"&&ev.by!==p&&P.field.some(hasCampText)&&G.players[opp(p)].field.length>0:
    i.print==="SD04-017"?ev.kind==="attack"&&ev.by!==p&&P.field.some(isTank):
    i.print==="SD05-016"?ev.kind==="attack"&&ev.by!==p&&P.field.some(u=>u.uid===ev.target&&isPeople(u)):
    i.print==="SD05-020"?false:
    i.print==="SD04-018"?ev.kind==="attack"&&ev.by!==p&&P.field.some(u=>u.uid===ev.target&&isTank(u)):SD01_IMPL.has(i.print)&&!reactWhy(p,i)));
}
async function useReact(p,inst,ev){
  const P=G.players[p],o=opp(p),O=G.players[o],cls=p===AI?"ai":"me",ag=agents[p],c=C(inst);
  if(!P.hand.includes(inst)||P.used.React)return false;
  if(ev&&(await reactChain(p,inst)||(typeof b11SirCancel==="function"&&await b11SirCancel(p,inst,"React")))){P.used.React=true;takeFromHand(p,inst.uid);toHell(p,inst);log(`${C(inst).name} ถูกยกเลิก`,"sys");render();return true;}
  if(inst.print==="SD01-017"){
    P.used.React=true;takeFromHand(p,inst.uid);
    log(`${PN(p)}ใช้ อุบัติเหตุ!!! ตอบโต้`,cls);
    if(p===AI){render();await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));}
    await showCast(p,inst);await hitFx([ev.unit.uid]);
    await destroyUnits([ev.unit.uid],"อุบัติเหตุ!!!");finishCast(p);await sleep(350);return true;
  }
  if(XR[inst.print])return await xReact(p,inst,ev);
  if(inst.print==="BT02-049"){
    P.used.React=true;takeFromHand(p,inst.uid);render();if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));await showCast(p,inst);
    log(`${PN(p)}ใช้ กระแสสิริมงคล: จั่ว ${ev.count} ใบ`,cls);await drawCards(p,ev.count,"กระแสสิริมงคล");finishCast(p);return true;
  }
  if(inst.print==="BT02-052"){
    const ts=O.field.filter(u=>canTarget(u,p));if(!ts.length)return false;
    const t=ts.includes(ev.attacker)&&!isHum(p)?ev.attacker:await chooseField(p,ts,"เอากล้วยมานี่ย์: เลือก Avatar ฝ่ายตรงข้าม POWER -2");if(!t)return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));await showCast(p,inst);
    t.buffs.push({v:-2,src:"เอากล้วยมานี่ย์"});log(`${PN(p)}ใช้ เอากล้วยมานี่ย์: ${C(t).name} POWER -2`,cls);finishCast(p);render();await pulseFx(t.uid);return true;
  }
  if(inst.print==="BT02-053"){
    const tg=P.field.find(u=>u.uid===ev.target),cs=P.field.filter(u=>u!==tg);if(!tg||!cs.length)return false;
    const v=await chooseField(p,cs,"ฟ้องครู: เลือก Avatar ที่จะให้ POWER","buff");if(!v)return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));await showCast(p,inst);
    const add=power(v,p);tg.buffs.push({v:add,src:"ฟ้องครู ("+C(v).name+")",fight:true});log(`${PN(p)}ใช้ ฟ้องครู: ${C(tg).name} POWER +${add}`,cls);finishCast(p);render();await pulseFx(tg.uid);return true;
  }
  if(inst.print==="BT02-050"){
    const pk=await ag.pickCards("เคี้ยวเพื่อนเธอซะ: เลือก Avatar ฝ่ายเราที่จะเซ่นไหว้ (กี่ใบก็ได้)",P.field.slice(),{min:1,max:P.field.length,prefer:"low",cancellable:true});
    if(!pk||!pk.length||!P.hand.includes(inst))return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));await showCast(p,inst);
    let gem=pk.reduce((s2,x)=>s2+(C(x).gem||0),0);for(const x of pk)sacrifice(p,x);log(`${PN(p)}ใช้ เคี้ยวเพื่อนเธอซะ เซ่นไหว้ ${pk.length} ใบ (GEM รวม ${gem})`,cls);render();
    while(gem>0&&fieldRoom(p)&&!G.over){const pool=P.hand.filter(h=>isAv(h)&&(C(h).cost||0)<=gem&&h.print!=="SD03-003");if(!pool.length)break;
      const c2=await ag.pickCards(`เคี้ยวเพื่อนเธอซะ: อัญเชิญ Avatar จากมือ (Cost รวมเหลือ ${gem})`,pool,{min:0,max:1,prefer:"high"});const g=c2&&c2[0];if(!g)break;gem-=(C(g).cost||0);await summonFree(p,g,"hand");}
    finishCast(p);render();return true;
  }
  if(inst.print==="BT01-039"){
    if(!findUnit(ev.attacker.uid))return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));
    await showCast(p,inst);await hitFx([ev.attacker.uid]);sendToHellFrom(ev.attacker.uid,"เจ้ากล้าดียังไง");ev.cancelled=true;
    log(`${PN(p)}ใช้ เจ้ากล้าดียังไง`,cls);finishCast(p);render();return true;
  }
  if(inst.print==="SD09-016"){
    const cs=P.field.filter(isWanorn);if(!cs.length)return false;
    const t=cs.length===1?cs[0]:await ag.pickUnit("ชีวิตเหนือหน้าที่: เลือกวานรฝ่ายเราที่จะไปไว้บนสุดของ Deck",cs,{kind:"sacrifice",cancellable:true});
    if(!t||!P.field.includes(t)||!P.hand.includes(inst))return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));
    await showCast(p,inst);
    P.field=P.field.filter(u=>u!==t);for(const m of t.mods)toHell(p,m);
    if(C(t).type!=="Token")P.deck.unshift({uid:t.uid,print:t.print});
    ev.cancelled=true;log(`${PN(p)}ใช้ ชีวิตเหนือหน้าที่: ${C(t).name} ไปบนสุดของ Deck — ยกเลิกการโจมตี`,cls);
    finishCast(p);render();return true;
  }
  if(inst.print==="SD09-017"){
    const t=P.field.find(u=>u.uid===ev.target),cs=P.field.filter(u=>u!==t&&isWanorn(u));if(!t||!cs.length)return false;
    const v=cs.length===1?cs[0]:await ag.pickUnit("วานรร้อนรัก: เลือกวานรที่จะเซ่นไหว้",cs,{kind:"sacrifice",cancellable:true});
    if(!v||!P.field.includes(v)||!P.hand.includes(inst))return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));
    await showCast(p,inst);sacrifice(p,v);t.buffs.push({v:2,src:"วานรร้อนรัก"});
    log(`${PN(p)}ใช้ วานรร้อนรัก: เซ่นไหว้ ${C(v).name} — ${C(t).name} POWER +2`,cls);finishCast(p);render();await pulseFx(t.uid);return true;
  }
  if(inst.print==="SD07-016"){
    const t=P.field.find(u=>u.uid===ev.target);if(!t)return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));
    await showCast(p,inst);await bounceAsk(t.uid);log(`${PN(p)}ใช้ หนีคือยอดกลยุทธ์`,cls);finishCast(p);render();return true;
  }
  if(inst.print==="SD06-014"){
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));
    await showCast(p,inst);
    const n=1+P.field.length+P.field.reduce((s,u)=>s+u.mods.length,0)+(P.cons||[]).length+G.lands.filter(l=>l.owner===p).length+P.hand.length;
    if(findUnit(ev.attacker.uid)&&n){(ev.attacker.perm=ev.attacker.perm||[]).push({v:-2*n,src:"ไปเลยมอนตี้"});log(`ไปเลยมอนตี้: ${C(ev.attacker).name} POWER -${2*n} ถาวร (การ์ดฝั่ง${PN(p)} ${n} ใบ)`,cls);render();await pulseFx(ev.attacker.uid);}
    finishCast(p);render();return true;
  }
  if(inst.print==="SD06-015"){
    const mine=P.field.filter(hasCampText),theirs=O.field.filter(u=>canTarget(u,p));if(!mine.length||!theirs.length)return false;
    const a1=mine.length===1?mine[0]:await ag.pickUnit("ปืนใหญ่ไทยประดิษฐ์: เลือก Avatar ฝ่ายเรา (มี ค่ายบางระจัน) ที่จะทำลาย",mine,{kind:"sacrifice",cancellable:true});
    if(!a1)return false;
    const b1=theirs.length===1?theirs[0]:await ag.pickUnit("ปืนใหญ่ไทยประดิษฐ์: เลือก Avatar ฝ่ายตรงข้ามที่จะทำลาย",theirs,{kind:"debuff",cancellable:true});
    if(!b1||!P.hand.includes(inst)||!findUnit(a1.uid)||!findUnit(b1.uid))return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));
    await showCast(p,inst);await hitFx([a1.uid,b1.uid]);
    log(`${PN(p)}ใช้ ปืนใหญ่ไทยประดิษฐ์`,cls);await destroyUnits([a1.uid,b1.uid],"ปืนใหญ่ไทยประดิษฐ์");
    finishCast(p);render();return true;
  }
  if(inst.print==="SD05-016"){
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));
    await showCast(p,inst);
    ev.cancelled=true;
    for(const u of allUnits())if(u!==ev.attacker)u.tapped=!u.tapped;
    log(`${PN(p)}ใช้ น้ำวนชักโครก: ยกเลิกการโจมตี และสลับสภาพ Avatar ทุกใบ (ยกเว้นผู้โจมตี)`,cls);
    finishCast(p);render();await sleep(350);return true;
  }
  if(inst.print==="SD04-017"){
    const tanks=P.field.filter(isTank);if(!tanks.length)return false;
    const t=tanks.length===1?tanks[0]:await ag.pickUnit("เพื่อชาติ: เลือกรถถังฝ่ายเราที่จะทำลาย",tanks,{kind:"sacrifice",cancellable:true});
    if(!t||!P.field.includes(t)||!P.hand.includes(inst))return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));
    await showCast(p,inst);
    await hitFx([t.uid]);destroyUnit(t.uid,"เพื่อชาติ",true);render();await sleep(250);
    const victims=O.field.map(u=>u.uid);await hitFx(victims);
    await destroyUnits(victims,"เพื่อชาติ");
    finishCast(p);render();await sleep(300);return true;
  }
  if(inst.print==="SD04-018"){
    const tank=P.field.find(u=>u.uid===ev.target&&isTank(u));if(!tank)return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));
    await showCast(p,inst);
    const look=scoutTop(p,5),ok=look.filter(i=>isAv(i)&&isKon(i)&&isRanger(i)&&canBoard(tank,i));
    log(`${PN(p)}ใช้ ขึ้นมาเร็ว ไอ้ลูกลิง !! สอดแนม ${look.length} ใบ`,cls);
    await lookShow(p,`ขึ้นมาเร็ว ไอ้ลูกลิง !!: สอดแนม ${look.length} ใบ`,look);
    const pk=ok.length?await ag.pickCards("ขึ้นมาเร็ว ไอ้ลูกลิง !!: เลือก Tank Ranger สวมให้รถถัง",ok,{min:1,max:1,prefer:"high"}):null;
    const got=pk&&pk[0];
    if(got&&P.deck.includes(got)){P.deck.splice(P.deck.indexOf(got),1);attachRider(tank,got);log(`${C(got).name} ขึ้น ${C(tank).name}`,cls);render();await pulseFx(tank.uid);}
    toBottom(p,look.filter(c=>c!==got));
    await lookShow(p,`${PN(p)}: ขึ้นมาเร็ว ไอ้ลูกลิง !!`,look,lkMarks(got,"สวมให้รถถัง",look.filter(c=>c!==got),"ใต้ Deck",true));
    if(got&&findUnit(ev.attacker.uid)){await hitFx([ev.attacker.uid]);await destroyUnits([ev.attacker.uid],"ขึ้นมาเร็ว ไอ้ลูกลิง !!");}
    else if(!got)log("ไม่พบ Tank Ranger ที่สวมใส่ได้","sys");
    finishCast(p);render();await sleep(300);return true;
  }
  if(inst.print==="SD03-020"){
    const cands=jimCands(p,ev.unit);if(!cands.length||!findUnit(ev.unit.uid))return false;
    const d=cands.length===1?cands[0]:await ag.pickHandCard("จิ้มมันเลย จิ้ม!: เลือก Avatar นรก บนมือที่จะทิ้ง",cands,{cancellable:true});
    if(!d||!P.hand.includes(d)||!P.hand.includes(inst))return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,(PN(AI)+"ตอบโต้!"));
    await showCast(p,inst);
    takeFromHand(p,d.uid);toHell(p,d);log(`${PN(p)}ใช้ จิ้มมันเลย จิ้ม! ทิ้ง ${C(d).name}`,cls);render();await sleep(250);
    await mill(p,2,"SD03-020");if(G.over)return true;
    if(findUnit(ev.unit.uid)){await hitFx([ev.unit.uid]);await destroyUnits([ev.unit.uid],"จิ้มมันเลย จิ้ม!");}
    finishCast(p);render();await sleep(300);return true;
  }
  if(inst.print==="SD02-016"){
    if(!bombSet(p)||!O.field.length)return false;
    const set=[];
    for(const n of TRIO){
      const cands=[...P.hand.filter(i=>isAv(i)&&trioIs(i,n)),...P.field.filter(u=>trioIs(u,n))].filter(x=>!set.includes(x));
      const pk=cands.length===1?cands:await ag.pickCards(`ระเบิดVery Fat Man: เลือก ${n} ที่จะส่งลงนรก (จากมือหรือบนสนาม)`,cands,{min:1,max:1,prefer:"low"});
      if(!pk||!pk[0])return false;set.push(pk[0]);
    }
    if(!P.hand.includes(inst))return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,ev?(PN(AI)+"ตอบโต้!"):(PN(AI)+"ใช้ Magic!"));
    await showCast(p,inst);
    for(const x of set)sacrifice(p,x);
    log(`${PN(p)}ใช้ ระเบิดVery Fat Man ส่ง ${set.map(x=>C(x).name).join(", ")} ลงนรก`,cls);
    render();await sleep(300);
    const victims=O.field.map(u=>u.uid);await hitFx(victims);
    await destroyUnits(victims,"ระเบิดVery Fat Man");
    finishCast(p);render();await sleep(350);return true;
  }
  if(inst.print==="SD02-019"){
    const pool=trioPool(p);if(!pool.length)return false;
    const sac=pool.length===1?pool[0]:await ag.pickCards("สละเพื่อนเพื่อช่วยเพื่อน: เลือก กุ่ย / ฮอล / นาย ที่จะส่งลงนรก",pool,{min:1,max:1,prefer:"low",cancellable:true}).then(r=>r&&r[0]);
    if(!sac||!P.hand.includes(inst))return false;
    const targets=allUnits().filter(u=>u!==sac&&canTarget(u,p));if(!targets.length)return false;
    const t=await ag.pickUnit("สละเพื่อนเพื่อช่วยเพื่อน: เลือก Avatar ที่จะนำกลับขึ้นมือ",targets,{kind:"bounce",ev});
    if(!t||!findUnit(t.uid)||!P.hand.includes(inst))return false;
    P.used.React=true;takeFromHand(p,inst.uid);render();
    if(p===AI)await aiCastReveal(AI,inst,ev?(PN(AI)+"ตอบโต้!"):(PN(AI)+"ใช้ Magic!"));
    await showCast(p,inst);
    sacrifice(p,sac);log(`${PN(p)}ใช้ สละเพื่อนเพื่อช่วยเพื่อน ส่ง ${C(sac).name} ลงนรก`,cls);render();await sleep(250);
    await pulseFx(t.uid);await bounceAsk(t.uid);
    finishCast(p);render();await sleep(300);return true;
  }
  return false;
}
/* an attack is declared: the defender always confirms (so passing gives nothing away) or answers with React */
async function attackWindow(p,a,target){
  const o=opp(p),ev={kind:"attack",attacker:a,target,by:p,count:1+a.buffs.filter(b=>b.fight&&/^(สามัคคี|แทงหลัง)/.test(b.src)).length};
  const opts=reactOptions(o,ev);
  const pick=await agents[o].onAttacked(ev,opts);
  if(pick&&opts.includes(pick)&&!G.over)await useReact(o,pick,ev);
  return ev;
}
const RETICLE_SVG='<svg viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke="#ff2a1a" stroke-width="5"><circle cx="50" cy="50" r="38"/><circle cx="50" cy="50" r="20" stroke-width="4"/></g><g stroke="#ff2a1a" stroke-width="6" stroke-linecap="round"><path d="M50 2v18M50 80v18M2 50h18M80 50h18"/></g><circle cx="50" cy="50" r="5" fill="#ff2a1a"/></svg>';
/* big "attack!" screen: attacker vs target with a target reticle; returns {done,close} */
function attackPopup(ev,o){
  o=o||{};
  const el=$("reveal"),a=ev.attacker,p=ev.by,d=opp(p),tg=ev.target;
  const fu=tg!=="life"&&findUnit(tg),fc=tg!=="life"&&findCons(tg);
  const tu=fu?fu.u:fc?fc.k:null;
  const pa=power(a,p),pt=fu?power(tu,d):fc?consPower(tu):null;
  const tgtHTML=tu?cardHTML(fu?{...tu,tapped:false}:tu,{big:true,unit:!!fu,owner:d}):`<div class="ap-home">${HOME_SVG}<b>LIFE</b></div>`;
  const acts=o.choices?o.choices.map(ch=>`<button type="button" class="${ch.cls}" data-rv="${ch.v}">${ch.icon||""}<span>${esc(ch.label)}</span></button>`).join(""):"";
  el.className="reveal atk"+(p===AI?" op":"");
  el.innerHTML=`<div class="rv-box">
    <div class="rv-title">${p===AI?(PN(AI)+"โจมตี!"):(PN(HUMAN)+"โจมตี!")}</div>
    <div class="ap-row">
      <div class="ap-side ap-a"><div class="rv-card">${cardHTML({...a,tapped:false},{big:true,unit:true,owner:p})}</div><span class="ap-pow">POWER ${pa}</span></div>
      <div class="ap-vs" aria-hidden="true">VS</div>
      <div class="ap-side ap-t"><div class="rv-card">${tgtHTML}<span class="ap-reticle">${RETICLE_SVG}</span></div><span class="ap-pow">${tu?"POWER "+pt:"LIFE ของ"+esc(PN(d))}</span></div>
    </div>
    ${o.waiting?`<p class="rv-ask">รอ${esc(PN(d))}ตอบโต้<span class="dots"></span></p>`:`<p class="rv-ask">${o.choices&&o.choices.length>1?"เรามีการ์ด React ตอบโต้ได้":"กดไปต่อเพื่อรับการโจมตี"}</p>`}
    ${acts?`<div class="rv-acts">${acts}</div>`:""}
  </div>`;
  el.hidden=false;
  if(!RM){
    const ac=el.querySelector(".ap-a .rv-card"),tc=el.querySelector(".ap-t .rv-card");
    ac&&ac.animate([{transform:"translateX(-60vw) rotate(-12deg)",opacity:0},{transform:"translateX(12px) rotate(2deg)",opacity:1,offset:.75},{transform:"none"}],{duration:520,easing:"cubic-bezier(.2,.9,.3,1.1)"});
    tc&&tc.animate([{transform:"scale(.6)",opacity:0},{transform:"scale(1)",opacity:1}],{duration:380,easing:"ease-out"});
  }
  let res,done=false;const pr=new Promise(r=>res=r);
  const close=v=>{if(done)return;done=true;el.hidden=true;el.innerHTML="";el.className="reveal";res(v);};
  el.querySelectorAll("[data-rv]").forEach(b=>b.addEventListener("click",()=>close(b.dataset.rv)));
  const f=el.querySelector("[data-rv]");f&&f.focus({preventScroll:true});
  return {done:pr,close};
}
/* the side that did not act gets a chance to answer */
async function reactWindow(p,ev){
  const opts=reactOptions(p,ev);if(!opts.length)return false;
  const ag=agents[p],pickd=await (ag.decideReact?ag.decideReact(ev,opts):ag.chooseReact(ev,opts));
  if(!pickd||!opts.includes(pickd))return false;
  return await useReact(p,pickd,ev);
}
function placeLand(p,inst){
  while(G.lands.length>=landLimit()){const old=G.lands.shift();toHell(old.owner,old);log(`${C(old).name}เดิมของ${PN(old.owner)}ลงนรก`,"sys");}
  G.lands.push({uid:inst.uid,print:inst.print,owner:p,placedTurn:G.turnNo});
}
function effectAuto(c){
  if(SD01_IMPL.has(c.print))return true;
  if(isXNew(c))return true;
  const lines=String(c.text||"").split("\n").map(l=>l.trim()).filter(Boolean);
  if(!lines.length)return true;
  if(c.type==="Life")return lines.length===1&&/จั่วการ์ด\s*1\s*ใบ/.test(lines[0]);
  if(c.subtype==="Modification"&&isGenericMod(c))return lines.every(l=>/สวมใส่การ์ดใบนี้|สวมใส่ได้เฉพาะ/.test(l));
  return lines.every(l=>KW_LIST.some(k=>l.startsWith(k)));
}
function lifeDraws(l){return /จั่วการ์ด\s*1\s*ใบ/.test(C(l).text||"");}
/* ---- Construct ---- */
function consPower(k){const f=findCons(k.uid);let v=(C(k).power||0)+(k.buffs||[]).reduce((s,b)=>s+b.v,0)+(k.permBuff||0);if(f){for(const x of G.players[f.p].field)if(x.print==="BT08-004"&&!noAbil(x)&&isCampCard(k))v+=2;}return Math.max(0,v);}
function findCons(uid){for(const p of [0,1]){const k=(G.players[p].cons||[]).find(x=>x.uid===uid);if(k)return {k,p};}return null;}
function buildCheck(p,inst){
  if(G.over)return "เกมจบแล้ว";
  if(G.active!==p||G.phase!=="main")return "ก่อสร้างได้เฉพาะ Main Phase ของเรา";
  const P=G.players[p];P.cons=P.cons||[];
  if(P.cons.length>=3)return "Construct Zone เต็มแล้ว (สูงสุด 3 ใบ)";
  if(inst.print!=="BT08-066"&&P.cons.some(k=>C(k).name===C(inst).name))return "มี Construct ชื่อนี้อยู่แล้ว";
  {const cc=consCost(p,inst);if(cc>0&&!autoPay(p,cc,inst.uid))return "GEM บนมือไม่พอจ่าย Cost";}
  return null;
}
function playWhy(p,inst){const c=C(inst);return c.type==="Avatar"?summonCheck(p,inst):c.type==="Construct"?buildCheck(p,inst):magicCheck(p,inst);}
function destroyCons(uid,why,byEffect){
  const f=findCons(uid);if(!f)return;const P=G.players[f.p];
  // อาจารย์ธรรมโชติ: goes under the deck so ค่ายบางระจัน survives an Avatar / Magic ability
  if(byEffect&&isCampCard(f.k)&&!P.used.thammachot){
    const t=P.hand.find(i=>i.print==="SD06-007")||P.field.find(u=>u.print==="SD06-007"&&!noAbil(u));
    if(t){P.used.thammachot=true;if(P.hand.includes(t))takeFromHand(f.p,t.uid);else{P.field=P.field.filter(u=>u!==t);for(const m of t.mods)toHell(f.p,m);}
      P.deck.push({uid:t.uid,print:t.print});log("อาจารย์ธรรมโชติ กลับเข้าใต้ Deck — ค่ายบางระจัน ไม่ถูกทำลาย","sys");return;}
  }
  P.cons=P.cons.filter(x=>x.uid!==uid);toHell(f.p,f.k);
  log(`${C(f.k).name} (Construct) ของ${PN(f.p)}ถูกทำลาย${why?" ("+why+")":""}`,"sys");
  // ค่ายบางระจัน falls: every Avatar on our side goes to Hell (not "destroyed")
  if(f.k.print==="SD06-018"&&P.field.length){
    for(const u of P.field){for(const m of u.mods)toHell(f.p,m);if(C(u).type!=="Token")toHell(f.p,{uid:u.uid,print:u.print});}
    log(`ค่ายบางระจัน พัง — Avatar ทุกใบของ${PN(f.p)}ลงนรก`,"sys");P.field=[];
  }
}
async function build(p,uid,pay){
  const P=G.players[p];const inst=P.hand.find(i=>i.uid===uid);
  if(!inst||C(inst).type!=="Construct"||buildCheck(p,inst))return false;
  const cost=consCost(p,inst),cls=p===AI?"ai":"me";
  let payInsts=(pay||[]).map(id=>P.hand.find(i=>i.uid===id)).filter(Boolean);
  if(payInsts.some(i=>i.uid===uid)||!payValid(cost,payInsts,C(inst).color,inst))payInsts=autoPay(p,cost,uid);
  if(!payInsts)return false;
  if(payInsts.length){for(const i of payInsts){takeFromHand(p,i.uid);toHell(p,i);}render();await sleep(380);}
  takeFromHand(p,uid);
  if(UI.mode&&UI.mode.kind==="pay"&&UI.mode.inst.uid===uid)UI.mode=null; // the pending card lands where it is
  const k={uid:inst.uid,print:inst.print,buffs:[]};P.cons.push(k);if(p!==AI)await onBuilt(p,k);else G._onBuilt=k;
  log(`${PN(p)}ก่อสร้าง ${C(k).name}${payInsts.length?` (จ่าย ${payInsts.map(i=>C(i).name).join(", ")})`:""}`,cls);
  render();await sleep(400);
  if(p===AI&&!G.over)await reveal(k,{title:(PN(AI)+"ก่อสร้าง!"),owner:AI});
  if(G._onBuilt===k){G._onBuilt=null;await onBuilt(p,k);}
  render();save();return true;
}
function canBattle(){return G.turnNo>1;}
function takeFromHand(p,uid){const H=G.players[p].hand;const k=H.findIndex(i=>i.uid===uid);return k<0?null:H.splice(k,1)[0];}
function toHell(p,inst){G.players[p].hell.push({uid:inst.uid,print:inst.print});if(inst.print==="BT01-045"||inst.print==="BT01-046")flipOwnLife(p,C(inst).name+" ตกนรก");}
function drawOne(p){
  const P=G.players[p];if(!P.deck.length||G.over)return false;
  P.hand.push(P.deck.shift());checkDeckOut();return true;
}
/* Human draws happen by tapping the DECK pile; Cee draws on its own. */
async function drawCards(p,n,reason){
  n=Math.min(n,G.players[p].deck.length);
  if(n<=0||G.over)return 0;
  let k=0;for(;k<n&&!G.over;k++){if(!drawOne(p))break;if(p===G.active&&G.phase==="draw"&&G.drawLeft>0)G.drawLeft--;render();await sleep(p===HUMAN?300:280);}
  return k;
}
async function deckClick(){
  const m=UI.mode;if(!m||m.kind!=="draw"||m.going)return;
  m.going=true;
  // one tap draws the whole amount for this draw, one card after another
  while(m.left>0&&!G.over&&G.players[HUMAN].deck.length){
    if(drawOne(HUMAN)){m.left--;if(G.phase==="draw"&&G.drawLeft>0)G.drawLeft--;}
    render();await sleep(280);
  }
  await sleep(140);
  if(UI.mode===m)UI.mode=null;render();m.resolve(m.total-m.left);
}
function checkDeckOut(){
  for(const p of [0,1]) if(!G.over&&G.players[p].deck.length===0) endGame(opp(p),`การ์ดใน Deck ของ${PN(p)}หมด`);
}
function endGame(winner,why){
  if(G.over)return;
  G.over={winner,why};G.phase="over";recordMatch(winner,why);
  log(`${PN(winner)}ชนะ — ${why}`,"sys");
  const m=UI.mode;UI.mode=null;
  if(m&&m.kind==="draw")setTimeout(()=>m.resolve(0),0);
  save();render();
  setTimeout(showGameOver,600);
}
function destroyUnit(uid,why,noReplace){
  const f=findUnit(uid);if(!f)return;
  const fp=prn(f.u);
  if(f.u.guardUntil!=null&&f.u.guardUntil>=G.turnNo){delete f.u.guardUntil;log(`${C(f.u).name} ไม่ถูกทำลาย (คุณพยาบาลคุ้มครอง)`,"sys");return;}
  if(f.u.guardTurn===G.turnNo){log(`${C(f.u).name} ไม่ถูกทำลายในเทิร์นนี้ (วันชัย พ่อบุญลือ)`,"sys");return;}
  {const ot=!noReplace&&String(C(f.u).name).includes("ไอดอล")&&f.u.mods.find(m=>m.print==="BT02-010");
   if(ot){f.u.mods=f.u.mods.filter(m=>m!==ot);toHell(f.p,ot);log(`โอตะ ถูกทำลายแทน ${C(f.u).name}`,"sys");return;}}
  const sh=!noReplace&&isTank(f.u)&&f.u.mods.find(m=>m.print==="SD04-002");
  if(sh){f.u.mods=f.u.mods.filter(m=>m!==sh);toHell(f.p,sh);log(`จ่ามะนาว ถูกทำลายแทน ${C(f.u).name}`,"sys");return;}
  // พันเรือง: while we control ค่ายบางระจัน it takes the hit for a more valuable camp Avatar
  if(!noReplace&&hasCampText(f.u)&&f.u.print!=="SD06-005"&&controlsCamp(f.p)){
    const pr=G.players[f.p].field.find(x=>x.print==="SD06-005"&&x!==f.u&&!noAbil(x));
    if(pr&&keepValue(f.u,f.p)>keepValue(pr,f.p)){log(`พันเรือง ผู้พิทักษ์ไร้พ่าย ถูกทำลายแทน ${C(f.u).name}`,"sys");destroyUnit(pr.uid,"รับแทน",true);return;}
  }
  const P=G.players[f.p];P.field=P.field.filter(x=>x.uid!==uid);
  const hp=f.u.borrowed!=null?f.u.borrowed:f.u.ownerP!=null?f.u.ownerP:f.p;
  for(const m of f.u.mods)toHell(hp,m);
  if(C(f.u).type==="Token"){log(`${C(f.u).name} (Token) ของ${PN(f.p)}ออกจากเกม`,"sys");return;}
  if(fp==="SD06-001"&&controlsCamp(f.p)){P.deck.push({uid:f.u.uid,print:f.u.print});shuffle(P.deck);log(`จัน หนวดเขี้ยว ถูกทำลาย — กลับเข้า Deck แล้ว${PN(f.p)}จั่ว 1 ใบ`,"sys");drawOne(f.p);return;}
  if(fp==="SD06-006")(G.trig=G.trig||[]).push({kind:"lastwords",p:f.p});
  if(fp==="SD07-005")(G.trig=G.trig||[]).push({kind:"sunjian",p:hp});
  if(fp==="SD08-006")(G.trig=G.trig||[]).push({kind:"parasite",p:hp});
  if(fp==="SD09-006"||fp==="SD09-010"||fp==="BT01-012"||fp==="BT01-013"||fp==="BT02-013")(G.trig=G.trig||[]).push({kind:f.u.print,p:hp});
  xQueueLast(f.u,hp);
  if(xDestDest(f.u,hp,why))return;
  toHell(hp,{uid:f.u.uid,print:f.u.print});
  log(`${C(f.u).name} ของ${PN(f.p)}ถูกทำลาย${why?" ("+why+")":""}`,"sys");
}
async function showCast(p,inst){G.res[p]=inst;render();await sleep(750);}
function finishCast(p){const inst=G.res[p];if(!inst)return;G.res[p]=null;toHell(p,inst);render();}

async function summon(p,uid,pay){const r=await summonCore(p,uid,pay);await runTriggers();return r;}
async function summonCore(p,uid,pay){
  const P=G.players[p];const inst=P.hand.find(i=>i.uid===uid);
  if(!inst||!isAv(inst)||summonCheck(p,inst))return false;
  const cost=handCost(p,inst);
  let payInsts=(pay||[]).map(id=>P.hand.find(i=>i.uid===id)).filter(Boolean);
  if(payInsts.some(i=>i.uid===uid)||!payValid(cost,payInsts,C(inst).color,inst))payInsts=autoPay(p,cost,uid);
  if(!payInsts)return false;
  if(payInsts.length){for(const i of payInsts){takeFromHand(p,i.uid);toHell(p,i);}render();await sleep(380);}
  takeFromHand(p,uid);
  if(UI.mode&&UI.mode.kind==="pay"&&UI.mode.inst.uid===uid)UI.mode=null; // the pending card lands where it is
  const unit={uid:inst.uid,print:inst.print,tapped:false,mods:[],buffs:[]};
  unit.exact=cost>0&&payInsts.reduce((s2,i)=>s2+gemOf(i,inst),0)===cost;unit.from="hand";unit.paid=payInsts.map(i=>({uid:i.uid,print:i.print}));
  P.field.push(unit);
  log(`${PN(p)}อัญเชิญ ${C(unit).name}${payInsts.length?` (จ่าย ${payInsts.map(i=>C(i).name).join(", ")})`:""}`,p===AI?"ai":"me");
  render();await sleep(450);
  // React window: the opponent may answer the summon
  const o=opp(p),ev={kind:"summon",unit,by:p};
  if(typeof xPaidEarly==="function")xPaidEarly(p,payInsts,unit);
  const canReact=reactOptions(o,ev).length>0;
  if(p===AI&&!canReact&&!G.over)await reveal(unit,{title:(PN(AI)+"อัญเชิญ!"),owner:AI,unit:true});
  if(canReact)await reactWindow(o,ev);
  if(!netGuest()&&!G.over&&findUnit(unit.uid)){G._sumFoe=unit.uid;await foeWindow(p,"summon");}
  // จุติ resolves even if the unit was answered (it is an on-summon trigger)
  payInsts=hospStrip(p,payInsts,true);await xPaid(p,payInsts,unit,"summon");
  await resolveIncarnate(p,unit);
  await checkLink(p);
  await xSummoned(p,unit,{from:"hand",paid:true});
  if(hasSym(unit,"เปรต")&&!G.over){
    if(payInsts.some(i=>i.print==="BT02-002")){unit.guardTurn=G.turnNo;log(`วันชัย พ่อบุญลือ: ${C(unit).name} จะไม่ถูกทำลายในเทิร์นนี้`,"sys");}
    for(const x of payInsts.filter(i=>i.print==="BT02-003")){log("กัญญา แม่บุญลือ: จั่ว 1 ใบ แล้วทิ้ง 1 ใบ","sys");await drawCards(p,1,"กัญญา");const P2=G.players[p];if(P2.hand.length){const d=await agents[p].pickHandCard("กัญญา แม่บุญลือ: เลือกการ์ดที่จะทิ้ง",P2.hand.slice(),{});if(d&&P2.hand.includes(d)){takeFromHand(p,d.uid);toHell(p,d);}}}
  }
  if(G.players[p].saveWorld===G.turnNo&&hasSym(unit,"เปรต")){unit.sw=G.turnNo;log(`${C(unit).name}: ช่วยโลกใบนี้ไว้ — ไม่รับผลความสามารถการ์ด + เตะไข่`,"sys");}
  if(isWanorn(unit)&&!G.over)for(const x of payInsts.filter(i=>i.print==="SD09-007")){log("วานรถลกหนังฝังกระดูก ถูกใช้เป็น Cost — อัญเชิญ Token วานร","sys");await summonToken(p,1);}
  if(isRat(unit)&&!G.over){
    for(const x of payInsts.filter(i=>i.print==="SD08-020"))if(G.players[p].hell.some(h=>h.uid===x.uid)&&canPlaceCons(p,x)){log("บ่อหมัก รัททาทุย ถูกทิ้งเป็น Cost — ก่อสร้างทันที","sys");await placeConstruct(p,G.players[p].hell.find(h=>h.uid===x.uid),"hell");}
    for(const x of payInsts.filter(i=>i.print==="SD08-010")){log("ตุ๊กตารัททาทุย ถูกทิ้งเป็น Cost — อัญเชิญรัททาทุย 1/1/1 จาก Deck","sys");await summonRat111(p,"deck");}
  }
  render();save();return true;
}
async function resolveIncarnate(p,unit){
  if(G.over)return;
  if(noAbil(unit)){log(`${C(unit).name}: ความสามารถถูกทำให้ไร้ผล — จุติไม่ทำงาน`,"sys");return;}
  if(G.players[opp(p)].field.some(x=>x.print==="BT08-031"&&overdose(x))&&/จุติ/.test(C(unit).text||"")){log(`${C(unit).name}: จุติทำงานไม่ได้ (Overdose)`,"sys");return;}
  if(await richWindow(p,unit,"จุติ"))return;
  const pr=unit.print;
  if(pr==="SD01-001"||pr==="SD01-003"){
    const deb=pr==="SD01-001";
    const list=(deb?G.players[opp(p)].field:allUnits()).filter(u=>canTarget(u,p));if(!list.length)return;
    const t=await agents[p].pickUnit(deb?"จุติ พระอิศวร: เลือก Avatar ฝ่ายตรงข้าม 1 ใบ POWER -4 จนจบเทิร์น":"จุติ พระอินทร์: เลือก Avatar 1 ใบ POWER +3 จนจบเทิร์น",list,{kind:deb?"debuff":"buff"});
    const tu=t&&findUnit(t.uid);if(!tu)return;
    tu.u.buffs.push({v:deb?-4:3,src:deb?"พระอิศวร":"พระอินทร์"});
    log(`จุติ ${C(unit).name}: ${C(tu.u).name} POWER ${deb?"-4":"+3"}`,p===AI?"ai":"me");
    render();await pulseFx(tu.u.uid);
  }else if(pr==="SD01-005"){
    const n=await drawCards(p,3,"จุติ เมียพระอิศวร");log(`จุติ เมียพระอิศวร: ${PN(p)}จั่ว ${n} ใบ`,p===AI?"ai":"me");
  }else if(pr==="BT02-001"){flipOwnLife(p,"จุติ บุญลือ");render();
  }else if(pr==="BT02-007"){const P=G.players[p],cs=P.field.filter(x=>x!==unit);if(cs.length){const v=await chooseField(p,cs,"จุติ อ๊บ: เลือก Avatar ฝ่ายเราที่จะเซ่นไหว้","sacrifice");if(v&&P.field.includes(v)){sacrifice(p,v);log(`จุติ อ๊บ: เซ่นไหว้ ${C(v).name}`,"sys");render();}}
  }else if(pr==="BT02-008"){
    const P=G.players[p],cs=P.field.filter(x=>P.hell.some(h=>isAv(h)&&C(h).symbol===symOf(x)&&C(h).name!==C(x).name&&(C(h).cost||0)<=8));
    if(!cs.length){log("จุติ พระพรหม: ไม่มี Avatar ที่เซ่นแล้วเรียกคืนได้","sys");return;}
    if(!(await agents[p].askYes(unit,"จุติ พระพรหม","เซ่นไหว้ Avatar ฝ่ายเรา 1 ใบ แล้วอัญเชิญ (จุติ) Avatar Symbol เดียวกันจากนรกไหม?",()=>true)))return;
    const v=await chooseField(p,cs,"พระพรหม: เลือก Avatar ที่จะเซ่นไหว้","sacrifice");if(!v||!P.field.includes(v))return;
    const sym=symOf(v),nm=C(v).name;sacrifice(p,v);render();
    const pool=P.hell.filter(h=>isAv(h)&&C(h).symbol===sym&&C(h).name!==nm&&(C(h).cost||0)<=8);
    const pk=pool.length?await agents[p].pickCards("พระพรหม: เลือก Avatar จากนรก (Symbol "+sym+")",pool,{min:1,max:1,prefer:"high"}):null;
    if(pk&&pk[0]&&await summonFree(p,pk[0],"hell")){const u=P.field.find(x=>x.uid===pk[0].uid);if(u)await resolveIncarnate(p,u);}
  }else if(pr==="BT02-009"){const P=G.players[p],ops=P.deck.filter(i=>xAv(i)&&hasName(i,"โอตะ")),o2=ops.length?await pickFrom(p,ops,"จุติ มีมมิจัง: เลือก Avatar โอตะ จาก Deck มาสวมใส่",{}):null;
    if(o2){P.deck.splice(P.deck.indexOf(o2),1);attachRider(unit,o2);shuffle(P.deck);log(`จุติ มีมมิจัง: โอตะ มาสวมใส่`,"sys");render();await pulseFx(unit.uid);}else log("จุติ มีมมิจัง: ไม่มีโอตะใน Deck","sys");
  }else if(pr==="BT02-011"){await searchToHand(p,i=>/ลูกแม่ศรีนวล|พ่อบุญใหญ่/.test(C(i).name),"จุติ แม่ศรีนวล",true);
  }else if(pr==="BT02-025"){await searchToHand(p,i=>C(i).name==="เสามงคล","จุติ ซินแส",false);
  }else if(pr==="BT02-012"){
    if(G.lands.length){const pk=G.lands.length===1?[G.lands[0]]:await agents[p].pickCards("แมลงปอแจ็ค: เลือก Land ที่จะทำลาย",G.lands.slice(),{min:1,max:1,prefer:"enemy"});const l=pk&&pk[0];if(l&&G.lands.includes(l)){G.lands.splice(G.lands.indexOf(l),1);toHell(l.owner,l);log(`แมลงปอแจ็ค: ทำลาย Land ${C(l).name}`,"sys");}}
    const P=G.players[p],seen=new Set(),pool=P.deck.filter(i=>C(i).subtype==="Land"&&!seen.has(C(i).name)&&seen.add(C(i).name));
    const pk=pool.length?await agents[p].pickCards("แมลงปอแจ็ค: เลือก Land จาก Deck มาวาง",pool,{min:1,max:1,prefer:"high"}):null;
    if(pk&&pk[0]&&P.deck.includes(pk[0])){P.deck.splice(P.deck.indexOf(pk[0]),1);placeLand(p,pk[0]);log(`แมลงปอแจ็ค: วาง Land ${C(pk[0]).name}`,"sys");}
    shuffle(P.deck);render();
  }else if(pr==="BT02-015"){
    const P=G.players[p],ts=G.players[opp(p)].field.filter(u=>canTarget(u,p));
    if(!ts.length||!P.hand.length)return;
    if(!(await agents[p].askYes(unit,"จุติ เอเลี่ยนแสงสีฟ้า","ทิ้งการ์ด 1 ใบ แล้วทอยเหรียญ: หัว = ทำลายเป้าหมาย, ก้อย = ทำลายเอเลี่ยน ไหม?",()=>ts.some(u=>power(u)>=4))))return;
    const d=await agents[p].pickHandCard("เอเลี่ยน: เลือกการ์ดที่จะทิ้ง",P.hand.slice(),{});if(!d)return;takeFromHand(p,d.uid);toHell(p,d);
    const t=await chooseField(p,ts,"เอเลี่ยน: เลือก Avatar ฝ่ายตรงข้าม");const heads=await rngCoin(p,"เอเลี่ยนแสงสีฟ้า");
    log(`เอเลี่ยนแสงสีฟ้า ทอยเหรียญ: ออก${heads?"หัว":"ก้อย"}`,"sys");
    if(heads&&t&&findUnit(t.uid)){await hitFx([t.uid]);await destroyUnits([t.uid],"เอเลี่ยนแสงสีฟ้า");}else if(!heads&&findUnit(unit.uid)){await hitFx([unit.uid]);await destroyUnits([unit.uid],"เอเลี่ยนแสงสีฟ้า (ก้อย)");}
  }else if(pr==="BT02-019"){
    const P=G.players[p];if(P.deck.length<10)return;
    if(!(await agents[p].askYes(unit,"จุติ โอดิน","ธรณีสูบ 9 ใบ เพื่อนำ Avatar เทพ จาก Deck ขึ้นมือไหม?",()=>P.deck.length>20)))return;
    await mill(p,9,"BT02-019");if(!G.over)await searchToHand(p,i=>isAv(i)&&hasSym(i,"เทพ"),"จุติ โอดิน",false);
  }else if(pr==="BT02-021"){
    const P=G.players[p],ts=G.players[opp(p)].field.filter(u=>canTarget(u,p));if(!ts.length)return;
    if(!(await agents[p].askYes(unit,"จุติ กัปตัน ไกร","ทิ้งการ์ดบนมือทั้งหมด แล้วนำ Avatar ฝ่ายตรงข้าม 1 ใบกลับขึ้นมือไหม?",()=>P.hand.length<=2&&ts.some(u=>power(u)>=4))))return;
    const all=P.hand.splice(0);for(const x of all)toHell(p,x);
    const t=await chooseField(p,ts,"กัปตัน ไกร: เลือก Avatar ฝ่ายตรงข้าม");if(t)await bounceAsk(t.uid);render();
  }else if(pr==="BT02-022"){
    const P=G.players[p],look=P.deck.slice(0,3);if(look.length<2)return;
    const ord=await agents[p].orderCards("แบงค์ ผู้รู้ความจริง: เรียง 3 ใบบนสุดของ Deck (ใบที่ 1 = บนสุด)",look);
    if(ord&&ord.length===look.length){P.deck.splice(0,look.length,...ord);log("แบงค์ ผู้รู้ความจริง: เรียงการ์ดบนสุดของ Deck ใหม่","sys");
      const m={};ord.forEach((c,i)=>m[c.uid]="บนสุด #"+(i+1));await lookShow(p,`${PN(p)}: แบงค์ ผู้รู้ความจริง เรียง Deck`,ord,m);}
  }else if(pr==="BT02-026"){
    for(const q of [p,opp(p)]){const Q=G.players[q],O2=G.players[opp(q)];if(!O2.hell.length)continue;
      const pk=await agents[q].pickCards(`ชุ่ย โจรสุสาน: ${PN(q)}เลือกการ์ดจากนรกของ${PN(opp(q))} สูงสุด 5 ใบ กลับเข้า Deck เจ้าของ`,O2.hell.slice(),{min:Math.min(5,O2.hell.length),max:5,prefer:"high"});
      for(const x of pk||[]){const k=O2.hell.indexOf(x);if(k>=0){O2.hell.splice(k,1);O2.deck.push({uid:x.uid,print:x.print});}}shuffle(O2.deck);
      log(`ชุ่ย โจรสุสาน: การ์ดในนรกของ${PN(opp(q))} ${(pk||[]).length} ใบกลับเข้า Deck`,"sys");}
    render();
  }else if(pr==="BT01-003"){await scoutPick(p,5,i=>C(i).subtype==="Land","จุติ พระเวสสุกรรม (หา Land Magic)");
  }else if(pr==="BT01-016"){const _meph=G.players[p].deck.slice(0,5).filter(i=>i.print==="KD02-001");await scoutPick(p,5,i=>/พญายม|นายนิรยบาล/.test(C(i).name)||hasName(i,"นายนิรยบาล"),"จุติ สุวรรณ (หา พญายม / นายนิรยบาล)");
  }else if(pr==="BT01-019"){await scoutPick(p,5,i=>C(i).name==="สิมพลีนรก","จุติ ยมทูต (หา สิมพลีนรก)");
  }else if(pr==="BT01-006"){await searchToHand(p,i=>C(i).subtype==="Modification"&&String(C(i).name).includes("น้ำ"),"จุติ ชาวบ้านขายน้ำ",false);
  }else if(pr==="BT01-021"){await searchToHand(p,i=>String(C(i).name).includes("ตำรวจสัมภเวสี"),"จุติ สารวัตร",true);
  }else if(pr==="BT01-020"){
    const P=G.players[p],seen=new Set(),pool=P.deck.filter(i=>isAv(i)&&hasSym(i,"ผี")&&!seen.has(C(i).name)&&seen.add(C(i).name));
    if(!pool.length||!fieldRoom(p)){log("จุติ ศาลพระภูมิ: ไม่มี Avatar ผี ใน Deck หรือสนามเต็ม","sys");shuffle(P.deck);return;}
    const pk=await agents[p].pickCards("จุติ ศาลพระภูมิ: เลือก Avatar ผี จาก Deck ลงสนาม",pool,{min:1,max:1,prefer:"high"});
    if(pk&&pk[0])await summonFree(p,pk[0],"deck");shuffle(P.deck);
  }else if(pr==="BT01-009"){
    const P=G.players[p];if(!P.field.some(u=>u.print==="BT01-008"||hasName(u,"รัททาทุย นางพญา"))){log("จุติ พ่อพันธุ์: ไม่มี รัททาทุย นางพญา บนสนาม","sys");return;}
    let budget=5;
    while(budget>0&&fieldRoom(p)&&!G.over){
      const seen=new Set(),pool=P.deck.filter(i=>isAv(i)&&(hasName(i,"รัททาทุย")||hasName(i,"รัทาทุย"))&&(C(i).cost||0)<=budget&&!seen.has(C(i).name)&&seen.add(C(i).name));
      if(!pool.length)break;
      const pk=await agents[p].pickCards(`จุติ พ่อพันธุ์: อัญเชิญรัททาทุยจาก Deck (Cost รวมเหลือ ${budget})`,pool,{min:0,max:1,prefer:"high"});
      const got=pk&&pk[0];if(!got)break;budget-=(C(got).cost||0);await summonFree(p,got,"deck");
    }
    shuffle(P.deck);
  }else if(pr==="BT01-011"){
    const mags=fieldCards().filter(x=>C(x).type==="Magic");
    if(!mags.length){log("จุติ แมลงปอเลื่อยยนต์: ไม่มี Magic บนสนาม","sys");return;}
    const pk=await agents[p].pickCards("แมลงปอเลื่อยยนต์: เลือก Magic บนสนามที่จะทำลาย",mags,{min:1,max:1,prefer:"enemy"});
    if(pk&&pk[0])await destroyFieldCard(pk[0],"แมลงปอเลื่อยยนต์");
  }else if(pr==="BT01-017"){
    const o=opp(p),O=G.players[o],cs=O.field.filter(u=>prn(u)!=="SD07-001"&&canTarget(u,p)&&C(u).type!=="Token");
    if(!cs.length||!fieldRoom(p))return;
    if(!(await agents[p].askYes(unit,"จุติ ทศกัณฐ์","เปลี่ยนการควบคุม Avatar ฝ่ายตรงข้าม 1 ใบมาฝั่งเรา (สภาพนอน) ไหม?",()=>true)))return;
    const t=cs.length===1?cs[0]:await agents[p].pickUnit("ทศกัณฐ์: เลือก Avatar ฝ่ายตรงข้าม",cs,{kind:"debuff"});
    if(t&&O.field.includes(t)){O.field=O.field.filter(x=>x!==t);t.ownerP=t.ownerP!=null?t.ownerP:o;t.tapped=true;G.players[p].field.push(t);log(`ทศกัณฐ์: ${PN(p)}ควบคุม ${C(t).name}`,p===AI?"ai":"me");render();await pulseFx(t.uid);}
  }else if(pr==="SD09-004"){await paliStrike(p);
  }else if(pr==="SD09-005"){
    const P=G.players[p];
    const _hl=wanornHell(p),_hd=P.hand.filter(i=>isAv(i)&&isWanorn(i));let _ok=false;
    const _src=_hl.length&&_hd.length?await choose(p,"จุติ คิงคา: แสดง Avatar วานร จากที่ไหน",[{label:"จากในนรก",v:"hell",score:2},{label:"จากบนมือ",v:"hand",score:1}]):_hl.length?"hell":_hd.length?"hand":null;
    if(_src==="hell"){const _c=await pickFrom(p,_hl,"จุติ คิงคา: เลือก Avatar วานร ในนรกเพื่อแสดง",{cancellable:true});if(_c){_ok=true;log(`จุติ คิงคา: ${PN(p)}แสดง ${C(_c).name} จากในนรก`,xcls(p));await lookShow(p,"จุติ คิงคา: แสดง วานร จากในนรก",[_c],null,true);}}
    else if(_src==="hand")_ok=!!(await showFromHand(p,_hd,"จุติ คิงคา: แตะ Avatar วานร บนมือ 1 ใบเพื่อแสดง",{cancellable:true,no:"ไม่แสดง",prefer:"low",why:"จุติ คิงคา วานรเจ้าป่า: จากนั้นอัญเชิญ Token วานร"}));
    if(_ok){log("จุติ คิงคา: อัญเชิญ Token วานร","sys");await summonToken(p,1);}
    else log("จุติ คิงคา: ไม่มีวานรในนรก และไม่ได้แสดงวานรจากมือ","sys");
  }else if(pr==="SD08-007"){
    const P=G.players[p],pool=P.hell.filter(i=>C(i).type==="Construct"&&isRat(i));
    if(!pool.length){log("จุติ หัวค้อน: ไม่มี Construct รัททาทุยในนรก","sys");return;}
    const pk=await agents[p].pickCards("จุติ หัวค้อน: เลือก Construct รัททาทุยในนรกขึ้นมือ",pool,{min:1,max:1,prefer:"high"});
    const got=pk&&pk[0];if(got&&P.hell.includes(got)){P.hell.splice(P.hell.indexOf(got),1);P.hand.push({uid:got.uid,print:got.print});log(`จุติ หัวค้อน: ${PN(p)}นำ ${C(got).name} ขึ้นมือ`,p===AI?"ai":"me");}
  }else if(pr==="SD07-008"){
    const P=G.players[p],look=P.deck.slice(0,3),ok=look.filter(isKhunphon);
    log(`จุติ อ้วนเสี้ยว: สอดแนม ${look.length} ใบ`,p===AI?"ai":"me");
    await lookShow(p,`จุติ อ้วนเสี้ยว: สอดแนม ${look.length} ใบ`,look);
    const pk=ok.length?await agents[p].pickCards("จุติ อ้วนเสี้ยว: เลือกขุนพล 1 ใบ",ok,{min:1,max:1,prefer:"high"}):null;
    const got=pk&&pk[0];
    if(got&&P.deck.includes(got)){
      if(C(got).color==="ฟ้า"&&fieldRoom(p)&&await agents[p].askYes(got,"อ้วนเสี้ยว: เป็นขุนพลสีฟ้า","อัญเชิญลงสนามแทนการขึ้นมือไหม?",()=>true,{yes:"อัญเชิญ",no:"ขึ้นมือ"})){
        await summonFree(p,got,"deck",{by:"SD07-008"});
      }else{P.deck.splice(P.deck.indexOf(got),1);P.hand.push(got);log(`${PN(p)}นำ ${C(got).name} ขึ้นมือ`,p===AI?"ai":"me");}
    }else log("จุติ อ้วนเสี้ยว: ไม่พบขุนพล","sys");
    shuffle(P.deck);render();
    await lookShow(p,`${PN(p)}: จุติ อ้วนเสี้ยว`,look,lkMarks(got,findUnit(got&&got.uid)?"ลงสนาม":"ขึ้นมือ",look,"กลับเข้า Deck (สับ)"));
  }else if(pr==="SD06-004"){
    const P=G.players[p],camp=P.deck.find(i=>i.print==="SD06-018")||P.deck.find(i=>C(i).type==="Construct"&&isCampCard(i));
    if(!camp){log("จุติ เมือง ช่างใหญ่: ไม่มี ค่ายบางระจัน ใน Deck","sys");return;}
    if(P.cons.length>=3||P.cons.some(k=>k.print===camp.print)){log("จุติ เมือง ช่างใหญ่: ก่อสร้างค่ายเพิ่มไม่ได้","sys");return;}
    if(P.hand.length<2&&!chidFree(p)){log("จุติ เมือง ช่างใหญ่: การ์ดบนมือไม่ถึง 2 ใบ","sys");return;}
    if(!(await agents[p].askYes(camp,"จุติ เมือง ช่างใหญ่","ทิ้งการ์ดบนมือ 2 ใบ เพื่อก่อสร้าง ค่ายบางระจัน จาก Deck ไหม?",()=>P.hand.length>=3)))return;
    const ds=chidFree(p)?[]:await agents[p].pickCards("เมือง ช่างใหญ่: เลือกการ์ดบนมือ 2 ใบที่จะทิ้ง",P.hand.slice(),{min:2,max:2,prefer:"low"});
    if(!ds||(ds.length<2&&!chidFree(p))||!P.deck.includes(camp))return;
    for(const x of ds){takeFromHand(p,x.uid);toHell(p,x);}
    P.deck.splice(P.deck.indexOf(camp),1);shuffle(P.deck);P.cons.push({uid:camp.uid,print:camp.print,buffs:[]});
    log(`จุติ เมือง ช่างใหญ่: ${PN(p)}ทิ้ง 2 ใบ ก่อสร้าง ค่ายบางระจัน จาก Deck`,p===AI?"ai":"me");render();
    if(p===AI)await reveal(camp,{title:(PN(AI)+"ก่อสร้าง!"),owner:AI});
  }else if(pr==="SD05-003"){
    const P=G.players[p],n=Math.min(tappedCount(),P.deck.length);
    if(!n){log("จุติ คุณฮาร์วี่: ไม่มี Avatar นอนบนสนาม","sys");return;}
    const look=P.deck.slice(-n),ok=look.filter(i=>isAv(i)&&isFish(i));
    log(`จุติ คุณฮาร์วี่: แสดงการ์ดล่างสุดของ Deck ${n} ใบ`,p===AI?"ai":"me");
    await lookShow(p,`จุติ คุณฮาร์วี่: การ์ดล่างสุดของ Deck ${n} ใบ`,look);
    const pk=ok.length?await agents[p].pickCards("จุติ คุณฮาร์วี่: เลือก Avatar ปลา 1 ใบขึ้นมือ",ok,{min:1,max:1,prefer:"high"}):null;
    const got=pk&&pk[0];
    if(got&&P.deck.includes(got)){P.deck.splice(P.deck.indexOf(got),1);P.hand.push(got);log(`${PN(p)}นำ ${C(got).name} ขึ้นมือ`,p===AI?"ai":"me");}
    else log("ไม่มี Avatar ปลา ในการ์ดที่แสดง","sys");
    shuffle(P.deck);render();
    await lookShow(p,`${PN(p)}: จุติ คุณฮาร์วี่`,look,lkMarks(got,"ขึ้นมือ",look,"กลับเข้า Deck (สับ)"));
  }else if(pr==="SD05-006"){
    const P=G.players[p];let k=0;
    for(let i=0;i<2&&!G.over;i++){
      const pool=P.deck.filter(c=>isAv(c)&&normName(c).includes("บึงทมิฬ People"));
      if(!pool.length||!fieldRoom(p))break;
      const seen=new Set(),uniq=pool.filter(c=>!seen.has(C(c).name)&&seen.add(C(c).name));
      const pk=await agents[p].pickCards(`จุติ วอเตอร์แมน: เลือก บึงทมิฬ People จาก Deck (ใบที่ ${i+1}/2)`,uniq,{min:1,max:1,prefer:"high"});
      if(pk&&pk[0]&&await summonFree(p,pk[0],"deck",{tapped:!swampLand()}))k++;
    }
    shuffle(P.deck);if(!k)log("จุติ วอเตอร์แมน: ไม่มี บึงทมิฬ People ใน Deck","sys");
  }else if(pr==="SD04-001"){
    const P=G.players[p],look=scoutTop(p,5);
    const tanks=P.field.filter(isTank);
    const ok=look.filter(i=>(C(i).name==="จ่ามะนาว Tank Ranger"||C(i).name==="จ่าแดงเดือด Tank Ranger")&&tanks.some(t=>canBoard(t,i)));
    log(`จุติ กัปตันแบงค์: สอดแนม ${look.length} ใบ`,p===AI?"ai":"me");
    await lookShow(p,`จุติ กัปตันแบงค์: สอดแนม ${look.length} ใบ`,look);
    const pk=ok.length?await agents[p].pickCards("จุติ กัปตันแบงค์: เลือก จ่ามะนาว / จ่าแดงเดือด สวมให้รถถัง",ok,{min:0,max:1,prefer:"high",preselect:true}):null;
    const got=pk&&pk[0];
    if(got){
      const ts=tanks.filter(t=>canBoard(t,got));
      const t=ts.length===1?ts[0]:await agents[p].pickUnit(`${C(got).name}: เลือกรถถังที่จะสวมใส่`,ts,{kind:"equip"});
      if(t&&P.field.includes(t)){P.deck.splice(P.deck.indexOf(got),1);attachRider(t,got);log(`${C(got).name} ขึ้น ${C(t).name}`,p===AI?"ai":"me");render();await pulseFx(t.uid);}
    }else log("จุติ กัปตันแบงค์: ไม่มีการ์ดที่สวมให้รถถังได้","sys");
    const rest=look.filter(c=>c!==got&&P.deck.includes(c));
    const ord=rest.length>1?await agents[p].orderCards("จุติ กัปตันแบงค์: เรียงการ์ดที่จะใส่ใต้ Deck",rest):rest;
    const fin=ord&&ord.length===rest.length?ord:rest;toBottom(p,fin);render();
    await lookShow(p,`${PN(p)}: จุติ กัปตันแบงค์`,[...(got&&!P.deck.includes(got)?[got]:[]),...fin],lkMarks(got&&!P.deck.includes(got)?got:null,"สวมให้รถถัง",fin,"ใต้ Deck",true));
  }else if(pr==="SD04-002"){
    if(G.players[p].field.some(u=>u!==unit&&isTank(u))){if(!healLife(p))log("จุติ จ่ามะนาว: ไม่มี LIFE ที่ถูกหงาย","sys");render();}
  }else if(pr==="SD04-005"){
    const P=G.players[p],pool=P.deck.filter(i=>isAv(i)&&isRanger(i)&&canBoard(unit,i));
    if(!pool.length||!P.field.includes(unit)){log("จุติ MEGA ROR.DOR: ไม่มี Tank Ranger ใน Deck","sys");return;}
    const seen=new Set(),uniq=pool.filter(i=>!seen.has(C(i).name)&&seen.add(C(i).name));
    const pk=await agents[p].pickCards("จุติ MEGA ROR.DOR: เลือก Tank Ranger จาก Deck มาสวมใส่",uniq,{min:1,max:1,prefer:"high",preselect:true});
    const got=pk&&pk[0];
    if(got&&P.deck.includes(got)){P.deck.splice(P.deck.indexOf(got),1);attachRider(unit,got);shuffle(P.deck);log(`${C(got).name} ขึ้น MEGA ROR.DOR`,p===AI?"ai":"me");render();await pulseFx(unit.uid);}
  }else if(pr==="SD03-001"){
    const P=G.players[p],pool=P.hell.filter(i=>isAv(i)&&isNiray(i));
    if(!pool.length){log("จุติ พญายม: ไม่มี นายนิรยบาล ในนรก","sys");return;}
    if(!fieldRoom(p)){log("จุติ พญายม: Avatar Zone เต็ม","sys");return;}
    const pk=await agents[p].pickCards("จุติ พญายม: เลือก นายนิรยบาล ในนรก 1 ใบ อัญเชิญลงสนาม",pool,{min:0,max:1,prefer:"high",preselect:true});
    if(pk&&pk[0])await summonFree(p,pk[0]);
  }else if(pr==="SD02-001"||pr==="SD02-002"||pr==="SD02-003"){
    const want={"SD02-001":"ฮอล","SD02-002":"นาย","SD02-003":"กุ่ย"}[pr],P=G.players[p];
    const seenW=new Set(),opts=P.deck.filter(i=>isAv(i)&&String(C(i).name||"").split(" ").includes(want)&&!seenW.has(C(i).name)&&seenW.add(C(i).name));const pickW=opts.length>1?await pickFrom(p,opts,`จุติ ${C(unit).name}: เลือก ${want} จาก Deck`):opts[0];const k=pickW?P.deck.indexOf(pickW):-1;
    if(k<0){log(`จุติ ${C(unit).name}: ไม่มี ${want} ใน Deck`,"sys");shuffle(P.deck);return;}
    const got=P.deck.splice(k,1)[0];P.hand.push(got);shuffle(P.deck);
    log(`จุติ ${C(unit).name}: ${PN(p)}นำ ${want} จาก Deck ขึ้นมือ แล้วสับ Deck`,p===AI?"ai":"me");
    await lookShow(p,`${PN(p)}ค้นหาจาก Deck: จุติ ${C(unit).name}`,[got],{[got.uid]:"ขึ้นมือ"});
    render();await sleep(450);
  }else if(pr==="SD02-004"){
    const P=G.players[p],pool=P.hell.filter(isTrio);
    if(pool.length){
      const pickd=await agents[p].pickCards("จุติ ริกกี้ เพื่อนรัก: เลือก กุ่ย / ฮอล / นาย ในนรก (สูงสุด 3 ใบ) กลับเข้า Deck",pool,{min:0,max:3,prefer:"high",preselect:true});
      for(const x of pickd||[]){const k=P.hell.indexOf(x);if(k>=0){P.hell.splice(k,1);P.deck.push({uid:x.uid,print:x.print});}}
      log(`จุติ ริกกี้ เพื่อนรัก: นำ ${(pickd||[]).length} ใบจากนรกกลับเข้า Deck`,p===AI?"ai":"me");
    }
    shuffle(P.deck);render();await sleep(300);
    const n=await drawCards(p,1,"จุติ ริกกี้ เพื่อนรัก");log(`${PN(p)}จั่ว ${n} ใบ`,p===AI?"ai":"me");
  }else if(pr==="SD02-005"){
    const P=G.players[p],pool=P.hell.filter(i=>isAv(i)&&isTrio(i));
    if(!pool.length){log("จุติ วีรบุรุษปากซอย: ไม่มี กุ่ย ฮอล นาย ในนรก","sys");return;}
    const pickd=pool.length<=3?pool:await agents[p].pickCards("จุติ วีรบุรุษปากซอย: เลือก กุ่ย / ฮอล / นาย ในนรก (สูงสุด 3 ใบ) ขึ้นมือ",pool,{min:0,max:3,prefer:"high",preselect:true});
    for(const x of pickd||[]){const k=P.hell.indexOf(x);if(k>=0){P.hell.splice(k,1);P.hand.push({uid:x.uid,print:x.print});}}
    log(`จุติ วีรบุรุษปากซอย: ${PN(p)}นำ ${(pickd||[]).map(x=>C(x).name).join(", ")} จากนรกขึ้นมือ`,p===AI?"ai":"me");
    render();await sleep(450);
  }
  if(XC[pr]&&XC[pr].inc&&!G.over)await XC[pr].inc(p,unit);
}
async function castMagic(p,uid){const xi=G.players[p].hand.find(x=>x.uid===uid);const r0=await castMagicOld(p,uid);if(r0&&xi&&!G.over&&C(xi).subtype!=="React")await xMagicUsed(p,xi);return r0;}
async function castMagicOld(p,uid){const sym=(()=>{const i=G.players[p].hand.find(x=>x.uid===uid);return i&&C(i).symbol;})();const r=await castMagicCore(p,uid);if(r&&sym==="ฤษี"&&!G.over)await rishiUsed(p);await runTriggers();return r;}
async function castMagicCore(p,uid){
  const P=G.players[p];const inst=P.hand.find(i=>i.uid===uid);
  if(!inst||isAv(inst)||magicCheck(p,inst))return false;
  const c=C(inst),ag=agents[p],cls=p===AI?"ai":"me";
  if((await reactChain(p,inst))||(await richWindow(p,inst,"Magic"))||(await xMagicCancel(p,inst))){takeFromHand(p,uid);P.used[c.subtype]=true;toHell(p,inst);await magicCostOnCancel(p,inst);log(`${C(inst).name} ถูกยกเลิก`,"sys");render();save();return true;}
  if(c.print==="SD04-016"&&valleyOn(p))return await xValley(p,inst);
  if(c.subtype==="React"){if(!(await useReact(p,inst,null)))return false;}
  else if(c.print==="SD05-014"){
    takeFromHand(p,uid);P.used.Land=true;render();await aiCastReveal(p,inst);
    placeLand(p,inst);log(`${PN(p)}วาง Land บึงทมิฬ`,cls);render();await sleep(450);
  }else if(c.print==="SD05-015"){
    const pool=P.hell.filter(i=>isAv(i)&&isFish(i));
    const pk=await ag.pickCards("กำเนิดจากน้ำ: เลือก Avatar ปลา ในนรกเรา อัญเชิญลงสนาม",pool,{min:1,max:1,prefer:"high",cancellable:true});
    const got=pk&&pk[0];if(!got||!P.hell.includes(got)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);
    await showCast(p,inst);
    await summonFree(p,got,"hell",{tapped:!swampLand()});finishCast(p);
  }else if(c.print==="BT02-041"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    for(const l of P.life)l.up=true;P.saveWorld=G.turnNo;
    log(`${PN(p)}ใช้ ช่วยโลกใบนี้ไว้: หงาย LIFE ทุกใบ — เทิร์นนี้ Avatar เปรต ที่อัญเชิญ ไม่รับผลการ์ด + เตะไข่`,cls);log(`${PN(p)}เข้าสู่สถานะสาหัส!`,"sys");finishCast(p);
  }else if(c.print==="BT02-042"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    for(const u of P.field)u.tapped=true;const sum=P.field.reduce((s2,u)=>s2+power(u,p),0);render();
    const cs=allUnits().filter(u=>power(u)<sum&&canTarget(u,p));log(`${PN(p)}ใช้ ประชามติ: ทำให้ Avatar เรานอนทั้งหมด (POWER รวม ${sum})`,cls);
    if(cs.length){const t=await chooseField(p,cs,`ประชามติ: เลือก Avatar POWER ต่ำกว่า ${sum} ที่จะทำลาย`);if(t){await hitFx([t.uid]);await destroyUnits([t.uid],"ประชามติ");}}
    finishCast(p);
  }else if(c.print==="BT02-043"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    const w=await rps(p);log(`${PN(w)}ชนะเป่ายิ้งฉุบ!`,"sys");
    const cs=allUnits().filter(u=>canTarget(u,w));
    if(cs.length){const t=isHum(w)?await agents[w].pickUnit("ฉุบสั่งตาย: เลือก Avatar ที่จะทำลาย",cs,{}):cs.filter(u=>findUnit(u.uid).p!==w).sort((a,b)=>power(b)-power(a))[0]||cs.sort((a,b)=>keepValue(a,w)-keepValue(b,w))[0];
      if(t&&findUnit(t.uid)){await hitFx([t.uid]);await destroyUnits([t.uid],"ฉุบสั่งตาย");}}
    finishCast(p);
  }else if(c.print==="BT02-044"){
    let v;if(isHum(p))v=await uiModal(p,"ด่านลอย","<p>เลือกค่า Cost ที่จะทาย</p>",Array.from({length:10},(_,i)=>[String(i),i,""]));
    else{const cnt={};for(const i of G.players[opp(p)].field.concat(G.players[opp(p)].hell))if(isAv(i))cnt[C(i).cost]=(cnt[C(i).cost]||0)+1;v=+(Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0]||[2])[0];}
    if(v==null||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    const O2=G.players[opp(p)],r=pick(O2.hand);log(`${PN(p)}ใช้ ด่านลอย ทาย Cost ${v} — สุ่มได้ ${C(r).name}`,cls);
    await reveal(r,{title:"ด่านลอย: การ์ดที่สุ่มได้",owner:opp(p)});
    if(isAv(r)&&(C(r).cost||0)===v){takeFromHand(opp(p),r.uid);toHell(opp(p),r);log(`ทายถูก! ${C(r).name} ลงนรก`,"sys");}else log("ทายไม่ถูก","sys");
    finishCast(p);
  }else if(c.print==="BT02-045"){
    const t=await ag.pickUnit("ความกล้าหาญ: เลือก Avatar ฝ่ายเรา POWER +4 (จะถูกทำลายตอน End Phase)",P.field.slice(),{kind:"buff",cancellable:true});
    if(!t||!P.field.includes(t)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    (t.perm=t.perm||[]).push({v:4,src:"ความกล้าหาญ"});t.doomTurn=G.turnNo;t.doomMagic="BT02-045";t.doomAwake=!t.tapped;log(`${PN(p)}ใช้ ความกล้าหาญ: ${C(t).name} POWER +4`,cls);finishCast(p);render();await pulseFx(t.uid);
  }else if(c.print==="BT02-046"){
    const mzT=mzOf(opp(p)).filter(e=>xAv(e));const ts=[...G.players[opp(p)].field.filter(u=>canTarget(u,p)),...mzT];
    const t=ts.length===1?ts[0]:mzT.length?await pickFrom(p,ts,"ร้อนมากก็เปิดหน้าต่าง: เลือก Avatar ฝ่ายตรงข้ามกลับขึ้นมือ (รวม Magic Zone)",{min:0,prefer:"enemy"}):await ag.pickUnit("ร้อนมากก็เปิดหน้าต่าง: เลือก Avatar ฝ่ายตรงข้ามกลับขึ้นมือ",ts,{kind:"debuff",cancellable:true});
    if(!t||!(findUnit(t.uid)||mzOf(opp(p)).includes(t))||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    if(findUnit(t.uid))await bounceAsk(t.uid);else if(mzOf(opp(p)).includes(t)){const q2=opp(p),ow=cardOwnerOf(t)!=null?cardOwnerOf(t):q2;leaveMZ(q2,t);G.players[ow].hand.push({uid:t.uid,print:t.print});log(`ร้อนมากก็เปิดหน้าต่าง: ${C(t).name} (Magic Zone) กลับขึ้นมือ${PN(ow)}`,cls);}finishCast(p);render();
  }else if(c.print==="BT02-047"){
    const cs=P.field.filter(isBug);const v=cs.length===1?cs[0]:await ag.pickUnit("แมลงปอทอด: เลือก Avatar แมลง ที่จะเซ่นไหว้",cs,{kind:"sacrifice",cancellable:true});
    if(!v||!P.field.includes(v)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    sacrifice(p,v);P.onlyBugAtk=G.turnNo;log(`${PN(p)}ใช้ แมลงปอทอด: เซ่นไหว้ ${C(v).name} จั่ว 3 ใบ (เทิร์นนี้โจมตีได้แค่แมลง)`,cls);await drawCards(p,3,"แมลงปอทอด");finishCast(p);
  }else if(c.print==="BT02-048"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    G.players[opp(p)].negTurn=G.turnNo;log(`${PN(p)}ใช้ กระแสอัปมงคล: ความสามารถของ Avatar ฝ่ายตรงข้ามไร้ผลจนจบเทิร์น`,cls);finishCast(p);render();
  }else if(c.print==="BT02-058"||c.print==="BT02-059"||c.print==="BT02-060"){
    takeFromHand(p,uid);P.used.Land=true;render();await aiCastReveal(p,inst);
    placeLand(p,inst);log(`${PN(p)}วาง Land ${c.name}`,cls);render();await sleep(450);
  }else if(c.print==="BT01-036"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    const vs=G.players[opp(p)].field.map(u=>u.uid);log(`${PN(p)}ใช้ เมตตาระยะยาว: ทำลาย Avatar ฝ่ายตรงข้ามทุกใบ`,cls);await hitFx(vs);await destroyUnits(vs,"เมตตาระยะยาว");for(const e of mzOf(opp(p)).filter(e=>xAv(e)))mzToHell(opp(p),e,"เมตตาระยะยาว");render();finishCast(p);
  }else if(c.print==="BT01-037"){
    const cs=P.field.filter(u=>hasSym(u,"สัตว์"));
    const v=cs.length===1?cs[0]:await ag.pickUnit("เพื่อลูกค้า: เลือก Avatar สัตว์ ที่จะเซ่นไหว้",cs,{kind:"sacrifice",cancellable:true});
    if(!v||!P.field.includes(v)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    sacrifice(p,v);P.onlyAnimal=G.turnNo;log(`${PN(p)}ใช้ เพื่อลูกค้า เซ่นไหว้ ${C(v).name} จั่ว 3 ใบ (เทิร์นนี้อัญเชิญได้แค่ Avatar สัตว์)`,cls);
    await drawCards(p,3,"เพื่อลูกค้า");finishCast(p);
  }else if(c.print==="BT01-038"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    log(`${PN(p)}ใช้ ความเจริญ จั่ว 2 ใบ`,cls);await drawCards(p,2,"ความเจริญ");finishCast(p);
  }else if(c.print==="BT01-047"||c.print==="BT01-048"||c.print==="BT01-049"||c.print==="BT01-050"){
    takeFromHand(p,uid);P.used.Land=true;render();await aiCastReveal(p,inst);
    placeLand(p,inst);log(`${PN(p)}วาง Land ${c.name}`,cls);render();await sleep(450);
  }else if(c.print==="SD09-013"){
    const ts=G.players[opp(p)].field.filter(u=>canTarget(u,p));
    const t=ts.length===1?ts[0]:await ag.pickUnit("หนุมานถวายแหวน: เลือก Avatar ฝ่ายตรงข้ามที่จะทำลาย",ts,{kind:"debuff",cancellable:true});
    if(!t||!findUnit(t.uid))return false;
    const d=await ag.pickHandCard("หนุมานถวายแหวน: เลือกการ์ดวานรบนมือที่จะทิ้ง",P.hand.filter(i=>i.uid!==uid&&isWanorn(i)),{cancellable:true});
    if(!d||!P.hand.includes(d)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    takeFromHand(p,d.uid);toHell(p,d);log(`${PN(p)}ใช้ หนุมานถวายแหวน ทิ้ง ${C(d).name}`,cls);
    await hitFx([t.uid]);await destroyUnits([t.uid],"หนุมานถวายแหวน");finishCast(p);
  }else if(c.print==="SD09-014"){
    const cs=P.field.filter(isWanorn);
    const v=cs.length===1?cs[0]:await ag.pickUnit("เลือกตั้งเจ้าป่า: เลือกวานรที่จะเซ่นไหว้",cs,{kind:"sacrifice",cancellable:true});
    if(!v||!P.field.includes(v)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    sacrifice(p,v);log(`${PN(p)}ใช้ เลือกตั้งเจ้าป่า เซ่นไหว้ ${C(v).name} สอดแนม 7 ใบ`,cls);render();
    const look=P.deck.slice(0,7),ok=look.filter(i=>isAv(i)&&isWanorn(i)&&(C(i).cost||0)<=5);
    await lookShow(p,`เลือกตั้งเจ้าป่า: สอดแนม ${look.length} ใบ`,look);
    const pk=ok.length?await ag.pickCards("เลือกตั้งเจ้าป่า: เลือกวานร (Cost 5 หรือต่ำกว่า) ขึ้นมือ",ok,{min:1,max:1,prefer:"high"}):null;
    const got=pk&&pk[0];
    if(got&&P.deck.includes(got)){
      if(got.print==="SD09-005"&&fieldRoom(p)&&await ag.askYes(got,"เลือกตั้งเจ้าป่า: ได้ คิงคา!","อัญเชิญ (ทำ จุติ) ลงสนามแทนการขึ้นมือไหม?",()=>true,{yes:"อัญเชิญ",no:"ขึ้นมือ"})){
        if(await summonFree(p,got,"deck")){const u=P.field.find(x=>x.uid===got.uid);if(u)await resolveIncarnate(p,u);}
      }else{P.deck.splice(P.deck.indexOf(got),1);P.hand.push(got);log(`${PN(p)}นำ ${C(got).name} ขึ้นมือ`,cls);}
    }else log("ไม่พบวานรที่เข้าเงื่อนไข","sys");
    shuffle(P.deck);
    await lookShow(p,`${PN(p)}: เลือกตั้งเจ้าป่า`,look,lkMarks(got,findUnit(got&&got.uid)?"ลงสนาม":"ขึ้นมือ",look,"กลับเข้า Deck (สับ)"));
    finishCast(p);
  }else if(c.print==="SD09-015"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    log(`${PN(p)}ใช้ เตรียมเสบียง: ผู้เล่นทุกคนนำ Avatar ในนรก 1 ใบไว้บนสุดของ Deck`,cls);
    for(const q of [p,opp(p)]){
      const Q=G.players[q],pool=Q.hell.filter(i=>isAv(i)&&(C(i).cost||0)<=4&&C(i).ex!=="Only #1");if(!pool.length)continue;
      const pk=await agents[q].pickCards(`เตรียมเสบียง: ${PN(q)}เลือก Avatar ในนรกไว้บนสุดของ Deck`,pool,{min:1,max:1,prefer:"high"});
      const got=pk&&pk[0];if(got&&Q.hell.includes(got)){Q.hell.splice(Q.hell.indexOf(got),1);Q.deck.unshift({uid:got.uid,print:got.print});log(`${PN(q)}นำ ${C(got).name} ไว้บนสุดของ Deck`,"sys");}
    }
    finishCast(p);
  }else if(c.print==="SD09-020"){
    takeFromHand(p,uid);P.used.Land=true;render();await aiCastReveal(p,inst);
    placeLand(p,inst);log(`${PN(p)}วาง Land ป่าแห่งเมืองขีดขิน`,cls);render();await sleep(450);
  }else if(c.print==="SD08-012"){
    const pool=P.hell.filter(i=>C(i).type==="Construct"&&C(i).ex!=="Only #1"&&(C(i).cost||0)<=5&&canPlaceCons(p,i));
    const pk=await ag.pickCards("กรุงโรมใน 1 วัน: เลือก Construct ในนรก สูงสุด 2 ใบ (Cost รวมไม่เกิน 5)",pool,{min:1,max:2,prefer:"high",cancellable:true});
    if(!pk||!pk.length||!P.hand.includes(inst))return false;
    let pick=pk.slice();if(pick.reduce((s2,x)=>s2+(C(x).cost||0),0)>5)pick=[pick[0]];
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    for(const x of pick)if(P.hell.includes(x))await placeConstruct(p,x,"hell");
    finishCast(p);
  }else if(c.print==="SD08-013"){
    const both=P.life.filter(l=>l.up).length>=4&&P.life.filter(l=>l.up).length>G.players[opp(p)].life.filter(l=>l.up).length;
    let modes=[];const h=ratPoolHell(p),d=ratPoolDeck(p);
    if(both)modes=[1,2];else if(h.length&&d.length)modes=[(await ag.askYes(inst,"เลือกมันสำหรับพวก จน !!!","ข้อ 1 = จากนรก · ข้อ 2 = จาก Deck",()=>false,{yes:"ข้อ 1 นรก",no:"ข้อ 2 Deck"}))?1:2];else modes=[h.length?1:2];
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    if(both)log("LIFE หงาย 4 ใบขึ้นไปและมากกว่าฝ่ายตรงข้าม — ทำทั้งข้อ 1 และ 2","sys");
    for(const md of modes){
      const pool=md===1?ratPoolHell(p):ratPoolDeck(p);if(!pool.length)continue;
      const pk=await ag.pickCards(`เลือกมันสำหรับพวก จน !!! ข้อ ${md}: เลือก Avatar (Cost 5 หรือต่ำกว่า) ขึ้นมือ`,pool,{min:1,max:1,prefer:"high"});
      const got=pk&&pk[0];if(!got)continue;const Z=md===1?P.hell:P.deck;const k=Z.indexOf(got);if(k<0)continue;Z.splice(k,1);P.hand.push({uid:got.uid,print:got.print});
      if(md===2)shuffle(P.deck);log(`${PN(p)}นำ ${C(got).name} จาก${md===1?"นรก":"Deck"}ขึ้นมือ`,cls);
    }
    finishCast(p);
  }else if(c.print==="SD08-014"){
    const pool=P.hand.filter(i=>i.uid!==uid&&isAv(i)&&isRat(i));
    const ds=await ag.pickCards("แพร่พันธุ์ทันใจ: เลือก Avatar รัททาทุยบนมือที่จะทิ้ง (กี่ใบก็ได้)",pool,{min:1,max:pool.length,prefer:"low",cancellable:true});
    if(!ds||!ds.length||!P.hand.includes(inst))return false;
    const tot=ds.reduce((s2,x)=>s2+(C(x).cost||0),0);
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    for(const x of ds){takeFromHand(p,x.uid);toHell(p,x);}
    log(`${PN(p)}ใช้ แพร่พันธุ์ทันใจ ทิ้ง ${ds.length} ใบ (Cost รวม ${tot})`,cls);
    const seen=new Set(),cands=P.deck.filter(i=>isAv(i)&&isRat(i)&&(C(i).cost||0)<=tot&&!seen.has(C(i).name)&&seen.add(C(i).name));
    const pk=cands.length?await ag.pickCards(`แพร่พันธุ์ทันใจ: เลือก Avatar รัททาทุย (Cost ไม่เกิน ${tot}) จาก Deck ลงสนาม`,cands,{min:1,max:1,prefer:"high"}):null;
    if(pk&&pk[0])await summonFree(p,pk[0],"deck");else log("ไม่มีรัททาทุยที่เข้าเงื่อนไขใน Deck","sys");
    shuffle(P.deck);finishCast(p);
  }else if(c.print==="SD08-017"){
    takeFromHand(p,uid);P.used.Land=true;render();await aiCastReveal(p,inst);
    placeLand(p,inst);log(`${PN(p)}วาง Land พิภพรัททาทุย`,cls);render();await sleep(450);
  }else if(c.print==="SD07-013"){
    const opts=swornOptions(p);if(!opts.length)return false;
    let mode=opts[0];
    if(opts.length>1)mode=(await ag.askYes(inst,"คำสาบานสวนท้อ: เลือกปฏิบัติ","ข้อ 1 = หาขุนพลสีเดียวกัน (ไม่ใช่ Only #1) · ข้อ 2 = ใช้ขุนพลสีเดียวกัน 2 ใบ หาขุนพล Only #1",()=>false,{yes:"ข้อ 1",no:"ข้อ 2"}))?opts.find(o=>o.mode===1):opts.find(o=>o.mode===2);
    const pool=mode.pool;
    const pk=await ag.pickCards(`คำสาบานสวนท้อ ข้อ ${mode.mode}: เลือกขุนพลจาก Deck ขึ้นมือ`,pool,{min:1,max:1,prefer:"high",cancellable:true});
    const got=pk&&pk[0];if(!got||!P.deck.includes(got)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    P.deck.splice(P.deck.indexOf(got),1);P.hand.push(got);shuffle(P.deck);
    log(`${PN(p)}ใช้ คำสาบานสวนท้อ นำ ${C(got).name} ขึ้นมือ`,cls);await lookShow(p,`${PN(p)}ค้นหาจาก Deck: คำสาบานสวนท้อ`,[got],{[got.uid]:"ขึ้นมือ"});finishCast(p);
  }else if(c.print==="SD07-014"){
    const ts=stealTargets(p);
    const t=ts.length===1?ts[0]:await ag.pickUnit("ยืมมือสังหาร: เลือก Avatar ฝ่ายตรงข้ามที่สวม Modification",ts,{kind:"debuff",cancellable:true});
    if(!t||!findUnit(t.uid))return false;
    const d=await ag.pickHandCard("ยืมมือสังหาร: เลือกการ์ดบนมือ 1 ใบที่จะทิ้ง",P.hand.filter(i=>i.uid!==uid),{cancellable:true});
    if(!d||!P.hand.includes(d)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    takeFromHand(p,d.uid);toHell(p,d);
    const o=opp(p),O=G.players[o];O.field=O.field.filter(x=>x!==t);t.borrowed=o;t.tapped=false;P.field.push(t);
    log(`${PN(p)}ใช้ ยืมมือสังหาร: ควบคุม ${C(t).name} จนจบเทิร์น (ตี LIFE ไม่ได้)`,cls);finishCast(p);render();await pulseFx(t.uid);
  }else if(c.print==="SD07-015"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    if(P.field.filter(isKhunphon).length>=2){log(`${PN(p)}ใช้ เสบียงหลวง (ขุนพล 2 ใบขึ้นไป): จั่ว 2 ใบ`,cls);await drawCards(p,2,"เสบียงหลวง");}
    else{log(`${PN(p)}ใช้ เสบียงหลวง: ผู้เล่นทุกคนจั่ว 1 ใบ`,cls);await drawCards(p,1,"เสบียงหลวง");if(!G.over)await drawCards(opp(p),1,"เสบียงหลวง");}
    finishCast(p);
  }else if(c.print==="SD07-019"){
    takeFromHand(p,uid);P.used.Land=true;render();await aiCastReveal(p,inst);
    placeLand(p,inst);log(`${PN(p)}วาง Land เมืองลกเอี๋ยง`,cls);render();await sleep(450);
  }else if(c.print==="SD06-012"){
    const seen=new Set(),pool=P.deck.filter(i=>hasCampText(i)&&!seen.has(C(i).name)&&seen.add(C(i).name));
    const pk=await ag.pickCards("ผู้นำของเหล่าวีรชน: เลือก Avatar จาก Deck ขึ้นมือ",pool,{min:1,max:1,prefer:"high",cancellable:true});
    const got=pk&&pk[0];if(!got||!P.deck.includes(got))return false;
    const ds=chidFree(p)?[]:await ag.pickCards("ผู้นำของเหล่าวีรชน: เลือกการ์ดบนมือ 2 ใบที่จะทิ้ง",P.hand.filter(i=>i.uid!==uid),{min:2,max:2,prefer:"low",cancellable:true});
    if(!ds||(ds.length<2&&!chidFree(p))||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    for(const x of ds){takeFromHand(p,x.uid);toHell(p,x);}
    P.deck.splice(P.deck.indexOf(got),1);P.hand.push(got);shuffle(P.deck);
    log(`${PN(p)}ใช้ ผู้นำของเหล่าวีรชน${ds.length?" ทิ้ง 2 ใบ":" (ไอ้ชิด: ไม่ต้องทิ้ง)"} นำ ${C(got).name} ขึ้นมือ`,cls);await lookShow(p,`${PN(p)}ค้นหาจาก Deck: ผู้นำของเหล่าวีรชน`,[got],{[got.uid]:"ขึ้นมือ"});finishCast(p);
  }else if(c.print==="SD06-013"){
    const pool=P.hell.filter(hasCampText);
    const pk=await ag.pickCards("วิญญาณวีรชน: เลือก Avatar (มี ค่ายบางระจัน ในข้อความ) จากนรก อัญเชิญลงสนาม",pool,{min:1,max:1,prefer:"high",cancellable:true});
    const got=pk&&pk[0];if(!got||!P.hell.includes(got))return false;
    const free13=chidFree(p),d=free13?null:await ag.pickHandCard("วิญญาณวีรชน: เลือกการ์ดบนมือ 1 ใบที่จะทิ้ง",P.hand.filter(i=>i.uid!==uid),{cancellable:true});
    if((!free13&&(!d||!P.hand.includes(d)))||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);await showCast(p,inst);
    if(d){takeFromHand(p,d.uid);toHell(p,d);}log(`${PN(p)}ใช้ วิญญาณวีรชน${d?" ทิ้ง "+C(d).name:" (ไอ้ชิด: ไม่ต้องทิ้ง)"}`,cls);
    if(await summonFree(p,got,"hell")){
      const u=P.field.find(x=>x.uid===got.uid);
      if(u){u.expire=G.turnNo+1;log(`${C(u).name} จะลงนรกเมื่อจบเทิร์นถัดไปของ${PN(opp(p))}`,"sys");await resolveIncarnate(p,u);}
    }
    finishCast(p);
  }else if(c.print==="SD05-017"||c.print==="SD05-018"||c.print==="SD06-017"||c.print==="SD08-016"||c.print==="SD09-018"||c.print==="BT01-043"||c.print==="BT01-045"||c.print==="BT01-046"||c.print==="BT02-055"||c.print==="BT02-056"||c.print==="BT02-057"){
    const t=await ag.pickUnit(`${c.name}: เลือก Avatar ที่จะสวมใส่`,modCands(p,inst,u=>xModAllowed(inst,u)),{kind:"equip",cancellable:true});
    if(!t||!findUnit(t.uid)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Modification=true;render();await aiCastReveal(p,inst);await modCastShow(p,inst);
    t.mods.push({uid:inst.uid,print:inst.print,own:p});log(`${PN(p)}ให้ ${C(t).name} สวมใส่ ${c.name}`,cls);render();await pulseFx(t.uid);
  }else if(c.print==="SD05-019"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);
    await showCast(p,inst);log(`${PN(p)}ใช้ ประมาทร่วม: ทุกคนธรณีสูบ 3 ใบ`,cls);
    await mill(p,3,"SD05-019");if(!G.over)await mill(opp(p),3,"SD05-019");
    if(!G.over)finishCast(p);
  }
  else if(c.print==="SD04-014"){
    const seen=new Set(),pool=P.deck.filter(i=>isAv(i)&&isTank(i)&&(C(i).cost||0)<=5&&!seen.has(C(i).name)&&seen.add(C(i).name));
    const pk=await ag.pickCards("รถถังลงถนน: เลือกรถถัง (Cost ไม่เกิน 5) จาก Deck ลงสนาม",pool,{min:1,max:1,prefer:"high",cancellable:true});
    const got=pk&&pk[0];if(!got||!P.deck.includes(got)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);
    await showCast(p,inst);
    log(`${PN(p)}ใช้ รถถังลงถนน`,cls);
    await summonFree(p,got,"deck");if(G.over)return true;
    const o=opp(p),O=G.players[o];
    if(fieldRoom(o)){
      const seen2=new Set(),pool2=O.deck.filter(i=>isAv(i)&&(C(i).cost||0)<=5&&i.print!=="SD03-003"&&!seen2.has(C(i).name)&&seen2.add(C(i).name));
      if(pool2.length){
        const pk2=await agents[o].pickCards(`รถถังลงถนน: ${PN(o)}เลือก Avatar (Cost ไม่เกิน 5) จาก Deck ลงสนาม`,pool2,{min:1,max:1,prefer:"high"});
        if(pk2&&pk2[0])await summonFree(o,pk2[0],"deck");
      }
      shuffle(O.deck);
    }
    shuffle(P.deck);finishCast(p);
  }else if(c.print==="SD04-015"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);
    await showCast(p,inst);healLife(p);render();await sleep(400);finishCast(p);
  }else if(c.print==="SD04-016"){
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);
    await showCast(p,inst);
    const top=P.deck[0];
    await reveal(top,{title:`ใบดำใบแดง: สอดแนมของ${PN(p)}`,owner:p});
    if(isAv(top)&&isKon(top)&&(C(top).cost||0)<=3&&fieldRoom(p)&&top.print!=="SD03-003")await summonFree(p,top,"deck");
    else{toBottom(p,[top]);log(`ใบดำใบแดง: ${C(top).name} ไม่เข้าเงื่อนไข ใส่ใต้ Deck`,"sys");}
    finishCast(p);
  }else if(c.print==="SD04-019"){
    const t=await ag.pickUnit("ถาดหลุม: เลือก Avatar ฝ่ายเราที่จะสวมใส่",P.field.slice(),{kind:"equip",cancellable:true});
    if(!t||!P.field.includes(t)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Modification=true;render();await aiCastReveal(p,inst);await modCastShow(p,inst);
    t.mods.push({uid:inst.uid,print:inst.print,own:p});log(`${PN(p)}ให้ ${C(t).name} สวมใส่ ถาดหลุม`,cls);render();await pulseFx(t.uid);
    await flipTrays(p);
  }else if(c.print==="SD04-020"){
    takeFromHand(p,uid);P.used.Land=true;render();await aiCastReveal(p,inst);
    placeLand(p,inst);log(`${PN(p)}วาง Land เขาชนไก่`,cls);render();await sleep(450);
  }else if(c.print==="SD03-016"){
    const cands=P.hand.filter(i=>i.uid!==uid&&isAv(i)&&isHellSym(i));
    const d=await ag.pickHandCard("กระทะทองแดง: เลือก Avatar นรก บนมือที่จะส่งลงนรก",cands,{cancellable:true});
    if(!d||!P.hand.includes(d)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);
    await showCast(p,inst);
    takeFromHand(p,d.uid);toHell(p,d);log(`${PN(p)}ใช้ กระทะทองแดง ส่ง ${C(d).name} ลงนรก`,cls);render();await sleep(250);
    await mill(p,2,"SD03-016");if(G.over)return true;
    const n=await drawCards(p,2,"กระทะทองแดง");log(`${PN(p)}จั่ว ${n} ใบ`,cls);
    finishCast(p);
  }else if(c.print==="SD03-017"){
    const seen=new Set(),pool=P.deck.filter(i=>isAv(i)&&isNiray(i)&&(C(i).cost||0)<=4&&!seen.has(C(i).name)&&seen.add(C(i).name));
    const pk=await ag.pickCards("บัญชีหนังหมา: เลือก นายนิรยบาล (Cost 4 หรือต่ำกว่า) จาก Deck ขึ้นมือ",pool,{min:1,max:1,prefer:"high",cancellable:true});
    const got=pk&&pk[0];if(!got||!P.deck.includes(got)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);
    await showCast(p,inst);
    P.deck.splice(P.deck.indexOf(got),1);P.hand.push(got);shuffle(P.deck);
    P.noPay=P.noPay||[];if(!P.noPay.includes(C(got).name))P.noPay.push(C(got).name);
    log(`${PN(p)}ใช้ บัญชีหนังหมา นำ ${C(got).name} ขึ้นมือ (ชื่อนี้ใช้เป็น Cost ไม่ได้จนจบเกม)`,cls);
    await lookShow(p,`${PN(p)}ค้นหาจาก Deck: บัญชีหนังหมา`,[got],{[got.uid]:"ขึ้นมือ"});
    render();await sleep(350);finishCast(p);
  }else if(c.print==="SD03-019"){
    takeFromHand(p,uid);P.used.Land=true;render();await aiCastReveal(p,inst);
    placeLand(p,inst);
    log(`${PN(p)}วาง Land สิมพลีนรก (Avatar นรก ทุกใบ POWER +1)`,cls);
    render();await sleep(450);
  }else if(c.print==="SD02-018"){
    const cands=P.hand.filter(i=>i.uid!==uid&&isAv(i)&&isTrio(i));
    const d=await ag.pickHandCard("บำเพ็ญประโยชน์: เลือก กุ่ย / ฮอล / นาย บนมือที่จะส่งลงนรก",cands,{cancellable:true});
    if(!d||!P.hand.includes(d)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);
    log(`${PN(p)}ใช้ บำเพ็ญประโยชน์ ส่ง ${C(d).name} ลงนรก`,cls);
    await showCast(p,inst);
    takeFromHand(p,d.uid);toHell(p,d);render();await sleep(300);
    const n=await drawCards(p,2,"บำเพ็ญประโยชน์");log(`${PN(p)}จั่ว ${n} ใบ`,cls);
    finishCast(p);
  }else if(c.print==="SD02-020"){
    takeFromHand(p,uid);P.used.Land=true;render();await aiCastReveal(p,inst);
    placeLand(p,inst);
    log(`${PN(p)}วาง Land สมชาย ห้องเช่าถูกๆ (กุ่ย ฮอล นาย ที่โจมตี POWER +2)`,cls);
    render();await sleep(450);
  }else if(c.subtype==="Modification"&&isGenericMod(c)){
    const t=await ag.pickUnit(`${c.name}: เลือก Avatar ที่จะสวมใส่`,modCands(p,inst,u=>xModAllowed(inst,u)),{kind:"equip",cancellable:true});
    if(!t||!findUnit(t.uid)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Modification=true;render();await aiCastReveal(p,inst);await modCastShow(p,inst);t.mods.push({uid:inst.uid,print:inst.print,own:p});
    log(`${PN(p)}ให้ ${C(t).name} สวมใส่ ${c.name}${modPow(inst)?` (POWER +${modPow(inst)})`:""}`,cls);
    render();await pulseFx(t.uid);
  }else if(c.print==="SD01-018"){
    const cands=P.hand.filter(i=>i.uid!==uid&&isAv(i)&&isTep(i));
    const d=await ag.pickHandCard("ความยุติธรรมสำหรับนนทก: เลือก Avatar เทพ บนมือที่จะทิ้ง",cands,{cancellable:true});
    if(!d||!P.hand.includes(d)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);
    log(`${PN(p)}ใช้ ความยุติธรรมสำหรับนนทก ทิ้ง ${C(d).name}`,cls);
    await showCast(p,inst);
    takeFromHand(p,d.uid);toHell(p,d);render();await sleep(300);
    const n=await drawCards(p,2,"ความยุติธรรมสำหรับนนทก");log(`${PN(p)}จั่ว ${n} ใบ`,cls);
    finishCast(p);
  }else if(c.print==="SD01-019"){
    const list=allUnits().filter(isTep).filter(u=>canTarget(u,p));
    const t=await ag.pickUnit("ฮ่า ฮ่า ฮ่า: เลือก Avatar เทพ 1 ใบ POWER +2 จนจบเทิร์น",list,{kind:"buff",cancellable:true});
    if(!t||!findUnit(t.uid)||!P.hand.includes(inst))return false;
    takeFromHand(p,uid);P.used.Normal=true;render();await aiCastReveal(p,inst);
    await showCast(p,inst);
    t.buffs.push({v:2,src:"ฮ่า ฮ่า ฮ่า"});
    log(`${PN(p)}ใช้ ฮ่า ฮ่า ฮ่า ผมได้เลื่อนขั้น: ${C(t).name} POWER +2`,cls);
    finishCast(p);await pulseFx(t.uid);
  }else if(c.print==="SD01-020"){
    takeFromHand(p,uid);P.used.Land=true;render();await aiCastReveal(p,inst);
    placeLand(p,inst);
    log(`${PN(p)}วาง Land เขาไกรลาส (เทพทุกใบ POWER +1)`,cls);
    render();await sleep(450);
  }else if(XM[c.print]||isXNew(c)){if(!(await xCast(p,inst)))return false;
  }else return false;
  render();save();return true;
}
function attackCheck(p,aUid,target){
  if(G.over||G.active!==p||G.phase!=="battle")return "โจมตีได้เฉพาะ Battle Phase ของเรา";
  const a=G.players[p].field.find(x=>x.uid===aUid);
  if(!a)return "ไม่พบ Avatar ผู้โจมตี";
  if(a.tapped)return "Avatar ใบนี้นอนอยู่ (โจมตีไปแล้ว)";
  if((a.print==="SD04-004"||a.print==="BT02-029")&&!ridersOf(a).length)return "รถถังต้องมี Avatar สวมใส่ก่อนจึงจะโจมตีได้";
  if(a.print==="BT02-024"&&!noAbil(a))return "เสามงคล โจมตีไม่ได้";
  if(G.players[p].onlyBugAtk===G.turnNo&&!isBug(a))return "เทิร์นนี้โจมตีได้แค่ Avatar แมลง (แมลงปอทอด)";
  if(target==="life"&&prn(a)==="SD06-003"&&!controlsCamp(p))return "ทองเหม็น ตี LIFE ได้เมื่อเราควบคุม ค่ายบางระจัน";
  if(target==="life"&&a.borrowed!=null&&!a.watHold)return "Avatar ที่ยืมมา (ยืมมือสังหาร) ตี LIFE ไม่ได้";
  if(G.lands.some(l=>l.print==="BT01-049")&&(G.players[p].atkTurn===G.turnNo))return "มวยทะเลลลลลล: โจมตีได้แค่ 1 ตัวต่อเทิร์น";
  {const w=xAtkWhy(p,a,target);if(w)return w;}
  {const OF=G.players[opp(p)].field,tu=target&&target!=="life"&&OF.find(x=>x.uid===target);
   if(tu&&prn(tu)==="BT01-020"&&OF.some(x=>x!==tu&&hasSym(x,"ผี")))return "ศาลพระภูมิ เลือกเป็นเป้าโจมตีไม่ได้ (มี Avatar ผี ใบอื่นอยู่)";}
  const O=G.players[opp(p)];
  if(target==="life"){if(O.field.length&&!hasKW(a,"เตะไข่"))return "ตี LIFE ได้เมื่อฝ่ายตรงข้ามไม่มี Avatar (หรือ Avatar มีความสามารถ เตะไข่)";}
  else if(target&&!O.field.some(x=>x.uid===target)&&!(O.cons||[]).some(x=>x.uid===target))return "เป้าหมายไม่ถูกต้อง";
  return null;
}
async function attack(p,aUid,target){const r=await attackCore(p,aUid,target);await runTriggers();return r;}
async function attackCore(p,aUid,target){
  if(attackCheck(p,aUid,target))return false;
  const P=G.players[p],o=opp(p),O=G.players[o],cls=p===AI?"ai":"me";
  const a=P.field.find(x=>x.uid===aUid);
  // สามัคคี / แทงหลัง: untapped allies may lend their POWER to this attack
  const helpEl=P.field.filter(u=>u!==a&&!u.tapped&&(hasKW(u,"สามัคคี")||hasKW(u,"แทงหลัง"))&&!(u.print==="BT09-025"&&!hasName(a,"ธอร์")));
  let helpers=helpEl.length?((await agents[p].pickHelpers(a,target,helpEl))||[]):[];
  helpers=helpers.filter(h=>helpEl.includes(h));
  a.tapped=true;
  if(G.lands.some(l=>l.print==="BT01-049"))P.atkTurn=G.turnNo;
  // เขาไกรลาสเอียง: whoever declares an attack mills 2
  if(G.lands.some(l=>l.print==="BT01-047")&&!G.over){log("เขาไกรลาสเอียง: ฝ่ายที่ประกาศโจมตีธรณีสูบ 2 ใบ","sys");await mill(p,2,"BT01-047");if(G.over){render();return true;}}
  const stabbers=[];
  for(const h of helpers){
    if(!G.over&&hasKW(h,"สามัคคี")&&await kwAbilWindow(p,h,"สามัคคี")){h.tapped=true;log(`สามัคคี ของ ${C(h).name} ถูกยกเลิก — ไม่ได้เพิ่ม POWER`,"sys");render();continue;}
    const bs=!hasKW(h,"สามัคคี")&&hasKW(h,"แทงหลัง"),v=power(h,p)+(bs?1:0);
    h.tapped=true;a.buffs.push({v,src:(bs?"แทงหลัง ":"สามัคคี ")+C(h).name,fight:true});if(bs)stabbers.push(h);
    if(bs&&prn(h)==="SD07-006"&&isCol(a,"แดง")&&h.sunTurn!==G.turnNo){h.sunTurn=G.turnNo;h.tapped=false;log(`${C(h).name}: แทงหลังให้ Avatar สีแดง — กลับมาตื่น`,cls);}
    log(`${C(h).name} ${bs?"แทงหลัง":"สามัคคี"} ให้ ${C(a).name} POWER +${v}`,cls);
    if(!bs)await xHelped(p,a,h);
  }
  if(prn(a)==="SD01-002")a.buffs.push({v:2,src:"พระนารายณ์โจมตี"});
  if(prn(a)==="SD06-003")a.buffs.push({v:2,src:"ทองเหม็น ขวานคลั่ง"});
  // พี่เช 10 ล้อ / จ่าคอป: discard 1 when declaring an attack (once per turn)
  if((prn(a)==="BT02-004"||prn(a)==="BT02-005")&&a.decTurn!==G.turnNo&&P.hand.length&&!G.over){
    if(await agents[p].askYes(a,C(a).name+" ประกาศโจมตี",prn(a)==="BT02-004"?"ทิ้งการ์ด 1 ใบ เพื่อ POWER +2 จนจบเทิร์นไหม?":"ทิ้งการ์ด 1 ใบ เพื่อสอดแนม 3 ใบหาการ์ดหุ่นยนต์ไหม?",()=>P.hand.some(i=>keepValue(i,p)<2))){
      const d=await agents[p].pickHandCard("เลือกการ์ดที่จะทิ้ง",P.hand.slice(),{});
      if(d&&P.hand.includes(d)){a.decTurn=G.turnNo;takeFromHand(p,d.uid);toHell(p,d);
        if(prn(a)==="BT02-004"){a.buffs.push({v:2,src:"พี่เช 10 ล้อ"});log(`พี่เช 10 ล้อท่าอิฐ: POWER +2`,cls);}
        else await scoutPick(p,3,i=>hasSym(i,"หุ่นยนต์"),"จ่าคอป (หาการ์ดหุ่นยนต์)");
        render();}
    }
  }
  // 40ดีกรีแมน: the opponent picks the target
  if(prn(a)==="BT02-023"&&!G.over){
    const opts=[...O.field.filter(u=>!(prn(u)==="BT01-020"&&O.field.some(x=>x!==u&&hasSym(x,"ผี")))),...(O.cons||[])];
    if(opts.length&&O.field.length){
      let ch;if(isHum(o)){const w=await choose(o,"40ดีกรีแมน โจมตี: เราเป็นคนเลือกเป้าหมาย",[{label:"เลือก Avatar / Construct ของเราเป็นเป้า",v:1,ok:true,score:1},{label:"ให้โจมตี LIFE ของเรา",v:2,ok:true,score:0}]);
        if(w===2){ch=[];target="life";log(`40ดีกรีแมน: ${PN(o)}เลือกเป้าหมายเป็น LIFE`,"sys");render();}else ch=(await agents[o].pickCards("40ดีกรีแมน โจมตี: เราเป็นคนเลือกเป้าหมาย",opts,{min:1,max:1}))||[];}
      else ch=[opts.slice().sort((x,y)=>{const px=findCons(x.uid)?consPower(x):power(x,o),py=findCons(y.uid)?consPower(y):power(y,o);const wx=px>power(a,p)?-100:0,wy=py>power(a,p)?-100:0;return (wx+keepValue(x,o))-(wy+keepValue(y,o));})[0]];
      if(ch[0]){target=ch[0].uid;log(`40ดีกรีแมน: ${PN(o)}เลือกเป้าหมายเป็น ${C(ch[0]).name}`,"sys");render();}
    }
  }
  // ประกันชั้นต่ำ: mark the defender for this fight
  {const tu=target!=="life"&&findUnit(target)&&findUnit(target).u;if(tu&&tu.mods.some(m=>m.print==="BT02-055"))tu._ins=true;}
  if(prn(a)==="SD07-002")(a.perm=a.perm||[]).push({v:1,src:"เตียวหุย โจมตี"});
  const xev={target,cancel:false,noReact:false,noShield:false,by:p};
  if(!G.over)await xAtk(p,a,xev);target=xev.target;
  if(xev.cancel||!P.field.includes(a)||G.over){log("การโจมตีถูกยกเลิก","sys");if(P.field.includes(a))a.buffs=a.buffs.filter(b=>!b.fight);render();save();return true;}
  {const n=G.lands.filter(l=>l.print==="SD02-020").length;if(n&&isTrio(a))a.buffs.push({v:2*n,src:"สมชาย ห้องเช่าถูกๆ",fight:true});}
  render();await sleep(330);
  // นนทก นิ้วเพชร: declaring an attack on a เทพ destroys it
  if(prn(a)==="BT01-001"&&target!=="life"&&findUnit(target)&&isTep(findUnit(target).u)&&!G.over){
    log(`นนทก นิ้วเพชร ชี้นิ้ว! ทำลาย ${C(findUnit(target).u).name}`,cls);await hitFx([target]);await destroyUnits([target],"นนทก นิ้วเพชร");
    if(!findUnit(target)){a.buffs=a.buffs.filter(b=>!b.fight);render();save();return true;}
  }
  // โล่มนุษย์: the defender may make an untapped shield the new target
  const shields=a.sw===G.turnNo||xev.noShield?[]:O.field.filter(u=>!u.tapped&&hasKW(u,"โล่มนุษย์")&&u.uid!==target);
  if(shields.length&&!G.over){
    // ลิโป้ attacking: the defender must use โล่มนุษย์
    let sh=await agents[o].pickShield(a,target,shields);
    if(prn(a)==="SD07-007"&&(!sh||!shields.includes(sh))){sh=shields.slice().sort((x,y)=>keepValue(x,o)-keepValue(y,o))[0];log("ลิโป้: ฝ่ายตรงข้ามต้องใช้ โล่มนุษย์","sys");}
    const before=target;
    if(sh&&O.field.includes(sh)&&!sh.tapped){sh.tapped=true;await xShieldUsed(o,sh);if(prn(sh)==="SD05-004")sh.buffs.push({v:2,src:"คุณอังคณา โล่มนุษย์",fight:true});log(`${C(sh).name} ใช้ โล่มนุษย์ รับการโจมตีแทน`,o===AI?"ai":"me");target=sh.uid;render();await pulseFx(sh.uid);}
    // ลิโป้: the attack target changed during our turn — we may destroy one enemy Avatar
    if(target!==before&&P.field.some(x=>x.print==="SD07-007"&&!noAbil(x))&&!G.over){
      const cs=O.field.filter(u=>canTarget(u,p));
      if(cs.length&&await agents[p].askYes(P.field.find(x=>x.print==="SD07-007"),"ลิโป้: เป้าหมายถูกเปลี่ยน!","ทำลาย Avatar ฝ่ายตรงข้าม 1 ใบไหม?",()=>true)){
        const v=cs.length===1?cs[0]:await agents[p].pickUnit("ลิโป้: เลือก Avatar ฝ่ายตรงข้ามที่จะทำลาย",cs,{kind:"debuff"});
        if(v&&findUnit(v.uid)){await hitFx([v.uid]);await destroyUnits([v.uid],"ลิโป้");render();}
      }
    }
  }
  // คุณจิระ: when it attacks or is the target — +1 per tapped Avatar on the whole field until end of turn
  for(const [u,own] of [[a,p],[target!=="life"&&findUnit(target)?findUnit(target).u:null,o]]){
    if(!u||prn(u)!=="SD05-001")continue;
    const n=tappedCount();if(n){u.buffs.push({v:n,src:"คุณจิระ (นอน "+n+" ใบ)"});log(`${C(u).name}: POWER +${n} (Avatar นอนทั้งสนาม ${n} ใบ)`,own===AI?"ai":"me");render();await pulseFx(u.uid);}
  }
  // หนุมาน: +1 until end of turn when it fights
  {const tu=target!=="life"&&findUnit(target)&&findUnit(target).u;
   for(const u of [a,tu])if(u&&prn(u)==="SD09-001"&&G.players[u===a?p:o].field.some(x=>x.print==="SD09-002"))u.buffs.push({v:1,src:"หนุมาน ต่อสู้"});}
  // รัททาทุย พาหะ: whoever fights it gets -1 for this fight
  {const tu=target!=="life"&&findUnit(target)&&findUnit(target).u;
   // permanent: stays for as long as that Avatar is on the field
   if(tu&&prn(a)==="SD08-002"){(tu.perm=tu.perm||[]).push({v:-1,src:"รัททาทุย พาหะ"});log(`รัททาทุย พาหะ: ${C(tu).name} POWER -1 ถาวร`,"sys");}
   if(tu&&prn(tu)==="SD08-002"){(a.perm=a.perm||[]).push({v:-1,src:"รัททาทุย พาหะ"});log(`รัททาทุย พาหะ: ${C(a).name} POWER -1 ถาวร`,"sys");}}
  // พิภพรัททาทุย: attacking รัททาทุย +2 for the fight (both players)
  {const n=G.lands.filter(l=>l.print==="SD08-017"||l.print==="BT04-059").length;if(n&&isRat(a))a.buffs.push({v:2*n,src:"พิภพรัททาทุย",fight:true});}
  // ปืนฉมวก: attacking a tapped Avatar — wearer +1, target -1 for this fight
  {const tu=target!=="life"&&findUnit(target)&&findUnit(target).u;
   if(tu&&tu.tapped&&a.mods.some(m=>m.print==="SD05-017")){(a.perm=a.perm||[]).push({v:1,src:"ปืนฉมวก"});(tu.perm=tu.perm||[]).push({v:-1,src:"ปืนฉมวก"});log("ปืนฉมวก: ผู้โจมตี +1 / เป้าหมาย -1","sys");}}
  // นายนิรยบาล พ่อจีจ้า: when it attacks or is the target — ธรณีสูบ 2, POWER +1 until end of turn
  for(const [u,own] of [[a,p],[target!=="life"&&findUnit(target)?findUnit(target).u:null,o]]){
    if(!u||prn(u)!=="SD03-002"||G.over)continue;
    log(`${C(u).name} (อัตโนมัติ): ธรณีสูบ 2 ใบ POWER +1`,own===AI?"ai":"me");
    await mill(own,2,"SD03-002");if(G.over){render();return true;}
    if(G.players[own].field.includes(u)){u.buffs.push({v:1,src:"พ่อจีจ้า"});render();await pulseFx(u.uid);}
  }
  if(!P.field.includes(a)||(target!=="life"&&!findUnit(target)&&!findCons(target))){log("การโจมตีถูกยกเลิก","sys");render();save();return true;}
  // React window for the defender (e.g. สละเพื่อนเพื่อช่วยเพื่อน, ระเบิดVery Fat Man)
  // อู๊ดลูกเสือ: when it is attacked, sacrifice another of our Avatars to cancel the attack
  {const tu=target!=="life"&&findUnit(target)&&findUnit(target).u;
   if(tu&&prn(tu)==="BT01-005"&&!G.over){const fod=O.field.filter(x=>x!==tu);
     if(fod.length&&await agents[o].askYes(tu,"อู๊ดลูกเสือ ถูกโจมตี!","เซ่นไหว้ Avatar ใบอื่นฝ่ายเรา 1 ใบ เพื่อยกเลิกการโจมตีไหม?",()=>power(a,p)>power(tu,o)&&fod.some(x=>keepValue(x,o)<2.5))){
       const v=fod.length===1?fod[0]:await agents[o].pickUnit("อู๊ดลูกเสือ: เลือก Avatar ที่จะเซ่นไหว้",fod,{kind:"sacrifice"});
       if(v&&O.field.includes(v)){sacrifice(o,v);log(`อู๊ดลูกเสือ: เซ่นไหว้ ${C(v).name} — ยกเลิกการโจมตี`,o===AI?"ai":"me");a.buffs=a.buffs.filter(b=>!b.fight);render();save();return true;}
     }}}
  if(!G.over){
    const aw=xev.noReact?{cancelled:false}:await attackWindow(p,a,target);
    if(aw&&aw.retarget&&findUnit(aw.retarget))target=aw.retarget;
    const gone=(aw&&aw.cancelled)||!P.field.includes(a)||(target!=="life"&&!findUnit(target)&&!findCons(target));
    if(gone){log("การโจมตีถูกยกเลิก","sys");if(P.field.includes(a))a.buffs=a.buffs.filter(b=>!b.fight);render();save();return true;}
    // วานรร้อนรัก for the attacking side
    const hot=P.hand.find(i=>i.print==="SD09-017"),tu=target!=="life"&&findUnit(target)&&findUnit(target).u;
    const fodder=P.field.filter(u=>u!==a&&isWanorn(u));
    if(hot&&!P.used.React&&isWanorn(a)&&fodder.length&&!G.over){
      const need=tu&&power(a,p)<=power(tu,o)&&power(a,p)+2>power(tu,o);
      if(await agents[p].askYes(hot,"วานรร้อนรัก","เซ่นไหว้วานรอีกใบ ให้ "+C(a).name+" POWER +2 จนจบเทิร์นไหม?",()=>need&&fodder.some(u=>keepValue(u,p)<3))){
        const v=fodder.length===1?fodder[0]:await agents[p].pickUnit("วานรร้อนรัก: เลือกวานรที่จะเซ่นไหว้",fodder,{kind:"sacrifice"});
        if(v&&P.field.includes(v)&&P.hand.includes(hot)&&!(await reactCancel(p,hot))){P.used.React=true;takeFromHand(p,hot.uid);await showCast(p,hot);sacrifice(p,v);a.buffs.push({v:2,src:"วานรร้อนรัก"});log(`${PN(p)}ใช้ วานรร้อนรัก: ${C(a).name} POWER +2`,cls);finishCast(p);render();await pulseFx(a.uid);}
      }
    }
  }
  // อิน สไนเปอร์: using เตะไข่ costs one of our own Avatars
  if(target==="life"&&prn(a)==="SD06-002"&&O.field.length&&!G.over){
    const own=P.field.slice();
    const v=await agents[p].pickUnit("อิน สไนเปอร์ ใช้ เตะไข่: เลือก Avatar ฝ่ายเรา 1 ใบที่จะทำลาย",own,{kind:"sacrifice"});
    const vv=v&&P.field.includes(v)?v:own[0];await hitFx([vv.uid]);destroyUnit(vv.uid,"อิน สไนเปอร์ เตะไข่");render();
    if(!P.field.includes(a)){log("การโจมตีถูกยกเลิก","sys");render();save();return true;}
  }
  if(target!=="life"&&findUnit(target)&&!G.over)await xFight(a,p,findUnit(target).u,o);
  if(!P.field.includes(a)||G.over){render();save();return true;}
  const pa=power(a,p);
  if(target==="life"){
    log(`${C(a).name} (POWER ${pa}) โจมตี LIFE ของ${PN(o)}`,cls);
    await lungeFx(a.uid,document.querySelector(`#mat${o} .z-home`)||document.querySelector(`#life${o} .lifes`));
    const hj=a.hjNoLife===G.turnNo;a.hjNoLife=0;if(pa<=0||hj){log(hj?"ไฮแจ็ค ไฮรีเทิร์น: ไม่ทำความเสียหายกับ LIFE":"POWER 0 ไม่ทำความเสียหาย","sys");}
    else{
      const top=O.life.find(l=>!l.up);
      if(!top){render();endGame(p,`ตี LIFE สำเร็จขณะ${PN(o)}อยู่ในสถานะสาหัส`);return true;}
      await reveal(top,{title:`LIFE ของ${PN(o)}ถูกหงาย!`,owner:p,ms:2100,flyTo:`#table [data-uid="${top.uid}"]`,flyRotate:true,
        onClose:()=>{top.up=true;if(!xLifeMuted(a,p,top)&&(lifeDraws(top)||LIFE_FX.has(top.print)||LIFE_SUMMON[top.print]||XL[top.print])){O.pendingDraw++;(O.pendingLife=O.pendingLife||[]).push(top.uid);}render();}});
      await xLifeHit(p,a,top);if(G.over){render();return true;}
      log(LIFE_FX.has(top.print)||LIFE_SUMMON[top.print]?`หงาย LIFE "${C(top).name}" — ความสามารถทำงานใน Main Phase ถัดไปของ${PN(o)}`:lifeDraws(top)?`หงาย LIFE "${C(top).name}" — ${PN(o)}จะได้จั่ว 1 ใบใน Main Phase ถัดไป`:`หงาย LIFE "${C(top).name}" (ความสามารถของใบนี้ยังไม่ทำงานอัตโนมัติ)`,"sys");
      if(O.life.every(l=>l.up))log(`${PN(o)}เข้าสู่สถานะสาหัส! โดนตี LIFE อีกครั้งแพ้ทันที`,"sys");
      // กำแพงด่านสุดท้าย: our LIFE flipped with no Avatar on our side
      const wall=O.cons.find(k=>k.print==="SD06-020");
      if(wall&&!G.over&&!O.field.length&&!O.used.wall&&(O.hand.length||chidFree(o))){
        if(await agents[o].askYes(wall,"กำแพงด่านสุดท้าย","ทิ้งการ์ดบนมือ 1 ใบ เพื่อสอดแนมแล้วเรียกทหารค่ายบางระจันไหม?",()=>true)){
          const freeW=chidFree(o),d=freeW?null:await agents[o].pickHandCard("กำแพงด่านสุดท้าย: เลือกการ์ดบนมือที่จะทิ้ง",O.hand.slice(),{});
          if(freeW||(d&&O.hand.includes(d))){
            O.used.wall=true;if(d){takeFromHand(o,d.uid);toHell(o,d);}
            const n=1+(O.cons.some(k=>k.print==="SD06-019")?2:0),look=O.deck.slice(0,n);
            log(`กำแพงด่านสุดท้าย: ${PN(o)}ทิ้ง 1 ใบ สอดแนม ${look.length} ใบ`,o===AI?"ai":"me");
            await lookShow(o,`กำแพงด่านสุดท้าย: สอดแนม ${look.length} ใบ`,look,{},true);
            for(const c of look){
              if(hasCampText(c)&&(C(c).cost||0)<=4&&fieldRoom(o))await summonFree(o,c,"deck");
              else if(O.deck.includes(c)){O.deck.splice(O.deck.indexOf(c),1);O.hand.push(c);log(`${C(c).name} ขึ้นมือ${PN(o)}`,"sys");}
            }
            render();
          }
        }
      }
    }
  }else if(findCons(target)){
    const k=findCons(target).k,pc=consPower(k);
    log(`${C(a).name} (POWER ${pa}) โจมตี Construct ${C(k).name} (POWER ${pc})`,cls);
    await lungeFx(a.uid,document.querySelector(`#table [data-uid="${k.uid}"]`));
    if(pa>pc&&!(await xConsSave(k,o))){await hitFx([k.uid]);destroyCons(k.uid,"ถูกโจมตี");}
    else log("POWER ไม่มากกว่า Construct — ไม่มีอะไรเกิดขึ้น","sys");
  }else{
    const t=O.field.find(x=>x.uid===target);if(!t){log("เป้าหมายออกจากสนามแล้ว — การโจมตีจบลง","sys");await xAtkEnd(p,a);render();save();return true;}const pt=power(t,o);
    log(`${C(a).name} (POWER ${pa}) โจมตี ${C(t).name} (POWER ${pt})`,cls);
    await lungeFx(a.uid,document.querySelector(`#table [data-uid="${t.uid}"]`));
    let losers;
    if(pa===0&&pt===0)losers=[];
    else if(pa>pt)losers=[t.uid];
    else if(pt>pa)losers=[a.uid];
    else{const ah=hasKW(a,"ลูกฮึด"),th=hasKW(t,"ลูกฮึด");losers=ah&&!th?[t.uid]:th&&!ah?[a.uid]:[a.uid,t.uid];if(ah!==th)log("ลูกฮึด! ชนะเมื่อ POWER เท่ากัน","sys");}
    if(!losers.length)log("POWER 0 ทั้งคู่ ไม่มีอะไรเกิดขึ้น","sys");
    else{for(const id of losers){const v=findUnit(id);if(v){const w=v.u===a?t:a;const d=xBattleDest(w,v.u);if(d)v.u.xdest={d,by:v.u===a?o:p};}}await hitFx(losers);await destroyUnits(losers,losers.length>1?"เสมอ":"แพ้การต่อสู้");}
    await xAfterFight(a,p,t,o,pa,pt);
    t.baseFight=false;a.baseFight=false;t.swapFight=false;a.swapFight=false;
    // ดาบใบข้าว X: its wearer destroyed the other Avatar — draw 1
    for(const [u,own,foe] of [[a,p,t],[t,o,a]])
      if(!G.over&&G.players[own].field.includes(u)&&!findUnit(foe.uid)&&u.mods.some(m=>m.print==="SD06-017")){log(`ดาบใบข้าว X: ${PN(own)}จั่ว 1 ใบ`,"sys");await drawCards(own,1,"ดาบใบข้าว X");}
    // ธอร์: after destroying in battle, destroy an enemy Avatar whose POWER equals the difference
    if(prn(a)==="BT02-018"&&P.field.includes(a)&&!findUnit(t.uid)&&!G.over){const X=Math.abs(pa-pt),cs=O.field.filter(u=>power(u,o)===X&&canTarget(u,p));
      if(cs.length){const v=await chooseField(p,cs,`ธอร์: เลือก Avatar POWER ${X} ที่จะทำลาย`);if(v){log(`ธอร์ สายฟ้าฟาด! ทำลาย Avatar POWER ${X}`,cls);await hitFx([v.uid]);await destroyUnits([v.uid],"ธอร์");}}}
    // ช็อตกัน นัยนาวุธ: the wearer destroyed an Avatar in battle — flip the opponent's top LIFE
    for(const [u,own,foe] of [[a,p,t],[t,o,a]])if(G.players[own].field.includes(u)&&!findUnit(foe.uid)&&u.mods.some(m=>m.print==="BT02-057")&&!G.over){const L=G.players[opp(own)].life.find(l=>!l.up);if(L){L.up=true;log(`ช็อตกัน นัยนาวุธ: หงาย LIFE "${C(L).name}" ของ${PN(opp(own))}`,"sys");render();}}
    // พยาบาล เอ๋: attacked and survived — flip one of our LIFE back
    if(prn(t)==="BT02-027"&&findUnit(t.uid)&&!G.over)healLife(o);
    // ประกันชั้นต่ำ goes to Hell once its wearer has been attacked
    if(t._ins){delete t._ins;const ins=t.mods.find(m=>m.print==="BT02-055");if(ins&&findUnit(t.uid)){t.mods=t.mods.filter(m=>m!==ins);toHell(o,ins);log("ประกันชั้นต่ำ ใช้แล้ว — ลงนรก","sys");}}
    // ตีพ่อ: destroyed an enemy in Battle — may stand up again, once per turn
    if(P.field.includes(a)&&!findUnit(t.uid)&&a.tapped&&a.mods.some(m=>m.print==="BT01-046")&&a.tipo!==G.turnNo&&!G.over){
      if(await agents[p].askYes(a,"ตีพ่อ: ทำลายได้สำเร็จ!","ให้ "+C(a).name+" กลับมาตื่นไหม? (เทิร์นละครั้ง)",()=>true,{yes:"ตื่น",no:"ไม่"})){a.tipo=G.turnNo;a.tapped=false;log(`ตีพ่อ: ${C(a).name} กลับมาตื่น`,cls);render();await pulseFx(a.uid);}
    }
    const red=P.field.includes(a)&&!findUnit(t.uid)&&a.mods.find(m=>m.print==="SD04-003");
    if(red&&!G.over){
      const more=ridersOf(a).length>1||prn(a)!=="SD04-004";
      if(await agents[p].askYes(red,"จ่าแดงเดือด: ทำลายได้สำเร็จ!",`ทำลาย จ่าแดงเดือด ให้ ${C(a).name} กลับมาตื่นไหม?`,()=>more,{yes:"ใช้",no:"ไม่ใช้"})){
        a.mods=a.mods.filter(m=>m!==red);toHell(p,red);a.tapped=false;log(`จ่าแดงเดือด ลงนรก — ${C(a).name} กลับมาตื่น`,cls);render();await pulseFx(a.uid);
      }
    }
  }
  // fight-only POWER on everyone else goes away too
  for(const u of allUnits())if(u!==a)u.buffs=u.buffs.filter(b=>!b.fight);
  // ไพรมอล: after attacking, sacrifice another รัททาทุย to stand up again
  if(P.field.includes(a)&&prn(a)==="SD08-001"&&a.tapped&&!G.over){
    const cs=P.field.filter(u=>u!==a&&isRat(u));
    if(cs.length&&await agents[p].askYes(a,"ไพรมอล รัททาทุย โจมตีแล้ว","เซ่นไหว้รัททาทุยฝ่ายเรา 1 ใบ เพื่อกลับมาตื่นไหม?",()=>cs.some(u=>keepValue(u,p)<2.5)&&G.players[o].field.length+1>0)){
      const v=cs.length===1?cs[0]:await agents[p].pickUnit("ไพรมอล: เลือกรัททาทุยที่จะเซ่นไหว้",cs,{kind:"sacrifice"});
      if(v&&P.field.includes(v)){sacrifice(p,v);a.tapped=false;log(`ไพรมอล เซ่นไหว้ ${C(v).name} — กลับมาตื่น`,cls);render();await pulseFx(a.uid);await ratSacReact(p,v);}
    }
  }
  // คุณเค้นท์: survived its attack, another บึงทมิฬ People with it — roll a die, odd = stand up again
  if(P.field.includes(a)&&target!=="life"&&prn(a)==="SD05-002"&&a.kentTurn!==G.turnNo&&P.field.some(u=>u!==a&&isPeople(u))&&!G.over){
    a.kentTurn=G.turnNo;const dd=await rngDie(G.players.indexOf(P),"คุณเค้นท์");
    log(`คุณเค้นท์ ทอยลูกเต๋าได้ ${dd}${dd%2?" (คี่) — กลับมาตื่น":" (คู่)"}`,cls);
    if(dd%2){a.tapped=false;render();await pulseFx(a.uid);}
  }
  // end of this attack: lent POWER goes away; a different-colour backstabber takes the attacker down
  if(P.field.includes(a)){
    a.buffs=a.buffs.filter(b=>!b.fight);
    const bad=stabbers.filter(h=>!colorsOf(h).some(c=>isCol(a,c)));
    if(bad.length){await hitFx([a.uid]);await destroyUnits([a.uid],"แทงหลัง โดย "+C(bad[0]).name);}
  }
  await xAtkEnd(p,a);
  render();save();return true;
}
async function startTurn(){
  if(G.over)return;
  const p=G.active,P=G.players[p];
  G.phase="draw";G.players[0].used={};G.players[1].used={};
  for(const u of P.field)if(!(u.noWake>=G.turnNo)&&!(u.ccLockBy&&findUnit(u.ccLockBy))&&!chakraLock(u))u.tapped=false;else if(u.tapped&&chakraLock(u))log(`${nm(u)} ยังไม่ตื่น (ปืนจักรวุทธ)`,"sys");else if(u.tapped)log(`${nm(u)} ยังไม่ตื่น${u.noWake>=G.turnNo?" (น้ำซุปชาบู)":""}`,"sys");
  G.drawLeft=G.turnNo===1?2:(P.hand.length<3?3-P.hand.length:1);
  log(`— เทิร์น ${G.turnNo}: ${PN(p)} —`,"sys");
  render();save();showBanner(`ตาของ${PN(p)}`,`เทิร์น ${G.turnNo} · DRAW PHASE`,p);await sleep(1000);
  await continueDraw();
}
async function continueDraw(){
  const p=G.active,P=G.players[p],g=G;
  if(G.drawLeft>0){
    if(!P.queenAsked){P.queenAsked=true;const q=P.deck.find(i=>i.print==="BT01-008");
      if(q&&await agents[p].askYes(q,"รัททาทุย นางพญา","Draw Phase แรก: นำนางพญาจาก Deck ขึ้นมือแทนการจั่ว 1 ใบไหม?",()=>true,{yes:"นำขึ้นมือ",no:"จั่วตามปกติ"})){P.deck.splice(P.deck.indexOf(q),1);P.hand.push(q);shuffle(P.deck);G.drawLeft--;log(`${PN(p)}นำ รัททาทุย นางพญา ขึ้นมือแทนการจั่ว 1 ใบ`,p===AI?"ai":"me");render();}}
    await xDrawPhase(p);
    const h0=P.hand.slice();const got=G.drawLeft>0?await drawCards(p,G.drawLeft,"Draw Phase"):0;
    await xAfterDraw(p,P.hand.filter(i=>!h0.includes(i)));
    log(`${PN(p)}จั่ว ${got} ใบ`,p===AI?"ai":"me");
    for(const u of [...P.field.filter(x=>x.print==="BT02-024"&&!noAbil(x)),...(P.field.some(x=>x.print==="BT06-033")?mzOf(p).filter(e=>e.print==="BT02-024"):[])])if(!G.over){log("เสามงคล: จั่วเพิ่ม 1 ใบ","sys");await drawCards(p,1,"เสามงคล");}
  }
  G.drawLeft=0;if(G.over)return;
  G.phase="main";render();showBanner("MAIN PHASE",PN(p),p);await sleep(500);if(G!==g)return;
  if(P.pendingDraw){
    const k=P.pendingDraw,list=(P.pendingLife||[]).map(id=>P.life.find(l=>l.uid===id)).filter(Boolean);
    P.pendingDraw=0;P.pendingLife=[];
    await sleep(350);
    for(let i=0;i<k&&!G.over;i++){
      const l=list[i];
      if(l)await reveal(l,{title:`ความสามารถ LIFE ของ${PN(p)}`,owner:p,ask:`${C(l).name}: ${String(C(l).text||"").replace(/\n+/g," ")}`});
      if(l&&l.print==="SD06-022"){P.consBuffNext=(P.consBuffNext||0)+1;log(`ผล LIFE "${C(l).name}": Construct ของ${PN(p)}จะ POWER +1 ตอนเริ่ม Battle Phase`,"sys");}
      else if(l&&LIFE_SUMMON[l.print]){
        const col=LIFE_SUMMON[l.print],pool=P.hand.filter(i=>isAv(i)&&(col==="*"||isCol(i,col))&&(C(i).cost||0)<=4&&i.print!=="SD03-003");
        const pk=pool.length&&fieldRoom(p)?await agents[p].pickCards(`${C(l).name}: อัญเชิญ Avatar${col==="*"?"":" สี"+col} (Cost 4 หรือต่ำกว่า) จากมือ (ไม่บังคับ)`,pool,{min:0,max:1,prefer:"high"}):null;
        if(pk&&pk[0])await summonFree(p,pk[0],"hand");
        else log(`ผล LIFE "${C(l).name}": ไม่ได้อัญเชิญ`,"sys");
      }
      else if(l&&(l.print==="SD09-023"||l.print==="SD09-024")){
        if(wanornHell(p).length>=4){log(`ผล LIFE "${C(l).name}": นรกมีวานร 4 ใบขึ้นไป — อัญเชิญ Token วานร`,"sys");await summonToken(p,1);}
        else log(`ผล LIFE "${C(l).name}": วานรในนรกไม่ถึง 4 ใบ`,"sys");
      }
      else if(l&&XL[l.print]){await xLifeRun(p,l);}
      else if(l&&l.print==="SD08-022"){
        const pool=P.hell.filter(i=>isAv(i)&&(C(i).cost||0)<=2&&i.print!=="SD03-003");
        const pk=pool.length&&fieldRoom(p)?await agents[p].pickCards("ไม่นะ มณโท !: อัญเชิญ Avatar Cost 2 หรือต่ำกว่า จากนรก",pool,{min:1,max:1,prefer:"high"}):null;
        if(pk&&pk[0])await summonFree(p,pk[0],"hell");else log("ผล LIFE: ไม่มี Avatar ที่อัญเชิญได้","sys");
      }
      else if(l&&l.print==="SD06-023"){
        const pool=P.hell.filter(i=>C(i).type==="Construct");
        const pk=pool.length?await agents[p].pickCards("ไม่นะ บุญช่วย!: เลือก Construct จากนรกขึ้นมือ",pool,{min:1,max:1,prefer:"high"}):null;
        const got=pk&&pk[0];if(got&&P.hell.includes(got)){P.hell.splice(P.hell.indexOf(got),1);P.hand.push({uid:got.uid,print:got.print});log(`ผล LIFE: ${PN(p)}นำ ${C(got).name} จากนรกขึ้นมือ`,"sys");}
        else log("ผล LIFE: ไม่มี Construct ในนรก","sys");
      }else if(l&&l.print==="SD06-024"){
        const look=P.deck.slice(0,5),ok=look.filter(i=>C(i).type==="Construct");
        await lookShow(p,`ท่านผู้นำตายแล้ว!: สอดแนม ${look.length} ใบ`,look);
        const pk=ok.length?await agents[p].pickCards("ท่านผู้นำตายแล้ว!: เลือก Construct ขึ้นมือ",ok,{min:1,max:1,prefer:"high"}):null;
        const got=pk&&pk[0];if(got&&P.deck.includes(got)){P.deck.splice(P.deck.indexOf(got),1);P.hand.push(got);log(`ผล LIFE: ${PN(p)}นำ ${C(got).name} ขึ้นมือ`,"sys");}
        const rest=look.filter(c=>c!==got&&P.deck.includes(c));
        const ord=rest.length>1?await agents[p].orderCards("ท่านผู้นำตายแล้ว!: เรียงการ์ดที่จะใส่ใต้ Deck",rest):rest;
        const fin=ord&&ord.length===rest.length?ord:rest;toBottom(p,fin);
        await lookShow(p,`${PN(p)}: ท่านผู้นำตายแล้ว!`,[...(got?[got]:[]),...fin],lkMarks(got,"ขึ้นมือ",fin,"ใต้ Deck",true));
      }else{
        const got=await drawCards(p,1,"ผลของ LIFE Card");
        log(`ผล LIFE "${l?C(l).name:"LIFE"}": ${PN(p)}จั่ว ${got} ใบ`,"sys");
      }
      await sleep(250);
    }
    if(G.over)return;
  }
  await flipTrays(p);
  await mainStartTriggers(p);if(G.over)return;
  await xPhase("mstart",p);if(G.over)return;
  render();save();
  if(p===AI&&G===g)runAI();
}
async function goBattle(){
  if(G.phase!=="main"||G.over||!canBattle())return;
  G.phase="battle";log(`${PN(G.active)}เข้า Battle Phase`,"sys");render();save();showBanner("BATTLE PHASE",PN(G.active),G.active);await sleep(600);
  const BP=G.players[G.active];
  await xPhase("bstart",G.active);
  if(BP.consBuffNext){const n=BP.consBuffNext;BP.consBuffNext=0;for(const k of BP.cons||[])k.permBuff=(k.permBuff||0)+n;log(`Construct ทุกใบของ${PN(G.active)} POWER +${n} (LIFE ไม่นะ ทองเหม็น!)`,"sys");render();}
}
async function endTurn(){
  if(G.over)return;const g0=G;
  const p=G.active,P=G.players[p];
  G.phase="end";render();showBanner("END PHASE",PN(p),p);await sleep(500);
  if(P.hand.length>7){
    const n=P.hand.length-7;const ds=await agents[p].discardTo7(n);
    for(const d of ds){takeFromHand(p,d.uid);toHell(p,d);}
    log(`${PN(p)}ทิ้งการ์ดให้เหลือ 7 ใบ (ทิ้ง ${ds.length} ใบ)`,"sys");render();await sleep(400);
  }
  for(const u of G.players[p].field.slice())if(u.print==="BT02-017"&&!noAbil(u)){const P2=G.players[p];P2.field=P2.field.filter(x=>x!==u);for(const m of u.mods)toHell(p,m);P2.deck.push({uid:u.uid,print:u.print});log("แรงงานทาสออฟฟิศ กลับไปใต้ Deck","sys");}
  for(const u of allUnits().slice())if(u.doomTurn===G.turnNo&&findUnit(u.uid)){log(`${C(u).name} จะถูกทำลายตอน End Phase`,"sys");{const _x=G.xsrc;if(u.doomMagic)G.xsrc={p:G.active,kind:"magic",print:u.doomMagic};try{await destroyUnits([u.uid],"ความกล้าหาญ");}finally{G.xsrc=_x;}}await runTriggers();}
  for(const u of G.players[p].field)if(prn(u)==="BT01-007"){u.permPow=(u.permPow||0)+1;log(`แม่กบ: POWER +1 (สะสม ${u.permPow})`,"sys");}
  for(const u of allUnits())if(u.tapped&&wakeOK(u)&&u.mods.some(m=>m.print==="BT01-043")){u.tapped=false;log(`น้ำชูกำลัง: ${C(u).name} กลับมาตื่น`,"sys");}
  for(const l of G.lands.slice())if(l.print==="BT01-049"&&l.placedTurn!=null&&G.turnNo-l.placedTurn>=3){G.lands.splice(G.lands.indexOf(l),1);toHell(l.owner,l);log("มวยทะเลลลลลล ครบ 4 เทิร์น — ลงนรก","sys");}
  // ยืมมือสังหาร: borrowed Avatars return to their owner
  for(const q of [0,1]){const Q=G.players[q];for(const u of Q.field.slice())if(u.borrowed!=null&&!u.watHold){const b=u.borrowed;Q.field=Q.field.filter(x=>x!==u);delete u.borrowed;
    if(fieldRoom(b)){G.players[b].field.push(u);log(`${C(u).name} กลับไปหา${PN(b)}`,"sys");}else{for(const m of u.mods)toHell(b,m);toHell(b,{uid:u.uid,print:u.print});log(`${C(u).name} กลับไม่ได้ (สนามเต็ม) — ลงนรก`,"sys");}}}
  for(const u of allUnits())if(u.tbuffs)u.tbuffs=u.tbuffs.filter(b=>b.until>G.turnNo);
  // วิญญาณวีรชน: summoned Avatars leave at the end of the opponent's next turn
  for(const q of [0,1]){const Q=G.players[q];for(const u of Q.field.slice())if(u.expire!=null&&u.expire<=G.turnNo){Q.field=Q.field.filter(x=>x!==u);for(const m of u.mods)toHell(q,m);toHell(q,{uid:u.uid,print:u.print});log(`${C(u).name} (วิญญาณวีรชน) ลงนรก`,"sys");}}
  await xPhase("end",p);if(G.over)return;
  await xEndCleanup(p);
  for(const Q of G.players)for(const k of Q.cons||[])k.buffs=[];
  for(const u of allUnits())u.buffs=[];
  if(G!==g0)return;
  G.active=opp(p);G.turnNo++;
  await startTurn();
}
