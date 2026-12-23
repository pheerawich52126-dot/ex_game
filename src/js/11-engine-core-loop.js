/**
 * ============================================================================
 * 11-engine-core-loop.js (ต้นฉบับ index.html บรรทัด 20889–22717)
 * ============================================================================
 * หน้าที่:
 *   กลไกการรันเกมจริงตั้งแต่เริ่มจนจบ: หน้าต่าง Reveal, ตัวแทนผู้เล่น (Agents),
 *   AI Bot Engine (CEE / Fallback Bot), แอนิเมชัน (Motion), ตัววาดกระดาน (Render),
 *   การรับอินพุต/ลากวาง (Input), Modals, ลำดับเฟสของเกม (Game Flow), ตัวนับถอยหลัง และ boot()
 *
 * หลักการทำงาน:
 *   - Agents (humanAgent, aiAgent): แยก Logic กฎเกมออกจากวิธีเลือกเป้าหมาย (คนคลิก UI vs บอทคำนวณ)
 *   - CEE / Bot AI (askClaude, runAI, botMain, botBattle): ประเมินสถานะกระดาน (stateFor)
 *     เพื่อเลือกอัญเชิญ ใช้เวท ใช้ความสามารถ หรือสั่งโจมตี
 *   - Motion & Render (snapshot, render, playFlip, lungeFx): วาด DOM กระดานทั้งหมดจาก State G
 *     และทำ FLIP Animation ให้การ์ดเคลื่อนที่/พุ่งโจมตีอย่างลื่นไหล
 *   - Input & Game Flow (newGame, startMatch, resumeSaved, boot): จัดการลากไพ่จากมือลงสนาม,
 *     โหลดภาพ/เสียงล่วงหน้าพร้อมแถบโหลด, นับ 3-2-1 เริ่ม!, และสั่ง boot() เปิดเกมเมื่อโหลดหน้าเสร็จ
 *
 * สัญลักษณ์สำคัญ:
 *   reveal, humanAgent, aiAgent, askClaude, runAI, botMain, botBattle,
 *   snapshot, render, newGame, startMatch, resumeSaved, boot
 * ============================================================================
 */

/* ================= REVEAL POPUP ================= */
/* Big centre-screen card reveal. With o.choices it waits for the viewer's pick; otherwise it closes by itself (or on 👍). */
function reveal(inst,o){
  o=o||{};
  return new Promise(res=>{
    const el=$("reveal"),c=C(inst),ms=o.ms||1900;
    const acts=o.choices
      ?o.choices.map(ch=>`<button type="button" class="${ch.cls}" data-rv="${ch.v}">${ch.icon||""}<span>${esc(ch.label)}</span></button>`).join("")
      :`<button type="button" class="rv-like" data-rv="ok" aria-label="ไปต่อ">${ICON.Like}<span>ไปต่อ</span></button>`;
    el.className="reveal"+(o.owner===AI?" op":"");
    el.innerHTML=`<div class="rv-burst"></div><div class="rv-box"><div class="rv-title">${esc(o.title||"")}</div>
      <div class="rv-card">${cardHTML(inst,{big:true,unit:!!o.unit,owner:o.owner})}</div>
      <div class="rv-text"><b>${esc(c.name)}</b><br>${esc(c.text||"ไม่มีความสามารถพิเศษ")}</div>
      ${o.ask?`<p class="rv-ask">${esc(o.ask)}</p>`:""}<div class="rv-acts">${acts}</div>
      </div>`;
    el.hidden=false;
    const cardEl=el.querySelector(".rv-card .card");
    if(!RM)cardEl.animate([{transform:"scale(.25) rotateY(100deg)",opacity:0},{transform:"scale(1.08) rotateY(0deg)",opacity:1,offset:.7},{transform:"none",opacity:1}],{duration:560,easing:"cubic-bezier(.2,.9,.3,1.2)"});
    let done=false,tm=null;
    const finish=async v=>{
      if(done)return;done=true;clearTimeout(tm);
      if(o.onClose)o.onClose(v);
      const dest=o.flyTo&&document.querySelector(o.flyTo);
      if(dest&&!RM){
        el.querySelectorAll(".rv-title,.rv-text,.rv-acts,.rv-timer,.rv-burst,.rv-ask").forEach(x=>x.style.visibility="hidden");
        el.style.background="transparent";
        const a=cardEl.getBoundingClientRect(),b=dest.getBoundingClientRect();
        const dx=(b.left+b.width/2)-(a.left+a.width/2),dy=(b.top+b.height/2)-(a.top+a.height/2);
        const sc=o.flyRotate?b.width/a.height:b.width/a.width;
        await cardEl.animate([{transform:"none"},{transform:`translate(${dx}px,${dy}px) ${o.flyRotate?"rotate(90deg) ":""}scale(${sc})`}],
          {duration:560,easing:"cubic-bezier(.55,0,.3,1)",fill:"forwards"}).finished.catch(()=>{});
      }
      el.hidden=true;el.innerHTML="";el.style.background="";res(v);
    };
    el.querySelectorAll("[data-rv]").forEach(b=>b.addEventListener("click",()=>finish(b.dataset.rv==="yes"?true:b.dataset.rv==="no"?false:b.dataset.rv==="ok"?null:b.dataset.rv)));
    const f=el.querySelector("[data-rv]");f&&f.focus({preventScroll:true});
  });
}
const REACT_CHOICES=[{v:"yes",cls:"rv-react",icon:ICON.React,label:"ใช้ อุบัติเหตุ!!!"},{v:"no",cls:"rv-like",icon:ICON.Like,label:"ผ่าน"}];
async function aiCastReveal(p,inst,title){
  if(G._shown===inst.uid){G._shown=null;return;} // already shown by the counter prompt
  if(p===AI&&!G.over)await reveal(inst,{title:title||(PN(AI)+"ใช้ Magic!"),owner:AI});
}

/* ================= AGENTS ================= */
const REACT_LABEL={"BT02-049":"ใช้ กระแสสิริมงคล (จั่วตามจำนวนผู้โจมตี)","BT02-052":"ใช้ เอากล้วยมานี่ย์ (-2)","BT02-053":"ใช้ ฟ้องครู (ยืม POWER เพื่อน)","BT02-050":"ใช้ เคี้ยวเพื่อนเธอซะ","BT01-039":"ใช้ เจ้ากล้าดียังไง (ส่งผู้โจมตีลงนรก)","SD09-016":"ใช้ ชีวิตเหนือหน้าที่ (ยกเลิกการโจมตี)","SD09-017":"ใช้ วานรร้อนรัก (+2 ให้ตัวที่ถูกโจมตี)","SD07-016":"ใช้ หนีคือยอดกลยุทธ์ (กลับขึ้นมือ)","SD06-014":"ใช้ ไปเลยมอนตี้ (ลด POWER ผู้โจมตี)","SD06-015":"ใช้ ปืนใหญ่ไทยประดิษฐ์ (แลกทำลาย 1 ต่อ 1)","SD05-016":"ใช้ น้ำวนชักโครก (ยกเลิกการโจมตี)","SD04-017":"ใช้ เพื่อชาติ (ทำลายรถถังเรา → ทำลาย Avatar ซีทั้งหมด)","SD04-018":"ใช้ ขึ้นมาเร็ว ไอ้ลูกลิง !! (สวม Tank Ranger แล้วทำลายผู้โจมตี)","SD01-017":"ใช้ อุบัติเหตุ!!! (ทำลายตัวนี้)","SD03-020":"ใช้ จิ้มมันเลย จิ้ม! (ทำลายตัวนี้)","SD02-016":"ใช้ ระเบิดVery Fat Man (ทำลาย Avatar ซีทุกใบ)","SD02-019":"ใช้ สละเพื่อนเพื่อช่วยเพื่อน (นำ Avatar กลับขึ้นมือ)"};
const humanAgent={
  hint:{},
  async askReact(unit,summoner){
    const v=await reveal(unit,{title:`${PN(summoner)}อัญเชิญ!`,owner:summoner,unit:true,
      ask:"บนมือเรามี อุบัติเหตุ!!! — ทำลายตัวนี้เลยไหม?",choices:REACT_CHOICES});
    return v===true;
  },
  async onAttacked(ev,opts){
    const choices=[...opts.map((i,k)=>({v:"r"+k,cls:"rv-react",icon:ICON.React,label:REACT_LABEL[i.print]||"ใช้ "+C(i).name})),{v:"ok",cls:"rv-like",icon:ICON.Like,label:"ไปต่อ"}];
    const v=await attackPopup(ev,{choices}).done;
    const m=/^r(\d+)$/.exec(String(v));return m?opts[+m[1]]:null;
  },
  async decideMedic(u,owner,why){
    const v=await reveal(u,{title:`${C(u).name} กำลังจะถูกทำลาย!`,owner,unit:true,ask:`${why?why+" · ":""}เรามี หมอมาแล้วววว — ช่วยไว้ไหม?`,
      choices:[{v:"yes",cls:"rv-react",icon:ICON.React,label:"ใช้ หมอมาแล้วววว"},{v:"no",cls:"rv-like",icon:ICON.Like,label:"ไปต่อ"}]});
    return v===true;
  },
  async decideCounter(inst,by){
    G._shown=inst.uid;
    const v=await reveal(inst,{title:(G.chainWhat||{})[inst.uid]?`${PN(by)}ใช้ ${C(inst).name} ${G.chainWhat[inst.uid]}`:`${PN(by)}ใช้ Magic!`,owner:by,ask:"เรามี ชายจากอนาคต — ยกเลิก Magic ใบนี้ไหม?",
      choices:[{v:"yes",cls:"rv-react",icon:ICON.React,label:"ใช้ ชายจากอนาคต (ยกเลิก)"},{v:"no",cls:"rv-like",icon:ICON.Like,label:"ไปต่อ"}]});
    return v===true;
  },
  async askYes(card,title,ask,fn,lab){
    lab=lab||{};
    const v=await reveal(card,{title,ask,owner:HUMAN,choices:[{v:"yes",cls:"rv-react",icon:ICON.React,label:lab.yes||"ใช้เลย"},{v:"no",cls:"rv-like",icon:ICON.Like,label:lab.no||"ไม่ใช้"}]});
    return v===true;
  },
  async chooseReact(ev,opts){
    if(ev.kind!=="summon"&&ev.kind!=="attack"){const show=ev.unit||ev.card||opts[0];const choices=[...opts.map((i,k)=>({v:"r"+k,cls:"rv-react",icon:ICON.React,label:"ใช้ "+C(i).name})),{v:"no",cls:"rv-like",icon:ICON.Like,label:"ผ่าน"}];
      const T={fight:"กำลังต่อสู้!",tap:"เปลี่ยนเป็นสภาพนอน",battleStart:"เข้าสู่ Battle Phase",ability:"ใช้ความสามารถ",died:"ถูกทำลาย"}[ev.kind]||"";
      const v=await reveal(show,{title:`${ev.kind==="fight"?nm(show):PN(ev.by)} ${T}`,owner:findUnit(show.uid)?findUnit(show.uid).p:ev.by,unit:!!findUnit(show.uid),ask:"เรามีการ์ด React ตอบโต้ได้",choices});
      const m=/^r([0-9]+)$/.exec(String(v));return m?opts[+m[1]]:null;}
    const show=ev.kind==="summon"?ev.unit:ev.attacker;
    const tName=ev.kind==="attack"?(ev.target==="life"?"LIFE ของเรา":findUnit(ev.target)?C(findUnit(ev.target).u).name:findCons(ev.target)?C(findCons(ev.target).k).name:""):"";
    const choices=[...opts.map((i,k)=>({v:"r"+k,cls:"rv-react",icon:ICON.React,label:REACT_LABEL[i.print]||"ใช้ "+C(i).name})),{v:"no",cls:"rv-like",icon:ICON.Like,label:"ผ่าน"}];
    const v=await reveal(show,{title:ev.kind==="summon"?`${PN(ev.by)}อัญเชิญ!`:`${PN(ev.by)}โจมตี ${tName}!`,owner:ev.by,unit:true,
      ask:ev.kind==="summon"?"เรามีการ์ด React ตอบโต้ได้":`POWER ${power(ev.attacker,ev.by)} · เรามีการ์ด React ตอบโต้ได้`,choices});
    const m=/^r(\d+)$/.exec(String(v));return m?opts[+m[1]]:null;
  },
  orderCards(title,list){
    return new Promise(res=>{
      const md=$("modal");let ord=[];
      const paint=()=>{
        md.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>
          <p>แตะการ์ดตามลำดับ</p>
          <div class="cards">${list.map(x=>{const k=ord.indexOf(x.uid);return `<figure class="hc pk" data-pick="${x.uid}">${cardHTML(x,{big:true}).replace('class="card','class="card'+(k>=0?" sel":""))}${k>=0?`<span class="lk-num">${k+1}</span>`:""}<figcaption>${esc(C(x).name)}</figcaption></figure>`;}).join("")}</div>
          <div class="row"><button class="btn" data-k="reset" type="button">เริ่มใหม่</button><button class="btn primary" data-k="go" type="button" ${ord.length===list.length?"":"disabled"}>ตกลง</button></div></div>`;
        md.querySelectorAll(".cards [data-pick]").forEach(b=>b.addEventListener("click",()=>{const u=b.dataset.pick;if(ord.includes(u))ord=ord.filter(x=>x!==u);else ord.push(u);paint();}));
        md.querySelector('[data-k="reset"]').onclick=()=>{ord=[];paint();};
        md.querySelector('[data-k="go"]').onclick=()=>{md.hidden=true;md.innerHTML="";res(ord.map(u=>list.find(x=>x.uid===u)));};
      };
      md.hidden=false;paint();
    });
  },
  pickCards(title,list,o){
    o=o||{};
    // nothing to decide: take them all
    /* v191: nothing is taken without a tap — the cards are shown and the player picks (the other player sees what was taken) */
    return new Promise(res=>{
      const max=o.max||list.length,min=o.min||0,md=$("modal");
      const sel=new Set(o.preselect?list.slice(0,max).map(x=>x.uid):[]);
      const paint=()=>{
        md.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>
          <p>แตะเพื่อเลือก (${min===max?max+" ใบ":(min?min+"–":"ไม่เกิน ")+max+" ใบ"}) · เลือกแล้ว <b>${sel.size}</b></p>
          <div class="cards">${list.map(x=>`<figure class="hc pk" data-pick="${x.uid}">${cardHTML(x,{big:true}).replace('class="card','class="card'+(sel.has(x.uid)?" sel":""))}${sel.has(x.uid)?'<span class="pk-ok">✓</span>':""}<figcaption>${esc(C(x).name)}${findUnit(x.uid)?" · บนสนาม":G.players.some(P=>P.hand.includes(x))?" · บนมือ":""}</figcaption></figure>`).join("")}</div>
          <div class="row">${o.cancellable?'<button class="btn" data-k="no" type="button">ยกเลิก</button>':""}<button class="btn primary" data-k="go" type="button" ${sel.size<min?"disabled":""}>ตกลง</button></div></div>`;
        md.querySelectorAll(".cards [data-pick]").forEach(b=>b.addEventListener("click",()=>{const u=b.dataset.pick;if(sel.has(u))sel.delete(u);else if(sel.size<max)sel.add(u);else if(max===1){sel.clear();sel.add(u);}paint();}));
        const no=md.querySelector('[data-k="no"]');if(no)no.onclick=()=>{md.hidden=true;md.innerHTML="";res(null);};
        md.querySelector('[data-k="go"]').onclick=()=>{md.hidden=true;md.innerHTML="";res(list.filter(x=>sel.has(x.uid)));};
      };
      md.hidden=false;paint();
    });
  },
  pickUnit(prompt,list,opts){
    const h=this.hint&&this.hint.target&&list.find(x=>x.uid===this.hint.target);
    if(h)return Promise.resolve(h);
    if(list.length===1&&opts&&opts.kind==="equip")return Promise.resolve(list[0]);
    return uiPick("unit",prompt,list,opts||{});},
  pickHandCard(prompt,list,opts){if(list.length===1)return Promise.resolve(list[0]);return uiPick("hand",prompt,list,opts||{});},
  discardTo7(n){return new Promise(res=>{UI.mode={kind:"discard",n,sel:new Set(),resolve:res};UI.selected=null;render();});},
  pickHelpers(a,target,list){
    if(Array.isArray(this.hint.helpers))return Promise.resolve(list.filter(u=>this.hint.helpers.includes(u.uid)));
    return Promise.resolve([]);
  },
  pickHelpersWindow(a,target,list){
    return new Promise(res=>{
      const sel=new Set(),md=$("modal");
      const tName=target==="life"?"LIFE":findUnit(target)?C(findUnit(target).u).name:findCons(target)?C(findCons(target).k).name:"";
      const paint=()=>{
        const add=list.filter(u=>sel.has(u.uid)).reduce((s,u)=>s+power(u,HUMAN)+(!hasKW(u,"สามัคคี")&&hasKW(u,"แทงหลัง")?1:0),0);
        md.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-label="เลือก Avatar ช่วยโจมตี"><h2>${esc(C(a).name)} โจมตี ${esc(tName)}</h2>
          <p>แตะ Avatar ที่จะช่วย (<b>สามัคคี</b> / <b>แทงหลัง</b>) · POWER ${power(a,HUMAN)}${add?` + ${add} = <b>${power(a,HUMAN)+add}</b>`:""}</p>
          <div class="cards">${list.map(u=>`<figure class="hc">${cardHTML(u,{unit:true,owner:HUMAN,zone:"helper"}).replace('class="card','class="card'+(sel.has(u.uid)?" sel":""))}<figcaption>${hasKW(u,"สามัคคี")?"สามัคคี":"แทงหลัง +1"}${!hasKW(u,"สามัคคี")&&C(u).color!==C(a).color?" · ต่างสี: ผู้โจมตีจะถูกทำลาย":""}</figcaption></figure>`).join("")}</div>
          <div class="row"><button class="btn" data-k="no" type="button">ไม่ใช้</button><button class="btn danger" data-k="go" type="button">โจมตี</button></div></div>`;
        md.querySelectorAll("[data-uid]").forEach(b=>b.addEventListener("click",()=>{const u=b.dataset.uid;sel.has(u)?sel.delete(u):sel.add(u);paint();}));
        md.querySelector('[data-k="no"]').onclick=()=>{md.hidden=true;md.innerHTML="";res([]);};
        md.querySelector('[data-k="go"]').onclick=()=>{md.hidden=true;md.innerHTML="";res(list.filter(u=>sel.has(u.uid)));};
      };
      md.hidden=false;paint();
    });
  },
  async pickShield(a,target,list){
    const tName=target==="life"?"LIFE ของเรา":findUnit(target)?C(findUnit(target).u).name:findCons(target)?C(findCons(target).k).name:"";
    const v=await modalAsk(`${PN(AI)}โจมตี ${tName}!`,`<div class="cards">${cardHTML(a,{unit:true,owner:AI,big:true})}</div><p>${esc(C(a).name)} POWER <b>${power(a,AI)}</b> · ใช้ <b>โล่มนุษย์</b> รับการโจมตีแทนไหม?</p>`,
      [...list.map(u=>[`ใช้ ${C(u).name} (POWER ${power(u,HUMAN)})`,u.uid,"primary"]),["ไม่ใช้",null,""]]);
    return list.find(u=>u.uid===v)||null;
  }
};
function uiPick(zone,prompt,list,opts){
  return new Promise(res=>{
    UI.mode={kind:"target",zone,prompt,uids:list.map(x=>x.uid),cancellable:!!opts.cancellable,resolve:v=>{UI.mode=null;res(v);}};
    UI.selected=null;render();
  });
}
function makeBot(me){return {
  hint:{},me,
  async askReact(unit){
    const pw=power(unit,opp(me));
    const heur=pw>=4||["SD01-001","SD01-002","SD01-004","SD01-005"].includes(unit.print);
    if(me===AI&&aiMode==="claude"){
      setThinking(true);
      const r=await askClaude(reactPrompt(unit),"quick");
      setThinking(false);
      if(r&&typeof r.use==="boolean"){if(r.say)speak(r.say);return r.use;}
    }
    if(heur&&me===AI)speak(pick(["อุบัติเหตุจ้า บอส","ลงมาก็พังเลยนะ","ขอโทษที ทางมันลื่น"]));
    return heur;
  },
  async onAttacked(ev,opts){
    // the screen stays up exactly as long as the decision really takes
    const pop=me===AI?attackPopup(ev,{waiting:true}):null;
    try{return (opts.length||(me===AI&&aiMode==="claude"))?await this.decideReact(ev,opts):null;}
    finally{if(pop)pop.close();}
  },
  // Cee asks Claude when it is connected; the heuristic bot is the fallback
  async decideReact(ev,opts){
    if(me===AI&&aiMode==="claude"){
      setThinking(true);const r=await askClaude(reactAnyPrompt(ev,opts),"quick");setThinking(false);
      if(r&&typeof r==="object"&&"use" in r){
        if(r.say)speak(r.say);
        const pk=opts.find(i=>i.uid===String(r.use))||null;
        if(pk&&pk.print==="SD02-019"&&r.target)this.hint.bounce=String(r.target);
        return pk;
      }
    }
    return await this.chooseReact(ev,opts);
  },
  async decideMedic(u,owner){const yes=owner===me&&(keepValue(u,me)>=3||power(u,me)>=4);if(yes&&me===AI)speak("หมอมาแล้วววว!");return yes;},
  async decideCounter(inst,by){
    const v=keepValue(inst,by),c=C(inst);
    const big=["SD02-016","SD04-017","SD01-017","SD03-020","SD04-018","SD02-019","SD05-016","SD04-014"].includes(inst.print);
    const yes=big||v>=3||isCanceller(inst);if(yes&&me===AI)speak("ชายจากอนาคตมาแล้ว ยกเลิก!");return yes;
  },
  async askYes(card,title,ask,fn){const r=fn?!!fn():true;if(r&&me===AI)log(`ซี: ${title.replace(/!$/,"")} → ใช้`,"ai");return r;},
  async chooseReact(ev,opts){
    const o=opp(me),O=G.players[o],P=G.players[me];
    {const x=xBotReact(me,ev,opts);if(x)return x;}
    const sr=opts.find(i=>i.print==="BT02-049");if(sr&&ev.kind==="attack"&&P.hand.length<=4)return sr;
    const bn=opts.find(i=>i.print==="BT02-052");if(bn&&ev.kind==="attack"){const t=findUnit(ev.target);if(t&&power(ev.attacker,o)>=power(t.u,me)&&power(ev.attacker,o)-2<power(t.u,me))return bn;}
    const fk=opts.find(i=>i.print==="BT02-053");if(fk&&ev.kind==="attack"){const t=findUnit(ev.target);if(t&&power(ev.attacker,o)>=power(t.u,me)&&keepValue(t.u,me)>=3){this.hint.target=P.field.filter(u=>u!==t.u).sort((a,b)=>power(b,me)-power(a,me))[0].uid;return fk;}}
    const jk=opts.find(i=>i.print==="BT01-039");
    if(jk&&ev.kind==="attack"){const t=findUnit(ev.target);if(power(ev.attacker,o)>=4||C(ev.attacker).cost>=4||(t&&power(ev.attacker,o)>power(t.u,me)&&keepValue(t.u,me)>=3)||(ev.target==="life"&&P.life.filter(l=>!l.up).length<=1))return jk;}
    const lf=opts.find(i=>i.print==="SD09-016");
    if(lf&&ev.kind==="attack"){const t=findUnit(ev.target);const losing=t&&power(ev.attacker,o)>power(t.u,me)&&keepValue(t.u,me)>=3;const lifeDanger=ev.target==="life"&&P.life.filter(l=>!l.up).length<=1;
      if((losing||lifeDanger)&&P.field.some(u=>isWanorn(u)&&keepValue(u,me)<2.5)){this.hint.target=P.field.filter(isWanorn).sort((a,b)=>keepValue(a,me)-keepValue(b,me))[0].uid;return lf;}}
    const hr=opts.find(i=>i.print==="SD09-017");
    if(hr&&ev.kind==="attack"){const t=findUnit(ev.target);if(t&&power(ev.attacker,o)>=power(t.u,me)&&power(ev.attacker,o)<power(t.u,me)+2&&P.field.some(u=>u!==t.u&&isWanorn(u)&&keepValue(u,me)<3))return hr;}
    const run=opts.find(i=>i.print==="SD07-016");
    if(run&&ev.kind==="attack"){const t=findUnit(ev.target);if(t&&power(ev.attacker,o)>power(t.u,me)&&keepValue(t.u,me)>=3)return run;}
    const mt=opts.find(i=>i.print==="SD06-014");if(mt&&ev.kind==="attack")return mt;
    const cn=opts.find(i=>i.print==="SD06-015");
    if(cn&&ev.kind==="summon"){const low=P.field.filter(hasCampText).sort((a,b)=>keepValue(a,me)-keepValue(b,me))[0];if(low&&power(ev.unit,o)>=4&&keepValue(low,me)<power(ev.unit,o))return cn;}
    const pc=opts.find(i=>i.print==="SD04-018");if(pc)return pc;
    const wc=opts.find(i=>i.print==="SD05-016");
    if(wc&&ev.kind==="attack"){const t=findUnit(ev.target);if(t&&(power(ev.attacker,o)>=power(t.u,me)||keepValue(t.u,me)>=4))return wc;}
    const pt=opts.find(i=>i.print==="SD04-017");
    if(pt&&ev.kind==="attack"){
      const lost=Math.min(...P.field.filter(isTank).map(u=>keepValue(u,me)));
      if(O.field.length>=2&&O.field.reduce((s,u)=>s+power(u,o)+1,0)>=lost+5){if(me===AI)speak("เพื่อชาติ!");return pt;}
    }
    const jim=opts.find(i=>i.print==="SD03-020");
    if(jim&&ev.kind==="summon"){
      const pw=power(ev.unit,o),d=jimCands(me,ev.unit).sort((a,b)=>keepValue(a,me)-keepValue(b,me))[0];
      if(d&&(pw>=3||(C(ev.unit).cost||0)>=3)&&keepValue(d,me)<=pw+1.5&&P.deck.length>8){if(me===AI)speak("จิ้มมันเลย จิ้ม!");return jim;}
    }
    const acc=opts.find(i=>i.print==="SD01-017");
    if(acc&&ev.kind==="summon"&&await this.askReact(ev.unit,ev.by))return acc;
    const bomb=opts.find(i=>i.print==="SD02-016");
    if(bomb){
      const set=bombSet(me),lost=set.filter(x=>P.field.includes(x)).reduce((s,u)=>s+power(u,me),0);
      const gain=O.field.reduce((s,u)=>s+power(u,o)+1,0);
      if(O.field.length>=2&&gain>=lost+4){if(me===AI)speak("ระเบิดทั้งกระดานเลยบอส!");return bomb;}
    }
    const sv=opts.find(i=>i.print==="SD02-019");
    if(sv){
      if(ev.kind==="summon"&&power(ev.unit,o)>=4&&C(ev.unit).cost>=3){this.hint.bounce=ev.unit.uid;return sv;}
      if(ev.kind==="attack"){
        const pa=power(ev.attacker,o),crit=P.life.every(l=>l.up);
        const t=ev.target!=="life"&&findUnit(ev.target)&&findUnit(ev.target).u;
        const losing=t&&power(t,me)<pa&&keepValue(t,me)>=3;
        if(crit||losing||(ev.target==="life"&&P.life.filter(l=>!l.up).length<=1)||C(ev.attacker).cost>=4){this.hint.bounce=ev.attacker.uid;return sv;}
      }
    }
    return null;
  },
  async orderCards(title,list){return list.slice().sort((a,b)=>keepValue(b,me)-keepValue(a,me));},
  async pickCards(title,list,o){
    o=o||{};const max=o.max||list.length;
    const sorted=list.slice().sort((a,b)=>keepValue(a,me)-keepValue(b,me));
    if(o.prefer==="cost"){const s2=list.slice().sort((a,b)=>costOf(b)-costOf(a));return [s2[0],s2[s2.length-1]];}
    if(o.prefer==="enemy"){const foe=list.filter(x=>{const f=findUnit(x.uid)||findCons(x.uid);return f&&f.p!==me;});return [(foe.sort((a,b)=>(findUnit(b.uid)?power(b):consPower(b))-(findUnit(a.uid)?power(a):consPower(a)))[0])||list[0]];}
    // a sacrifice: prefer hand copies and tapped units, keep the board
    if(o.prefer==="low")return sorted.sort((a,b)=>(findUnit(a.uid)?(a.tapped?1:3):0)-(findUnit(b.uid)?(b.tapped?1:3):0)).slice(0,Math.max(o.min||0,1));
    return sorted.reverse().slice(0,max);
  },
  async pickUnit(prompt,list,opts){
    const h=this.hint.target&&list.find(x=>x.uid===this.hint.target);
    if(h)return h;
    const kind=(opts||{}).kind;
    const mine=list.filter(u=>findUnit(u.uid).p===me),theirs=list.filter(u=>findUnit(u.uid).p!==me);
    const by=(arr,f)=>arr.slice().sort((a,b)=>f(b)-f(a))[0];
    if(kind==="bounce"){const b=this.hint.bounce&&list.find(x=>x.uid===this.hint.bounce);this.hint.bounce=null;return b||by(theirs,u=>power(u)+C(u).cost)||list[0];}
    if(kind==="debuff")return by(theirs,u=>power(u))||by(mine,u=>-keepValue(u,me));
    if(kind==="sacrifice")return by(mine,u=>-keepValue(u,me))||list[0];
    if(kind==="equip")return by(mine,u=>power(u)+(u.tapped?-3:0));
    return by(mine.filter(u=>!u.tapped),u=>power(u))||by(mine,u=>power(u))||list[0];
  },
  async pickHandCard(prompt,list){
    const h=this.hint.discard&&list.find(x=>x.uid===this.hint.discard);
    return h||list.slice().sort((a,b)=>keepValue(a,me)-keepValue(b,me))[0];
  },
  async discardTo7(n){return G.players[me].hand.slice().sort((a,b)=>keepValue(a,me)-keepValue(b,me)).slice(0,n);},
  async pickHelpers(a,target,list){
    if(Array.isArray(this.hint.helpers))return list.filter(u=>this.hint.helpers.includes(u.uid));
    const o=opp(me),ok=list.filter(u=>hasKW(u,"สามัคคี")||C(u).color===C(a).color);
    if(target==="life"||!ok.length)return [];
    const need=findUnit(target)?power(findUnit(target).u,o):findCons(target)?consPower(findCons(target).k):0;
    let pa=power(a,me)+(a.print==="SD01-002"?2:0);if(pa>need)return [];
    const res=[];
    for(const u of ok.sort((x,y)=>power(y,me)-power(x,me))){res.push(u);pa+=power(u,me)+(hasKW(u,"สามัคคี")?0:1);if(pa>need)return res;}
    return [];
  },
  async pickShield(a,target,list){
    const pa=power(a,opp(me)),P=G.players[me],crit=P.life.every(l=>l.up);
    const win=list.filter(x=>power(x,me)>pa||(power(x,me)===pa&&hasKW(x,"ลูกฮึด")&&!hasKW(a,"ลูกฮึด")));
    if(win.length)return win.sort((x,y)=>power(x,me)-power(y,me))[0];
    if(target==="life"&&(crit||P.life.filter(l=>!l.up).length<=2))return list.slice().sort((x,y)=>keepValue(x,me)-keepValue(y,me))[0];
    return null;
  }
};}
const aiAgent=makeBot(AI);
const agents=[humanAgent,aiAgent];

/* ================= CEE (Claude opponent) ================= */
let aiMode="pending", sampleFn=null;
const samplePromise=(async()=>{
  try{sampleFn=window.claude&&window.claude.use?await window.claude.use("sample"):null;}catch(e){sampleFn=null;}
  aiMode=sampleFn?"claude":"bot";
  setTimeout(()=>{try{renderAI();}catch(e){}},0);
  return sampleFn;
})();
function tier(){return $("aiTier").value;}
async function askClaude(prompt,forceTier){
  const s=await samplePromise;
  if(!s||aiMode!=="claude")return null;
  try{return await s.json(prompt,{modelTier:forceTier||tier(),cache:false});}
  catch(e){
    const code=e&&e.code;
    if(["not_granted","sampling_disabled","not_declared","capability_disabled","capability_removed"].includes(code)){
      aiMode="bot";renderAI();log("ซีเชื่อมต่อ Claude ไม่ได้ เปลี่ยนเป็นบอทสำรอง","sys");
    }else log(`ซีตอบไม่ทัน (${code||"error"}) ใช้บอทสำรองตานี้`,"sys");
    return null;
  }
}
const RULES=`RULES (the page enforces them):
- Summon an Avatar from hand in your Main Phase by discarding hand cards whose GEM total >= its Cost. GEM 0 cards cannot pay. No overpaying: removing any one paid card must leave the total below the Cost. Cost 0 is free. Max 4 Avatars on your field (Tokens included up to 6 cards). Unlimited summons per turn.
- A card with a coloured GEM pays only for a card of the same colour; colourless GEM pays for anything.
- Construct cards: build in Main Phase by paying GEM like a summon; max 3 on your Construct zone, no duplicate names. Constructs can be attacked even while their owner has Avatars; a Construct is destroyed only by an attacker with higher POWER (otherwise nothing happens).
- Magic is free to cast (its GEM is only for paying); each Magic subtype (Normal, Modification, Land, React) once per turn per player. Only Magic listed as castable works right now. React cards are offered to you automatically when the opponent summons or attacks; other React cards may also be cast in your own Main/Battle phase.
- BT02: คนรวย can cancel your Magic / จุติ / activated ability by giving you a card. กระแสอัปมงคล switches off the opponent's Avatar abilities for the turn; ขวานเงิน switches off its wearer's own abilities (+2). แอสการ์ด (Land) makes every Avatar on the zone a เทพ. 40ดีกรีแมน: the defender picks its target. เสามงคล cannot attack.
- BT01: นนทก นิ้วเพชร destroys a เทพ it declares an attack on. ปื้ด เด็กเปรต +2 per face-up LIFE you have. เมตตาระยะยาว destroys all enemy Avatars. ตีแม่/ตีพ่อ flip your own LIFE when they go to Hell. Lands: เขาไกรลาสเอียง (attacker mills 2), ทุ่งนาแดนนี้ (+1 แมลง/สัตว์/รัททาทุย/คน), มวยทะเลลลลลล (1 attack per player per turn, lasts 4 turns), โรงบาล (discard 1: Avatar cost<=3 from Hell to hand, use {"do":"land","print":"BT01-050"}). เจ้ากล้าดียังไง / ริกกี้ นักปลอมแปลง are offered automatically.
- SD09 วานร (name contains "วานร"; Token วานร = 1/1 Token): หนุมาน & นิลพัท can also be summoned from hand by destroying 2 of your วานร (ability "ab"); when both are on your field they Link and นิลพัท brings 2 Tokens. หนุมาน resists leaving once per turn (scout 1, a วานร keeps it). พาลี destroys the opponent's lowest-Cost Avatars on จุติ and at the start of your Main Phase; สุครีพ can lower 2 enemy Avatars' Cost first. ดารา sacrifices 2 สัตว์ to bring พาลี back from Hell. ชีวิตเหนือหน้าที่ / วานรร้อนรัก are offered automatically during attacks.
- SD08 รัททาทุย: "1/1/1" = รัททาทุย Avatar with Cost 1, GEM 1, POWER 1 (รัททาทุย พาหะ, up to 50 copies). ไพรมอล once per turn exiles 5 รัททาทุย cards from Hell to stay on the field, may sacrifice a รัททาทุย after attacking to stand up again, and can summon a 1/1/1. ตุ๊กตารัททาทุย only pays for รัททาทุย (and summons a 1/1/1 when it does); บ่อหมัก paid for a รัททาทุย builds itself. Land พิภพรัททาทุย lets an all-รัททาทุย field hold 6 Avatars. รัททาท่วม is offered automatically when your รัททาทุย is destroyed.
- SD07 สามก๊ก: "ขุนพล" = Avatar named ...ขุนพล... with symbol ต่างชาติ. กวนอู protects your other ขุนพล from the opponent's targeting. ลิโป้: in Battle Phase the opponent's Avatars have โล่มนุษย์, they must shield when ลิโป้ attacks, and each change of attack target in your turn lets you destroy one enemy Avatar. อ้วนเสี้ยว จุติ scouts 3 for a ขุนพล (blue ones may be summoned). ยืมมือสังหาร borrows an enemy Avatar that wears a Modification until end of turn. Land เมืองลกเอี๋ยง: +2 to all your Avatars if you have 4 colours. หนีคือยอดกลยุทธ์ / หมอมาแล้วววว are offered automatically.
- SD06 ค่ายบางระจัน (Construct): while you control it, your Avatars with "ค่ายบางระจัน" in their text get +1, โล่มนุษย์ and สามัคคี; if it is destroyed all your Avatars go to Hell. เมือง ช่างใหญ่ (จุติ: discard 2) builds it from the deck. บุญช่วย can ride another of your Avatars (+1, +2 with the camp). อิน สไนเปอร์ using เตะไข่ must destroy one of your own Avatars. ทองเหม็น can't hit LIFE without the camp. ไปเลยมอนตี้ / ปืนใหญ่ไทยประดิษฐ์ are offered automatically (React).
- SD05 บึงทมิฬ: Land บึงทมิฬ (tap your Avatar: draw 1, once per turn). คุณจิระ gets +1 per tapped Avatar on the field when attacking/attacked. คุณเค้นท์ may stand up again on an odd die roll after attacking. คุณอังคณา has โล่มนุษย์ and +2 when shielding. คุณพยาบาล protects a People from one destruction. วอเตอร์แมน summons 2 People from the deck. น้ำวนชักโครก (React) cancels an attack on a People and flips every other Avatar's state. ชายจากอนาคต (React quota) cancels a Magic as it is used — offered automatically.
- SD04 Tank Ranger: Avatars named "... Tank Ranger" can ride (be worn by) a รถถัง (MEGA ROR.DOR counts as รถถัง); a rider leaves the field and sits under the tank. รถถัง "Tank Ranger" cannot attack without a rider. จ่าแดงเดือด rider gives +1 and can be sacrificed to untap the tank after it destroys an Avatar. จ่ามะนาว rider is destroyed instead of its tank. ถาดหลุม flips a coin each of its owner's Main Phases (+2 / -2, permanent and adding up while worn). เพื่อชาติ / ขึ้นมาเร็ว ไอ้ลูกลิง !! are offered automatically when the opponent attacks.
- SD03 (ธรณีสูบ = mill: top cards of your own deck go to Hell; an empty deck loses!): นายนิรยบาล แว่น can't be summoned from hand but jumps from Hell to the field when milled. หอกแหลมแทงทุกวัน milled can be equipped from Hell. นายนิรยบาล อ้วน on field = every mill +2. สุวาน gets +1 POWER per different นายนิรยบาล name in your Hell. พญายม summons a นายนิรยบาล from your Hell. กระทะทองแดง (discard a นรก Avatar: mill 2, draw 2) needs "discard". บัญชีหนังหมา searches a นายนิรยบาล cost<=4 (that name can no longer pay GEM). สิมพลีนรก (Land): every นรก Avatar +1. จิ้มมันเลย จิ้ม! is offered automatically when an Avatar is summoned.
- SD02 combo: กุ่ย/ฮอล/นาย each search the next one from the deck when summoned. ระเบิดVery Fat Man sends one each of กุ่ย, ฮอล, นาย (hand and/or field) to Hell to destroy ALL enemy Avatars. สละเพื่อนเพื่อช่วยเพื่อน sends one of them to Hell to return any Avatar on the field to its owner's hand (use "target"). สมชาย ห้องเช่าถูกๆ (Land): attacking กุ่ย/ฮอล/นาย get +2.
- Land Magic is shared by both players (1 Land in the zone; a new one replaces the old). เขาไกรลาส gives +1 POWER to every เทพ Avatar on BOTH sides. นนทก gives +1 to your own เทพ Avatars.
- Keywords: สามัคคี = when another of your Avatars attacks, tap this untapped Avatar to add its POWER to that attack. แทงหลัง = same, +1 extra, but if the attacker's colour differs from this Avatar's colour the attacker is destroyed after the attack. โล่มนุษย์ = when the enemy attacks, tap this untapped Avatar to become the new target. เตะไข่ = may attack LIFE even if the enemy has Avatars. ลูกฮึด = wins POWER ties against an Avatar without ลูกฮึด.
- Other card abilities are automated only for some cards (listed as auto in the card list); the rest are plain stats + keywords for now.
- Battle Phase (not on the first player's first turn): each untapped Avatar may attack once (it becomes tapped). Freshly summoned Avatars can attack. Target an enemy Avatar, an enemy Construct, or the enemy LIFE (LIFE only when the enemy has no Avatar, unless เตะไข่). Higher POWER destroys the lower Avatar; equal POWER destroys both. Hitting LIFE (POWER > 0) flips one LIFE card. A player with all 5 LIFE flipped is critically wounded; one more successful LIFE hit wins.
- Draw Phase: hand < 3 draws up to 3, otherwise draw 1. Max 7 cards in hand at end of turn. A player whose deck reaches 0 loses. "until end of turn" buffs vanish at end of turn.`;
function cardRefText(){
  const ps=new Set(G.deckPrints||[]);
  if(!ps.size)for(const P of G.players)for(const z of [P.deck,P.hand,P.field,P.hell])for(const i of z)ps.add(i.print);
  return [...ps].map(p=>CARDS[p]).filter(Boolean).filter(c=>c.type!=="Life").map(c=>`${c.name} | ${c.subtype?c.type+"/"+c.subtype:c.type}${c.cost!=null&&c.type!=="Magic"?` cost ${c.cost}`:""}${c.power!=null?` power ${c.power}`:""}${c.symbol?" "+c.symbol:""}${c.color?" "+c.color:""} gem ${c.gem||0}${innateKW(c).size?" | keywords: "+[...innateKW(c)].join(","):""}${effectAuto(c)?"":" | (ability not automated)"}${c.text&&effectAuto(c)?" | "+String(c.text).replace(/\n+/g," / ").slice(0,160):""}`).join("\n");
}
function unitInfo(u,p){const k=unitKWs(u);return {id:u.uid,name:C(u).name,power:power(u,p),basePower:C(u).power,symbol:symOf(u),color:C(u).color,tapped:u.tapped,equipped:u.mods.length||undefined,keywords:k.length?k:undefined};}
function stateFor(p){
  const me=G.players[p],op=G.players[opp(p)];
  return JSON.stringify({turn:G.turnNo,phase:G.phase,
    you:{deck:me.deck.length,hell:me.hell.length,lifeFlipped:me.life.filter(l=>l.up).length,criticallyWounded:me.life.every(l=>l.up),
      magicUsedThisTurn:Object.keys(me.used),
      hand:me.hand.map(i=>{const c=C(i);return {id:i.uid,name:c.name,type:c.subtype||c.type,cost:c.cost,gem:c.gem,power:c.power,color:c.color,symbol:c.type==="Avatar"?c.symbol:undefined};}),
      field:me.field.map(u=>unitInfo(u,p)),constructs:(me.cons||[]).map(k=>({id:k.uid,name:C(k).name,power:consPower(k)}))},
    opponent:{handCount:op.hand.length,deck:op.deck.length,lifeFlipped:op.life.filter(l=>l.up).length,criticallyWounded:op.life.every(l=>l.up),
      field:op.field.map(u=>unitInfo(u,opp(p))),constructs:(op.cons||[]).map(k=>({id:k.uid,name:C(k).name,power:consPower(k)}))},
    lands:G.lands.map(l=>({name:C(l).name,owner:l.owner===p?"you":"opponent"})),landSlots:landLimit()});
}
function mainPrompt(){
  const P=G.players[AI];
  const sums=P.hand.filter(i=>isAv(i)&&!summonCheck(AI,i)).map(i=>({id:i.uid,name:C(i).name,cost:C(i).cost,suggestedPay:(autoPay(AI,C(i).cost,i.uid)||[]).map(x=>x.uid)}));
  const mags=P.hand.filter(i=>C(i).type==="Magic"&&!magicCheck(AI,i)).map(i=>({id:i.uid,name:C(i).name}));
  const builds=P.hand.filter(i=>C(i).type==="Construct"&&!buildCheck(AI,i)).map(i=>({id:i.uid,name:C(i).name,cost:C(i).cost,suggestedPay:(autoPay(AI,C(i).cost,i.uid)||[]).map(x=>x.uid)}));
  return `You are "ซี" (Cee), a cheeky but friendly opponent playing the Thai card game Battle of Talingchan against the human "บอส". It is YOUR Main Phase. Play to win.
${RULES}

CARD LIST:
${cardRefText()}

STATE (ids like c12 are card instances):
${stateFor(AI)}

SUMMONS AVAILABLE NOW: ${JSON.stringify(sums)}
MAGIC CASTABLE NOW: ${JSON.stringify(mags)}
CONSTRUCTS YOU CAN BUILD NOW: ${JSON.stringify(builds)}
ACTIVATED ABILITIES YOU CAN USE NOW (use {"do":"ab","i":<i>,"id":"<card id>"}): ${JSON.stringify([...P.field,...(P.cons||[])].flatMap(x=>abilsFor(AI,x).filter(({a})=>!a.why(AI,x)).map(({a,i})=>({i,id:x.uid,card:C(x).name,what:a.label}))))}
TANK RANGERS THAT CAN BOARD A TANK NOW: ${JSON.stringify(P.field.filter(u=>RIDERS.has(u.print)).map(u=>({id:u.uid,name:C(u).name,tanks:boardTargets(AI,u).map(t=>t.uid)})).filter(x=>x.tanks.length))}
${landActWhy(AI)?"":"You may use เขาชนไก่ now (tap one of your untapped คน Avatars, scout 1)."}
${landActWhy(AI,"SD05-014")?"":"You may use Land บึงทมิฬ now: {\"do\":\"land\",\"print\":\"SD05-014\",\"target\":\"<your untapped Avatar>\"} taps it and draws 1."}
${P.field.filter(u=>u.print==="SD05-005"&&!nurseWhy(AI,u)).map(u=>`คุณพยาบาล ${u.uid} can protect another บึงทมิฬ People: {"do":"act","what":"nurse","id":"${u.uid}","target":"<id>"}`).join("\n")}
${P.field.filter(u=>!tridentWhy(AI,u)).map(u=>`${u.uid} wears ตรีศูล ไตรตัน: {"do":"act","what":"trident","id":"${u.uid}"} fetches Land บึงทมิฬ from your deck.`).join("\n")}
${canBattle()?"After Main Phase you will get a Battle Phase this turn.":"No Battle Phase this turn (first player's first turn)."}

Reply with ONLY JSON: {"say":"one short playful line in Thai to บอส, max 60 characters","actions":[...]}
Action shapes:
{"do":"summon","id":"c12","pay":["c3","c5"],"target":"c40"}  pay = hand ids to discard (omit to use suggestedPay). target = Avatar for the จุติ of พระอิศวร (-4) or พระอินทร์ (+3); omit otherwise.
{"do":"build","id":"c9","pay":["c3"]}  build a Construct (omit pay to use suggestedPay)
{"do":"board","id":"c20","target":"c21"}  a Tank Ranger on your field climbs into your รถถัง (a รถถัง "Tank Ranger" needs a rider to attack)
{"do":"land","target":"c22"}  use เขาชนไก่: tap that คน Avatar and scout 1
{"do":"magic","id":"c7","target":"c40"}  for an equip Modification (target your Avatar) or ฮ่า ฮ่า ฮ่า ผมได้เลื่อนขั้น (any เทพ Avatar)
{"do":"magic","id":"c8","discard":"c9"}  for ความยุติธรรมสำหรับนนทก (discard a เทพ Avatar from hand, draw 2)
{"do":"magic","id":"c6"}  for เขาไกรลาส
Actions run in order; invalid ones are skipped. If you act, you will be asked again with the updated state, so a few actions at a time is fine. Use "actions":[] when you are finished with Main Phase.`;
}
function battlePrompt(){
  return `You are "ซี" (Cee) playing Battle of Talingchan against "บอส". It is YOUR Battle Phase.
${RULES}

STATE:
${stateFor(AI)}

Choose attacks, in order. Each attacker must be one of your untapped Avatars. Target is an opponent Avatar id, an opponent Construct id, or "life" (legal when the opponent has no Avatar at that moment, or the attacker has เตะไข่). "helpers" (optional) = ids of your other untapped Avatars with สามัคคี/แทงหลัง to lend POWER (they become tapped). พระนารายณ์ gets +2 POWER when it attacks (NOT included in its listed power). The opponent may redirect with โล่มนุษย์. Avoid suicidal attacks unless trading is good for you.
Reply with ONLY JSON: {"say":"one short playful line in Thai to บอส, max 60 characters","attacks":[{"attacker":"c12","target":"c40","helpers":["c14"]},{"attacker":"c15","target":"life"}]}  (empty list = no attack)`;
}
function reactAnyPrompt(ev,opts){
  const nm=id=>{const f=findUnit(id);if(f)return `${C(f.u).name} (POWER ${power(f.u,f.p)})`;const k=findCons(id);return k?`Construct ${C(k.k).name}`:"?";};
  const what=ev.kind==="summon"
    ?`บอส just summoned ${C(ev.unit).name} (POWER ${power(ev.unit,HUMAN)}, cost ${C(ev.unit).cost}${C(ev.unit).text?", effect: "+String(C(ev.unit).text).replace(/\n+/g," / "):""}).`
    :`บอส declared an attack: ${C(ev.attacker).name} (POWER ${power(ev.attacker,HUMAN)}) attacks ${ev.target==="life"?"your LIFE":"your "+nm(ev.target)}.`;
  const list=opts.map(i=>({id:i.uid,name:C(i).name,effect:String(C(i).text||"").replace(/\n+/g," / ")}));
  return `You are "ซี" playing Battle of Talingchan against "บอส". ${what}
${list.length?`You may answer with ONE React magic from your hand (React only once per turn), or pass and keep it for later.
REACT CARDS YOU CAN USE NOW: ${JSON.stringify(list)}`:"You have no React card you can use right now, so you must let it through: reply with use null and a short in-character reaction to this attack."}
(สละเพื่อนเพื่อช่วยเพื่อน also needs "target": the id of the Avatar to return to its owner's hand.)
STATE: ${stateFor(AI)}
Reply with ONLY JSON: {"use":"<card id>" or null,"target":"<avatar id, optional>","say":"short playful Thai line, max 40 characters"}`;
}
function reactPrompt(unit){
  return `You are "ซี" playing Battle of Talingchan against "บอส". บอส just summoned ${C(unit).name} (POWER ${power(unit,HUMAN)}, cost ${C(unit).cost}${C(unit).text?", effect: "+C(unit).text:""}). You hold the React magic อุบัติเหตุ!!! which destroys it right now (React only once per turn; 2 copies in your deck). Its จุติ effect still resolves even if destroyed.
STATE: ${stateFor(AI)}
Reply with ONLY JSON: {"use":true or false,"say":"short playful Thai line, max 40 characters"}`;
}
async function execAIAction(a,p=AI){
  if(!a||typeof a!=="object")return false;
  const ag=agents[p];ag.hint={target:a.target,discard:a.discard};
  let ok=false;
  try{
    if(a.do==="summon")ok=await summon(p,String(a.id),Array.isArray(a.pay)?a.pay.map(String):null);
    else if(a.do==="magic")ok=await castMagic(p,String(a.id));
    else if(a.do==="build")ok=await build(p,String(a.id),Array.isArray(a.pay)?a.pay.map(String):null);
    else if(a.do==="board")ok=await board(p,String(a.id),a.target?String(a.target):null);
    else if(a.do==="land")ok=await landAct(p,a.print?String(a.print):(a.id&&G.lands.find(l=>l.uid===String(a.id))||{}).print);
    else if(a.do==="ab"){const ab=ABILS[+a.i],x=findUnit(String(a.id))||findCons(String(a.id)),obj=(x&&x.p===p&&(x.u||x.k))||G.players[p].hand.find(i=>i.uid===String(a.id))||G.players[p].hell.find(i=>i.uid===String(a.id))||mzOf(p).find(i=>i.uid===String(a.id))||G.lands.find(l=>l.uid===String(a.id)&&l.owner===p)||(G.players[p].dark||[]).find(i=>i.uid===String(a.id));if(ab&&obj&&!ab.why(p,obj)){ok=await abFire(p,obj,ab);await runTriggers();}}
    else if(a.do==="act"&&a.what==="nurse")ok=await nurse(p,String(a.id),a.target?String(a.target):null);
    else if(a.do==="act"&&a.what==="trident")ok=await trident(p,String(a.id));
  }finally{ag.hint={};}
  return ok;
}
async function runAI(){
  if(G.over||G.active!==AI||UI.aiBusy)return;const gA=G;
  UI.aiBusy=true;render();
  try{
    if(G.phase==="main"){await sleep(500);await aiMain();}
    if(G.over)return;
    if(canBattle()&&(G.phase==="main"||G.phase==="battle")){
      if(G.phase==="main"){await goBattle();await sleep(450);}
      await aiBattle();
    }
    if(G.over)return;
    await sleep(400);
  }finally{UI.aiBusy=false;}
  if(G===gA&&!G.over&&G.active===AI)await endTurn();
}
async function aiMain(){
  await samplePromise;
  if(aiMode==="claude"){
    for(let r=0;r<3&&!G.over;r++){
      setThinking(true);const plan=await askClaude(mainPrompt());setThinking(false);
      if(!plan){await botMain();return;}
      if(plan.say)speak(plan.say);
      const acts=Array.isArray(plan.actions)?plan.actions.slice(0,8):[];
      if(!acts.length)return;
      let did=0;
      for(const a of acts){if(G.over)return;if(await execAIAction(a)){did++;await sleep(500);}}
      if(!did)return;
    }
    return;
  }
  await botMain();
}
async function aiBattle(){
  if(G.over||G.phase!=="battle")return;
  if(aiMode==="claude"&&G.players[AI].field.some(u=>!u.tapped)){
    setThinking(true);const plan=await askClaude(battlePrompt());setThinking(false);
    if(plan){
      if(plan.say)speak(plan.say);
      for(const a of (Array.isArray(plan.attacks)?plan.attacks:[]).slice(0,4)){
        if(G.over)return;
        const tg=a&&a.target==="life"?"life":String(a&&a.target);
        aiAgent.hint={helpers:Array.isArray(a&&a.helpers)?a.helpers.map(String):undefined};
        try{if(await attack(AI,String(a&&a.attacker),tg))await sleep(600);}finally{aiAgent.hint={};}
      }
      return;
    }
  }
  await botBattle();
}

/* ---- fallback bot (also used when Claude is unavailable) ---- */
const pick=a=>a[Math.floor(Math.random()*a.length)];
function botNext(p=AI){
  const P=G.players[p],O=G.players[opp(p)],has=pr=>P.hand.find(i=>i.print===pr);
  {const r=xBotNext(p);if(r)return r;}
  const land=has("SD01-020");
  if(land&&!magicCheck(p,land)&&!(hasLand("SD01-020")&&G.lands.length>=landLimit())&&P.field.concat(P.hand).filter(i=>isAv(i)&&isTep(i)).length>=O.field.filter(isTep).length)
    return {do:"magic",id:land.uid};
  const jus=has("SD01-018");
  if(jus&&!magicCheck(p,jus)){
    const d=P.hand.filter(i=>isAv(i)&&isTep(i)).sort((a,b)=>keepValue(a,p)-keepValue(b,p))[0];
    if(d&&keepValue(d,p)<=3.2)return {do:"magic",id:jus.uid,discard:d.uid};
  }
  // BT02
  const ng2=has("BT02-048");if(ng2&&!magicCheck(p,ng2)&&canBattle()&&O.field.some(u=>innateKW(C(u)).size||effectAuto(C(u))&&C(u).text))return {do:"magic",id:ng2.uid};
  const br2=has("BT02-046");if(br2&&!magicCheck(p,br2)){const t=O.field.filter(u=>canTarget(u,p)).sort((a,b)=>(C(b).cost||0)-(C(a).cost||0))[0];if(t&&(C(t).cost||0)>=4)return {do:"magic",id:br2.uid,target:t.uid};}
  const ch2=has("BT02-043");if(ch2&&!magicCheck(p,ch2)&&O.field.some(u=>power(u)>=4))return {do:"magic",id:ch2.uid};
  const vt2=has("BT02-042");if(vt2&&!magicCheck(p,vt2)&&!canBattle()){const sum=P.field.reduce((s2,u)=>s2+power(u,p),0);const t=O.field.filter(u=>power(u)<sum&&canTarget(u,p)).sort((a,b)=>power(b)-power(a))[0];if(t&&power(t)>=4)return {do:"magic",id:vt2.uid,target:t.uid};}
  const bf2=has("BT02-047");if(bf2&&!magicCheck(p,bf2)&&P.hand.length<=3&&P.field.some(u=>isBug(u)&&keepValue(u,p)<2.5))return {do:"magic",id:bf2.uid};
  for(const pr of ["BT02-056","BT02-055","BT02-057"]){const m=has(pr);if(m&&!magicCheck(p,m)&&P.field.length)return {do:"magic",id:m.uid,target:P.field.slice().sort((a,b)=>power(b,p)-power(a,p))[0].uid};}
  const gd2=has("BT02-058");if(gd2&&!magicCheck(p,gd2)&&!hasLand("BT02-058")&&P.hell.some(i=>isAv(i)&&isNiray(i)))return {do:"magic",id:gd2.uid};
  if(!landActWhy(p,"BT02-058"))return {do:"land",print:"BT02-058"};
  const bg2=has("BT02-059");if(bg2&&!magicCheck(p,bg2)&&!hasLand("BT02-059")&&P.field.filter(isBug).length>=2)return {do:"magic",id:bg2.uid};
  if(!landActWhy(p,"BT02-060")&&P.hand.some(i=>keepValue(i,p)<2))return {do:"land",print:"BT02-060"};
  // BT01
  const mt1=has("BT01-036");if(mt1&&!magicCheck(p,mt1)&&O.field.length>=2)return {do:"magic",id:mt1.uid};
  const cj1=has("BT01-038");if(cj1&&!magicCheck(p,cj1))return {do:"magic",id:cj1.uid};
  const fc1=has("BT01-037");if(fc1&&!magicCheck(p,fc1)&&P.hand.length<=3&&P.field.some(u=>hasSym(u,"สัตว์")&&keepValue(u,p)<2.5))return {do:"magic",id:fc1.uid};
  for(const pr of ["BT01-045","BT01-046","BT01-043"]){const m=has(pr);if(m&&!magicCheck(p,m)&&P.field.length&&P.life.filter(l=>!l.up).length>=2)return {do:"magic",id:m.uid,target:P.field.slice().sort((a,b)=>power(b,p)-power(a,p))[0].uid};}
  const ld48=has("BT01-048");if(ld48&&!magicCheck(p,ld48)&&!hasLand("BT01-048")&&P.field.filter(u=>[...LAND48].some(y=>hasSym(u,y))).length>O.field.filter(u=>[...LAND48].some(y=>hasSym(u,y))).length)return {do:"magic",id:ld48.uid};
  const ld50=has("BT01-050");if(ld50&&!magicCheck(p,ld50)&&!hasLand("BT01-050"))return {do:"magic",id:ld50.uid};
  if(!landActWhy(p,"BT01-050")&&P.hand.length>=4&&P.hell.some(i=>isAv(i)&&(C(i).cost||0)<=3&&keepValue(i,p)>=3))return {do:"land",print:"BT01-050"};
  // วานร
  const hr9=has("SD09-013");if(hr9&&!magicCheck(p,hr9)){const t=O.field.filter(u=>canTarget(u,p)).sort((a,b)=>power(b)-power(a))[0];if(t&&power(t)>=3)return {do:"magic",id:hr9.uid,target:t.uid};}
  const el9=has("SD09-014");if(el9&&!magicCheck(p,el9)&&P.field.some(u=>isWanorn(u)&&keepValue(u,p)<2.5))return {do:"magic",id:el9.uid};
  const ld9=has("SD09-020");if(ld9&&!magicCheck(p,ld9)&&!hasLand("SD09-020")&&P.field.concat(P.hand).filter(isWanorn).length>=2)return {do:"magic",id:ld9.uid};
  if(!landActWhy(p,"SD09-020")){const lo=P.field.filter(u=>isWanorn(u)&&keepValue(u,p)<2).sort((a,b)=>keepValue(a,p)-keepValue(b,p))[0];if(lo&&P.hand.length<=5)return {do:"land",print:"SD09-020",target:lo.uid};}
  const sw9=has("SD09-019");if(sw9&&!magicCheck(p,sw9))return {do:"magic",id:sw9.uid};
  const tp9=has("SD09-018");if(tp9&&!magicCheck(p,tp9)&&P.hell.some(i=>i.print==="SD09-001"||i.print==="SD09-002"))return {do:"magic",id:tp9.uid};
  // รัททาทุย
  for(const x of [...P.field,...(P.cons||[]),...P.hand,...P.hell,...mzOf(p),...G.lands.filter(l=>l.owner===p),...(P.dark||[])])for(const {a,i} of abilsFor(p,x))if(!a.why(p,x)&&a.bot(p,x))return {do:"ab",i,id:x.uid};
  const rm8=has("SD08-012");if(rm8&&!magicCheck(p,rm8))return {do:"magic",id:rm8.uid};
  const ch8=has("SD08-013");if(ch8&&!magicCheck(p,ch8))return {do:"magic",id:ch8.uid};
  const br8=has("SD08-014");if(br8&&!magicCheck(p,br8)&&P.hand.filter(i=>isAv(i)&&isRat(i)).length>=2)return {do:"magic",id:br8.uid};
  const ld8=has("SD08-017");if(ld8&&!magicCheck(p,ld8)&&!hasLand("SD08-017")&&P.field.length&&P.field.every(u=>isRat(u)))return {do:"magic",id:ld8.uid};
  const gl8=has("SD08-016");if(gl8&&!magicCheck(p,gl8)&&P.field.filter(u=>isRat(u)).length>=3)return {do:"magic",id:gl8.uid};
  // สามก๊ก
  const sw7=has("SD07-013");if(sw7&&!magicCheck(p,sw7))return {do:"magic",id:sw7.uid};
  const st7=has("SD07-014");if(st7&&!magicCheck(p,st7)&&canBattle()){const t=stealTargets(p).sort((a,b)=>power(b)-power(a))[0];if(t&&power(t)>=4)return {do:"magic",id:st7.uid,target:t.uid};}
  const sb7=has("SD07-015");if(sb7&&!magicCheck(p,sb7)&&(P.hand.length<=4||P.field.filter(isKhunphon).length>=2))return {do:"magic",id:sb7.uid};
  const ll7=has("SD07-019");if(ll7&&!magicCheck(p,ll7)&&!hasLand("SD07-019")&&new Set(P.field.concat(P.hand).filter(isAv).flatMap(i=>colorsOf(i))).size>=4)return {do:"magic",id:ll7.uid};
  // ค่ายบางระจัน
  const ldr=has("SD06-012");if(ldr&&!magicCheck(p,ldr)&&P.hand.length>=5)return {do:"magic",id:ldr.uid};
  const vsp=has("SD06-013");if(vsp&&!magicCheck(p,vsp)&&P.hand.length>=3)return {do:"magic",id:vsp.uid};
  for(const u of P.field.filter(x=>x.print==="SD06-008")){const t=boardTargets(p,u).sort((a,b)=>power(b,p)-power(a,p))[0];if(t&&P.field.length>=3)return {do:"board",id:u.uid,target:t.uid};}
  // บึงทมิฬ
  for(const u of P.field.filter(x=>x.print==="SD05-005"&&!nurseWhy(p,x))){
    const t=P.field.filter(x=>x!==u&&isPeople(x)).sort((a,b)=>keepValue(b,p)-keepValue(a,p))[0];
    if(t&&t.guardUntil==null)return {do:"act",what:"nurse",id:u.uid,target:t.uid};
  }
  for(const u of P.field.filter(x=>!tridentWhy(p,x)))if(!swampLand())return {do:"act",what:"trident",id:u.uid};
  const sw=has("SD05-014");if(sw&&!magicCheck(p,sw)&&!swampLand())return {do:"magic",id:sw.uid};
  if(!landActWhy(p,"SD05-014")){const lo=P.field.filter(u=>!u.tapped&&power(u,p)<=1).sort((a,b)=>power(a,p)-power(b,p))[0];if(lo)return {do:"land",print:"SD05-014",target:lo.uid};}
  const gw=has("SD05-015");if(gw&&!magicCheck(p,gw))return {do:"magic",id:gw.uid};
  for(const pr of ["SD05-017","SD05-018"]){const m=has(pr);if(m&&!magicCheck(p,m)&&!(pr==="SD05-018"&&swampLand()))return {do:"magic",id:m.uid};}
  const pm=has("SD05-019");if(pm&&!magicCheck(p,pm)&&P.deck.length>O.deck.length+8)return {do:"magic",id:pm.uid};
  // Tank Ranger: climb into a tank that needs a rider (or gets +1 from จ่าแดงเดือด)
  for(const r of P.field.filter(u=>RIDERS.has(u.print))){
    const ts=boardTargets(p,r).sort((a,b)=>(ridersOf(a).length-ridersOf(b).length));
    const need=ts.find(t=>t.print==="SD04-004"&&!ridersOf(t).length)||(r.print==="SD04-003"?ts[0]:null);
    if(need)return {do:"board",id:r.uid,target:need.uid};
  }
  const rl=has("SD04-014");if(rl&&!magicCheck(p,rl))return {do:"magic",id:rl.uid};
  const md=has("SD04-015");if(md&&!magicCheck(p,md)&&P.life.filter(l=>l.up).length>=2)return {do:"magic",id:md.uid};
  const bd=has("SD04-016");if(bd&&!magicCheck(p,bd)&&fieldRoom(p))return {do:"magic",id:bd.uid};
  const kc=has("SD04-020");if(kc&&!magicCheck(p,kc)&&!hasLand("SD04-020")&&P.field.concat(P.hand).filter(i=>isAv(i)&&isKon(i)).length>=3)return {do:"magic",id:kc.uid};
  if(!landActWhy(p)){const lo=P.field.filter(u=>isKon(u)&&!u.tapped&&power(u,p)<=1).sort((a,b)=>power(a,p)-power(b,p))[0];if(lo)return {do:"land",target:lo.uid};}
  const kt=has("SD03-016");
  if(kt&&!magicCheck(p,kt)&&P.deck.length>10){
    const d=P.hand.filter(i=>isAv(i)&&isHellSym(i)).sort((a,b)=>keepValue(a,p)-keepValue(b,p))[0];
    if(d&&keepValue(d,p)<=3.5)return {do:"magic",id:kt.uid,discard:d.uid};
  }
  const bk=has("SD03-017");if(bk&&!magicCheck(p,bk))return {do:"magic",id:bk.uid};
  const smp=has("SD03-019");
  if(smp&&!magicCheck(p,smp)&&!hasLand("SD03-019")&&P.field.concat(P.hand).filter(i=>isAv(i)&&isHellSym(i)).length>=2)return {do:"magic",id:smp.uid};
  const bomb=has("SD02-016");
  if(bomb&&!magicCheck(p,bomb)){
    const set=bombSet(p),lost=set.filter(x=>P.field.includes(x)).reduce((s,u)=>s+power(u,p),0);
    if(O.field.length>=2&&O.field.reduce((s,u)=>s+power(u,opp(p))+1,0)>=lost+4)return {do:"magic",id:bomb.uid};
  }
  const sl=has("SD02-020");
  if(sl&&!magicCheck(p,sl)&&!hasLand("SD02-020")&&P.field.concat(P.hand).filter(i=>isAv(i)&&isTrio(i)).length>=2)return {do:"magic",id:sl.uid};
  const bp=has("SD02-018");
  if(bp&&!magicCheck(p,bp)){
    const tr=P.hand.filter(i=>isAv(i)&&isTrio(i)),dup=tr.find(i=>tr.filter(j=>C(j).name===C(i).name).length>=2||P.field.some(u=>C(u).name===C(i).name));
    if(dup||P.hand.length<=3)return {do:"magic",id:bp.uid,discard:(dup||tr[0]).uid};
  }
  const sv=has("SD02-019");
  if(sv&&!magicCheck(p,sv)){
    const big=O.field.filter(t=>power(t,opp(p))>=5&&!P.field.some(u=>power(u,p)>power(t,opp(p)))).sort((a,b)=>power(b,opp(p))-power(a,opp(p)))[0];
    if(big)return {do:"magic",id:sv.uid,target:big.uid};
  }
  for(const k of P.hand.filter(i=>C(i).type==="Construct"&&!buildCheck(p,i))){
    const pay=autoPay(p,C(k).cost||0,k.uid);
    if(pay&&pay.reduce((s,x)=>s+keepValue(x,p),0)<=5)return {do:"build",id:k.uid,pay:pay.map(x=>x.uid)};
  }
  if(P.field.length<4){
    const opts=P.hand.filter(i=>isAv(i)&&(!(C(i).power===0&&(C(i).gem||0)>=3)||(i.print==="SD03-005"&&nirayNames(p)>=2))&&!summonCheck(p,i)).map(i=>{
      const pay=autoPay(p,C(i).cost,i.uid);if(!pay)return null;
      let v=C(i).power+innateKW(C(i)).size*1.2+({"SD01-005":6,"SD01-001":3,"SD01-003":1.5,"SD01-004":P.field.filter(isTep).length+0.5,
        "SD02-001":2,"SD02-002":2,"SD02-003":2,"SD02-004":P.hell.filter(isTrio).length*0.6+1,"SD02-005":Math.min(3,P.hell.filter(isTrio).length)*1.6,
        "SD03-001":P.hell.some(x=>isAv(x)&&isNiray(x))?3:0,"SD03-005":nirayNames(p),"SD03-002":1,"SD03-004":1,
        "SD05-006":4,"SD05-003":tappedCount()?1:0,
        "SD06-004":!controlsCamp(p)&&P.deck.some(x=>x.print==="SD06-018")&&P.hand.length>=4?3:0,"SD06-001":2,
        "SD04-004":P.field.concat(P.hand).some(x=>RIDERS.has(x.print))?0:-3,"SD04-005":3,"SD04-001":P.field.some(isTank)?2:0,"SD04-002":P.field.some(isTank)&&P.life.some(l=>l.up)?2:0}[i.print]||0);
      v-=pay.reduce((s,x)=>s+keepValue(x,p),0)*0.55;
      if(i.print==="SD01-011"&&P.field.length>=2)v-=2;
      return {i,pay,v};
    }).filter(Boolean).sort((a,b)=>b.v-a.v);
    if(opts.length&&opts[0].v>0)return {do:"summon",id:opts[0].i.uid,pay:opts[0].pay.map(x=>x.uid)};
  }
  const mod=P.hand.find(i=>C(i).subtype==="Modification"&&isGenericMod(C(i))&&!magicCheck(p,i));
  if(mod)return {do:"magic",id:mod.uid};
  const ha=has("SD01-019");
  if(ha&&!magicCheck(p,ha)&&canBattle()&&O.field.length){
    for(const a of P.field.filter(u=>!u.tapped&&isTep(u))){
      const pa=power(a,p);
      const t=O.field.find(t=>{const pt=power(t,opp(p));return pt>=pa&&pt<pa+2;});
      if(t)return {do:"magic",id:ha.uid,target:a.uid};
    }
  }
  return null;
}
async function botMain(p=AI){
  let said=false;
  for(let k=0;k<12&&!G.over;k++){
    const a=botNext(p);if(!a)break;
    if(!said&&p===AI){speak(pick(["ตาเราบ้างละนะ","ดูของดีหน่อยบอส","เทพลงสนาม!","จัดไปอย่าให้เสีย"]));said=true;}
    if(!(await execAIAction(a,p)))break;
    await sleep(500);
  }
}
async function botBattle(p=AI){
  const boardTapped=async()=>{const P=G.players[p];
    for(const t of P.field.filter(u=>u.print==="SD04-004"&&!u.tapped&&!ridersOf(u).length)){const r=P.field.find(u=>RIDERS.has(u.print)&&u.tapped&&canBoard(t,u));if(r)await board(p,r.uid,t.uid);}};
  const P=G.players[p],o=opp(p),O=G.players[o];const skip=new Set();
  for(let k=0;k<6&&!G.over;k++){
    await boardTapped();
    const a=P.field.filter(u=>!u.tapped&&!skip.has(u.uid)&&!((u.print==="SD04-004"||u.print==="BT02-029")&&!ridersOf(u).length)&&!(u.print==="BT02-024"&&!noAbil(u))&&!(P.onlyBugAtk===G.turnNo&&!isBug(u))).sort((x,y)=>power(y,p)-power(x,p))[0];
    if(!a)break;
    const pa=power(a,p)+(a.print==="SD01-002"?2:0)+(prn(a)==="SD05-001"&&!noAbil(a)?tappedCount()+(a.tapped?0:1):0);
    let tg=null;
    if((!O.field.length||hasKW(a,"เตะไข่"))&&pa>0&&!(a.print==="SD06-003"&&!controlsCamp(p))&&!(a.print==="SD06-002"&&O.field.length&&!P.field.some(u=>u!==a&&keepValue(u,p)<2)))tg="life";
    else if(O.field.length){
      const kill=O.field.filter(t=>power(t,o)<pa||(power(t,o)===pa&&hasKW(a,"ลูกฮึด")&&!hasKW(t,"ลูกฮึด"))).sort((x,y)=>power(y,o)-power(x,o))[0];
      if(kill)tg=kill.uid;
      else{const tr=O.field.find(t=>power(t,o)===pa&&keepValue(t,o)>=keepValue(a,p));if(tr)tg=tr.uid;}
      if(!tg){ // with สามัคคี / same-colour แทงหลัง allies
        const extra=P.field.filter(u=>u!==a&&!u.tapped&&(hasKW(u,"สามัคคี")||(hasKW(u,"แทงหลัง")&&C(u).color===C(a).color))).reduce((s,u)=>s+power(u,p)+(hasKW(u,"สามัคคี")?0:1),0);
        const t2=O.field.filter(t=>power(t,o)<pa+extra).sort((x,y)=>power(y,o)-power(x,o))[0];if(t2)tg=t2.uid;
      }
    }
    if(!tg){const kc=(O.cons||[]).filter(x=>consPower(x)<pa).sort((x,y)=>consPower(y)-consPower(x))[0];if(kc)tg=kc.uid;}
    if(!tg){skip.add(a.uid);continue;}
    if(tg==="life"&&p===AI)speak(pick(["เปิด LIFE หน่อยนะบอส","ไม่มีใครกันแล้วนี่","ตรงเข้าไปเลย!"]));
    await attack(p,a.uid,tg);await sleep(600);
  }
}
function speak(t){if(typeof t==="string"&&G&&G.players&&G.players[HUMAN])t=t.replace(/บอส(?!ทุเรียน)/g,PN(HUMAN).trim());G.cee=String(t).slice(0,90);UI.ceeUntil=Date.now()+5200;setTimeout(renderCee,5300);renderCee();const b=$("ceeBox");b.classList.remove("talk");void b.offsetWidth;b.classList.add("talk");}
function setThinking(v){UI.thinking=v;renderCee();}

/* ================= MOTION ================= */
let DRAG_LANDING=null;
function cancelDragLanding(){
  if(!DRAG_LANDING)return;
  const dl=DRAG_LANDING;DRAG_LANDING=null;
  if(dl.el)dl.el.classList.remove("dragging");
  if(dl.ghost){
    const handEl=document.querySelector(`#myHand [data-uid="${dl.uid}"]`);
    if(handEl){
      const r=handEl.getBoundingClientRect(),g=dl.ghost.getBoundingClientRect();
      dl.ghost.animate([{transform:`translate(${r.left-g.left}px,${r.top-g.top}px)`}],{duration:240,easing:"ease-out",fill:"forwards"}).finished.catch(()=>{})
        .then(()=>{try{dl.ghost.remove();}catch(e){}render();});
    }else{
      try{dl.ghost.remove();}catch(e){}render();
    }
  }else render();
}
function snapshot(){
  const m=new Map();
  if(RM)return m;
  document.querySelectorAll("#table [data-uid]").forEach(el=>{
    // visual position (mid-flight included), then drop running animations so the stored transform is the element's own
    const r=el.getBoundingClientRect();
    el.getAnimations().forEach(a=>a.cancel());
    m.set(el.dataset.uid,{r,w:el.offsetWidth,t:getComputedStyle(el).transform,html:el.outerHTML});
  });
  if(DRAG_LANDING&&DRAG_LANDING.ghost){
    const gr=DRAG_LANDING.ghost.getBoundingClientRect();
    const r=(gr&&gr.width>0)?gr:DRAG_LANDING.rect;
    m.set(DRAG_LANDING.uid,{r,w:DRAG_LANDING.ghost.offsetWidth||(r?r.width:80),t:"none",html:DRAG_LANDING.ghost.outerHTML});
  }
  return m;
}
function ownerOfHand(uid){for(const p of [0,1])if(G.players[p].hand.some(i=>i.uid===uid))return p;return -1;}
function ownerOfHell(uid){for(const p of [0,1])if(G.players[p].hell.some(i=>i.uid===uid))return p;return -1;}
function ownerOfDeck(uid){for(const p of [0,1])if(G.players[p].deck.some(i=>i.uid===uid))return p;return -1;}
function playFlip(before,firstPaint){
  if(RM)return;
  let spawn=0;
  document.querySelectorAll("#table [data-uid]").forEach(el=>{
    const uid=el.dataset.uid,b=before.get(uid);
    const nr=el.getBoundingClientRect();if(!nr.width)return;
    let from,fw,ft="none",delay=0;
    if(b){from=b.r;fw=b.w;ft=b.t;}
    else{
      const hp=ownerOfHand(uid);if(hp<0)return;
      const d=document.querySelector(`#mat${hp} .deckback`);if(!d)return;
      from=d.getBoundingClientRect();fw=d.offsetWidth;delay=(spawn++)*50;
    }
    const nt=getComputedStyle(el).transform;
    const dx=(from.left+from.width/2)-(nr.left+nr.width/2),dy=(from.top+from.height/2)-(nr.top+nr.height/2);
    if(b&&Math.abs(dx)<1&&Math.abs(dy)<1&&ft===nt)return;
    const sc=Math.max(.3,Math.min(3,fw/(el.offsetWidth||fw)));
    const base=nt==="none"?"":nt,old=ft==="none"?"":ft;
    el.animate([{transform:`translate(${dx}px,${dy}px) scale(${sc}) ${old}`,zIndex:5},{transform:base||"none",zIndex:5}],
      {duration:b?300:320,delay,easing:"cubic-bezier(.2,.8,.25,1)",fill:"backwards"});
  });
  if(DRAG_LANDING&&DRAG_LANDING.ghost){
    const cardOnBoard=document.querySelector(`#table [data-uid="${DRAG_LANDING.uid}"]:not(#myHand *)`);
    if(cardOnBoard){
      try{DRAG_LANDING.ghost.remove();}catch(e){}
      DRAG_LANDING=null;
    }
  }
  for(const [uid,b] of before){
    if(DRAG_LANDING&&DRAG_LANDING.uid===uid)continue;
    if(document.querySelector(`#table [data-uid="${uid}"]`))continue;
    let dest=null;const hp=ownerOfHell(uid),dp=ownerOfDeck(uid);
    if(hp>=0)dest=document.querySelector(`#mat${hp} .z-hell`);
    else if(dp>=0)dest=document.querySelector(`#mat${dp} .deckback`);
    ghost(b,dest);
  }
}
function ghost(b,dest){
  const fx=$("fx");const wrap=document.createElement("div");wrap.innerHTML=b.html;const el=wrap.firstElementChild;if(!el)return;
  el.classList.remove("focus","pick","sel","dim");
  Object.assign(el.style,{left:b.r.left+(b.r.width-b.w)/2+"px",top:b.r.top+(b.r.height-b.w*528/388)/2+"px",width:b.w+"px",transform:b.t==="none"?"":b.t});
  fx.appendChild(el);
  let kf;
  if(dest){
    const d=dest.getBoundingClientRect();
    const dx=(d.left+d.width/2)-(b.r.left+b.r.width/2),dy=(d.top+d.height/2)-(b.r.top+b.r.height/2);
    kf=[{transform:`${b.t==="none"?"":b.t}`,opacity:1},{transform:`translate(${dx}px,${dy}px) scale(.55) rotate(-8deg)`,opacity:.15}];
  }else kf=[{opacity:1},{opacity:0,transform:"scale(.8)"}];
  el.animate(kf,{duration:520,easing:"cubic-bezier(.5,0,.75,0)"}).finished.then(()=>el.remove(),()=>el.remove());
  setTimeout(()=>el.remove(),900);
}
async function lungeFx(uid,target){
  const a=document.querySelector(`#table [data-uid="${uid}"]`);
  if(RM||!a||!target){await sleep(150);return;}
  const ar=a.getBoundingClientRect(),tr=target.getBoundingClientRect();
  const dx=(tr.left+tr.width/2)-(ar.left+ar.width/2),dy=(tr.top+tr.height/2)-(ar.top+ar.height/2);
  const t=getComputedStyle(a).transform,base=t==="none"?"":t;
  await a.animate([{transform:base||"none",zIndex:6},{transform:`translate(${dx*.78}px,${dy*.78}px) ${base} scale(1.12)`,zIndex:6,offset:.5},{transform:base||"none",zIndex:6}],
    {duration:560,easing:"ease-in-out"}).finished.catch(()=>{});
}
async function hitFx(uids){
  if(RM){await sleep(150);return;}
  for(const uid of uids){
    const el=document.querySelector(`#table [data-uid="${uid}"]`);if(!el)continue;
    const t=getComputedStyle(el).transform,base=t==="none"?"":t;
    el.animate([{transform:`${base} translateX(0)`,filter:"none"},{transform:`${base} translateX(-6px)`,filter:"brightness(1.8) saturate(0)"},{transform:`${base} translateX(6px)`},{transform:`${base} translateX(-4px)`},{transform:`${base} translateX(0)`,filter:"none"}],{duration:380});
  }
  await sleep(400);
}
async function pulseFx(uid){
  const el=document.querySelector(`#table [data-uid="${uid}"]`);
  if(RM||!el)return;
  const t=getComputedStyle(el).transform,base=t==="none"?"":t;
  el.animate([{transform:base||"none",boxShadow:"0 0 0 0 rgba(255,212,0,.9)"},{transform:`${base} scale(1.1)`,boxShadow:"0 0 0 10px rgba(255,212,0,0)"},{transform:base||"none"}],{duration:520});
  await sleep(300);
}

/* ================= RENDER ================= */
const canHelp=u=>hasKW(u,"สามัคคี")||hasKW(u,"แทงหลัง");
/* attack mode on the table: which of my untapped Avatars can be tapped now */
function allyPickable(u){
  const m=UI.mode;if(!m||m.kind!=="attack"||u.tapped||u.uid===m.uid)return false;
  if(!G.players[HUMAN].field.includes(u))return false;
  if(m.chain)return canHelp(u);
  const a=findUnit(m.uid);return !!a&&canHelp(a.u);
}
function helperBonus(m){
  return (m.helpers||[]).map(id=>findUnit(id)).filter(Boolean).reduce((s,f)=>s+power(f.u,HUMAN)+(!hasKW(f.u,"สามัคคี")&&hasKW(f.u,"แทงหลัง")?1:0),0);
}
function isPick(uid){return UI.mode&&UI.mode.kind==="target"&&UI.mode.uids.includes(uid);}
function powSVG(n,dir){
  const t=String(n),fs=t.length>1?30:36,col=dir>0?"#14903a":dir<0?"#d4140c":"#151515";
  return '<svg viewBox="0 0 64 66" aria-hidden="true">'
   +'<rect x="2" y="2" width="60" height="62" rx="6" fill="#e3261d" stroke="#151515" stroke-width="3.5"/>'
   +'<text x="32" y="16.5" text-anchor="middle" font-family="Bangers,Impact,sans-serif" font-size="14" letter-spacing=".6" fill="#fff" stroke="#151515" stroke-width="1.4" paint-order="stroke">POWER</text>'
   +'<rect class="pw-in" x="8" y="21" width="48" height="38" rx="3" stroke="#151515" stroke-width="3"/>'
   +'<text x="32" y="'+(t.length>1?51:53)+'" text-anchor="middle" font-family="Bangers,Impact,sans-serif" font-size="'+fs+'" fill="'+col+'" stroke="#fff" stroke-width="1" paint-order="stroke">'+t+'</text></svg>';
}
function costSVG(n,dir,col){
  const t=String(n),fs=t.length>1?28:34,num=dir<0?"#14903a":dir>0?"#d4140c":"#151515";
  return '<svg viewBox="0 0 60 72" aria-hidden="true">'
   +'<rect x="2" y="2" width="56" height="68" rx="6" fill="'+col+'" stroke="#151515" stroke-width="3.5"/>'
   +'<text x="30" y="17" text-anchor="middle" font-family="Bangers,Impact,sans-serif" font-size="14" letter-spacing=".8" fill="#fff" stroke="#151515" stroke-width="1.4" paint-order="stroke">COST</text>'
   +'<rect x="8" y="22" width="44" height="42" rx="3" fill="#fff" stroke="#151515" stroke-width="3"/>'
   +'<text x="30" y="'+(t.length>1?53:56)+'" text-anchor="middle" font-family="Bangers,Impact,sans-serif" font-size="'+fs+'" fill="'+num+'" stroke="#fff" stroke-width="1" paint-order="stroke">'+t+'</text></svg>';
}
function cardHTML(inst,o){
  const c=C(inst);o=o||{};
  const cls=["card",c.type==="Avatar"?"av":"mg"];
  if(o.unit&&inst.tapped)cls.push("tapped");
  if(o.big)cls.push("big");
  const live=!o.big&&!o.static;
  if(live&&UI.selected===inst.uid)cls.push("focus");
  if(live&&isPick(inst.uid))cls.push("pick");
  const m=UI.mode;
  if(live&&m&&(m.kind==="pay"||m.kind==="discard")&&m.sel.has(inst.uid))cls.push("sel");
  if(live&&m&&m.kind==="target"&&!m.uids.includes(inst.uid)&&((m.zone==="hand"&&o.zone==="myHand")||(m.zone==="unit"&&o.unit)))cls.push("dim");
  let band="";
  if(live&&m&&m.kind==="attack"&&(o.zone==="oppField"||o.zone==="oppCon")){cls.push("pick","foe");band=`<span class="c-band foe">เป้าหมาย</span>`;}
  if(live&&m&&m.kind==="attack"&&o.zone==="myField"){
    if(inst.uid===m.uid){cls.push("attacker");band=`<span class="c-band atk">ผู้โจมตี</span>`;}
    else if((m.helpers||[]).includes(inst.uid)){cls.push("helping");band=`<span class="c-band ally on">กำลังช่วย</span>`;}
    else if(allyPickable(inst)){cls.push("pick","ally");band=`<span class="c-band ally">${m.chain?"ช่วยเพิ่มได้":"ให้ช่วย"}</span>`;}
  }
  let pow="";
  if(o.unit&&(c.type==="Avatar"||c.type==="Token")){
    const pw=power(inst,o.owner);
    if(pw!==c.power)pow=`<span class="c-pow ${pw>c.power?"up":"down"}" title="POWER ตอนนี้ ${pw} (พิมพ์บนการ์ด ${c.power})">${powSVG(pw,pw-c.power)}</span>`;
  }else if(o.cons&&c.type==="Construct"){
    const pw=consPower(inst);
    if(pw!==c.power)pow=`<span class="c-pow ${pw>c.power?"up":"down"}">${powSVG(pw,pw-c.power)}</span>`;
  }
  let cst="";
  if(o.unit&&(c.type==="Avatar"||c.type==="Token")){
    const cv=costOf(inst),pc=c.cost||0;
    if(cv!==pc)cst=`<span class="c-costov" title="Cost ตอนนี้ ${cv} (พิมพ์บนการ์ด ${pc})">${costSVG(cv,cv-pc,COLOR_HEX[c.color]||"#6b6b6b")}</span>`;
  }
  const kws=o.unit&&!o.big&&(c.type==="Avatar"||c.type==="Token")?unitKWs(inst):[];const kwCont=(o.unit||o.cons)&&!o.big&&hasCont(inst);
  const buffs=o.unit&&inst.buffs&&inst.buffs.length?inst.buffs.reduce((s,b)=>s+b.v,0):0;
  const tag=o.big||o.static?"div":"button";
  return `<${tag} class="${cls.join(" ")}" ${tag==="button"?`type="button" data-uid="${inst.uid}" data-zone="${o.zone||""}"`:(o.static?`data-uid="${inst.uid}"`:"")} aria-label="${esc(c.name)}">
    ${c.type==="Avatar"||c.type==="Construct"?`<span class="c-cost">${c.cost}</span>`:`<span class="c-sub">${SUBTH[c.subtype]||(c.type==="Token"?"Token":"LIFE")}</span>`}
    <span class="c-gem">${c.gem||0}</span>
    <span class="c-art" aria-hidden="true">${esc((c.name||"").slice(0,1))}</span>
    <span class="c-name">${esc(c.name)}</span>
    ${c.type==="Avatar"?`<span class="c-fpow">${c.power}</span>`:""}
    <img class="face" src="${IMG(ART[inst.uid]||c.print)}" alt="" draggable="false" onerror="this.remove()">
    ${pow}${cst}
    ${o.unit&&inst.mods&&inst.mods.length?`<span class="c-mod">${inst.mods.length} สวมใส่</span>`:""}
    ${kws.length||kwCont?`<span class="c-kw">${kws.map(k=>`<i class="k-red">${esc(k)}</i>`).join("")}${kwCont?'<i class="k-green">ต่อเนื่อง</i>':""}</span>`:""}
    ${buffs?`<span class="c-buff">${buffs>0?"+":""}${buffs}</span>`:""}
  ${band}${live&&(o.zone==="land"||o.zone==="magic")?useBtnHTML(inst,o.zone):""}</${tag}>`;
}
let firstPaint=true;
/* animated fire rising from the bottom edge while it is the boss's turn */
const FIRE={on:false,raf:0,ps:[],t:0};
function fireTick(){
  const cv=$("turnFire");if(!cv)return;
  const w=cv.clientWidth,h=cv.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
  if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);}
  const x=cv.getContext("2d");x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);
  const g=x.createLinearGradient(0,h,0,0);g.addColorStop(0,"rgba(255,90,0,.55)");g.addColorStop(.45,"rgba(200,30,0,.18)");g.addColorStop(1,"rgba(120,0,0,0)");
  x.fillStyle=g;x.fillRect(0,0,w,h);
  if(FIRE.on){const n=Math.max(3,Math.round(w/110));for(let i=0;i<n;i++)FIRE.ps.push({x:Math.random()*w,y:h+20,r:26+Math.random()*44,vy:2+Math.random()*3.2,vx:(Math.random()-.5)*.6,life:1,dec:.008+Math.random()*.012,ph:Math.random()*6.28});}
  x.globalCompositeOperation="lighter";FIRE.t+=.05;
  FIRE.ps=FIRE.ps.filter(p=>p.life>0&&p.y>-40);
  for(const p of FIRE.ps){
    p.y-=p.vy;p.x+=p.vx+Math.sin(FIRE.t*2+p.ph)*.5;p.life-=p.dec;p.r*=.992;
    const a=Math.max(p.life,0),rg=x.createRadialGradient(p.x,p.y,0,p.x,p.y,p.r);
    const hot=a>.6;rg.addColorStop(0,hot?`rgba(255,240,150,${a*.55})`:`rgba(255,150,40,${a*.5})`);rg.addColorStop(.45,`rgba(255,90,10,${a*.32})`);rg.addColorStop(1,"rgba(200,20,0,0)");
    x.fillStyle=rg;x.beginPath();x.arc(p.x,p.y,p.r,0,6.283);x.fill();
  }
  x.globalCompositeOperation="source-over";
  if(FIRE.on||FIRE.ps.length)FIRE.raf=requestAnimationFrame(fireTick);else{FIRE.raf=0;x.clearRect(0,0,w,h);}
}
function syncFire(){
  const on=!!(G&&G.players&&G.active===HUMAN&&!G.over)&&!RM;const cv=$("turnFire");if(!cv)return;
  cv.classList.toggle("on",on);FIRE.on=on;if(on&&!FIRE.raf)FIRE.raf=requestAnimationFrame(fireTick);
}
function render(){
  const t=$("table");if(t&&G&&G.players&&!G.over)t.hidden=false;
  syncFire();if(!$("hellDefs").firstChild)$("hellDefs").innerHTML=HELL_GRAD;
  if(!G)return;
  const before=firstPaint?new Map():snapshot();
  renderTop();
  for(const p of [HUMAN,AI])renderMat(p);
  renderCenter();renderHands();renderPrompt();renderDetail();renderLog();renderCee();
  placePayZone();
  syncSideBoxes();
  placeActChip();
  playFlip(before,firstPaint);firstPaint=false;
}
function renderTop(){
  const ph=[["draw","Draw"],["main","Main"],["battle","Battle"],["end","End"]];
  $("phases").innerHTML=ph.map(([k,l])=>`<span class="ph${G.phase===k?" on":""}">${l}</span>`).join("");
  $("who").innerHTML=G.over?`<b>${esc(PN(G.over.winner))}</b>ชนะ`:G.phase==="setup"?"เตรียมเกม":`เทิร์น ${G.turnNo} · ตาของ<b>${esc(PN(G.active))}</b>`;
}
function renderMat(p){
  const P=G.players[p],me=p===HUMAN,zone=me?"myField":"oppField";
  // Tokens always sit at the right end of the Avatar Zone
  const isTok=u=>C(u).type==="Token",FO=[...P.field.filter(u=>!isTok(u)),...P.field.filter(isTok)];
  const paying=me&&UI.mode&&UI.mode.kind==="pay"&&!UI.mode.build;
  const payingCon=me&&UI.mode&&UI.mode.kind==="pay"&&UI.mode.build;
  let slots="";
  for(const u of FO.filter(u=>!isTok(u)))slots+=`<div class="slot">${cardHTML(u,{unit:true,owner:p,zone})}</div>`;
  if(paying)slots+=`<div class="slot pending">${cardHTML(UI.mode.inst,{zone:"paytarget"})}</div>`;
  for(const u of FO.filter(isTok))slots+=`<div class="slot">${cardHTML(u,{unit:true,owner:p,zone})}</div>`;
  const K=Math.max(4,P.field.length+(paying?1:0));
  // Magic zone: one column under each Avatar slot; equipped cards sit under their Avatar, overlapping when there are several.
  const mgOf=u=>{const ms=u.mods;
    return `<div class="mg-col">${ms.map((m,i)=>cardHTML(m,{zone:"magic"}).replace('<button class="card','<button style="--i:'+i+';--n:'+ms.length+'" class="card')).join("")}</div>`;};
  const mgCols=FO.filter(u=>!isTok(u)).map(mgOf).join("")+(paying?'<div class="mg-col"></div>':"")+FO.filter(isTok).map(mgOf).join("");
  const anyMod=P.field.some(u=>u.mods.length);
  const mgRes=G.res[p]?`<div class="mg-res">${cardHTML(G.res[p],{zone:"magic"})}<small>กำลังใช้</small></div>`:"";
  const icons=["Normal","Modification","React"].map(k=>`<span class="mg-ic${P.used[k]?" used":""}" title="${k} Magic${P.used[k]?" — ใช้แล้วเทิร์นนี้":""}">${ICON[k]}</span>`).join("");
  const atkU=UI.mode&&UI.mode.kind==="attack"&&findUnit(UI.mode.uid);
  const lifePick=!me&&!!atkU&&(!G.players[AI].field.length||hasKW(atkU.u,"เตะไข่"));
  const lifes=P.life.map(l=>`<div class="life${l.up?" up":""}" data-uid="${l.uid}" data-zone="life" title="${l.up?esc(C(l).name):"LIFE คว่ำอยู่"}">${l.up?`<img src="${IMG(ART[l.uid]||l.print)}" alt="">`:""}</div>`).join("");
  const top=P.hell[P.hell.length-1];
  const deckPick=me&&UI.mode&&UI.mode.kind==="draw";
  const crit=P.life.every(l=>l.up);
  $("life"+p).innerHTML=`<div class="z z-life"><span class="lifelab">LIFE CARD${crit?"<br>สาหัส!":""}</span>
      <div class="lifes lifezone${lifePick?" pick":""}" ${me?"":`data-act="oppLife" role="button" tabindex="${lifePick?0:-1}" aria-label="โจมตี LIFE ของคู่แข่ง"`}>${lifes}</div></div>`;
  const dk=(P.dark||[])[(P.dark||[]).length-1];
  $("dd"+p).innerHTML=profileHTML(p);;
  $("mat"+p).innerHTML=`
    <div class="z z-av"><span class="maxb red">MAX<b>${(()=>{try{return avCap(p);}catch(e){return 4;}})()}</b></span><span class="zwm" aria-hidden="true">AVATAR</span><div class="slots" style="--k:${K}">${slots}</div></div>
    <div class="z z-mg"><span class="zwm" aria-hidden="true">MAGIC</span><div class="mg-cols" style="--k:${K}">${mgCols}</div>${mzHTML(p)}${mgRes}<div class="mg-icons" aria-label="Magic ที่ใช้ไปแล้วในเทิร์นนี้">${icons}</div></div>
    <div class="z z-con" aria-label="Construct ของ${esc(P.name)}"><span class="maxb orange">MAX<b>3</b></span><div class="con-slots" style="--k:${Math.max(1,(P.cons||[]).length+(payingCon?1:0))}">${(P.cons||[]).map(c=>cardHTML(c,{zone:me?"myCon":"oppCon",cons:true})).join("")}${payingCon?`<span class="pending">${cardHTML(UI.mode.inst,{zone:"paytarget"})}</span>`:""}</div><span class="zwm zwm-con" aria-hidden="true">CONSTRUCT</span></div>
    <button type="button" class="z-home${lifePick?" pick":""}" ${me?'tabindex="-1"':'data-act="oppLife"'} aria-label="บ้านของ${esc(P.name)}${me?"":" — แตะเพื่อโจมตี LIFE"}">${HOME_SVG}</button>
    <button type="button" class="z z-hell" data-hell="${p}" aria-label="ดูนรกของ${esc(P.name)} ${P.hell.length} ใบ">${HELL_BACK}${top?cardHTML(top,{static:true}):""}${HELL_FRONT}<span class="hell-lab">HELL</span><span class="cnt">${P.hell.length}</span></button>
    <div class="z z-deck${deckPick?" pick":""}" ${me?`data-act="deck" role="button" tabindex="${deckPick?0:-1}" aria-label="จั่วการ์ดจาก Deck"`:""}>${xTopShown(p)&&P.deck[0]?cardHTML(P.deck[0],{static:true}):'<div class="deckback">DECK</div>'}<span class="cnt">${P.deck.length}</span></div>
    ${me&&UI.mode&&UI.mode.kind==="pay"?payZoneHTML():""}`;
}
/* ต้นงิ้วหนาม: tall trunk, whorled near-horizontal branches, thorns all along */
function ngiuTree(x,h,w,seed){
  let r=seed;const rnd=()=>(r=(r*9301+49297)%233280)/233280;
  const base=80,top=base-h,tw=w*.09;let d=`M${x-tw*1.6} ${base}C${x-tw} ${base-h*.25} ${x-tw*.7} ${top+h*.3} ${x-tw*.25} ${top}L${x+tw*.25} ${top}C${x+tw*.7} ${top+h*.3} ${x+tw} ${base-h*.25} ${x+tw*1.6} ${base}Z`;
  for(let k=0;k<4;k++){const y=top+h*(.14+k*.2),len=w*(.32+.12*(3-k)/3)*(0.8+rnd()*.4),th=Math.max(.7,tw*(.55-k*.08));
    for(const sd of [-1,1]){const ex=x+sd*len,ey=y-h*.05-rnd()*h*.06;
      d+=`M${x} ${y-th}Q${x+sd*len*.5} ${y-th-1.5} ${ex} ${ey}Q${x+sd*len*.5} ${y+th-.5} ${x} ${y+th}Z`;
      d+=`M${ex} ${ey}l${sd*.2} -${h*.07}l${sd*.9} ${h*.05}Z`;
      for(let t=1;t<4;t++){const tx=x+sd*len*t/4,ty=y-th+(ey-y)*t/4-.2;d+=`M${tx-.6} ${ty}l.6 -1.9l.6 1.9Z`;}}}
  for(let t=0;t<9;t++){const ty=base-h*.08-t*h*.1,sd=t%2?1:-1,hw=tw*(1.4-t*.11);d+=`M${x+sd*hw} ${ty-.8}l${sd*2.1} -.5l${-sd*.3} 1.6Z`;}
  return d;
}
const NGIU='<svg class="hell-trees" viewBox="0 0 60 80" preserveAspectRatio="xMidYMax slice" aria-hidden="true">'
 +'<path fill="#3a0904" opacity=".75" d="'+ngiuTree(4,74,30,3)+ngiuTree(56,72,30,11)+'"/>'
 +'<path fill="#120302" d="'+ngiuTree(17,80,34,7)+ngiuTree(44,78,34,5)+'"/></svg>';
const FLAME_D="M0 60V46C3 40 5 44 6 38C8 30 10 36 11 29C13 18 15 26 17 15C18 26 21 30 22 22C24 31 26 34 28 26C30 14 32 20 34 6C35 18 38 25 40 18C42 28 44 31 46 22C48 12 50 17 52 4C53 16 56 24 58 16C60 27 62 30 64 21C66 11 68 17 70 8C71 20 74 26 76 19C78 30 80 32 82 24C84 15 86 20 88 13C89 24 92 32 94 27C96 36 98 38 100 44V60Z";
const fl=(cls,fill,op)=>`<svg class="hf ${cls}" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"><path d="${FLAME_D}" fill="${fill}"${op?` opacity="${op}"`:""}/></svg>`;
const HELL_GRAD='<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>'
 +'<linearGradient id="hfO" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd23a"/><stop offset=".35" stop-color="#ff7a00"/><stop offset=".75" stop-color="#e02a06"/><stop offset="1" stop-color="#a00f02" stop-opacity=".0"/></linearGradient>'
 +'<linearGradient id="hfI" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fffbe0"/><stop offset=".4" stop-color="#ffe066"/><stop offset="1" stop-color="#ffa000" stop-opacity="0"/></linearGradient></defs></svg>';
const HELL_BACK=NGIU+'<span class="hell-glow"></span>'+fl("hf-b","url(#hfO)",".95")+fl("hf-i","url(#hfI)");
const HELL_FRONT="";
const HOME_SVG='<img class="home-img" src="img/home.png" alt="" aria-hidden="true" draggable="false">';
const GEM_SVG='<svg viewBox="0 0 20 22" aria-hidden="true"><path d="M10 1l8.5 6.2L10 21 1.5 7.2z"/><path d="M1.5 7.2h17M10 1L6 7.2 10 21l4-13.8z" fill="none"/></svg>';
function payZoneHTML(){ /* COST box for summons and Construct builds */
  const m=UI.mode,P=G.players[HUMAN],sel=P.hand.filter(i=>m.sel.has(i.uid));
  const sum=sel.reduce((a,i)=>a+gemOf(i,m.inst),0),ok=payValid(m.cost,sel,C(m.inst).color,m.inst);
  const gems=Array.from({length:Math.max(m.cost,sum)},(_,k)=>`<span class="pz-gem${k<sum?(k<m.cost?" on":" over"):""}">${GEM_SVG}</span>`).join("");
  return `<div class="payzone${ok?" ready":""}" id="payZ" role="group" aria-label="ช่องจ่าย Cost">
    <div class="pz-top"><span class="pz-head">จ่าย COST · ${esc(C(m.inst).name)}</span><button type="button" class="pz-x" data-act="cancel" aria-label="ยกเลิกการอัญเชิญ">ยกเลิก</button></div>
    <div class="pz-body">
      <div class="pz-mid">
        <div class="pz-gems" aria-label="GEM ${sum} จาก ${m.cost}">${gems}</div>
        <div class="pz-sum${ok?" ok":""}">GEM <b>${sum}</b> / ${m.cost}</div>
        <div class="pz-drop">${sel.map(i=>cardHTML(i,{zone:"pay"})).join("")||'<span class="pz-hint">ลากการ์ดจากมือ<br>มาวางตรงนี้</span>'}</div>
        <button type="button" class="pz-go" data-act="payOk" ${ok?"":"disabled"}>${m.build?"ก่อสร้าง":"อัญเชิญ"}</button>
        <div class="pz-why">${ok?(sel.length?"แตะการ์ดในช่องเพื่อเอาออก":""):esc(payWhy(m.cost,sel,C(m.inst).color,m.inst))}</div>
      </div>
    </div>
  </div>`;
}
/* put the COST box right of our HELL, or left of it when there is no room; keep it on screen and above the hand */
/* pop the COST box out beside the card that was just put down (right side, or left if there is no room), kept on screen and above the hand */
function placePayZone(){
  const z=$("payZ");if(!z||innerWidth<=620)return;
  const anchor=document.querySelector("#mat0 .pending")||document.querySelector("#mat0 .z-hell");if(!anchor)return;
  const a=anchor.getBoundingClientRect(),w=z.offsetWidth,ht=z.offsetHeight,pad=10,gap=26;
  let side="r",x=a.right+gap;
  if(x+w>innerWidth-pad){side="l";x=a.left-gap-w;}
  x=Math.max(pad,Math.min(x,innerWidth-w-pad));
  const hand=$("myHand"),handTop=innerHeight-(hand?hand.offsetHeight*.55:0);
  let y=a.top+a.height/2-ht/2;if(y+ht>handTop-6)y=handTop-6-ht;
  y=Math.max(pad,Math.min(y,innerHeight-ht-pad));
  z.style.left=x+"px";z.style.top=y+"px";
  z.classList.toggle("side-r",side==="r");z.classList.toggle("side-l",side==="l");
  z.style.setProperty("--ay",Math.max(24,Math.min(ht-24,a.top+a.height/2-y))+"px");
}
/* มิติมืด matches the DECK box; LAND sits on the centre line of the AVATAR zone */
function syncSideBoxes(){
  const hz=document.querySelector("#mat0 .z-hell");if(hz)document.documentElement.style.setProperty("--hellH",hz.offsetHeight+"px");
  const av=document.querySelector("#mat0 .z-av"),c=document.querySelector(".center"),l=$("landZ");
  if(av&&c&&l){if(innerWidth>620){const a=av.getBoundingClientRect(),b=c.getBoundingClientRect();l.style.left=(a.left+a.width/2-b.left)+"px";}else l.style.left="";}
}
addEventListener("resize",()=>{placePayZone();syncSideBoxes();placeCee();});
document.addEventListener("transitionend",e=>{if(e.target.classList&&e.target.classList.contains("pf-stack"))placeCee();});
function renderCenter(){
  // empty: a small dashed slot sitting in the gap; with Lands: the bare cards, larger, lying across both boards
  const lz=$("landZ");lz.classList.toggle("filled",G.lands.length>0);
  const lkey=G.lands.map(l=>l.uid+":"+l.owner+(useBtnHTML(l,"land")?"+":"")).join(",")+"|"+(G.lands.some(l=>l.uid===UI.selected)?UI.selected:"");
  if(lz.dataset.key===lkey&&!firstPaint)return;
  lz.dataset.key=lkey;
  lz.innerHTML=G.lands.length
    ?G.lands.map(l=>`<span class="land-card" title="${esc(C(l).name)} · ของ${esc(PN(l.owner))}">${cardHTML(l,{zone:"land"})}</span>`).join("")
    :`<span class="land-empty" title="ช่อง Land Magic">${ICON.Land}</span>`;
}
/* card-count badge beside each hand; it bounces when the number changes */
const lastHandN=[null,null];
const lastProfN=[null,null];
function profileHTML(p){
  const P=G.players[p],n=P.hand.length,bump=lastProfN[p]!==null&&lastProfN[p]!==n;lastProfN[p]=n;
  const face=P.face||"",turn=G.active===p&&!G.over;
  const uids=p===AI?P.hand.map(i=>`<span class="pf-u" data-uid="${i.uid}"></span>`).join(""):"";
  return `<button type="button" class="prof${turn?" turn":""}" data-prof="${p}" aria-label="โปรไฟล์${esc(P.name)} · การ์ดบนมือ ${n} ใบ">
    <span class="pf-stack"><span class="pf-ava">${P.avatar?`<img class="pf-own" src="${P.avatar}" alt="">`:""}</span>
    <span class="pf-name" style="--n:${Math.max(7,String(P.name).replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g,"").length)}">${esc(P.name)}</span>
    <span class="pf-card${bump?" bump":""}"><b>${n}</b>${uids}</span></span>
  </button>`;
}
function showProfile(p){
  const P=G.players[p],me=p===HUMAN,up=P.life.filter(l=>!l.up).length;
  const body=`<div class="pf-sheet">
    <div class="pf-big">${P.avatar?`<img class="pf-own" src="${P.avatar}" alt="">`:""}</div>
    <div class="pf-rows">
      
      <div class="go-row"><span>การ์ดบนมือ</span><b>${P.hand.length} ใบ</b></div>
      <div class="go-row"><span>Deck เหลือ</span><b>${P.deck.length} ใบ</b></div>
      <div class="go-row"><span>นรก / มิติมืด</span><b>${P.hell.length} / ${(P.dark||[]).length}</b></div>
      <div class="go-row"><span>LIFE คว่ำอยู่</span><b>${up}/${P.life.length}</b></div>
    </div></div>`;
  const btns=me&&!G.over?[["ปิด",null,""],["ยอมแพ้","give","danger"]]:[["ปิด",null,"primary"]];
  modalAsk(`โปรไฟล์ของ${P.name}`,body,btns).then(async v=>{
    if(v!=="give"||G.over)return;
    const ok=await modalAsk("ยอมแพ้?",`<p>เกมนี้จะจบทันที และนับว่า <b>${esc(G.players[AI].name)}</b> ชนะ${G.turnNo<3?"<br><small>ยอมแพ้ก่อนเทิร์น 3 จะไม่ได้ EXP</small>":""}</p>`,[["เล่นต่อ",false,"primary"],["ยอมแพ้",true,"danger"]]);
    if(ok&&!G.over){G.giveUp=true;log(PN(HUMAN)+"ยอมแพ้","me");endGame(AI,PN(HUMAN)+"ยอมแพ้");}
  });
}
function handCnt(p,label){
  const n=G.players[p].hand.length,bump=lastHandN[p]!==null&&lastHandN[p]!==n;lastHandN[p]=n;
  return `<span class="hand-cnt${bump?" bump":""}" title="${label}" aria-label="${label} ${n} ใบ"><i aria-hidden="true"></i><b>${n}</b></span>`;
}
function renderHands(){
  const m=UI.mode,H=G.players[HUMAN].hand.filter(i=>!(m&&m.kind==="pay"&&(i.uid===m.inst.uid||m.sel.has(i.uid)))&&!(DRAG_LANDING&&i.uid===DRAG_LANDING.uid)),n=H.length;
  const needHand=m&&(m.kind==="pay"||m.kind==="discard"||(m.kind==="target"&&m.zone==="hand"));
  $("myHand").classList.toggle("tuck",!needHand&&(UI.tuck||(m&&m.kind==="draw")));
  $("btnHand").textContent=UI.tuck?"แสดงมือ":"ซ่อนมือ";$("btnHand").setAttribute("aria-pressed",String(!!UI.tuck));
  $("myHand").innerHTML=H.map((i,k)=>{const d=k-(n-1)/2;
    return cardHTML(i,{zone:"myHand"}).replace('<button class="card','<button style="--r:'+(d*3.2).toFixed(1)+'deg;--y:'+Math.round(d*d*2.2)+'px" class="card');}).join("")
;
  $("oppHand").innerHTML="";
}
function showBanner(big,small,who){
  const el=$("banner");
  el.innerHTML=`<div class="bn ${who===HUMAN?"me":who===AI?"op":""}"><b>${esc(big)}</b>${small?`<span>${esc(small)}</span>`:""}</div>`;
  const bn=el.firstElementChild;
  if(RM){setTimeout(()=>{if(el.firstElementChild===bn)el.innerHTML="";},900);return;}
  bn.animate([{transform:"rotate(-2deg) scale(.6)",opacity:0},{transform:"rotate(-2deg) scale(1.06)",opacity:1,offset:.18},{transform:"rotate(-2deg) scale(1)",opacity:1,offset:.75},{transform:"rotate(-2deg) scale(.96)",opacity:0}],
    {duration:1250,easing:"ease-out",fill:"forwards"}).finished.then(()=>{if(el.firstElementChild===bn)el.innerHTML="";},()=>{});
}
function renderPrompt(){
  const m=UI.mode,el=$("prompt");let h="";
  const myTurn=G.active===HUMAN&&!G.over;
  if(m&&m.kind==="draw"){
    h=`<span class="msg"><b>แตะ DECK เพื่อจั่ว</b> · ${esc(m.reason)}</span><span class="row"><button class="btn primary" data-act="deck">จั่ว ${m.left} ใบ</button></span>`;
  }else if(m&&m.kind==="pay"){
    const P=G.players[HUMAN],sel=P.hand.filter(i=>m.sel.has(i.uid)),s=sel.reduce((a,i)=>a+gemOf(i),0),ok=payValid(m.cost,sel,C(m.inst).color,m.inst);
    h=`<span class="msg">จ่าย GEM ให้ <b>${esc(C(m.inst).name)}</b> · ลากการ์ดลงช่อง <b>จ่าย COST</b></span>`;
  }else if(m&&m.kind==="target"){
    h=`<span class="msg"><b>${esc(m.prompt)}</b></span>${m.cancellable&&!actAnchor()?`<button class="btn" data-act="cancel">ยกเลิก</button>`:""}`;
  }else if(m&&m.kind==="attack"){
    const a=findUnit(m.uid);const lifeOk=!!a&&(!G.players[AI].field.length||hasKW(a.u,"เตะไข่"));
    const hb=helperBonus(m),hn=(m.helpers||[]).map(id=>findUnit(id)).filter(Boolean).map(f=>C(f.u).name);
    const allyTip=!m.chain&&(a&&canHelp(a.u))?" · หรือแตะ Avatar ฝ่ายเรา (แถบเขียว) ที่จะให้ช่วยโจมตี":"";
    h=a?`<span class="msg">${m.chain?`<b class="ok">สามัคคี</b> ${esc(hn.join(", "))} ช่วย · `:""}<b>${esc(C(a.u).name)}</b> POWER ${power(a.u,HUMAN)}${hb?`+${hb}=<b>${power(a.u,HUMAN)+hb}</b>`:""}${a.u.print==="SD01-002"?"+2":""}${allyTip} · ${lifeOk?"แตะบ้านของ"+esc(G.players[AI].name)+"เพื่อตี LIFE หรือแตะ Avatar/Construct":"แตะ Avatar หรือ Construct ของ"+esc(G.players[AI].name)+"ที่จะโจมตี"}</span>
       `:"";
  }else if(m&&m.kind==="discard"){
    h=`<span class="msg">มือเกิน 7 · เลือกทิ้ง <b>${m.n}</b> ใบ (${m.sel.size}/${m.n})</span>`;
  }else if(G.over){h=`<span class="msg"><b>${esc(PN(G.over.winner))}ชนะ</b> · ${esc(G.over.why)}</span><button class="btn primary" data-act="new">เล่นอีกตา</button>`;}
  else if(G.phase==="setup"){h=`<span class="msg">กำลังแจกการ์ด…</span>`;}
  else if(!myTurn){h=`<span class="msg">ตาของ${PN(AI)}${UI.thinking?` <span class="dots">กำลังคิด</span>`:""}</span>`;}
  else if(G.phase==="main"){h=`<span class="msg"><b>Main</b> · ลากหรือแตะการ์ดบนมือเพื่อเล่น${canBattle()?"":" · เทิร์นนี้ไม่มี Battle"}</span>`+xTrayHTML();}
  else if(G.phase==="battle"&&myTurn&&!m&&xTrayHTML()){h=`<span class="msg"><b>Battle</b> · แตะ Avatar ที่ตื่นอยู่เพื่อโจมตี</span>`+xTrayHTML();}
  else if(G.phase==="battle"){h=`<span class="msg"><b>Battle</b> · แตะ Avatar ที่ตื่นอยู่เพื่อโจมตี</span>`;}
  el.innerHTML=h;
  const msg=el.querySelector(".msg");if(msg)msg.title=msg.textContent.trim();
  const free=myTurn&&!m&&!UI.busy;
  $("btnBattle").hidden=!(myTurn&&G.phase==="main"&&canBattle());
  $("btnBattle").disabled=!free;
  $("btnEnd").hidden=!(myTurn&&(G.phase==="main"||G.phase==="battle"));
  $("btnEnd").disabled=!free;
}
/* the card the current choice belongs to (attacker, the Magic being cast, ...) */
function actAnchor(){
  const m=UI.mode;if(!m)return null;
  if(m.kind==="attack")return document.querySelector(`#mat0 [data-uid="${m.uid}"]`);
  if(m.kind==="target"&&UI.actUid)return document.querySelector(`#app [data-uid="${UI.actUid}"]`);
  if(m.kind==="discard")return $("myHand");
  return null;
}
function actChipHTML(){
  const m=UI.mode;if(!m)return "";
  if(m.kind==="attack"){
    const a=findUnit(m.uid);if(!a)return "";
    const lifeOk=!G.players[AI].field.length||hasKW(a.u,"เตะไข่");
    return (lifeOk?`<button class="btn danger" data-act="atkLife" type="button">โจมตี LIFE</button>`:"")+(m.chain?`<span class="ac-note">ต้องโจมตีให้เสร็จ</span>`:`<button class="btn" data-act="cancel" type="button">ยกเลิก</button>`);
  }
  if(m.kind==="target")return m.cancellable?`<button class="btn" data-act="cancel" type="button">ยกเลิก</button>`:"";
  if(m.kind==="discard")return `<button class="btn primary" data-act="discOk" type="button" ${m.sel.size===m.n?"":"disabled"}>ทิ้ง ${m.sel.size}/${m.n} ใบ</button>`;
  return "";
}
function placeActChip(){
  const el=$("actChip");if(!el)return;
  const anchor=actAnchor(),html=anchor?actChipHTML():"";
  if(!html){el.hidden=true;el.innerHTML="";return;}
  if(el.innerHTML!==html)el.innerHTML=html;
  el.hidden=false;
  const r=anchor.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight,W=innerWidth,H=innerHeight;
  let x,y;
  // above the card (the gap between the boards is free); beside it when there is no room
  x=r.left+r.width/2-w/2;y=r.top-h-10;
  if(y<8&&anchor.id!=="myHand"){x=r.right+10;y=r.top+r.height/2-h/2;if(x+w>W-8)x=r.left-w-10;}
  el.style.left=Math.max(8,Math.min(W-w-8,x))+"px";el.style.top=Math.max(8,Math.min(H-h-8,y))+"px";
}
function locate(uid){
  for(const p of [0,1]){const P=G.players[p];
    let x=P.field.find(i=>i.uid===uid);if(x)return {inst:x,zone:"field",p};
    x=P.hand.find(i=>i.uid===uid);if(x)return {inst:x,zone:"hand",p};
    x=P.life.find(i=>i.uid===uid&&i.up);if(x)return {inst:x,zone:"life",p};
    x=(P.cons||[]).find(i=>i.uid===uid);if(x)return {inst:x,zone:"cons",p};
    for(const u of P.field){x=u.mods.find(i=>i.uid===uid);if(x)return {inst:x,zone:"magic",p,on:u};}
    if(G.res[p]&&G.res[p].uid===uid)return {inst:G.res[p],zone:"magic",p};
    x=(P.mz||[]).find(i=>i.uid===uid);if(x)return {inst:x,zone:"mz",p};}
  const ld=G.lands.find(l=>l.uid===uid);if(ld)return {inst:ld,zone:"land",p:ld.owner};
  return null;
}
/* split a card's text into tagged abilities for the card window */
function abilityBlocks(c){
  const out=[],lines=String(c.text||"").split("\n").map(l=>l.trim()).filter(Boolean);
  const magTag={Normal:"Normal Magic",Modification:"สวมใส่",React:"React ตอบโต้",Land:"Land สนาม"}[c.subtype];
  const costSplit=t=>{const sep=t.includes(" : ")?" : ":":",k=t.indexOf(sep);if(k<=0)return esc(t);return `<span class="dt-cost"><small>เงื่อนไข</small>${esc(t.slice(0,k).trim())}</span><b class="dt-eff">${esc(t.slice(k+sep.length).trim())}</b>`;};
  for(const t of lines){
    const kw=KW_LIST.find(k=>t.startsWith(k));
    if(t.startsWith("#")){out.push({cls:"rule",tag:"กฎ",body:esc(t.replace(/^#\s*/,""))});continue;}
    if(kw){const m=t.slice(kw.length).trim().match(/^\((.*)\)\s*$/s);out.push({cls:"kw",tag:kw,body:esc(m?m[1]:t.slice(kw.length).trim())});continue;}
    if(t.startsWith("จุติ")){const m=t.match(/^จุติ\s*(\([^)]*\))?\s*:?\s*(.*)$/s);out.push({cls:"inc",tag:"จุติ",body:esc(m?m[2]:t)+(m&&m[1]?`<small>${esc(m[1])}</small>`:"")});continue;}
    {const cm=t.match(/^(เทิร์นละครั้ง\s*)?(ต่อเนื่อง|อัตโนมัติ|อัติโนมัติ)\s*:?\s*/);if(cm){const once=!!cm[1],kd=cm[2]==="ต่อเนื่อง"?"cont":"auto";out.push({cls:kd,tag:(kd==="cont"?"ต่อเนื่อง":"อัตโนมัติ")+(once?" · เทิร์นละครั้ง":""),body:costSplit(t.slice(cm[0].length))});continue;}}
    if(/สั่งใช้/.test(t.split(":")[0])){out.push({cls:"act",tag:/เทิร์นละครั้ง/.test(t)?"สั่งใช้ · เทิร์นละครั้ง":"สั่งใช้",body:costSplit(t.replace(/^.*?สั่งใช้\s*:?\s*/,""))});continue;}
    if(/^เมื่อ/.test(t)){out.push({cls:"trg",tag:"ทริกเกอร์",body:costSplit(t)});continue;}
    if(c.type==="Magic"){out.push({cls:"mag",tag:magTag||"Magic",body:costSplit(t)});continue;}
    if(c.type==="Life"){out.push({cls:"trg",tag:"LIFE",body:costSplit(t)});continue;}
    out.push({cls:"gen",tag:"ความสามารถ",body:costSplit(t)});
  }
  return out;
}
function renderDetail(){
  const el=$("detail");
  const pk=UI.peek&&locate(UI.peek);if(UI.peek&&(!pk||(pk.zone==="hand"&&pk.p===AI)))UI.peek=null;
  const loc=(UI.peek&&pk)||(UI.selected&&locate(UI.selected));
  if(!loc||(loc.zone==="hand"&&loc.p===AI)){UI.selected=null;el.hidden=true;el.innerHTML="";return;}
  // targeting / paying / drawing: keep the table clear (a long-press peek still shows)
  if(UI.mode&&!UI.peek){el.hidden=true;el.innerHTML="";return;}
  el.hidden=false;
  const {inst,zone,p}=loc,c=C(inst);
  let info="",acts="",why="";
  if(zone==="field"&&c.type==="Avatar"){
    const parts=powerParts(inst,p);
    info=`<b>POWER ${power(inst,p)}</b> = ${parts.map(([k,v],ix)=>ix?`${v>=0?"+":""}${v} ${esc(k)}`:`${v}`).join(" ")}${inst.tapped?" · <b>นอน</b>":" · ตื่น"}`;
  }
  if(zone==="land")info=`วางโดย${esc(PN(p))} · ส่งผลกับทั้งสองฝ่าย`;
  if(zone==="cons")info=`<b>POWER ${consPower(inst)}</b> · ถูกทำลายเมื่อโดน Avatar ที่ POWER มากกว่าโจมตี`;
  if(zone==="field"){const k=unitKWs(inst);if(k.length)info+=` · คีย์เวิร์ด: <b>${k.join(", ")}</b>`;}
  if(zone==="magic"&&loc.on)info=`สวมใส่อยู่กับ ${esc(C(loc.on).name)}`;
  const myTurn=G.active===HUMAN&&!G.over&&!UI.busy&&!UI.mode&&!UI.peek;
  if(p===HUMAN&&zone==="hand"&&myTurn){
    if(c.type==="Avatar"){const w=summonCheck(HUMAN,inst);acts=`<button class="btn primary" data-act="summon" ${w?"disabled":""}>อัญเชิญ (Cost ${handCost(HUMAN,inst)})</button>`;why=w||"";}
    else if(c.type==="Construct"){const w=buildCheck(HUMAN,inst);acts=`<button class="btn primary" data-act="summon" ${w?"disabled":""}>ก่อสร้าง (Cost ${c.cost})</button>`;why=w||"";}
    else{const w=magicCheck(HUMAN,inst);acts=`<button class="btn primary" data-act="cast" ${w?"disabled":""}>ใช้ ${esc(c.subtype)} Magic</button>`;why=w||"";}
  }
  if(p===HUMAN&&zone==="field"&&myTurn&&(G.phase==="main"||G.phase==="battle")&&RIDERS.has(inst.print)){
    const ts=boardTargets(HUMAN,inst);acts=`<button class="btn primary" data-act="board" ${ts.length?"":"disabled"}>${inst.print==="SD06-008"?"สั่งใช้: สวมให้ Avatar ใบอื่น":inst.print==="BT06-032"?"สั่งใช้: สวมใส่ เครื่องบิน Super Air":"สั่งใช้: ขึ้นรถถัง"}</button>`;why=ts.length?"":"ไม่มีรถถังฝ่ายเราที่สวมใส่ได้ (ห้ามชื่อซ้ำ)";
  }
  if(p===HUMAN&&zone==="field"&&myTurn&&inst.print==="SD05-005"){const w=nurseWhy(HUMAN,inst);acts=`<button class="btn primary" data-act="nurse" ${w?"disabled":""}>สั่งใช้: คุ้มครองเพื่อน</button>`;why=w||"";}
  if(p===HUMAN&&zone==="field"&&myTurn&&inst.mods.some(m=>m.print==="SD05-018")){const w=tridentWhy(HUMAN,inst);acts+=`<button class="btn" data-act="trident" ${w?"disabled":""}>สั่งใช้ ตรีศูล: หา Land บึงทมิฬ</button>`;if(w&&!why)why=w;}
  if(zone==="mz")info=`วางอยู่บน Magic Zone ของ${esc(PN(p))}${inst.owner!==p?" (เจ้าของ: "+esc(PN(inst.owner))+")":""} · ไม่นับเป็น Avatar บนสนาม`;
  if(zone==="magic"&&loc.on&&myTurn)for(const t of tableActs(inst.uid,"magic")){acts+=`<button class="btn ${acts?"":"primary"}" data-act="go:${t.sel}:${t.act}" ${t.w?"disabled":""}>${esc(t.label)}</button>`;if(t.w&&!why)why=t.w;}
  if((p===HUMAN||zone==="land")&&myTurn&&(zone==="field"||zone==="cons"||zone==="hand"||zone==="mz"||zone==="land"))for(const {a,i} of abilsFor(HUMAN,inst)){const w=a.why(HUMAN,inst);acts+=`<button class="btn ${acts?"":"primary"}" data-act="ab:${i}" ${w?"disabled":""}>${esc(a.label)}</button>`;if(w&&!why)why=w;}
  if(zone==="land"&&(inst.print==="SD04-020"||inst.print==="SD05-014"||inst.print==="SD09-020"||inst.print==="BT01-050"||inst.print==="BT02-058"||inst.print==="BT02-060")&&myTurn){const w=landActWhy(HUMAN,inst.print);acts=`<button class="btn primary" data-act="landAct" ${w?"disabled":""}>สั่งใช้ ${esc(c.name)}</button>`;why=w||"";}
  if(zone==="field"&&ridersOf(inst).length)info+="";
  if(p===HUMAN&&zone==="field"&&myTurn&&G.phase==="battle"){
    const w=inst.tapped?"Avatar ใบนี้โจมตีไปแล้ว":null;
    // keep any ability buttons (e.g. ขึ้นรถถัง) next to the attack button; an ability that can be used wins the hint
    const had=acts;acts=`<button class="btn danger" data-act="attack" ${w?"disabled":""}>โจมตี</button>`+had;if(!had||why)why=why||w||"";
  }
  // header chips
  const typeTH={Avatar:"Avatar",Magic:"Magic",Construct:"Construct",Life:"LIFE",Token:"Token"}[c.type]||c.type;
  const chips=[`<span class="dt-chip dark">${esc(typeTH)}${c.subtype?" · "+esc(c.subtype):""}</span>`];
  if(c.symbol)chips.push(`<span class="dt-chip">${esc(c.symbol)}</span>`);
  if(c.color)chips.push(`<span class="dt-chip"><i style="background:${COLOR_HEX[c.color]||"#888"}"></i>สี${esc(c.color)}</span>`);
  if(c.ex==="Only #1")chips.push(`<span class="dt-chip only">Only #1</span>`);else if(c.ex==="โดนใจ")chips.push(`<span class="dt-chip only dj">♥ โดนใจ</span>`);
  chips.push(`<span class="dt-chip">${esc(c.print)}</span>`);
  // stats
  const st=[];
  if(c.type==="Avatar"||c.type==="Construct"||c.type==="Token"){const cv=zone==="field"?costOf(inst):(c.cost||0),dc=cv-(c.cost||0);st.push(`<div class="dt-stat pow${dc<0?" up":dc>0?" down":""}" style="${dc?"":"--x:0"}"><small>COST</small><b style="${dc?"":"color:var(--ink)"}">${cv}</b>${dc?`<em>พิมพ์ ${c.cost||0} (${dc>0?"+":""}${dc})</em>`:""}</div>`);}
  if(c.type!=="Life")st.push(`<div class="dt-stat"><small>GEM</small><b>${c.gem||0}</b>${c.gemColor?`<em>สี${esc(c.gemColor)}</em>`:""}</div>`);
  if(c.power!=null){
    const pw=zone==="field"?power(inst,p):zone==="cons"?consPower(inst):c.power,d=pw-c.power;
    st.push(`<div class="dt-stat pow${d>0?" up":d<0?" down":""}"><small>POWER</small><b>${pw}</b>${d?`<em>พิมพ์ ${c.power} (${d>0?"+":""}${d})</em>`:""}</div>`);
  }
  // abilities
  const ab=abilityBlocks(c);
  const abHTML=ab.length?ab.map(a=>`<div class="dt-ab ${a.cls}"><span class="dt-tag">${esc(a.tag)}</span><p>${a.body}</p></div>`).join("")
    :`<div class="dt-ab none"><p>ไม่มีความสามารถพิเศษ</p></div>`;
  // live state on the table
  const state=[];
  if(zone==="field"){
    state.push(`<span class="dt-st">${inst.tapped?"นอน (ใช้แล้ว)":"ตื่น"}</span>`);
    for(const [k,v] of powerParts(inst,p).slice(1))state.push(`<span class="dt-st ${v>=0?"good":"bad"}">${v>=0?"+":""}${v} ${esc(k)}</span>`);
    for(const r of ridersOf(inst))state.push(`<span class="dt-st good">ผู้ขับ: ${esc(C(r).name)}</span>`);
    if(inst.guardUntil!=null&&inst.guardUntil>=G.turnNo)state.push(`<span class="dt-st good">คุณพยาบาลคุ้มครอง (กันถูกทำลาย 1 ครั้ง)</span>`);
    if(inst.print==="SD04-004"&&!ridersOf(inst).length)state.push(`<span class="dt-st bad">ยังไม่มีผู้ขับ — โจมตีไม่ได้</span>`);
    for(const k of unitKWs(inst))if(!innateKW(c).has(k))state.push(`<span class="dt-st good">ได้รับ ${esc(k)}</span>`);
  }
  if(zone==="hand"&&(G.players[p].noPay||[]).includes(c.name))state.push(`<span class="dt-st bad">ใช้เป็น Cost ไม่ได้ (บัญชีหนังหมา)</span>`);
  if(zone==="land")state.push(`<span class="dt-st">วางโดย${esc(PN(p))} · ส่งผลทั้งสองฝ่าย</span>`);
  if(zone==="cons")state.push(`<span class="dt-st">ถูกทำลายเมื่อโดน Avatar ที่ POWER มากกว่าโจมตี</span>`);
  if(zone==="magic"&&loc.on)state.push(`<span class="dt-st">สวมใส่อยู่กับ ${esc(C(loc.on).name)}</span>`);
  const auto=ab.length?(effectAuto(c)?`<div class="dt-auto on">✓ ความสามารถทำงานอัตโนมัติในเกม</div>`:`<div class="dt-auto off">ความสามารถพิเศษยังไม่ทำงานอัตโนมัติ (มาในรอบถัดไป) · ตอนนี้ใช้ค่าพลังและคีย์เวิร์ดได้</div>`):"";
  const glow=c.color?COLOR_HEX[c.color]:c.type==="Magic"?"#23863a":"#f3c81a";
  el.innerHTML=`<button class="dt-back" data-act="closeDetail" type="button" aria-label="ปิดหน้าต่างการ์ด" tabindex="-1"></button>
    <div class="dt-sheet" role="dialog" aria-modal="true" aria-label="${esc(c.name)}" style="--dtc:${glow}">
      <div class="dt-art">${cardHTML(zone==="field"?{...inst,tapped:false}:inst,{big:true,unit:zone==="field",owner:p})}</div>
      <div class="dt-main">
        <div class="dt-top"><h3>${esc(c.name)}</h3><button class="dt-x" data-act="closeDetail" type="button" aria-label="ปิด">✕</button></div>
        <div class="dt-chips">${chips.join("")}</div>
        ${st.length?`<div class="dt-stats">${st.join("")}</div>`:""}
        <div class="dt-abils">${abHTML}</div>
        ${state.length?`<div class="dt-state">${state.join("")}</div>`:""}
        ${auto}
        ${acts?`<div class="dt-acts">${acts}</div>`:""}${why?`<div class="dt-why">${esc(why)}</div>`:""}
      </div>
    </div>`;
}
function renderLog(){$("log").innerHTML=`<div class="loghead"><h4>LOG</h4><button class="btn sm" data-act="closeLog" type="button">ปิด</button></div>`+G.log.slice(0,60).map(l=>`<p class="${l.cls}">${esc(l.text)}</p>`).join("");}
/* Cee's bubble points at Cee's profile circle */
function placeCee(){
  const b=$("ceeBox"),st=document.querySelector("#dd1 .pf-stack");if(!b||!st||b.hidden)return;
  const r=st.getBoundingClientRect();b.style.left=Math.max(r.left-14,0)+"px";b.style.top=(r.top+r.width/2)+"px";
}
function renderCee(){
  const el=$("ceeSay");if(!el||!G)return;
  el.innerHTML=`${UI.thinking?`<span class="dots">กำลังคิด</span>`:esc(G.cee||"มาดวลกันเลย")}`;
  $("ceeBox").hidden=!(UI.thinking||Date.now()<(UI.ceeUntil||0));
  placeCee();
  if(G.active===AI&&!G.over&&!UI.mode)renderPrompt();
}
function renderAI(){
  const ch=$("aiChip");
  ch.textContent=aiMode==="claude"?"ซี: Claude":aiMode==="bot"?"ซี: บอทสำรอง":"ซี: กำลังเชื่อมต่อ";
  ch.classList.toggle("live",aiMode==="claude");
  $("tierRow").hidden=aiMode==="bot";
  renderCee();
}

/* ================= INPUT ================= */
document.addEventListener("click",async e=>{
  if(e.target.closest("#modal"))return;
  const pf=e.target.closest("[data-prof]");
  if(pf&&G){showProfile(+pf.dataset.prof);return;}
  const hb=e.target.closest("[data-hell]");
  if(hb){showHell(+hb.dataset.hell);return;}
  const act=e.target.closest("[data-act]");
  if(Date.now()-(UI.dragEnd||0)<300)return;
  if(Date.now()-(UI.peekAt||0)<450){e.preventDefault();return;}
  if(act&&!(act.dataset.act==="oppLife"&&!(UI.mode&&UI.mode.kind==="attack"))){await onAct(act.dataset.act);return;}
  const cardEl=e.target.closest("[data-uid]");
  if(cardEl&&cardEl.closest("#app")){onCard(cardEl.dataset.uid,cardEl.dataset.zone);return;}
  if(!e.target.closest("#menu,#btnMenu"))$("menu").hidden=true,$("btnMenu").setAttribute("aria-expanded","false");
  if(G&&UI.selected&&!UI.mode&&e.target.closest("#table")){UI.selected=null;render();}
});
/* long-press (or right-click) a card on the table: open its card window without playing it */
{
  let lp=null;
  const peekAt=uid=>{UI.peek=uid;UI.peekAt=Date.now();render();};
  document.addEventListener("pointerdown",e=>{
    const c=e.target.closest("#app [data-uid]");if(!c||e.button>0||c.classList.contains("back"))return;
    const x=e.clientX,y=e.clientY,uid=c.dataset.uid;
    clearTimeout(lp&&lp.t);
    lp={x,y,t:setTimeout(()=>{lp=null;if(locate(uid))peekAt(uid);},480)};
  },true);
  const stop=()=>{if(lp){clearTimeout(lp.t);lp=null;}};
  document.addEventListener("pointermove",e=>{if(lp&&Math.hypot(e.clientX-lp.x,e.clientY-lp.y)>9)stop();},true);
  document.addEventListener("pointerup",stop,true);document.addEventListener("pointercancel",stop,true);
  document.addEventListener("contextmenu",e=>{const c=e.target.closest("#app [data-uid]");if(!c||c.classList.contains("back"))return;e.preventDefault();stop();if(locate(c.dataset.uid))peekAt(c.dataset.uid);});
}
try{UI.tuck=localStorage.getItem("botcg-tuck")==="1";}catch(e){}
$("btnHand").addEventListener("click",()=>{UI.tuck=!UI.tuck;try{localStorage.setItem("botcg-tuck",UI.tuck?"1":"0");}catch(e){}render();});

/* ---- drag a hand card onto the board ---- */
let drag=null;
function canDragNow(){return G&&G.active===HUMAN&&!G.over&&((G.phase==="main"&&!UI.mode&&!UI.busy)||(UI.mode&&UI.mode.kind==="pay"));}
function dropTargets(uid){
  const inst=G.players[HUMAN].hand.find(i=>i.uid===uid);if(!inst)return [];
  if(UI.mode&&UI.mode.kind==="pay"){const z=$("payZ");return z&&uid!==UI.mode.inst.uid&&gemOf(inst)>0&&gemOK(inst,UI.mode.inst)?[{el:z,kind:"pay"}]:[];}
  const c=C(inst),T=[];
  if(c.type==="Avatar"){if(!summonCheck(HUMAN,inst))T.push({el:document.querySelector("#mat0 .z-av"),kind:"summon"});return T;}
  if(c.type==="Construct"){if(!buildCheck(HUMAN,inst))T.push({el:document.querySelector("#mat0 .z-con"),kind:"summon"});return T;}
  if(magicCheck(HUMAN,inst))return T;
  if(c.subtype==="Modification"&&isGenericMod(c))for(const u of modCands(HUMAN,inst,u=>xModAllowed(inst,u)))T.push({el:document.querySelector(`#table .slot [data-uid="${u.uid}"]`)||document.querySelector(`#table [data-uid="${u.uid}"]`),kind:"cast",target:u.uid});
  else if(c.print==="SD01-019")for(const u of allUnits().filter(isTep))T.push({el:document.querySelector(`#table .slot [data-uid="${u.uid}"]`),kind:"cast",target:u.uid});
  else if(c.subtype==="Land")T.push({el:$("landZ"),kind:"cast"});
  else T.push({el:document.querySelector("#mat0 .z-mg"),kind:"cast"});
  return T.filter(t=>t.el);
}
document.addEventListener("pointerdown",e=>{
  const el=e.target.closest("#myHand .card");
  if(!el||e.button>0||!canDragNow())return;
  drag={uid:el.dataset.uid,el,x0:e.clientX,y0:e.clientY,pid:e.pointerId,active:false};
});
document.addEventListener("pointermove",e=>{
  if(!drag||e.pointerId!==drag.pid)return;
  const dx=e.clientX-drag.x0,dy=e.clientY-drag.y0;
  if(!drag.active){
    if(Math.hypot(dx,dy)<10)return;
    drag.active=true;drag.targets=dropTargets(drag.uid);
    const r=drag.el.getBoundingClientRect();
    const g=drag.el.cloneNode(true);g.classList.remove("focus","sel","pick");g.classList.add("dragghost");
    Object.assign(g.style,{left:r.left+"px",top:r.top+"px",width:drag.el.offsetWidth+"px",transform:"rotate(-4deg) scale(1.05)"});
    $("fx").appendChild(g);drag.ghost=g;drag.ox=e.clientX-r.left;drag.oy=e.clientY-r.top;
    drag.el.classList.add("dragging");
    for(const t of drag.targets)t.el.classList.add("drop-ok");
    if(!drag.targets.length&&UI.mode&&UI.mode.kind==="pay")log("การ์ดใบนี้ใช้จ่าย GEM ไม่ได้ (GEM 0)","sys");
    else if(!drag.targets.length){const inst=C(G.players[HUMAN].hand.find(i=>i.uid===drag.uid));log(`วาง ${inst.name} ไม่ได้ตอนนี้ — ${playWhy(HUMAN,G.players[HUMAN].hand.find(i=>i.uid===drag.uid))}`,"sys");}
  }
  drag.ghost.style.left=(e.clientX-drag.ox)+"px";drag.ghost.style.top=(e.clientY-drag.oy)+"px";
  const under=document.elementFromPoint(e.clientX,e.clientY);
  let hot=null;for(const t of drag.targets){if(under&&(t.el===under||t.el.contains(under)))hot=t;}if(!hot)hot=dragAuto(drag,e);
  if(hot!==drag.hot){if(drag.hot)drag.hot.el.classList.remove("drop-hot");if(hot)hot.el.classList.add("drop-hot");drag.hot=hot;}
});
async function endDrag(e,cancel){
  if(!drag||e.pointerId!==drag.pid)return;
  const d=drag;drag=null;
  if(!d.active)return;
  UI.dragEnd=Date.now();
  for(const t of d.targets){t.el.classList.remove("drop-ok","drop-hot");}
  const hit=!cancel&&d.hot;
  if(!hit){
    d.el.classList.remove("dragging");
    const r=d.el.getBoundingClientRect(),g=d.ghost.getBoundingClientRect();
    if(!RM)await d.ghost.animate([{transform:"rotate(-4deg) scale(1.05)"},{transform:`translate(${r.left-g.left}px,${r.top-g.top}px)`}],{duration:260,easing:"ease-out",fill:"forwards"}).finished.catch(()=>{});
    d.ghost.remove();render();return;
  }
  const gr=d.ghost.getBoundingClientRect();
  DRAG_LANDING={uid:d.uid,rect:gr,ghost:d.ghost,el:d.el};
  const dl=DRAG_LANDING;
  setTimeout(()=>{if(DRAG_LANDING===dl)cancelDragLanding();},6000);
  if(hit.kind==="pay"){
    d.ghost.remove();d.el.classList.remove("dragging");DRAG_LANDING=null;
    if(UI.mode&&UI.mode.kind==="pay")UI.mode.sel.add(d.uid);render();return;
  }
  UI.selected=d.uid;
  if(hit.kind==="summon"){await onAct("summon");return;}
  humanAgent.hint={target:hit.target};
  try{await onAct("cast");}finally{humanAgent.hint={};}
}
document.addEventListener("pointerup",e=>endDrag(e,false));
document.addEventListener("pointercancel",e=>endDrag(e,true));

$("btnMenu").addEventListener("click",()=>{const m=$("menu");m.hidden=!m.hidden;$("btnMenu").setAttribute("aria-expanded",String(!m.hidden));});
$("btnLog").addEventListener("click",()=>{$("log").hidden=!$("log").hidden;$("menu").hidden=true;});
$("btnHelp").addEventListener("click",()=>{$("menu").hidden=true;modalAsk("วิธีเล่นย่อ",`<div class="help"><ol>
  <li><b>จั่ว</b>: ช่วง Draw ให้แตะกอง <b>DECK</b> ของเรา (กองจะเรืองเหลือง)</li>
  <li><b>อัญเชิญ</b>: ลาก Avatar จากมือไปวางบนช่อง AVATAR (หรือแตะการ์ด 2 ครั้ง / ดับเบิลคลิก) แล้วเลือกการ์ดทิ้งจ่าย GEM ให้ครบ Cost (ห้ามจ่ายเกิน)</li>
  <li><b>ใช้ Magic</b>: ลากไปวาง — น้ำแดง/ฮ่า ฮ่า ฮ่า วางบน Avatar เป้าหมาย · เขาไกรลาส วางที่ LAND · ความยุติธรรมฯ วางที่ช่อง MAGIC</li>
  <li><b>Magic</b> ใช้ฟรี แต่แต่ละประเภทใช้ได้เทิร์นละครั้ง (ไอคอนในช่อง MAGIC จะดำเมื่อใช้แล้ว)</li>
  <li><b>Battle</b>: แตะ Avatar ที่ตื่นอยู่ → เลือกเป้า พลังมากกว่าชนะ เท่ากันตายคู่</li>
  <li>ตี <b>LIFE</b> ได้เมื่ออีกฝ่ายไม่มี Avatar · หงายครบ 5 = สาหัส · โดนอีกทีแพ้</li>
  <li>แตะการ์ดใบไหนก็ได้เพื่อดูรายละเอียด · แตะพื้นว่างเพื่อปิด</li></ol></div>`,[["เข้าใจแล้ว",true,"primary"]]);});
$("btnFull").addEventListener("click",async()=>{$("menu").hidden=true;
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
  catch(e){log("เบราว์เซอร์นี้ไม่ให้เปิดเต็มจอ","sys");render();}});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"){$("menu").hidden=true;$("log").hidden=true;if(UI.selected&&!UI.mode){UI.selected=null;render();}}
  if(e.key==="Escape"&&UI.peek){onAct("closeDetail");return;}
  if(e.key==="Escape"&&UI.selected&&!$("detail").hidden&&!UI.mode){onAct("closeDetail");return;}
  if(e.key==="Escape"&&UI.mode&&(UI.mode.kind==="pay"||UI.mode.kind==="attack"||(UI.mode.kind==="target"&&UI.mode.cancellable)))onAct("cancel");
  const a=e.target.closest&&e.target.closest("[data-act]");
  if((e.key==="Enter"||e.key===" ")&&a&&a.tagName!=="BUTTON"){e.preventDefault();onAct(a.dataset.act);}
});
function onCard(uid,zone){
  if(!G)return;
  const m=UI.mode;
  if(m&&m.locked)return;
  if(m&&m.kind==="draw")return;
  if(m&&m.kind==="pay"){
    if(zone==="pay"){m.sel.delete(uid);render();return;}
    if(zone!=="myHand"||uid===m.inst.uid)return;
    const i=G.players[HUMAN].hand.find(x=>x.uid===uid);if(!i||gemOf(i,m.inst)<=0)return;
    m.sel.has(uid)?m.sel.delete(uid):m.sel.add(uid);render();return;
  }
  if(m&&m.kind==="discard"){
    if(zone!=="myHand")return;
    if(m.sel.has(uid))m.sel.delete(uid);else if(m.sel.size<m.n)m.sel.add(uid);
    render();return;
  }
  if(m&&m.kind==="target"){
    if(!m.uids.includes(uid))return;
    const obj=m.zone==="hand"?G.players[HUMAN].hand.find(x=>x.uid===uid):findUnit(uid).u;
    m.resolve(obj);return;
  }
  if(m&&m.kind==="attack"){
    if(zone==="oppField"||zone==="oppCon"){doAttack(m.uid,uid);return;}
    if(zone!=="myField")return;
    if(uid===m.uid){if(!m.chain){UI.mode=null;UI.selected=null;render();}else{log("เลือกสามัคคีแล้ว ต้องสั่งโจมตีให้เสร็จก่อน","sys");render();}return;}
    const u=G.players[HUMAN].field.find(x=>x.uid===uid);if(!u||u.tapped)return;
    m.helpers=m.helpers||[];
    if(m.helpers.includes(uid)){m.helpers=m.helpers.filter(x=>x!==uid);render();return;}
    const cur=findUnit(m.uid);
    // สามัคคี: the selected card picks the ally it helps; that ally must now attack
    if(!m.chain&&cur&&canHelp(cur.u)){m.helpers=[m.uid];m.uid=uid;m.chain=true;UI.selected=uid;render();return;}
    if(m.chain){if(canHelp(u)){m.helpers.push(uid);render();}return;}
    m.uid=uid;UI.selected=uid;render();
    return;
  }
  if(UI.selected===uid&&zone==="myHand"&&G.active===HUMAN&&G.phase==="main"&&!UI.busy&&!G.over){
    const inst=G.players[HUMAN].hand.find(i=>i.uid===uid);
    if(inst&&!playWhy(HUMAN,inst)){onAct(C(inst).type==="Magic"?"cast":"summon");return;}
  }
  UI.selected=UI.selected===uid?null:uid;
  if(UI.selected&&zone==="myField"&&G.active===HUMAN&&G.phase==="battle"&&!UI.busy&&!G.over){
    const u=G.players[HUMAN].field.find(x=>x.uid===uid);
    if(u&&!u.tapped)UI.mode={kind:"attack",uid};
  }
  render();
}
async function doAttack(aUid,target){
  const w=attackCheck(HUMAN,aUid,target);
  if(w){log(w,"sys");render();return;}
  const helpers=(UI.mode&&UI.mode.kind==="attack"&&UI.mode.helpers)||[];
  UI.mode=null;UI.selected=null;UI.busy=true;humanAgent.hint={helpers};
  try{await attack(HUMAN,aUid,target);}finally{humanAgent.hint={};UI.busy=false;render();}
}
async function onAct(a){
  if(String(a).startsWith("go:")){const q=String(a).split(":");UI.selected=q[1];a=q.slice(2).join(":");}
  if(String(a).startsWith("use:")){const q=String(a).split(":"),ok=tableActs(q[1],q[2]).filter(t=>!t.w);
    if(ok.length===1){UI.selected=ok[0].sel;a=ok[0].act;}else{UI.selected=q[1];render();return;}}
  if(String(a).startsWith("xab:")){const q=String(a).split(":");UI.xab=q[2];a="ab:"+q[1];}
  if(!G)return;
  const m=UI.mode;
  if(m&&m.locked)return;
  if(a==="deck"){deckClick();return;}
  if(a==="new"){if(UI.lastDecks)startMatch(UI.lastDecks[0],UI.lastDecks[1]);else showLobby();return;}
  if(a==="closeLog"){$("log").hidden=true;return;}
  if(a==="closeDetail"&&UI.peek){UI.peek=null;render();return;}
  if(a==="closeDetail"){if(m&&m.chain)return;UI.selected=null;if(m&&m.kind==="attack")UI.mode=null;render();return;}
  if(a==="cancel"){
    if(typeof cancelDragLanding==="function")cancelDragLanding();
    if(m&&m.kind==="target"&&m.cancellable){m.resolve(null);return;}
    if(m&&m.kind==="attack"&&m.chain){log("เลือกสามัคคีแล้ว ต้องสั่งโจมตีให้เสร็จก่อน","sys");render();return;}
    if(m&&(m.kind==="pay"||m.kind==="attack")){UI.mode=null;UI.selected=null;render();}
    return;
  }
  if(a==="oppLife"){if(m&&m.kind==="attack")doAttack(m.uid,"life");return;}
  if(a==="atkLife"&&m&&m.kind==="attack"){doAttack(m.uid,"life");return;}
  if(a==="payAuto"&&m&&m.kind==="pay"){const ap=autoPay(HUMAN,m.cost,m.inst.uid)||[];m.sel=new Set(ap.map(x=>x.uid));render();return;}
  if(a==="payOk"&&m&&m.kind==="pay"){
    if(m.locked)return;
    const ids=[...m.sel];const inst=m.inst;m.locked=true;UI.selected=null;UI.busy=true;
    try{if(m.build)await build(HUMAN,inst.uid,ids);else await summon(HUMAN,inst.uid,ids);}finally{if(UI.mode===m)UI.mode=null;UI.busy=false;render();}
    return;
  }
  if(a==="discOk"&&m&&m.kind==="discard"&&m.sel.size===m.n){
    const ds=G.players[HUMAN].hand.filter(i=>m.sel.has(i.uid));UI.mode=null;m.resolve(ds);return;
  }
  if(UI.busy||m||G.active!==HUMAN||G.over)return;
  if(a==="summon"){
    const inst=G.players[HUMAN].hand.find(i=>i.uid===UI.selected);if(!inst||playWhy(HUMAN,inst))return;
    const isB=C(inst).type==="Construct";
    const xcost=isB?consCost(HUMAN,inst):handCost(HUMAN,inst);
    if(!xcost){UI.selected=null;UI.busy=true;try{if(isB)await build(HUMAN,inst.uid,[]);else await summon(HUMAN,inst.uid,[]);}finally{UI.busy=false;render();}return;}
    UI.mode={kind:"pay",inst,cost:xcost,sel:new Set(),build:isB};UI.selected=null;render();return;
  }
  if(a==="board"){
    const uid=UI.selected;UI.selected=null;UI.busy=true;UI.actUid=uid;
    try{await board(HUMAN,uid,null);}finally{UI.busy=false;UI.actUid=null;if(UI.mode&&UI.mode.kind==="target")UI.mode=null;render();}
    return;
  }
  if(String(a).startsWith("ab:")){
    const ab=ABILS[+a.slice(3)],uid=UI.xab||UI.selected,x=findUnit(uid)||findCons(uid),obj=(x&&(x.u||x.k))||G.players[HUMAN].hand.find(i=>i.uid===uid)||G.players[HUMAN].hell.find(i=>i.uid===uid)||mzOf(HUMAN).find(i=>i.uid===uid)||G.lands.find(l=>l.uid===uid)||(G.players[HUMAN].dark||[]).find(i=>i.uid===uid);UI.xab=null;if(ab&&(ab.zone||"field")==="field"&&!(x&&x.u)){UI.selected=null;render();return;}
    UI.selected=null;UI.busy=true;UI.actUid=uid;
    try{if(ab&&obj&&!ab.why(HUMAN,obj))await abFire(HUMAN,obj,ab);await runTriggers();}finally{UI.busy=false;UI.actUid=null;if(UI.mode&&UI.mode.kind==="target")UI.mode=null;render();save();}
    return;
  }
  if(a==="nurse"||a==="trident"){
    const uid=UI.selected;UI.selected=null;UI.busy=true;
    UI.actUid=uid;
    try{if(a==="nurse")await nurse(HUMAN,uid,null);else await trident(HUMAN,uid);}finally{UI.busy=false;UI.actUid=null;if(UI.mode&&UI.mode.kind==="target")UI.mode=null;render();}
    return;
  }
  if(a==="landAct"){
    const lp=(G.lands.find(l=>l.uid===UI.selected)||{}).print;
    UI.actUid=UI.selected;UI.selected=null;UI.busy=true;
    try{await landAct(HUMAN,lp);}finally{UI.busy=false;UI.actUid=null;if(UI.mode&&UI.mode.kind==="target")UI.mode=null;render();}
    return;
  }
  if(a==="cast"){
    const uid=UI.selected;UI.selected=null;UI.busy=true;UI.actUid=uid;
    try{await castMagic(HUMAN,uid);}finally{UI.busy=false;UI.actUid=null;if(UI.mode&&UI.mode.kind==="target")UI.mode=null;render();}
    return;
  }
  if(a==="attack"){const u=G.players[HUMAN].field.find(x=>x.uid===UI.selected);if(u&&!u.tapped){UI.mode={kind:"attack",uid:u.uid};render();}return;}
}
$("btnBattle").addEventListener("click",async()=>{if(G.active===HUMAN&&!UI.mode&&!UI.busy){UI.selected=null;await goBattle();}});
function mustAttack(p){
  if(G.phase!=="battle")return null;
  const O=G.players[opp(p)],tg=["life",...O.field.map(u=>u.uid),...(O.cons||[]).map(k=>k.uid)];
  return G.players[p].field.find(u=>isTank(u)&&u.mods.some(m=>m.print==="BT02-028")&&!u.tapped&&tg.some(t=>!attackCheck(p,u.uid,t)))||null;
}
$("btnEnd").addEventListener("click",async()=>{
  if(G.active!==HUMAN||UI.mode||UI.busy||G.over)return;
  {const mt=mustAttack(HUMAN);if(mt){log(`${C(mt).name} สวมใส่ ${(mt.mods||[]).some(m=>m.print==="CC01-047")?"ตุ๊กตางูพันคอ":(mt.mods||[]).some(m=>m.print==="CC02-048")?"ปืนจักรวุทธ":"สตีฟ"} — ต้องโจมตีก่อนจบเทิร์น (โจมตี LIFE ก็ได้)`,"sys");try{zwToast(`${C(mt).name} ต้องโจมตีก่อนจบเทิร์น`);}catch(e){}render();return;}}
  UI.selected=null;UI.busy=true;
  try{await endTurn();}finally{UI.busy=false;render();}
});
$("btnNew").addEventListener("click",async()=>{
  $("menu").hidden=true;
  if(G&&!G.over&&(UI.aiBusy||G.phase==="setup")){log("รอให้จบตาของ"+PN(AI)+"หรือแจกการ์ดเสร็จก่อน แล้วค่อยกลับล็อบบี้","sys");render();return;}
  if(G&&!G.over){
    const ok=await modalAsk("กลับไปล็อบบี้?","<p>เกมนี้จะถูกเก็บไว้ กด เล่นต่อเกมที่ค้าง ในล็อบบี้เพื่อกลับมาเล่นได้</p>",[["เล่นต่อ",false,""],["ไปล็อบบี้",true,"danger"]]);
    if(!ok)return;
  }
  showLobby();
});

/* ================= MODALS ================= */
let modalTimer = null;
function modalAsk(title,body,buttons){
  return new Promise(res=>{
    const md=$("modal");
    if(modalTimer){
      clearTimeout(modalTimer);
      modalTimer = null;
    }
    md.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${body}<div class="row">${buttons.map(([l,v,c],k)=>`<button class="btn ${c||""}" data-k="${k}">${esc(l)}</button>`).join("")}</div></div>`;
    md.hidden=false;
    md.querySelectorAll("[data-k]").forEach(b=>b.addEventListener("click",()=>{
      const val = buttons[+b.dataset.k][1];
      md.hidden = true;
      res(val);
      if(modalTimer) clearTimeout(modalTimer);
      modalTimer = setTimeout(()=>{
        if(md.hidden){
          md.innerHTML = "";
        }
      }, 100);
    }));
    const last=md.querySelector("[data-k]:last-child");last&&last.focus();
  });
}
function showHell(p){
  const P=G.players[p],list=P.hell.slice().reverse();
  const cards=list.map((c,i)=>`<figure class="hc">${cardHTML(c,{big:true})}<figcaption>${i===0?"ล่าสุด · ":""}${esc(C(c).name)}</figcaption></figure>`).join("");
  modalAsk(`นรกของ${PN(p)} (${P.hell.length} ใบ)`,
    list.length?`<p class="hell-note">เรียงจากใบล่าสุด (ซ้าย) ไปใบแรก (ขวา)</p><div class="hell-cards">${cards}</div>`:"<p>ยังไม่มีการ์ดในนรก</p>",
    [["ปิด",true,"primary"]]);
}
const GO_TROPHY='<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="goG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3a8"/><stop offset=".45" stop-color="#f3c81a"/><stop offset="1" stop-color="#c98a06"/></linearGradient></defs><path d="M30 14h60v22c0 20-13 34-30 34S30 56 30 36z" fill="url(#goG)" stroke="#151515" stroke-width="5" stroke-linejoin="round"/><path d="M30 22H14c0 18 8 27 20 28M90 22h16c0 18-8 27-20 28" fill="none" stroke="#151515" stroke-width="5" stroke-linecap="round"/><path d="M52 70h16v14H52z" fill="#c98a06" stroke="#151515" stroke-width="5"/><path d="M36 84h48l6 20H30z" fill="url(#goG)" stroke="#151515" stroke-width="5" stroke-linejoin="round"/><path d="M60 26l5 10 11 1.5-8 7.5 2 11-10-5.5-10 5.5 2-11-8-7.5 11-1.5z" fill="#fff" stroke="#151515" stroke-width="3" stroke-linejoin="round"/></svg>';
const GO_BROKEN='<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M60 8l42 14v30c0 28-18 46-42 58C36 98 18 80 18 52V22z" fill="#5a3d7a" stroke="#151515" stroke-width="5" stroke-linejoin="round"/><path d="M60 8v102" stroke="#151515" stroke-width="3" opacity=".25"/><path d="M58 10l-8 26 14 10-12 18 10 14-6 30" fill="none" stroke="#151515" stroke-width="6" stroke-linejoin="round"/><path d="M58 10l-8 26 14 10-12 18 10 14-6 30" fill="none" stroke="#ff6b5a" stroke-width="2.5" stroke-linejoin="round"/></svg>';
function showGameOver(){
  if(!G.over)return;
  const win=G.over.winner===HUMAN,el=$("gameover");
  const up=p=>G.players[p].life.filter(l=>!l.up).length;
  const star=(()=>{const P=G.players[G.over.winner];const u=P.field.slice().sort((a,b)=>power(b,G.over.winner)-power(a,G.over.winner))[0];return u||null;})();
  const dm=UI.lastDecks?UI.lastDecks[0]:null,dc=UI.lastDecks?UI.lastDecks[1]:null;
  const quote=win?pick(["ยอมใจเลย รอบหน้าไม่ปล่อยแน่","เก่งจริง ขอแก้มือหน่อย","พลาดตรงไหนเนี่ย!"]):pick(["ไว้แก้มือรอบหน้านะ","รอบนี้ขอนะ","เกือบแล้ว อีกนิดเดียว"]);
  const life=(p)=>`<span class="go-lives">${G.players[p].life.map(l=>`<i class="${l.up?"":"on"}"></i>`).join("")}</span>`;
  el.className="gameover "+(win?"win":"lose");
  el.innerHTML=`<div class="go-fx" aria-hidden="true">${Array.from({length:win?46:26},(_,i)=>`<span style="--x:${Math.random()*100}%;--d:${(Math.random()*2.6+2.4).toFixed(2)}s;--w:${(Math.random()*3).toFixed(2)}s;--r:${Math.floor(Math.random()*360)}deg;--c:${win?pick(["#ffd400","#ff5a3c","#36b37e","#3b8bff","#fff"]):pick(["#ff6b5a","#ffb347","#b388ff"])}"></span>`).join("")}</div>
    <div class="go-card" role="dialog" aria-modal="true" aria-label="${win?"ชนะ":"แพ้"}">
      <div class="go-emblem">${win?GO_TROPHY:GO_BROKEN}</div>
      <div class="go-title">${win?"ชัยชนะ!":"พ่ายแพ้"}</div>
      <div class="go-sub">${win?esc(PN(HUMAN).trim())+" ชนะ "+esc(PN(AI).trim()):esc(PN(AI).trim())+" ชนะ "+esc(PN(HUMAN).trim())} · ${esc(G.over.why)}</div>
      <div class="go-body">
        ${star?`<div class="go-star">${cardHTML({...star,tapped:false},{big:true,unit:true,owner:G.over.winner})}<small>ตัวเด่นของเกม</small></div>`:""}
        <div class="go-stats">
          <div class="go-row"><span>จำนวนเทิร์น</span><b>${G.turnNo}</b></div>
          <div class="go-row"><span>LIFE เรา</span><b>${life(HUMAN)} ${up(HUMAN)}/5</b></div>
          <div class="go-row"><span>LIFE คู่แข่ง</span><b>${life(AI)} ${up(AI)}/5</b></div>
          
          <div class="go-quote"><small>ซี</small>${esc(quote)}</div>
        </div>
      </div>
      <div class="go-acts">
        <button class="btn go-main" type="button" data-go="again">เล่นอีกตา (เด็คเดิม)</button>
        <button class="btn" type="button" data-go="lobby">กลับล็อบบี้</button>
        <button class="btn" type="button" data-go="board">ดูกระดาน</button>
      </div>
    </div>`;
  el.hidden=false;
  el.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>{
    const v=b.dataset.go;el.hidden=true;el.innerHTML="";
    if(v==="again"&&UI.lastDecks)startMatch(UI.lastDecks[0],UI.lastDecks[1]);else if(v==="lobby")showHome();
  }));
  const f=el.querySelector(".go-main");f&&f.focus({preventScroll:true});
}
function mulligan(){
  return new Promise(res=>{
    const sel=new Set(),md=$("modal");
    const paint=()=>{
      md.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-label="เปลี่ยนการ์ดบนมือ"><h2>${G.active===HUMAN?"เราได้เริ่มก่อน":esc(PN(G.active).trim())+" ได้เริ่มก่อน"} · เลือกการ์ดที่จะเปลี่ยน</h2>
      <p>แตะการ์ดที่ไม่อยากได้ ระบบจะเอาไปไว้ใต้ Deck แล้วจั่วใหม่ให้เท่ากัน จากนั้นสับ Deck</p>
      <div class="cards">${G.players[HUMAN].hand.map(i=>cardHTML(i,{zone:"mull"}).replace('class="card','class="card'+(sel.has(i.uid)?" sel":""))).join("")}</div>
      <div class="row"><button class="btn primary" id="mullOk">${sel.size?`เปลี่ยน ${sel.size} ใบ`:"เก็บมือนี้"}</button></div></div>`;
      md.querySelectorAll("[data-uid]").forEach(b=>b.addEventListener("click",()=>{const u=b.dataset.uid;sel.has(u)?sel.delete(u):sel.add(u);paint();}));
      $("mullOk").addEventListener("click",()=>{md.hidden=true;md.innerHTML="";res([...sel]);});
    };
    md.hidden=false;paint();
  });
}
async function doMulligan(p,uids){
  const P=G.players[p];if(!uids.length)return;
  for(const u of uids){const i=takeFromHand(p,u);if(i)P.deck.push(i);}
  render();await sleep(450);
  for(let k=0;k<uids.length;k++){P.hand.push(P.deck.shift());}
  shuffle(P.deck);render();await sleep(500);
}

/* ================= GAME FLOW ================= */
async function newGame(dm,dc){
  clearSave();uidN=1;ART={};UI.mode=null;UI.selected=null;UI.busy=false;UI.aiBusy=false;firstPaint=true;
  const t=$("table");if(t)t.hidden=false;
  G={players:[Object.assign(newPlayer(profName(),dm),{avatar:profAvatar()}),newPlayer(UI.nextBot||botName(),dc)],lands:[],res:[null,null],turnNo:0,active:Math.random()<.5?HUMAN:AI,phase:"setup",log:[],cee:"",over:null,drawLeft:0,
     deckPrints:[...new Set([...dm.main.map(x=>ALIAS[x[0]]||x[0]),...dc.main.map(x=>ALIAS[x[0]]||x[0])])],art:ART};{G.players[0].dark=[];G.players[1].dark=[];}
  const g=G;
  log(`${G.players[HUMAN].name} ปะทะ ${G.players[AI].name}`,"sys");
  {const s=await startDuel(dm,dc);if(G!==g)return;G.active=s;}log(`ทอยลูกเต๋า: ${PN(G.active)}เริ่มก่อน`,"sys");
  render();await sleep(250);
  for(let k=0;k<5;k++){if(G!==g)return;for(const p of [0,1])G.players[p].hand.push(G.players[p].deck.shift());render();await sleep(160);}
  await sleep(400);if(G!==g)return;
  const mine=await mulligan();if(G!==g)return;
  await doMulligan(HUMAN,mine);if(G!==g)return;
  if(mine.length)log(`${PN(HUMAN)}เปลี่ยนการ์ด ${mine.length} ใบ`,"me");
  const aiH=G.players[AI].hand;
  const aiBad=aiH.some(i=>isAv(i)&&C(i).power>=2&&C(i).cost<=2)?[]:aiH.filter(i=>!isAv(i)||C(i).power<2).map(i=>i.uid);
  const aiSel=netHost()?await netMulligan():aiBad;if(G!==g)return;await doMulligan(AI,aiSel);if(G!==g)return;
  if(aiSel.length)log(`${PN(AI)}เปลี่ยนการ์ด ${aiSel.length} ใบ`,"ai");
  speak(G.active===AI?"ขอเปิดก่อนนะ":"เชิญก่อนเลย");
  G.turnNo=1;
  await startTurn();
}

/* ================= DECKS ================= */
function starterDecks(){return Object.entries(STARTERS).map(([id,d])=>({id,name:id+(d.guess?" (จำนวนคาดการณ์)":""),label:id,colors:d.colors,theme:d.theme,face:d.face,main:d.main,life:d.life,starter:true,guess:!!d.guess}));}
function customDecks(){try{return JSON.parse(localStorage.getItem(DECKS_KEY)||"[]");}catch(e){return [];}}
function saveCustomDecks(list){try{localStorage.setItem(DECKS_KEY,JSON.stringify(list));if(typeof tcSyncActiveAccountData==="function")tcSyncActiveAccountData();}catch(e){}}
function allDecks(){return [...starterDecks(),...customDecks()];}
function deckById(id){return allDecks().find(d=>d.id===id);}
function deckProblems(d){
  if(!d||!Array.isArray(d.main)||!Array.isArray(d.life))return ["ข้อมูลเด็คไม่ถูกต้องหรือเสียหาย"];
  const out=[],badPrints=[],total=d.main.reduce((s,x)=>s+(Number(x&&x[1])||0),0);
  if(total!==50)out.push(`เด็คหลักต้องมี 50 ใบ (ตอนนี้ ${total})`);
  const byName={};let only=0;
  for(const row of d.main){
    const p=Array.isArray(row)?row[0]:null,q=Array.isArray(row)?(Number(row[1])||0):0;
    const c=p?CARDS[p]:null;
    if(!c){badPrints.push(String(p||"(ว่าง)"));continue;}
    byName[c.name]=(byName[c.name]||0)+q;
    if(c.ex==="Only #1")only+=q;
  }
  for(const [n,q] of Object.entries(byName))if(q>(MAX_COPIES[n]||4))out.push(`${n} เกิน ${MAX_COPIES[n]||4} ใบ`);
  if(only!==1)out.push(`ต้องมีการ์ด Only #1 1 ใบพอดี (ตอนนี้ ${only})`);
  if(d.life.length!==5)out.push(`LIFE ต้องมี 5 ใบ (ตอนนี้ ${d.life.length})`);
  const lifeNames=[];
  for(const p of d.life){const c=p?CARDS[p]:null;if(!c)badPrints.push(String(p||"(ว่าง)"));else lifeNames.push(c.name);}
  if(new Set(lifeNames).size!==lifeNames.length)out.push("LIFE ห้ามชื่อซ้ำ");
  if(badPrints.length){const u=[...new Set(badPrints)];out.unshift(`พบรหัสการ์ดที่ไม่ถูกต้อง: ${u.slice(0,3).join(", ")}${u.length>3?` และอีก ${u.length-3} ใบ`:""}`);}
  // BT09: เพมมุ / สไปรท์ deck rules
  {const names=d.main.map(([p])=>CARDS[p]).filter(Boolean);const pem=names.some(c=>String(c.name).includes("เพมมุ")&&c.type==="Avatar");
   if(names.some(c=>c.print==="BT09-009")&&!pem)out.push("ใส่ สไปรท์ ยอดสุนัข ต้องมี Avatar เพมมุ ในเด็คด้วย");
   if(names.some(c=>c.print==="BT09-008")){const bad=names.filter(c=>c.type==="Avatar"&&(hasSym({print:c.print},"คน")||hasSym({print:c.print},"ต่างชาติ"))&&!String(c.name).includes("เพมมุ"));if(bad.length)out.push("มี เพมมุ ยอดมนุษย์ ห้ามใส่ Avatar คน/ต่างชาติ ชื่ออื่น ("+[...new Set(bad.map(c=>c.name))].slice(0,3).join(", ")+")");}}
  return out;
}
function deckColors(d){return [...new Set((d&&Array.isArray(d.main)?d.main:[]).map(([p])=>CARDS[p]&&CARDS[p].color).filter(Boolean))];}
function lobbyState(){try{return Object.assign({mine:"SD01",cee:"random"},JSON.parse(localStorage.getItem(LOBBY_KEY)||"{}"));}catch(e){return {mine:"SD01",cee:"random"};}}
function setLobbyState(st){try{localStorage.setItem(LOBBY_KEY,JSON.stringify(st));}catch(e){}}
function deckTile(d,selected,who,editable){
  const main=Array.isArray(d&&d.main)?d.main:[],cols=(d&&d.colors)||deckColors(d),bad=deckProblems(d).length>0;
  const chips=cols.map(c=>`<i style="background:${COLOR_HEX[c]||"#888"}" title="${esc(c)}"></i>`).join("");
  const face=(d&&d.face)||(main.find(([p])=>CARDS[p]&&CARDS[p].ex==="Only #1")||main[0]||[""])[0];
  return `<div class="lb-deck${selected?" on":""}${bad?" bad":""}" data-deck="${esc(d.id)}" data-who="${who}" role="radio" aria-checked="${selected}" tabindex="0">
    ${face?`<img src="${IMG(face)}" alt="" loading="lazy">`:""}
    <div class="lb-dmeta"><b>${esc(d.name||d.id)}</b><span class="lb-chips">${chips}</span><small>${d.starter?"เด็คสำเร็จรูป":"เด็คที่จัดเอง"}${d.theme?" · "+esc(d.theme):""}${bad?" · ยังไม่ครบ":""}</small></div>
    ${editable?`<button class="btn sm lb-edit" type="button" data-edit="${esc(d.id)}">${d.starter?"คัดลอกไปจัด":"แก้"}</button>`:""}
  </div>`;
}
function renderLobby(){
  const st=lobbyState(),decks=allDecks();
  if(!deckById(st.mine))st.mine="SD01";
  $("lbMine").innerHTML=decks.map(d=>deckTile(d,d.id===st.mine,"mine",true)).join("");
  $("lbCee").innerHTML=`<div class="lb-deck rnd${st.cee==="random"?" on":""}" data-deck="random" data-who="cee" role="radio" aria-checked="${st.cee==="random"}" tabindex="0"><span class="lb-dice" aria-hidden="true">?</span><div class="lb-dmeta"><b>สุ่ม</b><small>ซีเลือกเด็คสำเร็จรูปแบบสุ่ม</small></div></div>`
    +decks.filter(d=>!deckProblems(d).length).map(d=>deckTile(d,d.id===st.cee,"cee",false)).join("");
  const md=deckById(st.mine);
  $("lbStart").disabled=!md||deckProblems(md).length>0;
  let saved=null;try{saved=JSON.parse(localStorage.getItem(KEY)||"null");}catch(e){}
  $("lbResume").hidden=true;
}
function showLobby(){hideScreens();$("lobby").hidden=false;renderLobby();}
$("lobby").addEventListener("click",e=>{
  const ed=e.target.closest("[data-edit]");if(ed){openBuilder(ed.dataset.edit);return;}
  const t=e.target.closest("[data-deck]");if(!t)return;
  const st=lobbyState();st[t.dataset.who]=t.dataset.deck;setLobbyState(st);renderLobby();
});
$("lobby").addEventListener("keydown",e=>{const t=e.target.closest("[data-deck]");if(t&&(e.key==="Enter"||e.key===" ")){e.preventDefault();t.click();}});
$("lbNewDeck").addEventListener("click",()=>openBuilder(null));
$("lbStart").addEventListener("click",()=>{
  const st=lobbyState(),dm=deckById(st.mine);if(!dm||deckProblems(dm).length)return;
  let dc=st.cee==="random"?null:deckById(st.cee);
  if(!dc||deckProblems(dc).length){const ok=starterDecks().filter(d=>!d.guess);dc=pick(ok.length?ok:starterDecks());}
  startMatch(dm,dc);
});
$("lbResume").addEventListener("click",()=>{$("lobby").hidden=true;resumeSaved();});

/* ---- deck builder ---- */
const BD={deck:null,set:"all",type:"all",q:""};
function openBuilder(id){
  const src=id?deckById(id):null;
  BD.deck=src?{id:src.starter?"u-"+Date.now():src.id,name:src.starter?src.label+" (ของเรา)":src.name,main:src.main.map(x=>x.slice()),life:src.life.slice()}
             :{id:"u-"+Date.now(),name:"เด็คใหม่",main:[],life:[]};
  BD.isNew=!src||src.starter;
  $("lobby").hidden=true;$("builder").hidden=false;renderBuilder(true);
}
function bdCount(p){const r=BD.deck.main.find(x=>x[0]===p);return r?r[1]:0;}
function bdNameCount(n){return BD.deck.main.filter(([p])=>CARDS[p].name===n).reduce((s,x)=>s+x[1],0);}
function bdAdd(p){
  const c=CARDS[p];
  if(c.type==="Life"){const i=BD.deck.life.indexOf(p);if(i>=0)BD.deck.life.splice(i,1);else if(BD.deck.life.length<5&&!BD.deck.life.some(x=>CARDS[x].name===c.name))BD.deck.life.push(p);return;}
  if(bdNameCount(c.name)>=(MAX_COPIES[c.name]||4))return;
  if(c.ex==="Only #1"&&BD.deck.main.some(([q])=>CARDS[q].ex==="Only #1"))return;
  const r=BD.deck.main.find(x=>x[0]===p);if(r)r[1]++;else BD.deck.main.push([p,1]);
}
function bdSub(p){
  const c=CARDS[p];if(c.type==="Life"){BD.deck.life=BD.deck.life.filter(x=>x!==p);return;}
  const r=BD.deck.main.find(x=>x[0]===p);if(!r)return;r[1]--;if(r[1]<=0)BD.deck.main=BD.deck.main.filter(x=>x!==r);
}
function renderBuilderOld(full){
  const d=BD.deck,total=d.main.reduce((s,x)=>s+x[1],0),probs=deckProblems(d);
  const pool=CARD_DB.filter(c=>c.type!=="Token"&&(BD.set==="all"||c.set===BD.set)&&(BD.type==="all"||c.type===BD.type)&&(!BD.q||c.name.includes(BD.q)||String(c.text||"").includes(BD.q)||c.print.includes(BD.q.toUpperCase())));
  const sets=[...new Set(CARD_DB.map(c=>c.set))];
  if(full){
    $("builder").innerHTML=`<div class="bd-sheet" role="dialog" aria-modal="true" aria-label="จัดเด็ค">
      <header class="bd-head"><input id="bdName" class="bd-name" maxlength="40" aria-label="ชื่อเด็ค"><span class="bd-total" id="bdTotal"></span>
        <div class="bd-hbtns">${BD.isNew?"":'<button class="btn sm danger" id="bdDel" type="button">ลบเด็ค</button>'}<button class="btn sm" id="bdCancel" type="button">ยกเลิก</button><button class="btn sm primary" id="bdSave" type="button">บันทึก</button></div></header>
      <div class="bd-body">
        <section class="bd-pool"><div class="bd-filters">
          <select class="btn sm" id="bdSet" aria-label="ชุดการ์ด"><option value="all">ทุกชุด</option>${sets.map(x=>`<option value="${x}">${x}</option>`).join("")}</select>
          <select class="btn sm" id="bdType" aria-label="ประเภท"><option value="all">ทุกประเภท</option><option>Avatar</option><option>Magic</option><option>Construct</option><option>Life</option></select>
          <input class="bd-search" id="bdSearch" placeholder="ค้นชื่อ ความสามารถ หรือเลขการ์ด" aria-label="ค้นหาการ์ด"></div>
          <p class="bd-tip">แตะการ์ดเพื่อเพิ่ม · คลิกขวาหรือกดค้างเพื่อเอาออก · LIFE แตะเพื่อเลือก/ไม่เลือก</p>
          <div class="bd-grid" id="bdGrid"></div></section>
        <section class="bd-list" id="bdList"></section>
      </div></div>`;
    $("bdName").value=d.name;
    $("bdName").oninput=e=>{BD.deck.name=e.target.value;};
    $("bdSet").value=BD.set;$("bdType").value=BD.type;$("bdSearch").value=BD.q;
    $("bdSet").onchange=e=>{BD.set=e.target.value;renderBuilder();};
    $("bdType").onchange=e=>{BD.type=e.target.value;renderBuilder();};
    $("bdSearch").oninput=e=>{BD.q=e.target.value.trim();renderBuilder();};
    $("bdCancel").onclick=()=>showLobby();
    $("bdSave").onclick=()=>{
      const list=customDecks().filter(x=>x.id!==BD.deck.id);BD.deck.name=(BD.deck.name||"").trim()||"เด็คของฉัน";
      list.push(BD.deck);saveCustomDecks(list);
      if(!deckProblems(BD.deck).length){const st=lobbyState();st.mine=BD.deck.id;setLobbyState(st);}
      showLobby();
    };
    if($("bdDel"))$("bdDel").onclick=async()=>{const ok=await modalAsk("ลบเด็คนี้?",`<p>${esc(BD.deck.name)} จะหายไป</p>`,[["ไม่ลบ",false,""],["ลบ",true,"danger"]]);if(!ok)return;saveCustomDecks(customDecks().filter(x=>x.id!==BD.deck.id));showLobby();};
    const grid=$("bdGrid");
    grid.onclick=e=>{const f=e.target.closest("[data-p]");if(!f)return;bdAdd(f.dataset.p);renderBuilder();};
    grid.oncontextmenu=e=>{const f=e.target.closest("[data-p]");if(!f)return;e.preventDefault();bdSub(f.dataset.p);renderBuilder();};
    let lt=null;grid.onpointerdown=e=>{const f=e.target.closest("[data-p]");if(!f||e.pointerType==="mouse")return;lt=setTimeout(()=>{bdSub(f.dataset.p);renderBuilder();lt="done";},520);};
    grid.onpointerup=e=>{if(lt==="done"){e.preventDefault();}clearTimeout(lt);lt=null;};
    $("bdList").onclick=e=>{const b=e.target.closest("[data-op]");if(!b)return;b.dataset.op==="add"?bdAdd(b.dataset.p):bdSub(b.dataset.p);renderBuilder();};
  }
  $("bdTotal").innerHTML=`เด็คหลัก <b class="${total===50?"ok":""}">${total}/50</b> · LIFE <b class="${d.life.length===5?"ok":""}">${d.life.length}/5</b>`;
  $("bdGrid").innerHTML=pool.map(c=>{
    const n=c.type==="Life"?(d.life.includes(c.print)?1:0):bdCount(c.print);
    return `<figure class="bd-card${n?" in":""}" data-p="${c.print}" title="${esc(c.name)}${c.text?" — "+esc(String(c.text).slice(0,140)):""}">
      <img src="${IMG(c.print)}" alt="${esc(c.name)}" loading="lazy"><figcaption>${esc(c.name)}</figcaption>${n?`<span class="bd-n">${c.type==="Life"?"✓":n}</span>`:""}${c.ex==="Only #1"?'<span class="bd-only">#1</span>':c.ex==="โดนใจ"?'<span class="bd-only dj">♥</span>':""}</figure>`;
  }).join("")||'<p class="bd-tip">ไม่พบการ์ด</p>';
  const rows=d.main.slice().sort((a,b)=>(CARDS[a[0]].cost||0)-(CARDS[b[0]].cost||0)||CARDS[a[0]].name.localeCompare(CARDS[b[0]].name,"th"));
  const row=(p,q)=>`<li><img src="${IMG(p)}" alt=""><span>${esc(CARDS[p].name)}<small>${esc(CARDS[p].type)}${CARDS[p].cost!=null&&CARDS[p].type!=="Magic"?" · Cost "+CARDS[p].cost:""}</small></span><b>${q}</b>
    <button class="btn sm" type="button" data-op="sub" data-p="${p}" aria-label="เอา ${esc(CARDS[p].name)} ออก 1 ใบ">−</button>${CARDS[p].type==="Life"?"":`<button class="btn sm" type="button" data-op="add" data-p="${p}" aria-label="เพิ่ม ${esc(CARDS[p].name)} 1 ใบ">+</button>`}</li>`;
  $("bdList").innerHTML=`<h3>เด็คหลัก ${total}/50</h3><ul class="bd-rows">${rows.map(([p,q])=>row(p,q)).join("")||"<li class=\"bd-empty\">แตะการ์ดทางซ้ายเพื่อเพิ่ม</li>"}</ul>
    <h3>LIFE ${d.life.length}/5</h3><ul class="bd-rows">${d.life.map(p=>row(p,1)).join("")||"<li class=\"bd-empty\">เลือกการ์ด LIFE 5 ใบ (ชื่อห้ามซ้ำ)</li>"}</ul>
    <div class="bd-check ${probs.length?"bad":"ok"}">${probs.length?probs.map(x=>"• "+esc(x)).join("<br>"):"เด็คพร้อมเล่น"}</div>`;
}

/* ---- countdown + image preload, then the match ---- */
async function startMatch(dm,dc){
  if(typeof mqStop === "function") try{mqStop();}catch(e){}
  if(typeof MQ !== "undefined"){ MQ.bar = false; MQ.on = false; MQ.found = null; }
  if(typeof MQ2 !== "undefined"){ clearInterval(MQ2.waitT); MQ2.pairing = null; }
  if(typeof TC_NET !== "undefined" && TC_NET.matchQueue){ TC_NET.matchQueue.on = false; TC_NET.matchQueue = null; }
  UI.lastDecks=[dm,dc];
  hideScreens();$("modal").hidden=true;
  const cd=$("countdown");cd.hidden=false;
  const prints=[...new Set([...dm.main.map(x=>x[0]),...dm.life,...dc.main.map(x=>x[0]),...dc.life])];
  let done=0;
  UI.nextBot=NET.on&&NET.peerName?NET.peerName:botName();const cdFace=d=>d.face||((d.main.find(([q])=>CARDS[q]&&CARDS[q].ex==="Only #1")||d.main[0]||[""])[0]),cdAv=profAvatar();
  cd.innerHTML=`<div class="cd-box"><div class="cd-vs"><span class="cd-pl"><i class="cd-ava me">${cdAv?`<img src="${cdAv}" alt="">`:""}</i>${esc(profName())}</span><b>VS</b><span class="cd-pl"><i class="cd-ava">${NET.on&&NET.peerAva?`<img src="${NET.peerAva}" alt="">`:""}</i>${esc(UI.nextBot)}</span></div>
    <p>กำลังโหลดการ์ดและเสียง</p><div class="cd-bar"><i id="cdBar"></i></div></div>`;const voices=voicePreload([dm,dc]),all=prints.length+voices.length+1;
  await packsFor(prints);
  const upd=()=>{const b=$("cdBar");if(b)b.style.width=(done/all*100)+"%";};
  await Promise.race([
    Promise.all([...prints.map(p=>new Promise(r=>{const im=new Image();im.onload=im.onerror=()=>{done++;upd();r();};im.src=IMG(p);})),...voices.map(id=>VOICE.load(id).then(()=>{done++;upd();})),bgmLoad().then(()=>{done++;upd();}),
      new Promise(r=>{const im=new Image();im.onload=im.onerror=r;im.src="img/home.png";})]),
    sleep(15000)
  ]);
  await sleep(250);
  voiceMatchStart();
  for(const n of ["3","2","1","เริ่ม!"]){
    cd.innerHTML=`<div class="cd-num${n==="เริ่ม!"?" go":""}" aria-label="${n}">${n}</div>`;
    await sleep(n==="เริ่ม!"?650:780);
  }
  cd.hidden=true;cd.innerHTML="";
  const t=$("table");if(t)t.hidden=false;
  newGame(dm,dc);
}
function resumeSaved(){
  let saved=null;
  try{saved=JSON.parse(localStorage.getItem(KEY)||"null");}catch(e){saved=null;}
  if(!(saved&&saved.G&&saved.G.players)){showHome();return;}
  G=saved.G;uidN=saved.uidN||9999;ART=G.art||(G.art={});G.res=G.res||[null,null];firstPaint=true;
  if(!Array.isArray(G.lands)){G.lands=G.land?[G.land]:[];}delete G.land;
  for(const P of G.players){P.cons=P.cons||[];P.dark=P.dark||[];}
  for(const p of [0,1])if(G.res[p]){toHell(p,G.res[p]);G.res[p]=null;}
  if(G.phase==="end")G.phase="main";
  log("โหลดเกมที่เล่นค้างไว้","sys");render();
  if(G.over)return;
  if(G.phase==="draw"){continueDraw();return;}
  if(G.active===AI)runAI();
}
boot();