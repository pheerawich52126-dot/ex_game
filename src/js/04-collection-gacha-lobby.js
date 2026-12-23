/**
 * ============================================================================
 * 04-collection-gacha-lobby.js (ต้นฉบับ index.html บรรทัด 7670–9535)
 * ============================================================================
 * หน้าที่:
 *   ระบบเศรษฐกิจในเกม (คลังการ์ด, เหรียญ, สุ่มกาชา, ชมรมเกลือ), หน้าจอหลัก (Home Lobby),
 *   หน้าจอแอดมิน (Admin Panel), และชุดการ์ด KD01–KD04 + ODY1
 *
 * หลักการทำงาน:
 *   - Collection & Gacha (loadColl, saveColl, gachaRoll, gachaPull, GA_BOXES):
 *     * เก็บจำนวนการ์ดที่ครอบครอง เหรียญ และแต้ม Pity แยกตามกล่อง (กล่องทั่วไป และกล่องรายชุด BT)
 *     * การ์ดซ้ำเกินโควตาจะถูกย่อยเป็น "การ์ดเกลือ" (salt) เพื่อนำไปแลกการ์ดที่ต้องการใน "ชมรมเกลือ"
 *   - Home Lobby & Full-screen Pages: ควบคุมเมนูหลัก กระเป๋า เด็คลิสต์ ประวัติการแข่งขัน และหน้า Redeem Code
 *   - Admin Panel (#tcAdminMenu): หน้าต่างจัดการผู้เล่น แก้ไขสถิติ/เหรียญ/XP และส่งของขวัญ (Gift)
 *   - ชุดการ์ด KD01–KD04 และ ODY1 (12 ใบใหม่) + ปุ่ม "สั่งใช้" ของ Land และเวทสวมใส่บนกระดาน
 *
 * สัญลักษณ์สำคัญ:
 *   loadColl, saveColl, ownedN, gachaRoll, gachaPull, renderGacha, rewardRoll, GA_BOXES
 * ============================================================================
 */

/* ================= collection, coins and the card gacha ================= */
const COLL_KEY="botcg-coll",GACHA_COST={1:25,4:100,10:250},WIN_COIN={normal:20,hard:40};
const DUP_REFUND={C:5,R:15,SR:40,UR:100,SEC:300};
const GACHA_RATES=[["SEC",.005],["UR",.035],["SR",.11],["R",.25],["C",.6]];
/* a SEC pull is then split into its class; every 50 cards without one guarantees one */
const SEC_SPLIT=[["USEC",.10],["PR",.15],["CPR",.15],["SECR",.60]],SEC_PITY=50,SEC_TIER=new Set(["SECR","PR","CPR","USEC"]);
const SPEC_KEYS=["SD01-005-PR","SD01-005-CPR","SD02-005-PR","SD02-005-CPR","SD03-005-PR","SD03-005-CPR","SD04-005-PR","SD04-005-CPR","SD05-006-PR","SD05-006-CPR","SD06-001-PR","SD06-001-CPR","SD07-007-PR","SD07-007-CPR","SD08-001-PR","SD08-001-CPR","BT01-001-CPR","BT01-001-PR","BT02-001-PR","BT02-001-CPR","BT03-028-PR","BT03-028-CPR","BT04-020-PR","BT04-020-CPR","BT05-011-PR","BT05-011-CPR","BT06-022-PR","BT06-022-CPR","BT07-023-PR","BT07-023-CPR","BT08-023-PR","BT08-023-CPR","BT09-001-PR","BT09-001-CPR","BT10-005-PR","BT10-005-CPR","BT03-035-USEC","BT01-017-USEC","SD01-001-USEC","SD01-002-USEC","SD01-003-USEC","BT02-008-USEC","BT01-041-USEC","BT04-046-USEC","BT07-006-USEC","BT07-013-USEC","BT05-017-USEC","BT08-020-USEC","BT05-046-USEC","BT05-058-USEC","BT06-053-USEC","BT06-003-USEC","BT06-004-USEC","KD01-001-PR","KD01-001-CPR","KD02-001-PR","KD02-001-CPR","KD03-001-PR","KD03-001-CPR","KD04-012-PR","KD04-012-CPR"];
const altKey=(p,rare)=>rare==="SECR"?p+"-SCR":p+"-"+rare;
/* ชมรมเกลือ: a duplicate pull becomes a salt card of its rank; enough salt buys one card of that rank (SEC classes kept apart) */
const SALT_NEED={C:15,R:15,SR:10,UR:10,SECR:5,PR:5,CPR:5,USEC:5},SALT_MAIN=["C","R","SR","UR"],SALT_SEC=["SECR","PR","CPR","USEC"];
function loadColl(){let c=null;try{c=JSON.parse(localStorage.getItem(COLL_KEY)||"null");}catch(e){}if(!c||typeof c!=="object")c={};
  c.cards=c.cards||{};c.secr=c.secr||{};c.alts=c.alts||{};c.salt=c.salt||{};if(typeof c.pity!=="number")c.pity=0;if(typeof c.coins!=="number")c.coins=1000;c.pulls=c.pulls||0;return c;}
/* puts a pulled card into the collection: a new card is kept, a duplicate turns into a salt card */
function grantPull(c,r){r.isNew=SEC_TIER.has(r.rare)?!ownedAlt(r.print,r.rare,c):!ownedN(r.print,c);
  if(!r.isNew){r.salt=r.rare;c.salt[r.rare]=(c.salt[r.rare]||0)+1;}
  else if(r.rare==="SECR")c.secr[r.print]=1;else if(SEC_TIER.has(r.rare))c.alts[r.print+"-"+r.rare]=1;else c.cards[r.print]=1;return r;}
const saltTag=k=>`<span class="sl-mini t-${k}" aria-hidden="true"></span>การ์ดเกลือ ${k}`;
function tcUpdateAllCoinsUI(){try{const curCoins=(typeof loadColl==="function")?loadColl().coins:1000;const formatted=(typeof fmtCoin==="function")?fmtCoin(curCoins):String(curCoins);const homePill=document.querySelector("#home .hm-pill.coin b");if(homePill)homePill.textContent=formatted;const allChips=document.querySelectorAll(".coin-chip b,.hm-pill.coin b,.pr-coin b");allChips.forEach(el=>{el.textContent=formatted;});}catch(e){}}
function saveColl(c){try{localStorage.setItem(COLL_KEY,JSON.stringify(c));if(typeof tcUpdateAllCoinsUI==="function")tcUpdateAllCoinsUI();if(typeof tcSyncActiveAccountData==="function")tcSyncActiveAccountData(false);}catch(e){}}
const ownedN=(p,c)=>{c=c||loadColl();return (c.cards[p]||0)+(c.secr[p]||0)+(c.alts[p+"-PR"]||0)+(c.alts[p+"-CPR"]||0)+(c.alts[p+"-USEC"]||0)+(c.alts[p+"-PRMO"]||0);};
const ownedAlt=(p,rare,c)=>rare==="SECR"?(c.secr[p]||0):(c.alts[p+"-"+rare]||0);
const fmtCoin=n=>Number(n||0).toLocaleString("th-TH");
const coinIcon=`<img class="coin-ic" src="${CASH_SRC}" alt="" aria-hidden="true">`;
const coinChip=n=>`<span class="coin-chip">${coinIcon}<b>${fmtCoin(n)}</b></span>`;
/* a deck can be played in Hard mode only with cards the player owns */
function deckMissing(d){const c=loadColl(),need={};for(const [p,q] of d.main)need[p]=(need[p]||0)+q;for(const p of d.life)need[p]=(need[p]||0)+1;
  let miss=0;for(const p of Object.keys(need))if(!ownedN(p,c))miss++;return miss;}
/* ---- pulls ---- */
let GA_POOLS=null;
function gachaPools(){if(GA_POOLS)return GA_POOLS;const pools={};for(const c of CARD_DB)if(c.type!=="Token"&&c.rare)(pools[c.rare]=pools[c.rare]||[]).push(c.print);pools.SECR=CARD_DB.filter(c=>c.scr).map(c=>c.print);
  for(const r of ["PR","CPR","USEC"])pools[r]=SPEC_KEYS.filter(k=>k.endsWith("-"+r)).map(k=>k.slice(0,-(r.length+1))).filter(p=>CARDS[p]);return GA_POOLS=pools;}
const pickW=list=>{let r=Math.random();for(const [k,w] of list){if(r<w)return k;r-=w;}return list[list.length-1][0];};
/* v155: a BT box draws only that set; a SEC class the set does not have becomes its Secret Rare */
const GA_SETP={};
/* v166: the gold SD-KD box draws from every Starter Deck (SD) and KD card */
const gaInBox=(set,p)=>set==="SDKD"?/^(SD|KD|ODY)[0-9]/.test(p):p.startsWith(set+"-");
function gaSetPools(set){if(GA_SETP[set])return GA_SETP[set];const all=gachaPools(),o={};for(const k of Object.keys(all))o[k]=all[k].filter(p=>gaInBox(set,p));return GA_SETP[set]=o;}
function gachaRoll(forceSec,set){const pools=set?gaSetPools(set):gachaPools();let rare=forceSec?"SEC":pickW(GACHA_RATES);
  if(rare==="SEC")rare=pickW(SEC_SPLIT);if(!(pools[rare]&&pools[rare].length))rare=SEC_TIER.has(rare)&&pools.SECR&&pools.SECR.length?"SECR":"C";
  const pool=pools[rare]&&pools[rare].length?pools[rare]:(set&&Object.values(pools).find(L=>L&&L.length))||gachaPools().C;return {rare,print:pool[Math.floor(Math.random()*pool.length)],pity:!!forceSec};}
const GA={res:[],open:[],busy:false,box:null};
/* v155: boxes — กล่องทั่วไป (every card, 25 / 100) or one BT set (50 / 200); each box keeps its own SEC count */
const GA_BOXES=["ALL","SDKD","BT01","BT02","BT03","BT04","BT05","BT06","BT07","BT08","BT09","BT10","BT11"],GA_BTCOST={1:50,4:200,10:500};
const gaSet=()=>GA.box&&GA.box!=="ALL"?GA.box:null;
const gaCost=(n,k)=>((k||GA.box)&&(k||GA.box)!=="ALL"?GA_BTCOST:GACHA_COST)[n];
const gaPity=c=>{const b=gaSet();return b?((c.pityBox||{})[b]||0):c.pity;};
const gaBoxName=k=>k==="ALL"?"กล่องทั่วไป":k==="SDKD"?"กล่อง SD-KD":"กล่อง "+k;
function gachaPull(n){const c=loadColl(),cost=gaCost(n),bx=gaSet();if(c.coins<cost||GA.busy)return false;GA.title=null;c.coins-=cost;c.pulls+=n;c.pityBox=c.pityBox||{};
  GA.res=Array.from({length:n},()=>{let r;if(bx){c.pityBox[bx]=(c.pityBox[bx]||0)+1;r=gachaRoll(c.pityBox[bx]>=SEC_PITY,bx);if(SEC_TIER.has(r.rare))c.pityBox[bx]=0;}
    else{c.pity++;r=gachaRoll(c.pity>=SEC_PITY);if(SEC_TIER.has(r.rare))c.pity=0;}return grantPull(c,r);});
  saveColl(c);GA.open=GA.res.map(()=>false);GA.deal=Date.now();GA.id=(GA.id||0)+1;return true;}
const RARE_LABEL={C:"COMMON",R:"RARE",SR:"SUPER RARE",UR:"ULTRA RARE",SECR:"SECRET RARE"};
function gachaLight(){const body=$("pgBody");if(!body||body.dataset.gaid!==String(GA.id||0)||!body.querySelector(".ga-ctl"))return false;const c=loadColl(),allOpen=GA.res.length&&GA.open.every(Boolean);
  $("pgTools").innerHTML=coinChip(c.coins);GA.res.forEach((r,i)=>{const im=body.querySelector(`.ga-card[data-ga="${i}"] .ga-face img`),src=IMG(r.alt||(SEC_TIER.has(r.rare)?altKey(r.print,r.rare):r.print));if(im&&im.getAttribute("src")!==src)im.src=src;});
  {const bb=body.querySelector(".gb-back");if(bb)bb.disabled=!!(GA.res.length&&!allOpen);}for(const [k,cost] of [["1",gaCost(1)],["4",gaCost(4)],["10",gaCost(10)]]){const b=body.querySelector(`[data-gacha="${k}"]`);if(b)b.disabled=c.coins<cost||(GA.res.length&&!allOpen);}
  const pt=body.querySelector(".ga-pitytxt");if(pt)pt.innerHTML=`การันตี <b>SEC ${gaPity(c)}/${SEC_PITY}</b>${allOpen&&GA.res.some(r=>r.salt)?` · การ์ดซ้ำกลายเป็นการ์ดเกลือ <b>${GA.res.filter(r=>r.salt).length} ใบ</b>`:""}`;
  if(allOpen){const a=body.querySelector(".ga-all");if(a)a.outerHTML=GA_DONE;}return true;}
/* v132: เรียบร้อย (or leaving the page) clears the board back to the unopened pack */
const GA_DONE='<button type="button" class="db-btn save ga-all ga-done" data-gacha="done">เรียบร้อย</button>';
function gachaClear(){GA.res=[];GA.open=[];GA.zoom=null;GA.title="";}
{const _h=showHome;showHome=function(){if(PG.kind==="gacha"){gachaClear();GA.box=null;}return _h.apply(this,arguments);};}
{const _p=showPage;showPage=function(k){if(PG.kind==="gacha"&&k!=="gacha"&&k!=="reward"){gachaClear();GA.box=null;}if(k==="gacha"&&PG.kind!=="gacha"&&PG.kind!=="reward"&&!GA.res.length)GA.box=null;return _p.apply(this,arguments);};}
function renderGacha(force){const rw=PG.kind==="reward";if(!rw&&!GA.box){gaPickRender();return;}if(!force&&!rw&&gachaLight())return;const c=loadColl(),n=GA.res.length,allOpen=n&&GA.open.every(Boolean);
  $("pgTools").innerHTML=coinChip(c.coins);
  const card=(r,i)=>{const cd=CARDS[r.print],img=IMG(r.alt||(SEC_TIER.has(r.rare)?altKey(r.print,r.rare):r.print)),o=GA.open[i];
    return `<div class="ga-slot" style="--i:${i}"><button type="button" class="ga-card r-${r.rare}${SEC_TIER.has(r.rare)?" sec":""}${o?" open":""}" data-ga="${i}" aria-label="${o?esc(cd.name):"แตะเพื่อเปิดการ์ดใบที่ "+(i+1)}">
      <span class="ga-burst" aria-hidden="true"></span><span class="ga-rays" aria-hidden="true"></span>
      <span class="ga-inner"><span class="ga-back"><img src="${BACK_SRC}" alt=""></span><span class="ga-face"><img src="${img}" alt="${esc(cd.name)}">${SEC_TIER.has(r.rare)?'<span class="ga-holo"></span>':""}</span></span>
      ${o&&(r.rare==="UR"||SEC_TIER.has(r.rare))?'<span class="ga-spark" aria-hidden="true">'+"<i></i>".repeat(10)+"</span>":""}</button>
      <div class="ga-cap${o?" on":""}">${o?`<span class="ga-rare r-${r.rare}">${r.rare}</span><b>${esc(cd.name)}</b>${r.pity?'<span class="ga-pity">การันตี!</span>':""}${r.isNew?'<span class="ga-new">NEW!</span>':`<span class="ga-dup">ซ้ำ → ${saltTag(r.rare)}</span>`}`:""}</div></div>`;};
  $("pgBody").dataset.gaid=String(GA.id||0);$("pgBody").innerHTML=`${rw?"":`<div class="gb-bar"><button type="button" class="db-btn gb-back" data-gabox="pick" ${n&&!allOpen?"disabled":""}>‹ เลือกกล่อง</button><span class="gb-now b-${GA.box}">${esc(gaBoxName(GA.box))}</span><button type="button" class="db-btn gb-list" data-galist="1">ดูการ์ด</button></div>`}<div class="ga-stage${n?" has":""}"><div class="ga-light" aria-hidden="true"></div>${GA.title&&n?`<div class="ga-title">${esc(GA.title)}</div>`:""}
      <div class="ga-row n${n}${GA.deal&&Date.now()-GA.deal<1800?" deal":""}">${n?GA.res.map(card).join(""):`<div class="ga-idle">${rw?`<div class="ga-pack">${[0,1,2].map(i=>`<img src="${BACK_SRC}" alt="" style="--i:${i}">`).join("")}</div>`:`<div class="ga-pack gb-pack">${gboxHTML(GA.box)}</div>`}<p>กดสุ่มด้านล่าง แล้วแตะการ์ดเพื่อเปิดทีละใบ</p></div>`}</div>
      ${n&&!allOpen?'<button type="button" class="db-btn ga-all" data-gacha="all">เปิดทั้งหมด</button>':n&&!rw?GA_DONE:""}
      ${rw?`<button type="button" class="db-btn save rw-take" data-rwdone="1" ${allOpen?"":"hidden"}>เก็บเข้ากระเป๋า</button>`:""}</div>
    ${rw?"":`<div class="ga-ctl"><button type="button" class="ga-btn one" data-gacha="1" ${c.coins<gaCost(1)||(n&&!allOpen)?"disabled":""}><b>สุ่ม 1 ใบ</b><span>${coinIcon}${gaCost(1)}</span></button>
      <button type="button" class="ga-btn four" data-gacha="4" ${c.coins<gaCost(4)||(n&&!allOpen)?"disabled":""}><b>สุ่ม 4 ใบ</b><span>${coinIcon}${gaCost(4)}</span></button>
      <button type="button" class="ga-btn ten" data-gacha="10" ${c.coins<gaCost(10)||(n&&!allOpen)?"disabled":""}><b>สุ่ม 10 ใบ</b><span>${coinIcon}${gaCost(10)}</span></button></div>
    <p class="ga-pitytxt">การันตี <b>SEC ${gaPity(c)}/${SEC_PITY}</b>${allOpen&&GA.res.some(r=>r.salt)?` · การ์ดซ้ำกลายเป็นการ์ดเกลือ <b>${GA.res.filter(r=>r.salt).length} ใบ</b>`:""}</p>
    <button type="button" class="ga-ratebtn" data-gacha="rates">อัตราสุ่ม</button>
    <div class="pg-panel ga-info"><span class="db-plate">อัตราสุ่ม</span>${gaRatesHTML()}
      </div>`}`;}
document.addEventListener("click",e=>{if(!e.target.closest("#page")||(PG.kind!=="gacha"&&PG.kind!=="reward"))return;
  if(e.target.closest("[data-rwdone]")){GA.res=[];GA.open=[];if(GA.back==="achieve")showPage("achieve");else showHome();return;}
  const bx=e.target.closest("[data-gabox]");if(bx&&PG.kind==="gacha"){const k=bx.dataset.gabox;if(k==="pick"){if(GA.res.length&&!GA.open.every(Boolean))return;gachaClear();GA.box=null;$("pgOv").innerHTML="";}else{GA.box=k;gachaClear();gaSound("tap");}renderGacha(true);return;}
  const b=e.target.closest("[data-gacha]");if(b){const a=b.dataset.gacha;if(a==="all"){document.querySelectorAll(".ga-card:not(.open)").forEach(x=>x.click());return;}if(a==="rates"){modalAsk("อัตราสุ่ม",gaRatesHTML(),[["ปิด",true,"primary"]]);return;}if(a==="done"){gachaClear();$("pgOv").innerHTML="";renderGacha(true);return;}
    if(gachaPull(+a)){gaSound("deal");renderGacha(true);const best=GA.res.reduce((m,r)=>Math.max(m,SEC_TIER.has(r.rare)?4:["C","R","SR","UR"].indexOf(r.rare)),0);$("pgBody").querySelector(".ga-stage").dataset.best=best;}else if(loadColl().coins<gaCost(+a))modalAsk("เงินไม่พอ",`<p>ต้องใช้ ${gaCost(+a)} — เล่นกับบอทจบเกมแล้วสุ่มรางวัลเพื่อรับเงินเพิ่ม</p>`,[["ตกลง",true,"primary"]]);return;}
  const zc=e.target.closest("[data-gaz-close]");if(zc&&(e.target===zc||zc.tagName==="BUTTON")){GA.zoom=null;$("pgOv").innerHTML="";return;}
  const g=e.target.closest("[data-ga]");if(g){const i=+g.dataset.ga;if(GA.open[i]){gachaZoom(i);return;}GA.open[i]=true;
    const slot=g.closest(".ga-slot"),r=GA.res[i];g.classList.add("open","flip");gaSound("tap");setTimeout(()=>gaSound("flip"),90);if(SEC_TIER.has(r.rare)){const st=$("pgBody").querySelector(".ga-stage");st.classList.remove("flash");void st.offsetWidth;st.classList.add("flash");}
    setTimeout(()=>{if(PG.kind!=="gacha"&&PG.kind!=="reward")return;gaSound(SEC_TIER.has(r.rare)?"win3":r.rare==="UR"?"win3":r.rare==="SR"?"win2":"win1");
      if(GA.open.every(Boolean)){if(PG.kind==="reward"){const t=$("pgBody").querySelector(".rw-take"),a=$("pgBody").querySelector(".ga-all");if(t)t.hidden=false;if(a)a.remove();}else gachaLight();}const c=loadColl(),cd=CARDS[r.print],cap=slot.querySelector(".ga-cap");
      cap.classList.add("on");cap.innerHTML=`<span class="ga-rare r-${r.rare}">${r.rare}</span><b>${esc(cd.name)}</b>${r.isNew?'<span class="ga-new">NEW!</span>':`<span class="ga-dup">ซ้ำ → ${saltTag(r.rare)}</span>`}`;
      if(r.rare==="UR"||SEC_TIER.has(r.rare))g.insertAdjacentHTML("beforeend",'<span class="ga-spark" aria-hidden="true">'+"<i></i>".repeat(10)+"</span>");},SEC_TIER.has(r.rare)?700:r.rare==="UR"?600:450);}});
/* ---- engine hooks ---- */
/* after every match: a reward draw instead of fixed coins — win 3, lose 1, Hard +1; each is money (half the time) or a card */
const REW_COIN=[[20,.5],[30,.3],[40,.15],[50,.05]];
function rewardRoll(c){if(Math.random()<.5){const v=pickW(REW_COIN);c.coins+=v;return {kind:"coin",v,jack:v===50};}
  return Object.assign(grantPull(c,gachaRoll(false)),{kind:"card"});}
{const _rm=recordMatch;recordMatch=function(winner,why){_rm(winner,why);try{const h=loadHistory();if(h[0])h[0].diff=UI.diff||"normal";localStorage.setItem(HIST_KEY,JSON.stringify(h));
  const win=winner===HUMAN,n=G&&G.giveUp&&G.turnNo<3?0:(win?3:1)+(UI.diff==="hard"?1:0),c=loadColl();
  UI.rewards=Array.from({length:n},()=>rewardRoll(c));UI.rewOpen=UI.rewards.map(()=>false);UI.rewWin=win;saveColl(c);}catch(e){UI.rewards=[];}};}
{const _rl=renderLobby;renderLobby=function(){_rl();const st=lobbyState(),diff=st.diff==="hard"?"hard":"normal",md=deckById(st.mine);
  let box=$("lbDiff");if(!box){box=document.createElement("div");box.id="lbDiff";box.className="lb-diff";const go=document.querySelector(".lb-go");go.parentNode.insertBefore(box,go);}
  const miss=md?deckMissing(md):0;
  box.innerHTML=`<span class="lb-dl">ความยาก</span><div class="lb-seg" role="radiogroup"><button type="button" class="${diff==="normal"?"on":""}" data-diff="normal" role="radio" aria-checked="${diff==="normal"}"><b>ปกติ</b><small>ใช้ได้ทุกใบ</small></button><button type="button" class="hard ${diff==="hard"?"on":""}" data-diff="hard" role="radio" aria-checked="${diff==="hard"}"><b>ยาก</b><small>ใช้เฉพาะการ์ดที่มี</small></button></div>
    ${diff==="hard"&&miss?`<p class="lb-miss">เด็คนี้มีการ์ดที่ยังไม่มีอยู่ ${miss} ชนิด — สุ่มการ์ดเพิ่ม หรือเลือกโหมดปกติ</p>`:""}`;
  if(diff==="hard"&&miss)$("lbStart").disabled=true;};}
document.addEventListener("click",e=>{const b=e.target.closest("[data-diff]");if(!b||!b.closest("#lobby"))return;const st=lobbyState();st.diff=b.dataset.diff;setLobbyState(st);renderLobby();});
{const _sm=startMatch;startMatch=async function(dm,dc){UI.diff=!NET.on&&!window.PERSONA_FORCE&&lobbyState().diff==="hard"?"hard":"normal";return _sm(dm,dc);};}

{const _sp=showPage;showPage=function(kind){_sp(kind);if(kind==="gacha"||kind==="bag"||kind==="salt"||kind==="reward")for(const s of PACK_SETS)loadPack(s);};}

function gachaZoom(i){const r=GA.res[i];if(!r)return;const z=CARDS[r.print],img=IMG(r.alt||(SEC_TIER.has(r.rare)?altKey(r.print,r.rare):r.print));GA.zoom=i;
  const stats=[z.type==="Magic"?["GEM",z.gem||0]:z.type!=="Life"?["COST",z.cost||0]:null,z.type!=="Magic"&&z.type!=="Life"?["GEM",z.gem||0]:null,z.power!=null?["POWER",z.power]:null].filter(Boolean);
  $("pgOv").innerHTML=`<div class="db-ov" data-gaz-close="1"><div class="db-zoom" role="dialog" aria-label="${esc(z.name)}"><img src="${img}" alt="${esc(z.name)}">
    <div class="db-zinfo"><h3>${esc(z.name)}</h3><div class="db-zchips"><span class="ga-rare r-${r.rare}">${r.rare}</span><span>${esc(z.type)}${z.subtype?" · "+esc(z.subtype):""}</span>${z.symbol?`<span>${symIcon(z.symbol,"db-leg-ic")}${esc(z.symbol)}</span>`:""}${z.color?`<span><i style="background:${COLOR_HEX[z.color]||"#888"}"></i>${esc(z.color)}</span>`:""}${z.ex==="Only #1"?'<span class="only">★ Only #1</span>':z.ex==="โดนใจ"?'<span class="only dj">♥ โดนใจ</span>':""}<span>${esc(z.print)}</span></div>
    <div class="db-zstats">${stats.map(([a,v])=>`<span class="db-cnt"><small>${a}</small><b>${v}</b></span>`).join("")}</div>
    <div class="db-ztext">${symTx(esc(z.text||"(ไม่มีความสามารถ)").replace(/\n/g,"<br>"))}</div>
    <p class="db-tip">${r.isNew?"การ์ดใหม่ — เก็บเข้ากระเป๋าแล้ว":`การ์ดซ้ำ — กลายเป็นการ์ดเกลือ ${r.rare} 1 ใบ (นำไปแลกที่ชมรมเกลือ)`}</p><button type="button" class="db-btn db-zclose" data-gaz-close="1">ปิด</button></div></div></div>`;}
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&PG.kind==="gacha"&&GA.zoom!=null&&$("pgOv")){GA.zoom=null;$("pgOv").innerHTML="";}});

/* ---- ชมรมเกลือ: salt piles by rank, and the card picker for an exchange ---- */
const SL={k:null,q:"",show:60};
const SALT_TH={C:"Common",R:"Rare",SR:"Super Rare",UR:"Ultra Rare",SECR:"Secret Rare",PR:"PR",CPR:"CPR",USEC:"USEC"};
const saltOwned=(p,k,c)=>SEC_TIER.has(k)?ownedAlt(p,k,c):ownedN(p,c);
const saltImg=(p,k)=>IMG(SEC_TIER.has(k)?altKey(p,k):p);
function renderSalt(){const c=loadColl(),pools=gachaPools();$("pgTools").innerHTML="";
  const missing=k=>{const seen=new Set();return (pools[k]||[]).filter(p=>CARDS[p]&&!seen.has(p)&&seen.add(p)&&!saltOwned(p,k,c)).length;};
  const total=[...SALT_MAIN,...SALT_SEC].reduce((t,k)=>t+(c.salt[k]||0),0),ready=[...SALT_MAIN,...SALT_SEC].filter(k=>(c.salt[k]||0)>=SALT_NEED[k]).length;
  /* every rank is one tile of the same size: stack, count, bar, the cards still missing, and the trade button */
  const tile=k=>{const n=c.salt[k]||0,need=SALT_NEED[k],ok=n>=need,miss=missing(k);
    return `<article class="sl-tile t-${k}${ok?" ready":n?"":" empty"}">${ok?'<span class="sl-ribbon">พร้อมแลก!</span>':""}
      <header><span class="ga-rare r-${k}">${k}</span>${SALT_TH[k]!==k?`<small>${SALT_TH[k]}</small>`:""}</header>
      <div class="sl-stack" aria-hidden="true">${[2,1,0].map(i=>`<span class="sl-card t-${k}" style="--i:${i}"><b>${k}</b></span>`).join("")}</div>
      <div class="sl-count"><b>${n}</b><small>/ ${need}</small></div>
      <i class="sl-bar"><i style="width:${Math.min(100,n/need*100)}%"></i></i>
      <small class="sl-miss">${miss?`ยังไม่มีอีก ${miss} ใบในระดับนี้`:"มีครบทุกใบแล้ว"}</small>
      <button type="button" class="sl-go${ok?" ok":""}" data-salt="pick" data-k="${k}" ${ok?"":"disabled"}>${ok?"แลกการ์ด":`ขาดอีก ${need-n} ใบ`}</button></article>`;};
  $("pgBody").innerHTML=`<section class="sl-hero"><span class="sl-emblem" aria-hidden="true">${HM_IC.salt}</span>
      <div class="sl-htext"><h3>แลกเกลือ</h3>
        <div class="sl-rules"><span><b>C · R</b> 15 ใบ</span><span><b>SR · UR</b> 10 ใบ</span><span><b>SEC</b> 5 ใบ · แยกประเภท</span></div></div>
      <div class="sl-sum"><span><small>การ์ดเกลือ</small><b>${total}</b></span><span class="${ready?"on":""}"><small>พร้อมแลก</small><b>${ready}</b></span></div></section>
    <div class="pg-panel sl-sec"><span class="db-plate">การ์ดเกลือ</span><div class="sl-grid">${SALT_MAIN.map(tile).join("")}</div></div>
    <div class="pg-panel sl-sec sec"><span class="db-plate">การ์ดเกลือ SEC</span><div class="sl-grid">${SALT_SEC.map(tile).join("")}</div></div>`;
  saltPick();}
/* the picker: the deck builder's search, tabs, tribes, COST and colours — the rank stays fixed */
const slReset=()=>Object.assign(SL,{q:"",show:60,set:"all",sort:"own",type:"all",costs:new Set(),colors:new Set(),syms:new Set(),subs:new Set()});
slReset();
function slPool(k){const c=loadColl(),seen=new Set();return (gachaPools()[k]||[]).filter(p=>CARDS[p]&&!seen.has(p)&&seen.add(p)).map(p=>CARDS[p]);}
function slFiltered(k){const c=loadColl(),q=SL.q.toLowerCase();
  const L=slPool(k).filter(x=>(SL.set==="all"||x.set===SL.set)&&(SL.type==="all"||x.type===SL.type)
    &&(!q||x.name.toLowerCase().includes(q)||String(x.text||"").toLowerCase().includes(q)||x.print.toLowerCase().includes(q)||String(x.symbol||"").includes(q))
    &&(!SL.costs.size||(x.type!=="Life"&&SL.costs.has(Math.min(8,dbCost(x)))))&&(!SL.colors.size||SL.colors.has(x.color||"ไร้สี"))
    &&(!SL.subs.size||(x.type==="Magic"&&SL.subs.has(x.subtype)))&&(!SL.syms.size||SL.syms.has(x.symbol)));
  const own=x=>saltOwned(x.print,k,c)?1:0;
  const by={own:(a,b)=>own(a)-own(b)||a.print.localeCompare(b.print),cost:(a,b)=>(DB_TYPE_ORDER[a.type]-DB_TYPE_ORDER[b.type])||dbCost(a)-dbCost(b)||a.name.localeCompare(b.name,"th"),
    name:(a,b)=>a.name.localeCompare(b.name,"th"),set:(a,b)=>a.print.localeCompare(b.print),power:(a,b)=>((b.power||0)-(a.power||0))||dbCost(a)-dbCost(b)};
  return L.sort(by[SL.sort]||by.own);}
function slFiltersHTML(k){const P=slPool(k),sets=[...new Set(P.map(x=>x.set))],cols=[...new Set(P.map(x=>x.color||"ไร้สี"))],syms=[...new Set(P.map(x=>x.symbol).filter(Boolean))];
  const types=[["all","ALL"],["Avatar","AVATAR"],["Magic","MAGIC"],["Construct","CONSTRUCT"],["Life","LIFE"]].filter(([t])=>t==="all"||P.some(x=>x.type===t));
  const chip=(grp,v,label,on)=>`<button type="button" class="db-f${on?" on":""}" data-sf="${grp}" data-v="${esc(String(v))}" aria-pressed="${on}">${label}</button>`;
  const any=SL.costs.size||SL.colors.size||SL.subs.size||SL.syms.size||SL.q;
  return `<div class="db-frow db-top"><label class="db-searchw"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg><input class="db-search" id="slSearch" placeholder="ค้นชื่อ ความสามารถ หรือเลขการ์ด" aria-label="ค้นหาการ์ด"></label>
      <select class="db-sel" id="slSet" aria-label="ชุดการ์ด"><option value="all">ทุกชุด</option>${sets.map(x=>`<option value="${x}"${SL.set===x?" selected":""}>${x}</option>`).join("")}</select>
      <select class="db-sel" id="slSort" aria-label="เรียงตาม">${[["own","เรียง: ยังไม่มีก่อน"],["cost","เรียง: ประเภท+Cost"],["name","เรียง: ชื่อ"],["set","เรียง: เลขการ์ด"],["power","เรียง: POWER"]].map(([v,l])=>`<option value="${v}"${SL.sort===v?" selected":""}>${l}</option>`).join("")}</select></div>
    <div class="db-frow db-tabs" role="tablist">${types.map(([t,l])=>`<button type="button" role="tab" class="db-tab t-${t}${SL.type===t?" on":""}" data-stype="${t}" aria-selected="${SL.type===t}">${l}</button>`).join("")}</div>
    ${syms.length>1?`<div class="db-syms" role="group" aria-label="เผ่า">${syms.map(x=>`<button type="button" class="db-sym${SL.syms.has(x)?" on":""}" data-sf="sym" data-v="${esc(x)}" aria-pressed="${SL.syms.has(x)}" title="${esc(x)}">${symIcon(x,"db-sym-ic")}<span>${esc(x)}</span></button>`).join("")}</div>`:""}
    <div class="db-frow"><span class="db-fl">COST</span>${[0,1,2,3,4,5,6,7,8].map(n=>`<button type="button" class="db-cost${SL.costs.has(n)?" on":""}" data-sf="cost" data-v="${n}" aria-pressed="${SL.costs.has(n)}">${n===8?"8+":n}</button>`).join("")}
      <span class="db-fl">สี</span>${cols.map(x=>`<button type="button" class="db-dot${SL.colors.has(x)?" on":""}" data-sf="color" data-v="${esc(x)}" aria-pressed="${SL.colors.has(x)}" title="${esc(x)}" style="--c:${COLOR_HEX[x]||"#9a9a9a"}"></button>`).join("")}
      ${SL.type==="all"||SL.type==="Magic"?`<span class="db-fl">MAGIC</span>${DB_SUBS.map(x=>chip("sub",x,DB_SUB_TH[x],SL.subs.has(x))).join("")}`:""}
      ${any?'<button type="button" class="db-f clear" data-sf="clear">✕ ล้างตัวกรอง</button>':""}</div>`;}
function saltPick(){const ov=$("pgOv");if(!ov)return;if(!SL.k){ov.innerHTML="";return;}
  const k=SL.k,c=loadColl(),list=slFiltered(k),had=document.activeElement&&document.activeElement.id==="slSearch";
  const tile=x=>{const own=saltOwned(x.print,k,c);return `<figure class="db-card sl-card2${own?" own":""}" data-salt-card="${x.print}" data-zprint="${x.print}" data-zrare="${k}" title="${esc(x.name)}" tabindex="0" role="button">
      <img src="${saltImg(x.print,k)}" alt="${esc(x.name)}" loading="lazy">${own?'<span class="sl-own">มีแล้ว</span>':'<span class="sl-newtag">ยังไม่มี</span>'}
      <figcaption>${x.symbol?symIcon(x.symbol,"db-cap-ic"):""}<span>${esc(x.name)}</span></figcaption></figure>`;};
  ov.innerHTML=`<div class="db-ov sl-ov" data-salt-close="1"><div class="sl-pick sl-pick2" role="dialog" aria-label="เลือกการ์ด ${k} ที่จะแลก">
    <header><h3><span class="ga-rare r-${k}">${k}</span>เลือกการ์ดที่จะแลก <small>มีการ์ดเกลือ ${c.salt[k]||0} ใบ · แตะการ์ดเพื่อแลก · กดค้างหรือคลิกขวาเพื่ออ่าน</small></h3><button type="button" class="db-btn" data-salt-close="1">ปิด</button></header>
    <div class="db-filters sl-filters">${slFiltersHTML(k)}</div>
    <div class="db-grid sl-grid2">${list.slice(0,SL.show).map(tile).join("")||'<p class="db-none">ไม่พบการ์ดที่ตรงกับตัวกรอง</p>'}</div>
    ${list.length>SL.show?`<button type="button" class="db-btn db-more" data-salt="more">แสดงเพิ่ม (${list.length-SL.show} ใบ)</button>`:""}</div></div>`;
  const q=$("slSearch");q.value=SL.q;q.oninput=e=>{SL.q=e.target.value.trim();SL.show=60;saltPick();};if(had){q.focus();q.setSelectionRange(q.value.length,q.value.length);}
  $("slSet").onchange=e=>{SL.set=e.target.value;SL.show=60;saltPick();};$("slSort").onchange=e=>{SL.sort=e.target.value;saltPick();};}
/* a card in the middle of a window, a little of what it is beside it */
function slCardHTML(p,k){const cd=CARDS[p],typ=cd.type+(cd.subtype?" · "+cd.subtype:"");
  return `<div class="sl-show"><div class="sl-showcard" data-zprint="${p}" data-zrare="${k}" title="กดค้างหรือคลิกขวาเพื่ออ่าน"><img src="${saltImg(p,k)}" alt="${esc(cd.name)}"></div>
    <dl class="sl-side"><dt>ชื่อการ์ด</dt><dd><b>${esc(cd.name)}</b></dd><dt>ระดับ</dt><dd><span class="ga-rare r-${k}">${k}</span></dd><dt>ประเภท</dt><dd>${esc(typ)}</dd>${cd.symbol?`<dt>เผ่า</dt><dd>${esc(cd.symbol)}</dd>`:""}<dt>รหัส</dt><dd>${esc(cd.print)}</dd></dl></div>`;}
async function saltTrade(k,p){const c=loadColl(),need=SALT_NEED[k],cd=CARDS[p];if(!cd||(c.salt[k]||0)<need)return;
  const ok=await modalAsk("แลกการ์ดใบนี้?",slCardHTML(p,k),[["ไม่แลก",false,""],["แลกเลย",true,"primary"]]);
  if(!ok)return;const c2=loadColl();if((c2.salt[k]||0)<need)return;c2.salt[k]-=need;
  if(k==="SECR")c2.secr[p]=(c2.secr[p]||0)+1;else if(SEC_TIER.has(k))c2.alts[p+"-"+k]=(c2.alts[p+"-"+k]||0)+1;else c2.cards[p]=(c2.cards[p]||0)+1;
  saveColl(c2);SL.k=null;slReset();gaSound(SEC_TIER.has(k)||k==="UR"?"win3":k==="SR"?"win2":"win1");renderSalt();
  await modalAsk("ได้การ์ดแล้ว!",slCardHTML(p,k)+'<p class="sl-gotnote">เก็บเข้ากระเป๋าแล้ว</p>',[["เยี่ยม",true,"primary"]]);}
document.addEventListener("click",e=>{if(!e.target.closest("#page")||PG.kind!=="salt")return;
  if(Date.now()-(ZP.t||0)<650)return;
  const cl=e.target.closest("[data-salt-close]");if(cl&&(e.target===cl||cl.tagName==="BUTTON")){SL.k=null;slReset();saltPick();return;}
  const cc=e.target.closest("[data-salt-card]");if(cc){saltTrade(SL.k,cc.dataset.saltCard);return;}
  const st=e.target.closest("[data-stype]");if(st){SL.type=st.dataset.stype;if(SL.type!=="all"&&SL.type!=="Magic")SL.subs.clear();SL.show=60;saltPick();return;}
  const f=e.target.closest("[data-sf]");if(f){const g=f.dataset.sf,v=f.dataset.v;
    if(g==="clear"){SL.costs.clear();SL.colors.clear();SL.subs.clear();SL.syms.clear();SL.q="";}
    else{const S=g==="cost"?SL.costs:g==="color"?SL.colors:g==="sym"?SL.syms:SL.subs,vv=g==="cost"?+v:v;S.has(vv)?S.delete(vv):S.add(vv);}
    SL.show=60;saltPick();return;}
  const b=e.target.closest("[data-salt]");if(!b)return;if(b.dataset.salt==="pick"){SL.k=b.dataset.k;slReset();saltPick();}else if(b.dataset.salt==="more"){SL.show+=60;saltPick();}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&PG.kind==="salt"&&SL.k&&!$("zoomCard")){SL.k=null;saltPick();}});
/* ---- reading a collection card: long-press or right-click anything marked data-zprint ---- */
const ZP={t:0};
function zoomPrint(p,k){const cd=CARDS[p];if(!cd)return;let el=$("zoomCard");if(!el){el=document.createElement("div");el.id="zoomCard";document.body.appendChild(el);
    el.addEventListener("click",e=>{if(e.target===el||e.target.closest("[data-zclose]"))el.remove();});}
  const stats=[cd.type==="Magic"?["GEM",cd.gem||0]:cd.type!=="Life"?["COST",cd.cost||0]:null,cd.type!=="Magic"&&cd.type!=="Life"?["GEM",cd.gem||0]:null,cd.power!=null?["POWER",cd.power]:null].filter(Boolean);
  el.className="db-ov zp-ov";el.innerHTML=`<div class="db-zoom" role="dialog" aria-label="${esc(cd.name)}"><img src="${k?saltImg(p,k):IMG(p)}" alt="${esc(cd.name)}">
    <div class="db-zinfo"><h3>${esc(cd.name)}</h3><div class="db-zchips">${k?`<span class="ga-rare r-${k}">${k}</span>`:""}<span>${esc(cd.type)}${cd.subtype?" · "+esc(cd.subtype):""}</span>${cd.symbol?`<span>${symIcon(cd.symbol,"db-leg-ic")}${esc(cd.symbol)}</span>`:""}${cd.color?`<span><i style="background:${COLOR_HEX[cd.color]||"#888"}"></i>${esc(cd.color)}</span>`:""}<span>${esc(cd.print)}</span></div>
      <div class="db-zstats">${stats.map(([a,b])=>`<span class="db-cnt"><small>${a}</small><b>${b}</b></span>`).join("")}</div><div class="db-ztext">${symTx(esc(cd.text||"(ไม่มีความสามารถ)").replace(/\n/g,"<br>"))}</div>
      <button type="button" class="db-btn db-zclose" data-zclose="1">ปิด</button></div></div>`;}
{let lp=null;const stop=()=>{if(lp){clearTimeout(lp.t);lp=null;}};
  document.addEventListener("pointerdown",e=>{const c=e.target.closest&&e.target.closest("[data-zprint]");if(!c||e.button>0)return;stop();
    lp={x:e.clientX,y:e.clientY,t:setTimeout(()=>{lp=null;ZP.t=Date.now();zoomPrint(c.dataset.zprint,c.dataset.zrare);},480)};},true);
  document.addEventListener("pointermove",e=>{if(lp&&Math.hypot(e.clientX-lp.x,e.clientY-lp.y)>9)stop();},true);
  document.addEventListener("pointerup",stop,true);document.addEventListener("pointercancel",stop,true);
  document.addEventListener("contextmenu",e=>{const c=e.target.closest&&e.target.closest("[data-zprint]");if(!c)return;e.preventDefault();e.stopPropagation();stop();ZP.t=Date.now();zoomPrint(c.dataset.zprint,c.dataset.zrare);},true);
  /* the tap that ends a long-press does not also trade the card */
  document.addEventListener("click",e=>{if(Date.now()-ZP.t<650&&e.target.closest&&e.target.closest("[data-zprint]")){e.stopPropagation();e.preventDefault();}},true);
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&$("zoomCard")){$("zoomCard").remove();e.stopPropagation();}},true);}


/* ---- reward draw after a match: face-down cards on a teal stage, flipped like the card gacha ---- */
function showRewards(onClose){const R=UI.rewards||[];if(!R.length){onClose&&onClose();return;}
  let el=$("rewardSt");if(!el){el=document.createElement("div");el.id="rewardSt";el.className="rw-st";document.body.appendChild(el);}
  const best=R.reduce((m,r)=>Math.max(m,r.kind!=="card"?(r.jack?3:0):SEC_TIER.has(r.rare)?4:["C","R","SR","UR"].indexOf(r.rare)),0);
  const face=r=>r.kind==="coin"?`<span class="rw-coin${r.jack?" jack":""}">${coinIcon}<b>+${r.v}</b>${r.jack?"<i>JACKPOT!</i>":""}</span>`:`<img src="${IMG(SEC_TIER.has(r.rare)?altKey(r.print,r.rare):r.print)}" alt="${esc(CARDS[r.print].name)}">${SEC_TIER.has(r.rare)?'<span class="ga-holo"></span>':""}`;
  const cap=r=>r.kind==="coin"?`<span class="rw-ct">${r.jack?"แจ็คพ็อต!":"เงินรางวัล"}</span><b>${coinIcon}+${r.v}</b>`:`<span class="ga-rare r-${r.rare}">${r.rare}</span><b>${esc(CARDS[r.print].name)}</b>${r.isNew?'<span class="ga-new">NEW!</span>':`<span class="ga-dup">ซ้ำ → ${saltTag(r.rare)}</span>`}`;
  const slot=(r,i)=>{const o=UI.rewOpen[i],rr=r.kind==="coin"?(r.jack?"UR":"C"):r.rare;
    return `<div class="ga-slot" style="--i:${i}"><button type="button" class="ga-card r-${rr}${r.kind==="card"&&SEC_TIER.has(r.rare)?" sec":""}${r.kind==="coin"?" rw-money":""}${o?" open":""}" data-rw="${i}" aria-label="${o?"รางวัล":"แตะเพื่อเปิดรางวัลที่ "+(i+1)}">
      <span class="ga-burst" aria-hidden="true"></span><span class="ga-rays" aria-hidden="true"></span>
      <span class="ga-inner"><span class="ga-back"><img src="${BACK_SRC}" alt=""></span><span class="ga-face">${face(r)}</span></span></button>
      <div class="ga-cap${o?" on":""}">${o?cap(r):""}</div></div>`;};
  const all=()=>UI.rewOpen.every(Boolean);
  el.innerHTML=`<div class="ga-stage has rw-stage" data-best="${best}"><div class="ga-light" aria-hidden="true"></div>
      <div class="rw-head"><b>${UI.rewWin?"รางวัลผู้ชนะ":"รางวัลปลอบใจ"}</b><small>${R.length} รางวัล · แตะการ์ดเพื่อเปิดทีละใบ</small></div>
      <div class="ga-row n${R.length} deal">${R.map(slot).join("")}</div>
      <div class="rw-acts"><button type="button" class="db-btn" data-rwk="all" ${all()?"hidden":""}>เปิดทั้งหมด</button><button type="button" class="db-btn save" data-rwk="done" ${all()?"":"disabled"}>รับรางวัล</button></div></div>`;
  el.hidden=false;
  const done=el.querySelector('[data-rwk="done"]'),allB=el.querySelector('[data-rwk="all"]');
  const flip=i=>{if(UI.rewOpen[i])return;UI.rewOpen[i]=true;const b=el.querySelector(`[data-rw="${i}"]`),r=R[i];if(!b)return;b.classList.add("open","flip");
    if(typeof SFX!=="undefined")SFX.play(r.kind==="coin"?(r.jack?"beam":"draw"):"flip");
    if((r.kind==="card"&&SEC_TIER.has(r.rare))||r.jack){const st=el.querySelector(".ga-stage");st.classList.remove("flash");void st.offsetWidth;st.classList.add("flash");}
    setTimeout(()=>{const c=b.closest(".ga-slot").querySelector(".ga-cap");c.classList.add("on");c.innerHTML=cap(r);
      if(r.jack||(r.kind==="card"&&(r.rare==="UR"||SEC_TIER.has(r.rare))))b.insertAdjacentHTML("beforeend",'<span class="ga-spark" aria-hidden="true">'+"<i></i>".repeat(10)+"</span>");
      if(all()){done.disabled=false;allB.hidden=true;}},r.kind==="card"&&SEC_TIER.has(r.rare)?700:450);};
  el.querySelectorAll("[data-rw]").forEach(b=>b.addEventListener("click",()=>flip(+b.dataset.rw)));
  allB.onclick=()=>R.forEach((_,i)=>setTimeout(()=>flip(i),i*160));
  done.onclick=()=>{el.hidden=true;el.innerHTML="";onClose&&onClose();};
}

/* the gacha's own sounds (SFX lives in the last module) */
function gaSound(k){if(typeof SFX!=="undefined")SFX.play("ga_"+k);}

/* v133: the rates, on the page (computer) or in a popup (phone) */
function gaRatesHTML(){return `<div class="ga-rates">${GACHA_RATES.slice().reverse().map(([k,w])=>`<span class="ga-rare r-${k==="SEC"?"SECR":k}">${k}</span><b>${(w*100).toFixed(1).replace(/\.0$/,"")}%</b>`).join("")}</div>`;}

/* ---- v155: the box picker ---- */
const GB_BOLT='<svg class="gb-bolt" viewBox="0 0 24 40" aria-hidden="true"><path d="M14 0 2 23h8l-4 17L22 14h-9z"/></svg>';
function gboxHTML(k){return `<span class="gbox b-${k}" aria-hidden="true"><span class="gb-top"></span><span class="gb-side"></span><span class="gb-front">${k==="BT09"?GB_BOLT:""}<small class="gb-logo">BATTLE OF<br>TALINGCHAN</small><b>${k==="ALL"?"ALL":k==="SDKD"?"SD-KD":k}</b></span></span>`;}
function gaPickRender(){const c=loadColl();$("pgTools").innerHTML=coinChip(c.coins);$("pgBody").dataset.gaid="pick";
  $("pgBody").innerHTML=`<p class="gb-head">เลือกกล่องที่จะสุ่ม</p><div class="gb-grid">${GA_BOXES.map(k=>`<button type="button" class="gb-tile${k==="ALL"?" all big":k==="SDKD"?" sdkd big":""}" data-gabox="${k}" aria-label="${esc(gaBoxName(k))}">
    ${gboxHTML(k)}<b class="gb-name">${esc(gaBoxName(k))}</b><span class="gb-price">${coinIcon}${gaCost(1,k)} · 4 ใบ ${gaCost(4,k)} · 10 ใบ ${gaCost(10,k)}</span>${k==="ALL"?'<small class="gb-note">การ์ดทุกชุด</small>':k==="SDKD"?'<small class="gb-note">การ์ด SD + KD + ODY</small>':""}</button>`).join("")}</div>
    <p class="gb-foot">อัตราสุ่มเท่ากันทุกกล่อง · กล่อง BT ได้เฉพาะการ์ดของชุดนั้น (SEC ด้วย) · การันตี SEC นับแยกแต่ละกล่อง</p>`;}

/* ---- v157: ดูการ์ด — every card the chosen box can give, by rank (PR, CPR, SEC, USEC, then UR down to C); cards not owned yet are dimmed ---- */
const GL_ORDER=[["PR","PR"],["CPR","CPR"],["SECR","SEC"],["USEC","USEC"],["UR","UR"],["SR","SR"],["R","R"],["C","C"]];
function gaListHTML(){const set=gaSet(),P=set?gaSetPools(set):gachaPools(),c=loadColl();let total=0,got=0;
  const rows=GL_ORDER.map(([k,lab])=>{const L=[...new Set(P[k]||[])].filter(p=>CARDS[p]).sort((a,b)=>PF_ORD(a)-PF_ORD(b));if(!L.length)return "";
    const sec=SEC_TIER.has(k),tiles=L.map(p=>{const own=sec?!!ownedAlt(p,k,c):!!ownedN(p,c);total++;if(own)got++;
      return `<button type="button" class="gl-card${own?"":" no"}" data-glz="${esc(p)}|${k}" aria-label="${esc(CARDS[p].name)} ${lab}${own?"":" (ยังไม่มี)"}"><img src="${IMG(sec?altKey(p,k):p)}" alt="" loading="lazy"></button>`;}).join("");
    return `<section class="gl-sec"><h3><span class="ga-rare r-${k==="SECR"||sec?"SECR":k}">${lab}</span><small>${L.length} ใบ</small></h3><div class="gl-grid">${tiles}</div></section>`;}).join("");
  return `<div class="ga-list"><p class="gl-note">การ์ดที่ออกจาก<b>${esc(gaBoxName(GA.box))}</b> · มีแล้ว <b>${got}/${total}</b> (ใบสีจาง = ยังไม่มี) · แตะเพื่อดูใหญ่</p>${rows}</div>`;}
document.addEventListener("click",e=>{if(e.target.closest('#page [data-galist]')&&PG.kind==="gacha"){e.preventDefault();for(const s of PACK_SETS)loadPack(s);if(typeof pfSwap==="function")pfSwap();modalAsk("ดูการ์ดในกล่อง",gaListHTML(),[["ปิด",true,"primary"]]);return;}
  const z=e.target.closest("#modal [data-glz]");if(z){const [p,k]=z.dataset.glz.split("|"),v=z.closest(".ga-list"),o=document.createElement("div");o.className="sp-zoom";
    o.innerHTML=`<img src="${IMG(SEC_TIER.has(k)?altKey(p,k):p)}" alt=""><b>${esc(CARDS[p].name)}</b><span class="ga-rare r-${SEC_TIER.has(k)?"SECR":k}">${k==="SECR"?"SEC":k}</span><small>แตะเพื่อปิด</small>`;o.onclick=()=>o.remove();v.appendChild(o);}});

/* ================= home lobby + My Deck / กระเป๋า / ประวัติการแข่งขัน ================= */
const HIST_KEY="botcg-history";
const HM_IC={
  gear:`<svg viewBox="0 0 32 32" aria-hidden="true"><path fill-rule="evenodd" d="M11.71 5.65L13.56 5.07L13.60 1.60A14.6 14.6 0 0 1 18.40 1.60L18.44 5.07A11.2 11.2 0 0 1 20.29 5.65L22.00 6.54L24.49 4.12A14.6 14.6 0 0 1 27.88 7.51L25.46 10.00A11.2 11.2 0 0 1 26.35 11.71L26.93 13.56L30.40 13.60A14.6 14.6 0 0 1 30.40 18.40L26.93 18.44A11.2 11.2 0 0 1 26.35 20.29L25.46 22.00L27.88 24.49A14.6 14.6 0 0 1 24.49 27.88L22.00 25.46A11.2 11.2 0 0 1 20.29 26.35L18.44 26.93L18.40 30.40A14.6 14.6 0 0 1 13.60 30.40L13.56 26.93A11.2 11.2 0 0 1 11.71 26.35L10.00 25.46L7.51 27.88A14.6 14.6 0 0 1 4.12 24.49L6.54 22.00A11.2 11.2 0 0 1 5.65 20.29L5.07 18.44L1.60 18.40A14.6 14.6 0 0 1 1.60 13.60L5.07 13.56A11.2 11.2 0 0 1 5.65 11.71L6.54 10.00L4.12 7.51A14.6 14.6 0 0 1 7.51 4.12L10.00 6.54A11.2 11.2 0 0 1 11.71 5.65ZM20.6 16A4.6 4.6 0 1 0 11.4 16A4.6 4.6 0 1 0 20.6 16Z"/></svg>`,
  salt:`<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10.5 10c0-3.6 2.5-6.5 5.5-6.5s5.5 2.9 5.5 6.5z"/><circle cx="13.6" cy="7.6" r="1" fill="#fff"/><circle cx="16" cy="6.1" r="1" fill="#fff"/><circle cx="18.4" cy="7.6" r="1" fill="#fff"/><path d="M9.5 11.5h13l-1.4 16c-.1 1.4-1.3 2.5-2.7 2.5h-4.8c-1.4 0-2.6-1.1-2.7-2.5z"/><rect x="11.8" y="16.5" width="8.4" height="5.4" rx="1.3" fill="#fff"/><path d="M4.2 7l1.5-.9.9 1.5-1.5.9zM26.4 4.4l1.6-.5.5 1.6-1.6.5zM26.9 11l1.2-.7.7 1.2-1.2.7z"/></svg>`,
  full:`<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 4h10v4H8v6H4zM18 4h10v10h-4V8h-6zM4 18h4v6h6v4H4zM24 18h4v10H18v-4h6z"/></svg>`,
  prof:`<svg viewBox="0 0 32 32" aria-hidden="true"><path fill-rule="evenodd" d="M16 1.5a14.5 14.5 0 1 1 0 29 14.5 14.5 0 0 1 0-29zm0 2.8a11.7 11.7 0 1 0 0 23.4 11.7 11.7 0 0 0 0-23.4z"/><circle cx="16" cy="12.6" r="4.9"/><path d="M8.3 24.5c1.5-3.8 4.3-5.7 7.7-5.7s6.2 1.9 7.7 5.7a11.7 11.7 0 0 1-15.4 0z"/></svg>`,
  bot:`<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="15" y="1.5" width="2" height="5"/><circle cx="16" cy="2.5" r="2"/><path fill-rule="evenodd" d="M7 7h18a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3zm4.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm9 0a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM10 20v2h12v-2z"/><rect x="1" y="12" width="2.5" height="7" rx="1"/><rect x="28.5" y="12" width="2.5" height="7" rx="1"/><rect x="10" y="26" width="12" height="4" rx="1"/></svg>`,
  match:`<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="10.5" r="7"/><path d="M3 31c0-8.2 5.8-13 13-13s13 4.8 13 13z"/></svg>`,
  room:`<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 30V5.5C5 3.6 6.6 2 8.5 2h15C25.4 2 27 3.6 27 5.5V30h-3V5H8v25z"/><path d="M10 7.5 21 5v25l-11-2.5z"/><circle cx="18" cy="17.5" r="1.6" fill="#fff"/></svg>`,
  deck:`<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="9" y="3" width="16" height="22" rx="2.5" transform="rotate(12 17 14)" opacity=".45"/><rect x="7" y="5" width="16" height="22" rx="2.5" transform="rotate(4 15 16)" opacity=".7"/><rect x="5" y="7" width="16" height="22" rx="2.5"/><path fill="#fff" d="m13 12 1.5 3 3.3.5-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3-2.4-2.3 3.3-.5z"/></svg>`,
  bag:`<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M11 8V6.5C11 3.5 13.2 1.5 16 1.5s5 2 5 5V8h-2.6V6.5c0-1.5-1-2.5-2.4-2.5s-2.4 1-2.4 2.5V8z"/><path d="M6 10c0-1.7 1.3-3 3-3h14c1.7 0 3 1.3 3 3v17c0 1.7-1.3 3-3 3H9c-1.7 0-3-1.3-3-3z"/><rect x="9.5" y="15" width="13" height="8" rx="2" fill="#fff"/><rect x="14" y="17.5" width="4" height="3" rx="1"/></svg>`,
  hist:`<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M17 3a13 13 0 1 1-12.4 17.1l3-.9A9.8 9.8 0 1 0 8.4 9.3L11 12H3V4l3.1 3.1A13 13 0 0 1 17 3z"/><path d="M15.4 9h3v7.4l5 3-1.6 2.6-6.4-3.9z"/></svg>`,
  trophy:`<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 3h16v3h5v3.5c0 4.2-3 7.5-7 8-1.2 2-2.9 3.3-4.6 3.8V25h4.6v4H10v-4h4.4v-4.7c-1.7-.5-3.4-1.8-4.6-3.8-4-.5-7-3.8-7-8V6h5zm-2.2 6v.5c0 2.4 1.4 4.4 3.6 5A15 15 0 0 1 8 9zm20.4 0H24a15 15 0 0 1-1.4 5.5c2.2-.6 3.6-2.6 3.6-5z"/></svg>`,
  gacha:`<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="6" y="5" width="20" height="25" rx="3"/><path fill="#fff" d="M16 9.5c.6 3.4 2.2 5 5.5 5.5-3.3.6-4.9 2.2-5.5 5.5-.6-3.3-2.2-4.9-5.5-5.5 3.3-.5 4.9-2.1 5.5-5.5z"/><path d="m26.5 1 .9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9zM4 22l.7 1.6 1.6.7-1.6.7L4 26.6l-.7-1.6-1.6-.6 1.6-.7z"/></svg>`,
  lock:`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7.5a5 5 0 0 1 10 0V10h1.5c.8 0 1.5.7 1.5 1.5v9c0 .8-.7 1.5-1.5 1.5h-13C4.7 22 4 21.3 4 20.5v-9C4 10.7 4.7 10 5.5 10zm2.6 0h4.8V7.5a2.4 2.4 0 0 0-4.8 0z"/></svg>`};
function hmEl(id,cls){let e=$(id);if(!e){e=document.createElement("div");e.id=id;e.className=cls;e.hidden=true;document.body.append(e);}return e;}
function hideScreens(){for(const id of ["home","page","lobby","builder","gameover"]){const e=$(id);if(e)e.hidden=true;}}
function hasSavedGame(){try{const s=JSON.parse(localStorage.getItem(KEY)||"null");return !!(s&&s.G&&s.G.players&&!s.G.over&&s.G.phase!=="setup");}catch(e){return false;}}
function showHome(force){
  const t = document.getElementById("table");
  const cd = document.getElementById("countdown");
  const inCd = Boolean(cd && !cd.hidden);
  const inGame = Boolean((inCd || (typeof G !== "undefined" && G && !G.over) || (typeof NET !== "undefined" && (NET.inGame || NET.on))) && ((t && !t.hidden) || inCd));
  if(inGame && !force){
    console.warn("Blocked background showHome() while in match or loading");
    return;
  }
  hideScreens();
  if(t) t.hidden = true;
  const h = hmEl("home", "home");
  const hist = loadHistory(), wins = hist.filter(x => x.win).length;
  const big=(id,ic,title,sub,cls,soon)=>`<button type="button" class="hm-big ${cls}" data-home="${id}">${ic}<span class="hm-bt"><b>${title}</b><small>${sub}</small></span>${soon?`<span class="hm-soon">${HM_IC.lock}เร็วๆ นี้</span>`:""}</button>`;
  const tab=(id,ic,title,soon)=>`<button type="button" class="hm-tab${soon?" soon":""}" data-home="${id}">${ic}<span>${title}</span>${soon?`<i class="hm-lk">${HM_IC.lock}</i>`:""}</button>`;
  h.innerHTML=`<div class="hm-inner"><header class="hm-head"><div class="lb-logo">BATTLE OF <span>TALINGCHAN</span><i class="lb-online">เถื่อน</i></div><p>BOT เถื่อน</p>
      ${onlCountHTML()}</header>
    <div class="hm-main">
      ${big("bot",HM_IC.bot,"เล่นกับบอท","ต่อสู้กับบอทเพื่อรับรางวัล · เลือกเด็คแล้วเริ่มเลย","red")}
      ${big("match",HM_IC.match,"จับคู่ทันที","สุ่มคู่แข่งออนไลน์","blue",!netAvail())}
      ${big("room",HM_IC.room,"สร้างห้อง","ชวนเพื่อนมาดวลด้วยรหัสห้อง","yellow",!netAvail())}</div>
    <nav class="hm-bar" aria-label="เมนู">${tab("bag",HM_IC.bag,"กระเป๋า")}${tab("decklist",HM_IC.deck,"เด็คลิสต์")}${tab("salt",HM_IC.salt,"แลกเกลือ")}${tab("gacha",HM_IC.gacha,"สุ่มการ์ด")}${tab("rank",HM_IC.trophy,"อันดับ")}</nav>
    <div class="hm-corner"><button type="button" class="hm-cbtn" data-home="settings" aria-label="ตั้งค่า" title="ตั้งค่า">${HM_IC.gear}</button><button type="button" class="hm-cbtn" data-home="gift" aria-label="ของขวัญ" title="รับของขวัญ / กรอกโค้ด">🎁</button><button type="button" class="hm-cbtn" data-home="full" aria-label="ขยายเต็มจอ" title="ขยายเต็มจอ">${HM_IC.full}</button></div></div>`;
  h.hidden=false;
  tcPaintGiftBanner();
}

function promptAdminCode(){
  const body = `<div style="text-align:left;padding:6px 0;">
    <p style="margin:0 0 10px;font-size:14px;color:#333;">กรุณากรอกรหัสผ่านบัญชี Owner เพื่อยืนยันสิทธิ์:</p>
    <input type="password" id="admPassIn" placeholder="กรอกรหัสผ่าน Owner..." autocomplete="off" style="width:100%;box-sizing:border-box;padding:10px 12px;font-size:16px;border:2.5px solid var(--ink);border-radius:10px;margin-bottom:8px;">
    <small style="color:#64748b;font-size:12px;">* สำหรับเจ้าของระบบ (Owner) เท่านั้น — บัญชีอื่นไม่สามารถเข้าถึงได้</small>
  </div>`;
  modalAsk("👑 ยืนยันสิทธิ์เจ้าของระบบ", body, [["ยกเลิก", false], ["ตกลง", true, "primary"]]).then(ok => {
    if(!ok) return;
    const inp = document.getElementById("admPassIn");
    const val = inp ? inp.value.trim() : "";
    const active = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || "";
    const accounts = (typeof tcGetAccounts === "function" ? tcGetAccounts() : {}) || {};
    const myAcc = accounts[active.toLowerCase()] || {};
    const isOwner = (typeof tcIsOwner === "function") && tcIsOwner();
    const passMatches = myAcc && myAcc.pass && val === myAcc.pass;
    if(isOwner && passMatches){
      const p = loadProf();
      p.isOwner = true;
      p.isAdmin = true;
      p.isSuperOwner = true;
      p.dev = "owner_token";
      saveProf(p);
      if(typeof zwToast === "function") zwToast("👑 ยินดีต้อนรับท่านเจ้าของระบบ! ★");
      const adm = document.querySelector(".adm-btn");
      if(adm) adm.style.display = "flex";
      setTimeout(showOwnerPanel, 200);
    } else {
      if(typeof zwToast === "function") zwToast("❌ รหัสผ่านไม่ถูกต้อง หรือไม่มีสิทธิ์เข้าถึง!");
    }
  });
  setTimeout(()=>{
    const i = document.getElementById("admPassIn");
    if(i){ i.focus(); i.onkeydown = e => { if(e.key === "Enter"){ const btn = document.querySelector("#modal .btn.primary"); if(btn) btn.click(); } }; }
  }, 100);
}

function tcPaintGiftBanner(){
  const h = $("home");
  if(!h) return;
  const myTag = ((loadProf()||{}).name || "").toLowerCase();
  const gifts = tcGetGifts().filter(g => g.target && g.target === myTag && !(g.claimedBy && g.claimedBy.includes(myTag)));
  let gb = document.getElementById("tcGiftBanner");
  if(!gifts.length){
    if(gb) gb.remove();
    return;
  }
  if(!gb){
    gb = document.createElement("div");
    gb.id = "tcGiftBanner";
    gb.className = "hm-big";
    gb.style.cssText = "background:linear-gradient(135deg, #10b981, #059669);color:#fff;border:2.5px solid #151515;box-shadow:0 4px 0 #151515;margin-bottom:8px;cursor:pointer;display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:14px;";
    const inner = h.querySelector(".hm-main") || h.querySelector(".hm-inner");
    if(inner) inner.prepend(gb);
  }
  const topG = gifts[0];
  gb.innerHTML = `<span style="font-size:28px;">🎁</span><span class="hm-bt"><b>คุณได้รับของขวัญจากแอดมิน! (+${fmtCoin(topG.coins)} Coins / +${fmtCoin(topG.xp)} XP)</b><small>${esc(topG.msg)} — กดที่นี่เพื่อรับของรางวัลทันที</small></span><button class="btn sm primary" style="background:#ffd700;color:#151515;font-weight:700;">รับเลย</button>`;
  gb.onclick = ()=>{
    const res = tcClaimCode(topG.code, myTag);
    if(res.ok){
      if(typeof tcForceCloudSave === "function") tcForceCloudSave();
      if(typeof zwToast === "function") zwToast(`🎉 รับของขวัญสำเร็จ! +${fmtCoin(res.coins)} Coins / +${fmtCoin(res.xp)} XP`);
      showHome();
    }
  };
}

function promptRedeemGift(){
  let ov = document.getElementById("tcRedeemOverlay");
  if(!ov){
    ov = document.createElement("div");
    ov.id = "tcRedeemOverlay";
    ov.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.75);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;";
    document.body.appendChild(ov);
  }
  ov.hidden = false;
  ov.innerHTML = `
    <div style="background:#ffffff;border:3.5px solid var(--ink);border-radius:18px;box-shadow:6px 6px 0 var(--ink);width:100%;max-width:390px;overflow:hidden;box-sizing:border-box;animation:tcSlideRight 0.15s ease-out;">
      <div style="background:linear-gradient(135deg, #1e1b4b, #312e81);color:#fff;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid var(--ink);">
        <div style="font-size:16px;font-weight:800;display:flex;align-items:center;gap:8px;">
          <span>🎁</span> ใช้โค้ดของขวัญ (Redeem Code)
        </div>
        <button type="button" id="tcRedeemClose" style="background:transparent;border:none;color:#fff;font-size:20px;font-weight:700;cursor:pointer;padding:0 4px;line-height:1;">✕</button>
      </div>

      <div style="padding:16px;">
        <p style="font-size:13.5px;color:#334155;margin:0 0 10px;line-height:1.5;">
          กรอกรหัสของขวัญที่คุณได้รับ เพื่อรับเหรียญและเลเวล XP ฟรี!
        </p>

        <label style="display:block;font-size:12px;font-weight:700;color:#64748b;margin-bottom:4px;">รหัสของขวัญ (GIFT CODE):</label>
        <input type="text" id="tcRedeemInput" placeholder="เช่น GIFT-1234-ABCD" autocomplete="off" spellcheck="false" style="width:100%;box-sizing:border-box;padding:11px 12px;font-size:17px;font-weight:800;font-family:monospace;letter-spacing:1.5px;text-transform:uppercase;border:2.5px solid var(--ink);border-radius:10px;margin-bottom:6px;background:#f8fafc;">
        
        <div id="tcRedeemErrMsg" style="min-height:20px;margin-bottom:8px;font-size:12.5px;font-weight:700;color:#dc2626;display:none;"></div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px;">
          <button type="button" id="tcRedeemCancel" style="padding:10px;font-size:14px;font-weight:700;border:2.5px solid var(--ink);border-radius:10px;background:#f1f5f9;color:#475569;cursor:pointer;box-shadow:0 3px 0 var(--ink);">
            ยกเลิก
          </button>
          <button type="button" id="tcRedeemSubmit" style="padding:10px;font-size:14px;font-weight:700;border:2.5px solid var(--ink);border-radius:10px;background:#8b5cf6;color:#fff;cursor:pointer;box-shadow:0 3px 0 var(--ink);">
            🎉 รับของรางวัล
          </button>
        </div>
      </div>
    </div>
  `;

  const inp = document.getElementById("tcRedeemInput");
  const errBox = document.getElementById("tcRedeemErrMsg");
  const closeBtn = document.getElementById("tcRedeemClose");
  const cancelBtn = document.getElementById("tcRedeemCancel");
  const submitBtn = document.getElementById("tcRedeemSubmit");

  const close = () => { ov.hidden = true; };
  if(closeBtn) closeBtn.onclick = close;
  if(cancelBtn) cancelBtn.onclick = close;

  const doRedeem = () => {
    if(!inp) return;
    const rawVal = inp.value.trim().toUpperCase();
    if(!rawVal){
      if(errBox){
        errBox.textContent = "⚠️ กรุณากรอกรหัสของขวัญ";
        errBox.style.display = "block";
      }
      inp.focus();
      return;
    }
    const res = tcClaimCode(rawVal);
    if(res.ok){
      ov.hidden = true;
      if(typeof tcForceCloudSave === "function") tcForceCloudSave();
      if(typeof zwToast === "function") zwToast(`🎉 รับของขวัญสำเร็จ! +${fmtCoin(res.coins)} Coins / +${fmtCoin(res.xp)} XP (บันทึกขึ้น Cloud แล้ว)`);
      if(typeof showHome === "function") showHome();
    } else {
      if(errBox){
        errBox.textContent = "❌ " + res.err;
        errBox.style.display = "block";
      }
      if(typeof zwToast === "function") zwToast(`❌ ${res.err}`);
      inp.focus();
    }
  };

  if(submitBtn) submitBtn.onclick = doRedeem;
  if(inp){
    inp.focus();
    inp.onkeydown = e => {
      if(e.key === "Enter") doRedeem();
      else if(e.key === "Escape") close();
      else {
        if(errBox) errBox.style.display = "none";
      }
    };
  }
}

let tcAdminCurTab = "coins";
let tcInspectCodeTarget = null;
let tcAdminTargetPlayer = null;

function tcRefreshPlayerPanelIfNeeded(){
  const admOv = document.getElementById("tcAdminOverlay");
  if(!admOv || admOv.hidden || tcAdminCurTab !== "players") return;
  // If editing a player, DO NOT auto-refresh and wipe user input!
  if(tcAdminTargetPlayer) return;
  const wrap = document.getElementById("tcPlayerListWrap");
  const sub = document.getElementById("tcAdminSub");
  const wrapScroll = wrap ? wrap.scrollTop : 0;
  const subScroll = sub ? sub.scrollTop : 0;
  const searchEl = document.getElementById("tcPlayerSearch");
  const searchVal = searchEl ? searchEl.value : "";

  showOwnerPanel("players");

  const newWrap = document.getElementById("tcPlayerListWrap");
  const newSub = document.getElementById("tcAdminSub");
  const newSearch = document.getElementById("tcPlayerSearch");
  if(newWrap) newWrap.scrollTop = wrapScroll;
  if(newSub) newSub.scrollTop = subScroll;
  if(newSearch && searchVal){
    newSearch.value = searchVal;
    const q = searchVal.trim().toLowerCase();
    admOv.querySelectorAll(".tc-player-row").forEach(row => {
      const s = row.dataset.search || "";
      row.style.display = (!q || s.includes(q)) ? "block" : "none";
    });
  }
}

function tcRefreshGiftInspectIfNeeded(){
  const admOv = document.getElementById("tcAdminOverlay");
  if(!admOv || admOv.hidden || tcAdminCurTab !== "gift_inspect") return;
  if(tcInspectCodeTarget) return;
  const sub = document.getElementById("tcAdminSub");
  const subScroll = sub ? sub.scrollTop : 0;
  showOwnerPanel("gift_inspect");
  const newSub = document.getElementById("tcAdminSub");
  if(newSub) newSub.scrollTop = subScroll;
}

function showOwnerPanel(tab){
  if(typeof tcIsAdmin === "function" && !tcIsAdmin()){
    if(typeof zwToast === "function") zwToast("❌ คุณไม่มีสิทธิ์เข้าถึงเมนูผู้ดูแลระบบ");
    const ov = document.getElementById("tcAdminOverlay");
    if(ov) ov.hidden = true;
    return;
  }
  if(tab && tab !== "passcode"){
    if(tab !== "gift_inspect") tcInspectCodeTarget = null;
    if(tab !== "players") tcAdminTargetPlayer = null;
    tcAdminCurTab = tab;
  }
  else if(tcAdminCurTab === "passcode") tcAdminCurTab = "coins";
  let ov = document.getElementById("tcAdminOverlay");
  if(!ov){
    ov = document.createElement("div");
    ov.id = "tcAdminOverlay";
    ov.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.8);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;";
    document.body.appendChild(ov);
  }
  ov.hidden = false;
  
  const p = loadProf(), c = loadColl(), s = loadStats();
  const isOw = (typeof tcIsOwner === "function") && (tcIsOwner() || tcIsOwner(p.name) || tcIsOwner(tcGetActiveUser()));
  if(!isOw && (tcAdminCurTab === "admins" || tcAdminCurTab === "gift_inspect" || tcAdminCurTab === "players")){
    tcAdminCurTab = "coins";
  }
  const myTag = (typeof tcFormatUserLabel === "function") ? tcFormatUserLabel(p) : (p.displayName || p.name || "ผู้ดูแล");
  const cardCount = Object.keys(c.cards || {}).length;

  const btnStyle = (active, color) => `width:100%;text-align:left;padding:10px 14px;font-size:13.5px;font-weight:800;border:2.5px solid var(--ink);border-radius:12px;cursor:pointer;display:flex;align-items:center;gap:10px;box-sizing:border-box;margin-bottom:8px;transition:all .1s;` +
    (active ? `background:${color||"#f3c81a"};color:#151515;box-shadow:inset 0 0 0 2px #fff, 0 4px 0 var(--ink);transform:translateY(-1px);` : `background:#fff;color:var(--ink);box-shadow:0 3px 0 var(--ink);`);

  // Left Menu HTML
  const leftMenu = `
    <div id="tcAdminMenu" style="width:290px;flex-shrink:0;background:#fffdfa;border:3.5px solid var(--ink);border-radius:18px;box-shadow:6px 6px 0 var(--ink);overflow:hidden;box-sizing:border-box;display:flex;flex-direction:column;max-height:88vh;height:88vh;">
      <div style="background:linear-gradient(135deg, #0f172a, #1e293b);color:#fff;padding:14px 16px;border-bottom:3.5px solid var(--ink);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <b style="font-size:16px;color:#ffd700;display:flex;align-items:center;gap:6px;">👑 แผงผู้ดูแลระบบ</b>
          <span style="font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:99px;background:${isOw?'#f59e0b':'#3b82f6'};color:#fff;border:1px solid rgba(255,255,255,0.3);">${isOw?'👑 OWNER':'🛡️ ADMIN'}</span>
        </div>
        <div style="font-size:12px;color:#cbd5e1;margin-top:5px;line-height:1.4;word-break:break-word;">
          บัญชี: <b style="color:#fff;">${esc(myTag)}</b> ★
        </div>
      </div>
      
      <div id="tcAdminStatsBox" style="padding:12px 14px;background:#fefce8;border-bottom:2px dashed #cbd5e1;font-size:12.5px;color:#334155;line-height:1.6;">
        <div style="display:flex;justify-content:space-between;margin-bottom:3px;">
          <span>💰 เหรียญ:</span><b style="color:#b45309;">${fmtCoin(c.coins||0)}</b>
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:3px;">
          <span>⭐ เลเวล:</span><b>Lv.${s.level||1} <small style="color:#64748b;">(${fmtCoin(s.xp||0)} XP)</small></b>
        </div>
        <div style="display:flex;justify-content:space-between;">
          <span>🃏 การ์ดในคลัง:</span><b>${cardCount} ชนิด</b>
        </div>
      </div>

      <div id="tcAdminMenuTabs" style="padding:12px;flex:1;overflow-y:auto;">
        <button type="button" class="tc-adm-tab" data-tab="coins" style="${btnStyle(tcAdminCurTab==='coins', '#fcd34d')}">
          <span style="font-size:16px;">💰</span><span>เสกเหรียญ (Coins)</span>
        </button>
        <button type="button" class="tc-adm-tab" data-tab="xp" style="${btnStyle(tcAdminCurTab==='xp', '#93c5fd')}">
          <span style="font-size:16px;">⭐</span><span>เสก XP (เลเวล)</span>
        </button>
        <button type="button" class="tc-adm-tab" data-tab="unlock" style="${btnStyle(tcAdminCurTab==='unlock', '#86efac')}">
          <span style="font-size:16px;">🃏</span><span>ปลดล็อคการ์ดครบ 100%</span>
        </button>
        <button type="button" class="tc-adm-tab" data-tab="gift" style="${btnStyle(tcAdminCurTab==='gift', '#d8b4fe')}">
          <span style="font-size:16px;">🎁</span><span>สร้างโค้ดของขวัญ</span>
        </button>
        ${isOw ? `
        <button type="button" class="tc-adm-tab" data-tab="admins" style="${btnStyle(tcAdminCurTab==='admins', '#fed7aa')}">
          <span style="font-size:16px;">👑</span><span>จัดการแอดมิน</span>
        </button>
        <button type="button" class="tc-adm-tab" data-tab="gift_inspect" style="${btnStyle(tcAdminCurTab==='gift_inspect', '#c7d2fe')}">
          <span style="font-size:16px;">📋</span><span>ข้อมูลโค้ดของขวัญ</span>
        </button>
        <button type="button" class="tc-adm-tab" data-tab="players" style="${btnStyle(tcAdminCurTab==='players', '#fbcfe8')}">
          <span style="font-size:16px;">👥</span><span>จัดการผู้เล่น (Player Data)</span>
        </button>` : ''}
      </div>

      <div style="padding:12px;border-top:2px solid #e2e8f0;background:#fff;">
        <button type="button" id="tcAdmClose" style="width:100%;padding:10px;font-size:13.5px;font-weight:800;border:2.5px solid var(--ink);border-radius:12px;background:#f1f5f9;color:#334155;cursor:pointer;box-shadow:0 3px 0 var(--ink);">
          ✕ ปิดหน้าต่างแอดมิน
        </button>
      </div>
    </div>
  `;

  // Right Sub-panel Generator
  let rightContent = '';
  if(tcAdminCurTab === 'coins'){
    rightContent = `
      <div style="font-size:16px;font-weight:800;color:#0f172a;margin-bottom:4px;display:flex;align-items:center;gap:6px;">
        <span>💰</span> เสกเหรียญ (Coins)
      </div>
      <p style="font-size:13px;color:#64748b;margin:0 0 12px;">ระบุจำนวนเหรียญที่ต้องการเพิ่มเข้าบัญชีของคุณ</p>
      
      <div style="background:#fffbeb;border:2px solid #fde68a;border-radius:10px;padding:8px 12px;margin-bottom:12px;font-size:13px;">
        ยอดเหรียญปัจจุบัน: <b style="color:#b45309;font-size:15px;">${fmtCoin(c.coins||0)}</b> เหรียญ
      </div>

      <label style="display:block;font-size:12.5px;font-weight:700;color:#334155;margin-bottom:4px;">จำนวนเหรียญที่จะเสก:</label>
      <input type="number" id="tcAdmInpCoins" value="1000000" min="1" max="999999999" style="width:100%;box-sizing:border-box;padding:10px 12px;font-size:18px;font-weight:700;border:2.5px solid var(--ink);border-radius:10px;margin-bottom:14px;">

      <div style="margin-top:auto;">
        <button type="button" id="tcAdmDoCoins" style="width:100%;padding:11px;font-size:15px;font-weight:700;background:#f59e0b;color:#151515;border:2.5px solid var(--ink);border-radius:10px;cursor:pointer;box-shadow:0 3px 0 var(--ink);">
          ตกลงเสกเหรียญ
        </button>
      </div>
    `;
  } else if(tcAdminCurTab === 'xp'){
    rightContent = `
      <div style="font-size:16px;font-weight:800;color:#0f172a;margin-bottom:4px;display:flex;align-items:center;gap:6px;">
        <span>⭐</span> เสกค่าประสบการณ์ (XP) / เลเวล
      </div>
      <p style="font-size:13px;color:#64748b;margin:0 0 12px;">เพิ่มค่า XP และอัปเลเวลบัญชีทันที</p>
      
      <div style="background:#eff6ff;border:2px solid #bfdbfe;border-radius:10px;padding:8px 12px;margin-bottom:12px;font-size:13px;">
        สถานะปัจจุบัน: <b>Lv.${s.level||1}</b> (<span style="color:#2563eb;">${fmtCoin(s.xp||0)} XP</span>)
      </div>

      <label style="display:block;font-size:12.5px;font-weight:700;color:#334155;margin-bottom:4px;">จำนวน XP ที่จะเพิ่ม:</label>
      <input type="number" id="tcAdmInpXp" value="1000000" min="1" max="999999999" style="width:100%;box-sizing:border-box;padding:10px 12px;font-size:18px;font-weight:700;border:2.5px solid var(--ink);border-radius:10px;margin-bottom:8px;">
      
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">
        <button type="button" class="tc-xp-chip" data-val="500000" data-lv100="1" style="padding:6px 14px;font-size:13px;font-weight:700;border:2px solid var(--ink);border-radius:8px;background:#dbeafe;color:#1e40af;cursor:pointer;">🚀 Lv.100 ทันที</button>
      </div>

      <div style="margin-top:auto;">
        <button type="button" id="tcAdmDoXp" style="width:100%;padding:11px;font-size:15px;font-weight:700;background:#3b82f6;color:#fff;border:2.5px solid var(--ink);border-radius:10px;cursor:pointer;box-shadow:0 3px 0 var(--ink);">
          ตกลงเพิ่ม XP
        </button>
      </div>
    `;
  } else if(tcAdminCurTab === 'unlock'){
    rightContent = `
      <div style="font-size:16px;font-weight:800;color:#0f172a;margin-bottom:4px;display:flex;align-items:center;gap:6px;">
        <span>🃏</span> ปลดล็อคการ์ดครบ 100%
      </div>
      <p style="font-size:13px;color:#64748b;margin:0 0 12px;">ปลดล็อคการ์ดทุกใบในเกม x4 ใบเข้าคลังทันที</p>
      
      <div style="background:#f0fdf4;border:2px solid #bbf7d0;border-radius:10px;padding:10px 12px;margin-bottom:14px;font-size:13px;line-height:1.6;color:#166534;">
        <div><b>สิ่งที่ระบบจะปลดล็อคให้:</b></div>
        <div>✓ การ์ดทุกใบในชุดหลัก (ทุก Print x4 ใบ)</div>
        <div>✓ การ์ดระดับลับ SEC (SECR) ทุกใบ x4 ใบ</div>
        <div>✓ การ์ดโปรโมชั่น (PRMO) และภาพพิเศษทุกใบ x4 ใบ</div>
        <div>✓ เกลือสำหรับคราฟต์การ์ดทุกระดับ x99 เม็ด</div>
      </div>

      <div style="margin-top:auto;">
        <button type="button" id="tcAdmDoUnlock" style="width:100%;padding:11px;font-size:15px;font-weight:700;background:#10b981;color:#fff;border:2.5px solid var(--ink);border-radius:10px;cursor:pointer;box-shadow:0 3px 0 var(--ink);">
          🔥 ยืนยันปลดล็อคการ์ดทั้งหมด 100%
        </button>
      </div>
    `;
  } else if(tcAdminCurTab === 'gift'){
    rightContent = `
      <div style="font-size:16px;font-weight:800;color:#0f172a;margin-bottom:4px;display:flex;align-items:center;gap:6px;">
        <span>🎁</span> สร้างโค้ดของขวัญ (Gift Code)
      </div>
      <p style="font-size:13px;color:#64748b;margin:0 0 10px;">ติ๊กเลือกของรางวัล ระบุจำนวนคนและเวลาหมดอายุ เพื่อนำโค้ดไปแจก</p>
      
      <div id="tcGiftFormWrap">
        <div style="background:#f8fafc;border:2px solid #cbd5e1;border-radius:10px;padding:10px;margin-bottom:10px;">
          <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:700;cursor:pointer;margin-bottom:6px;">
            <input type="checkbox" id="tcGiftChkCoins" checked style="width:18px;height:18px;cursor:pointer;">
            <span>💰 แจกเหรียญ (Coins)</span>
          </label>
          <div id="tcGiftCoinsBox" style="margin-left:26px;margin-bottom:8px;">
            <input type="number" id="tcGiftValCoins" value="500000" min="1" max="999999999" style="width:100%;box-sizing:border-box;padding:8px 10px;font-size:15px;font-weight:700;border:2px solid var(--ink);border-radius:8px;">
          </div>

          <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:700;cursor:pointer;margin-bottom:6px;">
            <input type="checkbox" id="tcGiftChkXp" checked style="width:18px;height:18px;cursor:pointer;">
            <span>⭐ แจกค่าประสบการณ์ (XP)</span>
          </label>
          <div id="tcGiftXpBox" style="margin-left:26px;">
            <input type="number" id="tcGiftValXp" value="100000" min="1" max="999999999" style="width:100%;box-sizing:border-box;padding:8px 10px;font-size:15px;font-weight:700;border:2px solid var(--ink);border-radius:8px;">
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;">
          <div>
            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">👥 จำนวนคนที่ใช้ได้:</label>
            <input type="number" id="tcGiftValMax" value="10" min="1" max="9999" style="width:100%;box-sizing:border-box;padding:8px 10px;font-size:15px;font-weight:700;border:2px solid var(--ink);border-radius:8px;">
            <small style="color:#64748b;font-size:11px;">(คนละ 1 ครั้ง)</small>
          </div>
          <div>
            <label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">⏳ หมดอายุใน (ชม.):</label>
            <input type="number" id="tcGiftValExp" value="24" min="1" max="8760" style="width:100%;box-sizing:border-box;padding:8px 10px;font-size:15px;font-weight:700;border:2px solid var(--ink);border-radius:8px;">
            <small style="color:#64748b;font-size:11px;">(ชั่วโมง)</small>
          </div>
        </div>

        <div style="margin-top:auto;">
          <button type="button" id="tcAdmDoGenGift" style="width:100%;padding:11px;font-size:15px;font-weight:700;background:#8b5cf6;color:#fff;border:2.5px solid var(--ink);border-radius:10px;cursor:pointer;box-shadow:0 3px 0 var(--ink);">
            ✨ ตกลงสร้างโค้ด
          </button>
        </div>
      </div>
      <div id="tcGiftResultBox" style="display:none;"></div>
    `;
  } else if(tcAdminCurTab === 'admins'){
    const allAccounts = (typeof tcGetAllPlayerAccounts === "function") ? tcGetAllPlayerAccounts() : tcGetAccounts();
    const admins = tcGetAdminList();
    const knownUsers = (typeof tcGetKnownUsers === "function") ? tcGetKnownUsers() : [];
    const eligibleUsers = knownUsers.filter(u => {
      const uLow = u.toLowerCase();
      return !tcIsOwner(u) && !admins.some(a => a.toLowerCase() === uLow);
    });

    const rows = admins.map(a => {
      const isOwTag = tcIsOwner(a);
      const acc = allAccounts[a.toLowerCase()];
      const dispLabel = (typeof tcFormatUserLabel === "function") ? tcFormatUserLabel(acc || a) : a;
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;background:#fff;border:2.5px solid var(--ink);border-radius:10px;margin-bottom:8px;font-size:13.5px;box-shadow:0 2px 0 var(--ink);">
          <span style="font-weight:800;color:#0f172a;word-break:break-word;flex:1;min-width:0;">${isOwTag?'👑':'🛡️'} ${esc(dispLabel)}</span>
          ${isOwTag ? `<span style="font-size:11px;font-weight:800;color:#b45309;background:#fef3c7;padding:3px 8px;border-radius:6px;border:1px solid #f59e0b;white-space:nowrap;">เจ้าของ</span>` : `
          <button type="button" class="tc-btn-kick-admin" data-tag="${esc(a)}" style="padding:5px 10px;font-size:12px;font-weight:800;background:#fee2e2;color:#b91c1c;border:1.5px solid #ef4444;border-radius:6px;cursor:pointer;white-space:nowrap;">
            ❌ เตะ/ปลด
          </button>`}
        </div>
      `;
    }).join("");

    rightContent = `
      <div style="font-size:16px;font-weight:800;color:#0f172a;margin-bottom:4px;display:flex;align-items:center;gap:6px;">
        <span>👑</span> จัดการแอดมิน (Admin List)
      </div>
      <p style="font-size:13px;color:#64748b;margin:0 0 10px;">เจ้าของระบบสามารถแต่งตั้งหรือปลดสิทธิ์ผู้ดูแลคนอื่นได้ (อิงตาม Username ประจำตัว)</p>
      
      <div style="max-height:280px;overflow-y:auto;background:#f8fafc;border:2.5px solid var(--ink);border-radius:12px;padding:10px;margin-bottom:12px;">
        ${rows}
      </div>

      <label style="display:block;font-size:12.5px;font-weight:700;color:#334155;margin-bottom:4px;">แต่งตั้งแอดมินคนใหม่ (เลือกหรือพิมพ์ Username#แท็ก):</label>
      <div style="display:flex;gap:6px;margin-bottom:4px;">
        <input type="text" id="tcAdmNewTag" list="tcKnownUsersList" placeholder="พิมพ์หรือเลือกผู้เล่น เช่น Mick#1024" style="flex:1;box-sizing:border-box;padding:10px 12px;font-size:14px;border:2.5px solid var(--ink);border-radius:10px;box-shadow:0 2px 0 var(--ink);background:#fff;">
        <datalist id="tcKnownUsersList">
          ${eligibleUsers.map(u => {
            const acc = allAccounts[u.toLowerCase()];
            const disp = (typeof tcFormatUserLabel === "function") ? tcFormatUserLabel(acc || u) : u;
            return `<option value="${esc(disp)}">${esc(disp)}</option>`;
          }).join("")}
        </datalist>
        <button type="button" id="tcAdmDoAddAdmin" style="padding:10px 14px;font-size:13px;font-weight:800;background:#ea580c;color:#fff;border:2.5px solid var(--ink);border-radius:10px;cursor:pointer;white-space:nowrap;box-shadow:0 2px 0 var(--ink);">
          + แต่งตั้ง
        </button>
      </div>
      <div id="tcAdmAddErr" style="font-size:12px;color:#dc2626;font-weight:700;min-height:18px;margin-bottom:4px;"></div>
    `;
  } else if(tcAdminCurTab === 'gift_inspect'){
    if(!isOw){
      rightContent = `<p style="color:#ef4444;font-weight:700;padding:20px;text-align:center;">เฉพาะ OWNER เท่านั้นที่เข้าถึงหน้านี้ได้</p>`;
    } else {
      const allGifts = tcGetGifts();
      if(tcInspectCodeTarget){
        const g = allGifts.find(x => (x.code || "").toUpperCase() === tcInspectCodeTarget.toUpperCase());
        if(!g){
          rightContent = `
            <div style="text-align:center;padding:28px 14px;">
              <p style="color:#ef4444;font-weight:700;margin-bottom:12px;font-size:14px;">⚠️ ไม่พบข้อมูลโค้ดนี้ (อาจถูกลบไปแล้ว)</p>
              <button type="button" id="tcBtnBackGifts" style="padding:8px 16px;font-size:13px;font-weight:700;border:2px solid var(--ink);border-radius:8px;background:#f1f5f9;cursor:pointer;">
                ← กลับรายการโค้ด
              </button>
            </div>
          `;
        } else {
          const claimList = (g.claimedList && g.claimedList.length > 0)
            ? g.claimedList
            : (g.claimedBy || []).map(u => ({ user: u, time: null }));
          const claimedCount = claimList.length;
          const maxUses = g.maxUses || 1;
          const isExpired = g.expiresAt && Date.now() > g.expiresAt;
          const isFull = claimedCount >= maxUses;

          let rewardItems = [];
          if(g.coins && g.coins > 0) rewardItems.push(`💰 +${fmtCoin(g.coins)} เหรียญ`);
          if(g.xp && g.xp > 0) rewardItems.push(`⭐ +${fmtCoin(g.xp)} XP`);
          const rewardStr = rewardItems.length > 0 ? rewardItems.join(" + ") : "ไม่มีรางวัล";

          const rows = claimList.map((c, idx) => {
            const seq = idx + 1;
            const uName = typeof c === "object" ? (c.user || "ไม่ระบุ") : c;
            const cTime = typeof c === "object" && c.time ? tcFormatDate(c.time) : "";
            return `
              <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#fff;border:1.5px solid #e2e8f0;border-radius:8px;margin-bottom:6px;font-size:13px;">
                <div style="display:flex;align-items:center;gap:8px;overflow:hidden;">
                  <span style="font-size:14px;font-weight:900;color:#4f46e5;min-width:24px;text-align:right;">${seq}.</span>
                  <b style="color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(uName)}</b>
                </div>
                ${cTime ? `<span style="font-size:11px;color:#64748b;white-space:nowrap;margin-left:8px;">${cTime}</span>` : ''}
              </div>
            `;
          }).join("");

          rightContent = `
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
              <button type="button" id="tcBtnBackGifts" style="padding:5px 12px;font-size:12.5px;font-weight:700;border:2px solid var(--ink);border-radius:8px;background:#f8fafc;cursor:pointer;">
                ← ย้อนกลับ
              </button>
              <span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;background:#e0e7ff;color:#3730a3;">
                รายละเอียดโค้ด
              </span>
            </div>

            <div style="background:#f8fafc;border:2px solid #cbd5e1;border-radius:10px;padding:10px 12px;margin-bottom:10px;">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                <b style="font-size:17px;font-family:monospace;letter-spacing:1px;color:#312e81;user-select:all;">${esc(g.code)}</b>
                <button type="button" id="tcBtnCopyDetailCode" data-code="${esc(g.code)}" style="padding:3px 8px;font-size:11.5px;font-weight:700;border:1.5px solid var(--ink);border-radius:6px;background:#fff;cursor:pointer;">
                  📋 คัดลอก
                </button>
              </div>
              <div style="font-size:12px;color:#475569;line-height:1.6;">
                <div>• <b>ผู้สร้างโค้ด:</b> <b style="color:#0f172a;">${esc(g.creator || "ไม่ระบุ")}</b></div>
                <div>• <b>ของรางวัล:</b> <b style="color:#0284c7;">${rewardStr}</b></div>
                <div>• <b>จำนวนการใช้งาน:</b> <b style="color:${isFull?'#dc2626':'#0f172a'};">${claimedCount}/${maxUses} คน</b></div>
                <div>• <b>สร้างเมื่อ:</b> ${tcFormatDate(g.createdAt)}</div>
                <div>• <b>หมดอายุเมื่อ:</b> ${tcFormatDate(g.expiresAt)} ${isExpired ? '<b style="color:#dc2626;">(หมดอายุแล้ว)</b>' : ''}</div>
              </div>
              <div style="margin-top:8px;text-align:right;">
                <button type="button" id="tcBtnDeleteDetailCode" data-code="${esc(g.code)}" style="padding:4px 10px;font-size:11.5px;font-weight:700;background:#fee2e2;color:#b91c1c;border:1.5px solid #ef4444;border-radius:6px;cursor:pointer;">
                  ❌ ลบโค้ดนี้ทิ้ง
                </button>
              </div>
            </div>

            <div style="font-size:13px;font-weight:800;color:#0f172a;margin-bottom:6px;display:flex;align-items:center;justify-content:space-between;">
              <span>👥 รายชื่อผู้ที่กรอกโค้ดนี้ (${claimedCount} คน):</span>
              <span style="font-size:11px;color:#64748b;font-weight:600;">เรียงตามลำดับ</span>
            </div>

            <div style="max-height:200px;overflow-y:auto;background:#ffffff;border:2px solid #cbd5e1;border-radius:10px;padding:6px;">
              ${claimList.length === 0 ? `
                <div style="text-align:center;padding:24px 8px;font-size:12.5px;color:#94a3b8;">
                  ยังไม่มีผู้เล่นคนใดใช้โค้ดนี้
                </div>
              ` : rows}
            </div>
          `;
        }
      } else {
        const cards = allGifts.map(g => {
          const claimList = (g.claimedList && g.claimedList.length > 0)
            ? g.claimedList
            : (g.claimedBy || []).map(u => ({ user: u, time: null }));
          const claimedCount = claimList.length;
          const maxUses = g.maxUses || 1;
          const isExpired = g.expiresAt && Date.now() > g.expiresAt;
          const isFull = claimedCount >= maxUses;

          let rewardItems = [];
          if(g.coins && g.coins > 0) rewardItems.push(`💰 +${fmtCoin(g.coins)} เหรียญ`);
          if(g.xp && g.xp > 0) rewardItems.push(`⭐ +${fmtCoin(g.xp)} XP`);
          const rewardStr = rewardItems.length > 0 ? rewardItems.join(" + ") : "ไม่มีรางวัล";

          let statusBadge = "";
          if(isExpired){
            statusBadge = `<span style="font-size:10.5px;font-weight:800;padding:2px 6px;border-radius:4px;background:#fee2e2;color:#b91c1c;">หมดอายุ</span>`;
          } else if(isFull){
            statusBadge = `<span style="font-size:10.5px;font-weight:800;padding:2px 6px;border-radius:4px;background:#f1f5f9;color:#64748b;">ใช้ครบแล้ว</span>`;
          } else {
            statusBadge = `<span style="font-size:10.5px;font-weight:800;padding:2px 6px;border-radius:4px;background:#dcfce7;color:#166534;">ใช้งานได้</span>`;
          }

          return `
            <div style="background:#fff;border:2px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-bottom:8px;box-shadow:0 1px 3px rgba(0,0,0,0.05);">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
                <b style="font-size:15px;font-family:monospace;letter-spacing:1px;color:#1e1b4b;">${esc(g.code)}</b>
                ${statusBadge}
              </div>
              <div style="font-size:12px;color:#475569;line-height:1.5;margin-bottom:8px;">
                <div>👤 <b>ผู้สร้าง:</b> <b style="color:#0f172a;">${esc(g.creator || "ไม่ระบุ")}</b></div>
                <div>🎁 <b>ของรางวัล:</b> <b style="color:#0284c7;">${rewardStr}</b></div>
                <div>👥 <b>การใช้งาน:</b> <b style="color:${isFull ? '#dc2626' : '#16a34a'};">${claimedCount}/${maxUses} คน</b></div>
                <div>⏳ <b>หมดอายุ:</b> <span>${tcFormatDate(g.expiresAt)}</span></div>
              </div>
              <div style="display:flex;gap:6px;justify-content:flex-end;">
                <button type="button" class="tc-btn-inspect-code" data-code="${esc(g.code)}" style="padding:4px 10px;font-size:11.5px;font-weight:700;border:1.5px solid var(--ink);border-radius:6px;background:#e0e7ff;color:#3730a3;cursor:pointer;">
                  🔍 ดูคนกรอก (${claimedCount})
                </button>
                <button type="button" class="tc-btn-delete-code" data-code="${esc(g.code)}" style="padding:4px 8px;font-size:11.5px;font-weight:700;border:1.5px solid #ef4444;border-radius:6px;background:#fee2e2;color:#b91c1c;cursor:pointer;">
                  ❌ ลบ
                </button>
              </div>
            </div>
          `;
        }).join("");

        rightContent = `
          <div style="font-size:16px;font-weight:800;color:#0f172a;margin-bottom:4px;display:flex;align-items:center;justify-content:space-between;">
            <span style="display:flex;align-items:center;gap:6px;">📋 ข้อมูลโค้ดของขวัญ</span>
            <span style="font-size:10px;font-weight:800;padding:2px 7px;border-radius:99px;background:#fef3c7;color:#b45309;">OWNER ONLY</span>
          </div>
          <p style="font-size:12.5px;color:#64748b;margin:0 0 10px;">ตรวจสอบโค้ดของขวัญทั้งหมดที่สร้างขึ้น ดูรายชื่อคนกรอก หรือลบโค้ด</p>

          <div style="flex:1;min-height:260px;max-height:calc(88vh - 180px);overflow-y:auto;background:#fdfbf7;border:2.5px solid var(--ink);border-radius:14px;padding:10px;box-shadow:inset 0 2px 4px rgba(0,0,0,0.04);">
            ${allGifts.length === 0 ? `
              <div style="text-align:center;padding:32px 10px;color:#64748b;">
                <div style="font-size:32px;margin-bottom:6px;">🎁</div>
                <b style="font-size:14px;color:#334155;">ยังไม่มีโค้ดของขวัญในระบบ</b>
                <p style="font-size:12px;margin:4px 0 0;">ไปที่แท็บ "สร้างโค้ดของขวัญ" เพื่อสร้างโค้ดแจกผู้เล่น</p>
              </div>
            ` : cards}
          </div>
        `;
      }
    }
  } else if(tcAdminCurTab === 'players'){
    if(!isOw){
      rightContent = `<p style="color:#ef4444;font-weight:700;padding:20px;text-align:center;">เฉพาะ OWNER เท่านั้นที่เข้าถึงหน้านี้ได้</p>`;
    } else {
      const allAccounts = (typeof tcGetAllPlayerAccounts === "function") ? tcGetAllPlayerAccounts() : tcGetAccounts();
      const accountsList = Object.values(allAccounts);

      if(tcAdminTargetPlayer){
        const targetTag = tcAdminTargetPlayer;
        const k = targetTag.toLowerCase();
        const acc = allAccounts[k] || { full: targetTag, name: targetTag.split("#")[0], tag: targetTag.split("#")[1] || "1000", created: Date.now() };
        const data = tcGetAccountData(acc);
        const isOnline = Boolean(typeof tcIsUserOnline === "function" ? tcIsUserOnline(acc.full) : false);
        const lastSeenTs = (typeof tcGetUserLastSeen === "function") ? tcGetUserLastSeen(acc) : (acc.lastSeen || acc.created);
        const isTargetOwner = (typeof tcIsOwner === "function") && tcIsOwner(acc.full);

        rightContent = `
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
            <button type="button" id="tcBtnBackPlayers" style="padding:5px 12px;font-size:12.5px;font-weight:700;border:2px solid var(--ink);border-radius:8px;background:#f8fafc;cursor:pointer;">
              ← กลับรายชื่อผู้เล่น
            </button>
            <span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;background:#fce7f3;color:#9d174d;">
              ตั้งค่าข้อมูลผู้เล่น
            </span>
          </div>

          <div style="background:#f8fafc;border:2px solid #cbd5e1;border-radius:10px;padding:10px 12px;margin-bottom:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
              <b style="font-size:16px;color:#0f172a;">${esc(tcFormatUserLabel(acc))}</b>
              ${isOnline ? '<span style="font-size:11px;font-weight:800;padding:2px 7px;border-radius:99px;background:#dcfce7;color:#15803d;">🟢 ออนไลน์ขณะนี้</span>' : '<span style="font-size:11px;font-weight:800;padding:2px 7px;border-radius:99px;background:#f1f5f9;color:#64748b;">⚪ ออฟไลน์</span>'}
            </div>
            <div style="font-size:12px;color:#475569;line-height:1.6;">
              <div>• <b>สถานะออนไลน์:</b> ${isOnline ? '<b style="color:#16a34a;">ออนไลน์อยู่ตอนนี้</b>' : 'ออฟไลน์'}</div>
              <div>• <b>ออนไลน์ล่าสุด:</b> <span>${isOnline ? '<b style="color:#16a34a;">กำลังใช้งาน</b>' : tcFormatDate(lastSeenTs)}</span></div>
              <div>• <b>วันที่สมัคร:</b> <span>${tcFormatDate(acc.created)}</span></div>
            </div>
          </div>

          <div style="background:#fff;border:2px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:12px;">
            <div style="font-size:13.5px;font-weight:800;color:#0f172a;margin-bottom:8px;">
              ⚙️ ข้อมูลและสถานะผู้เล่น:
            </div>

            <div style="background:#fef9ed;border:2.5px solid var(--ink);border-radius:14px;padding:14px 16px;margin-bottom:14px;box-shadow:0 3px 0 var(--ink);">
              <div style="margin-bottom:8px;">
                <span style="font-size:12px;color:#475569;display:block;">🏷️ <b>ชื่อที่ใช้แสดงผล (Display Name):</b></span>
                <b style="font-size:16.5px;color:#0f172a;word-break:break-word;">${esc(acc.displayName || acc.name || "ผู้เล่น")}</b>
              </div>
              <div style="margin-bottom:8px;">
                <span style="font-size:12px;color:#475569;display:block;">🆔 <b>Username ถาวร (สำหรับระบุตัว / ล็อคอิน):</b></span>
                <b style="font-size:15px;color:#2563eb;font-family:monospace;word-break:break-word;">@${esc(acc.username || acc.name)}#${esc(acc.tag)}</b> <span style="font-size:11px;color:#64748b;font-weight:normal;">🔒 (ล็อคถาวร)</span>
              </div>
              <div>
                <span style="font-size:12px;color:#475569;display:block;">📋 <b>รูปแบบแสดงในระบบ:</b></span>
                <b style="font-size:13px;color:#334155;background:#f1f5f9;padding:3px 10px;border-radius:6px;display:inline-block;word-break:break-word;border:1px solid #cbd5e1;">${esc(tcFormatUserLabel(acc))}</b>
              </div>
              <p style="font-size:11.5px;color:#64748b;margin:10px 0 0;line-height:1.45;border-top:1px dashed #fcd34d;padding-top:8px;">
                * ตามกฎระบบ Admin และ Owner ไม่มีสิทธิ์แก้ไข Username หรือ Display Name ของผู้เล่น โดยผู้เล่นสามารถเปลี่ยนชื่อแสดง (Display Name) ได้เองที่หน้าโปรไฟล์
              </p>
            </div>

            <label style="display:block;font-size:12.5px;font-weight:700;color:#334155;margin-bottom:4px;">💰 ยอดเหรียญ (Coins):</label>
            <input type="number" id="tcPlValCoins" value="${data.coins}" min="0" max="999999999" style="width:100%;box-sizing:border-box;padding:10px 12px;font-size:15px;font-weight:700;border:2px solid var(--ink);border-radius:8px;margin-bottom:12px;">

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
              <div>
                <label style="display:block;font-size:12.5px;font-weight:700;color:#334155;margin-bottom:4px;">⭐ เลเวล (Lv.1 - 100):</label>
                <input type="number" id="tcPlValLevel" value="${data.level}" min="1" max="100" style="width:100%;box-sizing:border-box;padding:10px 12px;font-size:15px;font-weight:700;border:2px solid var(--ink);border-radius:8px;">
              </div>
              <div>
                <label style="display:block;font-size:12.5px;font-weight:700;color:#334155;margin-bottom:4px;">⚡ ค่าประสบการณ์ (XP):</label>
                <input type="number" id="tcPlValXp" value="${data.xp}" min="0" max="999999999" style="width:100%;box-sizing:border-box;padding:10px 12px;font-size:15px;font-weight:700;border:2px solid var(--ink);border-radius:8px;">
              </div>
            </div>

            <label style="display:block;font-size:12.5px;font-weight:700;color:#334155;margin-bottom:4px;">🔑 รหัสผ่าน (Password): <span style="font-size:11px;color:#16a34a;font-weight:bold;">✏️ (Owner สามารถแก้ไขรหัสผ่านใหม่ให้ผู้เล่นได้)</span></label>
            <input type="text" id="tcPlValPass" value="${esc(acc.pass || '1234')}" placeholder="ระบุรหัสผ่านใหม่อย่างน้อย 4 ตัวอักษร" style="width:100%;box-sizing:border-box;padding:10px 12px;font-size:15px;font-weight:700;border:2px solid var(--ink);border-radius:8px;margin-bottom:12px;font-family:monospace;background:#fff;color:#0f172a;">

            <button type="button" id="tcBtnSavePlayer" data-user="${esc(acc.full)}" style="width:100%;padding:11px;font-size:14.5px;font-weight:800;background:#3b82f6;color:#fff;border:2.5px solid var(--ink);border-radius:10px;cursor:pointer;box-shadow:0 3px 0 var(--ink);">
              💾 บันทึกการแก้ไขข้อมูล
            </button>
          </div>

          ${isTargetOwner ? `
            <div style="font-size:12px;color:#b45309;text-align:center;padding:8px;background:#fef3c7;border-radius:8px;font-weight:700;">
              👑 บัญชีนี้เป็นเจ้าของระบบหลัก (Keeheexd123#7575) ไม่สามารถลบบัญชีได้
            </div>
          ` : `
            <div style="margin-top:auto;padding-top:10px;border-top:2px dashed #fca5a5;">
              <button type="button" id="tcBtnDeletePlayer" data-user="${esc(acc.full)}" style="width:100%;padding:10px;font-size:13.5px;font-weight:800;background:#fee2e2;color:#b91c1c;border:2px solid #ef4444;border-radius:9px;cursor:pointer;">
                🗑️ ลบบัญชีผู้เล่นนี้ถาวร (บังคับหลุดทันที)
              </button>
              <small style="color:#ef4444;font-size:11px;display:block;margin-top:4px;text-align:center;">
                * บัญชีจะถูกลบออกจากระบบอย่างถาวร 100% และหากกำลังออนไลน์อยู่จะถูกเตะหลุดทันที
              </small>
            </div>
          `}
        `;
      } else {
        const rows = accountsList.map(acc => {
          const data = tcGetAccountData(acc);
          const isOnline = Boolean(typeof tcIsUserOnline === "function" ? tcIsUserOnline(acc.full) : false);
          const lastSeenTs = (typeof tcGetUserLastSeen === "function") ? tcGetUserLastSeen(acc) : (acc.lastSeen || acc.created);
          const isOwnerTag = (typeof tcIsOwner === "function") && tcIsOwner(acc.full);

          return `
            <div class="tc-player-row" data-search="${esc((tcFormatUserLabel(acc) + ' ' + (acc.username||'') + ' ' + (acc.displayName||'') + ' ' + acc.full).toLowerCase())}" style="background:#fff;border:2.5px solid var(--ink);border-radius:12px;padding:12px 14px;margin-bottom:10px;box-shadow:0 3px 0 var(--ink);">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:6px;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;flex:1;">
                  <span style="font-size:15px;">👤</span>
                  <b style="font-size:14.5px;color:#0f172a;word-break:break-word;">${esc(tcFormatUserLabel(acc))}</b>
                  ${isOwnerTag ? '<span style="font-size:10px;font-weight:800;padding:2px 7px;border-radius:6px;background:#fef3c7;color:#b45309;border:1.5px solid #f59e0b;">OWNER</span>' : ''}
                </div>
                <div>
                  ${isOnline ? '<span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;background:#dcfce7;color:#15803d;border:1.5px solid #86efac;white-space:nowrap;">🟢 ออนไลน์</span>' : '<span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;background:#f1f5f9;color:#64748b;border:1.5px solid #cbd5e1;white-space:nowrap;">⚪ ออฟไลน์</span>'}
                </div>
              </div>

              <div style="font-size:12px;color:#475569;line-height:1.5;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;border-top:1px dashed #e2e8f0;padding-top:8px;margin-top:4px;">
                <div style="display:flex;gap:12px;flex-wrap:wrap;">
                  <span>🪙 เหรียญ: <b style="color:#b45309;">${fmtCoin(data.coins)}</b></span>
                  <span>⭐ เลเวล: <b>Lv.${data.level}</b></span>
                  <span>⚡ XP: <b>${fmtCoin(data.xp)}</b></span>
                </div>
                <div style="font-size:11px;color:#64748b;">
                  ออนไลน์ล่าสุด: ${isOnline ? '<b style="color:#16a34a;">ออนไลน์ขณะนี้</b>' : tcFormatDate(lastSeenTs)}
                </div>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="tc-btn-edit-player" data-user="${esc(acc.full)}" style="padding:5px 12px;font-size:12px;font-weight:800;border:2px solid var(--ink);border-radius:8px;background:#fce7f3;color:#9d174d;cursor:pointer;box-shadow:0 2px 0 var(--ink);">
                    🛠️ จัดการข้อมูล
                  </button>
                  ${!isOwnerTag ? `
                  <button type="button" class="tc-btn-quick-del-player" data-user="${esc(acc.full)}" style="padding:5px 10px;font-size:12px;font-weight:800;border:2px solid #ef4444;border-radius:8px;background:#fee2e2;color:#b91c1c;cursor:pointer;box-shadow:0 2px 0 #ef4444;" title="ลบบัญชีนี้ทันที (บังคับหลุด 100%)">
                    🗑️ ลบ
                  </button>
                  ` : ''}
                </div>
              </div>
            </div>
          `;
        }).join("");

        rightContent = `
          <div style="font-size:16px;font-weight:800;color:#0f172a;margin-bottom:4px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
            <span style="display:flex;align-items:center;gap:6px;">👥 จัดการผู้เล่นทั้งหมด (${accountsList.length} บัญชี)</span>
            <div style="display:flex;gap:4px;">
              <button type="button" id="tcBtnSyncPlayers" style="padding:4px 8px;font-size:11px;font-weight:800;border:1.5px solid var(--ink);border-radius:6px;background:#e0f2fe;color:#0369a1;cursor:pointer;" title="ขอข้อมูลล่าสุดจากผู้เล่นทุกคน">
                🔄 ซิงค์ผู้เล่น
              </button>
              <button type="button" id="tcBtnManualAddPlayer" style="padding:4px 8px;font-size:11px;font-weight:800;border:1.5px solid var(--ink);border-radius:6px;background:#dcfce7;color:#15803d;cursor:pointer;" title="เพิ่มชื่อผู้เล่นที่ยังไม่แสดง">
                + เพิ่มผู้เล่น
              </button>
            </div>
          </div>
          <p style="font-size:12.5px;color:#64748b;margin:0 0 8px;">ตรวจสอบบัญชีผู้เล่นทั้งหมด สถานะออนไลน์ ปรับเงิน/เลเวล หรือลบบัญชี</p>

          <div style="margin-bottom:10px;">
            <input type="text" id="tcPlayerSearch" placeholder="🔍 ค้นหาชื่อผู้เล่น หรือ #แท็ก..." style="width:100%;box-sizing:border-box;padding:10px 14px;font-size:14px;font-weight:600;border:2.5px solid var(--ink);border-radius:10px;box-shadow:0 2px 0 var(--ink);background:#fff;">
          </div>

          <div id="tcPlayerListWrap" style="flex:1;min-height:260px;max-height:calc(88vh - 180px);overflow-y:auto;background:#fdfbf7;border:2.5px solid var(--ink);border-radius:14px;padding:10px;box-shadow:inset 0 2px 4px rgba(0,0,0,0.04);">
            ${accountsList.length === 0 ? `
              <div style="text-align:center;padding:32px 10px;color:#64748b;">
                <div style="font-size:32px;margin-bottom:6px;">👤</div>
                <b style="font-size:14px;color:#334155;">ยังไม่มีบัญชีผู้เล่นในระบบ</b>
              </div>
            ` : rows}
          </div>
        `;
      }
    }
  }

  // Right Panel HTML
  const subWidth = (tcAdminCurTab === 'gift_inspect' || tcAdminCurTab === 'players' || tcAdminCurTab === 'admins') ? '640px' : '460px';
  const rightPanel = `
    <div id="tcAdminSub" style="width:${subWidth};max-width:calc(96vw - 320px);flex-shrink:0;background:#fffdfa;border:3.5px solid var(--ink);border-radius:18px;box-shadow:6px 6px 0 var(--ink);box-sizing:border-box;padding:22px 24px;display:flex;flex-direction:column;min-height:360px;max-height:88vh;height:88vh;overflow-y:auto;">
      ${rightContent}
    </div>
  `;

  // Render combined container (preserve scroll position on left tabs menu)
  const existingWrap = document.getElementById("tcAdminWrap");
  const existingMenuTabs = document.getElementById("tcAdminMenuTabs");
  let savedScroll = 0;
  if(existingMenuTabs){
    savedScroll = existingMenuTabs.scrollTop;
  }

  if(existingWrap){
    // 1. Update left stats box if stats/coins changed
    const statsBox = document.getElementById("tcAdminStatsBox");
    if(statsBox){
      statsBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;margin-bottom:3px;">
          <span>💰 เหรียญ:</span><b style="color:#b45309;">${fmtCoin(c.coins||0)}</b>
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:3px;">
          <span>⭐ เลเวล:</span><b>Lv.${s.level||1} <small style="color:#64748b;">(${fmtCoin(s.xp||0)} XP)</small></b>
        </div>
        <div style="display:flex;justify-content:space-between;">
          <span>🃏 การ์ดในคลัง:</span><b>${cardCount} ชนิด</b>
        </div>
      `;
    }

    // 2. Update active style on left tabs without destroying the DOM
    existingWrap.querySelectorAll(".tc-adm-tab").forEach(btn => {
      const isAct = btn.dataset.tab === tcAdminCurTab;
      const col = {
        coins: '#fcd34d', xp: '#93c5fd', unlock: '#86efac', gift: '#d8b4fe',
        admins: '#fed7aa', gift_inspect: '#c7d2fe', players: '#fbcfe8'
      }[btn.dataset.tab] || '#cbd5e1';
      btn.style.cssText = btnStyle(isAct, col);
    });

    // 3. Update right sub-panel content and width
    const sub = document.getElementById("tcAdminSub");
    if(sub){
      sub.style.width = subWidth;
      sub.innerHTML = rightContent;
      sub.scrollTop = 0;
    }

    // 4. Restore scroll position of left menu exactly
    if(existingMenuTabs){
      existingMenuTabs.scrollTop = savedScroll;
    }
  } else {
    ov.innerHTML = `
      <div id="tcAdminWrap" style="display:flex;align-items:stretch;gap:16px;max-width:98vw;max-height:92vh;box-sizing:border-box;">
        ${leftMenu}
        ${rightPanel}
      </div>
    `;

    // Bind Event Listeners on left menu
    ov.querySelectorAll(".tc-adm-tab").forEach(btn => {
      btn.onclick = () => {
        showOwnerPanel(btn.dataset.tab);
      };
    });

    const closeBtn = document.getElementById("tcAdmClose");
    if(closeBtn) closeBtn.onclick = () => { ov.hidden = true; };
  }

  // 3. Coins handler
  if(tcAdminCurTab === 'coins'){
    const doCoins = document.getElementById("tcAdmDoCoins");
    if(doCoins) doCoins.onclick = async () => {
      const inp = document.getElementById("tcAdmInpCoins");
      const num = inp ? parseInt(inp.value, 10) : 0;
      if(isNaN(num) || num <= 0){
        if(typeof zwToast === "function") zwToast("⚠️ กรุณาระบุจำนวนเหรียญที่มากกว่า 0");
        return;
      }
      const coll = loadColl();
      coll.coins = (coll.coins || 0) + num;
      saveColl(coll);
      if(typeof tcForceCloudSave === "function") await tcForceCloudSave();
      if(typeof zwToast === "function") zwToast(`💰 เสกเหรียญ +${num.toLocaleString("th-TH")} Coins และเซฟขึ้น Cloud สำเร็จ!`);
      showOwnerPanel("coins");
    };
  }

  // 4. XP handler
  if(tcAdminCurTab === 'xp'){
    ov.querySelectorAll(".tc-xp-chip").forEach(chip => {
      chip.onclick = () => {
        const inp = document.getElementById("tcAdmInpXp");
        if(inp) inp.value = 500000;
      };
    });
    const doXp = document.getElementById("tcAdmDoXp");
    if(doXp) doXp.onclick = async () => {
      const inp = document.getElementById("tcAdmInpXp");
      const num = inp ? parseInt(inp.value, 10) : 0;
      if(isNaN(num) || num <= 0){
        if(typeof zwToast === "function") zwToast("⚠️ กรุณาระบุจำนวน XP ที่มากกว่า 0");
        return;
      }
      const stats = loadStats();
      stats.xp = (stats.xp || 0) + num;
      stats.level = Math.min(100, Math.max(stats.level || 1, Math.floor(stats.xp / 10000) + 1));
      if(num >= 500000) stats.level = 100;
      saveStats(stats);
      if(typeof tcForceCloudSave === "function") await tcForceCloudSave();
      if(typeof zwToast === "function") zwToast(`⭐ เพิ่ม XP +${num.toLocaleString("th-TH")} (เลเวล Lv.${stats.level}) และเซฟขึ้น Cloud สำเร็จ!`);
      showOwnerPanel("xp");
    };
  }

  // 5. Unlock all handler
  if(tcAdminCurTab === 'unlock'){
    const doUnlock = document.getElementById("tcAdmDoUnlock");
    if(doUnlock) doUnlock.onclick = async () => {
      const coll = loadColl();
      coll.cards = coll.cards || {};
      coll.secr = coll.secr || {};
      coll.alts = coll.alts || {};
      coll.promo = coll.promo || {};
      if(typeof CARD_DB !== "undefined" && Array.isArray(CARD_DB)){
        for(const card of CARD_DB){
          if(card && card.print){
            coll.cards[card.print] = 4;
            if(card.scr || card.rare === "SECR" || card.rare === "SEC"){
              coll.secr[card.print] = 4;
            }
          }
        }
      }
      if(typeof CARDS !== "undefined"){
        for(const [k, card] of Object.entries(CARDS)){
          coll.cards[k] = 4;
          if(card && (card.scr || card.rare === "SECR" || card.rare === "SEC")){
            coll.secr[k] = 4;
          }
        }
      }
      if(typeof gachaPools === "function"){
        try {
          const pools = gachaPools();
          if(pools && Array.isArray(pools.SECR)){
            for(const p of pools.SECR){
              coll.secr[p] = 4;
              coll.cards[p] = 4;
            }
          }
        } catch(e){}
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
      coll.salt = { C: 99, R: 99, SR: 99, UR: 99, SECR: 99, PR: 99, CPR: 99, USEC: 99 };
      saveColl(coll);
      if(typeof tcSyncActiveAccountData === "function") tcSyncActiveAccountData();
      if(typeof tcForceCloudSave === "function") await tcForceCloudSave();
      if(typeof zwToast === "function") zwToast("🃏 ปลดล็อคการ์ดครบทุกใบ 100% (รวม SEC & PRMO) และเซฟขึ้น Cloud สำเร็จ!");
      showOwnerPanel("unlock");
    };
  }

  // 6. Gift Code generator handler
  if(tcAdminCurTab === 'gift'){
    const chkCoins = document.getElementById("tcGiftChkCoins");
    const boxCoins = document.getElementById("tcGiftCoinsBox");
    if(chkCoins && boxCoins){
      chkCoins.onchange = () => { boxCoins.style.display = chkCoins.checked ? "block" : "none"; };
    }
    const chkXp = document.getElementById("tcGiftChkXp");
    const boxXp = document.getElementById("tcGiftXpBox");
    if(chkXp && boxXp){
      chkXp.onchange = () => { boxXp.style.display = chkXp.checked ? "block" : "none"; };
    }
    const doGen = document.getElementById("tcAdmDoGenGift");
    if(doGen) doGen.onclick = () => {
      const giveCoins = chkCoins ? chkCoins.checked : false;
      const giveXp = chkXp ? chkXp.checked : false;
      if(!giveCoins && !giveXp){
        if(typeof zwToast === "function") zwToast("⚠️ กรุณาเลือกแจกเหรียญ หรือ XP อย่างน้อย 1 อย่าง");
        return;
      }
      const coins = giveCoins ? parseInt((document.getElementById("tcGiftValCoins")||{}).value || "0", 10) : 0;
      const xp = giveXp ? parseInt((document.getElementById("tcGiftValXp")||{}).value || "0", 10) : 0;
      const maxUses = parseInt((document.getElementById("tcGiftValMax")||{}).value || "1", 10) || 1;
      const expHours = parseInt((document.getElementById("tcGiftValExp")||{}).value || "24", 10) || 24;

      const gift = tcCreateGiftCode({
        giveCoins,
        giveXp,
        coins,
        xp,
        maxUses,
        expireHours: expHours
      });

      const fWrap = document.getElementById("tcGiftFormWrap");
      const resBox = document.getElementById("tcGiftResultBox");
      if(fWrap) fWrap.style.display = "none";
      if(resBox){
        resBox.style.display = "block";
        resBox.innerHTML = `
          <div style="background:#f0fdf4;border:2.5px solid #22c55e;border-radius:12px;padding:12px;text-align:center;margin-bottom:12px;">
            <p style="margin:0 0 6px;font-size:14px;font-weight:700;color:#166534;">🎉 สร้างโค้ดของขวัญเรียบร้อยแล้ว!</p>
            <div style="background:#fff;border:2px dashed #16a34a;border-radius:10px;padding:10px;margin-bottom:10px;">
              <span style="font-size:11px;color:#64748b;display:block;margin-bottom:3px;">รหัสของขวัญ (Gift Code):</span>
              <b id="tcGiftCodeText" style="font-size:22px;letter-spacing:2px;color:#0f172a;font-family:monospace;user-select:all;">${esc(gift.code)}</b>
            </div>
            <button type="button" id="tcBtnCopyCode" style="width:100%;padding:9px;font-size:14px;font-weight:700;background:#22c55e;color:#fff;border:2px solid var(--ink);border-radius:8px;cursor:pointer;box-shadow:0 3px 0 var(--ink);margin-bottom:8px;">
              📋 คัดลอกโค้ด
            </button>
            <div style="font-size:12px;color:#475569;line-height:1.5;text-align:left;background:#f8fafc;padding:8px 10px;border-radius:8px;border:1px solid #e2e8f0;">
              <div>• <b>ของรางวัล:</b> ${coins>0?`+${fmtCoin(coins)} เหรียญ`:''}${coins>0&&xp>0?' / ':''}${xp>0?`+${fmtCoin(xp)} XP`:''}</div>
              <div>• <b>จำนวนคนที่ใช้ได้:</b> ${gift.maxUses} คน (ใช้ได้คนละ 1 ครั้ง)</div>
              <div>• <b>อายุการใช้งาน:</b> ${expHours} ชั่วโมง</div>
            </div>
          </div>
          <button type="button" id="tcBtnGenAgain" style="width:100%;padding:9px;font-size:13.5px;font-weight:700;background:#f1f5f9;color:#334155;border:2px solid var(--ink);border-radius:8px;cursor:pointer;">
            + สร้างโค้ดใหม่อีก
          </button>
        `;
        const copyBtn = document.getElementById("tcBtnCopyCode");
        if(copyBtn) copyBtn.onclick = () => {
          try {
            navigator.clipboard.writeText(gift.code);
            if(typeof zwToast === "function") zwToast("📋 คัดลอกโค้ด " + gift.code + " เรียบร้อย!");
          } catch(e) {
            if(typeof zwToast === "function") zwToast("โค้ด: " + gift.code);
          }
        };
        const genAgainBtn = document.getElementById("tcBtnGenAgain");
        if(genAgainBtn) genAgainBtn.onclick = () => { showOwnerPanel("gift"); };
      }
    };
  }

  // 7. Manage Admins handler (Owner only)
  if(tcAdminCurTab === 'admins'){
    ov.querySelectorAll(".tc-btn-kick-admin").forEach(btn => {
      btn.onclick = () => {
        const tag = btn.dataset.tag;
        if(!confirm(`ยืนยันการปลดสิทธิ์แอดมินของ ${tag} หรือไม่?`)) return;
        const res = tcRemoveAdmin(tag);
        if(res.ok){
          if(typeof zwToast === "function") zwToast(`❌ ปลดสิทธิ์แอดมิน ${tag} เรียบร้อย`);
          showOwnerPanel("admins");
        } else {
          if(typeof zwToast === "function") zwToast(`⚠️ ${res.err}`);
        }
      };
    });
    const addBtn = document.getElementById("tcAdmDoAddAdmin");
    if(addBtn) addBtn.onclick = () => {
      const inp = document.getElementById("tcAdmNewTag");
      const errBox = document.getElementById("tcAdmAddErr");
      const tag = inp ? inp.value.trim() : "";
      if(errBox) errBox.textContent = "";
      const res = tcAddAdmin(tag);
      if(res.ok){
        if(typeof zwToast === "function") zwToast(`👑 แต่งตั้ง ${res.user || tag} เป็นแอดมินเรียบร้อย!`);
        showOwnerPanel("admins");
      } else {
        if(errBox) errBox.textContent = "⚠️ " + res.err;
        if(typeof zwToast === "function") zwToast(`⚠️ ${res.err}`);
      }
    };
  }

  // 8. Gift inspect handlers (Owner only)
  if(tcAdminCurTab === 'gift_inspect'){
    ov.querySelectorAll(".tc-btn-inspect-code").forEach(btn => {
      btn.onclick = () => {
        tcInspectCodeTarget = btn.dataset.code;
        showOwnerPanel("gift_inspect");
      };
    });
    ov.querySelectorAll(".tc-btn-delete-code").forEach(btn => {
      btn.onclick = () => {
        const code = btn.dataset.code;
        if(!confirm(`ยืนยันการลบโค้ด ${code} หรือไม่?`)) return;
        tcDeleteGiftCode(code);
        if(typeof zwToast === "function") zwToast(`❌ ลบโค้ด ${code} เรียบร้อยแล้ว`);
        showOwnerPanel("gift_inspect");
      };
    });
    const backBtn = document.getElementById("tcBtnBackGifts");
    if(backBtn){
      backBtn.onclick = () => {
        tcInspectCodeTarget = null;
        showOwnerPanel("gift_inspect");
      };
    }
    const copyDetailBtn = document.getElementById("tcBtnCopyDetailCode");
    if(copyDetailBtn){
      copyDetailBtn.onclick = () => {
        const code = copyDetailBtn.dataset.code;
        try{
          navigator.clipboard.writeText(code);
          if(typeof zwToast === "function") zwToast("📋 คัดลอกโค้ด " + code + " เรียบร้อย!");
        }catch(e){
          if(typeof zwToast === "function") zwToast("โค้ด: " + code);
        }
      };
    }
    const deleteDetailBtn = document.getElementById("tcBtnDeleteDetailCode");
    if(deleteDetailBtn){
      deleteDetailBtn.onclick = () => {
        const code = deleteDetailBtn.dataset.code;
        if(!confirm(`ยืนยันการลบโค้ด ${code} หรือไม่?`)) return;
        tcDeleteGiftCode(code);
        tcInspectCodeTarget = null;
        if(typeof zwToast === "function") zwToast(`❌ ลบโค้ด ${code} เรียบร้อยแล้ว`);
        showOwnerPanel("gift_inspect");
      };
    }
  }

  // 9. Manage Players handlers (Owner only)
  if(tcAdminCurTab === 'players'){
    const searchInp = document.getElementById("tcPlayerSearch");
    if(searchInp){
      searchInp.oninput = () => {
        const q = searchInp.value.trim().toLowerCase();
        ov.querySelectorAll(".tc-player-row").forEach(row => {
          const s = row.dataset.search || "";
          row.style.display = (!q || s.includes(q)) ? "block" : "none";
        });
      };
    }

    ov.querySelectorAll(".tc-btn-edit-player").forEach(btn => {
      btn.onclick = () => {
        tcAdminTargetPlayer = btn.dataset.user;
        showOwnerPanel("players");
      };
    });

    const backBtn = document.getElementById("tcBtnBackPlayers");
    if(backBtn){
      backBtn.onclick = () => {
        tcAdminTargetPlayer = null;
        showOwnerPanel("players");
      };
    }

    const saveBtn = document.getElementById("tcBtnSavePlayer");
    if(saveBtn){
      saveBtn.onclick = async () => {
        const targetUser = saveBtn.dataset.user;
        const coins = parseInt((document.getElementById("tcPlValCoins")||{}).value || "0", 10);
        const level = parseInt((document.getElementById("tcPlValLevel")||{}).value || "1", 10);
        const xp = parseInt((document.getElementById("tcPlValXp")||{}).value || "0", 10);
        const pass = String((document.getElementById("tcPlValPass")||{}).value || "").trim();

        if(pass && pass.length < 4){
          if(typeof zwToast === "function") zwToast("⚠️ รหัสผ่านต้องมีความยาวอย่างน้อย 4 ตัวอักษร");
          return;
        }

        saveBtn.disabled = true;
        saveBtn.textContent = "⏳ กำลังบันทึกและอัปเดต Cloud...";

        const res = await tcAdminModifyPlayer(targetUser, coins, level, xp, pass);
        if(typeof tcForceCloudSave === "function") await tcForceCloudSave(null, targetUser);
        const acc = ((typeof tcGetAccounts === "function") ? tcGetAccounts() : {})[targetUser.toLowerCase()];
        const dispLabel = (typeof tcFormatUserLabel === "function") ? tcFormatUserLabel(acc || targetUser) : targetUser;
        if(typeof zwToast === "function") zwToast(`✅ อัปเดตข้อมูลและรหัสผ่านของ ${dispLabel} และเซฟขึ้น Cloud เรียบร้อย! (💰 ${fmtCoin(coins)} | ⭐ Lv.${level} | 🔑 รหัสผ่านอัปเดตแล้ว)`);
        tcAdminTargetPlayer = targetUser;
        showOwnerPanel("players");
      };
    }

    const delBtn = document.getElementById("tcBtnDeletePlayer");
    if(delBtn){
      delBtn.onclick = () => {
        const targetUser = delBtn.dataset.user;
        const acc = ((typeof tcGetAccounts === "function") ? tcGetAccounts() : {})[targetUser.toLowerCase()];
        const dispLabel = (typeof tcFormatUserLabel === "function") ? tcFormatUserLabel(acc || targetUser) : targetUser;
        if(!confirm(`⚠️ คำเตือน: คุณแน่ใจหรือไม่ว่าต้องการลบบัญชี "${dispLabel}" ออกจากระบบอย่างถาวร?\n\nเมื่อลบแล้วผู้เล่นจะไม่สามารถเข้าสู่ระบบได้อีกต่อไป และหากกำลังออนไลน์อยู่จะถูกบังคับหลุดทันที!`)){
          return;
        }
        const res = tcAdminDeleteAccount(targetUser);
        if(res.ok){
          tcAdminTargetPlayer = null;
          if(typeof zwToast === "function") zwToast(`🗑️ ลบบัญชี ${dispLabel} ออกจากระบบเรียบร้อยแล้ว 100%`);
          showOwnerPanel("players");
        } else {
          if(typeof zwToast === "function") zwToast(`⚠️ ${res.err}`);
        }
      };
    }

    // Quick delete button on each player row
    ov.querySelectorAll(".tc-btn-quick-del-player").forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const targetUser = btn.dataset.user;
        const acc = ((typeof tcGetAccounts === "function") ? tcGetAccounts() : {})[targetUser.toLowerCase()];
        const dispLabel = (typeof tcFormatUserLabel === "function") ? tcFormatUserLabel(acc || targetUser) : targetUser;
        if(!confirm(`⚠️ คำเตือน: คุณแน่ใจหรือไม่ว่าต้องการลบบัญชี "${dispLabel}" ออกจากระบบอย่างถาวร?\n\nเมื่อลบแล้วผู้เล่นจะไม่สามารถเข้าสู่ระบบได้อีกต่อไป และหากกำลังออนไลน์อยู่จะถูกบังคับหลุดทันที!`)){
          return;
        }
        const res = tcAdminDeleteAccount(targetUser);
        if(res.ok){
          if(typeof zwToast === "function") zwToast(`🗑️ ลบบัญชี ${dispLabel} สำเร็จ 100%`);
          showOwnerPanel("players");
        } else {
          if(typeof zwToast === "function") zwToast(`⚠️ ${res.err}`);
        }
      };
    });
  }
}
/* full screen on/off from the home corner button */
async function hmFull(){const d=document,el=d.documentElement;
  try{if(d.fullscreenElement||d.webkitFullscreenElement)await (d.exitFullscreen||d.webkitExitFullscreen).call(d);
    else{const rq=el.requestFullscreen||el.webkitRequestFullscreen;if(!rq)throw new Error("no fullscreen");await rq.call(el);}}
  catch(e){modalAsk("ขยายเต็มจอไม่ได้","<p>เบราว์เซอร์หรือแอปนี้ไม่ให้ขยายเต็มจอ</p>",[["ตกลง",true,"primary"]]);}}
async function hmSoon(name){await modalAsk(`${name} — เร็วๆ นี้`,`<p>ฟีเจอร์นี้กำลังพัฒนา จะเปิดให้เล่นในอัปเดตถัดไป</p>`,[["ตกลง",true,"primary"]]);}
document.addEventListener("click",e=>{const b=e.target.closest("[data-home]");if(!b||!b.closest("#home,#page,#lobby"))return;const a=b.dataset.home;
  if(a==="bot")showLobby();else if(a==="resume"){hideScreens();resumeSaved();}
  else if(a==="owner_panel")showOwnerPanel();
  else if(a==="gift")promptRedeemGift();
  else if(a==="settings")showPage("settings");
  else if(a==="match"){if(netAvail())showPick("match");}else if(a==="room"){showPage("room");}else if(a==="achieve")hmSoon("ผลงาน (อชีฟเมนต์)");else if(a==="gacha")showPage("gacha");
  else if(a==="full")hmFull();else if(a==="lv")showLevels();
  else if(a==="mydeck")showPage("mydeck");else if(a==="decklist")showPage("decklist");else if(a==="salt")showPage("salt");else if(a==="bag")showPage("bag");else if(a==="history")showPage("history");else if(a==="home")showHome();});
/* ---- full-screen pages ---- */
const PG={kind:null,bag:{type:"all",rare:"all",set:"all",own:"all",q:"",show:160,zoom:null}};
function showPage(kind){hideScreens();PG.kind=kind;const p=hmEl("page","page");p.hidden=false;renderPage(true);}
function renderPage(full){const p=$("page"),k=PG.kind;const T={mydeck:["","โปรไฟล์"],decklist:["DECK ","LIST"],salt:["","แลกเกลือ"],bag:["","กระเป๋า"],history:["","ประวัติการแข่งขัน"],gacha:["","สุ่มการ์ด"]}[k];
  if(full)p.innerHTML=`<div class="pg-sheet"><header class="pg-head"><button type="button" class="db-btn" data-home="home">← หน้าแรก</button><h2 class="db-title">${T[0]}<span>${T[1]}</span></h2><div class="pg-tools" id="pgTools"></div></header><section class="pg-body" id="pgBody"></section><div id="pgOv"></div></div>`;
  if(k==="mydeck")renderMyDeck();else if(k==="decklist")renderDeckList();else if(k==="salt")renderSalt();else if(k==="bag")renderBag(full);else if(k==="history")renderHistory();else if(k==="gacha")renderGacha(full);}
/* โปรไฟล์ (the old My Deck page): the profile card goes on top (x_profile), then our own decks, then the match history */
function renderMyDeck(){const st=lobbyState(),mine=allDecks().filter(d=>!d.starter);
  $("pgTools").innerHTML="";
  $("pgBody").innerHTML=`<div class="pg-panel md-mine"><span class="db-plate">เด็คของฉัน <b>${mine.length}</b></span>
      <div class="md-acts"><button type="button" class="db-btn" data-md="import">นำเข้าเด็ค</button><button type="button" class="db-btn save" data-md="new">+ จัดเด็คใหม่</button></div>
      ${mine.length?`<div class="md-grid">${mine.map(d=>mdTile(d,st)).join("")}</div>`:`<p class="pg-empty">ยังไม่มีเด็คที่จัดเอง — กด "+ จัดเด็คใหม่" หรือไปที่ เด็คลิสต์ แล้วคัดลอกเด็คสำเร็จรูปมาแก้</p>`}</div>
    ${historyHTML()}`;}
/* Deck list: decks other players publish (needs the online system) + the ready-made decks */
function renderDeckList(){const st=lobbyState(),star=allDecks().filter(d=>d.starter);
  $("pgTools").innerHTML="";
  $("pgBody").innerHTML=`<div class="pg-panel dl-soon"><span class="db-plate">เด็คที่ผู้เล่นเผยแพร่</span><div class="dl-soon-in">${HM_IC.deck}<p><b>เร็วๆ นี้</b>เมื่อเปิดระบบออนไลน์ ผู้เล่นจะเผยแพร่เด็คของตัวเองได้ แล้วเด็คเหล่านั้นจะมาแสดงที่หน้านี้ ให้กดดูและคัดลอกไปเล่น</p></div></div>
    <div class="pg-panel"><span class="db-plate">เด็คสำเร็จรูป <b>${star.length}</b></span><div class="md-grid">${star.map(d=>mdTile(d,st)).join("")}</div></div>`;}
function mdTile(d,st){{const mainArr=Array.isArray(d&&d.main)?d.main:[],lifeArr=Array.isArray(d&&d.life)?d.life:[],probs=deckProblems(d),cols=(d&&d.colors)||deckColors(d),face=(d&&d.face)||(mainArr.find(([p])=>CARDS[p]&&CARDS[p].ex==="Only #1")||mainArr[0]||[""])[0],main=st.mine===d.id;
    const cnt={Avatar:0,Magic:0,Construct:0};for(const [p,q] of mainArr){const c=CARDS[p];if(c)cnt[c.type]=(cnt[c.type]||0)+(Number(q)||0);}
    return `<article class="md-deck${main?" main":""}${probs.length?" bad":""}">${main?'<span class="md-star">★ เด็คหลัก</span>':""}
      <div class="md-face">${face?`<img src="${IMG(face)}" alt="" loading="lazy">`:""}</div>
      <div class="md-info"><b>${esc(d.name||d.id)}</b><span class="md-cols">${cols.map(c=>`<i style="background:${COLOR_HEX[c]||"#888"}" title="${esc(c)}"></i>`).join("")}<small>${d.starter?"เด็คสำเร็จรูป":"เด็คที่จัดเอง"}</small></span>
        <span class="md-cnt">A ${cnt.Avatar} · M ${cnt.Magic} · C ${cnt.Construct} · LIFE ${lifeArr.length}</span>
        <span class="md-st ${probs.length?"no":"ok"}">${probs.length?"ยังไม่ครบ: "+esc(probs[0]):"✓ พร้อมเล่น"}</span></div>
      <div class="md-btns">${probs.length||main?"":`<button type="button" class="db-btn go" data-md="main" data-id="${esc(d.id)}">ตั้งเป็นเด็คหลัก</button>`}
        <button type="button" class="db-btn" data-md="edit" data-id="${esc(d.id)}">${d.starter?"คัดลอกไปจัด":"แก้ไข"}</button>
        ${d.starter?"":`<button type="button" class="db-btn no" data-md="del" data-id="${esc(d.id)}">ลบ</button>`}</div></article>`;}}
document.addEventListener("click",async e=>{const b=e.target.closest("[data-md]");if(!b||!b.closest("#page"))return;const a=b.dataset.md,id=b.dataset.id;
  if(a==="new"||a==="import"||a==="edit")$("page").hidden=true;
  if(a==="new"){BD.ret="mydeck";openBuilder(null);}
  else if(a==="import"){BD.ret="mydeck";openBuilder(null);BD.ov="import";renderBuilder();}
  else if(a==="edit"){BD.ret="mydeck";openBuilder(id);}
  else if(a==="main"){const st=lobbyState();st.mine=id;setLobbyState(st);renderPage(false);}
  else if(a==="del"){const d=deckById(id);if(!d)return;const ok=await modalAsk("ลบเด็คนี้?",`<p>${esc(d.name)} จะหายไป</p>`,[["ไม่ลบ",false,""],["ลบ",true,"danger"]]);if(ok){saveCustomDecks(customDecks().filter(x=>x.id!==id));renderPage(false);}}});
/* the builder returns to wherever it was opened from */
function dbBack(){const r=BD.ret;BD.ret=null;if(r==="mydeck")showPage("mydeck");else showLobby();}
/* กระเป๋า: every card (the collection is complete for now), by type and rarity */
const RARE_ORDER=["UR","SR","R","C"],RARE_TH={UR:"Ultra Rare",SR:"Super Rare",R:"Rare",C:"Common"};
function bagPool(){const f=PG.bag,q=f.q.toLowerCase(),col=loadColl();return CARD_DB.filter(c=>c.type!=="Token"&&(f.own==="all"||(f.own==="have")===(ownedN(c.print,col)>0))&&(f.type==="all"||c.type===f.type)&&(f.rare==="all"||c.rare===f.rare)&&(f.set==="all"||c.set===f.set)
  &&(!q||c.name.toLowerCase().includes(q)||c.print.toLowerCase().includes(q)||String(c.symbol||"").includes(q)));}
function renderBag(full){const f=PG.bag,all=CARD_DB.filter(c=>c.type!=="Token"),sets=[...new Set(all.map(c=>c.set))];
  const col=loadColl(),haveN=all.filter(c=>ownedN(c.print,col)>0).length;$("pgTools").innerHTML=`<span class="db-total${haveN===all.length?" ok":""}"><small>มีการ์ด</small><b>${haveN}<i>/${all.length}</i></b></span>${coinChip(col.coins)}`;
  if(full||!$("bagSearch")){
    $("pgBody").innerHTML=`<div class="pg-panel bag"><span class="db-plate">ตัวกรอง</span><div class="bag-f" id="bagF"></div></div><div class="pg-panel bag-list" id="bagList"></div>`;}
  const pool=bagPool(),cntT=t=>all.filter(c=>t==="all"||c.type===t).length,cntR=r=>all.filter(c=>(f.type==="all"||c.type===f.type)&&c.rare===r).length;
  const had=document.activeElement&&document.activeElement.id==="bagSearch";
  $("bagF").innerHTML=`<div class="db-frow db-tabs">${[["all","ALL"],["Avatar","AVATAR"],["Magic","MAGIC"],["Construct","CONSTRUCT"],["Life","LIFE"]].map(([t,l])=>`<button type="button" class="db-tab t-${t}${f.type===t?" on":""}" data-bag="type" data-v="${t}">${l} <small>${cntT(t)}</small></button>`).join("")}</div>
    <div class="db-frow"><span class="db-fl">เรท</span><button type="button" class="bag-r${f.rare==="all"?" on":""}" data-bag="rare" data-v="all">ทั้งหมด</button>${RARE_ORDER.map(r=>`<button type="button" class="bag-r r-${r}${f.rare===r?" on":""}" data-bag="rare" data-v="${r}"><b>${r}</b> ${cntR(r)}</button>`).join("")}
      <label class="db-searchw bag-s"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg><input class="db-search" id="bagSearch" placeholder="ค้นชื่อ เผ่า หรือเลขการ์ด" aria-label="ค้นหาการ์ด"></label>
      <span class="db-fl">แสดง</span>${[["all","ทั้งหมด"],["have","ที่มี"],["no","ยังไม่มี"]].map(([v,l])=>`<button type="button" class="bag-r${f.own===v?" on":""}" data-bag="own" data-v="${v}">${l}</button>`).join("")}
      <select class="db-sel" id="bagSet" aria-label="ชุดการ์ด"><option value="all">ทุกชุด</option>${sets.map(x=>`<option value="${x}">${x}</option>`).join("")}</select></div>`;
  const s=$("bagSearch");s.value=f.q;s.oninput=e=>{f.q=e.target.value.trim();f.show=160;renderBag();};if(had){s.focus();s.setSelectionRange(s.value.length,s.value.length);}
  $("bagSet").value=f.set;$("bagSet").onchange=e=>{f.set=e.target.value;f.show=160;renderBag();};
  let left=f.show,html="";const secr=[...Object.entries(col.secr).map(([p,n])=>[p,"SECR",n]),...Object.entries(col.alts||{}).filter(([k])=>!k.endsWith("-PRMO")).map(([k,n])=>{const i=k.lastIndexOf("-");return [k.slice(0,i),k.slice(i+1),n];}),...Object.keys(col.promo||{}).filter(k=>PRMO_MAP[k]).map(k=>[PRMO_MAP[k],"PRMO",1,k])].filter(([p,r,n])=>n>0&&CARDS[p]&&f.own!=="no");
  if(secr.length&&f.rare==="all")html+=`<section class="bag-sec secr"><h3><span class="ga-rare r-SECR">SEC</span>การ์ดพิเศษ <small>${secr.length} ใบ</small></h3><div class="bag-grid">${secr.map(([p,r,n,ak])=>`<figure class="bag-card sec r-${r}" data-bagz="${p}" data-bagk="${ak||altKey(p,r)}" title="${esc(CARDS[p].name)}"><img src="${IMG(ak||altKey(p,r))}" alt="${esc(CARDS[p].name)}" loading="lazy"><span class="ga-holo"></span><span class="ga-rare r-${r} bag-rb">${r}</span>${n>1?`<span class="bag-n">×${n}</span>`:""}<figcaption><span>${esc(CARDS[p].name)}</span></figcaption></figure>`).join("")}</div></section>`;
  for(const r of RARE_ORDER){const list=pool.filter(c=>c.rare===r).sort((a,b)=>(DB_TYPE_ORDER[a.type]-DB_TYPE_ORDER[b.type])||a.print.localeCompare(b.print));if(!list.length||left<=0)continue;
    const shown=list.slice(0,left);left-=shown.length;
    html+=`<section class="bag-sec"><h3><span class="bag-r r-${r} on"><b>${r}</b></span>${RARE_TH[r]} <small>${list.length} ใบ</small></h3><div class="bag-grid">${shown.map(c=>`<figure class="bag-card r-${r}${ownedN(c.print,col)?"":" no"}" data-bagz="${c.print}" title="${esc(c.name)}"><img src="${IMG(c.print)}" alt="${esc(c.name)}" loading="lazy">${ownedN(c.print,col)?(ownedN(c.print,col)>1?`<span class="bag-n">×${ownedN(c.print,col)}</span>`:""):'<span class="bag-lock">ยังไม่มี</span>'}<figcaption>${c.symbol?symIcon(c.symbol,"db-cap-ic"):""}<span>${esc(c.name)}</span></figcaption></figure>`).join("")}</div></section>`;}
  if(pool.length>f.show)html+=`<button type="button" class="db-btn db-more" data-bag="more">แสดงเพิ่ม (${pool.length-f.show} ใบ)</button>`;
  $("bagList").innerHTML=html||'<p class="pg-empty">ไม่พบการ์ด</p>';
  const z=f.zoom&&CARDS[f.zoom];
  $("pgOv").innerHTML=z?`<div class="db-ov" data-bagz-close="1"><div class="db-zoom" role="dialog" aria-label="${esc(z.name)}"><img src="${IMG(f.zoomK||z.print)}" alt="${esc(z.name)}">
    <div class="db-zinfo"><h3>${esc(z.name)}</h3><div class="db-zchips"><span class="bag-r r-${z.rare} on"><b>${z.rare}</b></span><span>${esc(z.type)}${z.subtype?" · "+esc(z.subtype):""}</span>${z.symbol?`<span>${symIcon(z.symbol,"db-leg-ic")}${esc(z.symbol)}</span>`:""}${z.color?`<span><i style="background:${COLOR_HEX[z.color]||"#888"}"></i>${esc(z.color)}</span>`:""}${z.ex==="Only #1"?'<span class="only">★ Only #1</span>':z.ex==="โดนใจ"?'<span class="only dj">♥ โดนใจ</span>':""}<span>${esc(z.print)}</span></div>
    <div class="db-zstats">${[z.type==="Magic"?["GEM",z.gem||0]:z.type!=="Life"?["COST",z.cost||0]:null,z.type!=="Magic"&&z.type!=="Life"?["GEM",z.gem||0]:null,z.power!=null?["POWER",z.power]:null].filter(Boolean).map(([a,v])=>`<span class="db-cnt"><small>${a}</small><b>${v}</b></span>`).join("")}</div>
    <div class="db-ztext">${symTx(esc(z.text||"(ไม่มีความสามารถ)").replace(/\n/g,"<br>"))}</div><button type="button" class="db-btn db-zclose" data-bagz-close="1">ปิด</button></div></div></div>`:"";}
document.addEventListener("click",e=>{if(!e.target.closest("#page")||PG.kind!=="bag")return;const f=PG.bag;
  const cl=e.target.closest("[data-bagz-close]");if(cl&&(e.target===cl||cl.tagName==="BUTTON")){f.zoom=null;f.zoomK=null;renderBag();return;}
  const zc=e.target.closest("[data-bagz]");if(zc){f.zoom=zc.dataset.bagz;f.zoomK=zc.dataset.bagk||null;renderBag();return;}
  const b=e.target.closest("[data-bag]");if(!b)return;const a=b.dataset.bag;if(a==="more")f.show+=160;else{f[a]=b.dataset.v;f.show=160;}renderBag();});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&PG.kind==="bag"&&PG.bag.zoom&&$("page")&&!$("page").hidden){PG.bag.zoom=null;renderBag();}});
/* ประวัติการแข่งขัน */
function loadHistory(){try{const h=JSON.parse(localStorage.getItem(HIST_KEY)||"[]");return Array.isArray(h)?h:[];}catch(e){return [];}}
function recordMatch(winner,why){try{const P=G.players,h=loadHistory();
  h.unshift({t:Date.now(),win:winner===HUMAN,why:String(why||""),turns:G.turnNo||0,mine:P[HUMAN].deckName||"-",cee:P[AI].deckName||"-",myFace:P[HUMAN].face||null,ceeFace:P[AI].face||null});
  localStorage.setItem(HIST_KEY,JSON.stringify(h.slice(0,300)));}catch(e){}}
function renderHistory(){$("pgTools").innerHTML="";$("pgBody").innerHTML=historyHTML();}
function historyHTML(){const h=loadHistory(),w=h.filter(x=>x.win).length;let streak=0;for(const x of h){if(x.win)streak++;else break;}
  const byDeck={};for(const x of h){const d=byDeck[x.mine]=byDeck[x.mine]||{n:0,w:0};d.n++;if(x.win)d.w++;}
  const dt=t=>{const d=new Date(t);return d.toLocaleDateString("th-TH",{day:"numeric",month:"short"})+" "+d.toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit"});};
  return `<div class="pg-panel"><span class="db-plate">ประวัติการแข่งขัน</span><div class="hs-sum">
      <span class="db-cnt"><small>เล่น</small><b>${h.length}</b></span><span class="db-cnt av"><small>ชนะ</small><b>${w}</b></span><span class="db-cnt mg"><small>แพ้</small><b>${h.length-w}</b></span>
      <span class="db-total${h.length&&w/h.length>=.5?" ok":""}"><small>อัตราชนะ</small><b>${h.length?Math.round(w/h.length*100):0}<i>%</i></b></span><span class="db-cnt cs"><small>ชนะติดกัน</small><b>${streak}</b></span></div>
      ${Object.keys(byDeck).length?`<div class="hs-decks">${Object.entries(byDeck).sort((a,b)=>b[1].n-a[1].n).map(([k,v])=>`<span><b>${esc(k)}</b> ${v.w}/${v.n} ชนะ (${Math.round(v.w/v.n*100)}%)</span>`).join("")}</div>`:""}</div>
    <div class="pg-panel"><span class="db-plate">แมตช์ล่าสุด <b>${h.length}</b></span>${h.length?`<div class="md-acts"><button type="button" class="db-btn no" data-hist="clear">ล้างประวัติ</button></div>`:""}${h.length?`<ol class="hs-list">${h.map(x=>`<li class="${x.win?"w":"l"}"><span class="hs-res">${x.win?"ชนะ":"แพ้"}</span>
        <span class="hs-vs">${x.myFace?`<img src="${IMG(x.myFace)}" alt="" loading="lazy">`:""}<i>VS</i>${x.ceeFace?`<img src="${IMG(x.ceeFace)}" alt="" loading="lazy">`:""}</span>
        <span class="hs-why">${esc(x.why)}</span><span class="hs-meta">${x.turns} เทิร์น · ${dt(x.t)}</span></li>`).join("")}</ol>`:'<p class="pg-empty">ยังไม่มีประวัติ — เล่นกับบอทจบ 1 เกมแล้วผลจะมาแสดงที่นี่</p>'}</div>`;}


/* ================= KD01–KD04 (cards not already in the pool) ================= */
const isNarai=i=>hasName(i,"พระนารายณ์");
const hellSymNames=(p,s)=>new Set(G.players[p].hell.filter(i=>xAv(i)&&hasSym(i,s)).map(i=>C(i).name)).size;
const isOtaCard=i=>hasName(i,"โอตะ");
const isMigraine=i=>hasName(i,"ไมเกรน");
const isBraveWeapon=i=>C(i)&&C(i).subtype==="Modification"&&/อาวุธ(หุ่น)?นักรบผู้กล้า/.test(C(i).name);
/* "สั่งใช้ จากบนมือ หลังจบการต่อสู้ที่ พระนารายณ์ ทำลาย Avatar อีกฝ่าย: อัญเชิญใบนี้โดยส่ง พระนารายณ์ 1 ใบลงนรก" */
function naraiSwap(pr,perTurn){XC[pr]=Object.assign(XC[pr]||{},{handKill:async(p,i,u)=>{const P=G.players[p];
  if(!isNarai(u)||!P.field.some(isNarai)||(perTurn&&usedNow(P,"nr"+pr)))return;
  if(!(await xYes(p,i,CARDS[pr].name,"ส่ง พระนารายณ์ 1 ใบ บน Avatar Zone ลงนรก เพื่ออัญเชิญใบนี้ไหม?",()=>true)))return;
  const v=P.field.filter(isNarai).length===1?P.field.find(isNarai):await pickOwn(p,isNarai,"เลือก พระนารายณ์ ที่จะส่งลงนรก",{kind:"sacrifice"});
  if(!v||!P.hand.includes(i))return;once(P,"nr"+pr);sendToHellFrom(v.uid,CARDS[pr].name);render();
  const ok=await summonFree(p,i,"hand",{by:pr});const f=ok&&findUnit(i.uid);if(f)f.u.selfSum=true;}});}
/* ร่างอวตาร: End Phase ของเรา กลับนรก แล้วเรียก พระนารายณ์ ชื่ออื่นจากนรก */
async function naraiReturn(p,u,mine){if(!mine||!u.selfSum||!findUnit(u.uid))return;const n=nm(u);sendToHellFrom(u.uid,n+" (End Phase)");render();
  await summonPick(p,"hell",i=>xAv(i)&&isNarai(i)&&C(i).name!==CARDS[u.print].name,`${n}: อัญเชิญ พระนารายณ์ ชื่ออื่นจากนรก`);}

naraiSwap("KD01-001",false);
XC["KD01-001"].summoned=async(p,u,info)=>{if(info.by!=="KD01-001")return;const P=G.players[p],look=P.deck.slice(0,2);if(!look.length)return;
  log(`พระนารายณ์ เทพผดุงธรรม: สอดแนม ${look.length} ใบ`,xcls(p));await lookShow(p,`พระนารายณ์ เทพผดุงธรรม: สอดแนม ${look.length} ใบ ขึ้นมือทั้งหมด`,look);
  let sum=0;for(const c of look)if(P.deck.includes(c)){P.deck.splice(P.deck.indexOf(c),1);P.hand.push(c);sum+=C(c).cost||0;}render();
  const t=await pickOpp(p,x=>costOf(x)<=sum,`เทพผดุงธรรม: เนรเทศ Avatar ฝ่ายตรงข้าม Cost ไม่เกิน ${sum}`);if(t)banishUnit(t,"พระนารายณ์ เทพผดุงธรรม");render();};

naraiSwap("KD01-002",true);
Object.assign(XC["KD01-002"],{summoned:async(p,u,info)=>{if(info.by!=="KD01-002")return;const t=await pickOpp(p,x=>costOf(x)<=4,"นรสิงห์: ทำลาย Avatar ฝ่ายตรงข้าม Cost ไม่เกิน 4");if(t)await xKill([t.uid],"นรสิงห์");},
  end:naraiReturn});

naraiSwap("KD01-003",true);
Object.assign(XC["KD01-003"],{summoned:async(p,u,info)=>{if(info.by!=="KD01-003")return;const t=await pickOwn(p,x=>x.tapped&&hasSym(x,"เทพ"),"เกษียรสมุทร: เลือก Avatar เทพ ที่นอนอยู่ ให้กลับมาตื่น");if(t){t.tapped=false;log(`${nm(t)} กลับมาตื่น`,xcls(p));render();}},
  end:naraiReturn});

/* เทพผู้พิทักษ์: ครั้งแรกที่จะถูกทำลายหลังอัญเชิญ ลด POWER ตั้งต้นลงครึ่งหนึ่งแทน */
XC["KD01-005"]={saveSelf:async(p,u,why,how)=>{if(u.kd5||(how&&how!=="destroy"))return false;u.kd5=true;
  const b=xBase(u,p)!=null?xBase(u,p):(C(u).power||0);u.baseSet=Math.floor(b/2);log(`พระนารายณ์ เทพผู้พิทักษ์ ไม่ถูกทำลาย — POWER ตั้งต้นเหลือ ${u.baseSet}`,xcls(p));render();return true;}};

XC["KD01-007"]={inc:async p=>{await scoutX(p,3,{title:"จุติ พระอินทร์ เทพขยัน",filter:i=>hasSym(i,"เทพ")});}};

/* เมฟิสโตเฟเลส */
ABILS.push({print:"KD02-001",zone:"hand",label:"สั่งใช้: ทิ้ง 2 ใบ อัญเชิญ เมฟิสโตเฟเลส",
  why:(p,x)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":!fieldRoom(p)?"Avatar Zone เต็ม":hellSymNames(p,"นรก")<7?"ในนรกต้องมี Avatar นรก ชื่อไม่ซ้ำกัน 7 ชื่อ":G.players[p].hand.filter(i=>i!==x).length<2?"ต้องมีการ์ดบนมือให้ทิ้งอีก 2 ใบ":null,
  run:async(p,x)=>{if(!(await discardN(p,2,"เมฟิสโตเฟเลส: ทิ้งการ์ดบนมือ 2 ใบ",i=>i!==x,{cancellable:true})))return false;return await summonFree(p,x,"hand",{by:"KD02-001"});},bot:()=>true});
abX({print:"KD02-001",label:"สั่งใช้: ธรณีสูบ 5 ทำลาย Avatar ทุกใบ",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"meph")?"ใช้ไปแล้วในเทิร์นนี้":G.players[p].deck.length<5?"Deck ไม่พอธรณีสูบ 5 ใบ":null,
  run:async(p,u)=>{once(u,"meph");const _pre=new Set(allUnits().filter(x=>x!==u).map(x=>x.uid));await mill(p,5,"KD02-001");if(G.over)return true;const all=allUnits().filter(x=>x!==u&&_pre.has(x.uid)).map(x=>x.uid);if(all.length)await xKill(all,"เมฟิสโตเฟเลส");return true;},
  bot:p=>G.players[opp(p)].field.length>G.players[p].field.length&&G.players[p].deck.length>15});

/* ลิลิธ (นับเป็นชื่อ นายนิรยบาล) */
abX({print:"KD02-002",label:"สั่งใช้: เนรเทศนรก 2 ใบ หาการ์ดนรกขึ้นมือ",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"lilith")?"ใช้ไปแล้วในเทิร์นนี้":hellSymNames(p,"นรก")<4?"ในนรกต้องมี Avatar นรก ชื่อไม่ซ้ำกัน 4 ชื่อ":G.players[p].hell.length<3?"การ์ดในนรกไม่พอ":null,
  run:async(p,u)=>{const P=G.players[p];const pk=await pickFrom(p,P.hell.slice(),"ลิลิธ: เลือกการ์ดในนรก 2 ใบ ที่จะเนรเทศ",{min:2,max:2,prefer:"low",cancellable:true});if(!pk||pk.length<2)return false;
    once(u,"lilith");for(const c of pk)banishFromHell(p,c);log(`ลิลิธ: เนรเทศ ${pk.map(c=>C(c).name).join(", ")}`,xcls(p));await hellToHand(p,i=>hasSym(i,"นรก"),"ลิลิธ ปีศาจสาวตนแรก");render();return true;},
  bot:p=>G.players[p].hell.length>6});

/* สัญญาเลือด */
XM["KD02-014"]={run:async p=>{await mill(p,3,"KD02-014");if(G.over)return;await drawCards(p,hellSymNames(p,"นรก")>=5?2:1,"สัญญาเลือด");},bot:p=>G.players[p].deck.length>12};
XC["KD02-014"]={milled:async(p,h)=>{const P=G.players[p];if(!fieldRoom(p)||!P.hell.some(i=>i!==h&&xAv(i)&&hasName(i,"นายนิรยบาล")))return false;
  if(!(await xYes(p,h,"สัญญาเลือด ถูกธรณีสูบ","เนรเทศใบนี้ แล้วอัญเชิญ นายนิรยบาล จากนรกไหม?",()=>true)))return false;
  banishFromHell(p,h);log("สัญญาเลือด ถูกเนรเทศ","sys");await summonPick(p,"hell",i=>xAv(i)&&hasName(i,"นายนิรยบาล"),"สัญญาเลือด: อัญเชิญ นายนิรยบาล จากนรก");return true;}};

/* หอกแหลมแทงทุกวัน: เมื่อถูกธรณีสูบ ใช้จากนรกได้ */
XC["KD02-019"]={milled:async(p,h)=>{h.kdMill=true;return false;}};
ABILS.push({print:"KD02-019",zone:"hell",label:"สั่งใช้ หอกแหลม (จากนรก): สวมใส่ Avatar นรก",
  why:(p,x)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":!x.kdMill?"ใช้จากนรกได้เมื่อถูกธรณีสูบลงมา":!G.players[p].field.some(u=>hasSym(u,"นรก"))?"ไม่มี Avatar นรก บน Avatar Zone":null,
  run:async(p,x)=>{const P=G.players[p],t=await pickOwn(p,u=>hasSym(u,"นรก"),"หอกแหลม: เลือก Avatar นรก ที่จะสวมใส่",{cancellable:true});if(!t||!P.hell.includes(x))return false;
    P.hell.splice(P.hell.indexOf(x),1);t.mods.push({uid:x.uid,print:x.print});log(`หอกแหลมแทงทุกวัน ทุกวัน สวมใส่ให้ ${nm(t)} (จากนรก)`,xcls(p));render();return true;},bot:()=>true});

/* มีมมิจัง ไอดอล No.1 */
ABILS.push({print:"KD03-001",zone:"hand",label:"สั่งใช้: เนรเทศ บีมมิ อัญเชิญ มีมมิจัง",
  why:p=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":!G.players[p].field.some(u=>hasName(u,"บีมมิ"))?"ต้องมี บีมมิ บน Avatar Zone":null,
  run:async(p,x)=>{const P=G.players[p],b=await pickOwn(p,u=>hasName(u,"บีมมิ"),"มีมมิจัง: เลือก บีมมิ ที่จะเนรเทศ",{kind:"sacrifice",cancellable:true});if(!b||!P.hand.includes(x))return false;
    const otas=b.mods.filter(isOtaCard);b.mods=b.mods.filter(m=>!otas.includes(m));banishUnit(b,"มีมมิจัง");
    if(!(await summonFree(p,x,"hand",{by:"KD03-001"})))return true;const f=findUnit(x.uid);if(f){f.u.mods.push(...otas);render();await resolveIncarnate(p,f.u);}return true;},bot:()=>true});
XC["KD03-001"]={inc:async p=>{const P=G.players[p];const t=await summonPick(p,"deck",i=>xAv(i)&&hasName(i,"ไอดอล"),"จุติ มีมมิจัง: อัญเชิญ ไอดอล จาก Deck");
    const tu=t&&findUnit(t.uid)?findUnit(t.uid).u:null;
    if(!tu)log(`จุติ มีมมิจัง: ไม่ได้อัญเชิญ ไอดอล${!fieldRoom(p)?" (Avatar Zone เต็ม)":" (ไม่มี ไอดอล ใน Deck)"} — จึงไม่มีการ์ด โอตะ ให้สวมใส่`,"sys");
    if(tu&&!P.deck.some(isOtaCard))log("จุติ มีมมิจัง: ไม่มีการ์ด โอตะ เหลือใน Deck","sys");
    if(tu){const o=P.deck.filter(isOtaCard);const c=await pickFrom(p,o,"มีมมิจัง: เลือก โอตะ จาก Deck ไปสวมใส่ให้ "+nm(tu));if(c&&P.deck.includes(c)){P.deck.splice(P.deck.indexOf(c),1);tu.mods.push({uid:c.uid,print:c.print});log(`${C(c).name} สวมใส่ให้ ${nm(tu)}`,xcls(p));}}
    shuffle(P.deck);render();},
  end:async(p,u,mine)=>{if(!mine||!findUnit(u.uid))return;const P=G.players[p],otas=u.mods.filter(isOtaCard);
    P.field=P.field.filter(x=>x!==u);for(const m of u.mods)if(!otas.includes(m))toHell(p,m);P.deck.push({uid:u.uid,print:u.print});shuffle(P.deck);log("มีมมิจัง กลับเข้า Deck","sys");render();
    await drawCards(p,1,"มีมมิจัง");P.dark=P.dark||[];const bs=P.dark.filter(i=>xAv(i)&&hasName(i,"บีมมิ"));
    if(bs.length&&fieldRoom(p)&&await xYes(p,bs[0],"มีมมิจัง: End Phase","อัญเชิญ บีมมิ จาก เนรเทศ Zone ไหม?",()=>true)){const b=bs.length===1?bs[0]:await pickFrom(p,bs,"เลือก บีมมิ");
      if(b&&await summonFree(p,b,"dark")){const f=findUnit(b.uid);if(f)f.u.mods.push(...otas);otas.length=0;}}
    for(const m of otas)toHell(p,m);render();}};

/* โอตะคูลา */
XMOD["KD03-002"]={pow:u=>hasName(u,"บีมมิ")?2:hasName(u,"ไอดอล")?1:0};
abX({print:"KD03-002",label:"สั่งใช้: เนรเทศใบนี้ ทิ้ง 1 ใบ หา บีมมิ",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":null,
  run:async(p,u)=>{if(!(await discardN(p,1,"โอตะคูลา: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;banishUnit(u,"โอตะคูลา");await deckToHand(p,i=>xAv(i)&&hasName(i,"บีมมิ"),"โอตะคูลา");shuffle(G.players[p].deck);render();return true;},
  bot:p=>G.players[p].deck.some(i=>hasName(i,"บีมมิ"))});

/* น้ำซุปชาบู: โจมตีแล้วไม่ตื่นจนจบ End Phase ถัดไปของเรา */
XMOD["KD03-018"]={atk:async(p,a)=>{a.noWake=G.turnNo+2;}};
/* v192: วูตาตู (text of its CC01-014 print): wears itself on another of our Avatars — the wearer becomes ผี and +3; it moves on when the wearer is destroyed */
CARDS["KD03-010"].text="เทิร์นละครั้ง สั่งใช้ : สามารถนำ Avatar ใบนี้ที่อยู่ใน Avatar Zone ไปสวมใส่ให้ Avatar 1 ใบ บนสนามฝ่ายเรา\nAvatar ใบที่สวมใส่การ์ดใบนี้ จะถูกเปลี่ยน Symbol เป็น {symbol ผี} POWER ของ Avatar ที่สวมใส่ POWER +3\nเมื่อ Avatar ที่สวมใส่ถูกทำลาย นำการ์ดใบนี้ไปสวมใส่ให้ Avatar ใบอื่นของฝ่ายเราแทน";
abX({print:"KD03-010",label:"สั่งใช้: สวมใส่ให้ Avatar ใบอื่น",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(G.players[p],"wtt"+u.uid)?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].field.some(x=>x!==u)?"ไม่มี Avatar ใบอื่นบน Avatar Zone":null,
  run:async(p,u)=>{const P=G.players[p],t=await pickOwn(p,x=>x!==u,"วูตาตู: เลือก Avatar ที่จะสวมใส่",{kind:"equip",cancellable:true});if(!t||!P.field.includes(u))return false;
    /* v211: once per turn for this card, even if it comes back to the Avatar Zone in the same turn */
    once(P,"wtt"+u.uid);P.field=P.field.filter(x=>x!==u);for(const m of u.mods)toHell(p,m);t.mods.push({uid:u.uid,print:u.print});log(`วูตาตู สวมใส่ ${nm(t)}`,xcls(p));render();return true;}});
XMOD["KD03-010"]={pow:()=>3};
{const _s=symOf;symOf=function(i){if(i&&i.mods&&i.mods.some(m=>m.print==="KD03-010"))return "ผี";return _s.apply(this,arguments);};}
{const _d=xDestroyed;xDestroyed=async function(p,u){const P=G.players[p],m=u&&(u.mods||[]).find(x=>x.print==="KD03-010"),k=m?P.hell.findIndex(c=>c.uid===m.uid):-1;
  if(k>=0&&P.field.length&&!G.over){const t=await pickOwn(p,null,"วูตาตู: เลือก Avatar ใบอื่นที่จะสวมใส่แทน",{kind:"equip"});if(t){P.hell.splice(k,1);t.mods.push({uid:m.uid,print:m.print});log(`วูตาตู ย้ายไปสวมใส่ ${nm(t)}`,xcls(p));render();}}
  return _d.apply(this,arguments);};}

/* เวทีแห่งความฝัน (Land) */
ABILS.push({print:"KD03-020",zone:"land",label:"สั่งใช้ เวทีแห่งความฝัน: ทิ้ง 1 ใบ หาโอตะ/ไอดอล",
  why:(p,l)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(l,"stage")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":null,
  run:async(p,l)=>{const P=G.players[p],idols=P.field.filter(u=>hasName(u,"ไอดอล"));
    const v=await choose(p,"เวทีแห่งความฝัน",[{label:"สอดแนม 5 ใบ นำ โอตะ สูงสุด 2 ใบ สวมใส่ ไอดอล",v:1,ok:idols.length>0,score:2},{label:"สอดแนม 7 ใบ นำ ไอดอล 1 ใบ ขึ้นมือ",v:2,ok:true,score:1}]);if(!v)return false;
    if(!(await discardN(p,1,"เวทีแห่งความฝัน: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;once(l,"stage");
    if(v===2){await scoutX(p,7,{title:"เวทีแห่งความฝัน",filter:i=>xAv(i)&&hasName(i,"ไอดอล"),rest:"shuffle"});return true;}
    const t=idols.length===1?idols[0]:await pickOwn(p,u=>hasName(u,"ไอดอล"),"เวทีแห่งความฝัน: เลือก ไอดอล ที่จะสวมใส่โอตะ");
    const look=P.deck.slice(0,5);log(`เวทีแห่งความฝัน: สอดแนม ${look.length} ใบ`,xcls(p));await lookShow(p,`เวทีแห่งความฝัน: สอดแนม ${look.length} ใบ`,look);
    const ok=look.filter(isOtaCard);const pk=ok.length&&t?await agents[p].pickCards("เลือก โอตะ สูงสุด 2 ใบ ไปสวมใส่",ok,{min:0,max:Math.min(2,ok.length),prefer:"high"}):[];
    for(const c of pk||[])if(P.deck.includes(c)){P.deck.splice(P.deck.indexOf(c),1);t.mods.push({uid:c.uid,print:c.print});log(`${C(c).name} สวมใส่ให้ ${nm(t)}`,xcls(p));}
    shuffle(P.deck);render();return true;},bot:p=>G.players[p].hand.length>2});

/* ราชันย์หุ่นนักรบผู้กล้า : คริติคอล ไมเกรน */
abX({print:"KD04-001",label:"สั่งใช้: เนรเทศ ไมเกรน 3 ชื่อจากนรก",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"crit")?"ใช้ไปแล้วในเทิร์นนี้":new Set(G.players[p].hell.filter(i=>xAv(i)&&isMigraine(i)).map(i=>C(i).name)).size<3?"ในนรกต้องมี ไมเกรน ชื่อต่างกัน 3 ใบ":null,
  run:async(p,u)=>{const P=G.players[p],seen=new Set(),pool=P.hell.filter(i=>xAv(i)&&isMigraine(i));
    const pk=await pickFrom(p,pool,"คริติคอล ไมเกรน: เลือก ไมเกรน ชื่อต่างกัน 3 ใบ ที่จะเนรเทศ",{min:3,max:3,cancellable:true});
    if(!pk||pk.length<3||new Set(pk.map(c=>C(c).name)).size<3){if(pk&&pk.length)log("ต้องเลือก ไมเกรน ที่ชื่อต่างกัน 3 ใบ","sys");return false;}
    once(u,"crit");for(const c of pk)banishFromHell(p,c);log(`คริติคอล ไมเกรน: เนรเทศ ${pk.map(c=>C(c).name).join(", ")}`,xcls(p));
    const ws=P.hell.filter(isBraveWeapon);
    const v=await choose(p,"คริติคอล ไมเกรน",[{label:"สวมใส่ อาวุธหุ่นนักรบผู้กล้า จากนรก สูงสุด 2 ใบ",v:1,ok:ws.length>0,score:ws.length?2:0},{label:"ทำลายในการต่อสู้แล้วทำความเสียหาย LIFE 1 ครั้ง (จนจบเทิร์น)",v:2,ok:true,score:1}]);
    if(v===1){const w=await pickFrom(p,ws,"เลือกอาวุธ สูงสุด 2 ใบ",{many:true,min:1,max:Math.min(2,ws.length)});for(const c of [].concat(w||[]))if(P.hell.includes(c)){P.hell.splice(P.hell.indexOf(c),1);u.mods.push({uid:c.uid,print:c.print});log(`${C(c).name} สวมใส่ให้ คริติคอล ไมเกรน`,xcls(p));}}
    else if(v===2){u.kdCrit=G.turnNo;log("คริติคอล ไมเกรน: ทำลายในการต่อสู้แล้วโจมตี LIFE ด้วย จนจบเทิร์น",xcls(p));}
    render();return true;},bot:()=>true});
XC["KD04-001"]=Object.assign(XC["KD04-001"]||{},{kill:async(p,u,foe,fown)=>{if(u.kdCrit===G.turnNo)await damageLife(fown,"คริติคอล ไมเกรน");}});

/* ด็อกเตอร์ เพน */
XC["KD04-002"]={inc:async p=>{await scoutX(p,5,{title:"จุติ ด็อกเตอร์ เพน",filter:i=>xAv(i)&&isMigraine(i),rest:"shuffle"});}};
abX({print:"KD04-002",label:"สั่งใช้: ทิ้ง 1 ใบ นำอาวุธผู้กล้าจากนรกขึ้นมือ",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"pain")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!G.players[p].hell.some(isBraveWeapon)?"ไม่มีอาวุธหุ่นนักรบผู้กล้าในนรก":null,
  run:async(p,u)=>{if(!(await discardN(p,1,"ด็อกเตอร์ เพน: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;once(u,"pain");await hellToHand(p,isBraveWeapon,"ด็อกเตอร์ เพน");return true;},bot:()=>true});

/* สุดยอดท่าไม้ตายผู้กล้า THE END */
XM["KD04-012"]={why:p=>!G.players[p].field.some(isMigraine)?"ต้องมี ไมเกรน บน Avatar Zone":null,
  run:async p=>{const t=await pickOwn(p,isMigraine,"THE END: เลือก ไมเกรน");if(t){t.kdEnd=G.turnNo;log(`${nm(t)}: โจมตีแล้วต่อสู้กับ Avatar ฝ่ายตรงข้ามทุกใบพร้อมกัน (จนจบเทิร์น)`,xcls(p));render();}},
  bot:p=>G.players[opp(p)].field.length>=2&&G.players[p].field.some(u=>isMigraine(u)&&!u.tapped)};
XC["KD04-012"]={milled:async(p,h,src)=>{if(!src||!CARDS[src]||!isMigraine(CARDS[src]))return false;const P=G.players[p];if(!P.hell.includes(h))return false;
  P.hell.splice(P.hell.indexOf(h),1);P.hand.push(h);log("THE END ถูกธรณีสูบด้วย ไมเกรน — ขึ้นมือ","sys");render();return true;}};
ABILS.push({print:"KD04-012",zone:"hell",label:"สั่งใช้ THE END (จากนรก): สวมอาวุธผู้กล้าให้ ไมเกรน",
  why:p=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":!G.players[p].field.some(isMigraine)?"ต้องมี ไมเกรน บน Avatar Zone":!G.players[p].hell.some(isBraveWeapon)?"ไม่มีอาวุธผู้กล้าในนรก":null,
  run:async(p,x)=>{const P=G.players[p],t=await pickOwn(p,isMigraine,"THE END: เลือก ไมเกรน ที่จะสวมอาวุธ",{cancellable:true});if(!t||!P.hell.includes(x))return false;
    banishFromHell(p,x);log("THE END ถูกเนรเทศจากนรก","sys");const seen=new Set(),ws=P.hell.filter(i=>isBraveWeapon(i)&&!seen.has(C(i).name)&&seen.add(C(i).name));
    const pk=await pickFrom(p,ws,"เลือกอาวุธ (ชื่อต่างกัน) กี่ใบก็ได้",{many:true,min:0,max:ws.length});for(const c of [].concat(pk||[]))if(P.hell.includes(c)){P.hell.splice(P.hell.indexOf(c),1);t.mods.push({uid:c.uid,print:c.print});}
    log(`THE END: ${nm(t)} สวมอาวุธ ${[].concat(pk||[]).length} ใบ`,xcls(p));render();return true;},bot:()=>true});
/* ต่อสู้กับ Avatar ฝ่ายตรงข้ามทุกใบพร้อมกัน: ใบอื่นนอกจากเป้าหมายต่อสู้ตอนประกาศโจมตี */
async function kdTheEnd(p,a,ev){const o=opp(p),others=G.players[o].field.filter(x=>x.uid!==ev.target);if(!others.length)return;
  const pa=power(a,p),lose=[];let dead=false;
  for(const t of others){const pt=power(t,o);if(pa>=pt&&pa>0)lose.push(t.uid);if(pt>=pa&&pt>0)dead=true;}
  log(`THE END: ${nm(a)} (POWER ${pa}) ต่อสู้กับ Avatar ฝ่ายตรงข้ามอีก ${others.length} ใบพร้อมกัน`,xcls(p));
  if(lose.length)await destroyUnits(lose,"แพ้การต่อสู้");if(dead&&findUnit(a.uid))await destroyUnits([a.uid],"แพ้การต่อสู้");render();}

/* อาวุธนักรบผู้กล้า ไบโพล่า ชิลด์ */
XMOD["KD04-014"]={allow:u=>xAv(u)&&hasName(u,"ผู้กล้า")&&(hasSym(u,"เครื่องจักร")||hasSym(u,"หุ่นยนต์")),
  save:async(p,u,why,how,m)=>{const byOpp=why&&!/^(แพ้การต่อสู้|เสมอ)$/.test(why)&&(G.xsrc?G.xsrc.p!==p:G.active!==p);if(!byOpp||!once(m,"bipolar"))return false;
    const d=await rollDie(p,"ไบโพล่า ชิลด์");if(d%2===0){log(`ไบโพล่า ชิลด์: ทอยได้ ${d} — ${nm(u)} ไม่ถูกนำออกจากสนาม`,xcls(p));return true;}log(`ไบโพล่า ชิลด์: ทอยได้ ${d}`,"sys");return false;}};

/* Micro Plaza สะพานพลาสติก (Land) */
ABILS.push({print:"KD04-017",zone:"land",label:"สั่งใช้ Micro Plaza: ทิ้ง 1 ใบ หา Modification Magic",
  why:(p,l)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(l,"plaza")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!G.players[p].deck.some(i=>C(i).subtype==="Modification")?"ไม่มี Modification Magic ใน Deck":null,
  run:async(p,l)=>{if(!(await discardN(p,1,"Micro Plaza: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;once(l,"plaza");await deckToHand(p,i=>C(i).subtype==="Modification","Micro Plaza สะพานพลาสติก");shuffle(G.players[p].deck);render();return true;},
  bot:p=>G.players[p].hand.length>3});
/* ===== table "สั่งใช้" buttons for Lands and worn Modification Magic ===== */
const LEGACY_LANDS=new Set(["SD04-020","SD05-014","SD09-020","BT01-050","BT02-058","BT02-060"]);
function tableActs(uid,zone){if(!G||G.over)return [];const out=[];
  if(zone==="land"){const l=G.lands.find(x=>x.uid===uid);if(!l)return out;
    if(LEGACY_LANDS.has(l.print))out.push({act:"landAct",sel:uid,label:"สั่งใช้ "+C(l).name,w:landActWhy(HUMAN,l.print)});
    ABILS.forEach((a,i)=>{if(a.zone==="land"&&a.print===l.print)out.push({act:"ab:"+i,sel:uid,label:a.label,w:a.why(HUMAN,l)});});}
  if(zone==="magic"){const u=G.players[HUMAN].field.find(x=>x.mods.some(m=>m.uid===uid));if(!u)return out;const m=u.mods.find(x=>x.uid===uid);
    if(m.print==="SD05-018")out.push({act:"trident",sel:u.uid,label:"สั่งใช้ ตรีศูล: หา Land บึงทมิฬ",w:tridentWhy(HUMAN,u)});
    ABILS.forEach((a,i)=>{if(a.mod===m.print&&a.zone==="field")out.push({act:"ab:"+i,sel:u.uid,label:a.label,w:a.why(HUMAN,u)});});}
  return out;}
function useBtnHTML(inst,zone){if(G.active!==HUMAN||UI.busy||UI.mode||UI.peek)return "";
  return tableActs(inst.uid,zone).some(t=>!t.w)?`<span class="c-use" role="button" data-act="use:${inst.uid}:${zone}">สั่งใช้</span>`:"";}

/* ================= v166: ODY1 — the 12 cards that are new in ODY1 (its other 78 are reprints of cards already in the game) =================
   Data from bottcg's card data; the three Magic it lists as Normal are, by their card frames, React (064), Modification (065) and Land (066). */
const SET_ODY1_ROWS=[{"print":"ODY1-001","set":"ODY1","name":"ทาโกะซัง สูตรสวรรค์","type":"Avatar","cost":3,"gem":0,"power":4,"symbol":"เทพ","color":"แดง","rare":"UR","text":"จุติ : นำ Avatar ชื่อ ทาโกะซัง สูตรมนุษย์ 1 ใบจาก Deck ขึ้นมือ หลังจากนั้นสับ Deck"},{"print":"ODY1-002","set":"ODY1","name":"ทาโกะซัง สูตรมนุษย์","type":"Avatar","cost":2,"gem":2,"power":2,"symbol":"คน","color":"ฟ้า","rare":"UR","text":"จุติ : นำ Avatar ชื่อ ทาโกะซัง สูตรนรก 1 ใบจาก Deck ขึ้นมือ หลังจากนั้นสับ Deck"},{"print":"ODY1-003","set":"ODY1","name":"ทาโกะซัง สูตรนรก","type":"Avatar","cost":4,"gem":1,"power":3,"symbol":"นรก","color":"ม่วง","rare":"UR","text":"จุติ : นำ Avatar ชื่อ ทาโกะซัง สูตรสวรรค์ 1 ใบจาก Deck ขึ้นมือ หลังจากนั้นสับ Deck"},{"print":"ODY1-004","set":"ODY1","name":"ทาโกะจัง พนักงานดีเด่น","type":"Avatar","cost":4,"gem":3,"power":1,"symbol":"ปลา","color":"ฟ้า","rare":"C","text":"จุติ นำ Avatar \"ทาโกะซัง\" 3 ใบ ที่มีชื่อแตกต่างกัน จากนรกเรา กลับเข้า Deck แล้วสับ Deck : จั่วการ์ด 1 ใบ"},{"print":"ODY1-005","set":"ODY1","name":"โอเดนย่ากาย","type":"Avatar","cost":3,"gem":2,"power":5,"symbol":"เอเลี่ยน","color":"แดง","rare":"C","text":"การ์ดใบนี้จะโจมตีได้เมื่อใน Avatar Zone ฝ่ายเรา มี \"ทาโกะ\" เท่านั้น"},{"print":"ODY1-028","set":"ODY1","name":"ทศกัณฑ์ยักษ์ที่---เมียพระอิศวร","type":"Avatar","cost":4,"gem":3,"power":5,"symbol":"เอเลี่ยน","color":"ม่วง","ex":"Only #1","rare":"SR","text":"จุติ : สามารถเลือก Avatar ใน Avatar Zone ฝ่ายตรงข้าม 1 ใบ เปลี่ยนการควบคุมมาบน Avatar Zone ฝ่ายเราในสภาพนอน"},{"print":"ODY1-037","set":"ODY1","name":"เด็กหนวด โอเดนย่า","type":"Avatar","cost":2,"gem":4,"power":2,"symbol":"คน","color":"ฟ้า","rare":"C"},{"print":"ODY1-038","set":"ODY1","name":"กัปตันโซเดียม","type":"Avatar","cost":1,"gem":2,"power":3,"symbol":"คน","color":"ม่วง","rare":"C"},{"print":"ODY1-063","set":"ODY1","name":"เอาแค่การ์ด !!!","type":"Magic","subtype":"Normal","cost":0,"gem":2,"symbol":"จอมเวทย์","rare":"C","text":"ทิ้งการ์ด \"โอเดนย่า\" หรือ \"ทาโกะ\" บนมือเรา 1 ใบ : เลือก Avatar 1 ใบบนสนาม ขึ้นมือ เจ้าของ"},{"print":"ODY1-064","set":"ODY1","name":"โอเดนย่า อร่อยมัก","type":"Magic","subtype":"React","cost":0,"gem":3,"symbol":"จอมเวทย์","rare":"C","text":"เมื่อ Avatar \"ทาโกะ\" ตกเป็นเป้าหมายการโจมตี : Avatar ใบนั้น POWER +2 จนจบเทิร์น"},{"print":"ODY1-065","set":"ODY1","name":"ถุงเกราะโอเดนย่า","type":"Magic","subtype":"Modification","cost":0,"gem":1,"symbol":"จอมเวทย์","rare":"SR","text":"ทำลายการ์ดใบนี้ในสภาพสวมใส่: Avatar ที่เคยสวมใส่การ์ดใบนี้ POWER +2 จนจบเทิร์นถัดไปของฝ่ายตรงข้าม"},{"print":"ODY1-066","set":"ODY1","name":"ดาว O.D.Y 88","type":"Magic","subtype":"Land","cost":0,"gem":1,"symbol":"หุ่นยนต์","rare":"SR","text":"POWER +1 ให้ Avatar \"ทาโกะ\" บนสนามทุกใบ"}];
for(const o of SET_ODY1_ROWS){if(CARDS[o.print])continue;CARD_DB.push(o);CARDS[o.print]=o;}
X_SETS.add("ODY1");
if(!PACK_SETS.includes("ODY1"))PACK_SETS.splice(PACK_SETS.indexOf("SECR"),0,"ODY1");
const odyTako=i=>hasName(i,"ทาโกะ"),odyOden=i=>hasName(i,"โอเดนย่า");
const odyMyTurn=p=>G.active===p&&G.phase==="main";
/* ทาโกะซัง สูตรสวรรค์ → มนุษย์ → นรก → สวรรค์: each fetches the next one */
for(const [pr,next,me] of [["ODY1-001","ทาโกะซัง สูตรมนุษย์","ทาโกะซัง สูตรสวรรค์"],["ODY1-002","ทาโกะซัง สูตรนรก","ทาโกะซัง สูตรมนุษย์"],["ODY1-003","ทาโกะซัง สูตรสวรรค์","ทาโกะซัง สูตรนรก"]])
  XC[pr]={inc:async p=>{await deckToHand(p,i=>xAv(i)&&C(i).name===next,`จุติ ${me}`);}};
/* ทาโกะจัง พนักงานดีเด่น: three ทาโกะซัง with different names from Hell back into the Deck → draw 1 */
XC["ODY1-004"]={inc:async(p,u)=>{const P=G.players[p],pick=[],seen=new Set();
  for(const i of P.hell)if(xAv(i)&&hasName(i,"ทาโกะซัง")&&!seen.has(C(i).name)){seen.add(C(i).name);pick.push(i);}
  if(pick.length<3)return;const three=pick.slice(0,3);
  if(!(await xYes(p,u,"จุติ ทาโกะจัง พนักงานดีเด่น",`นำ ${three.map(i=>C(i).name).join(", ")} จากนรกกลับเข้า Deck แล้วจั่ว 1 ใบไหม?`)))return;
  for(const i of three){const k=P.hell.indexOf(i);if(k>=0){P.hell.splice(k,1);P.deck.push({uid:i.uid,print:i.print});}}shuffle(P.deck);
  log(`ทาโกะจัง: ${three.map(i=>C(i).name).join(", ")} กลับเข้า Deck`,xcls(p));render();await drawCards(p,1,"ทาโกะจัง พนักงานดีเด่น");}};
/* โอเดนย่ากาย attacks only beside a ทาโกะ */
XC["ODY1-005"]={noAtk:(a,p)=>G.players[p].field.some(x=>x!==a&&odyTako(x))?null:"โอเดนย่ากาย โจมตีได้เมื่อ Avatar Zone ฝ่ายเรามี ทาโกะ เท่านั้น"};
/* ทศกัณฑ์ยักษ์ที่---เมียพระอิศวร: may take one of the other side's Avatars, lying down */
XC["ODY1-028"]={inc:async p=>{if(!fieldRoom(p))return;const t=await pickOpp(p,x=>!cantSteal(x),"จุติ ทศกัณฑ์ยักษ์ที่---เมียพระอิศวร: เลือก Avatar ฝ่ายตรงข้ามมาควบคุม (สภาพนอน)",{cancellable:true,kind:"steal"});
  if(t&&takeControl(p,t)){t.tapped=true;render();}}};
/* เอาแค่การ์ด !!!: discard a โอเดนย่า / ทาโกะ card → an Avatar on the field goes back to its owner's hand */
XM["ODY1-063"]={why:(p,inst)=>!G.players[p].hand.some(i=>i!==inst&&(odyOden(i)||odyTako(i)))?"ต้องมีการ์ด โอเดนย่า หรือ ทาโกะ บนมืออีกใบ":!allUnits().length?"ไม่มี Avatar บนสนาม":null,
  pre:async(p,inst)=>{const d=await discardN(p,1,"เอาแค่การ์ด !!!: ทิ้งการ์ด โอเดนย่า หรือ ทาโกะ 1 ใบ",i=>i!==inst&&(odyOden(i)||odyTako(i)),{cancellable:true});return d?{d}:null;},
  run:async p=>{const t=await pickAny(p,null,"เอาแค่การ์ด !!!: เลือก Avatar ที่จะกลับขึ้นมือเจ้าของ");if(t){bounceUnit(t.uid);render();}},
  bot:p=>G.players[opp(p)].field.length>0};
/* โอเดนย่า อร่อยมัก (React): our ทาโกะ is attacked → it gets POWER +2 until the end of the turn */
XR["ODY1-064"]={when:(p,ev)=>{if(ev.kind!=="attack"||ev.by===p)return false;const f=findUnit(ev.target);return !!f&&f.p===p&&odyTako(f.u);},
  run:async(p,i,ev)=>{const f=findUnit(ev.target);if(f)await xBuff(f.u,2,"โอเดนย่า อร่อยมัก");},
  bot:(p,ev)=>{const f=findUnit(ev.target);return !!f&&!!ev.attacker&&power(f.u,p)<power(ev.attacker,ev.by)&&power(f.u,p)+2>=power(ev.attacker,ev.by);}};
/* ถุงเกราะโอเดนย่า (Modification): destroy it while worn → its wearer has POWER +2 until the end of the other side's next turn */
XMOD["ODY1-065"]={allow:()=>true};
ABILS.push({mod:"ODY1-065",zone:"field",label:"ถุงเกราะโอเดนย่า: ทำลายการ์ดใบนี้ — POWER +2 จนจบเทิร์นถัดไปของฝ่ายตรงข้าม",
  why:(p,u)=>!odyMyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":null,
  run:async(p,u)=>{const k=u.mods.findIndex(m=>m.print==="ODY1-065");if(k<0)return false;const m=u.mods.splice(k,1)[0];toHell(p,m);
    log(`${PN(p)}ทำลาย ถุงเกราะโอเดนย่า — ${nm(u)} POWER +2 จนจบเทิร์นถัดไปของฝ่ายตรงข้าม`,xcls(p));await xBuff(u,2,"ถุงเกราะโอเดนย่า",{until:G.turnNo+1});render();return true;},
  bot:(p,u)=>G.phase==="battle"&&!u.tapped});
/* ดาว O.D.Y 88 (Land): every ทาโกะ on the field has POWER +1 */
X_POW.push(u=>G&&G.lands&&G.lands.some(l=>l.print==="ODY1-066")&&odyTako(u)?["ดาว O.D.Y 88",1]:null);
/* its "POWER +2" comes only when it is destroyed — wearing it gives nothing (the text reader would have counted it) */
{const _mp=modPow;modPow=function(m){if(m&&m.print==="ODY1-065")return 0;return _mp.apply(this,arguments);};}
