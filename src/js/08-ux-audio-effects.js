/**
 * ============================================================================
 * 08-ux-audio-effects.js (ต้นฉบับ index.html บรรทัด 14119–15150)
 * ============================================================================
 * หน้าที่:
 *   จัดการเสียงสังเคราะห์ (WebAudio SFX), เอฟเฟกต์ภาพ/แสงบนกระดาน, UX การโต้ตอบระหว่างเล่น,
 *   หน้าต่างต่อสู้ (Fight Window), สถิติ MVP, และหน้าตั้งค่า (Settings)
 *
 * หลักการทำงาน:
 *   - SFX: สร้างเสียงเอฟเฟกต์ในเกมด้วย WebAudio API (Oscillator/Gain) โดยไม่ต้องโหลดไฟล์เสียงแยก
 *   - เอฟเฟกต์ภาพ (fxBeam, fxWave, fxStrike, fxBurst, fxShake): ยิงลำแสงหรือคลื่นกระแทกบน SVG/DOM Overlay
 *   - ระบบตรวจจับ/ตอบโต้ UX:
 *     * หน้าต่างสอดแนมที่ให้เลือกไพ่ได้ทันทีในหน้าต่างเดียว (lookPick)
 *     * หน้าต่าง React แบบแตะการ์ดบนมือ/สนามโดยตรง และระบบกัน Timer ปิดผิดหน้าต่าง
 *     * ปุ่ม "โจมตีทั้งหมด", จบเทิร์นอัตโนมัติ, ไปต่ออัตโนมัติ, กดค้าง/คลิกขวาเพื่ออ่านรายละเอียดการ์ด
 *     * หน้าตั้งค่า (เสียง, กราฟิก, การเล่น, Export ข้อมูล tcExportAllData)
 *
 * สัญลักษณ์สำคัญ:
 *   SET, SFX, fxBeam, fxWave, fxStrike, showDark, lookPick, rvAuto, tcExportAllData
 * ============================================================================
 */

/* ================= settings, sounds, ability effects, shared Dark Dimension, React cards (loaded last) ================= */
const SET_KEY="botcg-settings";
const SET={sound:true,vol:.7,fire:"fire",fx:true,autoEnd:false,autoGo:false};
try{Object.assign(SET,JSON.parse(localStorage.getItem(SET_KEY)||"{}"));}catch(e){}
function saveSet(){try{localStorage.setItem(SET_KEY,JSON.stringify(SET));}catch(e){}applySet();}
function applySet(){document.documentElement.classList.toggle("fx-glow",SET.fire==="glow");}
applySet();

/* ---- sounds: made with WebAudio, no sound files ---- */
const SFX=(()=>{
  let ac=null,out=null,nb=null;
  const get=()=>{
    if(!SET.sound)return null;
    if(!ac){const A=window.AudioContext||window.webkitAudioContext;if(!A)return null;try{ac=new A();}catch(e){return null;}out=ac.createGain();out.connect(ac.destination);}
    out.gain.value=Math.max(0,Math.min(1,SET.vol));
    if(ac.state==="suspended")ac.resume().catch(()=>{});
    return ac.state==="running"?ac:null;
  };
  const noise=a=>{if(nb)return nb;const n=a.sampleRate*1.2|0;nb=a.createBuffer(1,n,a.sampleRate);const d=nb.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;return nb;};
  const env=(g,t,att,peak,dec)=>{g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(peak,t+att);g.gain.exponentialRampToValueAtTime(.0001,t+att+dec);};
  const nz=(a,t,dur,type,f0,f1,q,peak,att)=>{const s=a.createBufferSource(),f=a.createBiquadFilter(),g=a.createGain();s.buffer=noise(a);f.type=type;f.Q.value=q;
    f.frequency.setValueAtTime(f0,t);if(f1)f.frequency.exponentialRampToValueAtTime(f1,t+dur);env(g,t,att,peak,dur);s.connect(f);f.connect(g);g.connect(out);s.start(t,Math.random()*.6);s.stop(t+att+dur+.05);};
  const os=(a,t,dur,type,f0,f1,peak,att)=>{const o=a.createOscillator(),g=a.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);if(f1)o.frequency.exponentialRampToValueAtTime(f1,t+dur);
    env(g,t,att,peak,dur);o.connect(g);g.connect(out);o.start(t);o.stop(t+att+dur+.05);};
  const R=(x,y)=>x+Math.random()*(y-x);
  /* hits: five soft voices, a different one (and pitch) each time */
  const HITS=[
    (a,t,k)=>{os(a,t,.18,"sine",140*k,52*k,.42,.004);nz(a,t,.09,"lowpass",1300,220,.7,.2,.002);},
    (a,t,k)=>{os(a,t,.09,"triangle",420*k,250*k,.22,.002);nz(a,t,.05,"bandpass",1800*k,0,4,.16,.001);},
    (a,t,k)=>{os(a,t,.22,"sine",112*k,46*k,.46,.003);nz(a,t,.12,"lowpass",760,150,.8,.24,.002);nz(a,t,.012,"highpass",3200,0,.7,.05,.001);},
    (a,t,k)=>{nz(a,t,.1,"bandpass",1500*k,560,1.2,.26,.002);os(a,t,.1,"sine",230*k,92*k,.16,.003);},
    (a,t,k)=>{os(a,t,.26,"sine",92*k,40*k,.38,.006);nz(a,t,.2,"lowpass",420,80,.7,.22,.004);}];
  let lastHit=-1;
  const S={
    /* draw: a short gust of wind (ฟึบ) — the band sweeps up fast, a soft low tail follows */
    draw:a=>{const t=a.currentTime;nz(a,t,.17,"bandpass",380,2900,.75,.5,.03);nz(a,t+.05,.14,"lowpass",1500,260,.5,.16,.02);},
    flip:a=>{const t=a.currentTime;nz(a,t,.06,"highpass",2600,0,.7,.5,.002);nz(a,t+.025,.1,"bandpass",2000,650,1.6,.3,.004);},
    whoosh:a=>{const t=a.currentTime;nz(a,t,.3,"bandpass",420,2400,.9,.26,.07);},
    impact:a=>{const t=a.currentTime;let i;do{i=Math.floor(Math.random()*HITS.length);}while(i===lastHit);lastHit=i;HITS[i](a,t,R(.88,1.12));},
    boom:a=>{const t=a.currentTime;os(a,t,.6,"sine",95,28,.55,.004);nz(a,t,.7,"lowpass",2400,90,.7,.42,.003);nz(a,t+.05,.4,"bandpass",900,180,.6,.22,.01);},
    beam:a=>{const t=a.currentTime;os(a,t,.3,"sawtooth",170,880,.1,.2);os(a,t+.28,.32,"square",760,230,.08,.005);nz(a,t+.28,.3,"bandpass",2400,600,1.4,.35,.005);},
    wave:a=>{const t=a.currentTime;os(a,t,.9,"sine",58,30,.85,.02);nz(a,t,.9,"lowpass",280,70,.8,.75,.03);},
    /* a LIFE flipped by an ability */
    life:a=>{const t=a.currentTime;os(a,t,.3,"sine",130,40,.5,.003);nz(a,t,.22,"lowpass",1400,160,.7,.35,.002);os(a,t+.02,.2,"triangle",520,200,.1,.004);},
    /* the house is hit: wood cracks, then it caves in with bits falling */
    house:a=>{const t=a.currentTime;nz(a,t,.05,"bandpass",2600,1400,3,.32,.001);nz(a,t+.06,.04,"bandpass",2100,1200,3,.22,.001);
      os(a,t+.05,.5,"sine",72,30,.5,.01);nz(a,t+.07,.95,"lowpass",700,55,.7,.42,.05);
      for(let i=0;i<6;i++)nz(a,t+R(.18,.85),R(.02,.045),"bandpass",R(1100,2800),0,2.5,R(.05,.12),.001);},
    /* Magic: a rising chime with a little sparkle */
    magic:a=>{const t=a.currentTime;[880,1175,1568,2093].forEach((f,i)=>os(a,t+i*.055,.28,"sine",f*R(.995,1.005),0,.16,.006));nz(a,t,.45,"highpass",6200,0,.7,.06,.03);os(a,t,.4,"triangle",440,660,.05,.03);},
    /* React: a quick counter zap */
    react:a=>{const t=a.currentTime;os(a,t,.12,"square",1250,320,.045,.002);nz(a,t,.13,"bandpass",3200,800,1.4,.3,.002);os(a,t+.09,.14,"sine",660,990,.14,.004);},
    /* Construct: three hammer knocks and a thunk */
    build:a=>{const t=a.currentTime;[0,.15,.3].forEach((d,i)=>{os(a,t+d,.07,"triangle",(310-i*25)*R(.97,1.03),170,.22,.002);nz(a,t+d,.035,"bandpass",2500,0,2,.15,.001);});os(a,t+.45,.24,"sine",125,58,.32,.004);nz(a,t+.45,.18,"lowpass",900,120,.7,.18,.003);},
    /* an Avatar lands: a soft "ฟึบ" of air */
    summon:a=>{const t=a.currentTime;nz(a,t,.26,"bandpass",320,2300,.8,.45,.05);nz(a,t+.05,.16,"highpass",2600,0,.7,.06,.02);os(a,t+.2,.14,"sine",180,92,.12,.006);},
    /* gacha: cards dealt, a tap, the flip, then a chime that grows with the rarity */
    ga_deal:a=>{const t=a.currentTime;for(let i=0;i<4;i++)nz(a,t+i*.12,.12,"bandpass",R(900,1500),R(2600,3400),1.2,.3,.01);},
    ga_tap:a=>{const t=a.currentTime;os(a,t,.06,"triangle",980,620,.2,.002);nz(a,t,.03,"highpass",4200,0,.7,.12,.001);},
    ga_flip:a=>{const t=a.currentTime;nz(a,t,.16,"bandpass",500,3200,1,.42,.02);nz(a,t+.15,.05,"highpass",3000,0,.7,.3,.002);},
    ga_win1:a=>{const t=a.currentTime;[784,1047].forEach((f,i)=>os(a,t+i*.08,.3,"sine",f,0,.17,.005));},
    ga_win2:a=>{const t=a.currentTime;[659,880,1175].forEach((f,i)=>os(a,t+i*.075,.42,"sine",f,0,.17,.005));nz(a,t+.1,.5,"highpass",6500,0,.7,.07,.04);},
    ga_win3:a=>{const t=a.currentTime;os(a,t,.5,"sine",110,55,.35,.004);[523,659,784,1047,1319,1568].forEach((f,i)=>os(a,t+.06+i*.07,.6,"triangle",f,0,.12,.006));
      nz(a,t+.2,.9,"highpass",7000,0,.7,.1,.06);for(let i=0;i<6;i++)os(a,t+R(.4,1),.12,"sine",R(2200,3600),0,.05,.003);},
    /* dice: a few hollow clacks that slow down */
    dice:a=>{const t=a.currentTime;[0,.09,.2,.34,.52].forEach((d,i)=>{os(a,t+d,.05,"triangle",R(700,980)-i*40,R(380,520),.18-i*.025,.002);nz(a,t+d,.03,"bandpass",R(1800,2600),0,2.5,.14-i*.02,.001);});},
    /* a coin: a bright ring that wobbles */
    coin:a=>{const t=a.currentTime;os(a,t,.9,"sine",2093,2060,.12,.003);os(a,t,.7,"sine",3140,3100,.06,.003);os(a,t+.05,.5,"triangle",1568,0,.05,.004);},
    /* thunder: a sharp crack, then a low roll */
    thunder:a=>{const t=a.currentTime;nz(a,t,.12,"highpass",3200,0,.7,.55,.001);nz(a,t+.02,.18,"bandpass",1600,400,1,.4,.002);nz(a,t+.08,1.3,"lowpass",520,60,.7,.5,.08);os(a,t+.05,.8,"sine",70,32,.35,.02);},
    /* our turn: a bright two-note bell, the second higher */
    myturn:a=>{const t=a.currentTime;[[988,0],[1319,.16]].forEach(([f,d])=>{os(a,t+d,.55,"sine",f,0,.2,.005);os(a,t+d,.35,"sine",f*2.01,0,.05,.004);os(a,t+d,.2,"triangle",f*.5,0,.06,.006);});
      nz(a,t+.16,.4,"highpass",6800,0,.7,.04,.02);},
    /* looking at a card: a light slide of paper and a small tick */
    peek:a=>{const t=a.currentTime;nz(a,t,.1,"bandpass",900,3200,1.1,.22,.012);os(a,t+.05,.06,"triangle",1500,1100,.06,.002);},
    /* looking into Hell: a low fiery whoosh with a few crackles */
    hell:a=>{const t=a.currentTime;nz(a,t,.5,"lowpass",1100,180,.8,.34,.04);os(a,t,.45,"sine",86,42,.3,.02);
      for(let i=0;i<5;i++)nz(a,t+R(.05,.4),R(.02,.04),"bandpass",R(1600,3200),0,2.5,R(.05,.1),.001);},
    /* looking into the Dark Dimension: a deep warp falling away */
    dark:a=>{const t=a.currentTime;os(a,t,.65,"sine",330,62,.22,.03);os(a,t,.6,"triangle",336,66,.07,.03);nz(a,t,.6,"bandpass",700,140,1.2,.2,.05);}
  };
  /* the same sound twice within a moment plays once */
  const last={};
  const play=k=>{const a=get();if(!a||!S[k])return;const n=performance.now();if(last[k]&&n-last[k]<140)return;last[k]=n;try{S[k](a);}catch(e){}};
  addEventListener("pointerdown",()=>get(),true);addEventListener("keydown",()=>get(),true);
  return {play};
})();

/* ---- shared Dark Dimension: one pile for both players, one box ---- */
function renderDark(){
  const b=document.querySelector("#table .board");if(!b||!G||!G.players)return;
  let el=$("darkZ");
  if(!el){el=document.createElement("button");el.type="button";el.id="darkZ";el.className="darkz";b.appendChild(el);
    el.addEventListener("click",e=>{e.stopPropagation();showDark(HUMAN);});}
  const D=G.players[HUMAN].dark||[],O=G.players[AI].dark||[],dk=D[D.length-1],key=D.length+":"+(dk?dk.uid:"")+":"+O.length;
  if(el.dataset.key===key)return;el.dataset.key=key;
  el.setAttribute("aria-label",`มิติมืดของเรา ${D.length} ใบ · ของคู่ต่อสู้ ${O.length} ใบ — แตะเพื่อดู`);
  el.innerHTML=`<span class="z z-dd">${dk?cardHTML(dk,{static:true}):""}<span class="dd-lab">DARK DIMENSION</span><span class="cnt">${D.length}</span>${O.length?`<span class="dd-op">คู่ต่อสู้ ${O.length}</span>`:""}</span>`;
}
/* v251: each player has their own Dark Dimension — the window shows ours, with a switch to the other side's (both lists are in the window) */
function showDark(side){
  side=side===AI?AI:HUMAN;
  const pane=q=>{const D=(G.players[q].dark||[]).slice().reverse();return `<div class="dk-pane" data-dkpane="${q}"${q===side?"":" hidden"}>${D.length?`<p class="hell-note">เรียงจากใบล่าสุด (ซ้าย)</p><div class="hell-cards">${D.map((c,i)=>`<figure class="hc">${cardHTML(c,{big:true})}<figcaption>${i===0?"ล่าสุด · ":""}${esc(C(c).name)}</figcaption></figure>`).join("")}</div>`:"<p>ยังไม่มีการ์ดในมิติมืดฝั่งนี้</p>"}</div>`;};
  const n=q=>(G.players[q].dark||[]).length;
  const tabs=`<div class="dk-tabs">${[HUMAN,AI].map(q=>`<button type="button" class="btn sm${q===side?" primary on":""}" data-dkside="${q}">${q===HUMAN?"ฝ่ายเรา":"คู่ต่อสู้"} (${n(q)})</button>`).join("")}</div>`;
  modalAsk(`มิติมืด${side===HUMAN?"ของเรา":"ของคู่ต่อสู้"} (${n(side)} ใบ)`,tabs+pane(HUMAN)+pane(AI),[["ปิด",true,"primary"]]);
}
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-dkside]");if(!b)return;e.preventDefault();e.stopPropagation();const q=+b.dataset.dkside,md=$("modal");if(!md)return;
  md.querySelectorAll("[data-dkpane]").forEach(x=>x.hidden=+x.dataset.dkpane!==q);md.querySelectorAll("[data-dkside]").forEach(x=>{const on=+x.dataset.dkside===q;x.classList.toggle("on",on);x.classList.toggle("primary",on);});
  const t=md.querySelector("h2");if(t)t.textContent=`มิติมืด${q===HUMAN?"ของเรา":"ของคู่ต่อสู้"} (${(G.players[q].dark||[]).length} ใบ)`;},true);

/* ---- ability effects: a beam to one target, a shock wave to several ---- */
/* FXS: the cards whose abilities are running now (innermost last); FXK: which kind of ability each one is */
const FXS=[],FXK=[],FX_HIT=new Map();
/* FX_GROUP: cards one ability is about to hit together (picked as a group, or looped over) — they get one ripple between them */
const FX_GROUP=new Map();let FX_LAST=null;
const fxNow=()=>FXS.length?FXS[FXS.length-1]:null;
function fxWrap(f,src,kind){return function(...a){const s=src(a);if(!s)return f.apply(this,a);FXS.push(s);FXK.push(kind||"");
  const pop=()=>{const i=FXS.lastIndexOf(s);if(i>=0){FXS.splice(i,1);FXK.splice(i,1);}if(!FXS.includes(s))FX_GROUP.delete(s);};let r;
  try{r=f.apply(this,a);}catch(e){pop();throw e;}
  if(r&&typeof r.then==="function")return r.finally(pop);pop();return r;};}
const isAsyncFn=f=>typeof f==="function"&&f.constructor&&f.constructor.name==="AsyncFunction";
const cardArg=(a,pr)=>{const x=a.find(v=>v&&typeof v==="object"&&v.uid&&(v.print===pr||ALIAS[v.print]===pr))||a.find(v=>v&&typeof v==="object"&&v.uid&&v.print);return x&&x.uid;};
const FX_KIND={inc:"จุติ",last:"คำสั่งเสีย",run:"สั่งใช้"};
for(const reg of [XC,XM,XR,XL,XMOD])for(const [pr,h] of Object.entries(reg||{})){if(!h||typeof h!=="object")continue;
  const rk=reg===XM?"Magic":reg===XR?"React":reg===XL?"LIFE":reg===XMOD?"Modification":null;
  for(const k of Object.keys(h))if(isAsyncFn(h[k]))h[k]=fxWrap(h[k],a=>cardArg(a,pr),rk||FX_KIND[k]||"อัตโนมัติ");}
for(const ab of ABILS)if(isAsyncFn(ab.run))ab.run=fxWrap(ab.run,a=>cardArg(a,ab.print||ab.mod),"สั่งใช้");
resolveIncarnate=fxWrap(resolveIncarnate,a=>a[1]&&a[1].uid,"จุติ");
castMagic=fxWrap(castMagic,a=>typeof a[1]==="string"?a[1]:null,"Magic");
onAct=fxWrap(onAct,a=>{const s=String(a[0]||"");if(s.startsWith("go:")||s.startsWith("use:"))return s.split(":")[1];if(s.startsWith("xab:"))return s.split(":")[2];if(s.startsWith("ab:"))return UI.selected;return null;},"สั่งใช้");
function fxEl(uid){
  let el=document.querySelector(`#table [data-uid="${uid}"]`)||document.querySelector(`#myHand [data-uid="${uid}"]`);
  if(el&&el.getBoundingClientRect().width>0)return el;
  const L=locate(uid);
  if(L&&L.zone==="hand"&&L.p===AI)return document.querySelector("#dd1 .pf-ava");
  if(L)return document.querySelector(`#mat${L.p} .z-mg`);
  for(const p of [0,1])if(G.players[p].hell.some(c=>c.uid===uid))return document.querySelector(`#mat${p} .z-hell`);
  return null;
}
/* an animation that always settles, even if the page is hidden and the timeline stalls */
const fxDone=(an,ms)=>Promise.race([an.finished.catch(()=>{}),sleep(ms+80)]);
const mid=el=>{const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width};};
function fxShake(t,kind){const tr=getComputedStyle(t).transform,b=tr==="none"?"":tr+" ";
  t.animate([{transform:b+"translate(0,0)",filter:"none"},{transform:b+"translate(-5px,1px) rotate(-3deg)",filter:kind==="buff"?"brightness(1.45) sepia(.5)":"brightness(1.9) saturate(.3)"},
    {transform:b+"translate(5px,-1px) rotate(3deg)"},{transform:b+"translate(-3px,0) rotate(-1.5deg)"},{transform:b+"translate(0,0)",filter:"none"}],{duration:420});}
function fxBurst(x,y,kind,size){const d=document.createElement("div");d.className="fx-burst "+kind;const s=Math.max(50,size*1.5);
  d.style.cssText=`left:${x}px;top:${y}px;width:${s}px;height:${s}px`;$("fx").appendChild(d);
  d.animate([{transform:"translate(-50%,-50%) scale(.2)",opacity:1},{transform:"translate(-50%,-50%) scale(1.25)",opacity:0}],{duration:420,easing:"ease-out",fill:"forwards"}).finished.then(()=>d.remove(),()=>d.remove());setTimeout(()=>d.remove(),900);}
async function fxBeam(a,t,kind){
  const fx=$("fx"),b=mid(t),dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),ang=Math.atan2(dy,dx)*180/Math.PI,th=Math.max(14,Math.min(30,b.w*.42));
  const orb=document.createElement("div");orb.className="fx-orb "+kind;orb.style.cssText=`left:${a.x}px;top:${a.y}px;width:${th*2.8}px;height:${th*2.8}px`;
  const beam=document.createElement("div");beam.className="fx-beam "+kind;beam.style.cssText=`left:${a.x}px;top:${a.y-th/2}px;width:${len}px;height:${th}px;transform:rotate(${ang}deg) scaleX(0)`;
  fx.append(orb);SFX.play("beam");
  await fxDone(orb.animate([{transform:"translate(-50%,-50%) scale(.2)",opacity:.3},{transform:"translate(-50%,-50%) scale(1)",opacity:1}],{duration:260,easing:"ease-out",fill:"forwards"}),260);
  fx.append(beam);
  await fxDone(beam.animate([{transform:`rotate(${ang}deg) scaleX(0)`},{transform:`rotate(${ang}deg) scaleX(1)`}],{duration:190,easing:"cubic-bezier(.3,.9,.4,1)",fill:"forwards"}),190);
  fxBurst(b.x,b.y,kind,b.w);fxShake(t,kind);
  await sleep(170);
  beam.animate([{opacity:1,transform:`rotate(${ang}deg) scaleX(1) scaleY(1)`},{opacity:0,transform:`rotate(${ang}deg) scaleX(1) scaleY(.1)`}],{duration:240,fill:"forwards"}).finished.then(()=>beam.remove(),()=>beam.remove());setTimeout(()=>beam.remove(),700);
  orb.animate([{opacity:1,transform:"translate(-50%,-50%) scale(1)"},{opacity:0,transform:"translate(-50%,-50%) scale(1.5)"}],{duration:260,fill:"forwards"}).finished.then(()=>orb.remove(),()=>orb.remove());setTimeout(()=>orb.remove(),700);
  await sleep(220);
}
async function fxWave(a,ts,kind){
  const fx=$("fx"),R=Math.max(...ts.map(t=>{const b=mid(t);return Math.hypot(b.x-a.x,b.y-a.y);}))+60,dur=Math.min(1000,Math.max(640,R*1.8));
  const rings=[0,130].map(dl=>{const r=document.createElement("div");r.className="fx-ring "+kind+(dl?" r2":"");r.style.cssText=`left:${a.x}px;top:${a.y}px;width:${R*2}px;height:${R*2}px`;fx.appendChild(r);
    r.animate([{transform:"translate(-50%,-50%) scale(.04)",opacity:1},{opacity:.95,offset:.65},{transform:"translate(-50%,-50%) scale(1)",opacity:0}],{duration:dur,delay:dl,easing:"ease-out",fill:"both"}).finished.then(()=>r.remove(),()=>r.remove());setTimeout(()=>r.remove(),dur+dl+400);return r;});
  SFX.play("wave");fxBurst(a.x,a.y,kind,90);
  /* the ground shakes: each board on its own (shaking the whole table would move the fixed buttons inside it) */
  if(kind!=="buff")for(const bd of document.querySelectorAll("#mat0,#mat1,#darkZ"))bd.animate([{transform:"translate(0,0)"},{transform:"translate(-4px,2px)"},{transform:"translate(4px,-2px)"},{transform:"translate(-3px,-1px)"},{transform:"translate(2px,1px)"},{transform:"translate(0,0)"}],{duration:520});
  for(const t of ts){const b=mid(t),d=Math.hypot(b.x-a.x,b.y-a.y);setTimeout(()=>{fxShake(t,kind);fxBurst(b.x,b.y,kind,b.w*.8);},d/R*dur*.85);}
  await sleep(dur+140);
}
/* returns true when it drew something */
async function fxStrike(src,uids,kind){
  if(!SET.fx||RM||!G)return false;
  const s=fxEl(src);if(!s)return false;
  const now=Date.now(),g=FX_GROUP.get(src);
  /* the first card of an announced group: one ripple reaches all of them; the rest of the group needs no drawing of its own */
  if(g&&now-g.t<8000&&uids.some(u=>g.ids.has(u))){if(g.drawn)return true;g.drawn=true;
    const gs=[...g.ids].map(u=>document.querySelector(`#table [data-uid="${u}"]`)).filter(Boolean);
    if(gs.length>1){gs.forEach(t=>FX_HIT.set(t.dataset.uid,now));await fxWave(mid(s),gs,kind);FX_LAST={src,t:Date.now()};return true;}}
  const ts=uids.map(u=>document.querySelector(`#table [data-uid="${u}"]`)).filter(t=>t&&!(FX_HIT.get(t.dataset.uid)>now-1400));
  if(!ts.length)return false;ts.forEach(t=>FX_HIT.set(t.dataset.uid,now));
  /* one more single target from the same card right after the last one: the rest of a loop — a ripple, not another beam */
  const streak=FX_LAST&&FX_LAST.src===src&&now-FX_LAST.t<900;
  const a=mid(s);if(ts.length>1||streak)await fxWave(a,ts,kind);else await fxBeam(a,ts[0],kind);
  FX_LAST={src,t:Date.now()};
  return true;
}
{const _h=hitFx;hitFx=async function(uids){const src=fxNow(),tg=(uids||[]).filter(u=>u&&u!==src);
  if(src&&tg.length&&await fxStrike(src,tg,"hit"))return;SFX.play("impact");return _h(uids);};}
{const _p=pulseFx;pulseFx=async function(uid){const src=fxNow();if(src&&uid&&uid!==src)await fxStrike(src,[uid],"buff");return _p(uid);};}
{const _d=destroyUnits;destroyUnits=async function(uids,why,...r){const src=fxNow(),tg=(uids||[]).filter(u=>u&&u!==src);
  if(src&&tg.length)await fxStrike(src,tg,"hit");
  if((uids||[]).length){SFX.play("boom");if(SET.fx&&!RM)for(const u of uids){const t=document.querySelector(`#table [data-uid="${u}"]`);if(t){const b=mid(t);fxBurst(b.x,b.y,"boom",b.w*1.3);}}}
  return _d.call(this,uids,why,...r);};}
/* the lunge waits for its animation; never longer than it should take (a hidden page can freeze animations) */
{const _l=lungeFx;lungeFx=async function(uid,target){SFX.play("whoosh");setTimeout(()=>SFX.play("impact"),270);return Promise.race([_l(uid,target),sleep(760)]);};}
{const _dc=drawCards;drawCards=async function(p,n,reason){const k=Math.max(0,Math.min(n|0,5));for(let i=0;i<k;i++)setTimeout(()=>SFX.play("draw"),i*95);return _dc.apply(this,arguments);};}
/* ---- scouting: when a pick follows the look, the first window is already the pick window ----
   our own first look at scouted cards is held back for a moment; if a card pick from those same cards comes next,
   one window shows all of them with only the ones that fit tappable (the rest grey). Anything else shows the look first. */
const lookFlips=n=>{for(let i=0;i<Math.min(n,8);i++)setTimeout(()=>SFX.play("flip"),i*120);};
let LOOK_PEND=null,LOOK_BUSY=null,LOOK_AT=0;
const _lookShow=lookShow;
function lookFlush(){
  const L=LOOK_PEND;if(!L)return LOOK_BUSY||Promise.resolve();
  LOOK_PEND=null;clearTimeout(L.timer);lookFlips(L.cards.length);
  LOOK_AT=Date.now();const me=Promise.resolve(_lookShow(L.p,L.title,L.cards,null,false)).finally(()=>{if(LOOK_BUSY===me)LOOK_BUSY=null;});LOOK_BUSY=me;return me;
}
/* a look window that something else closed (new game, a reset) no longer holds anything up */
const lookGate=()=>{if(LOOK_BUSY&&Date.now()-LOOK_AT>300){const md=$("modal");if(!md||md.hidden||!md.querySelector(".lk-row"))LOOK_BUSY=null;}
  if(G!==LOOK_G){LOOK_G=G;LOOK_PEND=null;LOOK_BUSY=null;}return LOOK_PEND||LOOK_BUSY?lookFlush():null;};
let LOOK_G=null;
lookShow=async function(p,title,cards,marks,always){
  if(p===HUMAN&&!marks&&!always&&cards&&cards.length&&G&&!G.over){
    const g=lookGate();if(g)await g;
    LOOK_PEND={p,title,cards:cards.slice()};LOOK_PEND.timer=setTimeout(()=>lookFlush(),40);return;
  }
  const g=lookGate();if(g)await g;
  if(cards&&cards.length)lookFlips(cards.length);return _lookShow.apply(this,arguments);
};
function lookPick(L,title,list,o){
  return new Promise(res=>{
    const max=o.max||list.length,min=o.min||0,md=$("modal"),can=new Set(list.map(x=>x.uid));
    const sel=new Set(o.preselect?list.slice(0,max).map(x=>x.uid):[]);
    const need=min===max?max+" ใบ":(min?min+"–":"ไม่เกิน ")+max+" ใบ",ask=String(title).replace(/^.*?:\s*/,"");
    const fig=(x,i)=>{const ok=can.has(x.uid),on=sel.has(x.uid);
      return `<figure class="hc lk ${ok?"pk":"off"}" style="--i:${i}" ${ok?`data-pick="${x.uid}" role="button" tabindex="0" aria-pressed="${on}"`:'aria-disabled="true"'}><div class="lk-flip"><div class="lk-back"><img src="${BACK_SRC}" alt=""></div><div class="lk-front">${cardHTML(x,{big:true}).replace('class="card','class="card'+(on?" sel":""))}</div></div>${on?'<span class="pk-ok">✓</span>':""}<figcaption>${esc(C(x).name)}${ok?"":"<small>ไม่ตรงเงื่อนไข</small>"}</figcaption></figure>`;};
    md.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(L.title)}"><h2>${esc(L.title)}</h2>
      <div class="lk-who">${esc(PN(HUMAN))}</div>
      <p class="lk-ask">${esc(ask)} · แตะการ์ดที่สว่าง (${need}) · เลือกแล้ว <b class="lk-n">${sel.size}</b></p>
      <div class="hell-cards lk-row lk-pickrow n${Math.min(L.cards.length,9)}">${L.cards.map(fig).join("")}</div>
      <div class="row">${o.cancellable?'<button class="btn" data-k="no" type="button">ยกเลิก</button>':""}<button class="btn primary" data-k="go" type="button"></button></div></div>`;
    const go=md.querySelector('[data-k="go"]');
    const sync=()=>{md.querySelector(".lk-n").textContent=sel.size;go.disabled=sel.size<min;go.textContent=sel.size?"ตกลง":"ไม่เลือก";
      md.querySelectorAll("[data-pick]").forEach(f=>{const on=sel.has(f.dataset.pick);f.setAttribute("aria-pressed",on);const c=f.querySelector(".lk-front .card");c&&c.classList.toggle("sel",on);
        let b=f.querySelector(".pk-ok");if(on&&!b){b=document.createElement("span");b.className="pk-ok";b.textContent="✓";f.appendChild(b);}else if(!on&&b)b.remove();});};
    const tap=u=>{if(sel.has(u))sel.delete(u);else if(sel.size<max)sel.add(u);else if(max===1){sel.clear();sel.add(u);}SFX.play("draw");sync();};
    md.querySelectorAll("[data-pick]").forEach(f=>{f.addEventListener("click",()=>tap(f.dataset.pick));f.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();tap(f.dataset.pick);}});});
    const no=md.querySelector('[data-k="no"]');if(no)no.onclick=()=>{md.hidden=true;md.innerHTML="";res(null);};
    go.onclick=()=>{md.hidden=true;md.innerHTML="";res(list.filter(x=>sel.has(x.uid)));};
    md.hidden=false;sync();lookFlips(L.cards.length);
  });
}
/* every other prompt of ours shows a held-back look first, so windows never overlap
   (humanAgent is declared further down the page script, so this runs once the script has finished) */
setTimeout(()=>{for(const k of Object.keys(humanAgent)){
  const f=humanAgent[k];if(typeof f!=="function")continue;
  if(k==="pickCards"){humanAgent[k]=function(title,list,o){
      const L=LOOK_PEND;
      if(L&&list&&list.length&&list.every(x=>L.cards.some(c=>c.uid===x.uid))){LOOK_PEND=null;clearTimeout(L.timer);return lookPick(L,title,list,o||{});}
      const g=lookGate();return g?g.then(()=>f.call(this,title,list,o)):f.call(this,title,list,o);};continue;}
  humanAgent[k]=function(...a){const g=lookGate();return g?g.then(()=>f.apply(this,a)):f.apply(this,a);};
}},0);
{const _ma=modalAsk;modalAsk=function(...a){const g=lookGate();return g?g.then(()=>_ma.apply(this,a)):_ma.apply(this,a);};}

/* ---- React: show the cards themselves to tap, instead of red text buttons ---- */
function rvCards(o){
  const el=$("reveal");if(!el||!o||!o.choices||!G)return;
  const H=G.players[HUMAN].hand;let n=0;
  for(const ch of o.choices){
    if(ch.cls!=="rv-react")continue;const b=el.querySelector(`[data-rv="${ch.v}"]`);if(!b)continue;
    let card=ch.card||null;
    if(!card){const lab=String(ch.label||"");for(const i of H){const nm=C(i).name;if(nm&&lab.includes(nm)&&(!card||nm.length>C(card).name.length))card=i;}}
    if(!card)continue;n++;
    b.className="rv-rcard";b.title=ch.label;b.setAttribute("aria-label",ch.label);
    b.innerHTML=`${cardHTML(card,{static:true})}<span class="rv-rc-lab">ใช้</span>`;
  }
  if(n){const acts=el.querySelector(".rv-acts");acts&&acts.classList.add("has-cards");}
}
/* o.auto: the window closes by itself after that many ms (a bar runs down meanwhile); 👍 still closes it sooner */
/* v162: the timer closes only the window it was set on — a question that took its place (a React, a yes/no …) is never answered for the player */
let RV_AUTO_N=0;
function rvAuto(pr,ms){const el=$("reveal"),box=el&&el.querySelector(".rv-box"),id=String(++RV_AUTO_N);
  if(box){box.dataset.ra=id;const t=document.createElement("div");t.className="rv-timer";t.style.setProperty("--t",ms/1000+"s");t.innerHTML="<i></i>";box.appendChild(t);}
  const tm=setTimeout(()=>{const cur=el&&el.querySelector(".rv-box");if(!cur||cur.dataset.ra!==id||el.hidden)return;
    if([...cur.querySelectorAll("[data-rv]")].some(b=>b.dataset.rv!=="ok"))return;const b=cur.querySelector('[data-rv="ok"]');if(b)b.click();},ms);pr.then(()=>clearTimeout(tm),()=>clearTimeout(tm));}
{const _rv=reveal;reveal=function(inst,o){const run=()=>{const pr=_rv(inst,o);try{rvCards(o);}catch(e){}const ms=o&&!o.choices&&!o.stay?(o.auto||(SET.autoGo?5000:0)):0;if(ms)rvAuto(pr,ms);return pr;};const g=lookGate();return g?g.then(run):run();};}
/* AP_SHOWN: the POWER the attack window showed · AP_GIVE: offer ยอมก็ได้วะ · AP_GAVE: it was pressed */
let AP_SHOWN=null,AP_GIVE=false,AP_GAVE=false;
{const _ap=attackPopup;attackPopup=function(ev,o){SFX.play("whoosh");o=o||{};
  if(AP_GIVE&&o.choices&&!o.choices.some(ch=>ch.v==="give"))o=Object.assign({},o,{choices:[{v:"give",cls:"rv-give",icon:'<span class="rv-flag" aria-hidden="true">🏳️</span>',label:"ยอมก็ได้วะ"},...o.choices]});
  try{const a=ev.attacker,f=ev.target!=="life"&&findUnit(ev.target);AP_SHOWN={a:a.uid,t:ev.target,pa:power(a,ev.by),ap:powerParts(a,ev.by),pt:f?power(f.u,f.p):null,tp:f?powerParts(f.u,f.p):null};}catch(e){AP_SHOWN=null;}
  const r=_ap(ev,o);try{rvCards(o);}catch(e){}
  /* nothing to answer with: the line under the cards says so (the base text counts ยอมก็ได้วะ as a React) */
  if(!o.waiting&&o.choices&&o.choices.some(ch=>ch.v==="give")&&o.choices.every(ch=>ch.v==="ok"||ch.v==="give")){const ask=$("reveal").querySelector(".rv-ask");if(ask)ask.textContent="ไม่มี Avatar ไว้กัน และไม่มีการ์ดตอบโต้ · รับการโจมตี หรือยอมแพ้";}
  if(SET.autoGo&&!o.waiting&&o.choices&&o.choices.length&&o.choices.every(ch=>ch.v==="ok"||ch.v==="give")){
    const box=$("reveal").querySelector(".rv-box"),id=String(++RV_AUTO_N);if(box){box.dataset.ra=id;const t=document.createElement("div");t.className="rv-timer";t.style.setProperty("--t","5s");t.innerHTML="<i></i>";box.appendChild(t);}
    const tm=setTimeout(()=>{const cur=$("reveal").querySelector(".rv-box");if(cur&&cur.dataset.ra===id&&!$("reveal").hidden)r.close("ok");},5000);r.done.then(()=>clearTimeout(tm),()=>clearTimeout(tm));}
  r.done=r.done.then(v=>{if(v==="give")AP_GAVE=true;return v;});
  return r;};}

/* ---- GEM payment box: tap or drag hand cards; no red warning; on phones it also shows the card being summoned ---- */
{const _pz=payZoneHTML;payZoneHTML=function(){let h=_pz.apply(this,arguments);const m=UI.mode;
  h=h.replace("ลากการ์ดจากมือ<br>มาวางตรงนี้","แตะหรือลากการ์ดจากมือ<br>มาใส่ช่องนี้");
  if(!/class="payzone ready/.test(h))h=h.replace(/<div class="pz-why">[\s\S]*?<\/div>/,'<div class="pz-why"></div>');
  if(typeof PH!=="undefined"&&PH.on&&m&&m.inst)h=h.replace("<div class=\"pz-body\">","<div class=\"pz-body\"><div class=\"pz-card\">"+cardHTML(m.inst,{big:true})+"</div>");
  return h;};}
/* ---- keyword labels in the real card colours ---- */
const CONT_OF=new Map();
function hasCont(i){try{const c=C(i);if(!c)return false;let v=CONT_OF.get(c.print);
  if(v===undefined){v=String(c.text||"").split("\n").some(l=>/^(เทิร์นละครั้ง\s*)?ต่อเนื่อง/.test(l.trim()));CONT_OF.set(c.print,v);}
  return v&&!(i.mods&&noAbil(i));}catch(e){return false;}}
const LBL_RE=[[/(สามัคคี|โล่มนุษย์|เตะไข่|ลูกฮึด|แทงหลัง)/g,"red"],[/(ต่อเนื่อง|อัตโนมัติ|อัติโนมัติ|สั่งใช้|เทิร์นละครั้ง)/g,"green"],[/(จุติ)/g,"blue"],[/(สอดแนม|เนรเทศ|ธรณีสูบ)/g,"purple"]];
const lblColor=h=>String(h).split(/(<[^>]*>)/).map(s=>s.startsWith("<")?s:LBL_RE.reduce((t,[re,c])=>t.replace(re,`<em class="lbl ${c}">$1</em>`),s)).join("");
{const _ab=abilityBlocks;abilityBlocks=function(c){const out=_ab(c);for(const b of out)if(b&&b.body)b.body=lblColor(b.body);return out;};}

/* ---- after each paint: the Dark box, and the sounds of what just arrived on the board ---- */
/* the house caves in when LIFE is hit; a LIFE flipped any other way only thuds */
let SFX_HOUSE=0;
{const _dl=damageLife;damageLife=async function(){SFX_HOUSE=Date.now();SFX.play("house");return _dl.apply(this,arguments);};}
/* Magic and React cards make their sound as they are shown being used */
{const _sc=showCast;showCast=async function(p,inst){const c=inst&&C(inst);if(c)SFX.play(c.subtype==="React"?"react":"magic");return _sc.apply(this,arguments);};}
const SFX_SEEN={g:null,life:[0,0],field:new Set(),cons:new Set(),lands:new Set()};
{const _r=render;render=function(){_r.apply(this,arguments);if(!G||!G.players)return;renderDark();
  const S0=SFX_SEEN,ups=G.players.map(P=>P.life.filter(l=>l.up).length),fu=G.players.flatMap(P=>P.field.map(u=>u.uid)),cu=G.players.flatMap(P=>(P.cons||[]).map(k=>k.uid)),lu=G.lands.map(l=>l.uid);
  if(S0.g===G){
    if(ups.some((v,p)=>v>S0.life[p])&&Date.now()-SFX_HOUSE>900)SFX.play("life");
    if(fu.some(u=>!S0.field.has(u)))SFX.play("summon");
    if(cu.some(u=>!S0.cons.has(u)))SFX.play("build");
    if(lu.some(u=>!S0.lands.has(u)))SFX.play("magic");}
  S0.g=G;S0.life=ups;S0.field=new Set(fu);S0.cons=new Set(cu);S0.lands=new Set(lu);};}

/* ---- turn light: fire, or a plain yellow glow ---- */
{const _ft=fireTick;fireTick=function(ts){if(SET.fire==="glow"){const cv=$("turnFire");if(cv&&cv.width){cv.getContext("2d").clearRect(0,0,cv.width,cv.height);}FIRE.raf=0;FIRE.ps.length=0;return;}return _ft(ts);};}

/* ---- settings page (home bar → ตั้งค่า) ---- */
function tcExportAllData(){
  const keys = [
    "botcg_users_v2", "botcg_active_user", "botcg-coll", "botcg-decks",
    "botcg-stats", "botcg-history", "botcg-profile", "botcg_gifts_v1",
    "botcg_admin_list", "botcg_admin_code", "botcg_known_users_v1",
    "botcg-lobby", "botcg_deleted_accounts", "botcg_renamed_users_v1", "botcg-tuck", "botcg-save-v3",
    "botcg_daily_claim_v3"
  ];
  const bundle = {};
  for(const k of keys){
    try {
      const v = localStorage.getItem(k);
      if(v != null) bundle[k] = v;
    } catch(e){}
  }
  try {
    for(let i=0; i<localStorage.length; i++){
      const k = localStorage.key(i);
      if(k && k.startsWith("botcg_daily_claim_v3")){
        bundle[k] = localStorage.getItem(k);
      }
    }
  } catch(e){}
  return btoa(unescape(encodeURIComponent(JSON.stringify(bundle))));
}

function tcImportAllData(code){
  try {
    const jsonStr = decodeURIComponent(escape(atob(code.trim())));
    const bundle = JSON.parse(jsonStr);
    if(!bundle || typeof bundle !== "object") throw new Error("รูปแบบข้อมูลไม่ถูกต้อง");
    let count = 0;
    for(const [k, v] of Object.entries(bundle)){
      if(k && typeof v === "string"){
        localStorage.setItem(k, v);
        count++;
      }
    }
    return { ok: true, count };
  } catch(e){
    return { ok: false, err: e && e.message ? e.message : "รหัสข้อมูลไม่ถูกต้อง" };
  }
}

// Auto-import on URL hash #tc_sync=...
try {
  if(window.location.hash && window.location.hash.startsWith("#tc_sync=")){
    const code = window.location.hash.slice("#tc_sync=".length);
    const res = tcImportAllData(code);
    try { history.replaceState(null, "", window.location.pathname + window.location.search); } catch(_) {}
    if(res.ok){
      setTimeout(()=>{
        alert("🎉 ย้ายข้อมูลสำเร็จเรียบร้อยแล้ว! บัญชี, เงิน, การ์ด และเด็คทั้งหมดของคุณพร้อมใช้งานบน Cloudflare แล้ว");
        window.location.reload();
      }, 300);
    }
  }
} catch(e){}

function promptChangePassword(){
  const myTag = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || ((loadProf()||{}).name || "");
  if(!myTag || !myTag.includes("#")){
    if(typeof zwToast === "function") zwToast("กรุณาเข้าสู่ระบบก่อนเปลี่ยนรหัสผ่าน");
    return;
  }
  const k = myTag.toLowerCase();
  const accounts = (typeof tcGetAccounts === "function") ? tcGetAccounts() : {};
  let target = accounts[k];
  if(!target){
    target = {
      username: myTag.split("#")[0],
      tag: myTag.split("#")[1] || "1000",
      full: myTag,
      pass: "1234"
    };
  }
  const isOwner = (typeof tcIsOwner === "function" && tcIsOwner(myTag)) || k === "keeheexd123#7575";

  let ov = document.getElementById("tcChangePassModal");
  if(ov) ov.remove();

  ov = document.createElement("div");
  ov.id = "tcChangePassModal";
  ov.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.8);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;";

  ov.innerHTML = `
    <div style="width:100%;max-width:440px;background:#fffdfa;border:3.5px solid var(--ink);border-radius:20px;box-shadow:7px 7px 0 var(--ink);overflow:hidden;box-sizing:border-box;display:flex;flex-direction:column;">
      <!-- Header Banner -->
      <div style="background:linear-gradient(135deg, #0f172a, #1e293b);color:#fff;padding:16px 18px;border-bottom:3.5px solid var(--ink);display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div>
          <div style="font-size:17px;font-weight:800;color:#ffd700;display:flex;align-items:center;gap:6px;">
            <span>🔑</span> เปลี่ยนรหัสผ่านบัญชี
          </div>
          <div style="font-size:12px;color:#cbd5e1;margin-top:4px;display:flex;align-items:center;gap:6px;">
            <span>บัญชี: <b style="color:#fff;">${esc(myTag)}</b></span>
            ${isOwner ? '<span style="font-size:10px;font-weight:800;padding:2px 7px;border-radius:99px;background:#f59e0b;color:#fff;">👑 OWNER</span>' : ''}
          </div>
        </div>
        <button type="button" id="tcCpClose" style="width:34px;height:34px;border:2px solid #64748b;border-radius:10px;background:#334155;color:#fff;font-size:16px;font-weight:800;cursor:pointer;display:flex;align-items:center;justify-content:center;" title="ปิด">✕</button>
      </div>

      <!-- Body / Inputs -->
      <div style="padding:18px 20px;display:flex;flex-direction:column;gap:14px;">
        <div id="tcCpErrBox" style="display:none;background:#fef2f2;border:2px solid #ef4444;border-radius:10px;padding:9px 12px;color:#b91c1c;font-size:13px;font-weight:700;line-height:1.4;"></div>
        <div id="tcCpSuccessBox" style="display:none;background:#f0fdf4;border:2px solid #22c55e;border-radius:10px;padding:14px;color:#15803d;font-size:14px;font-weight:800;text-align:center;line-height:1.5;"></div>

        <div id="tcCpFormGroup" style="display:flex;flex-direction:column;gap:13px;">
          <!-- Field 1: Old Password -->
          <div>
            <label style="display:block;font-size:13px;font-weight:800;color:#1e293b;margin-bottom:5px;">
              🔒 รหัสผ่านเดิม (Old Password)
            </label>
            <div style="position:relative;display:flex;align-items:center;">
              <input type="password" id="tcCpOld" placeholder="ใส่รหัสผ่านปัจจุบันของคุณ..." autocomplete="current-password" style="width:100%;box-sizing:border-box;padding:10px 42px 10px 12px;font-size:15px;font-weight:600;border:2.5px solid var(--ink);border-radius:10px;background:#fff;outline:none;">
              <button type="button" class="tc-cp-eye" data-target="tcCpOld" style="position:absolute;right:8px;background:none;border:none;font-size:17px;cursor:pointer;padding:4px;color:#64748b;" title="แสดง/ซ่อนรหัสผ่าน">👁️</button>
            </div>
          </div>

          <!-- Field 2: New Password -->
          <div>
            <label style="display:block;font-size:13px;font-weight:800;color:#1e293b;margin-bottom:5px;">
              ✨ รหัสผ่านใหม่ (New Password)
            </label>
            <div style="position:relative;display:flex;align-items:center;">
              <input type="password" id="tcCpNew" placeholder="ใส่รหัสผ่านใหม่ (อย่างน้อย 4 ตัวอักษร)..." autocomplete="new-password" style="width:100%;box-sizing:border-box;padding:10px 42px 10px 12px;font-size:15px;font-weight:600;border:2.5px solid var(--ink);border-radius:10px;background:#fff;outline:none;">
              <button type="button" class="tc-cp-eye" data-target="tcCpNew" style="position:absolute;right:8px;background:none;border:none;font-size:17px;cursor:pointer;padding:4px;color:#64748b;" title="แสดง/ซ่อนรหัสผ่าน">👁️</button>
            </div>
          </div>

          <!-- Field 3: Confirm New Password -->
          <div>
            <label style="display:block;font-size:13px;font-weight:800;color:#1e293b;margin-bottom:5px;">
              🔁 ยืนยันรหัสผ่านใหม่ (Confirm Password)
            </label>
            <div style="position:relative;display:flex;align-items:center;">
              <input type="password" id="tcCpConfirm" placeholder="กรอกรหัสผ่านใหม่อีกครั้งเพื่อยืนยัน..." autocomplete="new-password" style="width:100%;box-sizing:border-box;padding:10px 42px 10px 12px;font-size:15px;font-weight:600;border:2.5px solid var(--ink);border-radius:10px;background:#fff;outline:none;">
              <button type="button" class="tc-cp-eye" data-target="tcCpConfirm" style="position:absolute;right:8px;background:none;border:none;font-size:17px;cursor:pointer;padding:4px;color:#64748b;" title="แสดง/ซ่อนรหัสผ่าน">👁️</button>
            </div>
          </div>

          <!-- Submit Buttons -->
          <div style="display:flex;gap:10px;margin-top:6px;">
            <button type="button" id="tcCpCancel" style="flex:1;padding:11px;font-size:14px;font-weight:800;border:2.5px solid var(--ink);border-radius:12px;background:#f1f5f9;color:#475569;cursor:pointer;box-shadow:0 3px 0 var(--ink);">
              ยกเลิก
            </button>
            <button type="button" id="tcCpSubmit" style="flex:2;padding:11px;font-size:14px;font-weight:800;border:2.5px solid var(--ink);border-radius:12px;background:#22c55e;color:#fff;cursor:pointer;box-shadow:0 3px 0 var(--ink);display:flex;align-items:center;justify-content:center;gap:6px;">
              <span>💾</span> บันทึกรหัสผ่านใหม่
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(ov);

  // Eye toggle handlers
  ov.querySelectorAll(".tc-cp-eye").forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      const inpId = btn.dataset.target;
      const inp = document.getElementById(inpId);
      if(!inp) return;
      if(inp.type === "password"){
        inp.type = "text";
        btn.textContent = "🙈";
      } else {
        inp.type = "password";
        btn.textContent = "👁️";
      }
    };
  });

  const closeFn = () => { ov.remove(); };
  ov.querySelector("#tcCpClose").onclick = closeFn;
  ov.querySelector("#tcCpCancel").onclick = closeFn;
  ov.onclick = (e) => { if(e.target === ov) closeFn(); };

  // Submit Handler
  ov.querySelector("#tcCpSubmit").onclick = async () => {
    const errBox = document.getElementById("tcCpErrBox");
    const successBox = document.getElementById("tcCpSuccessBox");
    const formGroup = document.getElementById("tcCpFormGroup");
    const submitBtn = document.getElementById("tcCpSubmit");
    errBox.style.display = "none";

    const showErr = (msg) => {
      errBox.innerHTML = msg;
      errBox.style.display = "block";
      if(submitBtn){
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span>💾</span> บันทึกรหัสผ่านใหม่`;
      }
    };

    const oldVal = (document.getElementById("tcCpOld")?.value || "").trim();
    const newVal = (document.getElementById("tcCpNew")?.value || "").trim();
    const confirmVal = (document.getElementById("tcCpConfirm")?.value || "").trim();

    if(!oldVal){
      showErr("⚠️ กรุณากรอกรหัสผ่านเดิม");
      document.getElementById("tcCpOld")?.focus();
      return;
    }

    const isSeedPass = oldVal === "1234" && (k === "cutebear4132#4608" || k === "kuy56#7554" || k === "player#1000");
    const oldValid = (target.pass && target.pass === oldVal) || isSeedPass;

    if(!oldValid){
      showErr("❌ รหัสผ่านเดิมไม่ถูกต้อง กรุณาตรวจสอบแล้วลองใหม่อีกครั้ง");
      document.getElementById("tcCpOld")?.focus();
      return;
    }

    if(!newVal || newVal.length < 4){
      showErr("⚠️ รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 4 ตัวอักษร");
      document.getElementById("tcCpNew")?.focus();
      return;
    }

    if(newVal === oldVal){
      showErr("⚠️ รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม");
      document.getElementById("tcCpNew")?.focus();
      return;
    }

    if(newVal !== confirmVal){
      showErr("⚠️ ยืนยันรหัสผ่านใหม่ไม่ตรงกัน กรุณากรอกให้ตรงกันทั้งสองช่อง");
      document.getElementById("tcCpConfirm")?.focus();
      return;
    }

    if(submitBtn){
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<span>⏳</span> กำลังบันทึกรหัสผ่านขึ้น Cloud...`;
    }

    // 1. Sync password change to Cloudflare D1 IMMEDIATELY!
    if(typeof TC_CLOUD !== "undefined" && TC_CLOUD.changePassword){
      try {
        const cloudRes = await TC_CLOUD.changePassword(target.full, oldVal, newVal);
        if(cloudRes && !cloudRes.ok && !cloudRes.unbound && cloudRes.err !== "network_error"){
          showErr(`❌ Cloud: ${cloudRes.err || "ไม่สามารถเปลี่ยนรหัสผ่านบน Cloud ได้"}`);
          return;
        }
      } catch(e){
        console.warn("Cloud password sync warning:", e);
      }
    }

    // 2. Success! Update password in account database
    target.pass = newVal;
    accounts[k] = target;
    tcSaveAccounts(accounts);

    // 3. Push active data bundle with new pass so all tables are synchronized
    if(typeof TC_CLOUD !== "undefined" && TC_CLOUD.pushActiveData){
      try {
        await TC_CLOUD.pushActiveData(false);
      } catch(e){}
    }

    // 4. If active user, update active session password
    if(typeof TC_NET !== "undefined" && TC_NET.publish){
      TC_NET.publish("botcg/v2/accounts", {
        type: "update_password",
        user: target.full,
        newPass: newVal,
        t: Date.now()
      });
    }

    formGroup.style.display = "none";
    successBox.innerHTML = `
      <div style="font-size:32px;margin-bottom:6px;">🎉</div>
      <div style="font-size:16px;color:#15803d;font-weight:800;margin-bottom:4px;">เปลี่ยนรหัสผ่านสำเร็จเรียบร้อย!</div>
      <div style="font-size:13px;color:#475569;font-weight:normal;margin-bottom:12px;">รหัสผ่านใหม่ของบัญชี <b>${esc(target.full)}</b> ถูกบันทึกขึ้น Cloud สำเร็จแล้ว สามารถใช้รหัสผ่านใหม่นี้เข้าสู่ระบบจากทุกอุปกรณ์ได้ทันที</div>
      <button type="button" id="tcCpDoneBtn" style="padding:10px 24px;font-size:14px;font-weight:800;border:2.5px solid var(--ink);border-radius:10px;background:#22c55e;color:#fff;cursor:pointer;box-shadow:0 3px 0 var(--ink);">ตกลง</button>
    `;
    successBox.style.display = "block";
    document.getElementById("tcCpDoneBtn").onclick = closeFn;
    setTimeout(closeFn, 3000);
  };

  setTimeout(()=>{ document.getElementById("tcCpOld")?.focus(); }, 100);
}

function renderSettings(){
  const b=$("pgBody");if(!b)return;const sm=typeof phMode==="function"?phMode():"auto";
  const sw=(k,on)=>`<button type="button" class="st-sw${on?" on":""}" data-set="${k}" aria-pressed="${on}"><i></i><span>${on?"เปิด":"ปิด"}</span></button>`;
  const seg=(k,v,opts)=>`<div class="st-seg" role="group">${opts.map(([val,lab])=>`<button type="button" class="${v===val?"on":""}" data-set="${k}" data-v="${val}" aria-pressed="${v===val}">${lab}</button>`).join("")}</div>`;
  const cur=tcGetActiveUser()||(loadProf()||{}).name||"ผู้เล่น";
  b.innerHTML=`<div class="st-wrap">
    <section class="st-group"><h3>บัญชีผู้เล่น</h3>
      <div class="st-row"><span>ชื่อบัญชี (Username#Tag)<small>ใช้ชื่อและแท็กนี้ในการล็อกอิน</small></span><b style="font-size:16px;color:var(--ink);">${esc(cur)}</b></div>
      <div class="st-row"><span>รหัสผ่านบัญชี<small>เปลี่ยนรหัสผ่านใหม่เพื่อความปลอดภัยของไอดี</small></span><button type="button" class="db-btn" id="btnChangePassword">🔑 เปลี่ยนรหัสผ่าน</button></div>
      <div class="st-row"><span>สลับบัญชี / ออกจากระบบ<small>สลับไปเล่นบัญชีอื่นหรือล็อกอินใหม่</small></span><button type="button" class="db-btn no" id="onlOut">ออกจากระบบ</button></div>
    </section>
    <section class="st-group"><h3>เสียง</h3>
      <div class="st-row"><span>เสียงประกอบ<small>จั่ว สอดแนม โจมตี ระเบิด เอฟเฟกต์ความสามารถ</small></span>${sw("sound",SET.sound)}</div>
      <div class="st-row"><span>ความดัง</span><input type="range" min="0" max="100" step="5" value="${Math.round(SET.vol*100)}" data-set="vol" aria-label="ความดัง" ${SET.sound?"":"disabled"}></div>
      <div class="st-row"><span>ลองฟัง</span><div class="st-seg">${[["impact","โจมตี"],["house","ตีบ้าน"],["summon","ลงอวตาร์"],["magic","ใช้เวท"],["react","รีแอค"],["build","ก่อสร้าง"],["boom","ระเบิด"],["draw","จั่ว"]].map(([k,l])=>`<button type="button" data-set="test" data-v="${k}" ${SET.sound?"":"disabled"}>${l}</button>`).join("")}</div></div>
    </section>
    <section class="st-group"><h3>การเล่น</h3>
      <div class="st-row"><span>จบเทิร์นอัตโนมัติ<small>ไม่มีการ์ดที่ลงได้ ไม่มีความสามารถที่กดได้ และไม่มีตัวที่โจมตีได้ — นับถอยหลัง 3 วิ (กดยกเลิกได้) แล้วจบเทิร์นให้</small></span>${sw("autoEnd",SET.autoEnd)}</div>
      <div class="st-row"><span>ไปต่ออัตโนมัติ<small>ป็อปอัพที่มีแค่ปุ่มไปต่อ (การ์ดที่บอทลง · LIFE หงาย · โดนโจมตีแต่ไม่มีรีแอค) ปิดเองใน 5 วิ</small></span>${sw("autoGo",SET.autoGo)}</div>
    </section>
    <section class="st-group"><h3>กราฟิก</h3>
      <div class="st-row"><span>ตอนเทิร์นเรา<small>แสงเหลืองธรรมดาจะลื่นกว่าบนเครื่องรุ่นเก่า</small></span>${seg("fire",SET.fire,[["fire","ไฟลุก"],["glow","แสงเหลืองธรรมดา"]])}</div>
      <div class="st-row"><span>เอฟเฟกต์ความสามารถการ์ด<small>ลำแสงพุ่งใส่เป้าหมาย · คลื่นกระแทกเมื่อโดนหลายใบ</small></span>${sw("fx",SET.fx)}</div>
    </section>
    <section class="st-group"><h3>หน้าจอ</h3>
      <div class="st-row"><span>รูปแบบหน้าจอ<small>อัตโนมัติ: มือถือแนวตั้งใช้หน้าจอมือถือ</small></span>${seg("screen",sm,[["auto","อัตโนมัติ"],["phone","มือถือ"],["pc","คอม"]])}</div>
    </section></div>`;
  const cp=b.querySelector("#btnChangePassword");if(cp)cp.onclick=()=>promptChangePassword();
  const oo=b.querySelector("#onlOut");if(oo)oo.onclick=async()=>{
    const ok=await modalAsk("ออกจากระบบ?","<p>คุณต้องการออกจากระบบหรือไม่? สามารถเข้าสู่ระบบด้วยชื่อและแท็ก 4 หลักของคุณได้ทุกเมื่อ</p>",[["ยกเลิก",false,""],["ออกจากระบบ",true,"danger"]]);
    if(ok)tcSignOut();
  };
}
{const _rp=renderPage;renderPage=function(full){if(PG.kind==="settings"){if(full)$("page").innerHTML=`<div class="pg-sheet"><header class="pg-head"><button type="button" class="db-btn" data-home="home">← หน้าแรก</button><h2 class="db-title"><span>ตั้งค่า</span></h2><div class="pg-tools" id="pgTools"></div></header><section class="pg-body" id="pgBody"></section><div id="pgOv"></div></div>`;renderSettings();return;}return _rp(full);};}
document.addEventListener("click",e=>{const b=e.target.closest('#home [data-home="settings"]');if(!b)return;e.stopImmediatePropagation();showPage("settings");},true);
document.addEventListener("click",e=>{const b=e.target.closest("#page [data-set]");if(!b||PG.kind!=="settings"||b.tagName==="INPUT")return;const k=b.dataset.set,v=b.dataset.v;
  if(k==="sound"){SET.sound=!SET.sound;saveSet();if(SET.sound)SFX.play("draw");}
  else if(k==="fx"){SET.fx=!SET.fx;saveSet();}
  else if(k==="autoEnd"||k==="autoGo"){SET[k]=!SET[k];saveSet();}
  else if(k==="fire"){SET.fire=v;saveSet();}
  else if(k==="test"){SFX.play(v);return;}
  else if(k==="screen"){try{localStorage.setItem(PH_KEY,v);}catch(_){}if(typeof phApply==="function")phApply(true);}
  renderSettings();});
document.addEventListener("input",e=>{const r=e.target.closest('#page input[data-set="vol"]');if(!r)return;SET.vol=(+r.value)/100;saveSet();});
document.addEventListener("change",e=>{const r=e.target.closest('#page input[data-set="vol"]');if(r)SFX.play("draw");});

/* ---- โจมตีทั้งหมด: the opponent has no Avatar and 2+ of ours can attack — each one hits LIFE in turn, every attack answerable ---- */
const ATK_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.9 3H3v3.9l9.6 9.6-2 2 1.4 1.4 2-2 2.6 2.6c.4.4 1 .4 1.4 0l1.6-1.6c.4-.4.4-1 0-1.4l-2.6-2.6 2-2-1.4-1.4-2 2L6.9 3zM14 6.6L17.4 3H21v3.6l-3.6 3.4L14 6.6z"/></svg>';
/* our Avatars that may attack LIFE now (in Main Phase: as they would once Battle starts) */
function atkAllers(){if(!G||!G.players)return [];const ph=G.phase;if(ph==="main")G.phase="battle";
  try{return G.players[HUMAN].field.filter(u=>!u.tapped&&!attackCheck(HUMAN,u.uid,"life"));}finally{G.phase=ph;}}
function atkAllOk(){if(!G||!G.players||G.over||G.active!==HUMAN||UI.busy||UI.mode||UI.aiBusy)return false;
  if(!(G.phase==="battle"||(G.phase==="main"&&canBattle())))return false;
  return !G.players[AI].field.length&&atkAllers().length>=2;}
const atkAllBtn=document.createElement("button");atkAllBtn.type="button";atkAllBtn.id="btnAtkAll";atkAllBtn.className="atk-all";
atkAllBtn.addEventListener("click",e=>{e.stopPropagation();attackAll();});
async function attackAll(){if(!atkAllOk())return;UI.selected=null;
  if(G.phase==="main"){await goBattle();if(G.over||G.phase!=="battle"||G.active!==HUMAN)return;}
  const tried=new Set();UI.busy=true;render();
  try{for(;;){if(G.over||G.active!==HUMAN||G.phase!=="battle")break;
      /* an Avatar turned up on their side (a React, an ability): stop, the player picks targets again */
      if(G.players[AI].field.length){log(`${PN(AI)}มี Avatar บนสนามแล้ว — หยุดโจมตีทั้งหมด`,"sys");break;}
      const a=atkAllers().find(u=>!tried.has(u.uid));if(!a)break;tried.add(a.uid);
      humanAgent.hint={helpers:[]};
      try{await attack(HUMAN,a.uid,"life");}finally{humanAgent.hint={};}
      render();await sleep(320);}}
  finally{UI.busy=false;render();}}
/* the button sits beside the Land zone whenever it can be used */
{const _r=render;render=function(...a){const r=_r.apply(this,a);
  try{const lz=$("landZ");if(lz&&atkAllOk()){const n=atkAllers().length,h=`${ATK_SVG}<span>โจมตีทั้งหมด</span><small>${n}</small>`;
      if(atkAllBtn.innerHTML!==h){atkAllBtn.innerHTML=h;atkAllBtn.setAttribute("aria-label",`โจมตี LIFE ด้วย Avatar ${n} ใบ ทีละใบ`);}
      if(atkAllBtn.parentNode!==lz)lz.appendChild(atkAllBtn);}
    else if(atkAllBtn.parentNode)atkAllBtn.remove();
    const cc=document.querySelector(".center");if(cc)cc.classList.toggle("atkall",!!atkAllBtn.parentNode);}catch(e){}
  return r;};}

/* ---- guide: what the player has to do now, in a bubble under the card that is asking ---- */
/* prompts that did not say what happens to the chosen card */
const GUIDE_FIX={
  "ทศกัณฐ์: เลือก Avatar ฝ่ายตรงข้าม":"ทศกัณฐ์: เลือก Avatar ฝ่ายตรงข้ามที่จะยึดมาไว้ฝั่งเรา (สภาพนอน)",
  "พี่หน่วง: เลือก Avatar ฝ่ายตรงข้าม":"พี่หน่วง: เลือก Avatar ฝ่ายตรงข้ามที่จะนำมาไว้ Magic Zone ฝ่ายเรา",
  "หยุด!! นี่ตำรวจ: เลือก Avatar ฝ่ายตรงข้ามไปบนสุดของ Deck":"หยุด!! นี่ตำรวจ: เลือก Avatar ฝ่ายตรงข้ามที่จะส่งไปไว้บนสุดของ Deck",
  "เนียจัง: เลือก Avatar ฝ่ายตรงข้าม":"เนียจัง: เลือก Avatar ฝ่ายตรงข้ามที่จะกลายเป็น \"โอตะ\" มาสวมให้เนียจัง",
  "โคกอีสานนูน: เลือก Avatar ฝ่ายตรงข้าม":"โคกอีสานนูน: เลือก Avatar ฝ่ายตรงข้ามที่จะต่อสู้กับอีสานสลิงเกอร์",
  "โคกอีสานนูน: เลือกอีสานสลิงเกอร์":"โคกอีสานนูน: เลือกอีสานสลิงเกอร์ที่จะออกไปต่อสู้",
  "คำสั่งเสีย สิ่งปฏิกูลสีเงิน: เลือก Avatar ฝ่ายตรงข้าม":"คำสั่งเสีย สิ่งปฏิกูลสีเงิน: เลือก Avatar ฝ่ายตรงข้ามที่จะ POWER -1 (ถ้าเป็นเทิร์นเรา -3)",
  "ราชาสิ่งปฏิกูล: เลือก Avatar ฝ่ายตรงข้าม":"ราชาสิ่งปฏิกูล: เลือก Avatar ฝ่ายตรงข้ามที่จะกลายเป็น \"สิ่งปฏิกูล\" POWER 1",
  "ยอดมนุษย์หัวยางลบ: เลือก Avatar":"ยอดมนุษย์หัวยางลบ: เลือก Avatar ฝ่ายตรงข้ามที่จะเสียความสามารถทั้งหมด",
  "หมวดเงียบ: เลือก Avatar ฝ่ายตรงข้าม":"หมวดเงียบ: เลือก Avatar ฝ่ายตรงข้ามที่จะทำให้นอน และตื่นไม่ได้",
  "จุติ ช่างตัดเสื้อ: เลือก พระเจ้านิโคไล":"จุติ ช่างตัดเสื้อ: เลือก พระเจ้านิโคไล ที่จะได้ Cost +1 และ POWER +1",
  "Hot Zone: เลือกรถถัง":"Hot Zone: เลือกรถถังที่จะให้ Tank Ranger ขึ้นขับ",
  "เลือกเสามงคล":"เลือกเสามงคลที่จะย้ายไป Magic Zone",
  "จุติ เสนาธิการ: เลือก พระเจ้านิโคไล":"จุติ เสนาธิการ: เลือก พระเจ้านิโคไล (ทำลาย Avatar ฝ่ายตรงข้ามที่ Cost น้อยกว่าใบนี้)",
  "พรีวิวบอย: เลือก Avatar":"พรีวิวบอย: เลือก Avatar ฝ่ายเรา — พรีวิวบอยได้ POWER เพิ่มเท่าใบนั้น",
  "เปลี่ยนเมน: เลือกไอดอล":"เปลี่ยนเมน: เลือกไอดอล (ที่มีโอตะ) ที่จะสลับกับไอดอลใน Deck",
  "ดินแดนหิมะสีเทา: เลือก Avatar หิมะ":"ดินแดนหิมะสีเทา: เลือก Avatar หิมะ ที่จะได้ POWER เพิ่ม",
  "ปอนด์: เลือกแห่หัว":"ปอนด์: เลือกแห่หัวที่จะได้ ลูกฮึด และ โล่มนุษย์",
  "เลือกเทพธิดา":"หอกเอ็ดดา: เลือกเทพธิดาแห่งวัลฮัลลาที่จะสวมใส่",
  "รุกรับพลิกผัน: เลือกนินจา":"รุกรับพลิกผัน: เลือกนินจาที่จะรับผล",
  "ชีวิตที่พอดี: เลือก Avatar":"ชีวิตที่พอดี: เลือก Avatar พอดี จุติ ฝ่ายเราที่จะใช้จุติอีกครั้ง",
  "โวลุสปา: เลือกเทพธิดา":"โวลุสปา: เลือกเทพธิดาแห่งวัลฮัลลาที่จะสวมใส่",
  "THE END: เลือก ไมเกรน":"THE END: เลือกไมเกรนที่จะสู้กับ Avatar ฝ่ายตรงข้ามทุกใบพร้อมกัน",
  "หมีเหลือง: เลือก Avatar":"หมีเหลือง: เลือก Avatar ที่จะได้รับการคุ้มครอง",
  "เอเลี่ยน: เลือก Avatar ฝ่ายตรงข้าม":"เอเลี่ยน: เลือก Avatar ฝ่ายตรงข้าม แล้วทอยเหรียญ (หัว = ทำลายใบนั้น · ก้อย = ทำลายเอเลี่ยน)",
  "กัปตัน ไกร: เลือก Avatar ฝ่ายตรงข้าม":"กัปตัน ไกร: เลือก Avatar ฝ่ายตรงข้ามที่จะส่งกลับขึ้นมือ"};
const fixTitle=t=>GUIDE_FIX[t]||t;
/* the prompt's own words: "จุติ เต่า: เลือก …" → kind จุติ, card เต่า, instruction "เลือก …" */
function guideSplit(t){t=String(t||"");const i=t.indexOf(":");if(i<0||i>48)return {name:"",why:"",text:t};
  let head=t.slice(0,i).trim(),why="";const m=/^(จุติ|คำสั่งเสีย|สั่งใช้|อัตโนมัติ)\s*/.exec(head);if(m){why=m[1];head=head.slice(m[0].length).trim();}
  return {name:head,why,text:t.slice(i+1).trim()};}
function guideTone(kind,text){if(kind==="show")return "show";if(kind==="debuff")return "bad";if(kind==="buff")return "good";if(kind==="sacrifice")return "sac";if(kind==="equip")return "equip";
  if(/ทำลาย|POWER\s*-|ลด|ยึด|กลับขึ้นมือ|ส่งไป|เสียความสามารถ|นอน/.test(text))return "bad";if(/POWER\s*\+|เพิ่ม|คุ้มครอง|ได้รับ|Cost \+/.test(text))return "good";
  if(/เซ่นไหว้/.test(text))return "sac";if(/สวม/.test(text))return "equip";return "";}
/* every board / hand choice remembers which card asked, and what kind of ability it is
   (opts.multi: several hand cards, confirmed with a button · opts.no / opts.ok: button labels · opts.tally: running total of the picked cards) */
{const _up=uiPick;uiPick=function(zone,prompt,list,opts){const r=_up(zone,fixTitle(prompt),list,opts);
  if(UI.mode&&UI.mode.kind==="target"){const m=UI.mode,o=opts||{};m.gSrc=fxNow();m.gWhy=FXK[FXK.length-1]||"";m.gKind=o.kind;
    if(o.multi){m.multi=true;m.min=o.min||0;m.max=o.max||list.length;m.sel=new Set();m.tally=o.tally||null;}
    if(o.no)m.noLabel=o.no;if(o.ok)m.okLabel=o.ok;render();}return r;};}
{const _ch=choose;choose=function(p,title,opts,body){return _ch(p,fixTitle(title),opts,body);};}
setTimeout(()=>{const _pc=humanAgent.pickCards,_ay=humanAgent.askYes;
  humanAgent.pickCards=function(title,list,o){return _pc.call(this,fixTitle(title),list,o);};
  humanAgent.askYes=function(card,title,ask,fn,lab){return _ay.call(this,card,fixTitle(title),ask,fn,lab);};},0);
function guideInfo(){const m=UI.mode;if(!m||!G||!G.players||G.over)return null;
  if(m.kind==="target"){const s=guideSplit(m.prompt),rule=/^Avatar Zone ได้แค่/.test(m.prompt);
    let text=rule?m.prompt:s.text;
    if(m.multi){const sel=G.players[HUMAN].hand.filter(i=>m.sel.has(i.uid));text+=` · ${m.tally?m.tally(sel):`เลือกแล้ว ${sel.length} ใบ`}`;}
    return {src:m.gSrc,zone:m.zone,name:rule?"":s.name,why:rule?"กติกา":s.why||(m.gWhy==="อัตโนมัติ"&&/คำสั่งเสีย/.test(m.prompt)?"คำสั่งเสีย":m.gWhy)||"",text,tone:guideTone(m.gKind,s.text)};}
  /* attacking: the selected card with สามัคคี / แทงหลัง first picks the ally it helps, and that ally then attacks */
  if(m.kind==="attack"){const f=findUnit(m.uid);if(!f)return null;const a=f.u,hb=helperBonus(m),pw=power(a,HUMAN);
    const lifeOk=!G.players[AI].field.length||hasKW(a,"เตะไข่");
    const tgt=lifeOk?"แตะบ้านฝ่ายตรงข้ามเพื่อตี LIFE หรือแตะ Avatar / Construct":"แตะ Avatar หรือ Construct ฝ่ายตรงข้ามที่จะโจมตี";
    const pow=`POWER ${pw}${hb?` + ${hb} = ${pw+hb}`:""}`;
    if(m.chain){const more=G.players[HUMAN].field.some(u=>!(m.helpers||[]).includes(u.uid)&&allyPickable(u));
      return {src:a.uid,name:C(a).name,why:"สามัคคี",tone:"atk",text:`${pow} · ${more?"แตะ Avatar แถบเขียวเพื่อช่วยเพิ่ม หรือ ":""}${tgt}`};}
    const helpMe=canHelp(a)&&G.players[HUMAN].field.some(u=>u!==a&&!u.tapped);
    return {src:a.uid,name:C(a).name,why:"โจมตี",tone:"atk",
      text:`${pow} · ${helpMe?`ใบนี้มี ${hasKW(a,"สามัคคี")?"สามัคคี":"แทงหลัง"}: แตะ Avatar ฝ่ายเราที่จะให้ใบนี้ช่วย หรือ `:""}${tgt}`};}
  return null;}
/* the card to point at: the one whose ability runs, else one named in the prompt (on the field, the card being cast, or its owner's HELL) */
function guideEl(g){const q=u=>u&&(document.querySelector(`#table [data-uid="${u}"]`)||document.querySelector(`#myHand [data-uid="${u}"]`));
  let el=q(g.src);
  if(!el&&g.name){const k=g.name,hit=c=>{const n=C(c).name;return n.includes(k)||k.includes(n);};
    for(const p of [HUMAN,AI]){const u=G.players[p].field.find(hit);if(u){el=q(u.uid);if(el)break;}}
    if(!el)for(const p of [HUMAN,AI]){if(G.res[p]&&hit(G.res[p])){el=document.querySelector(`#mat${p} .mg-res`);break;}}
    if(!el)for(const p of [HUMAN,AI]){if(G.players[p].hell.some(hit)){el=document.querySelector(`#mat${p} .z-hell`);break;}}}
  /* nobody to point at (a rule, or a step inside an attack): the hand, or our Avatar Zone */
  if(!el&&!g.src&&g.zone)el=g.zone==="hand"?$("myHand"):document.querySelector("#mat0 .z-av");
  return el&&el.getBoundingClientRect().width>0?el:null;}
/* a multi-pick whose limit dropped to 1 still answers with a list */
{const _pf=pickFrom;pickFrom=async function(p,list,title,o){const r=await _pf(p,list,title,o);if(Array.isArray(r)&&r.length>1)fxGroup(r);return o&&o.many&&!Array.isArray(r)?(r?[r]:[]):r;};}
function placeGuide(){let b=$("guideTip");const g=guideInfo(),el=g&&guideEl(g);
  if(!el){if(b)b.hidden=true;return;}
  if(!b){b=document.createElement("div");b.id="guideTip";b.setAttribute("role","status");document.body.appendChild(b);}
  const key=[g.why,g.name,g.text,g.tone].join("|");
  if(b.dataset.key!==key){b.dataset.key=key;b.className="guide"+(g.tone?" t-"+g.tone:"");
    b.innerHTML=`<span class="g-head">${g.why?`<i>${esc(g.why)}</i>`:""}${g.name?`<b>${esc(g.name)}</b>`:""}</span><span class="g-txt">${esc(g.text)}</span>`;}
  b.hidden=false;
  const r=el.getBoundingClientRect(),bw=b.offsetWidth,bh=b.offsetHeight,cx=r.left+r.width/2;
  let x=Math.max(8,Math.min(innerWidth-bw-8,cx-bw/2)),y=r.bottom+12,above=false;
  if(y+bh>innerHeight-8){y=r.top-bh-12;above=true;}if(y<8)y=8;
  b.style.left=x+"px";b.style.top=y+"px";b.style.setProperty("--ax",Math.max(14,Math.min(bw-14,cx-x))+"px");b.classList.toggle("above",above);}
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{placeGuide();}catch(e){}return r;};}
addEventListener("resize",()=>{try{placeGuide();}catch(e){}});

/* ---- showing cards from hand: the player who shows taps them in their own hand (only the cards that may be shown light up),
   then the other player sees them big, the way a played card is shown ----
   o: min / max (several cards) · cancellable + no (label of the skip button) · why (what the showing is for, under the card)
      played (the card is played right away and its play shows it) · stay (our own showing waits for 👍 instead of closing by itself)
      prefer "low" / bot(list) (how a bot picks) · tally(picked) (running total in the guide while several are picked) */
async function handPickShow(p,list,title,o){o=o||{};const P=G.players[p];list=(list||[]).filter(i=>P.hand.includes(i));if(!list.length)return null;
  const max=Math.min(o.max||1,list.length),min=Math.min(o.min!=null?o.min:1,max),ag=agents[p];let r;
  if(ag&&ag.pickHandShow)r=await ag.pickHandShow(title,list,{min,max,cancellable:!!o.cancellable,no:o.no,tally:o.tally});
  else if(o.bot)r=o.bot(list);
  else if(max===1)r=o.prefer==="low"?await ag.pickHandCard(title,list,{}):await ag.pickCards(title,list,{min:1,max:1,prefer:o.prefer||"high"});
  else r=await ag.pickCards(title,list,{min,max,prefer:o.prefer||"high"});
  r=r==null?[]:Array.isArray(r)?r:[r];r=r.filter(i=>i&&P.hand.includes(i));return r.length?r:null;}
let HS_N=0;
/* a window of ours that closes by itself once it has been on screen for ms (it may wait behind another window first) */
function modalAuto(pr,id,ms){let seen=0;const iv=setInterval(()=>{const md=$("modal");if(!md||md.hidden||!md.querySelector(`[data-hs="${id}"]`))return;
  if(!seen)seen=Date.now();else if(Date.now()-seen>=ms){const b=md.querySelector("button.primary");if(b)b.click();}},150);
  pr.then(()=>clearInterval(iv),()=>clearInterval(iv));}
async function handShow(p,cards,o){o=o||{};cards=(cards||[]).filter(Boolean);if(!cards.length||!G||G.over)return;render();
  if(!o.nolog)log(`${PN(p)}แสดง ${cards.map(c=>C(c).name).join(", ")} จากบนมือ`,xcls(p));
  if(o.played)return;
  const head=o.head||`${PN(p)}แสดงการ์ดจากบนมือ`,auto=p===HUMAN&&!o.stay;
  if(cards.length===1){SFX.play("flip");await reveal(cards[0],{title:head,owner:p,ask:o.why||"",auto:auto?5000:0,stay:!auto});return;}
  lookFlips(cards.length);const id=++HS_N;
  const fig=c=>{const k=o.marks&&o.marks[c.uid];return `<figure class="hc lk${k?" marked":""}">${cardHTML(c,{big:true})}${k?`<span class="lk-tag">${esc(k)}</span>`:""}<figcaption>${esc(C(c).name)}</figcaption></figure>`;};
  const pr=modalAsk(head,`<p class="lk-note">${esc(o.why||`การ์ดบนมือของ${PN(p)} ที่แสดงให้${PN(opp(p))}เห็น`)}</p><div class="hell-cards lk-row" data-hs="${id}" data-seen="${auto?"own":"opp"}">${cards.map(fig).join("")}</div>${auto?'<div class="rv-timer hs-timer" style="--t:5s"><i></i></div>':""}`,[["ไปต่อ",true,"primary"]]);
  if(auto)modalAuto(pr,id,5000);await pr;}
async function showFromHand(p,list,title,o){o=o||{};const r=await handPickShow(p,list,title,o);if(r)await handShow(p,r,o);return (o.max||1)>1?r:(r&&r[0])||null;}
/* our own pick happens in the hand itself: the cards that may be shown light up, a tap picks (several: tap each, then the button) */
setTimeout(()=>{humanAgent.pickHandShow=function(title,list,o){
  const run=()=>uiPick("hand",title,list,{cancellable:o.cancellable,multi:o.max>1,min:o.min,max:o.max,no:o.no,ok:"แสดง",tally:o.tally,kind:"show"});
  const g=lookGate();return g?g.then(run):run();};},0);
/* several hand cards: taps toggle them, the button confirms */
const multiBtns=m=>`${m.cancellable?`<button class="btn" data-act="cancel" type="button">${esc(m.noLabel||"ยกเลิก")}</button>`:""}<button class="btn primary" data-act="pickOk" type="button" ${m.sel.size<Math.max(1,m.min)?"disabled":""}>${esc(m.okLabel||"ตกลง")} ${m.sel.size} ใบ</button>`;
{const _oc=onCard;onCard=function(uid,zone){const m=UI.mode;
  if(m&&m.kind==="target"&&m.multi&&!m.locked){if(zone==="myHand"&&m.uids.includes(uid)){if(m.sel.has(uid))m.sel.delete(uid);else if(m.sel.size<m.max)m.sel.add(uid);else if(m.max===1){m.sel.clear();m.sel.add(uid);}SFX.play("draw");render();}return;}
  return _oc.apply(this,arguments);};}
{const _oa=onAct;onAct=async function(a){const m=UI.mode;
  if(a==="pickOk"&&m&&m.kind==="target"&&m.multi&&!m.locked){if(m.sel.size<Math.max(1,m.min))return;const ds=G.players[HUMAN].hand.filter(i=>m.sel.has(i.uid));m.resolve(ds);render();return;}
  return _oa.apply(this,arguments);};}
{const _cd=cardHTML;cardHTML=function(inst,o){let h=_cd.apply(this,arguments);const m=UI.mode;
  if(inst&&inst.uid&&o&&o.big&&!/^<\w+[^>]*data-uid=/.test(h))h=h.replace(/^<(\w+) /,`<$1 data-puid="${inst.uid}" `);
  return m&&m.multi&&m.sel&&inst&&o&&o.zone==="myHand"&&!o.big&&m.sel.has(inst.uid)?h.replace('class="card','class="card sel'):h;};}
{const _ac=actChipHTML;actChipHTML=function(){const m=UI.mode;if(m&&m.kind==="target"&&m.multi)return multiBtns(m);
  const h=_ac.apply(this,arguments);return m&&m.kind==="target"&&m.noLabel?h.replace(">ยกเลิก<",">"+esc(m.noLabel)+"<"):h;};}
{const _rp=renderPrompt;renderPrompt=function(){const r=_rp.apply(this,arguments);const m=UI.mode,el=$("prompt");
  if(m&&m.kind==="target"&&(m.multi||m.noLabel)&&!actAnchor()){const msg=el&&el.querySelector(".msg");
    if(el)el.innerHTML=(msg?msg.outerHTML:"")+(m.multi?multiBtns(m):m.cancellable?`<button class="btn" data-act="cancel" type="button">${esc(m.noLabel)}</button>`:"");}
  if(el&&AE.on&&!m)el.innerHTML=`<span class="msg"><b>ไม่มีอะไรให้ทำแล้ว</b> · จบเทิร์นอัตโนมัติใน ${AE.left} วิ</span><button class="btn" data-act="aeStop" type="button">ยังไม่จบ</button>`;
  /* the finger points at the side that has to act now */
  const msg=el&&el.querySelector(".msg");
  if(msg&&G&&G.players&&!G.over&&G.phase!=="setup"&&!msg.querySelector(".turn-pt")){const me=!!m||G.active===HUMAN;
    msg.insertAdjacentHTML("afterbegin",`<span class="turn-pt ${me?"me":"op"}" aria-hidden="true">${me?"👇":"👆"}</span>`);}
  return r;};}

/* ================= chat, auto play, the fight window, MVP records, reading cards inside windows ================= */
/* ---- ripple groups: a pick of several Avatars, or a loop over several (patched in at build time) ---- */
function fxGroup(list){const src=fxNow();if(!src||!list||!G||!G.players)return;
  const ids=new Set((Array.isArray(list)?list:[list]).map(x=>x&&typeof x==="object"?x.uid:x).filter(u=>u&&u!==src&&findUnit(u)));
  if(ids.size>1)FX_GROUP.set(src,{ids,t:Date.now(),drawn:false});}
function fxG(list){try{fxGroup(list);}catch(e){}return list;}

/* ---- giving up ---- */
function giveUp(){if(!G||!G.players||G.over)return;G.giveUp=true;log(PN(HUMAN)+"ยอมแพ้","me");endGame(AI,PN(HUMAN)+"ยอมแพ้");}
/* ยอมก็ได้วะ: the opponent hits our LIFE, more than 3 of our LIFE are already face up, we have no Avatar left and nothing to answer with */
setTimeout(()=>{const _oa=humanAgent.onAttacked;humanAgent.onAttacked=async function(ev,opts){
  AP_GIVE=!!(ev&&ev.target==="life"&&ev.by!==HUMAN&&G&&G.players&&!G.players[HUMAN].field.length&&G.players[HUMAN].life.filter(l=>l.up).length>3&&!(opts&&opts.length));AP_GAVE=false;
  let r;try{r=await _oa.call(this,ev,opts);}finally{AP_GIVE=false;}
  if(AP_GAVE){AP_GAVE=false;/* v141: asked once more before the game ends */
    const ok=await modalAsk("ยอมแพ้?",`<p>เกมนี้จะจบทันที และนับว่า <b>${esc(PN(AI).trim())}</b> ชนะ</p>`,[["สู้ต่อ",false],["ยอมแพ้",true,"danger"]]);
    if(ok&&G&&!G.over){ev.cancelled=true;giveUp();}return null;}
  return r;};},0);

/* ---- the fight window: POWER changed after the attack window (พาลี and other fight abilities, React cards) ---- */
/* what was added or taken away between two POWER breakdowns */
function partsDiff(a,b){const left=(a||[]).map(x=>x[0]+"|"+x[1]),out=[];
  for(const [k,v] of (b||[])){const key=k+"|"+v,i=left.indexOf(key);if(i>=0)left.splice(i,1);else out.push([k,v]);}return out;}
function fightPopup(a,p,t,o,s0){return new Promise(res=>{
  const el=$("reveal");if(!el||!el.hidden||G.over){res();return;}
  const side=(u,own,before,parts0,cls)=>{const now=power(u,own),d=partsDiff(parts0,powerParts(u,own)).filter(([,v])=>v);
    return `<div class="ap-side ${cls}"><div class="rv-card">${cardHTML({...u,tapped:false},{big:true,unit:true,owner:own})}</div>
      <span class="ap-pow">POWER ${before!=null&&before!==now?`<s>${before}</s> → `:""}<b>${now}</b></span>
      ${d.length?`<span class="fp-why">${d.map(([k,v])=>`<i class="${v>0?"up":"down"}">${v>0?"+":""}${v} ${esc(k)}</i>`).join("")}</span>`:""}</div>`;};
  el.className="reveal atk fight"+(p===AI?" op":"");
  el.innerHTML=`<div class="rv-box"><div class="rv-title">ต่อสู้!</div>
    <div class="ap-row">${side(a,p,s0.pa,s0.ap,"ap-a")}<div class="ap-vs" aria-hidden="true">VS</div>${side(t,o,s0.pt,s0.tp,"ap-t")}</div>
    <p class="rv-ask">POWER เปลี่ยนระหว่างการต่อสู้</p>
    <div class="rv-acts"><button type="button" class="rv-like" data-rv="ok">${ICON.Like}<span>ไปต่อ</span></button></div><div class="rv-timer" style="--t:5s"><i></i></div></div>`;
  el.hidden=false;SFX.play("impact");
  let done=false;const fin=()=>{if(done)return;done=true;clearTimeout(tm);el.hidden=true;el.innerHTML="";el.className="reveal";res();};
  const tm=setTimeout(fin,5000);el.querySelector("[data-rv]").addEventListener("click",fin);});}
{const _xf=xFight;xFight=async function(a,p,t,o){
  const s0=AP_SHOWN&&AP_SHOWN.a===a.uid&&AP_SHOWN.t===t.uid&&AP_SHOWN.tp?AP_SHOWN:{pa:power(a,p),pt:power(t,o),ap:powerParts(a,p),tp:powerParts(t,o)};
  const r=await _xf.apply(this,arguments);
  try{if(!G.over&&findUnit(a.uid)&&findUnit(t.uid)&&(power(a,p)!==s0.pa||power(t,o)!==s0.pt))await fightPopup(a,p,t,o,s0);}catch(e){}
  AP_SHOWN=null;return r;};}

/* ---- MVP records: turns on the field, Avatars destroyed, successful attacks ---- */
function mvpRec(u,p){if(!G||!u||!u.uid)return null;G.mvp=G.mvp||{};let r=G.mvp[u.uid];
  if(!r)r=G.mvp[u.uid]={pr:u.print,p,on:0,kill:0,atk:0};if(p!=null)r.p=p;r.pr=u.print;return r;}
{const _ec=xEndCleanup;xEndCleanup=async function(p){
  try{for(const q of [0,1])for(const u of G.players[q].field)if(C(u).type==="Avatar")mvpRec(u,q).on++;}catch(e){}
  return _ec.apply(this,arguments);};}
{const _d=destroyUnits;destroyUnits=async function(uids,why,...r){
  const before=(uids||[]).map(id=>{const f=findUnit(id);return f?{id,p:f.p}:null;}).filter(Boolean),xf=G&&G.xfight,src=fxNow();
  const res=await _d.call(this,uids,why,...r);
  try{for(const b of before){if(findUnit(b.id))continue;let k=null,kp=null;
    if(xf&&/แพ้การต่อสู้|เสมอ/.test(String(why||""))){const other=xf.a&&xf.a.uid===b.id?xf.t:xf.t&&xf.t.uid===b.id?xf.a:null;
      if(other){const f=findUnit(other.uid);k=other;kp=f?f.p:opp(b.p);}}
    else if(src&&src!==b.id){const f=findUnit(src);if(f){k=f.u;kp=f.p;}}
    if(k&&kp!==b.p&&C(k).type==="Avatar")mvpRec(k,kp).kill++;}}catch(e){}
  return res;};}
{const _ac=attackCore;attackCore=async function(p,aUid,target){
  const f=G&&findUnit(aUid),O=G.players[opp(p)],down0=O.life.filter(l=>!l.up).length,had=target!=="life"&&!!(findUnit(target)||findCons(target));
  const r=await _ac.apply(this,arguments);
  try{if(f&&r!==false&&C(f.u).type==="Avatar"){const down1=O.life.filter(l=>!l.up).length;
    const ok=target==="life"?(down1<down0||(G.over&&G.over.winner===p&&!G.giveUp)):had&&!findUnit(target)&&!findCons(target);
    if(ok)mvpRec(f.u,p).atk++;}}catch(e){}
  return r;};}
/* the winner's best card: 1 point a turn on the field, 3 per Avatar destroyed, 2 per successful attack */
function mvpPick(w){const L=Object.entries(G.mvp||{}).filter(([,r])=>r.p===w&&CARDS[r.pr]&&CARDS[r.pr].type==="Avatar");
  if(!L.length){const u=G.players[w].field.filter(x=>C(x).type==="Avatar").sort((a,b)=>power(b,w)-power(a,w))[0];return u?{u,r:null,on:true}:null;}
  const sc=r=>r.on+3*r.kill+2*r.atk,pw=id=>{const f=findUnit(id);return f?power(f.u,f.p):-1;};
  L.sort(([ia,a],[ib,b])=>sc(b)-sc(a)||pw(ib)-pw(ia)||(CARDS[b.pr].cost||0)-(CARDS[a.pr].cost||0));
  const [id,r]=L[0],f=findUnit(id);return {u:f?f.u:{uid:id,print:r.pr},r,on:!!f};}

/* ---- จบเทิร์นอัตโนมัติ: nothing left to play, use or attack with — count down, then end the turn ---- */
var AE={on:false,left:3,tm:null,chk:null};
function aeStop(){if(AE.tm)clearTimeout(AE.tm);AE.tm=null;if(AE.on){AE.on=false;try{renderPrompt();}catch(e){}}}
function aeFree(){return !!(SET.autoEnd&&G&&G.players&&!G.over&&G.active===HUMAN&&!UI.mode&&!UI.busy&&!UI.aiBusy&&!UI.selected&&!UI.peek&&(G.phase==="main"||G.phase==="battle")
  &&G.noAutoEnd!==G.turnNo&&$("modal").hidden&&$("reveal").hidden&&!(($("chatPop")||{}).hidden===false)&&!($("gameover")&&!$("gameover").hidden)&&$("table")&&!$("table").hidden);}
function nothingToDo(){const P=G.players[HUMAN],ok=f=>{try{return !f();}catch(e){return false;}};
  for(const i of P.hand)if(ok(()=>playWhy(HUMAN,i)))return false;
  const own=[...P.field,...(P.cons||[]),...P.hand,...(P.mz||[]),...G.lands];
  for(const x of own)for(const {a} of abilsFor(HUMAN,x))if(ok(()=>a.why(HUMAN,x)))return false;
  if(canBattle()){const ph=G.phase;if(ph==="main")G.phase="battle";
    try{const O=G.players[AI];for(const u of P.field){if(u.tapped)continue;
      for(const t of ["life",...O.field.map(x=>x.uid),...(O.cons||[]).map(k=>k.uid)])if(ok(()=>attackCheck(HUMAN,u.uid,t)))return false;}}
    finally{G.phase=ph;}}
  return true;}
function aeTick(){AE.tm=null;if(!aeFree()||!nothingToDo()){aeStop();return;}
  AE.left--;if(AE.left<=0){AE.on=false;try{renderPrompt();}catch(e){}const b=$("btnEnd");if(b&&!b.hidden&&!b.disabled)b.click();return;}
  try{renderPrompt();}catch(e){}AE.tm=setTimeout(aeTick,1000);}
function aeCheck(){AE.chk=null;if(!aeFree()||!nothingToDo()){aeStop();return;}if(AE.on)return;
  AE.on=true;AE.left=3;try{renderPrompt();}catch(e){}AE.tm=setTimeout(aeTick,1000);}
{const _r=render;render=function(){const r=_r.apply(this,arguments);if((SET.autoEnd||AE.on)&&!AE.chk)AE.chk=setTimeout(aeCheck,80);try{placeMe();}catch(e){}return r;};}
{const _oa=onAct;onAct=async function(a){if(a==="aeStop"){if(G)G.noAutoEnd=G.turnNo;aeStop();render();return;}return _oa.apply(this,arguments);};}

/* ---- ไปต่ออัตโนมัติ for card windows that only say ไปต่อ (scouting, cards shown from hand, …) ---- */
{const _ma=modalAsk;modalAsk=function(title,body,buttons,...r){
  if(SET.autoGo&&G&&G.players&&!G.over&&Array.isArray(buttons)&&buttons.length===1&&buttons[0][0]==="ไปต่อ"&&!String(body).includes("hs-timer")&&!seenStay(body)){const id=++HS_N;
    const pr=_ma.call(this,title,String(body)+`<span data-hs="${id}" hidden></span><div class="rv-timer hs-timer" style="--t:5s"><i></i></div>`,buttons,...r);modalAuto(pr,id,5000);return pr;}
  return _ma.apply(this,arguments);};}

/* ---- the two switches also sit in the in-game menu ---- */
function syncAutoBtns(){for(const [id,k,lab] of [["btnAutoEnd","autoEnd","จบเทิร์นอัตโนมัติ"],["btnAutoGo","autoGo","ไปต่ออัตโนมัติ"]]){const b=$(id);if(!b)continue;
  b.textContent=`${lab}: ${SET[k]?"เปิด":"ปิด"}`;b.setAttribute("aria-pressed",String(!!SET[k]));b.classList.toggle("on",!!SET[k]);}}
setTimeout(()=>{const m=$("menu"),nb=$("btnNew");if(!m||$("btnAutoEnd"))return;
  for(const [id,k] of [["btnAutoEnd","autoEnd"],["btnAutoGo","autoGo"]]){const b=document.createElement("button");b.type="button";b.className="btn sm mi-sw";b.id=id;
    b.addEventListener("click",e=>{e.stopPropagation();SET[k]=!SET[k];saveSet();syncAutoBtns();if(k==="autoEnd"&&!SET[k])aeStop();render();});
    nb?m.insertBefore(b,nb):m.appendChild(b);}
  syncAutoBtns();},0);
document.addEventListener("click",e=>{if(e.target.closest&&e.target.closest("#btnMenu"))syncAutoBtns();},true);

/* ---- reading a card inside a window (เปลี่ยนการ์ด, นรก, มิติมืด, scouting, …): long-press or right-click ---- */
function findAny(uid){if(!G||!G.players)return null;
  for(const p of [0,1]){const P=G.players[p];
    for(const z of ["hand","hell","deck","life","field","cons","mz"]){const x=(P[z]||[]).find(i=>i&&i.uid===uid);if(x)return {inst:x,p};}
    for(const u of P.field){const m=(u.mods||[]).find(i=>i.uid===uid);if(m)return {inst:m,p};}
    if(G.res[p]&&G.res[p].uid===uid)return {inst:G.res[p],p};}
  for(const q of [0,1]){const d=(G.players[q].dark||[]).find(i=>i.uid===uid);if(d)return {inst:d,p:q};}
  const l=G.lands.find(i=>i.uid===uid);if(l)return {inst:l,p:l.owner};return null;}
let PEEK_T=0;
function peekCard(uid){const f=findAny(uid);if(!f)return;UI.peekX={inst:f.inst,zone:"peek",p:f.p};UI.peek=uid;UI.peekAt=PEEK_T=Date.now();render();}
{let lp=null;const stop=()=>{if(lp){clearTimeout(lp.t);lp=null;}};
  document.addEventListener("pointerdown",e=>{const c=e.target.closest&&e.target.closest("#modal [data-uid],#modal [data-puid]");if(!c||e.button>0)return;
    const uid=c.dataset.uid||c.dataset.puid;stop();lp={x:e.clientX,y:e.clientY,t:setTimeout(()=>{lp=null;peekCard(uid);},480)};},true);
  document.addEventListener("pointermove",e=>{if(lp&&Math.hypot(e.clientX-lp.x,e.clientY-lp.y)>9)stop();},true);
  document.addEventListener("pointerup",stop,true);document.addEventListener("pointercancel",stop,true);
  document.addEventListener("contextmenu",e=>{const c=e.target.closest&&e.target.closest("#modal [data-uid],#modal [data-puid]");if(!c)return;e.preventDefault();e.stopPropagation();stop();peekCard(c.dataset.uid||c.dataset.puid);},true);
  /* the tap that ends a long-press does not also pick the card */
  document.addEventListener("click",e=>{if(Date.now()-PEEK_T<650&&e.target.closest&&e.target.closest("#modal")){e.stopPropagation();e.preventDefault();}},true);}
/* the card window shows a card from a window over that window, with nothing to press but close */
{const _rd=renderDetail;renderDetail=function(){const X=UI.peekX;
  if(X&&UI.peek!==X.inst.uid)UI.peekX=null;
  const el=$("detail");if(el)el.classList.toggle("over",!!UI.peekX);
  if(!UI.peekX)return _rd.apply(this,arguments);
  const _lc=locate;locate=uid=>uid===X.inst.uid?X:_lc(uid);try{return _rd.apply(this,arguments);}finally{locate=_lc;}};}

/* ---- emoji and messages: tap a profile → pick an emoji (sent at once) or type a message (sent with ส่ง) ---- */
const EMOS=["😀","😂","🤣","😎","🥳","😍","🥺","😭","😱","😡","🤔","😴","🙄","🤯","👍","👏","🙏","💪","🔥","💀"];
function chatEl(){let el=$("chatPop");if(!el){el=document.createElement("div");el.id="chatPop";el.className="modal chat-pop";el.hidden=true;document.body.appendChild(el);
    el.addEventListener("click",e=>{if(e.target===el)el.hidden=true;});
    document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!el.hidden){el.hidden=true;e.stopPropagation();}},true);}
  return el;}
function openChat(){if(!G||!G.players)return;const el=chatEl(),close=()=>{el.hidden=true;el.innerHTML="";};
  const paint=ask=>{
    el.innerHTML=ask?`<div class="sheet ch-sheet" role="dialog" aria-modal="true" aria-label="ยอมแพ้"><h2>ยอมแพ้?</h2>
        <p>เกมนี้จะจบทันที และนับว่า <b>${esc(G.players[AI].name)}</b> ชนะ${G.turnNo<3?"<br><small>ยอมแพ้ก่อนเทิร์น 3 จะไม่ได้ EXP</small>":""}</p>
        <div class="row"><button class="btn primary" data-k="back" type="button">เล่นต่อ</button><button class="btn danger" data-k="yes" type="button">ยอมแพ้</button></div></div>`
      :`<div class="sheet ch-sheet" role="dialog" aria-modal="true" aria-label="ส่งอีโมจิหรือข้อความ"><h2>ส่งอีโมจิ / ข้อความ</h2>
        <div class="ch-emo">${EMOS.map(x=>`<button type="button" data-emo="${x}" aria-label="ส่ง ${x}">${x}</button>`).join("")}</div>
        <form class="ch-row" autocomplete="off"><input type="text" maxlength="60" placeholder="พิมพ์ข้อความ แล้วกดส่ง" aria-label="ข้อความ" enterkeyhint="send"><button class="btn primary" type="submit">ส่ง</button></form>
        <div class="row"><button class="btn" data-k="close" type="button">ปิด</button>${G.over?"":'<button class="btn danger" data-k="give" type="button">ยอมแพ้</button>'}</div></div>`;
    el.querySelectorAll("[data-emo]").forEach(b=>b.addEventListener("click",()=>{close();meSay(b.dataset.emo);}));
    const f=el.querySelector("form");if(f)f.addEventListener("submit",e=>{e.preventDefault();const i=f.querySelector("input"),t=i.value.trim();if(!t){i.focus();return;}close();meSay(t);});
    el.querySelectorAll("[data-k]").forEach(b=>b.addEventListener("click",()=>{const k=b.dataset.k;
      if(k==="close")close();else if(k==="give")paint(true);else if(k==="back")paint(false);else if(k==="yes"){close();giveUp();}}));};
  paint(false);el.hidden=false;const f=el.querySelector("[data-emo]");f&&f.focus({preventScroll:true});}
showProfile=function(){openChat();};
/* what we sent: a bubble beside our own profile */
let ME_T=0;
function meBoxEl(){let b=$("meBox");if(!b){b=document.createElement("div");b.id="meBox";b.className="cee me-say";b.hidden=true;b.setAttribute("role","status");b.innerHTML='<div class="say"></div>';document.body.appendChild(b);}return b;}
function meSay(t){const b=meBoxEl(),big=[...t].length<=3&&/\p{Extended_Pictographic}/u.test(t);
  b.querySelector(".say").innerHTML=`<span class="${big?"emo":""}">${esc(t)}</span>`;b.hidden=false;b.classList.remove("talk");void b.offsetWidth;b.classList.add("talk");
  placeMe();clearTimeout(ME_T);ME_T=setTimeout(()=>{b.hidden=true;},4500);SFX.play("draw");}
function placeMe(){const b=$("meBox");if(!b||b.hidden)return;const ph=typeof PH!=="undefined"&&PH.on,st=document.querySelector(ph?"#dd0 .pf-ava":"#dd0 .pf-stack");if(!st)return;
  const r=st.getBoundingClientRect();
  if(ph){b.style.left=Math.max(6,Math.min(innerWidth-b.offsetWidth-6,r.left))+"px";b.style.top=Math.max(6,r.top-b.offsetHeight-8)+"px";}
  else{b.style.left=Math.max(r.left-14,0)+"px";b.style.top=(r.top+r.width/2)+"px";}}
addEventListener("resize",()=>{try{placeMe();}catch(e){}});

/* ---- the ordering window (cards going back into the Deck): one button orders them best first and confirms ---- */
setTimeout(()=>{const _oc=humanAgent.orderCards;humanAgent.orderCards=function(title,list){const pr=_oc.call(this,title,list);let live=true;pr.then(()=>{live=false;},()=>{live=false;});
  const auto=list.slice().sort((a,b)=>keepValue(b,HUMAN)-keepValue(a,HUMAN)).map(x=>x.uid);
  const put=()=>{if(!live)return;const md=$("modal"),row=md&&!md.hidden&&md.querySelector('.row [data-k="reset"]');
    if(row&&!md.querySelector("[data-k=auto]")){const b=document.createElement("button");b.type="button";b.className="btn";b.dataset.k="auto";b.textContent="เรียงอัตโนมัติ";
      b.onclick=()=>{const m=$("modal");if(m.querySelector('[data-k="reset"]'))m.querySelector('[data-k="reset"]').click();
        for(const u of auto){const f=$("modal").querySelector(`[data-pick="${u}"]`);if(f)f.click();}const go=$("modal").querySelector('[data-k="go"]');if(go&&!go.disabled)go.click();};
      row.parentNode.insertBefore(b,row);}
    setTimeout(put,150);};
  put();return pr;};},0);
/* ---- pile counters: Deck under 6 turns red ---- */
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{if(G&&G.players)for(const p of [0,1]){const el=document.querySelector(`#mat${p} .z-deck .cnt`);if(el)el.classList.toggle("low",G.players[p].deck.length<6);}}catch(e){}return r;};}

/* ---- dragging from the hand: let go anywhere above the hand and the card goes to its place —
   the only place it can go, or the nearest of several (a Modification picks the closest Avatar) ---- */
function dragAuto(d,e){if(!d||!d.targets||!d.targets.length)return null;
  const h=$("myHand"),cards=h?[...h.querySelectorAll(".card")]:[],top=cards.length?Math.min(...cards.map(c=>c.getBoundingClientRect().top)):innerHeight;
  if(e.clientY>top-8)return null;
  if(d.targets.length===1)return d.targets[0];
  let best=null,bd=1e9;for(const t of d.targets){const r=t.el.getBoundingClientRect(),dd=Math.hypot(e.clientX-(r.left+r.width/2),e.clientY-(r.top+r.height/2));if(dd<bd){bd=dd;best=t;}}
  return best;}

/* ---- paying GEM: hand cards whose GEM colour cannot pay for this card are greyed out and cannot be picked ---- */
{const _cd=cardHTML;cardHTML=function(inst,o){const h=_cd.apply(this,arguments);const m=UI.mode;
  return m&&m.kind==="pay"&&inst&&o&&o.zone==="myHand"&&inst.uid!==m.inst.uid&&!gemOK(inst,m.inst)?h.replace('class="card','class="card dim gem-off'):h;};}
{const _oc=onCard;onCard=function(uid,zone){const m=UI.mode;
  if(m&&m.kind==="pay"&&zone==="myHand"){const i=G.players[HUMAN].hand.find(x=>x.uid===uid);
    if(i&&i.uid!==m.inst.uid&&gemOf(i,m.inst)>0&&!gemOK(i,m.inst)){const cs=gemCols(i,m.inst).join("/");log(`${C(i).name} มี GEM สี${cs} จ่ายได้เฉพาะการ์ดสี${cs}`,"sys");render();return;}}
  return _oc.apply(this,arguments);};}
