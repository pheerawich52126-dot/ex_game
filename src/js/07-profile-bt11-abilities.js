/**
 * ============================================================================
 * 07-profile-bt11-abilities.js (ต้นฉบับ index.html บรรทัด 13216–14118)
 * ============================================================================
 * หน้าที่:
 *   1) ตัวจัดการโหมดมือถือ (PH / phMode, phDetect, phApply)
 *   2) ระบบโปรไฟล์ เลเวล EXP ความสำเร็จ และรางวัลการ์ด PRMO
 *   3) รูปสัญลักษณ์เผ่าอย่างเป็นทางการ (SYM_IMG / symIcon)
 *   4) โค้ดความสามารถการ์ดชุด BT11 ทั้งหมด และ UI แชทโลกหน้าหลัก
 *
 * หลักการทำงาน:
 *   - phDetect/phApply ตรวจขนาดหน้าจอและสลับคลาส html.phone พร้อมคำนวณขนาดการ์ดและจัดวางโซนใหม่
 *   - ระบบโปรไฟล์ (loadProf, saveProf, gainXP, lvReward, promoOwned) คำนวณ EXP ที่ต้องการในแต่ละเลเวล
 *     แจกการ์ด/เหรียญ และปลดล็อกรางวัล PRMO ตามระดับเลเวล
 *   - ความสามารถการ์ด BT11 แยกตามสาย/ธีม (ไอ้นัท/เซอร์นัท, นครทิเนนทอล, หน่วยรบ XVI, ไวรัส, สมาชม,
 *     เครื่องใช้ไฟฟ้า/เบเซอร์, ไซอิ๋ว และการ์ดเดี่ยว)
 *
 * สัญลักษณ์สำคัญ:
 *   PH, phMode, phApply, loadProf, gainXP, lvReward, SYM_IMG, symIcon, symTx
 * ============================================================================
 */

/* ================= phone version: portrait layout for small screens ================= */
const PH={on:false,land:false,forced:false,cw:44,hcw:70,shown:[null,null],pin:[false,false],tm:[0,0],g:null};
const PH_KEY="botcg-screen";
function phMode(){try{return localStorage.getItem(PH_KEY)||"auto";}catch(e){return "auto";}}
/* auto: narrow windows and phones; a phone held sideways asks to be turned back */
function phDetect(){
  const m=phMode(),w=document.documentElement.clientWidth||innerWidth,h=innerHeight,short=Math.min(w,h);
  const dev=!!(window.matchMedia&&matchMedia("(pointer:coarse)").matches)&&short<=500;
  const on=m==="phone"||(m==="auto"&&(w<=600||dev));
  return {on,land:on&&dev&&w>h,forced:on&&w>600&&!dev};
}
const PH_IC={
  menu:'<svg viewBox="0 0 24 24"><path d="M3 5h18v3H3zM3 10.5h18v3H3zM3 16h18v3H3z"/></svg>',
  flag:'<svg viewBox="0 0 24 24"><path d="M5 2h2.2v20H5zM8.4 3.2h11.4l-2.6 4.6 2.6 4.6H8.4z"/></svg>',
  full:'<svg viewBox="0 0 24 24"><path d="M3 3h7v3H6v4H3zM14 3h7v7h-3V6h-4zM3 14h3v4h4v3H3zM18 14h3v7h-7v-3h4z"/></svg>',
  turn:'<svg viewBox="0 0 64 64"><rect x="20" y="6" width="24" height="42" rx="4" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="32" cy="42" r="2.5"/><path d="M50 30a20 20 0 0 1-6 16l-3-3v9h9l-3-3a24 24 0 0 0 7-19z"/></svg>'
};
function phBuild(){
  if($("phBar"))return;
  /* top: turn, phases, full screen · bottom: only the Battle / End buttons */
  const top=document.createElement("div");top.className="ph-top";top.id="phTop";
  top.innerHTML=`<div class="ph-tl"></div><button class="ph-full" id="phFull" type="button" aria-label="เต็มจอ">${PH_IC.full}</button>`;
  $("app").appendChild(top);
  const bar=document.createElement("div");bar.className="ph-bar";bar.id="phBar";
  bar.innerHTML=`<span class="ph-wait" id="phWait"></span>`;
  $("app").appendChild(bar);
  const rot=document.createElement("div");rot.className="ph-rotate";rot.id="phRotate";
  rot.innerHTML=`<div class="ph-rot-box">${PH_IC.turn}<b>หมุนจอเป็นแนวตั้ง</b><small>เกมนี้เล่นบนมือถือแบบแนวตั้ง</small></div>`;
  document.body.appendChild(rot);
  const board=document.querySelector("#table .board");
  for(const p of [1,0]){const t=document.createElement("button");t.type="button";t.className="ph-ltab "+(p?"op":"me");t.dataset.ltab=p;
    t.setAttribute("aria-label",p?"ดู LIFE ของคู่แข่ง":"ดู LIFE ของเรา");t.innerHTML="<span>LIFE</span><b>5</b>";board.appendChild(t);
    t.addEventListener("click",e=>{e.stopPropagation();const open=!board.classList.contains("ph-l"+p);PH.pin[p]=open;phLife(p,open);});}
  $("phFull").addEventListener("click",()=>$("btnFull").click());
  /* a tap anywhere else closes an open LIFE drawer */
  document.addEventListener("pointerdown",e=>{if(!PH.on)return;for(const p of [0,1])if(board.classList.contains("ph-l"+p)&&!e.target.closest("#life"+p+",.ph-ltab"))phLife(p,false);},true);
}
/* status + phases go to the top bar, the Battle / End buttons to the bottom bar */
const PH_HOME={};
function phDom(on){
  const mid=document.querySelector(".midbtns");
  if(!PH_HOME.hudL)Object.assign(PH_HOME,{hudL:document.querySelector(".hud-l"),center:document.querySelector(".center")});
  if(on){$("phTop").querySelector(".ph-tl").append($("who"),$("phases"));$("phBar").append(mid);}
  else{PH_HOME.hudL.append($("who"),$("phases"));PH_HOME.center.append(mid);
    const b=document.querySelector("#table .board");b&&b.classList.remove("ph-l0","ph-l1");}
}
function phInsets(){
  let p=$("phProbe");
  if(!p){p=document.createElement("div");p.id="phProbe";p.style.cssText="position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)";document.body.appendChild(p);}
  const cs=getComputedStyle(p);return {t:parseFloat(cs.paddingTop)||0,b:parseFloat(cs.paddingBottom)||0};
}
const PH_VARS=["--cwp","--cw","--slotW","--hcw","--mgRow","--avRow","--phW","--phL","--barH","--topH","--handH","--boardH","--ccH","--st","--sb"];
/* card size: the four Avatar slots + Construct + HELL must fit the width; both boards, the hand and the bars must fit the height */
function phSize(){
  const R=document.documentElement.style,set=(k,v)=>R.setProperty(k,v);
  if(!PH.on){PH_VARS.forEach(k=>R.removeProperty(k));return;}
  const vw=document.documentElement.clientWidth||innerWidth,vh=innerHeight,W=PH.forced?Math.min(vw,430):vw,L=Math.max(0,(vw-W)/2),ins=phInsets();
  const topH=30+ins.t,barH=56+ins.b,kM=.95,strip=42;
  const cwW=(W-87)/(1.25+.95+4*1.04);
  const fixed=topH+4+2*strip+8+16+2*42+10+barH;
  const cwH=(vh-fixed)/(2*(kM+1.36)+1+1.36*1.45);
  const cw=Math.max(24,Math.min(cwW,cwH,64));
  const room=vh-fixed-(2*(kM+1.36)+1)*cw;
  const hcw=Math.max(cw*1.25,Math.min(room/1.36,cw*2.3,(W-20)/3.3,124));
  const handH=hcw*1.36+10,boardH=vh-topH-4-barH-handH;
  const ccH=Math.max(cw+8,Math.min(120,boardH-2*strip-2*(42+2.31*cw)-16));
  set("--phW",W+"px");set("--phL",L+"px");set("--st",ins.t+"px");set("--sb",ins.b+"px");set("--barH",barH+"px");set("--topH",topH+"px");
  set("--cwp",cw.toFixed(2)+"px");set("--cw",cw.toFixed(2)+"px");set("--slotW",(cw*1.04).toFixed(2)+"px");
  set("--mgRow",(kM*cw+12).toFixed(1)+"px");set("--avRow",(1.36*cw+12).toFixed(1)+"px");
  set("--hcw",hcw.toFixed(1)+"px");set("--ccH",ccH.toFixed(0)+"px");set("--handH",handH.toFixed(1)+"px");set("--boardH",Math.max(0,boardH).toFixed(1)+"px");
  PH.cw=cw;PH.hcw=hcw;PH.W=W;
}
function phApply(force){
  const d=phDetect(),R=document.documentElement,was=PH.on;
  PH.land=d.land;PH.forced=d.forced;R.classList.toggle("phone-land",d.land);
  if(d.on!==PH.on){PH.on=d.on;R.classList.toggle("phone",d.on);phDom(d.on);}
  phSize();
  if((force||was!==PH.on)&&G)render();else if(PH.on)phHand();
}
/* LIFE drawer beside each board */
function phLife(p,open){
  const b=document.querySelector("#table .board");if(!b)return;
  clearTimeout(PH.tm[p]);if(!open)PH.pin[p]=false;
  b.classList.toggle("ph-l"+p,open);
}
function phPeek(p,ms){if(PH.pin[p])return;phLife(p,true);clearTimeout(PH.tm[p]);PH.tm[p]=setTimeout(()=>{if(!PH.pin[p])phLife(p,false);},ms);}
/* hand: cards overlap more as the hand grows, so it always fits the width */
function phHand(){
  const h=$("myHand");if(!h)return;
  const n=h.querySelectorAll(":scope > .card").length,W=(PH.W||innerWidth)-30,c=PH.hcw;
  let m=n>1?(W-n*c)/(n-1):0;m=Math.max(-c*.8,Math.min(-c*.06,m));
  h.style.setProperty("--hov",m.toFixed(1)+"px");
}
function phAfter(){
  if(!G)return;
  if(PH.g!==G){PH.g=G;PH.shown=[null,null];for(const p of [0,1])phLife(p,false);}
  for(const p of [0,1]){
    const P=G.players[p],up=P.life.filter(l=>l.up).length,tab=document.querySelector(`.ph-ltab[data-ltab="${p}"]`);
    if(tab){tab.querySelector("b").textContent=P.life.length-up;tab.classList.toggle("crit",P.life.length>0&&up===P.life.length);}
    if(PH.shown[p]!==null&&up!==PH.shown[p]&&G.phase!=="setup")phPeek(p,2600);
    PH.shown[p]=up;
  }
  const w=$("phWait");if(w){const mine=G.active===HUMAN&&!G.over&&(G.phase==="main"||G.phase==="battle");w.textContent=G.over||G.active===HUMAN?"":G.phase==="setup"?"กำลังแจกการ์ด…":"ตาของ"+G.players[G.active].name;$("phBar").classList.toggle("idle",!mine);}
  phHand();
}
{const _r=render;render=function(){_r.apply(this,arguments);if(PH.on)phAfter();};}
/* on phones the COST box, the Land slot and the speech bubble are placed by the phone layout */
{const _pp=placePayZone;placePayZone=function(){if(PH.on){const z=$("payZ");if(z){z.style.left="";z.style.top="";}return;}return _pp();};}
{const _ss=syncSideBoxes;syncSideBoxes=function(){if(PH.on){const l=$("landZ");if(l)l.style.left="";return;}return _ss();};}
{const _pc=placeCee;placeCee=function(){if(!PH.on)return _pc();const b=$("ceeBox"),st=document.querySelector("#dd1 .pf-ava");if(!b||!st||b.hidden)return;
  const r=st.getBoundingClientRect(),c=document.querySelector("#table .center"),cr=c&&c.getBoundingClientRect();
  /* the gap between the boards when it is tall enough, otherwise just under the bot strip */
  if(cr&&cr.height>=74){b.style.left=(cr.left+6)+"px";b.style.top=(cr.top+4)+"px";}else{b.style.left=Math.max(6,r.left)+"px";b.style.top=(r.bottom+6)+"px";}};}
{let raf=0;addEventListener("resize",()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>phApply());});}
phBuild();phApply();
/* v132: a window taller than its space shrinks to fit, so every button shows without scrolling */
function phFit(){if(!document.documentElement.classList.contains("phone"))return;
  for(const el of document.querySelectorAll(".modal:not([hidden]) .sheet:not(:has(.sp-view,.sp-book,.ga-list)),#detail:not([hidden]) .dt-sheet,#reveal:not([hidden]) .rv-box,.payzone:not([hidden])")){
    const kids=[...el.children],sig=el.textContent.length+":"+kids.length+":"+el.clientHeight+":"+el.clientWidth+":"+el.querySelectorAll("img,.card").length;if(el.dataset.fit===sig)continue;
    kids.forEach(k=>k.style.zoom="");let z=1;
    for(let i=0;i<4;i++){const need=el.scrollHeight,have=el.clientHeight;if(!have||need<=have+1)break;z=Math.max(.45,z*have/need*.98);kids.forEach(k=>k.style.zoom=z);}
    el.dataset.fit=sig;}}
setInterval(phFit,200);addEventListener("resize",()=>setTimeout(phFit,50));

/* ================= in-match polish: bot names, card reveal windows, game-over screen ================= */
const BOT_NAMES=["จ๊อด หนองจอก","บอย - เชียงใหม่","แจ๊ค ชายเรียง","ต้อม สุราษฎร์","เอก บางบัวทอง","ป๊อป ลาดพร้าว","นุ่น ปากเกร็ด","เบียร์ ศรีราชา","แบงค์ บางนา","โอ๊ต อ่อนนุช",
  "หนุ่ม ห้วยขวาง","ตูน ตลิ่งชัน","บิว บึงกุ่ม","เก่ง แกลง","ก้อง คลองเตย","แมน มีนบุรี","เต้ย ดอนเมือง","เดียร์ ดินแดง","ภูมิ ภาษีเจริญ","ชาย - ชลบุรี",
  "นัท นนทบุรี","แป้ง - แพร่","หมิว เมืองเลย","โย่ง ยโสธร","อ้อม - อุบล","ขวัญ ขอนแก่น","กอล์ฟ กาฬสินธุ์","บี บุรีรัมย์","ลูกหมี ลำปาง","ซัน สกลนคร",
  "ม่อน มุกดาหาร","โอ๋ - อุดร","บิ๊ก บางขุนเทียน","ป้อม ปากช่อง","จุ๋ม จตุจักร","โต้ง โคราช","ตั้ม ตราด","นก นครปฐม","เฟิร์น ฝาง","หมู หมูสี",
  "แดง แหลมฉบัง","ปุ๊ก ภูเก็ต","เปา - เพชรบุรี","จิ๊บ ชัยภูมิ","หมาก หนองคาย","ตี๋ ตาคลี","บุ๋ม บางพลี","โบ้ โพธาราม","ฟ้า ฟากท่า","ลิง ลาดหลุมแก้ว"];
const botName=()=>BOT_NAMES[Math.floor(Math.random()*BOT_NAMES.length)];
/* deck look windows: cards fly out face down, then turn one by one for both players to see */
lookShow=async function(p,title,cards,marks,always){
  if(!cards||!cards.length||G.over)return;
  if(!always){if(marks&&p===HUMAN)return;if(!marks&&p!==HUMAN)return;}
  const fig=(c,i)=>{const m=marks&&marks[c.uid],num=m&&/#(\d+)/.exec(m),where=m?m.replace(/\s*#\d+/,"").trim():"";
    const tag=num?`<span class="lk-num${/บนสุด/.test(where)?" up":/ใต้/.test(where)?" down":""}" title="${esc(m)}">${num[1]}</span>`:m?`<span class="lk-tag">${esc(m)}</span>`:"";
    return `<figure class="hc lk${m?" marked":""}" style="--i:${i}"><div class="lk-flip"><div class="lk-back"><img src="${BACK_SRC}" alt=""></div><div class="lk-front">${cardHTML(c,{big:true})}</div></div>${tag}<figcaption>${esc(C(c).name)}</figcaption></figure>`;};
  await modalAsk(title,`<div class="lk-who" data-seen="${p===HUMAN?"own":"opp"}">${esc(PN(p))}</div><div class="hell-cards lk-row n${Math.min(cards.length,9)}">${cards.map(fig).join("")}</div>`,[["ไปต่อ",true,"primary"]]);
};
/* game over */
showGameOver=function(){
  if(!G.over)return;
  const win=G.over.winner===HUMAN,el=$("gameover"),me=G.players[HUMAN],bot=G.players[AI];
  const left=p=>G.players[p].life.filter(l=>!l.up).length;
  const star=mvpPick(G.over.winner);
  const st=loadStats(),last=st.last&&Date.now()-st.last.t<60000?st.last:null,nRew=(UI.rewards||[]).length;
  const ava=(P,own)=>`<span class="go-ava${own?" me":""}">${P.avatar?`<img src="${P.avatar}" alt="">`:""}</span>`;
  const lives=p=>`<span class="go-lives">${G.players[p].life.map(l=>`<i class="${l.up?"":"on"}"></i>`).join("")}</span>`;
  el.className="gameover "+(win?"win":"lose");
  el.innerHTML=`<div class="go-rays" aria-hidden="true"></div><div class="go-fx" aria-hidden="true">${Array.from({length:win?46:26},()=>`<span style="--x:${Math.random()*100}%;--d:${(Math.random()*2.6+2.4).toFixed(2)}s;--w:${(Math.random()*3).toFixed(2)}s;--r:${Math.floor(Math.random()*360)}deg;--c:${win?pick(["#ffd400","#ff5b5b","#3b8bff","#3fbf5c","#fff"]):pick(["#9b6bff","#5b3f8c","#c9a7ff"])}"></span>`).join("")}</div>
    <div class="go-card2" role="dialog" aria-modal="true" aria-label="${win?"ชนะ":"แพ้"}">
      <div class="go-big">${win?"VICTORY!":"DEFEAT"}</div><div class="go-th">${win?"ชัยชนะ":"พ่ายแพ้"}</div>
      <div class="go-vs"><div class="go-pl${win?" won":""}">${ava(me,true)}<b>${esc(me.name)}</b></div><span class="go-vsx">VS</span><div class="go-pl${win?"":" won"}">${ava(bot)}<b>${esc(bot.name)}</b></div></div>
      <div class="go-mid">${star?`<div class="go-starw"><div class="go-star2">${star.on?cardHTML({...star.u,tapped:false},{big:true,unit:true,owner:G.over.winner}):cardHTML(star.u,{big:true})}<span class="db-plate">MVP</span></div>${star.r?`<span class="go-mvpst">อยู่สนาม <b>${star.r.on}</b> เทิร์น · ทำลาย <b>${star.r.kill}</b> · โจมตีสำเร็จ <b>${star.r.atk}</b></span>`:""}</div>`:""}
        <div class="go-tiles"><span class="db-cnt"><small>เทิร์น</small><b>${G.turnNo}</b></span><span class="db-cnt av"><small>LIFE เหลือ</small><b>${left(HUMAN)}</b></span>
          ${last?`<span class="db-cnt mg"><small>EXP</small><b>+${last.xp}</b></span>`:""}${nRew?`<span class="db-cnt cs go-coin"><small>รางวัล</small><b>×${nRew}</b></span>`:""}
          ${last&&last.ups?`<span class="db-total ok go-lvup"><small>LEVEL UP!</small><b>Lv.${last.lv}</b></span>`:""}</div></div>
      ${nRew?`<button class="db-btn go-rw" type="button" data-go="reward"><span aria-hidden="true">🎁</span> สุ่มรางวัล ×${nRew}</button>`:""}
      <div class="go-acts2"><button class="db-btn save" type="button" data-go="again">เล่นอีกตา</button><button class="db-btn" type="button" data-go="lobby">หน้าแรก</button></div>
    </div>`;
  el.hidden=false;
  el.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>{const v=b.dataset.go;
    /* the reward draw opens over this screen; the rewards are already in the collection, so skipping it loses nothing */
    if(v==="reward"){showRewards(()=>{b.classList.add("done");b.innerHTML="✓ ดูรางวัลแล้ว";});return;}
    el.hidden=true;el.innerHTML="";
    if(v==="again"&&UI.lastDecks)startMatch(UI.lastDecks[0],UI.lastDecks[1]);else if(v==="lobby")showHome();}));
  const f=el.querySelector("[data-go=reward]")||el.querySelector("[data-go=again]");f&&f.focus({preventScroll:true});
};

/* a card from hand can be dropped anywhere on the boards; it still lands in its own zone */
{const _dropT=dropTargets;dropTargets=function(uid){const T=_dropT(uid);if(!T.length||T[0].kind==="pay"||T.some(t=>t.target))return T;
  const broad=["#mat0","#mat1",".center"].map(s=>document.querySelector(s)).filter(Boolean).map(el=>({el,kind:T[0].kind,broad:true}));return [...broad,...T];};}

/* the card detail panel only redraws when its content really changes (no flicker while other things happen) */
{const el=document.getElementById("detail");if(el){const d=Object.getOwnPropertyDescriptor(Element.prototype,"innerHTML");let last=null;
  Object.defineProperty(el,"innerHTML",{configurable:true,get(){return d.get.call(el);},set(v){v=String(v);if(v===last)return;last=v;d.set.call(el,v);}});}}
/* lighter turn fire: half-resolution canvas, ~30 fps, pre-drawn flame sprites, capped particle count */
const FIRE_SPR=(()=>{const mk=(c0,c1)=>{const s=document.createElement("canvas");s.width=s.height=96;const x=s.getContext("2d"),g=x.createRadialGradient(48,48,0,48,48,48);
  g.addColorStop(0,c0);g.addColorStop(.45,c1);g.addColorStop(1,"rgba(200,20,0,0)");x.fillStyle=g;x.fillRect(0,0,96,96);return s;};
  return {hot:mk("rgba(255,240,150,.55)","rgba(255,90,10,.32)"),warm:mk("rgba(255,150,40,.5)","rgba(255,90,10,.32)")};})();
fireTick=function(ts){
  const cv=$("turnFire");if(!cv)return;
  if(FIRE.last&&ts-FIRE.last<31){FIRE.raf=requestAnimationFrame(fireTick);return;}FIRE.last=ts;
  const k=.5,w=FIRE.w||(FIRE.w=cv.clientWidth),h=FIRE.h||(FIRE.h=cv.clientHeight);
  if(cv.width!==Math.round(w*k)||cv.height!==Math.round(h*k)){cv.width=Math.round(w*k);cv.height=Math.round(h*k);}
  const x=cv.getContext("2d");x.setTransform(k,0,0,k,0,0);x.clearRect(0,0,w,h);
  if(!FIRE.grad||FIRE.gh!==h){const g=x.createLinearGradient(0,h,0,0);g.addColorStop(0,"rgba(255,90,0,.55)");g.addColorStop(.45,"rgba(200,30,0,.18)");g.addColorStop(1,"rgba(120,0,0,0)");FIRE.grad=g;FIRE.gh=h;}
  x.fillStyle=FIRE.grad;x.fillRect(0,0,w,h);
  if(FIRE.on&&FIRE.ps.length<150){const n=Math.max(2,Math.round(w/260));for(let i=0;i<n;i++)FIRE.ps.push({x:Math.random()*w,y:h+20,r:30+Math.random()*48,vy:4+Math.random()*6,vx:(Math.random()-.5)*1.2,life:1,dec:.016+Math.random()*.024,ph:Math.random()*6.28});}
  x.globalCompositeOperation="lighter";FIRE.t+=.1;
  let j=0;for(const p of FIRE.ps){p.y-=p.vy;p.x+=p.vx+Math.sin(FIRE.t*2+p.ph);p.life-=p.dec;p.r*=.985;if(p.life<=0||p.y<-40)continue;FIRE.ps[j++]=p;
    x.globalAlpha=Math.max(p.life,0);x.drawImage(p.life>.6?FIRE_SPR.hot:FIRE_SPR.warm,p.x-p.r,p.y-p.r,p.r*2,p.r*2);}
  FIRE.ps.length=j;x.globalAlpha=1;x.globalCompositeOperation="source-over";
  if(FIRE.on||FIRE.ps.length)FIRE.raf=requestAnimationFrame(fireTick);else{FIRE.raf=0;x.clearRect(0,0,w,h);}
};
addEventListener("resize",()=>{FIRE.w=FIRE.h=0;});
/* matches are no longer resumed, so the per-move autosave (a large JSON write) is skipped */
save=function(){};

/* ================= profile, levels, achievements, PRMO rewards ================= */
const PROF_KEY="botcg-profile",STAT_KEY="botcg-stats";
const PRMO_MAP={"PRMO-001":"BT01-010","PRMO-002":"SD03-007","PRMO-003":"SD01-017","PRMO-004":"BT01-043","PRMO-005":"SD02-017","PRMO-006":"BT01-012","PRMO-007":"BT01-046","PRMO-008":"BT01-045","PRMO-009":"SD01-001","PRMO-010":"BT02-041","PRMO-011":"BT02-009","PRMO-012":"BT02-022","PRMO-013":"BT02-028","PRMO-014":"BT02-043","PRMO-015":"SD04-008","PRMO-016":"BT02-015","PRMO-017":"BT02-024","PRMO-018":"SD04-015","PRMO-019":"BT01-038","PRMO-020":"SD03-001","PRMO-021":"SD04-016","PRMO-022":"SD01-003","PRMO-023":"BT01-024","PRMO-024":"BT03-026","PRMO-025":"BT03-024","PRMO-026":"BT03-029","PRMO-027":"SD01-002","PRMO-028":"BT03-047","PRMO-030":"SD05-001","PRMO-031":"BT03-060","PRMO-032":"BT03-002","PRMO-033":"BT04-011","PRMO-034":"BT04-017","PRMO-035":"SD07-017","PRMO-036":"BT04-021","PRMO-037":"BT04-009","PRMO-038":"SD04-004","PRMO-040":"SD01-005","PRMO-041":"BT02-056","PRMO-042":"SD02-006","PRMO-043":"BT03-010","PRMO-044":"BT02-046","PRMO-045":"BT01-048","PRMO-046":"SD03-008","PRMO-047":"BT05-027","PRMO-048":"BT05-022","PRMO-049":"BT05-035","PRMO-050":"BT01-050","PRMO-051":"SD05-014","PRMO-053":"SD02-010","PRMO-054":"BT05-006","PRMO-056":"SD05-020","PRMO-0562":"BT04-004","PRMO-057":"BT04-039","PRMO-059":"BT04-044","PRMO-060":"BT05-024","PRMO-061":"BT06-015","PRMO-062":"BT05-007","PRMO-064":"BT05-031","PRMO-065":"SD02-001","PRMO-066":"SD02-002","PRMO-067":"SD02-003","PRMO-068":"BT01-039","PRMO-069":"BT04-049","PRMO-070":"BT03-039","PRMO-071":"BT05-025","PRMO-072":"BT06-016","PRMO-073":"BT05-029","PRMO-074":"BT06-009","PRMO-076":"BT07-022","PRMO-077":"BT05-041","PRMO-079":"BT01-020","PRMO-083":"BT06-025","PRMO-084":"BT05-030","PRMO-085":"BT05-003","PRMO-086":"SD08-010","PRMO-087":"BT04-003","PRMO-088":"BT05-048","PRMO-089":"BT07-020","PRMO-090":"BT07-051","PRMO-091":"SD07-001","PRMO-092":"SD07-002","PRMO-094":"BT08-032","PRMO-095":"BT08-061","PRMO-096":"SD07-007","PRMO-100":"BT05-058","PRMO-101":"SD08-013","PRMO-102":"SD07-006","PRMO-103":"BT07-068","PRMO-104":"SD06-018","PRMO-119":"SD01-017","PRMO-105":"SD06-003","PRMO-106":"BT07-035","PRMO-107":"BT09-056","PRMO-115":"BT05-039","PRMO-114":"BT07-021","PRMO-108":"BT08-024","PRMO-109":"BT07-043","PRMO-110":"SD07-016","PRMO-118":"BT10-031","PRMO-093":"BT08-025","PRMO-111":"BT09-025","PRMO-135":"BT10-048","PRMO-112":"BT09-009","PRMO-113":"BT08-037","PRMO-131":"BT06-029","PRMO-132":"BT05-013","PRMO-133":"BT08-057","PRMO-134":"BT06-053","PRMO-136":"SD08-002","PRMO-120":"BT03-013","PRMO-121":"BT02-036","PRMO-122":"BT09-003","PRMO-129":"BT07-065","PRMO-130":"BT07-029","PRMO-157":"SD06-014","PRMO-117":"BT06-002","PRMO-123":"BT07-018","PRMO-124":"BT08-011","PRMO-125":"BT10-030","PRMO-126":"BT10-072","PRMO-127":"BT08-033","PRMO-128":"BT09-010","PRMO-149":"BT09-046","PRMO-150":"SD07-011","PRMO-152":"BT04-050","PRMO-140":"BT10-039","PRMO-139":"BT08-012","PRMO-138":"BT09-023","PRMO-137":"BT04-020"};/* PRMO print → the card it is an alt-art of */
SEC_TIER.add("PRMO");
function loadProf(){
  let p=null;
  try{p=JSON.parse(localStorage.getItem(PROF_KEY)||"null");}catch(e){}
  p=p||{};
  if(!p.displayName) p.displayName = p.name || "ผู้เล่น";
  p.name=(p.displayName||p.name||"ผู้เล่น").slice(0,25);
  return p;
}
function saveProf(p){try{localStorage.setItem(PROF_KEY,JSON.stringify(p));if(typeof tcSyncActiveAccountData==="function")tcSyncActiveAccountData();}catch(e){}}
const profName=()=>{ const p=loadProf(); return String(p.displayName || p.name || "ผู้เล่น").slice(0, 25); };
const profAvatar=()=>loadProf().avatar||null;
function loadStats(){let s=null;try{s=JSON.parse(localStorage.getItem(STAT_KEY)||"null");}catch(e){}s=s||{};
  for(const k of ["plays","wins","hardWins","streak","bestStreak","xp","pendPromo"])if(typeof s[k]!=="number")s[k]=0;if(typeof s.level!=="number")s.level=1;s.fast=s.fast||0;s.ach=s.ach||{};
  /* level rewards are claimed by hand now; levels the old system already paid (coins from 16, PRMO at 10, 20 …) count as received */
  if(!s.lvGot){s.lvGot={};for(let L=2;L<=s.level;L++)if(L>=16||L%10===0)s.lvGot[L]=1;}
  if(!s.daily && typeof tcGetDailyRecord === "function"){
    try{
      const dRec = tcGetDailyRecord();
      if(dRec && dRec.claimedAt > 0) s.daily = dRec;
    }catch(e){}
  }
  return s;}
function saveStats(s){try{
  if(s && typeof s === "object" && !s.daily && typeof tcGetDailyRecord === "function"){
    try{
      const dRec = tcGetDailyRecord();
      if(dRec && dRec.claimedAt > 0) s.daily = dRec;
    }catch(e){}
  }
  localStorage.setItem(STAT_KEY,JSON.stringify(s));if(typeof tcSyncActiveAccountData==="function")tcSyncActiveAccountData();}catch(e){}}
/* EXP: win 100 · lose 40 · Hard ×1.5 · level L→L+1 needs 200 + 50·(L−1) */
const xpNeed=L=>200+50*(L-1);
function gainXP(s,v){let ups=0;s.xp+=v;while(s.xp>=xpNeed(s.level)){s.xp-=xpNeed(s.level);s.level++;ups++;}return ups;}
/* ---- level rewards: set cards for Lv.2–15 · Lv.10 PRMO + 300 · from Lv.16 every level 250, and a PRMO at 20, 30 … ---- */
const LV_CARDS={2:"BT01-038",3:"SD05-020",4:"BT02-045",5:"BT05-071",6:"SD06-014",7:"BT05-073",8:"SD01-017",9:"BT04-050",11:"BT05-058",12:"SD08-013",13:"BT08-049",14:"BT05-075",15:"BT01-036"};
const LV_SPEC={30:"PR",50:"CPR",100:"USEC"};
function lvReward(L){if(LV_CARDS[L]&&CARDS[LV_CARDS[L]])return {card:LV_CARDS[L]};if(L===10)return {promo:1,coins:300};if(L>=16)return {coins:250,promo:L%10===0?1:0,spec:LV_SPEC[L]||null};return null;}
/* a random card of a special tier (PR / CPR / USEC), one not owned yet when there is one */
function grantSpec(c,k){const pool=[...new Set(gachaPools()[k]||[])].filter(p=>CARDS[p]);if(!pool.length)return null;const fresh=pool.filter(p=>!ownedAlt(p,k,c)),L=fresh.length?fresh:pool;
  return grantPull(c,{rare:k,print:L[Math.floor(Math.random()*L.length)]});}
const lvTodo=s=>{const out=[];for(let L=2;L<=s.level;L++)if(lvReward(L)&&!s.lvGot[L])out.push(L);return out;};
/* claims the given levels; returns the cards to reveal and the coins added */
function lvClaim(levels){const s=loadStats(),todo=levels.filter(L=>L<=s.level&&lvReward(L)&&!s.lvGot[L]);if(!todo.length)return null;
  for(const L of todo)s.lvGot[L]=1;saveStats(s);
  const c=loadColl(),cards=[];let coins=0,promos=0;
  for(const L of todo){const r=lvReward(L);if(r.coins){coins+=r.coins;c.coins+=r.coins;}if(r.promo)promos++;
    if(r.card){const cd=CARDS[r.card];cards.push(grantPull(c,{rare:cd.rare||"C",print:r.card}));}
    if(r.spec){const g=grantSpec(c,r.spec);if(g)cards.push(g);}}
  saveColl(c);for(let i=0;i<promos;i++)cards.push(grantPromo());return {todo,cards,coins};}
/* one reward row: a picture on the left (the card, a PRMO tile or a banknote) and what it is */
const lvRwHTML=r=>{if(!r)return "";
  if(r.card){const cd=CARDS[r.card],rr=cd.rare||"C";return `<img class="lv-img" data-p="${r.card}" src="${IMG(r.card)}" alt=""><span class="lv-txt"><span class="ga-rare r-${rr}">${rr}</span><b>${esc(cd.name)}</b></span>`;}
  if(r.spec)return `<span class="lv-prmo lv-spec r-${r.spec}">${r.spec}</span><span class="lv-txt"><b>การ์ด ${r.spec} สุ่ม 1 ใบ</b><small>+ การ์ด PRMO สุ่ม 1 ใบ</small><b class="lv-coin">${coinIcon}+${r.coins}</b></span>`;
  if(r.promo)return `<span class="lv-prmo">PRMO</span><span class="lv-txt"><b>การ์ด PRMO สุ่ม 1 ใบ</b>${r.coins?`<b class="lv-coin">${coinIcon}+${r.coins}</b>`:""}</span>`;
  return `<span class="lv-cash">${coinIcon}</span><span class="lv-txt"><small>เงินรางวัล</small><b class="lv-coin">+${r.coins}</b></span>`;};
function lvBodyHTML(){const s=loadStats(),need=xpNeed(s.level),todo=lvTodo(s),top=Math.max(20,s.level+8);
  const rows=[],Ls=[];for(let L=2;L<=top;L++)Ls.push(L);for(const L of Object.keys(LV_SPEC).map(Number))if(L>top)Ls.push(L);
  for(const L of Ls){const r=lvReward(L);if(!r)continue;const got=!!s.lvGot[L],ready=!got&&L<=s.level;
    rows.push(`<li class="lv-row${got?" got":ready?" ready":" lock"}${L===s.level?" now":""}"><span class="lv-n">Lv.<b>${L}</b></span><span class="lv-rw">${lvRwHTML(r)}</span>
      <span class="lv-st">${got?'<i class="lv-ok">✓ รับแล้ว</i>':ready?`<button type="button" class="db-btn save" data-lv="${L}">รับ</button>`:'<i class="lv-lock">ยังไม่ถึง</i>'}</span></li>`);}
  return `<div class="lv-now"><span class="pr-lvb">Lv.<b>${s.level}</b></span><div class="pr-xp"><i style="width:${Math.round(s.xp/need*100)}%"></i><span>EXP ${s.xp}/${need}</span></div></div>
    ${todo.length?`<button type="button" class="db-btn save lv-all" data-lv="all">รับทั้งหมด (${todo.length})</button>`:""}
    <ol class="lv-list">${rows.join("")}</ol>`;}
function showLevels(){modalAsk("รางวัลเลเวล",`<div class="lv-wrap" id="lvBody">${lvBodyHTML()}</div>`,[["ปิด",true,"primary"]]).then(()=>{if($("home")&&!$("home").hidden)showHome();});
  setTimeout(()=>{const n=document.querySelector("#lvBody .lv-row.now");n&&n.scrollIntoView({block:"center"});},60);
  /* cards from the later sets come in image packs: swap the pictures in once their packs have arrived */
  const sets=[...new Set(Object.values(LV_CARDS).map(p=>p.slice(0,4)))].filter(s=>PACK_SETS.includes(s));
  Promise.all(sets.map(loadPack)).then(()=>{document.querySelectorAll("#lvBody img.lv-img[data-p]").forEach(im=>{const u=IMG(im.dataset.p);if(im.getAttribute("src")!==u)im.src=u;});});}
document.addEventListener("click",e=>{const b=e.target.closest("#modal [data-lv]");if(!b)return;
  const s=loadStats(),res=lvClaim(b.dataset.lv==="all"?lvTodo(s):[+b.dataset.lv]);if(!res)return;
  if(typeof SFX!=="undefined")SFX.play(res.cards.length?"flip":"draw");
  if(res.cards.length){const close=document.querySelector("#modal .row .btn");close&&close.click();
    showReward(res.cards,`รางวัลเลเวล ${res.todo.join(", ")}${res.coins?` · เงิน +${res.coins}`:""}`);}
  else{const body=$("lvBody");if(!body)return;const top=(body.querySelector(".lv-list")||{}).scrollTop||0;body.innerHTML=lvBodyHTML();const l=body.querySelector(".lv-list");if(l)l.scrollTop=top;}});
/* ---- PRMO ---- */
const promoOwned=(c,k)=>!!(c.promo&&c.promo[k]);
function grantPromo(){const c=loadColl();c.promo=c.promo||{};const all=Object.keys(PRMO_MAP).filter(k=>CARDS[PRMO_MAP[k]]);const fresh=all.filter(k=>!c.promo[k]);
  const k=(fresh.length?fresh:all)[Math.floor(Math.random()*(fresh.length?fresh:all).length)];const base=PRMO_MAP[k],isNew=!c.promo[k];
  let refund=0;if(isNew){c.promo[k]=1;c.alts[base+"-PRMO"]=(c.alts[base+"-PRMO"]||0)+1;}else{refund=DUP_REFUND.SEC;c.coins+=refund;}saveColl(c);
  return {rare:"PRMO",print:base,alt:k,isNew,refund:refund||undefined};}
function showReward(list,title){GA.back=PG.kind==="achieve"&&$("page")&&!$("page").hidden?"achieve":"home";GA.res=list;GA.open=list.map(()=>false);GA.id=(GA.id||0)+1;GA.deal=Date.now();GA.title=title;showPage("reward");}
{const _rp=renderPage;renderPage=function(full){if(PG.kind==="reward"){if(full)$("page").innerHTML=`<div class="pg-sheet pg-reward"><header class="pg-head"><button type="button" class="db-btn" data-home="home">← หน้าแรก</button><h2 class="db-title"><span>รับรางวัล</span></h2><div class="pg-tools" id="pgTools"></div></header><section class="pg-body" id="pgBody"></section><div id="pgOv"></div></div>`;
  if(!GA.res.length){$("pgBody").innerHTML='<p class="pg-empty">ไม่มีรางวัลค้างรับ</p>';return;}renderGacha(true);return;}return _rp(full);};}
/* ---- stats from games ---- */
{const _rm=recordMatch;recordMatch=function(winner,why){_rm(winner,why);try{const s=loadStats(),win=winner===HUMAN,hard=UI.diff==="hard";
  s.plays++;if(win){s.wins++;s.streak++;s.bestStreak=Math.max(s.bestStreak,s.streak);if(hard)s.hardWins++;if(G&&G.turnNo&&(!s.fast||G.turnNo<s.fast))s.fast=G.turnNo;}else s.streak=0;
  const xp=G&&G.giveUp&&G.turnNo<3?0:(win?100:40),lv0=s.level,ups=gainXP(s,xp);s.last={xp,ups,lv:s.level,t:Date.now()};saveStats(s);
  log(`ได้ EXP +${xp}${ups?` · เลเวลอัปเป็น ${s.level}! กดช่องเลเวลเพื่อรับรางวัล`:""}`,"sys");}catch(e){}};}
/* ---- achievements ---- */
const ownKinds=c=>CARD_DB.filter(x=>x.type!=="Token"&&ownedN(x.print,c)).length;
const secCount=c=>Object.values(c.secr||{}).filter(Boolean).length+Object.entries(c.alts||{}).filter(([k,n])=>n&&!k.endsWith("-PRMO")).length;
const ACH=[
  ["win1","ชนะครั้งแรก","ชนะบอท 1 เกม",(s)=>[s.wins,1],{coins:200}],
  ["win10","นักดวลมือใหม่","ชนะบอท 10 เกม",(s)=>[s.wins,10],{coins:500}],
  ["win50","นักดวลตัวจริง","ชนะบอท 50 เกม",(s)=>[s.wins,50],{coins:1000,promo:1}],
  ["win100","ราชาแห่งตลิ่งชัน","ชนะบอท 100 เกม",(s)=>[s.wins,100],{coins:2000,promo:1}],
  ["play10","ขาประจำ","เล่นจบ 10 เกม",(s)=>[s.plays,10],{coins:300}],
  ["play50","ติดเกม","เล่นจบ 50 เกม",(s)=>[s.plays,50],{coins:800}],
  ["streak3","ไฟติด","ชนะติดกัน 3 เกม",(s)=>[s.bestStreak,3],{coins:300}],
  ["streak5","ร้อนแรง","ชนะติดกัน 5 เกม",(s)=>[s.bestStreak,5],{coins:600}],
  ["streak10","ไร้พ่าย","ชนะติดกัน 10 เกม",(s)=>[s.bestStreak,10],{promo:1}],
  ["hard1","ไม่กลัวยาก","ชนะโหมดยากครั้งแรก",(s)=>[s.hardWins,1],{coins:500}],
  ["hard10","เซียนโหมดยาก","ชนะโหมดยาก 10 เกม",(s)=>[s.hardWins,10],{promo:1}],
  ["fast8","สายฟ้าแลบ","ชนะภายใน 8 เทิร์น",(s)=>[s.fast&&s.fast<=8?1:0,1],{coins:500}],
  ["pull100","นักสุ่ม","สุ่มการ์ดครบ 100 ใบ",(s,c)=>[c.pulls,100],{coins:500}],
  ["pull500","มือเติม","สุ่มการ์ดครบ 500 ใบ",(s,c)=>[c.pulls,500],{promo:1}],
  ["sec1","ประกายแรก","ได้การ์ด SEC ใบแรก",(s,c)=>[secCount(c),1],{coins:500}],
  ["coll100","นักสะสม","มีการ์ด 100 ชนิด",(s,c)=>[ownKinds(c),100],{coins:500}],
  ["coll300","คลังการ์ด","มีการ์ด 300 ชนิด",(s,c)=>[ownKinds(c),300],{coins:1000}],
  ["collAll","ครบทุกใบ","มีการ์ดครบทุกชนิด",(s,c)=>[ownKinds(c),CARD_DB.filter(x=>x.type!=="Token").length],{coins:5000,promo:1}],
  ["deck1","นักจัดเด็ค","จัดเด็คเองให้พร้อมเล่น 1 เด็ค",()=>[customDecks().filter(d=>!deckProblems(d).length).length,1],{coins:200}],
  ["lv10","เลเวล 10","ไปถึงเลเวล 10",(s)=>[s.level,10],{coins:500}],
  ["lv30","เลเวล 30","ไปถึงเลเวล 30",(s)=>[s.level,30],{coins:1500}],
  ["allAch","ตำนานตลิ่งชัน","รับรางวัลผลงานอื่นครบทุกอย่าง",(s)=>[ACH.filter(a=>a[0]!=="allAch"&&s.ach[a[0]]).length,ACH.length-1],{spec:"USEC"}]];
function achState(){const s=loadStats(),c=loadColl();return ACH.map(([id,t,d,f,r])=>{const [cur,goal]=f(s,c);return {id,t,d,r,cur:Math.min(cur||0,goal),goal,done:(cur||0)>=goal,claimed:!!s.ach[id]};});}
const achReady=()=>achState().filter(a=>a.done&&!a.claimed).length;
const rewardText=r=>[r.coins?`${coinIcon}+${fmtCoin(r.coins)}`:"",r.promo?'<span class="ga-rare r-PRMO">PRMO</span>':"",r.spec?`<span class="ga-rare r-${r.spec}">${r.spec}</span>`:""].filter(Boolean).join(" ");
function claimAch(id){const s=loadStats(),a=achState().find(x=>x.id===id);if(!a||!a.done||a.claimed)return;s.ach[id]=Date.now();saveStats(s);
  if(a.r.coins){const c=loadColl();c.coins+=a.r.coins;saveColl(c);}
  const got=[];if(a.r.spec){const c=loadColl(),g=grantSpec(c,a.r.spec);saveColl(c);if(g)got.push(g);}if(a.r.promo)got.push(grantPromo());
  if(got.length)showReward(got,`รางวัลผลงาน: ${a.t}`);else renderPage();}
function renderAchieve(){const L=achState(),ready=L.filter(a=>a.done&&!a.claimed).length,done=L.filter(a=>a.claimed).length;
  $("pgTools").innerHTML=coinChip(loadColl().coins);
  $("pgBody").innerHTML=`<div class="pg-panel"><span class="db-plate">ผลงาน <b>${done}/${L.length}</b></span>${ready?`<p class="ac-ready">มีรางวัลรอรับ ${ready} รายการ</p>`:""}
    <div class="ac-list">${L.map(a=>`<div class="ac-item${a.claimed?" got":a.done?" ready":""}"><span class="ac-ic">${HM_IC.trophy}</span>
      <div class="ac-txt"><b>${esc(a.t)}</b><small>${esc(a.d)}</small><div class="ac-bar"><i style="width:${Math.round(a.cur/a.goal*100)}%"></i><span>${fmtCoin(a.cur)}/${fmtCoin(a.goal)}</span></div></div>
      <div class="ac-rw">${rewardText(a.r)}</div>
      ${a.claimed?'<span class="ac-ok">✓ รับแล้ว</span>':`<button type="button" class="db-btn go" data-ach="${a.id}" ${a.done?"":"disabled"}>รับรางวัล</button>`}</div>`).join("")}</div></div>`;}
document.addEventListener("click",e=>{const b=e.target.closest("[data-ach]");if(b&&b.closest("#page"))claimAch(b.dataset.ach);});
/* ---- profile card (My Deck + home) ---- */
function profAvaHTML(cls){const p=loadProf();return `<span class="pr-ava ${cls||""}">${p.avatar?`<img src="${p.avatar}" alt="">`:`<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="11" r="6.5"/><path d="M4 30c0-7.4 5.4-12 12-12s12 4.6 12 12z"/></svg>`}</span>`;}
function profCardHTML(){
  const p = loadProf(), s = loadStats(), need = xpNeed(s.level);
  const activeUser = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || p.username || "ผู้เล่น#0000";
  const accounts = (typeof tcGetAccounts === "function") ? tcGetAccounts() : {};
  const acc = accounts[activeUser.toLowerCase()] || {};
  const username = acc.username || (activeUser.includes("#") ? activeUser.split("#")[0] : (p.username || "user"));
  const tag = acc.tag || (activeUser.includes("#") ? activeUser.split("#")[1] : (p.tag || "0000"));
  const displayName = p.displayName || acc.displayName || p.name || username;

  return `<div class="pg-panel pr-card">
    <button type="button" class="pr-avabtn" data-prof-edit="1" title="เปลี่ยนรูปโปรไฟล์">${profAvaHTML("big")}<span class="pr-cam">เปลี่ยนรูป</span></button>
    <div class="pr-info">
      <div class="pr-namew" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <div style="display:inline-flex;align-items:center;background:#fff;border:3px solid var(--ink);border-radius:12px;overflow:hidden;box-shadow:0 3px 0 var(--ink);">
          <input id="prDisplayName" class="db-name" maxlength="25" value="${esc(displayName)}" placeholder="ชื่อแสดงในเกม" aria-label="ชื่อที่แสดงในเกม" style="border:none;box-shadow:none;outline:none;padding:6px 10px;font-size:16px;font-weight:700;color:var(--ink);min-width:140px;background:transparent;">
        </div>
        <button type="button" class="db-btn" data-prof-name="1">บันทึกชื่อแสดง</button>
      </div>
      <div style="display:flex;align-items:center;gap:6px;margin:4px 0 2px;flex-wrap:wrap;">
        <span style="font-size:12px;font-weight:800;color:#2563eb;font-family:monospace;background:#eff6ff;border:1.5px solid #bfdbfe;padding:2px 8px;border-radius:6px;display:inline-flex;align-items:center;gap:4px;" title="Username ประจำตัวของคุณ ล็อคถาวร ไม่สามารถเปลี่ยนได้">
          🆔 @${esc(username)}#${esc(tag)} <span style="font-size:10.5px;color:#64748b;font-weight:normal;">(ล็อคถาวร) 🔒</span>
        </span>
        <button type="button" class="db-btn" id="prBtnChangePass" style="padding:2px 8px;font-size:11px;height:auto;line-height:normal;" title="เปลี่ยนรหัสผ่านใหม่">🔑 เปลี่ยนรหัสผ่าน</button>
      </div>
      <button type="button" class="pr-lv" data-home="lv" title="ดูรางวัลเลเวล"><span class="pr-lvb">Lv.<b>${s.level}</b></span><div class="pr-xp"><i style="width:${Math.round(s.xp/need*100)}%"></i><span>EXP ${s.xp}/${need}</span></div>${lvBadgeN(s)?`<i class="hm-badge">${lvBadgeN(s)}</i>`:""}</button>
      <div class="pr-stats">${pvpStatsHTML()}${coinChip(loadColl().coins)}</div>
      ${s.pendPromo?`<button type="button" class="db-btn save pr-claim" data-prof-promo="1">🎁 รับการ์ด PRMO (รางวัลเลเวล) ×${s.pendPromo}</button>`:""}
      <button type="button" class="db-btn pr-ach" data-home="achieve">${HM_IC.trophy}<span>ผลงาน</span>${achReady()?`<i class="hm-badge">${achReady()}</i>`:""}</button>
    </div>
  </div>`;
}
{const _rmd=renderMyDeck;renderMyDeck=function(){_rmd();$("pgBody").insertAdjacentHTML("afterbegin",profCardHTML());};}
/* home bar: money and Lv/EXP first, then the profile button with the round picture sticking out above it */
{const _sh=showHome;showHome=function(){_sh();const s=loadStats(),p=loadProf(),hd=document.querySelector("#home .hm-head"),bar=document.querySelector("#home .hm-bar");if(!hd||!bar)return;
  const need=xpNeed(s.level),coins=fmtCoin(loadColl().coins),n=achReady();
  /* first in the bar: just the round picture; money (upper) and Lv/EXP (lower) come out from behind it */
  bar.insertAdjacentHTML("afterbegin",`<div class="hm-me2">
    <button type="button" class="hm-meava" data-home="mydeck" aria-label="โปรไฟล์ของ${esc(p.name)}">${profAvaHTML("hm")}${n?`<i class="hm-badge" title="ผลงานที่รับรางวัลได้">${n}</i>`:""}</button>
    <div class="hm-pills"><button type="button" class="hm-pill coin" data-home="gacha" aria-label="เงิน ${coins} — ไปสุ่มการ์ด">${coinIcon}<b>${coins}</b></button>
      <button type="button" class="hm-pill lv" data-home="lv" aria-label="เลเวล ${s.level} EXP ${s.xp} จาก ${need} — ดูรางวัลเลเวล"><b>Lv.${s.level}</b><span class="hm-xpw"><i class="hm-xp"><i style="width:${Math.round(s.xp/need*100)}%"></i></i><small>${s.xp}/${need}</small></span>${lvBadgeN(s)?`<i class="hm-badge" title="รางวัลเลเวลที่รับได้">${lvBadgeN(s)}</i>`:""}</button></div></div>`);
  if(s.last&&Date.now()-s.last.t<10*60e3&&!s.last.seen){/* the last game's EXP is no longer shown on the home screen */s.last.seen=1;saveStats(s);}};}
/* the achievements tab is live now */
document.addEventListener("click",e=>{const b=e.target.closest('#home [data-home="achieve"],#page [data-home="achieve"]');if(!b)return;e.stopImmediatePropagation();showPage("achieve");},true);
{const _rp=renderPage;renderPage=function(full){if(PG.kind==="achieve"){if(full)$("page").innerHTML=`<div class="pg-sheet"><header class="pg-head"><button type="button" class="db-btn" data-home="mydeck">← โปรไฟล์</button><h2 class="db-title"><span>ผลงาน</span></h2><div class="pg-tools" id="pgTools"></div></header><section class="pg-body" id="pgBody"></section><div id="pgOv"></div></div>`;renderAchieve();return;}_rp(full);};}
/* ---- profile editing: name, picture from owned cards, circular crop ---- */
const PE={step:null,list:null,pick:null,x:0,y:0,z:1,q:""};
function ownedPics(){const c=loadColl(),out=[];for(const x of CARD_DB)if(x.type!=="Token"&&(c.cards[x.print]))out.push({key:x.print,name:x.name,tag:x.rare});
  for(const [p,n] of Object.entries(c.secr||{}))if(n&&CARDS[p])out.push({key:p+"-SCR",name:CARDS[p].name,tag:"SECR"});
  for(const [k,n] of Object.entries(c.alts||{}))if(n&&!k.endsWith("-PRMO")){const i=k.lastIndexOf("-");const p=k.slice(0,i);if(CARDS[p])out.push({key:k,name:CARDS[p].name,tag:k.slice(i+1)});}
  for(const k of Object.keys(c.promo||{}))if(PRMO_MAP[k]&&CARDS[PRMO_MAP[k]])out.push({key:k,name:CARDS[PRMO_MAP[k]].name,tag:"PRMO"});return out;}
function renderProfEdit(){const ov=$("pgOv");if(!PE.step){ov.innerHTML="";return;}
  if(PE.step==="pick"){const L=ownedPics().filter(x=>!PE.q||x.name.includes(PE.q));
    ov.innerHTML=`<div class="db-ov" data-pe-close="1"><div class="db-ovbox pe-box" role="dialog" aria-label="เลือกรูปโปรไฟล์"><span class="db-plate">เลือกรูปโปรไฟล์</span>
      <label class="db-searchw"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg><input class="db-search" id="peQ" placeholder="ค้นชื่อการ์ดที่มี" value="${esc(PE.q)}"></label>
      ${L.length?`<div class="pe-grid">${L.slice(0,240).map(x=>`<button type="button" class="pe-pic" data-pe-pick="${x.key}" title="${esc(x.name)}"><img src="${IMG(x.key)}" alt="${esc(x.name)}" loading="lazy"><span class="ga-rare r-${x.tag}">${x.tag}</span></button>`).join("")}</div>`
        :`<p class="pg-empty">ยังไม่มีการ์ดในกระเป๋า — ไปสุ่มการ์ดก่อน แล้วค่อยกลับมาเลือกรูป</p>`}
      <div class="db-ovbtns">${loadProf().avatar?'<button type="button" class="db-btn no" data-pe-clear="1">ใช้รูปเริ่มต้น</button>':""}<button type="button" class="db-btn" data-pe-close="1">ปิด</button></div></div></div>`;
    const q=$("peQ");q.oninput=e=>{PE.q=e.target.value.trim();renderProfEdit();const q2=$("peQ");q2.focus();q2.setSelectionRange(q2.value.length,q2.value.length);};return;}
  ov.innerHTML=`<div class="db-ov"><div class="db-ovbox pe-box crop" role="dialog" aria-label="ครอบตัดรูปโปรไฟล์"><span class="db-plate">ครอบตัดรูป</span>
    <p class="db-tip">ลากรูปเพื่อเลื่อนตำแหน่ง · ใช้แถบเลื่อนหรือล้อเมาส์เพื่อซูม</p>
    <div class="pe-crop" id="peCrop"><img id="peImg" src="${IMG(PE.pick)}" alt="" draggable="false"></div>
    <label class="pe-zoom">ซูม <input type="range" id="peZoom" min="1" max="4" step="0.01" value="${PE.z}"></label>
    <div class="db-ovbtns"><button type="button" class="db-btn" data-pe-back="1">← เลือกรูปอื่น</button><button type="button" class="db-btn save" data-pe-save="1">ใช้รูปนี้</button></div></div></div>`;
  const box=$("peCrop"),im=$("peImg");
  const lay=()=>{const S=box.clientWidth,w=im.naturalWidth||388,h=im.naturalHeight||528,base=Math.max(S/w,S/h),sc=base*PE.z,W=w*sc,H=h*sc;
    PE.x=Math.min(0,Math.max(S-W,PE.x));PE.y=Math.min(0,Math.max(S-H,PE.y));im.style.width=W+"px";im.style.height=H+"px";im.style.transform=`translate(${PE.x}px,${PE.y}px)`;PE.sc=sc;};
  const init=()=>{const S=box.clientWidth,w=im.naturalWidth||388,h=im.naturalHeight||528,base=Math.max(S/w,S/h);if(PE.fresh){PE.z=1.6;const sc=base*PE.z;PE.x=(S-w*sc)/2;PE.y=-h*sc*.08;PE.fresh=false;$("peZoom").value=PE.z;}lay();};
  if(im.complete&&im.naturalWidth)init();else im.onload=init;
  $("peZoom").oninput=e=>{const S=box.clientWidth,cx=S/2-PE.x,cy=S/2-PE.y,old=PE.sc||1;PE.z=+e.target.value;lay();const k=PE.sc/old;PE.x=S/2-cx*k;PE.y=S/2-cy*k;lay();};
  box.onwheel=e=>{e.preventDefault();const z=Math.min(4,Math.max(1,PE.z*(e.deltaY<0?1.08:1/1.08)));$("peZoom").value=z;$("peZoom").oninput({target:{value:z}});};
  let d=null;box.onpointerdown=e=>{d={x:e.clientX,y:e.clientY,ox:PE.x,oy:PE.y};box.setPointerCapture(e.pointerId);};
  box.onpointermove=e=>{if(!d)return;PE.x=d.ox+e.clientX-d.x;PE.y=d.oy+e.clientY-d.y;lay();};box.onpointerup=box.onpointercancel=()=>{d=null;};}
async function saveCrop(){const box=$("peCrop"),im=$("peImg"),S=box.clientWidth,out=256,k=out/S,cv=document.createElement("canvas");cv.width=cv.height=out;const g=cv.getContext("2d");
  g.beginPath();g.arc(out/2,out/2,out/2,0,Math.PI*2);g.clip();g.drawImage(im,PE.x*k,PE.y*k,im.naturalWidth*PE.sc*k,im.naturalHeight*PE.sc*k);
  const p=loadProf();p.avatar=cv.toDataURL("image/webp",.86);p.src=PE.pick;saveProf(p);PE.step=null;renderPage(true);}
document.addEventListener("click",e=>{if(!e.target.closest("#page"))return;
  if(e.target.closest("#prBtnChangePass")){if(typeof promptChangePassword === "function") promptChangePassword();return;}
  if(e.target.closest("[data-prof-edit]")){PE.step="pick";PE.q="";renderProfEdit();return;}
  if(e.target.closest("[data-prof-name]")){
    const baseInp = document.getElementById("prDisplayName") || document.getElementById("prNameBase") || document.getElementById("prName");
    let newDisp = baseInp ? baseInp.value.trim().slice(0, 25) : "ผู้เล่น";
    if(!newDisp) newDisp = "ผู้เล่น";
    const p = loadProf();
    const currDisp = p.displayName || p.name || "ผู้เล่น";

    if(currDisp === newDisp){
      if(typeof zwToast === "function") zwToast("ℹ️ ชื่อนี้เป็นชื่อแสดงปัจจุบันของคุณอยู่แล้ว");
      return;
    }

    const res = tcSetDisplayName(newDisp);
    if(res && res.ok){
      if(typeof zwToast === "function") zwToast("✅ บันทึกและเปลี่ยนชื่อแสดงเป็น " + newDisp + " เรียบร้อย!");
      renderPage(true);
    } else {
      if(typeof zwToast === "function") zwToast("⚠️ " + ((res && res.err) || "ไม่สามารถเปลี่ยนชื่อได้"));
    }
    return;
  }
  if(e.target.closest("[data-prof-promo]")){const s=loadStats();if(s.pendPromo<1)return;s.pendPromo--;saveStats(s);showReward([grantPromo()],`รางวัลเลเวล ${Math.floor(s.level/10)*10}`);return;}
  const cl=e.target.closest("[data-pe-close]");if(cl&&(e.target===cl||cl.tagName==="BUTTON")){PE.step=null;renderProfEdit();return;}
  const pk=e.target.closest("[data-pe-pick]");if(pk){PE.pick=pk.dataset.pePick;PE.step="crop";PE.fresh=true;renderProfEdit();return;}
  if(e.target.closest("[data-pe-back]")){PE.step="pick";renderProfEdit();return;}
  if(e.target.closest("[data-pe-save]")){saveCrop();return;}
  if(e.target.closest("[data-pe-clear]")){const p=loadProf();delete p.avatar;delete p.src;saveProf(p);PE.step=null;renderPage(true);}});
document.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target&&(e.target.id==="prDisplayName"||e.target.id==="prName"||e.target.id==="prNameBase")){const b=document.querySelector("[data-prof-name]");if(b)b.click();}});

/* tribe (Symbol) icons — 32×32, ink on a light token */
const SYM_ICON={
"คน":`<circle cx="16" cy="9.5" r="5.5"/><path d="M5 29c0-7 4.6-11.5 11-11.5S27 22 27 29z"/>`,
"จอมเวทย์":`<path d="M17 1.5 7.5 21h17C21 15 18.5 8 17 1.5z"/><path d="M4 22.5c3-1.6 7.5-2.5 12-2.5s9 .9 12 2.5c-2.6 2-7 3-12 3s-9.4-1-12-3z"/><path d="m22.5 5 1 2.3 2.5.3-1.9 1.6.6 2.4-2.2-1.3-2.2 1.3.6-2.4-1.9-1.6 2.5-.3z"/><circle cx="25" cy="27.5" r="1.6"/><circle cx="7" cy="27" r="1.1"/>`,
"เทพ":`<path d="M16 1.5c1.2 2.6 1.8 4.6 1.8 6.6 2-1.4 3.6-1.9 5.2-1.6-.8 1.8-.8 3.6.1 5.5 1.3-.7 2.5-.9 3.9-.6L24.5 24h-17L5 11.4c1.4-.3 2.6-.1 3.9.6.9-1.9.9-3.7.1-5.5 1.6-.3 3.2.2 5.2 1.6 0-2 .6-4 1.8-6.6z"/><rect x="6.5" y="25.5" width="19" height="4" rx="1.2"/>`,
"สัตว์":`<ellipse cx="16" cy="21.5" rx="7" ry="6"/><ellipse cx="7" cy="13.5" rx="2.8" ry="3.6" transform="rotate(-20 7 13.5)"/><ellipse cx="12.4" cy="7.6" rx="2.8" ry="3.8"/><ellipse cx="19.6" cy="7.6" rx="2.8" ry="3.8"/><ellipse cx="25" cy="13.5" rx="2.8" ry="3.6" transform="rotate(20 25 13.5)"/>`,
"ต่างชาติ":`<path fill-rule="evenodd" d="M16 3a13 13 0 1 0 0 26 13 13 0 0 0 0-26zm-1.6 2.6c-2 2.4-3.1 5.4-3.3 8.9H5.7a10.4 10.4 0 0 1 8.7-8.9zm3.2 0a10.4 10.4 0 0 1 8.7 8.9h-5.4c-.2-3.5-1.3-6.5-3.3-8.9zM13.7 14.5c.2-3.3 1-5.9 2.3-7.8 1.3 1.9 2.1 4.5 2.3 7.8zm-8 3h5.4c.2 3.5 1.3 6.5 3.3 8.9a10.4 10.4 0 0 1-8.7-8.9zm8 0h4.6c-.2 3.3-1 5.9-2.3 7.8-1.3-1.9-2.1-4.5-2.3-7.8zm7.2 0h5.4a10.4 10.4 0 0 1-8.7 8.9c2-2.4 3.1-5.4 3.3-8.9z"/>`,
"หุ่นยนต์":`<rect x="15" y="1.5" width="2" height="5"/><circle cx="16" cy="2.5" r="2"/><path fill-rule="evenodd" d="M7 7h18a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3zm4.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm9 0a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM10 20v2h12v-2z"/><rect x="1" y="12" width="2.5" height="7" rx="1"/><rect x="28.5" y="12" width="2.5" height="7" rx="1"/><rect x="10" y="26" width="12" height="4" rx="1"/>`,
"นรก":`<path d="M16 30c-6.4 0-10.5-4.2-10.5-9.6 0-4.4 2.6-7 4.6-9.6.4 2.4 1.4 3.8 3 4.6C12.6 9.6 15 5.2 19.6 2c-.6 4.6 1.2 7.4 3.6 10 1.4 1.6 3.3 4.4 3.3 8.4C26.5 25.8 22.4 30 16 30z"/><path fill="#fff" d="M16 27.4c-2.8 0-4.6-1.8-4.6-4.3 0-2 1.1-3.3 2.2-4.6.3 1.3 1 2 1.9 2.4.1-2.4 1.2-4.4 3.2-6-.2 2.4.6 3.8 1.7 5 .7.9 1.3 1.9 1.3 3.4 0 2.4-2 4.1-5.7 4.1z" opacity=".9"/>`,
"รัททาทุย":`<circle cx="8" cy="9" r="5.5"/><circle cx="24" cy="9" r="5.5"/><path d="M16 8c6 0 10 4.6 10 10.4 0 5-4 9.6-10 11.1C10 28 6 23.4 6 18.4 6 12.6 10 8 16 8z"/><circle cx="12.3" cy="17" r="1.6" fill="#fff"/><circle cx="19.7" cy="17" r="1.6" fill="#fff"/><ellipse cx="16" cy="23" rx="2" ry="1.5" fill="#fff"/>`,
"แมลง":`<path d="M11.5 7.5 8 3.5M20.5 7.5 24 3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><ellipse cx="16" cy="9.5" rx="4.5" ry="3.5"/><path d="M16 12c5.5 0 8.5 4.4 8.5 9 0 4.8-3.6 8.5-8.5 8.5S7.5 25.8 7.5 21c0-4.6 3-9 8.5-9z"/><path d="M16 13v16" stroke="#fff" stroke-width="1.6"/><path d="M7.5 17 3 15M7.5 22H2.5M8.5 26.5 4 29M24.5 17l4.5-2M24.5 22h5M23.5 26.5 28 29" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>`,
"สัตว์วิเศษ":`<path d="M21.5 1.5 18.7 11l3.2.9z"/><path d="M18 9.5c-6 .2-11 3.8-12.2 9.6l-2.3 1.6c-.8.6-.8 1.7 0 2.3l3.4 2.4c.6 3.2 3.2 5.1 6.5 5.1h2.4v-5.6c3.6-.6 6.5-2.6 7.6-5.6l2.7-.2-2.5-2c-.6-3.2-2.5-5.8-5.6-7.6zm-1.4 6.2a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z"/><path d="m27 3 .8 1.8 1.9.3-1.4 1.3.4 1.9-1.7-1-1.7 1 .4-1.9-1.4-1.3 1.9-.3z"/>`,
"ปลา":`<path d="M26 16c1.6-2.4 3.2-3.6 5-4v8c-1.8-.4-3.4-1.6-5-4z"/><path d="M2.5 16c1.4-3.4 4-5.2 7-5.2 1.6 0 3 .6 4 1.5V19.7c-1 .9-2.4 1.5-4 1.5-3 0-5.6-1.8-7-5.2z"/><circle cx="7.2" cy="15" r="1.4" fill="#fff"/><path d="M12 16h15" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/><path d="M15.5 16c0-2.6 1-4.6 2.4-6M15.5 16c0 2.6 1 4.6 2.4 6M19.5 16c0-2.2.8-3.9 2-5.1M19.5 16c0 2.2.8 3.9 2 5.1M23.2 16c0-1.7.6-3 1.6-4M23.2 16c0 1.7.6 3 1.6 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>`,
"ผี":`<path d="M16 2.5c6.4 0 10.5 4.6 10.5 11V29l-3.5-2.6-3.5 2.6-3.5-2.6-3.5 2.6-3.5-2.6L5.5 29V13.5c0-6.4 4.1-11 10.5-11z"/><ellipse cx="12" cy="13" rx="2" ry="2.8" fill="#fff"/><ellipse cx="20" cy="13" rx="2" ry="2.8" fill="#fff"/><ellipse cx="16" cy="19.5" rx="2.2" ry="1.6" fill="#fff"/>`,
"ต้นไม้":`<path d="M16 1.5c4.6 0 8 3 8.3 7 3.2 1.1 5.2 3.9 5.2 7.2 0 4.4-3.6 7.8-8.2 7.8h-2.1v6.5h-6.4v-6.5h-2.1C6.1 23.5 2.5 20.1 2.5 15.7c0-3.3 2-6.1 5.2-7.2.3-4 3.7-7 8.3-7z"/><path d="M16 23v-6l-3-3M16 18.5l3.2-3.2" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
"ยักษ์":`<path d="M5 3.5 9.5 9h13L27 3.5l.5 8.5C29 14 29.5 16.6 29.5 19c0 6-6 10.5-13.5 10.5S2.5 25 2.5 19c0-2.4.5-5 2-7z"/><path fill="#fff" d="M8.5 15.5 14 17l-5 2.2zm15 0L18 17l5 2.2z"/><path fill="#fff" d="M9 22.5h14c-.9 2.6-3.6 4.2-7 4.2s-6.1-1.6-7-4.2z"/><path d="M10.5 22.5 12 25l1.5-2.5m5 0L20 25l1.5-2.5"/>`,
"เอเลี่ยน":`<path d="M16 6c3.6 0 6.4 2.6 6.9 6.1C27.6 13 31 15 31 17.6c0 3.4-6.7 6-15 6S1 21 1 17.6C1 15 4.4 13 9.1 12.1 9.6 8.6 12.4 6 16 6z"/><path fill="#fff" d="M11.4 12.6c.4-2.4 2.3-4 4.6-4s4.2 1.6 4.6 4c-1.4.3-3 .4-4.6.4s-3.2-.1-4.6-.4z" opacity=".85"/><circle cx="7" cy="18" r="1.3" fill="#fff"/><circle cx="12" cy="19.4" r="1.3" fill="#fff"/><circle cx="16" cy="19.8" r="1.3" fill="#fff"/><circle cx="20" cy="19.4" r="1.3" fill="#fff"/><circle cx="25" cy="18" r="1.3" fill="#fff"/><path d="m11 24.5-2.6 5M21 24.5l2.6 5M16 25v5.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".55"/>`,
"ทหาร":`<path d="M16 3C8.8 3 4 8.4 4 15v2.5h24V15C28 8.4 23.2 3 16 3z"/><rect x="1.5" y="17.5" width="29" height="4" rx="2"/><path d="M8 21.5v2.2c0 3.6 3.6 6.3 8 6.3s8-2.7 8-6.3v-2.2z" opacity=".55"/><path d="m16 7.2 1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z" fill="#fff"/>`,
"สิ่งก่อสร้าง":`<path d="M3 29V11h4V6h3v5h4V6h4v5h4V6h3v5h4v18h-9.5v-7a2.5 2.5 0 0 0-5 0v7z"/><rect x="7" y="15" width="3" height="4" fill="#fff"/><rect x="22" y="15" width="3" height="4" fill="#fff"/>`,
"ฤษี":`<circle cx="16" cy="8" r="4.5"/><path d="M11.5 6.5c0-3 2-5 4.5-5s4.5 2 4.5 5c-1.4-1-2.9-1.5-4.5-1.5s-3.1.5-4.5 1.5z"/><path d="M12.5 11.5c1 1.4 2 6.5 3.5 9 1.5-2.5 2.5-7.6 3.5-9 .5 4-.4 8.4-3.5 11-3.1-2.6-4-7-3.5-11z" opacity=".55"/><path d="M4 29c1-6 5.2-10 9-10.8l3 3.2 3-3.2c3.8.8 8 4.8 9 10.8z"/><circle cx="16" cy="25" r="1.5" fill="#fff"/>`,
"กะปอม":`<path d="M16 2.5c1.9 0 3.2 1.6 3.2 3.6 0 1.3-.5 2.3-1.3 3l.2 3 4.5-2.7 1.2 2.1-5.6 3.3.1 3.6 5.2 2.8-1.1 2.1-4.4-2.3c-.4 1.7-1.2 3-2.3 3.9-.5 2.1.1 3.8 1.9 4.9l-1.2 1.7c-2.8-1.6-3.8-4.3-3-7.1-1.1-1-1.8-2.3-2.1-3.8l-4.4 2.3-1.1-2.1 5.2-2.8.1-3.6-5.6-3.3 1.2-2.1 4.5 2.7.2-3c-.8-.7-1.3-1.7-1.3-3 0-2 1.3-3.6 3.2-3.6z"/><circle cx="14.6" cy="5.6" r=".9" fill="#fff"/><circle cx="17.4" cy="5.6" r=".9" fill="#fff"/>`,
"อินฟลู":`<path d="M2 12.2a20 20 0 0 1 28 0l-2.9 3a15.8 15.8 0 0 0-22.2 0z"/><path d="M7.2 17.6a12.6 12.6 0 0 1 17.6 0l-2.9 3a8.4 8.4 0 0 0-11.8 0z"/><path d="M12.4 23a5.2 5.2 0 0 1 7.2 0L16 26.8z"/>`,
"เปรต":`<path d="M9.2 30c-2.6-2.4-4.4-5.6-5-9.4l-.9-5.6c-.2-1.3.6-2.4 1.8-2.6 1.2-.2 2.2.6 2.5 1.8l.9 3.9V6.4c0-1.3 1-2.3 2.3-2.3s2.3 1 2.3 2.3V15h.6V3.8c0-1.3 1-2.3 2.3-2.3s2.3 1 2.3 2.3V15h.6V5.6c0-1.3 1-2.3 2.3-2.3s2.3 1 2.3 2.3V16h.6V9.6c0-1.3 1-2.3 2.3-2.3s2.3 1 2.3 2.3v9.2c0 4.6-1.6 8.4-4.4 11.2z"/>`
};
const SYM_FALLBACK=`<circle cx="16" cy="16" r="9"/>`;
/* v204: the official tribe pictures (from bottcg.com) — the drawn ones stay only for a tribe without a picture */
const SYM_IMG={"เทพ":"deity","ยักษ์":"giant","จอมเวทย์":"wizard","คน":"human","แมลง":"insect","สัตว์":"animal","รัททาทุย":"rattatuy","นรก":"hell","ผี":"ghost","ปลา":"fish","หุ่นยนต์":"robot","สิ่งก่อสร้าง":"construct","ต่างชาติ":"foreign","ต้นไม้":"tree","เปรต":"pret","ฤษี":"rishi","เอเลี่ยน":"alien","กะปอม":"kapom","สัตว์วิเศษ":"beast","ทหาร":"soldier","ไซเบอร์":"cyber","อินฟลู":"cyber"};
const symIcon=(s,cls)=>SYM_IMG[s]?`<img class="${cls||"sym-ic"} sym-img" src="img/sym/${SYM_IMG[s]}.png" alt="" draggable="false" loading="lazy">`:`<svg class="${cls||"sym-ic"}" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">${SYM_ICON[s]||SYM_FALLBACK}</svg>`;
/* {symbol นรก} in a card text shows the tribe picture (the name stays for screen readers and copying) */
const symTx=h=>String(h).replace(/\{\s*symbol\s*:?\s*([^}<]+?)\s*\}/gi,(m,n)=>SYM_IMG[n]?`<img class="sym-tx" src="img/sym/${SYM_IMG[n]}.png" alt="${n}" title="${n}" draggable="false">`:`เผ่า${n}`);
{const _ab=abilityBlocks;abilityBlocks=function(c){const out=_ab(c);for(const b of out)if(b){for(const k of Object.keys(b))if(typeof b[k]==="string"&&b[k].includes("{"))b[k]=symTx(b[k]);}return out;};}

/* ================= v153: BT11 abilities =================
   Written on the BT03–BT10 systems (XC hooks, XM Magic, XR React, XMOD worn Magic, XL LIFE, ABILS สั่งใช้).
   Groups: ไอ้นัท / อัศวินตลิ่งชัน · มือปืนนคร + อาวุธนคร + นครทิเนนทอล · หน่วยรบ XVI · ไวรัส · สมาชม · เครื่องใช้ไฟฟ้า / เบเซอร์ ·
   ไซอิ๋ว (พระถังซัมจั๋ง ซุนหงอคง ตือโป๊ยก่าย ซัวเจ๋ง พระไตรปิฎก) · and single cards. */
X_SETS.add("BT11");
Object.assign(X_NAMES,{"BT11-028":["สมาชม"],"BT11-029":["สมาชม"],"BT11-030":["สมาชม"],"BT11-031":["สมาชม"],"BT11-033":["เลอร์ติ๊ก เด็กไม่ชอบแดรคคูลา"]});
Object.assign(X_SYMS,{"BT11-009":["หุ่นยนต์"]});
const b11Nut=i=>hasName(i,"ไอ้นัท"),b11Sir=i=>hasName(i,"เซอร์นัท"),b11Knight=i=>hasName(i,"อัศวินตลิ่งชัน");
const b11Gun=i=>hasName(i,"มือปืนนคร"),b11Wpn=i=>hasName(i,"อาวุธนคร"),b11Tinen=p=>(G.players[p].cons||[]).some(k=>k.print==="BT11-072");
const b11XVI=i=>hasName(i,"หน่วยรบ XVI"),b11Virus=i=>hasName(i,"ไวรัส"),b11Sama=i=>hasName(i,"สมาชม"),b11Appl=i=>hasName(i,"เครื่องใช้ไฟฟ้า");
const b11Tang=i=>hasName(i,"พระถังซัมจั๋ง"),b11Wu=i=>hasName(i,"ซุนหงอคง"),b11Pig=i=>hasName(i,"ตือโป๊ยก่าย"),b11Sand=i=>hasName(i,"ซัวเจ๋ง");
const b11West=i=>b11Tang(i)||b11Wu(i)||b11Pig(i)||b11Sand(i);
const b11NotOnly=i=>C(i).ex!=="Only #1";
const b11Dark=p=>(G.players[p].dark=G.players[p].dark||[]);
const b11SamaN=p=>G.players[p].field.filter(b11Sama).length;
const b11Main=p=>G.active===p&&G.phase==="main";
/* v193: by the rule book a สั่งใช้ with no timing on the card is used only in our Main Phase */
const b11MyTurn=p=>G.active===p&&G.phase==="main";
/* wear an Avatar card from a zone on u (it rides along as a worn card, like the โอตะ of BT07) */
function b11Wear(u,card){u.mods.push({uid:card.uid,print:card.print});render();}
function b11FromHell(p,c){const P=G.players[p],k=P.hell.indexOf(c);if(k<0)return null;P.hell.splice(k,1);return {uid:c.uid,print:c.print};}
function b11FromDark(p,c){const D=b11Dark(p),k=D.indexOf(c);if(k<0)return null;D.splice(k,1);return {uid:c.uid,print:c.print};}
function b11Banish(p,c,from){const x=from==="hell"?b11FromHell(p,c):from==="hand"?(takeFromHand(p,c.uid),{uid:c.uid,print:c.print}):null;if(!x)return false;b11Dark(p).push(x);log(`${C(x).name} ถูกเนรเทศ`,"sys");return true;}
const b11Once=(o,k)=>once(o,"b11"+k),b11Used=(o,k)=>usedNow(o,"b11"+k);
/* only one copy on the Avatar Zone */
const B11_ONE=new Set(["BT11-004","BT11-028","BT11-029","BT11-030","BT11-031","BT11-040","BT11-041"]);
{const _w=xSumWhy;xSumWhy=function(p,inst){if(B11_ONE.has(inst.print)&&G.players[p].field.some(u=>u.print===inst.print))return `ควบคุม ${C(inst).name} ได้ทีละ 1 ใบ`;return _w.apply(this,arguments);};}
{const _s=summonFree;summonFree=async function(p,inst){if(inst&&B11_ONE.has(inst.print)&&G.players[p].field.some(u=>u.print===inst.print)){log(`ควบคุม ${C(inst).name} ได้ทีละ 1 ใบ`,"sys");return false;}return _s.apply(this,arguments);};}

/* ---------------- ไอ้นัท · อัศวินตลิ่งชัน ---------------- */
abX({print:"BT11-002",label:"สั่งใช้: สวมใส่ ไอ้นัท จากนรก",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"002")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hell.some(i=>xAv(i)&&b11Nut(i)&&i.print!=="BT11-002")?"ไม่มี ไอ้นัท ใบอื่นในนรก":null,
  run:async(p,u)=>{const c=await pickFrom(p,G.players[p].hell.filter(i=>xAv(i)&&b11Nut(i)&&i.print!=="BT11-002"),"ไอ้นัท คนข้ามเวลา: เลือก ไอ้นัท ในนรก",{cancellable:true});if(!c)return false;b11Once(u,"002");const x=b11FromHell(p,c);if(x)b11Wear(u,x);log(`${nm(u)} สวมใส่ ${C(c).name}`,xcls(p));return true;}});
/* v192: a เซอร์นัท wearing ไอ้นัท คนข้ามเวลา has its สั่งใช้ too (the card says it gets the abilities of the ไอ้นัท it wears) */
{const a2=ABILS.find(a=>a.print==="BT11-002");ABILS.push({mod:"BT11-002",zone:"field",label:"สั่งใช้ (ไอ้นัท คนข้ามเวลา): สวมใส่ ไอ้นัท จากนรก",why:(p,u)=>!b11Sir(u)?"ได้รับเฉพาะ เซอร์นัท ที่สวมใส่อยู่":noAbil(u)?"ความสามารถถูกยกเลิก":a2.why(p,u),run:a2.run,bot:()=>true});}
/* เซอร์นัท: wears ไอ้นัท, +1 per worn card, gets the worn ไอ้นัท abilities (the attack draw of คนบ้าจั่ว), and can cancel an enemy ability */
XC["BT11-003"]={inc:async(p,u)=>{const pool=G.players[p].hell.filter(i=>xAv(i)&&b11Nut(i));const c=await pickFrom(p,pool,"จุติ เซอร์นัท: เลือก ไอ้นัท ในนรกมาสวมใส่",{min:0});if(c){const x=b11FromHell(p,c);if(x)b11Wear(u,x);}},
  pow:u=>[["การ์ดที่สวมใส่",u.mods.length]],
  atk:async(p,a)=>{if(a.mods.some(m=>m.print==="BT10-008")&&once(a,"nut8s"))await drawCards(p,1,"เซอร์นัท (ไอ้นัท คนบ้าจั่ว)");}};
const b11SirOK=p=>G.players[p].field.length>0&&G.players[p].field.every(u=>b11Knight(u)||b11Sir(u)||b11Nut(u));
async function b11SirCancel(p,card,kind){const o=opp(p),O=G.players[o];
  for(const s of O.field.filter(x=>x.print==="BT11-003"&&!noAbil(x)&&x.mods.length>=2)){if(!b11SirOK(o)||b11Used(s,"003")||G.over)continue;
    if(!(await xYes(o,s,`เซอร์นัท: ${PN(p)}ใช้ ${C(card).name} (${kind})`,"เนรเทศการ์ดที่สวมใส่ 2 ใบ เพื่อยกเลิกไหม?",()=>keepValue(card,p)>=3)))continue;
    const pk=s.mods.length===2?s.mods.slice():await pickFrom(o,s.mods.slice(),"เซอร์นัท: เลือกการ์ดที่สวมใส่ 2 ใบเพื่อเนรเทศ",{min:2,max:2});if(!pk||pk.length<2)continue;
    b11Once(s,"003");for(const m of pk){s.mods=s.mods.filter(x=>x!==m);b11Dark(o).push({uid:m.uid,print:m.print});}render();if(await kwAbilWindow(o,s,"สั่งใช้")){log(`เซอร์นัท ถูกตอบโต้ — ยกเลิก ${C(card).name} ไม่สำเร็จ`,"sys");render();return false;}log(`เซอร์นัท: ยกเลิก ${C(card).name}`,xcls(o));render();return true;}
  return false;}
{const _w=xAbilWindow;xAbilWindow=async function(p,card,kind){if(await _w.apply(this,arguments))return true;if(await b11SirCancel(p,card,kind)){log(`ความสามารถของ ${C(card).name} ถูกยกเลิก`,"sys");return true;}return false;};}
{const _m=xMagicCancel;xMagicCancel=async function(p,inst){if(await _m.apply(this,arguments))return true;return await b11SirCancel(p,inst,"Magic");};}
/* v224: ไอ้นัท / เซอร์นัท in our Magic Zone count too (they are on our side of the table) */
XC["BT11-018"]={atk:async(p,a)=>{const n=[...G.players[p].field,...G.players[p].field.flatMap(x=>x.mods||[]),...mzOf(p)].filter(x=>xAv(x)&&(b11Nut(x)||b11Sir(x))).length;if(n)await xBuff(a,n,"ชาช่า");}};
/* มีมมิ: from Hell onto ไอ้นัท / เซอร์นัท (a Modification use); the foe of its wearer turns purple in the fight */
ABILS.push({print:"BT11-019",zone:"hell",label:"สั่งใช้ มีมมิ (จากนรก): สวมใส่ให้ ไอ้นัท/เซอร์นัท",why:p=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":G.players[p].used.Modification?"ใช้ Modification Magic ไปแล้วในเทิร์นนี้":!G.players[p].field.some(u=>b11Nut(u)||b11Sir(u))?"ต้องมี ไอ้นัท หรือ เซอร์นัท บน Avatar Zone":null,
  run:async(p,c)=>{const t=await pickOwn(p,u=>b11Nut(u)||b11Sir(u),"มีมมิ: เลือก Avatar ที่จะสวมใส่",{kind:"equip",cancellable:true});if(!t)return false;const x=b11FromHell(p,c);if(!x)return false;G.players[p].used.Modification=true;b11Wear(t,x);log(`${nm(t)} สวมใส่ มีมมิ`,xcls(p));return true;},bot:()=>true});
XMOD["BT11-019"]={fight:async(own,u,foe)=>{foe.b11Purple=G.turnNo;}};
/* v192: the foe is purple from the start of the fight, so "+3 against a purple Avatar" (เซอร์นัท ดาบแห่งแสงอรุณ) sees it */
{const _f=xFight;xFight=async function(a,p,t,o){for(const [u,f] of [[a,t],[t,a]])if(u&&f&&(u.mods||[]).some(m=>m.print==="BT11-019"))f.b11Purple=G.turnNo;return _f.apply(this,arguments);};}
{const _c=colorsOf;colorsOf=function(i){const r=_c.apply(this,arguments);if(i&&i.b11Purple===(G&&G.turnNo)&&G.xfight&&!r.includes("ม่วง"))return [...r,"ม่วง"];return r;};}
PAY_ONLY["BT11-019"]=t=>xAv(t)&&(b11Nut(t)||b11Sir(t)||b11Knight(t));
XC["BT11-033"]={inc:async p=>{await scoutX(p,5,{title:"จุติ เลอร์ติ๊ก",filter:i=>xAv(i)&&(b11Nut(i)||b11Sir(i)||b11Knight(i)),rest:"shuffle"});}};
XM["BT11-057"]={why:p=>!G.players[p].field.some(u=>b11Nut(u)||b11Sir(u))?"ต้องมี ไอ้นัท หรือ เซอร์นัท บน Avatar Zone":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  pre:async p=>{const t=await pickOwn(p,u=>b11Nut(u)||b11Sir(u),"สู่โลกอันเปล่งประกาย!: เลือก ไอ้นัท/เซอร์นัท",{cancellable:true});return t?{t}:null;},
  run:async(p,i,c)=>{const lim=costOf(c.t);await summonPick(p,"hell",x=>b11Knight(x)&&(C(x).cost||0)<=lim,"สู่โลกอันเปล่งประกาย!");
    const P=G.players[p];if(P.field.some(u=>hasName(u,"ชาช่า")||hasName(u,"มีมมิ")||u.mods.some(m=>hasName(m,"มีมมิ"))))await drawCards(p,1,"สู่โลกอันเปล่งประกาย!");},bot:p=>G.players[p].hell.some(b11Knight)};
/* ดาบแห่งแสงอรุณ & นัทคาลิเบอร์ */
XMOD["BT11-064"]={allow:u=>b11Nut(u)||b11Sir(u)};
X_POW.push((u,owner)=>{if(b11Knight(u)&&G.players[owner].field.some(x=>x!==u&&b11Sir(x)&&!noAbil(x)&&x.mods.some(m=>m.print==="BT11-064")))return ["นัทคาลิเบอร์",1];return null;});
ABILS.push({mod:"BT11-064",zone:"field",label:"สั่งใช้ นัทคาลิเบอร์: เซ่นไหว้ไอ้นัท ทิ้ง 1 ใบ อัญเชิญ เซอร์นัท",why:(p,u)=>!b11Main(p)?"ใช้ได้ใน Main Phase ของเรา":!b11Nut(u)?"ใช้ได้เมื่อผู้สวมใส่คือ ไอ้นัท":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!G.players[p].deck.some(b11Sir)?"ไม่มี เซอร์นัท ใน Deck":null,
  run:async(p,u)=>{if(!(await discardN(p,1,"นัทคาลิเบอร์: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;if(findUnit(u.uid))sacrifice(p,u);render();await summonPick(p,"deck",b11Sir,"นัทคาลิเบอร์",{inc:true});return true;},bot:()=>true});

/* ---------------- มือปืนนคร · อาวุธนคร · นครทิเนนทอล ---------------- */
for(const k of ["BT11-065","BT11-066","BT11-067"])XMOD[k]={allow:u=>b11Gun(u)&&!u.mods.some(m=>C(m).name===CARDS[k].name)};
XMOD["BT11-065"].atk=async(p,a)=>{a.buffs.push({v:1,src:"ปืนพกงูเห่า",fight:true});render();};
XMOD["BT11-065"].fight=async(own,u,foe)=>{foe.b11NoLast=G.turnNo;};
XMOD["BT11-066"].atk=async(p,a)=>{a.buffs.push({v:2,src:"ลูกซองจุ้ย",fight:true});render();};
XMOD["BT11-066"].kill=async(own,u,foe,fown)=>{if(!G.over)await damageLife(fown,"ลูกซองจุ้ย");};
XMOD["BT11-067"].atk=async(p,a,ev)=>{ev.noReact=true;G.players[opp(p)].b11NoReact=G.turnNo;log("ดินสอ 5H: อีกฝ่ายใช้ React ไม่ได้ในการต่อสู้นี้","sys");};
{const _r=reactOptions;reactOptions=function(p,ev){const P=G.players[p];if(P&&P.b11NoReact===G.turnNo&&G.xfight!==undefined&&(ev.kind==="fight"||ev.kind==="attack"))return [];return _r.apply(this,arguments);};}
{const _a=xAfterFight;xAfterFight=async function(){const r=await _a.apply(this,arguments);for(const Q of G.players)if(Q.b11NoReact===G.turnNo)Q.b11NoReact=null;return r;};}
{const _q=xQueueLast;xQueueLast=function(u,p){if(u&&u.b11NoLast===G.turnNo){log(`${nm(u)}: คำสั่งเสียไม่ทำงาน (ปืนพกงูเห่า)`,"sys");return;}return _q.apply(this,arguments);};}
XC["BT11-004"]={afterFight:async(p,u,foe,fown,att)=>{if(!att||!b11Tinen(p)||b11Used(u,"004"))return;const worn=u.mods.filter(b11Wpn);const D=b11Dark(p);if(!worn.length||!D.some(b11Wpn))return;
  if(!(await xYes(p,u,"มือปืนนคร บ่าวจุ้ย","เนรเทศอาวุธนครที่สวมอยู่ แล้วสลับเป็นอาวุธนครอีกชื่อจากมิติมืด เพื่อกลับมาตื่นไหม?",()=>true)))return;
  const m=worn.length===1?worn[0]:await pickFrom(p,worn,"บ่าวจุ้ย: เลือกอาวุธที่จะเนรเทศ");if(!m)return;const pool=D.filter(x=>b11Wpn(x)&&C(x).name!==C(m).name&&!u.mods.some(y=>y!==m&&C(y).name===C(x).name));if(!pool.length)return;
  const n=await pickFrom(p,pool,"บ่าวจุ้ย: เลือกอาวุธนครจากมิติมืด");if(!n)return;b11Once(u,"004");u.mods=u.mods.filter(x=>x!==m);D.push({uid:m.uid,print:m.print});const x=b11FromDark(p,n);if(x)u.mods.push(x);u.tapped=false;log("บ่าวจุ้ย เปลี่ยนอาวุธ แล้วกลับมาตื่น",xcls(p));render();}};
XC["BT11-005"]={inc:async p=>{if(!b11Tinen(p))return;const P=G.players[p],pool=P.deck.filter(i=>b11Wpn(i)&&C(i).subtype==="Modification");const c=await pickFrom(p,pool,"จุติ ชานน: เลือกอาวุธนครจาก Deck ไปมิติมืด",{min:1});if(c){P.deck.splice(P.deck.indexOf(c),1);b11Dark(p).push({uid:c.uid,print:c.print});log(`${C(c).name} ไปมิติมืด`,xcls(p));}shuffle(P.deck);render();}};
XC["BT11-006"]={inc:async p=>{const P=G.players[p],c=P.deck.find(i=>i.print==="BT11-072")||P.hell.find(i=>i.print==="BT11-072");if(!c||!canPlaceCons(p,c)){if(P.deck.some(i=>i.print==="BT11-072"))shuffle(P.deck);return;}await placeConstruct(p,c,P.deck.includes(c)?"deck":"hell");shuffle(P.deck);render();}};
abX({print:"BT11-006",label:"สั่งใช้: เนรเทศอาวุธนครจากมือ จั่ว 2 ใบ",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"006")?"ใช้ไปแล้วในเทิร์นนี้":!b11Tinen(p)?"ต้องมี นครทิเนนทอล บน Construct Zone":!G.players[p].hand.some(b11Wpn)?"ไม่มีอาวุธนครบนมือ":null,
  run:async(p,u)=>{const c=await pickFrom(p,G.players[p].hand.filter(b11Wpn),"นายหัว: เลือกอาวุธนครบนมือ",{cancellable:true});if(!c)return false;b11Once(u,"006");b11Banish(p,c,"hand");await drawCards(p,2,"มือปืนนคร นายหัว");return true;}});
XC["BT11-072"]={};
ABILS.push({print:"BT11-072",zone:"cons",label:"สั่งใช้ นครทิเนนทอล: สอดแนม 5 เนรเทศอาวุธนคร",why:p=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(G.players[p],"072a")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].deck.length?"Deck หมด":null,
  run:async(p)=>{b11Once(G.players[p],"072a");const P=G.players[p];await scoutX(p,5,{title:"นครทิเนนทอล",filter:i=>b11Wpn(i)&&C(i).subtype==="Modification",rest:"shuffle",dest:c=>{P.deck.splice(P.deck.indexOf(c),1);b11Dark(p).push({uid:c.uid,print:c.print});return "dark";}});return true;},bot:()=>true});
ABILS.push({print:"BT11-072",zone:"cons",label:"สั่งใช้ นครทิเนนทอล: สวมอาวุธนครจากมิติมืด POWER +2",why:p=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(G.players[p],"072b")?"ใช้ไปแล้วในเทิร์นนี้":G.players[p].used.Modification?"ใช้ Modification Magic ไปแล้วในเทิร์นนี้":!b11Dark(p).some(b11Wpn)?"ไม่มีอาวุธนครในมิติมืด":!G.players[p].field.some(b11Gun)?"ต้องมี มือปืนนคร บน Avatar Zone":null,
  run:async(p)=>{const w=await pickFrom(p,b11Dark(p).filter(b11Wpn),"นครทิเนนทอล: เลือกอาวุธนครจากมิติมืด",{cancellable:true});if(!w)return false;const t=await pickOwn(p,u=>b11Gun(u)&&xModAllowed(w,u),"นครทิเนนทอล: เลือก มือปืนนคร ที่จะสวมใส่",{kind:"equip",cancellable:true});if(!t)return false;
    b11Once(G.players[p],"072b");G.players[p].used.Modification=true;const x=b11FromDark(p,w);if(x)t.mods.push({uid:x.uid,print:x.print,own:p});log(`${nm(t)} สวมใส่ ${C(w).name}`,xcls(p));await xBuff(t,2,"นครทิเนนทอล");return true;},bot:()=>true});
{const _s=xConsSave;xConsSave=async function(k,owner,byEffect){if(byEffect&&k.print==="BT11-072"){log("นครทิเนนทอล ถูกทำลายได้จากการถูกโจมตีเท่านั้น","sys");return true;}
  if(byEffect&&G.players[owner].field.some(u=>u.print==="BT11-044"&&!noAbil(u))){log(`${C(k).name} ไม่ถูกทำลายจากความสามารถการ์ด (มาดามทาบิ)`,"sys");return true;}return _s.apply(this,arguments);};}

/* ---------------- หน่วยรบ XVI ---------------- */
const b11XviAura=(u,owner,x)=>b11XVI(u)?1:0;
for(const k of ["BT11-014","BT11-015","BT11-017"])XC[k]=Object.assign(XC[k]||{},{aura:b11XviAura,pow:u=>[["หน่วยรบ XVI",1]]});
XC["BT11-014"].inc=async p=>{await scoutX(p,3,{title:"จุติ มิเรีย",filter:i=>b11NotOnly(i)&&((xAv(i)&&b11XVI(i))||(C(i).type==="Magic"&&hasSym(i,"ทหาร")))});};
XC["BT11-015"].inc=async p=>{await hellToHand(p,i=>C(i).type==="Magic"&&hasSym(i,"ทหาร"),"จุติ ฮินะ",{optional:true});};
XC["BT11-017"].atk=async p=>{await scoutX(p,3,{title:"เอริ หน่วยรบ XVI โจมตี",filter:i=>xAv(i)&&b11XVI(i)&&b11NotOnly(i),dest:"field",rest:"hell"});};
XC["BT11-016"]={give:(u,p,k)=>k==="โล่มนุษย์"&&G.active!==p&&b11XVI(u),kw:(u,p,k)=>k==="โล่มนุษย์"&&G.active!==p};
abX({print:"BT11-016",label:"สั่งใช้: สอดแนม 3 อัญเชิญ จุติ หน่วยรบ XVI",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"016")?"ใช้ไปแล้วในเทิร์นนี้":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  run:async(p,u)=>{b11Once(u,"016");await scoutX(p,3,{title:"คาร์ร่า",filter:i=>xAv(i)&&b11XVI(i)&&b11NotOnly(i),dest:"field",inc:true,rest:"hell"});return true;}});
XM["BT11-052"]={why:p=>!fieldRoom(p)?"Avatar Zone เต็ม":null,run:async p=>{await scoutX(p,3,{title:"โอเปอเรชั่น : สเกาท์",filter:i=>xAv(i)&&b11XVI(i),dest:"field",inc:true});},bot:()=>true};
XM["BT11-053"]={why:p=>G.players[p].field.filter(u=>b11XVI(u)&&!u.tapped).length<2?"ต้องมี หน่วยรบ XVI ที่ตื่นอยู่ 2 ใบ":!G.players[opp(p)].field.length?"ฝ่ายตรงข้ามไม่มี Avatar":null,
  pre:async p=>{const cs=G.players[p].field.filter(u=>b11XVI(u)&&!u.tapped);const pk=cs.length===2?cs:await pickFrom(p,cs,"โอเปอเรชั่น : รอยัล: เลือก หน่วยรบ XVI 2 ใบที่จะเปลี่ยนเป็นนอน",{min:2,max:2,cancellable:true});return pk&&pk.length===2?{pk}:null;},
  run:async(p,i,c)=>{for(const u of c.pk)if(findUnit(u.uid))u.tapped=true;render();const t=await pickOpp(p,null,"โอเปอเรชั่น : รอยัล: เลือก Avatar ฝ่ายตรงข้ามที่จะทำลาย");if(t)await xKill([t.uid],"โอเปอเรชั่น : รอยัล");},bot:()=>true};
XC["BT11-071"]={allyAtk:null};
X_POW.push(()=>null);
{const _x=xAtk;xAtk=async function(p,a,ev){await _x.apply(this,arguments);if(G.over)return;
  if(b11XVI(a)&&G.lands.some(l=>l.print==="BT11-071")){a.buffs.push({v:1,src:"โรงเรียนฝึกหน่วยรบ",fight:true});render();}
  if(a.b11Feed===G.turnNo&&findUnit(a.uid)){log(`${nm(a)} โจมตี — ${PN(opp(p))}จั่ว 1 ใบ (ให้ข้าวฉันถ้าคุณเป็นคนดี)`,"sys");await drawCards(opp(p),1,"ให้ข้าวฉันถ้าคุณเป็นคนดี");}
  if((a.b11Feather===G.turnNo||a.b11FeatherOn)&&!noAbil(a)){const t=ev.target!=="life"&&findUnit(ev.target);if(t&&power(t.u,t.p)-power(a,p)>=3)await xBuff(a,5,"เบเซอร์ โหมด เฟเธอร์");}};}
ABILS.push({print:"BT11-071",zone:"land",label:"สั่งใช้ โรงเรียนฝึกหน่วยรบ: ทิ้ง 1 ใบ หน่วยรบ XVI จากนรกไปใต้ Deck",why:(p,l)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(l,"071")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!G.players[p].hell.some(b11XVI)?"ไม่มี หน่วยรบ XVI ในนรก":null,
  run:async(p,l)=>{if(!(await discardN(p,1,"โรงเรียนฝึกหน่วยรบ: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;b11Once(l,"071");const c=await pickFrom(p,G.players[p].hell.filter(b11XVI),"เลือก หน่วยรบ XVI กลับใต้ Deck");if(c)fromHellTo(p,c,"bottom");render();return true;},bot:p=>G.players[p].hand.some(i=>keepValue(i,p)<1.5)});

/* ---------------- ไวรัส ---------------- */
/* both players mill n; returns the number of Avatars among everything milled */
async function b11MillBoth(p,n,src){const a=await mill(p,n,src);if(G.over)return 0;const b=await mill(opp(p),n,src);return [...a,...b].filter(xAv).length;}
const b11VirusMilled=async(p,h,src)=>{if(!src||!CARDS[src]||!b11Virus(CARDS[src]))return false;const P=G.players[p],k=P.hell.indexOf(h);if(k<0)return false;P.hell.splice(k,1);b11Dark(p).push({uid:h.uid,print:h.print});log(`${C(h).name} ถูกธรณีสูบโดยไวรัส — เนรเทศ`,"sys");return true;};
const b11DarkVirus=p=>b11Dark(p==null?0:p).filter(i=>xAv(i)&&b11Virus(i)).length;
function b11DarkSummonAbil(print,name){ABILS.push({print,zone:"dark",label:`สั่งใช้ ${name} (จากมิติมืด): ทิ้ง 2 ใบ อัญเชิญ`,why:p=>!b11Main(p)?"ใช้ได้ใน Main Phase ของเรา":b11DarkVirus(p)<5?"ในมิติมืดต้องมี Avatar ไวรัส 5 ใบขึ้นไป":G.players[p].hand.length<2?"ต้องมีการ์ดบนมือ 2 ใบ":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  run:async(p,x)=>{if(!(await discardN(p,2,`${name}: ทิ้ง 2 ใบ`,null,{cancellable:true})))return false;return await summonFree(p,x,"dark");},bot:p=>G.players[p].hand.length>=4});}
XC["BT11-020"]={milled:b11VirusMilled,last:async p=>{const n=await b11MillBoth(p,2,"BT11-020");if(n<3||G.over)return;const names=new Set();
  for(let k=0;k<2&&fieldRoom(p)&&!G.over;k++){const pool=b11Dark(p).filter(i=>xAv(i)&&b11Virus(i)&&!names.has(C(i).name));const c=await pickFrom(p,pool,"บลาสเตอร์: เลือก ไวรัส จากมิติมืดลงสนาม",{min:0});if(!c)break;names.add(C(c).name);await summonFree(p,c,"dark");}}};
b11DarkSummonAbil("BT11-020","บลาสเตอร์");
XC["BT11-021"]={milled:b11VirusMilled,summoned:async p=>{const n=await b11MillBoth(p,3,"BT11-021");if(n<4||G.over)return;const t=await pickOpp(p,null,"โทรจัน: เลือก Avatar ฝ่ายตรงข้าม POWER -2",{cancellable:true});if(t)await xDebuff(t,2,"โทรจัน",p);
  const v=await pickOwn(p,b11Virus,"โทรจัน: เลือก ไวรัส ฝ่ายเรา POWER +2",{cancellable:true});if(v)await xBuff(v,2,"โทรจัน");}};
b11DarkSummonAbil("BT11-021","โทรจัน");
XC["BT11-022"]={milled:b11VirusMilled,atk:async(p,a)=>{if(!b11Once(a,"022"))return;const n=await b11MillBoth(p,3,"BT11-022");if(n<4||G.over)return;const t=await pickOpp(p,null,"ครีปเปอร์: เลือก Avatar ฝ่ายตรงข้ามที่จะเสียความสามารถ และ POWER ตั้งต้นเป็น 0",{cancellable:true});if(!t)return;
  t.noAbilUntil=G.turnNo;const f=findUnit(t.uid);const b=xBase(t,f.p)!=null?xBase(t,f.p):(C(t).power||0);t.buffs.push({v:-b,src:"ครีปเปอร์ (POWER ตั้งต้น 0)"});log(`${nm(t)} เสียความสามารถ และ POWER ตั้งต้นเป็น 0 จนจบเทิร์น`,xcls(p));render();}};
b11DarkSummonAbil("BT11-022","ครีปเปอร์");
XM["BT11-059"]={why:p=>G.players[p].hell.filter(i=>xAv(i)&&b11Virus(i)&&b11NotOnly(i)).length<2?"ต้องมี ไวรัส ในนรก 2 ใบ":null,
  run:async p=>{const P=G.players[p],pool=P.hell.filter(i=>xAv(i)&&b11Virus(i)&&b11NotOnly(i));const pk=pool.length===2?pool:await pickFrom(p,pool,"อินสตอล บึ้มทั้งไดรฟ์: เลือก ไวรัส ในนรก 2 ใบเพื่อเนรเทศ",{min:2,max:2});for(const c of pk||[])b11Banish(p,c,"hell");render();
    if(b11DarkVirus(p)>=5&&fieldRoom(p)){const c=await pickFrom(p,b11Dark(p).filter(i=>xAv(i)&&b11Virus(i)),"อินสตอล: เลือก ไวรัส จากมิติมืดลงสนาม",{min:0});if(c)await summonFree(p,c,"dark");}},bot:()=>true};
XR["BT11-060"]={when:(p,ev)=>ev.kind==="attack"&&ev.by!==p&&G.players[p].hell.some(i=>xAv(i)&&b11Virus(i)&&b11NotOnly(i))&&!!ev.attacker&&!!findUnit(ev.attacker.uid),
  run:async(p,i,ev)=>{const c=await pickFrom(p,G.players[p].hell.filter(x=>xAv(x)&&b11Virus(x)&&b11NotOnly(x)),"ไฮแจ็ค: เลือก ไวรัส ในนรกเพื่อเนรเทศ");if(c)b11Banish(p,c,"hell");const a=ev.attacker,f=findUnit(a.uid);if(!f)return;
    const b=xBase(a,f.p)!=null?xBase(a,f.p):(C(a).power||0);a.buffs.push({v:-b,src:"ไฮแจ็ค ไฮรีเทิร์น",fight:true});log(`${nm(a)} POWER ตั้งต้นเป็น 0 จนจบการต่อสู้`,xcls(p));render();},bot:(p,ev)=>!!ev.attacker&&power(ev.attacker)>=3};
ABILS.push({print:"BT11-069",zone:"land",label:"สั่งใช้ มัลแวร์โซน: เนรเทศไวรัสจากนรก อีกฝ่ายธรณีสูบ 1",why:(p,l)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(l,"069")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hell.some(i=>xAv(i)&&b11Virus(i)&&b11NotOnly(i))?"ไม่มี ไวรัส ในนรก":null,
  run:async(p,l)=>{const c=await pickFrom(p,G.players[p].hell.filter(i=>xAv(i)&&b11Virus(i)&&b11NotOnly(i)),"มัลแวร์โซน: เลือก ไวรัส ในนรกเพื่อเนรเทศ",{cancellable:true});if(!c)return false;b11Once(l,"069");b11Banish(p,c,"hell");await mill(opp(p),1,"BT11-069");return true;},bot:()=>true});

/* ---------------- สมาชม ---------------- */
XC["BT11-028"]={inc:async p=>{await summonPick(p,"deck",i=>b11Sama(i)&&i.print!=="BT11-028","จุติ YaiMakMak",{optional:true});}};
abX({print:"BT11-028",label:"สั่งใช้: ทำลาย Avatar Cost ≤4 ตามจำนวน สมาชม",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"028")?"ใช้ไปแล้วในเทิร์นนี้":b11SamaN(p)<2?"ต้องมี สมาชม บน Avatar Zone 2 ใบขึ้นไป":null,
  run:async(p,u)=>{b11Once(u,"028");let n=G.players[p].field.filter(x=>x!==u&&b11Sama(x)).length,lim=4;while(n-->0&&lim>=0&&!G.over){const t=await pickOpp(p,x=>costOf(x)<=lim,`YaiMakMak: เลือก Avatar Cost ${lim} หรือต่ำกว่า`,{cancellable:true});if(!t)break;await xKill([t.uid],"YaiMakMak");lim--;}return true;},bot:p=>G.players[opp(p)].field.some(x=>costOf(x)<=4)});
abX({print:"BT11-029",label:"สั่งใช้: ทิ้ง 1 ใบ ยืม Avatar จากนรกฝ่ายตรงข้าม",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"029")?"ใช้ไปแล้วในเทิร์นนี้":b11SamaN(p)<2?"ต้องมี สมาชม บน Avatar Zone 2 ใบขึ้นไป":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!G.players[opp(p)].hell.some(xAv)?"ไม่มี Avatar ในนรกฝ่ายตรงข้าม":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  run:async(p,u)=>{if(!(await discardN(p,1,"แอชลีย์: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;b11Once(u,"029");const o=opp(p),O=G.players[o];const c=await pickFrom(o,O.hell.filter(xAv),"แอชลีย์: เลือก Avatar ในนรกของเรา 1 ใบ ให้อีกฝ่ายอัญเชิญ",{prefer:"low"});if(!c)return true;
    const k=O.hell.indexOf(c);if(k<0)return true;O.hell.splice(k,1);G.players[p].field.push({uid:c.uid,print:c.print,tapped:false,mods:[],buffs:[],ownerP:o,noAbilUntil:9999,endHell:G.turnNo});log(`แอชลีย์: ${PN(p)}อัญเชิญ ${C(c).name} จากนรกฝ่ายตรงข้าม (ไร้ความสามารถ · ลงนรกตอน End Phase)`,xcls(p));render();return true;},bot:p=>G.players[opp(p)].hell.some(i=>xAv(i)&&(C(i).power||0)>=4)});
abX({print:"BT11-030",label:"สั่งใช้: เปลี่ยนสภาพ Avatar เราและฝ่ายตรงข้าม อย่างละ 1",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"030")?"ใช้ไปแล้วในเทิร์นนี้":b11SamaN(p)<2?"ต้องมี สมาชม บน Avatar Zone 2 ใบขึ้นไป":!G.players[opp(p)].field.length?"ฝ่ายตรงข้ามไม่มี Avatar":null,
  run:async(p,u)=>{const a=await pickOwn(p,null,"น้าแมน: เลือก Avatar ฝ่ายเราที่จะเปลี่ยนสภาพ",{cancellable:true});if(!a)return false;const b=await pickOpp(p,null,"น้าแมน: เลือก Avatar ฝ่ายตรงข้ามที่จะเปลี่ยนสภาพ",{cancellable:true});if(!b)return false;b11Once(u,"030");
    for(const x of [a,b])if(findUnit(x.uid)&&x.stateLock!==G.turnNo){x.tapped=!x.tapped;log(`${nm(x)} เปลี่ยนเป็น${x.tapped?"สภาพนอน":"สภาพตื่น"}`,"sys");}render();return true;},bot:p=>G.players[opp(p)].field.some(x=>!x.tapped)&&G.players[p].field.some(x=>x.tapped)});
XC["BT11-031"]={inc:async p=>{await summonPick(p,"deck",i=>b11Sama(i)&&i.print!=="BT11-031","จุติ คุณคำดี",{optional:true});},
  atk:async(p,a)=>{if(b11SamaN(p)<2)return;const n=Math.floor((G.players[0].hell.filter(xAv).length+G.players[1].hell.filter(xAv).length)/2);if(n){a.buffs.push({v:n,src:"คุณคำดี",fight:true});render();}},
  aura:()=>-1,pow:()=>[["คุณคำดี",-1]]};
XM["BT11-054"]={why:p=>new Set(G.players[p].field.filter(b11Sama).map(nm)).size<4?"ต้องมี สมาชม ชื่อไม่ซ้ำกัน 4 ใบบน Avatar Zone":new Set(G.players[p].hell.filter(i=>xAv(i)&&b11Sama(i)).map(i=>C(i).name)).size<4?"ในนรกต้องมี สมาชม ชื่อไม่ซ้ำกัน 4 ใบ":null,
  run:async p=>{const P=G.players[p],seen=new Set(),pool=P.hell.filter(i=>xAv(i)&&b11Sama(i)&&!seen.has(C(i).name)&&seen.add(C(i).name));
    const v=await choose(p,"แยกกันไปแตก",[{label:"อีกฝ่ายทิ้งการ์ดบนมือทั้งหมด",v:1,score:G.players[opp(p)].hand.length},{label:"ทำลาย Avatar ฝ่ายตรงข้ามทั้งหมด",v:2,score:G.players[opp(p)].field.length*1.5}]);
    const pk=pool.length===4?pool:await pickFrom(p,pool,"แยกกันไปแตก: เลือก สมาชม ชื่อต่างกัน 4 ใบเพื่อเนรเทศ",{min:4,max:4});for(const c of pk||[])b11Banish(p,c,"hell");
    const o=opp(p),O=G.players[o];if(v===1){const n=O.hand.length;for(const c of O.hand.slice()){takeFromHand(o,c.uid);toHell(o,c);}log(`แยกกันไปแตก: ${PN(o)}ทิ้งการ์ดบนมือ ${n} ใบ`,xcls(p));}
    else await xKill(O.field.map(u=>u.uid),"แยกกันไปแตก");render();},bot:()=>true};

/* ---------------- เครื่องใช้ไฟฟ้า · เบเซอร์ ---------------- */
{const _d=xDestroyed;xDestroyed=async function(p,u,why,byP){if(u)(G.b11Opp=G.b11Opp||{})[u.uid]=byP!=null?byP!==p:(G.active!==p||/แพ้การต่อสู้|เสมอ/.test(why||""));
  const P=G.players[p];P.b11Died=P.b11Died&&P.b11Died.t===G.turnNo?P.b11Died:{t:G.turnNo,n:0};P.b11Died.n++;return _d.apply(this,arguments);};}
const b11ApplLast=async(p,u)=>{const P=G.players[p],h=P.hell.find(i=>i.uid===u.uid),src=allUnits().find(x=>x.uid===u.uid)||u;if(!h)return;const m=G.b11Opp||{},byOpp=m[u.uid]!=null?m[u.uid]:G.active!==p;if(!byOpp)return;P.hell.splice(P.hell.indexOf(h),1);toMZ(p,h);log(`${C(h).name} ไปวางบน Magic Zone`,"sys");render();void src;};
XC["BT11-037"]={inc:async p=>{const P=G.players[p],pool=P.deck.filter(i=>xAv(i)&&b11Appl(i));const c=await pickFrom(p,pool,"จุติ เบเซอร์: เลือก เครื่องใช้ไฟฟ้า จาก Deck ไป Magic Zone",{min:0});if(c){P.deck.splice(P.deck.indexOf(c),1);toMZ(p,c);}shuffle(P.deck);render();},last:b11ApplLast};
abX({print:"BT11-037",label:"สั่งใช้: วาง เครื่องใช้ไฟฟ้า จากมือบน Magic Zone แล้วจั่ว 1",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"037")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hand.some(i=>xAv(i)&&b11Appl(i))?"ไม่มี เครื่องใช้ไฟฟ้า บนมือ":null,
  run:async(p,u)=>{const c=await pickFrom(p,G.players[p].hand.filter(i=>xAv(i)&&b11Appl(i)),"เบเซอร์: เลือก เครื่องใช้ไฟฟ้า บนมือ",{cancellable:true});if(!c)return false;b11Once(u,"037");takeFromHand(p,c.uid);toMZ(p,c);log(`${C(c).name} ไปวางบน Magic Zone`,xcls(p));render();
    if(await xYes(p,u,"มนุษย์เครื่องใช้ไฟฟ้า เบเซอร์","จั่วการ์ด 1 ใบไหม?",()=>true))await drawCards(p,1,"เบเซอร์");return true;}});
for(const [k,n] of [["BT11-038","เฟเธอร์"],["BT11-039","ฟรีซเซอร์"]]){XC[k]={last:b11ApplLast};
  ABILS.push({print:k,zone:"mz",label:`สั่งใช้ ${n} (จาก Magic Zone): ทิ้ง 2 ใบ อัญเชิญ`,why:p=>!b11Main(p)?"ใช้ได้ใน Main Phase ของเรา":G.players[p].hand.length<2?"ต้องมีการ์ดบนมือ 2 ใบ":!fieldRoom(p)?"Avatar Zone เต็ม":null,
    run:async(p,e)=>{if(!(await discardN(p,2,`${n}: ทิ้ง 2 ใบ`,null,{cancellable:true})))return false;await mzSummon(p,e);return true;},bot:p=>G.players[p].hand.length>=4});}
XC["BT11-074"]={untargetable:(t,o)=>upLife(o)>upLife(opp(o))?"แป้นสกุล: ถูกโจมตีไม่ได้ (LIFE เราหงายเยอะกว่า)":null};
ABILS.push({print:"BT11-074",zone:"cons",label:"สั่งใช้ แป้นสกุล: สอดแนม 5 เครื่องใช้ไฟฟ้า ไป Magic Zone",why:p=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(G.players[p],"074")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].deck.length?"Deck หมด":null,
  run:async p=>{b11Once(G.players[p],"074");const P=G.players[p];await scoutX(p,5,{title:"แป้นสกุล อิเล็กทรอนิกส์",filter:i=>xAv(i)&&b11Appl(i),rest:"shuffle",dest:c=>{P.deck.splice(P.deck.indexOf(c),1);toMZ(p,c);return "mz";}});return true;},bot:()=>true});
/* เบเซอร์ โหมด เฟเธอร์ (our Battle Phase start) / ฟรีซเซอร์ (the opponent's Battle Phase start) */
const b11ModeOK=(p,b)=>{const Z=mzOf(p);return Z.some(e=>e.print==="BT11-037")&&Z.some(e=>e.print===b);};
async function b11ModeSummon(p,card,b){const Z=mzOf(p),P=G.players[p];for(const pr of ["BT11-037",b]){const e=Z.find(x=>x.print===pr);if(e){leaveMZ(p,e);P.deck.push({uid:e.uid,print:e.print});}}shuffle(P.deck);
  if(!(await summonFree(p,card,"hand",{by:card.print})))return false;const u=findUnit(card.uid);if(!u)return true;
  if(card.print==="BT11-040"){u.u.b11FeatherOn=true;grantKW(u.u,"ลูกฮึด",9999);}else{u.u.b11FreezerOn=true;grantKW(u.u,"โล่มนุษย์",9999);}render();return true;}
X_PHASE.bstart.push(async p=>{const P=G.players[p];const c=P.hand.find(i=>i.print==="BT11-040");if(c&&b11ModeOK(p,"BT11-038")&&fieldRoom(p)&&!G.over&&await xYes(p,c,"เบเซอร์ โหมด เฟเธอร์","เริ่ม Battle Phase: นำ เบเซอร์ + เฟเธอร์ บน Magic Zone กลับ Deck แล้วอัญเชิญใบนี้ไหม?",()=>true))await b11ModeSummon(p,c,"BT11-038");
  const o=opp(p),O=G.players[o];const d=O.hand.find(i=>i.print==="BT11-041");if(d&&b11ModeOK(o,"BT11-039")&&fieldRoom(o)&&!G.over&&await xYes(o,d,"เบเซอร์ โหมด ฟรีซเซอร์","อีกฝ่ายเริ่ม Battle Phase: นำ เบเซอร์ + ฟรีซเซอร์ บน Magic Zone กลับ Deck แล้วอัญเชิญใบนี้ไหม?",()=>true))await b11ModeSummon(o,d,"BT11-041");});
XC["BT11-041"]={guard:(t,o,a,p,x)=>x.b11FreezerOn&&x.tapped&&t!==x?"เบเซอร์ โหมด ฟรีซเซอร์: ต้องเลือกใบนี้เป็นเป้าหมาย":null};

/* ---------------- ไซอิ๋ว ---------------- */
XC["BT11-013"]={pow:(u,o)=>G.players[o].field.some(b11Tang)?[["พระถังซัมจั๋ง",2]]:null,
  guard:(t,o,a,p,x)=>b11Tang(t)&&G.players[o].field.some(b11Tang)?"ซุนหงอคง: เลือก พระถังซัมจั๋ง เป็นเป้าหมายไม่ได้":null,shelter:(u,o,by,x)=>b11Tang(u)};
ABILS.push({print:"BT11-025",zone:"hell",label:"สั่งใช้ ซัวเจ๋ง (จากนรก): ทิ้ง 1 ใบ อัญเชิญ",why:p=>!b11Main(p)?"ใช้ได้ใน Main Phase ของเรา":G.players[p].field.filter(u=>b11Tang(u)||b11Wu(u)||b11Pig(u)).length<2?"ต้องมี พระถัง/ซุนหงอคง/ตือโป๊ยก่าย รวม 2 ใบ":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  run:async(p,x)=>{if(!(await discardN(p,1,"ซัวเจ๋ง: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;return await summonFree(p,x,"hell");},bot:()=>true});
XC["BT11-047"]={inc:async(p,u)=>{const P=G.players[p];if(!P.hand.some(xAv)||!fieldRoom(p))return;if(!(await xYes(p,u,"จุติ พระถังซัมจั๋ง","ทิ้ง Avatar 1 ใบ เพื่ออัญเชิญ ซุนหงอคง / ตือโป๊ยก่าย / ซัวเจ๋ง จาก Deck ไหม?",()=>true)))return;
  if(!(await discardN(p,1,"พระถังซัมจั๋ง: ทิ้ง Avatar 1 ใบ",xAv)))return;await summonPick(p,"deck",i=>b11Wu(i)||b11Pig(i)||b11Sand(i),"พระถังซัมจั๋ง");}};
abX({print:"BT11-047",label:"สั่งใช้: นำ พระไตรปิฎก ขึ้นมือ",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"047")?"ใช้ไปแล้วในเทิร์นนี้":!(G.players[p].field.some(b11Wu)&&G.players[p].field.some(b11Pig)&&G.players[p].field.some(b11Sand))?"ต้องมี ซุนหงอคง ตือโป๊ยก่าย และ ซัวเจ๋ง บน Avatar Zone":null,
  run:async(p,u)=>{b11Once(u,"047");await deckOrHellToHand(p,i=>i.print==="BT11-056","พระถังซัมจั๋ง");return true;}});
/* ตือโป๊ยก่าย: our Magic gives the four +1 until our next Draw Phase */
{const _u=xMagicUsed;xMagicUsed=async function(p,inst){const r=await _u.apply(this,arguments);if(G.over)return r;const P=G.players[p],c=C(inst);
  for(const u of P.field.filter(x=>x.print==="BT11-035"&&!noAbil(x)))if(b11Once(u,"035")){for(const x of P.field.filter(b11West))(x.tbuffs=x.tbuffs||[]).push({v:1,until:G.turnNo+(G.active===p?1:0),src:"ตือโป๊ยก่าย"});log("ตือโป๊ยก่าย: ไซอิ๋วทุกใบ POWER +1","sys");render();}
  if(c.symbol==="ฤษี")for(const u of P.field.filter(x=>x.print==="BT11-001"&&!noAbil(x)))if(b11Once(u,"001")&&!G.over){const cs=allUnits().filter(x=>hasSym(x,"สัตว์")&&canTarget(x,p));const t=cs.length?await pickFrom(p,cs,"ฤาษีอังคต: เลือก Avatar สัตว์",{prefer:"enemy"}):null;
    if(t){const f=findUnit(t.uid);if(f&&f.p!==p)await xKill([t.uid],"ฤาษีอังคต");else if(f){await xBuff(t,2,"ฤาษีอังคต");grantKW(t,"สามัคคี",G.turnNo);}}}
  if(G.active===p)for(const u of P.field.filter(x=>x.b11Thor&&!noAbil(x)))if(b11Once(u,"049"))await xBuff(u,1,"มายา เทพเจ้าสายฟ้า",{perm:true});
  return r;};}
/* พระไตรปิฎก: draw 1 and it stays on the Magic Zone; +1 to the four; three of them + the four in our Draw Phase = win */
XM["BT11-056"]={why:p=>!G.players[p].field.some(b11Tang)?"ต้องมี พระถังซัมจั๋ง บน Avatar Zone":null,run:async(p,i)=>{await drawCards(p,1,"พระไตรปิฎก");},stay:(p,r)=>{toMZ(p,r);log("พระไตรปิฎก วางบน Magic Zone","sys");render();},bot:()=>true};
XC["BT11-056"]={mzAura:(u,owner,x)=>b11West(u)?1:0,
  mz_mstart:async(p,e,mine)=>{if(!mine||e!==mzOf(p).find(x=>x.print==="BT11-056"))return;const P=G.players[p];
    if(mzOf(p).filter(x=>x.print==="BT11-056").length>=3&&P.field.some(b11Tang)&&P.field.some(b11Wu)&&P.field.some(b11Pig)&&P.field.some(b11Sand))endGame(p,"พระไตรปิฎก 3 ใบ + พระถังซัมจั๋ง ซุนหงอคง ตือโป๊ยก่าย ซัวเจ๋ง");}};
MAX_COPIES["พระไตรปิฎก"]=3;

/* ---------------- single cards ---------------- */
XC["BT11-007"]={inc:async p=>{const P=G.players[p],look=P.deck.slice(0,3);if(!look.length)return;if(scoutBlocked(p,"BT11-007")){log("จุติ กิมมิคแมน: สอดแนมไม่ได้ (Overdose)","sys");return;}await lookShow(p,"จุติ กิมมิคแมน: สอดแนม 3 ใบ",look);const c=pick(look);P.deck.splice(P.deck.indexOf(c),1);P.hand.push(c);shuffle(P.deck);
  await lookShow(p,`กิมมิคแมน: ${PN(opp(p))}สุ่มเลือก`,look,Object.fromEntries(look.map(x=>[x.uid,x===c?"ขึ้นมือ":"กลับ Deck (สับ)"])),true);log(`กิมมิคแมน: สุ่มได้ ${C(c).name} ขึ้นมือ`,xcls(p));render();}};
XC["BT11-008"]={link:["กิมมิคแมน"],allyDied:async(p,u,why,x)=>{if(hasName(u,"กิมมิคแมน")&&G.active!==p){x.baseSet=6;log("ออส่วนบอย: POWER ตั้งต้นเป็น 6","sys");render();}},
  guard:(t,o,a,p,x)=>!hasName(t,"กิมมิคแมน")&&G.players[o].field.some(y=>hasName(y,"กิมมิคแมน"))?"ออส่วนบอย: ต้องเลือก กิมมิคแมน เป็นเป้าหมาย":null,
  untargetable:(t,o)=>G.players[o].field.some(y=>hasName(y,"กิมมิคแมน"))?"ออส่วนบอย: ต้องเลือก กิมมิคแมน เป็นเป้าหมาย":null};
abX({print:"BT11-009",label:"สั่งใช้: ทิ้ง Avatar หุ่นยนต์ จากมือ — Avatar ฝ่ายตรงข้าม POWER -4",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"009")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hand.some(i=>xAv(i)&&hasSym(i,"หุ่นยนต์"))?"ไม่มี Avatar หุ่นยนต์ บนมือ":!G.players[opp(p)].field.length?"ฝ่ายตรงข้ามไม่มี Avatar":null,
  run:async(p,u)=>{if(!(await discardN(p,1,"มอนซี: ทิ้ง Avatar หุ่นยนต์ 1 ใบ",i=>xAv(i)&&hasSym(i,"หุ่นยนต์"),{cancellable:true})))return false;b11Once(u,"009");const t=await pickOpp(p,null,"มอนซี: เลือก Avatar ฝ่ายตรงข้าม POWER -4");if(t)await xDebuff(t,4,"นักฆ่าแม่เหล็ก มอนซี",p);return true;}});
XC["BT11-009"]={saveSelf:async(p,u,why)=>/^(แพ้การต่อสู้|เสมอ)$/.test(why||"")&&G.players[p].field.some(x=>x!==u&&hasSym(x,"หุ่นยนต์")&&nm(x)!==nm(u))?(log("มอนซี ไม่ถูกทำลายจากการต่อสู้","sys"),true):false};
ABILS.push({print:"BT11-010",zone:"hand",label:"สั่งใช้ ฟูมะ (จากมือ): สลับกับนินจาบนสนาม",why:p=>!b11Main(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(G.players[p],"010")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].field.some(u=>hasName(u,"นินจา")&&u.print!=="BT11-010")?"ต้องมี นินจา ใบอื่นบน Avatar Zone":null,
  run:async(p,x)=>{const t=await pickOwn(p,u=>hasName(u,"นินจา")&&u.print!=="BT11-010","ฟูมะ: เลือกนินจาที่จะกลับขึ้นมือ",{cancellable:true});if(!t)return false;b11Once(G.players[p],"010");bounceUnit(t.uid);render();return await summonFree(p,x,"hand",{by:"BT11-010"});},bot:()=>true});
XC["BT11-010"]={summoned:async(p,u,info)=>{if(info.by!=="BT11-010")return;await xBuff(u,3,"ฟูมะ",{perm:true});u.b11Fuma=true;},
  end:async(p,u,mine)=>{if(!mine||!u.b11Fuma)return;banishUnit(u,"ฟูมะ (End Phase)");(G.players[p].b11FumaBack=G.players[p].b11FumaBack||[]).push(u.uid);render();}};
X_PHASE.mstart.push(async p=>{const P=G.players[p];for(const id of (P.b11FumaBack||[]).splice(0)){const d=b11Dark(p).find(x=>x.uid===id);if(d&&fieldRoom(p)){await summonFree(p,d,"dark");}}});
XC["BT11-011"]={inc:async p=>{const o=opp(p);const ls=G.lands.filter(l=>l.owner===o);if(ls.length){const l=ls.length===1?ls[0]:await pickFrom(p,ls,"มิสทรอม่า: เลือก Land ฝ่ายตรงข้ามที่จะทำลาย",{prefer:"enemy"});if(l)await destroyFieldCard(l,"มิสทรอม่า");}
  const P=G.players[p],j=P.deck.find(i=>hasName(i,"ดินแดนยุติธรรม"));if(j){P.deck.splice(P.deck.indexOf(j),1);placeLand(p,j);log(`${PN(p)}วาง Land ${C(j).name}`,xcls(p));}shuffle(P.deck);G.players[o].b11NoLand=G.turnNo+1;log(`${PN(o)}ใช้ Land ไม่ได้จนจบเทิร์นถัดไป`,"sys");render();},
  pow:(u,o)=>{const L=G.players[o].field.filter(x=>x.linked);if(!L.length)return null;const pe=L.some(isPemmu)&&L.some(x=>hasName(x,"สไปรท์"));return [["Link",pe?2:1]];}};
{const _w=xMagicWhy;xMagicWhy=function(p,inst){const c=C(inst);if(c&&c.subtype==="Land"&&G.players[p].b11NoLand!=null&&G.players[p].b11NoLand>=G.turnNo)return "มิสทรอม่า: ใช้ Land ไม่ได้จนจบเทิร์นถัดไป";return _w.apply(this,arguments);};}
XC["BT11-012"]={inc:async p=>{const t=await pickOwn(p,u=>hasName(u,"กบ")&&hasSym(u,"สัตว์"),"จุติ น้ากบ: เลือก กบ ฝ่ายเรา POWER +3");if(t)await xBuff(t,3,"น้ากบ",{perm:true});}};
abX({print:"BT11-023",label:"สั่งใช้: เพิ่ม POWER ครึ่งหนึ่งของตัวอะไรสักอย่างอีกใบ",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"023")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].field.some(x=>x!==u&&hasName(x,"ตัวอะไรสักอย่าง"))?"ต้องมี ตัวอะไรสักอย่าง ใบอื่นบน Avatar Zone":null,
  run:async(p,u)=>{const t=await pickOwn(p,x=>x!==u&&hasName(x,"ตัวอะไรสักอย่าง"),"เลือก ตัวอะไรสักอย่าง ใบอื่น",{cancellable:true});if(!t)return false;b11Once(u,"023");const f=findUnit(t.uid),b=xBase(t,f.p)!=null?xBase(t,f.p):(C(t).power||0);await xBuff(u,Math.floor(b/2),"ตัวอะไรสักอย่างที่สุดเท่และเป็นนักดาบ");return true;}});
/* เพนกวิ้น ฮัท: once a game, from the hand, in สาหัส, against a LIFE attack: cancel it and end the turn */
XC["BT11-024"]={handFoeAtk:async(o,i,a,ev)=>{const O=G.players[o];if(ev.target!=="life"||!crit(o)||O.b11Penguin||ev.cancel||!O.hand.includes(i))return;
  if(!(await xYes(o,i,"เพนกวิ้น ฮัท",`${nm(a)} โจมตี LIFE ขณะสาหัส — พูดว่า "ขอเทิร์นนึง" เนรเทศใบนี้ ยกเลิกการโจมตีและจบเทิร์นฝ่ายตรงข้ามไหม?`,()=>true)))return;
  O.b11Penguin=true;b11Banish(o,i,"hand");if(o===AI)speak("ขอเทิร์นนึง!");else meSay("ขอเทิร์นนึง");ev.cancel=true;G.b11EndNow=G.turnNo;log(`${PN(o)}: "ขอเทิร์นนึง" — ยกเลิกการโจมตี และจบเทิร์นฝ่ายตรงข้าม`,xcls(o));render();}};
{const _a=attack;attack=async function(p){const r=await _a.apply(this,arguments);if(G&&G.players)for(const Q of G.players)if(Q.b11NoReact===G.turnNo)Q.b11NoReact=null;if(G&&!G.over&&G.b11EndNow===G.turnNo&&G.active===p){G.b11EndNow=null;await endTurn();}return r;};}
/* ลุกซุเรีย */
const b11Otas=()=>{const out=[];for(const q of [0,1])for(const u of G.players[q].field){if(hasName(u,"โอตะ"))out.push({kind:"u",x:u,q});for(const m of u.mods)if(hasName(m,"โอตะ"))out.push({kind:"m",x:m,host:u,q});}return out;};
function b11SendOta(t){if(t.kind==="u")sacrifice(t.q,t.x);else{t.host.mods=t.host.mods.filter(m=>m!==t.x);toHell(t.x.own!=null?t.x.own:t.q,t.x);}log(`${C(t.x).name} ลงนรก`,"sys");}
async function b11PickOta(p,title,max){const L=b11Otas();if(!L.length)return [];const pk=await pickFrom(p,L.map(t=>t.x),title,{min:1,max:Math.min(max,L.length),cancellable:true});const arr=Array.isArray(pk)?pk:(pk?[pk]:[]);return (arr||[]).map(x=>L.find(t=>t.x===x)).filter(Boolean);}
ABILS.push({print:"BT11-026",zone:"hand",label:"สั่งใช้ ลุกซุเรีย (จากมือ): ส่งโอตะ 1–3 ใบลงนรก อัญเชิญ",why:p=>!b11Main(p)?"ใช้ได้ใน Main Phase ของเรา":!b11Otas().length?"ไม่มี โอตะ บนสนาม":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  run:async(p,x)=>{const pk=await b11PickOta(p,"ลุกซุเรีย: เลือก โอตะ 1–3 ใบที่จะส่งลงนรก",3);if(!pk.length)return false;for(const t of pk)b11SendOta(t);render();if(!(await summonFree(p,x,"hand",{by:"BT11-026"})))return true;const u=findUnit(x.uid);if(u)await xBuff(u.u,pk.length,"ลุกซุเรีย",{perm:true});return true;},bot:()=>true});
abX({print:"BT11-026",label:"สั่งใช้: ส่งโอตะลงนรก POWER +2",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"026")?"ใช้ไปแล้วในเทิร์นนี้":!b11Otas().length?"ไม่มี โอตะ บนสนาม":null,
  run:async(p,u)=>{const pk=await b11PickOta(p,"ลุกซุเรีย: เลือก โอตะ ที่จะส่งลงนรก",1);if(!pk.length)return false;b11Once(u,"026");b11SendOta(pk[0]);await xBuff(u,2,"ลุกซุเรีย");return true;}});
XC["BT11-026"]={atk:async(p,a)=>{if(!b11Once(a,"026a"))return;const c=await pickFrom(p,G.players[p].hell.filter(i=>hasName(i,"โอตะ")),"ลุกซุเรีย: เลือก โอตะ ในนรกมาสวมใส่",{min:0});if(c){const x=b11FromHell(p,c);if(x)b11Wear(a,x);}}};
/* เจ้าแห่งความมืด */
ABILS.push({print:"BT11-027",zone:"hand",label:"สั่งใช้ เจ้าแห่งความมืด (จากมือ): ส่ง Avatar ฝ่ายตรงข้ามลงนรก อัญเชิญ",why:p=>!b11Main(p)?"ใช้ได้ใน Main Phase ของเรา":G.players[opp(p)].field.length<4?"ฝ่ายตรงข้ามต้องมี Avatar 4 ใบขึ้นไป":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  run:async(p,x)=>{const t=await pickOpp(p,null,"เจ้าแห่งความมืด: เลือก Avatar ฝ่ายตรงข้ามที่จะส่งลงนรก",{cancellable:true});if(!t)return false;sacrifice(opp(p),t);log(`${nm(t)} ลงนรก`,"sys");render();return await summonFree(p,x,"hand",{by:"BT11-027"});},bot:()=>true});
XC["BT11-027"]={end:async(p,u,mine)=>{if(!mine)return;const b=xBase(u,p)!=null?xBase(u,p):(C(u).power||0);u.baseSet=Math.floor(b/2);log(`เจ้าแห่งความมืด: POWER ตั้งต้นลดลงเหลือ ${u.baseSet}`,"sys");render();}};
XC["BT11-032"]={inc:async p=>{const worn=[];for(const q of [0,1])for(const u of G.players[q].field)for(const m of u.mods)worn.push(m);
  const v=await choose(p,"จุติ ไมค์ตี้ทอยแมน",[{label:"ทำลายการ์ดที่สวมใส่อยู่ 1 ใบ",v:1,ok:worn.length>0,score:2},{label:"สอดแนม 5 ใบ นำ Modification Magic ขึ้นมือ",v:2,ok:G.players[p].deck.length>0,score:1}]);
  if(v===1){const m=await pickFrom(p,worn,"ไมค์ตี้ทอยแมน: เลือกการ์ดที่สวมใส่อยู่",{prefer:"enemy"});if(m)await destroyFieldCard(m,"ไมค์ตี้ทอยแมน");}
  else if(v===2)await scoutX(p,5,{title:"ไมค์ตี้ทอยแมน",filter:isModM});}};
XC["BT11-034"]={last:async p=>{await scoutX(p,7,{title:"คำสั่งเสีย ยูนิคอร์นขี้เมา",filter:i=>i.print==="BT11-034"||hasName(i,"ยูนิคอร์นขี้เมา"),dest:"field",rest:"shuffle"});}};
const b11Forest=()=>G.lands.some(l=>hasName(l,"ป่าพงไพร"));
XC["BT11-036"]={pow:(u,o)=>b11Forest()?[["ภูติผลไม้ ในมิติมืด",b11Dark(o).filter(i=>hasName(i,"ภูติผลไม้")).length]]:null,
  last:async p=>{if(!b11Forest())return;const c=await pickFrom(p,b11Dark(p).filter(i=>hasName(i,"ภูติผลไม้")),"แตงกวา: เลือก ภูติผลไม้ จากมิติมืดกลับเข้า Deck",{min:1});if(c){const x=b11FromDark(p,c);if(x){G.players[p].deck.push(x);shuffle(G.players[p].deck);}}}};
XC["BT11-042"]={inc:async p=>{await scoutX(p,5,{title:"จุติ อาเมอร์ ทศกัณท์",filter:i=>xAv(i)&&((hasSym(i,"ยักษ์")&&C(i).power===3)||hasName(i,"ทศกัณ")),dest:"field",rest:"shuffle"});},
  pow:(u,o)=>G.players[o].field.some(x=>x!==u&&(hasSym(x,"ยักษ์")||hasName(x,"มณโฑ")))?[["ยักษ์ใบอื่น",2]]:[["ไม่มียักษ์ใบอื่น",-2]]};
abX({print:"BT11-043",label:"สั่งใช้: ยักษ์ POWER 3 จากนรกกลับ Deck จั่ว 1",why:(p,u)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Used(u,"043")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hell.some(i=>xAv(i)&&hasSym(i,"ยักษ์")&&C(i).power===3)?"ไม่มี ยักษ์ POWER 3 ในนรก":null,
  run:async(p,u)=>{const c=await pickFrom(p,G.players[p].hell.filter(i=>xAv(i)&&hasSym(i,"ยักษ์")&&C(i).power===3),"พิเภก: เลือก ยักษ์ POWER 3 ในนรก",{cancellable:true});if(!c)return false;b11Once(u,"043");fromHellTo(p,c,"deck");shuffle(G.players[p].deck);await drawCards(p,1,"พิเภก");return true;}});
XC["BT11-044"]={};
{const _g=xGemColorless;xGemColorless=function(i,target){if(target&&target.print==="BT11-045")return true;if(i&&xAv(i)&&hasName(i,"แบงค์")){const P=G.players.find(Q=>Q.hand.includes(i));if(P&&P.field.some(u=>u.print==="BT11-045"&&!noAbil(u)))return true;}
  if(i&&i.print==="BT11-063"&&target&&XC[target.print]&&XC[target.print].link)return true;return _g.apply(this,arguments);};}
{const _g=xGem;xGem=function(i,target){if(i&&i.print==="BT11-063"&&target&&XC[target.print]&&XC[target.print].link)return 4;return _g.apply(this,arguments);};}
const b11Mangos=p=>mzOf(p).filter(e=>hasName(e,"ต้นมะม่วง")).length;
XC["BT11-046"]={inc:async p=>{const lim=2+b11Mangos(p);const t=await pickOpp(p,x=>costOf(x)<=lim,`จุติ ดยุก: เลือก Avatar Cost ${lim} หรือต่ำกว่า`);if(t)await xKill([t.uid],"ดยุกแห่งภาคีมะม่วง");},last:b11ApplLast};
/* มายา: swap for a เรื่องราว Cost 6 from the hand (Main or Battle Phase) */
/* v193: this one says it may be used in our Battle Phase */
abX({print:"BT11-048",label:"สั่งใช้: แสดงเรื่องราว Cost 6 จากมือ สลับลงสนาม",why:(p,u)=>!(G.active===p&&(G.phase==="main"||G.phase==="battle"))?"ใช้ได้ใน Main / Battle Phase ของเรา":!G.players[p].hand.some(i=>xAv(i)&&isStory(i)&&(C(i).cost||0)===6)?"ไม่มี Avatar เรื่องราว Cost 6 บนมือ":null,
  run:async(p,u)=>{const c=await showFromHand(p,G.players[p].hand.filter(i=>xAv(i)&&isStory(i)&&(C(i).cost||0)===6),"มายา: แตะ Avatar เรื่องราว Cost 6 เพื่อแสดง",{prefer:"high"});if(!c)return false;banishUnit(u,"นักท่องเรื่องราว มายา");render();
    if(await summonFree(p,c,"hand",{by:"BT11-048"})){const x=findUnit(c.uid);if(x)await xBuff(x.u,1,"นักท่องเรื่องราว มายา",{perm:true});}return true;}});
XC["BT11-049"]={summoned:async(p,u,info)=>{if(!info.by||!CARDS[info.by]||!String(CARDS[info.by].name).includes("นักท่องเรื่องราว"))return;u.b11Thor=true;log("มายา เทพเจ้าสายฟ้า: ได้รับความสามารถของนักท่องเรื่องราว","sys");await deckToHand(p,i=>C(i).type==="Magic"&&hasName(i,"Skill"),"มายา เรื่องราว เทพเจ้าสายฟ้า",{optional:true});}};
XM["BT11-055"]={why:p=>!G.players[p].field.some(u=>hasName(u,"Overdose"))?"ต้องมี Avatar Overdose บน Avatar Zone":null,
  pre:async p=>{const t=await pickOwn(p,u=>hasName(u,"Overdose"),"Cross Vaccine: เลือก Overdose ที่จะกลับเข้า Deck",{cancellable:true});return t?{t}:null;},
  run:async(p,i,c)=>{await damageLife(p,"Cross Vaccine");if(G.over)return;const old=nm(c.t);if(findUnit(c.t.uid))toDeckShuffle(c.t);render();
    await summonPick(p,"deck",x=>hasName(x,"Overdose")&&C(x).name!==old&&b11NotOnly(x),"Cross Vaccine",{after:async u=>{await xBuff(u,2,"Cross Vaccine");u.mproof=G.turnNo;}});},bot:p=>G.players[p].life.filter(l=>!l.up).length>=3};
XM["BT11-058"]={why:()=>allUnits().length<10?"บนสนามต้องมี Avatar รวมกัน 10 ใบขึ้นไป":null,run:async()=>{for(const q of [0,1]){const Q=G.players[q];for(const u of Q.field.slice())sacrifice(q,u);for(const k of (Q.cons||[]).splice(0))toHell(q,k);for(const e of mzOf(q).slice())mzToHell(q,e);}
  for(const l of G.lands.splice(0))toHell(l.owner,l);log("ระเบิดความเกลียดชัง: การ์ดทุกใบบนสนามลงนรก","sys");render();},bot:p=>G.players[opp(p)].field.length>=G.players[p].field.length};
XR["BT11-061"]={when:(p,ev)=>ev.kind==="battleStart"&&ev.by!==p&&G.players[ev.by].field.length>0,run:async(p,i,ev)=>{const t=await pickOpp(p,null,"ให้ข้าวฉันถ้าคุณเป็นคนดี: เลือก Avatar ฝ่ายตรงข้าม");if(t){t.b11Feed=G.turnNo;log(`${nm(t)}: เมื่อโจมตี ${PN(p)}จั่ว 1 ใบ (จนจบเทิร์น)`,xcls(p));}},bot:()=>true};
XR["BT11-062"]={when:()=>false,died:async(q,i,u,p)=>{if(q!==p)return;const Q=G.players[q];if(!Q.hand.includes(i)||Q.used.React||Q.noReact===G.turnNo||G.over)return;if(!(Q.b11Died&&Q.b11Died.t===G.turnNo&&Q.b11Died.n>=2))return;
  if(!Q.hell.length||!Q.field.length)return;if(!(await xYes(q,i,"เหตุผลที่ยังหายใจ",`${nm(u)} เป็น Avatar ใบที่ 2 ที่ถูกทำลายในเทิร์นนี้ — เนรเทศการ์ดในนรก 1 ใบ ให้ Avatar เรา POWER +8 ไหม?`,()=>true)))return;
  if(await reactCancel(q,i))return;Q.used.React=true;takeFromHand(q,i.uid);if(q===AI)await aiCastReveal(AI,i,(PN(AI)+"ตอบโต้!"));toHell(q,i);const c=await pickFrom(q,Q.hell.filter(x=>x.uid!==i.uid),"เหตุผลที่ยังหายใจ: เลือกการ์ดในนรกเพื่อเนรเทศ",{prefer:"low"});if(c)b11Banish(q,c,"hell");
  const t=await pickOwn(q,null,"เหตุผลที่ยังหายใจ: เลือก Avatar POWER +8");if(t)await xBuff(t,8,"เหตุผลที่ยังหายใจ");}};
XR["BT11-063"]={when:(p,ev)=>ev.kind==="attack"&&ev.by!==p&&G.players[p].field.some(u=>u.linked&&u.uid!==ev.target),run:async(p,i,ev)=>{const t=await pickOwn(p,u=>u.linked,"ทำไมถึงเอาแต่ดูละครับ ?!: เลือก Avatar ที่อยู่ใน Link");if(!t)return;ev.retarget=t.uid;log(`เปลี่ยนเป้าหมายการโจมตีไปที่ ${nm(t)}`,"sys");await xBuff(t,3,"ทำไมถึงเอาแต่ดูละครับ ?!");},bot:()=>true};
/* หนึ่งเดียวเพื่อทุกอย่าง: +1, moves on when its wearer leaves (and grows by 1 each move) */
XMOD["BT11-068"]={pow:(u,o,m)=>{m.b11Host=u.uid;return m.b11Moves||0;}};
{const _h=toHell;toHell=function(p,inst){if(inst&&inst.print==="BT11-068"&&G&&G.players&&!G.over&&inst.b11Host){const f=findUnit(inst.b11Host);
  if(!(f&&!f.u.mods.includes(inst))){const P=G.players[p],cs=P.field.filter(x=>x.uid!==inst.b11Host&&!x.mods.includes(inst));const t=cs.sort((a,b)=>power(b,p)-power(a,p))[0];
    if(t){if(f)f.u.mods=f.u.mods.filter(m=>m!==inst);inst.b11Moves=(inst.b11Moves||0)+1;inst.b11Host=t.uid;t.mods.push(inst);log(`หนึ่งเดียวเพื่อทุกอย่าง ย้ายไปสวมใส่ ${nm(t)} (POWER +${1+inst.b11Moves})`,"sys");return;}}}
  return _h.apply(this,arguments);};}
{const _l=leaveField;leaveField=function(u){const keep=(u&&u.mods||[]).filter(m=>m.print==="BT11-068");if(keep.length)u.mods=u.mods.filter(m=>m.print!=="BT11-068");const f=u&&findUnit(u.uid);const r=_l.apply(this,arguments);
  if(keep.length&&f){const P=G.players[f.p],cs=P.field.filter(x=>x!==u);const t=cs.sort((a,b)=>power(b,f.p)-power(a,f.p))[0];for(const m of keep){if(t){m.b11Moves=(m.b11Moves||0)+1;t.mods.push(m);log(`หนึ่งเดียวเพื่อทุกอย่าง ย้ายไปสวมใส่ ${nm(t)} (POWER +${1+m.b11Moves})`,"sys");}else toHell(m.own!=null?m.own:f.p,m);}}return r;};}
/* มะม่วงดราชิลด์: grows with the ต้นมะม่วง on our Magic Zone */
X_POW.push((u,owner)=>{const l=G.lands.find(x=>x.print==="BT11-070");if(!l||b11Mangos(owner)<2||!(hasName(u,"มะม่วง")&&hasSym(u,"ต้นไม้")))return null;return ["มะม่วงดราชิลด์",1];});
{const _c=xCanTarget;xCanTarget=function(u,by){const f=findUnit(u.uid);if(f&&f.p!==by&&hasName(u,"มะม่วง")&&hasSym(u,"ต้นไม้")&&G.lands.some(l=>l.print==="BT11-070")&&b11Mangos(f.p)>=3)return false;return _c.apply(this,arguments);};}
{const _d=destroyFieldCard;destroyFieldCard=async function(x,why){if(x&&x.print==="BT11-070"&&G.lands.includes(x)&&b11Mangos(x.owner)>=1){log("มะม่วงดราชิลด์ ไม่ถูกทำลายจากความสามารถการ์ด","sys");return false;}return _d.apply(this,arguments);};}
ABILS.push({print:"BT11-070",zone:"land",label:"สั่งใช้ มะม่วงดราชิลด์: มะม่วงจากนรกไป Magic Zone",why:(p,l)=>!b11MyTurn(p)?"ใช้ได้ใน Main Phase ของเรา":b11Mangos(p)<4?"ต้องมีต้นมะม่วงบน Magic Zone 4 ใบ":b11Used(l,"070")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hell.some(i=>xAv(i)&&hasName(i,"มะม่วง")&&hasSym(i,"ต้นไม้"))?"ไม่มีมะม่วงในนรก":null,
  run:async(p,l)=>{const c=await pickFrom(p,G.players[p].hell.filter(i=>xAv(i)&&hasName(i,"มะม่วง")&&hasSym(i,"ต้นไม้")),"มะม่วงดราชิลด์: เลือกมะม่วงในนรก",{cancellable:true});if(!c)return false;b11Once(l,"070");const x=b11FromHell(p,c);if(x)toMZ(p,x);render();return true;},bot:()=>true});
/* รูปประจำบ้าน */
{const _c=cantSteal;cantSteal=function(u){const f=findUnit(u.uid);if(f&&(G.players[f.p].cons||[]).some(k=>k.print==="BT11-073"))return true;return _c.apply(this,arguments);};}
XC["BT11-073"]={};
/* อ่อ เปอร์ลา */
XL["BT11-075"]=async p=>{await hellToHand(p,isModM,"อ่อ เปอร์ลา",{optional:true});};

/* พระไตรปิฎก is the deck's Only #1 but may come 3 times */
{const _c=dbCanAdd;dbCanAdd=function(p){if(p!=="BT11-056")return _c.apply(this,arguments);if(!ownedN(p,BD.coll||loadColl()))return "ยังไม่มีการ์ดนี้ — สุ่มการ์ดก่อน";if(bdCount(p)>=3)return "พระไตรปิฎก ใส่ได้สูงสุด 3 ใบ";if(BD.deck.main.some(([q])=>q!==p&&CARDS[q].ex==="Only #1"))return "มีการ์ด Only #1 ใบอื่นแล้ว";return null;};}
{const _a=bdAdd;bdAdd=function(p){if(p!=="BT11-056")return _a.apply(this,arguments);if(dbCanAdd(p))return;const r=BD.deck.main.find(x=>x[0]===p);if(r)r[1]++;else BD.deck.main.push([p,1]);};}
{const _d=deckProblems;deckProblems=function(d){const out=_d.apply(this,arguments);const r=d&&d.main&&d.main.find(x=>x[0]==="BT11-056");if(!r||r[1]<2)return out;const others=d.main.filter(([q])=>q!=="BT11-056"&&CARDS[q]&&CARDS[q].ex==="Only #1").reduce((s,x)=>s+x[1],0);return others?out:out.filter(s=>!/^ต้องมีการ์ด Only #1/.test(s));};}

/* ================= v125: world chat on the home screen =================
   Text only (links are cut out), rude words are covered with *, one message every 5 seconds, up to 120 letters.
   Messages are loaded only while the chat is open: the latest 50, new ones arrive live.
   Website (signed in): Firestore chat/{id} {uid,name,text,t} + chatmeta/{uid} {last} for the 5-second rule. */
const WC={open:false,list:[],un:null,api:null,err:"",last:0,busy:false};
const WC_MAX=120,WC_GAP=5000,WC_KEEP=24*3600e3,WC_MUTE="botcg-chatmute";
/* rude words: covered with * when sent and when shown — add more here */
const WC_BAD=["เหี้ย","สัส","ควย","เย็ด","แตด","ส้นตีน","ตีนตบ","ระยำ","ชาติหมา","ชาติชั่ว","อีดอก","ดอกทอง","กะหรี่","เงี่ยน","จัญไร","อีเวร","ไอ้เวร","อีควาย","ไอ้ควาย","หน้าหี","ไอ้สัตว์","อีสัตว์","ไอ้สัด","อีสัด","ไอ้ห่า","อีห่า","ไอ้เชี่ย","ร่าน","fuck","shit","bitch","dick","pussy","cunt","asshole"];
/* short words that are also parts of normal words: only when they stand alone */
const WC_BAD_ALONE=["หี","ห่า","เชี่ย","สัด"];
/* normal words that contain a rude word: left as they are */
const WC_SAFE=["เหี้ยม"];
const wcRe=new RegExp(WC_BAD.map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|"),"gi");
const wcReAlone=new RegExp(`(^|[\\s.,!?"'()\\-])(${WC_BAD_ALONE.join("|")})(?=$|[\\s.,!?"'()\\-])`,"g");
function wcClean(t){t=String(t||"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim();
  t=t.replace(/\b(?:https?:\/\/|www\.)\S+/gi,"[ลิงก์]").replace(/\b\S+\.(?:com|net|org|io|me|co|th|ly|gg|app|dev|xyz)\b\S*/gi,"[ลิงก์]");
  const keep=[];t=t.replace(new RegExp(WC_SAFE.join("|"),"g"),m=>{keep.push(m);return "\u0001"+(keep.length-1)+"\u0002";});
  t=t.replace(wcRe,m=>"*".repeat([...m].length)).replace(wcReAlone,(m,a,w)=>a+"*".repeat([...w].length));
  t=t.replace(/\u0001(\d+)\u0002/g,(m,k)=>keep[+k]);
  return [...t].slice(0,WC_MAX).join("");}
const wcMuted=()=>{try{return new Set(JSON.parse(localStorage.getItem(WC_MUTE)||"[]"));}catch(e){return new Set();}};
const wcSetMuted=s=>{try{localStorage.setItem(WC_MUTE,JSON.stringify([...s]));}catch(e){}};
const wcOn=()=>typeof ONL!=="undefined"&&ONL.on&&!!ONL.user;

async function wcApi(){
  if(window.FB_CONFIG==="mock"){
    return {
      async send(text){
        const myTag = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || (onlName() || "ผู้เล่น");
        const myUid = (typeof ONL !== "undefined" && ONL.user && ONL.user.uid) || myTag;
        const msg = {
          id: "c" + Date.now() + "_" + Math.random().toString(36).substr(2, 4),
          uid: myUid,
          name: myTag.slice(0, 25),
          text: text,
          t: Date.now()
        };
        const list = tcGetLocalChats();
        list.push(msg);
        tcSaveLocalChats(list);
        if(typeof TC_NET !== "undefined" && TC_NET.publish){
          TC_NET.publish(TC_NET.topicChat, { type: "msg", msg: msg });
        }
        if(typeof WC !== "undefined"){
          WC.list = list.slice(-50);
          if(typeof wcPaint === "function" && WC.open) wcPaint(true);
        }
      },
      listen(f){
        const go = () => {
          const list = tcGetLocalChats();
          f(list.slice(-50));
        };
        go();
        const iv = setInterval(go, 2000);
        return () => clearInterval(iv);
      },
      async sweep(){}
    };
  }
  const B="https://www.gstatic.com/firebasejs/10.12.2/";const [{getApp},F]=await Promise.all([import(B+"firebase-app.js"),import(B+"firebase-firestore.js")]);const fs=F.getFirestore(getApp()),C=F.collection(fs,"chat");
  return {
    /* the message and the sender's "last sent" go together; the server rule checks the 5 seconds */
    async send(text){const me=ONL.user.uid,b=F.writeBatch(fs);b.set(F.doc(C),{uid:me,name:(onlName()||"ผู้เล่น").slice(0,20),text,t:F.serverTimestamp()});b.set(F.doc(fs,"chatmeta",me),{last:F.serverTimestamp()});await b.commit();},
    listen(f){return F.onSnapshot(F.query(C,F.orderBy("t","desc"),F.limit(50)),q=>{const out=[];q.forEach(d=>{const x=d.data();out.push({id:d.id,uid:x.uid,name:x.name,text:x.text,t:x.t?x.t.toMillis():Date.now()});});f(out.reverse());},e=>{WC.err="โหลดแชทไม่ได้";wcPaint();netWarn("chat",e);});},
    /* messages older than a day are removed by whoever opens the chat */
    async sweep(){try{const q=await F.getDocs(F.query(C,F.where("t","<",F.Timestamp.fromMillis(Date.now()-WC_KEEP)),F.orderBy("t"),F.limit(20)));q.forEach(d=>F.deleteDoc(d.ref).catch(()=>{}));}catch(e){}}};}
async function wcOpen(){
  WC.open=true;
  WC.err="";
  wcPaint();
  if(!wcOn()) return;
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish(TC_NET.topicChat, { type: "req_chat" });
  }
  try{
    WC.api=WC.api||await wcApi();
    if(WC.un) return;
    WC.un=WC.api.listen(L=>{WC.list=L;wcPaint(true);});
    WC.api.sweep();
  }catch(e){
    WC.err="โหลดแชทไม่ได้";
    wcPaint();
  }
}
function wcClose(){WC.open=false;try{WC.un&&WC.un();}catch(e){}WC.un=null;wcPaint();}
async function wcSend(){const i=$("wcIn");if(!i||WC.busy)return;const text=wcClean(i.value);if(!text){i.focus();return;}
  const w=WC.last+WC_GAP-Date.now();if(w>0){WC.err=`รออีก ${Math.ceil(w/1000)} วินาที แล้วค่อยส่ง`;wcPaint();return;}
  WC.busy=true;try{await WC.api.send(text);WC.last=Date.now();i.value="";WC.err="";}catch(e){WC.err=/permission/.test(String(e&&e.code))?"ส่งเร็วเกินไป รอสักครู่":"ส่งไม่สำเร็จ";}finally{WC.busy=false;wcPaint();const n=$("wcIn");n&&n.focus();}}
const wcTime=t=>{const d=new Date(t);return d.toLocaleTimeString("th-TH",{hour:"2-digit",minute:"2-digit"});};
function wcHTML(){
  if(!WC.open)return `<button type="button" class="wc-bar" data-wc="open" aria-expanded="false"><span aria-hidden="true">💬</span><b>แชทโลก</b><small>แตะเพื่อเปิด</small></button>`;
  const me=typeof ONL!=="undefined"&&ONL.user&&ONL.user.uid,mute=wcMuted();
  const body=!wcOn()?`<p class="wc-empty">${typeof ONL!=="undefined"&&ONL.on?"ล็อกอินก่อนเพื่อคุยในแชทโลก":"แชทโลกใช้ได้บนเว็บของเกม (หลังล็อกอิน)"}</p>`
    :!WC.list.length?`<p class="wc-empty">${WC.err?esc(WC.err):"ยังไม่มีข้อความ — ทักทายกันเลย"}</p>`
    :WC.list.filter(x=>!mute.has(x.uid)).map(x=>`<div class="wc-m${x.uid===me?" me":""}"><button type="button" class="wc-name" data-wcu="${esc(x.uid)}" data-wcn="${esc(x.name||"")}" title="${x.uid===me?"":"แตะเพื่อซ่อนข้อความของคนนี้"}">${esc(x.name||"ผู้เล่น")}</button><span class="wc-t">${esc(wcClean(x.text))}</span><small>${wcTime(x.t)}</small></div>`).join("");
  return `<section class="wc-panel" role="dialog" aria-label="แชทโลก"><header><b>💬 แชทโลก</b>${mute.size?`<button type="button" class="wc-x" data-wc="unmute" title="แสดงข้อความที่ซ่อนไว้">ซ่อนอยู่ ${mute.size} คน</button>`:""}<button type="button" class="wc-x" data-wc="close" aria-label="ปิดแชท">✕</button></header>
    <div class="wc-list" id="wcList" aria-live="polite">${body}</div>
    ${wcOn()?`<form class="wc-form" data-wcf="1" autocomplete="off"><input id="wcIn" maxlength="${WC_MAX}" placeholder="พิมพ์ข้อความ (ข้อความเท่านั้น)" aria-label="ข้อความ" enterkeyhint="send"><button type="submit" class="db-btn go"${WC.busy?" disabled":""}>ส่ง</button></form>${WC.err&&WC.list.length?`<p class="wc-err">${esc(WC.err)}</p>`:""}`:""}</section>`;}
function wcPaint(keepScroll){const host=$("wcHost");if(!host)return;setTimeout(()=>{try{wcPlace();}catch(e){}},0);const L=$("wcList"),atEnd=!L||L.scrollTop+L.clientHeight>=L.scrollHeight-30,val=$("wcIn")?$("wcIn").value:"",foc=document.activeElement&&document.activeElement.id==="wcIn";
  host.innerHTML=wcHTML();const n=$("wcList");if(n&&(atEnd||!keepScroll))n.scrollTop=n.scrollHeight;const i=$("wcIn");if(i){i.value=val;if(foc)i.focus();}}
/* the chat sits on the home screen, under the three big buttons */
{const _sh=showHome;showHome=function(){const r=_sh.apply(this,arguments);try{const inner=document.querySelector("#home .hm-inner");if(inner&&!$("wcHost")){const d=document.createElement("div");d.id="wcHost";d.className="wc-host";inner.appendChild(d);}
    /* sit just above the menu bar, and keep the big buttons clear of the chat bar */
    const bar=document.querySelector("#home .hm-bar"),h=bar?bar.offsetHeight:92;document.documentElement.style.setProperty("--hmBarH",h+"px");if(inner)inner.style.paddingBottom=`calc(${h+76}px + env(safe-area-inset-bottom,0px))`;
    wcPaint();wcPlace();}catch(e){}return r;};}
/* the closed chat bar sits halfway between the สร้างห้อง button and the menu bar; the open chat rises from just above the menu bar */
function wcPlace(){const host=$("wcHost"),home=$("home");if(!host||!home||home.hidden)return;
  const btns=document.querySelectorAll("#home .hm-main .hm-big"),last=btns[btns.length-1],bar=document.querySelector("#home .hm-bar");if(!last||!bar)return;
  const barTop=bar.getBoundingClientRect().top,gap=12;
  if(WC.open){host.style.bottom=`${Math.round(innerHeight-barTop+gap)}px`;return;}
  const mid=(last.getBoundingClientRect().bottom+barTop)/2,hh=host.offsetHeight||40;
  host.style.bottom=`${Math.max(Math.round(innerHeight-barTop+gap),Math.round(innerHeight-mid-hh/2))}px`;}
addEventListener("resize",()=>{try{wcPlace();}catch(e){}});
{const _hs=hideScreens;hideScreens=function(){if(WC.open)wcClose();return _hs.apply(this,arguments);};}
document.addEventListener("click",e=>{const b=e.target.closest("#wcHost [data-wc],#wcHost [data-wcu]");if(!b)return;e.preventDefault();
  if(b.dataset.wc==="open")wcOpen();else if(b.dataset.wc==="close")wcClose();else if(b.dataset.wc==="unmute"){wcSetMuted(new Set());wcPaint();}
  else if(b.dataset.wcu){const me=ONL.user&&ONL.user.uid;if(b.dataset.wcu===me)return;
    modalAsk("ซ่อนข้อความ?",`<p>ไม่แสดงข้อความของ <b>${esc(b.dataset.wcn||"คนนี้")}</b> ในเครื่องนี้</p>`,[["ยกเลิก",false],["ซ่อน",true,"primary"]]).then(v=>{if(!v)return;const s=wcMuted();s.add(b.dataset.wcu);wcSetMuted(s);wcPaint();});}});
document.addEventListener("submit",e=>{if(!e.target.closest("#wcHost [data-wcf]"))return;e.preventDefault();wcSend();});
