/**
 * ============================================================================
 * 03-deck-builder-banlist.js (ต้นฉบับ index.html บรรทัด 7229–7669)
 * ============================================================================
 * หน้าที่:
 *   จัดการระบบสร้างเด็ค (Deck Builder v3), กฎแบน/จำกัดจำนวน (การ์ดบาป), การแต่งรูป SEC
 *   และความสามารถการ์ดชุด CC01–CC02
 *
 * หลักการทำงาน:
 *   - Deck Builder v3 (dbInit, renderBuilder, dbDragInit): แสดงคลังการ์ดฝั่งซ้าย + กระดานเด็ค 50 ใบ & LIFE 5 ใบ
 *     รองรับการกรองตาม Cost, สี, เผ่า, ประเภท, ค้นหาชื่อ, ลากวาง (Drag & Drop), Export/Import โค้ดเด็ค
 *   - Banlist (BANLIST, banProblems, banCanAdd): ตรวจเงื่อนไขเด็คที่สร้างเอง (ห้ามเกินโควตา,
 *     การ์ดคู่ห้ามใส่ร่วมกัน เช่น คู่เลือกใส่ 1 ใบ, กฎ Only #1, ตรวจการ์ดที่ผู้เล่นเป็นเจ้าของจริง)
 *   - SEC Art Picker (artBase, artsOwned, bdAddArt): เลือกรูป Alternative/Secret ให้การ์ดในเด็ค
 *   - ชุดการ์ด CC01–CC02 + ส่วนขยาย Engine สำหรับเอฟเฟกต์ของชุด CC
 *
 * สัญลักษณ์สำคัญ:
 *   dbInit, dbPool, dbExport, dbImport, renderBuilder, BANLIST, banProblems, artBase, artsOwned
 * ============================================================================
 */

/* ================= deck builder v3 — laid out like the game board ================= */
function dbInit(){if(!BD.costs)Object.assign(BD,{sort:"cost",costs:new Set(),colors:new Set(),subs:new Set(),syms:new Set(),onlyEx:false,tab:"pool",show:120,zoom:null,ov:null});}
const DB_SUBS=["Normal","React","Modification","Land"];
const DB_SUB_TH={Normal:"Normal",React:"React",Modification:"Mod",Land:"Land"};
const DB_TYPE_ORDER={Avatar:0,Magic:1,Construct:2,Life:3};
const dbCost=c=>c.type==="Magic"?(c.gem||0):(c.cost||0);
let DB_SYMS=null;
const dbSymList=()=>DB_SYMS||(DB_SYMS=Object.entries(CARD_DB.reduce((m,c)=>{if(c.symbol&&c.type!=="Life"&&c.type!=="Token")m[c.symbol]=(m[c.symbol]||0)+1;return m;},{})).sort((a,b)=>b[1]-a[1]).map(x=>x[0]));
function dbCanAdd(p){const c=CARDS[p],d=BD.deck;
  if(c.type==="Life")return d.life.includes(p)?null:d.life.length>=5?"LIFE ครบ 5 ใบแล้ว":d.life.some(x=>CARDS[x].name===c.name)?"LIFE ห้ามชื่อซ้ำ":null;
  if(bdNameCount(c.name)>=(MAX_COPIES[c.name]||4))return `ใส่ ${c.name} ได้สูงสุด ${MAX_COPIES[c.name]||4} ใบ`;
  if(c.ex==="Only #1"&&d.main.some(([q])=>CARDS[q].ex==="Only #1"&&q!==p))return "มีการ์ด Only #1 แล้ว (ใส่ได้ 1 ใบ)";
  if(c.ex==="Only #1"&&bdCount(p)>=1)return "Only #1 ใส่ได้ 1 ใบ";
  return null;}
function dbCount(p){const c=CARDS[p];return c.type==="Life"?(BD.deck.life.includes(p)?1:0):bdCount(p);}
function dbPool(){const q=BD.q.toLowerCase();
  const pool=CARD_DB.filter(c=>c.type!=="Token"&&(BD.set==="all"||c.set===BD.set)&&(BD.type==="all"||c.type===BD.type)
    &&(!q||c.name.toLowerCase().includes(q)||String(c.text||"").toLowerCase().includes(q)||c.print.toLowerCase().includes(q)||String(c.symbol||"").includes(q))
    &&(!BD.costs.size||(c.type!=="Life"&&BD.costs.has(Math.min(8,dbCost(c)))))
    &&(!BD.colors.size||BD.colors.has(c.color||"ไร้สี"))
    &&(!BD.subs.size||(c.type==="Magic"&&BD.subs.has(c.subtype)))
    &&(!BD.syms.size||BD.syms.has(c.symbol))
    &&(!BD.onlyEx||c.ex==="Only #1")
    &&(!BD.ownOnly||ownedN(c.print,BD.coll||loadColl())));
  const by={cost:(a,b)=>(DB_TYPE_ORDER[a.type]-DB_TYPE_ORDER[b.type])||dbCost(a)-dbCost(b)||a.name.localeCompare(b.name,"th"),
    name:(a,b)=>a.name.localeCompare(b.name,"th"),set:(a,b)=>a.print.localeCompare(b.print),
    power:(a,b)=>((b.power||0)-(a.power||0))||dbCost(a)-dbCost(b)};
  return pool.sort(by[BD.sort]||by.cost);}
function dbCardTile(c,o){const n=dbCount(c.print),why=dbCanAdd(c.print),mini=o&&o.mini;
  return `<figure class="db-card${BD.coll&&!ownedN(c.print,BD.coll)?" nohave":""}${n?" in":""}${why&&!n?" max":""}${mini?" mini":""}${c.ex==="Only #1"?" only":c.ex==="โดนใจ"?" dj":""}" data-p="${c.print}" title="${esc(c.name)}">
    <img src="${IMG(c.print)}" alt="${esc(c.name)}" loading="lazy" data-zoom="${c.print}">
    ${n?`<span class="db-n">${c.type==="Life"?"✓":n}</span>`:""}${c.ex==="Only #1"&&!mini?'<span class="db-only">★ #1</span>':c.ex==="โดนใจ"&&!mini?'<span class="db-only dj">♥ โดนใจ</span>':""}${BD.coll&&!ownedN(c.print,BD.coll)?'<span class="db-borrow" title="ยังไม่มีการ์ดนี้ — สุ่มการ์ดก่อน">ยังไม่มี</span>':""}
    <div class="db-ctl">${n?`<button type="button" class="db-b sub" data-op="sub" data-p="${c.print}" aria-label="เอา ${esc(c.name)} ออก 1 ใบ">−</button>`:""}<button type="button" class="db-b info" data-zoom="${c.print}" aria-label="ดู ${esc(c.name)}">i</button>${c.type==="Life"&&n?"":`<button type="button" class="db-b add" data-op="add" data-p="${c.print}" ${why?"disabled":""} aria-label="เพิ่ม ${esc(c.name)} 1 ใบ" title="${why?esc(why):"เพิ่ม 1 ใบ"}">+</button>`}</div>
    ${mini?"":`<figcaption>${c.symbol?symIcon(c.symbol,"db-cap-ic"):""}<span>${esc(c.name)}</span></figcaption>`}</figure>`;}
function dbStats(){const d=BD.deck,cnt={Avatar:0,Magic:0,Construct:0},cost={},col={},sub={},sym={};
  for(const [p,q] of d.main){const c=CARDS[p];cnt[c.type]=(cnt[c.type]||0)+q;if(c.type!=="Magic"){const k=Math.min(8,c.cost||0);cost[k]=(cost[k]||0)+q;}else sub[c.subtype]=(sub[c.subtype]||0)+q;
    const cl=c.color||"ไร้สี";col[cl]=(col[cl]||0)+q;if(c.type==="Avatar"&&c.symbol)sym[c.symbol]=(sym[c.symbol]||0)+q;}
  return {cnt,cost,col,sub,sym,total:d.main.reduce((s,x)=>s+x[1],0)};}
function dbStatsHTML(st){const mx=Math.max(1,...Object.values(st.cost));
  const bars=[0,1,2,3,4,5,6,7,8].map(k=>`<div class="db-bar"><b>${st.cost[k]||""}</b><i style="height:${Math.round((st.cost[k]||0)/mx*100)}%"></i><small>${k===8?"8+":k}</small></div>`).join("");
  const tot=Math.max(1,st.total),cols=Object.entries(st.col).sort((a,b)=>b[1]-a[1]),syms=Object.entries(st.sym).sort((a,b)=>b[1]-a[1]);
  return `<section class="db-zone dz-stats"><span class="db-plate">STATS</span>
    <div class="db-stgrid"><div><h4>COST</h4><div class="db-bars">${bars}</div></div>
    <div><h4>สี</h4><div class="db-colbar">${cols.map(([k,v])=>`<i style="flex:${v};background:${COLOR_HEX[k]||"#9a9a9a"}" title="${esc(k)} ${v}"></i>`).join("")||'<i style="flex:1;background:#cfc9b8"></i>'}</div>
      <div class="db-legend">${cols.map(([k,v])=>`<span><i style="background:${COLOR_HEX[k]||"#9a9a9a"}"></i>${esc(k)} ${v} · ${Math.round(v/tot*100)}%</span>`).join("")}</div>
      ${syms.length?`<h4>เผ่า (Avatar)</h4><div class="db-legend">${syms.map(([k,v])=>`<span class="db-symc">${symIcon(k,"db-leg-ic")}${esc(k)} ${v}</span>`).join("")}</div>`:""}
      ${Object.keys(st.sub).length?`<h4>MAGIC</h4><div class="db-legend">${DB_SUBS.filter(k=>st.sub[k]).map(k=>`<span>${DB_SUB_TH[k]} ${st.sub[k]}</span>`).join("")}</div>`:""}</div></div></section>`;}
function dbZone(cls,wm,label,list,empty){const n=list.reduce((s,x)=>s+x[1],0);
  return `<section class="db-zone ${cls}"><span class="db-wm" aria-hidden="true">${wm}</span><span class="db-plate">${label} <b>${n}</b></span>${n?`<button type="button" class="db-zclr" data-zclr="${cls}" title="เอาการ์ด ${label} ออกจากเด็คทั้งหมด">เคลียร์ทั้งหมด</button>`:""}
    ${list.length?`<div class="db-mgrid">${list.map(([p])=>dbCardTile(CARDS[p],{mini:true})).join("")}</div>`:`<p class="db-empty">${empty}</p>`}</section>`;}
function dbDeckHTML(){const d=BD.deck,st=dbStats(),probs=deckProblems(d);
  const only=d.main.find(([p])=>CARDS[p].ex==="Only #1");
  const sortIn=(a,b)=>dbCost(CARDS[a[0]])-dbCost(CARDS[b[0]])||CARDS[a[0]].name.localeCompare(CARDS[b[0]].name,"th");
  const rest=d.main.filter(r=>r!==only);
  const av=rest.filter(([p])=>CARDS[p].type==="Avatar").sort(sortIn);
  const mg=rest.filter(([p])=>CARDS[p].type==="Magic").sort((a,b)=>DB_SUBS.indexOf(CARDS[a[0]].subtype)-DB_SUBS.indexOf(CARDS[b[0]].subtype)||sortIn(a,b));
  const cs=rest.filter(([p])=>CARDS[p].type==="Construct").sort(sortIn);
  const oc=only&&CARDS[only[0]];
  const lifeSlots=[0,1,2,3,4].map(i=>d.life[i]?dbCardTile(CARDS[d.life[i]],{mini:true}):`<button type="button" class="db-lslot" data-filter-life="1">LIFE<b>${i+1}</b></button>`).join("");
  return `<div class="db-toprow"><section class="db-zone dz-only"><span class="db-plate gold">★ ONLY #1</span>
      ${oc?dbCardTile(oc,{mini:true}):`<button type="button" class="db-onlyempty" data-act2="pickOnly" title="แตะเพื่อเลือกจากการ์ด Only #1 ทั้งหมด"><span>★</span>เลือก<br>Only #1</button>`}</section>
      <div class="db-sum">${dbSummaryHTML()}</div></div>
    ${dbZone("dz-av","AVATAR","AVATAR",av,"ยังไม่มี Avatar — แตะการ์ดทางซ้ายเพื่อเพิ่ม")}
    ${dbZone("dz-mg","MAGIC","MAGIC",mg,"ยังไม่มี Magic")}
    ${dbZone("dz-cs","CONSTRUCT","CONSTRUCT",cs,"ไม่มี Construct")}
    <section class="db-zone dz-lf"><span class="db-plate">LIFE <b>${d.life.length}/5</b></span>${d.life.length?'<button type="button" class="db-zclr" data-zclr="dz-lf" title="เอาการ์ด LIFE ออกทั้งหมด">เคลียร์ทั้งหมด</button>':""}<div class="db-lgrid">${lifeSlots}</div></section>
    <div class="db-check ${probs.length?"bad":"ok"}">${probs.length?`<b>ยังเล่นไม่ได้</b>${probs.map(x=>"<span>• "+esc(x)+"</span>").join("")}`:"<b>✓ เด็คพร้อมเล่น!</b>"}</div>
    ${dbStatsHTML(st)}`;}
function dbSummaryHTML(){const st=dbStats(),d=BD.deck;
  const tile=(cls,lab,v)=>`<span class="db-cnt ${cls}"><small>${lab}</small><b>${v}</b></span>`;
  return tile("av","AVATAR",st.cnt.Avatar||0)+tile("mg","MAGIC",st.cnt.Magic||0)+tile("cs","CONSTRUCT",st.cnt.Construct||0)+tile("lf"+(d.life.length===5?" ok":""),"LIFE",d.life.length+"/5")
    +`<span class="db-total${st.total===50?" ok":""}"><small>DECK</small><b>${st.total}<i>/50</i></b></span>`;}
function dbFiltersHTML(){const sets=[...new Set(CARD_DB.map(c=>c.set))],cols=[...new Set(CARD_DB.map(c=>c.color||"ไร้สี"))];
  const chip=(grp,v,label,on,sw)=>`<button type="button" class="db-f${on?" on":""}" data-f="${grp}" data-v="${esc(String(v))}" aria-pressed="${on}">${sw?`<i style="background:${sw}"></i>`:""}${label}</button>`;
  const any=BD.costs.size||BD.colors.size||BD.subs.size||BD.syms.size||BD.onlyEx||BD.ownOnly||BD.q;
  return `<div class="db-frow db-top"><label class="db-searchw"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg><input class="db-search" id="dbSearch" placeholder="ค้นชื่อ ความสามารถ หรือเลขการ์ด" aria-label="ค้นหาการ์ด">${BD.q?'<button type="button" class="db-sclear" data-sclear="1" aria-label="ล้างคำค้นหา" title="ล้างคำค้นหา">✕</button>':""}</label>
      <select class="db-sel" id="dbSet" aria-label="ชุดการ์ด"><option value="all">ทุกชุด</option>${sets.map(x=>`<option value="${x}">${x}</option>`).join("")}</select>
      <select class="db-sel" id="dbSort" aria-label="เรียงตาม"><option value="cost">เรียง: ประเภท+Cost</option><option value="name">เรียง: ชื่อ</option><option value="set">เรียง: เลขการ์ด</option><option value="power">เรียง: POWER</option></select></div>
    <div class="db-frow db-tabs" role="tablist">${[["all","ALL"],["Avatar","AVATAR"],["Magic","MAGIC"],["Construct","CONSTRUCT"],["Life","LIFE"]].map(([t,l])=>`<button type="button" role="tab" class="db-tab t-${t}${BD.type===t?" on":""}" data-type="${t}" aria-selected="${BD.type===t}">${l}</button>`).join("")}
      <button type="button" class="db-tab t-only${BD.onlyEx?" on":""}" data-f="only" data-v="1" aria-pressed="${BD.onlyEx}">★ ONLY #1</button><button type="button" class="db-tab t-own${BD.ownOnly?" on":""}" data-f="own" data-v="1" aria-pressed="${!!BD.ownOnly}">✓ การ์ดที่มี</button></div>
    <div class="db-syms" role="group" aria-label="เผ่า">${dbSymList().map(s=>`<button type="button" class="db-sym${BD.syms.has(s)?" on":""}" data-f="sym" data-v="${esc(s)}" aria-pressed="${BD.syms.has(s)}" title="${esc(s)}">${symIcon(s,"db-sym-ic")}<span>${esc(s)}</span></button>`).join("")}</div>
    <div class="db-frow"><span class="db-fl">COST</span>${[0,1,2,3,4,5,6,7,8].map(k=>`<button type="button" class="db-cost${BD.costs.has(k)?" on":""}" data-f="cost" data-v="${k}" aria-pressed="${BD.costs.has(k)}">${k===8?"8+":k}</button>`).join("")}
      <span class="db-fl">สี</span>${cols.map(k=>`<button type="button" class="db-dot${BD.colors.has(k)?" on":""}" data-f="color" data-v="${esc(k)}" aria-pressed="${BD.colors.has(k)}" title="${esc(k)}" style="--c:${COLOR_HEX[k]||"#9a9a9a"}"></button>`).join("")}
      ${BD.type==="all"||BD.type==="Magic"?`<span class="db-fl">MAGIC</span>${DB_SUBS.map(k=>chip("sub",k,DB_SUB_TH[k],BD.subs.has(k))).join("")}`:""}
      ${any?'<button type="button" class="db-f clear" data-f="clear">✕ ล้างตัวกรอง</button>':""}</div>`;}
function dbOverlayHTML(){
  if(BD.ov==="export"){return `<div class="db-ov" data-close="1"><div class="db-ovbox" role="dialog" aria-label="ส่งออกเด็ค"><span class="db-plate">EXPORT</span><h3>รหัสเด็ค</h3><p class="db-tip">คัดลอกเก็บไว้ หรือส่งให้คนอื่นนำเข้าได้</p><textarea id="dbCode" readonly>${esc(dbExport())}</textarea>
    <div class="db-ovbtns"><button type="button" class="db-btn" data-close="1">ปิด</button><button type="button" class="db-btn go" id="dbCopy">คัดลอก</button></div></div></div>`;}
  if(BD.ov==="import"){return `<div class="db-ov" data-close="1"><div class="db-ovbox" role="dialog" aria-label="นำเข้าเด็ค"><span class="db-plate">IMPORT</span><h3>นำเข้าเด็ค</h3><p class="db-tip">วางรหัสเด็ค (บรรทัดละใบ เช่น <code>BT01-004 x4</code>) — จะแทนที่การ์ดในเด็คนี้</p><textarea id="dbCode" placeholder="ชื่อ: เด็คของเรา&#10;BT01-004 x4&#10;..."></textarea><p class="db-tip" id="dbImpMsg"></p>
    <div class="db-ovbtns"><button type="button" class="db-btn" data-close="1">ยกเลิก</button><button type="button" class="db-btn go" id="dbImport">นำเข้า</button></div></div></div>`;}
  if(BD.zoom){const c=CARDS[BD.zoom];if(!c)return "";const n=dbCount(c.print),why=dbCanAdd(c.print);
    const stats=[c.type==="Magic"?["GEM",c.gem||0]:c.type!=="Life"?["COST",c.cost||0]:null,c.type!=="Magic"&&c.type!=="Life"?["GEM",c.gem||0]:null,c.power!=null?["POWER",c.power]:null].filter(Boolean);
    return `<div class="db-ov" data-close="1"><div class="db-zoom" role="dialog" aria-label="${esc(c.name)}"><img src="${IMG(BD.zoomArt&&artBase(BD.zoomArt)===c.print?BD.zoomArt:c.print)}" alt="${esc(c.name)}">
      <div class="db-zinfo"><h3>${esc(c.name)}</h3><div class="db-zchips"><span>${esc(c.type)}${c.subtype?" · "+esc(c.subtype):""}</span>${c.symbol?`<span>${symIcon(c.symbol,"db-leg-ic")}${esc(c.symbol)}</span>`:""}${c.color?`<span><i style="background:${COLOR_HEX[c.color]||"#888"}"></i>${esc(c.color)}</span>`:""}${c.ex==="Only #1"?'<span class="only">★ Only #1</span>':c.ex==="โดนใจ"?'<span class="only dj">♥ โดนใจ</span>':""}<span>${esc(c.print)}</span></div>
        <div class="db-zstats">${stats.map(([k,v])=>`<span class="db-cnt"><small>${k}</small><b>${v}</b></span>`).join("")}</div><div class="db-ztext">${symTx(esc(c.text||"(ไม่มีความสามารถ)").replace(/\n/g,"<br>"))}</div>
        <div class="db-zbtns"><button type="button" class="db-btn no" data-op="sub" data-p="${c.print}" ${n?"":"disabled"}>− เอาออก</button><b>${c.type==="Life"?(n?"เลือกแล้ว":"ยังไม่เลือก"):"ในเด็ค "+n+" ใบ"}</b><button type="button" class="db-btn go" data-op="add" data-p="${c.print}" ${why?"disabled":""}>+ เพิ่ม</button></div>
        ${why&&!n?`<p class="db-tip">${esc(why)}</p>`:""}<button type="button" class="db-btn db-zclose" data-close="1">ปิด</button></div></div></div>`;}
  return "";}
function dbExport(){const d=BD.deck;return [`ชื่อ: ${d.name||"เด็ค"}`,...d.main.slice().sort((a,b)=>a[0].localeCompare(b[0])).map(([p,q])=>`${p} x${q}  ${CARDS[p].name}`),...d.life.map(p=>`${p} x1  ${CARDS[p].name} (LIFE)`)].join("\n");}
function dbImport(txt){const main=[],life=[],bad=[];let name=null;
  for(const line of String(txt||"").split(/\n|,/)){const t=line.trim();if(!t)continue;const nmm=t.match(/^(ชื่อ|name)\s*[:：]\s*(.+)$/i);if(nmm){name=nmm[2].trim();continue;}
    const m=t.match(/([A-Za-z]{2,4}\d{1,2}-\d{3})\s*[x×*]?\s*(\d+)?/);if(!m)continue;const p=m[1].toUpperCase(),q=Math.max(1,+(m[2]||1));
    if(!CARDS[p]){bad.push(p);continue;}if(CARDS[p].type==="Life"){if(!life.includes(p))life.push(p);continue;}const r=main.find(x=>x[0]===p);if(r)r[1]+=q;else main.push([p,q]);}
  if(!main.length&&!life.length)return {err:"ไม่พบรหัสการ์ดในข้อความ"};
  BD.deck.main=main;BD.deck.life=life.slice(0,5);if(name)BD.deck.name=name;return {bad};}
function renderBuilder(full){dbInit();BD.coll=loadColl();const d=BD.deck;
  if(full||!$("dbPool")){
    $("builder").innerHTML=`<div class="db-sheet" role="dialog" aria-modal="true" aria-label="จัดเด็ค">
      <header class="db-head"><button class="db-btn" id="bdCancel" type="button">← กลับ</button><h2 class="db-title">DECK <span>BUILDER</span></h2>
        <input id="bdName" class="db-name" maxlength="40" aria-label="ชื่อเด็ค">
        <div class="db-hbtns"><button class="db-btn" id="dbExp" type="button">ส่งออก</button><button class="db-btn" id="dbImp" type="button">นำเข้า</button><button class="db-btn" id="dbClear" type="button">ล้างเด็ค</button>${BD.isNew?"":'<button class="db-btn no" id="bdDel" type="button">ลบ</button>'}<button class="db-btn save" id="bdSave" type="button">บันทึก</button></div></header>
      <nav class="db-mtabs"><button type="button" data-mtab="pool">เลือกการ์ด</button><button type="button" data-mtab="deck">เด็ค <b id="dbMTot"></b></button></nav>
      <div class="db-body"><section class="db-pool" id="dbPool"><span class="db-plate">CARD POOL</span><div class="db-filters" id="dbFilters"></div>
          <div class="db-gridw"><div class="db-grid" id="dbGrid"></div></div></section>
        <section class="db-deck" id="dbDeck"></section></div><div id="dbOv"></div></div>`;
    $("bdName").value=d.name;$("bdName").oninput=e=>{BD.deck.name=e.target.value;};
    $("bdCancel").onclick=()=>dbBack();
    $("bdSave").onclick=()=>{const list=customDecks().filter(x=>x.id!==BD.deck.id);BD.deck.name=(BD.deck.name||"").trim()||"เด็คของฉัน";
      list.push(BD.deck);saveCustomDecks(list);if(!deckProblems(BD.deck).length){const st=lobbyState();st.mine=BD.deck.id;setLobbyState(st);}dbBack();};
    if($("bdDel"))$("bdDel").onclick=async()=>{const ok=await modalAsk("ลบเด็คนี้?",`<p>${esc(BD.deck.name)} จะหายไป</p>`,[["ไม่ลบ",false,""],["ลบ",true,"danger"]]);if(!ok)return;saveCustomDecks(customDecks().filter(x=>x.id!==BD.deck.id));dbBack();};
    $("dbExp").onclick=()=>{BD.ov="export";renderBuilder();};$("dbImp").onclick=()=>{BD.ov="import";renderBuilder();};
    $("dbClear").onclick=async()=>{const ok=await modalAsk("ล้างการ์ดทั้งหมด?","<p>การ์ดในเด็คนี้จะถูกเอาออกทั้งหมด (ยังไม่บันทึกจนกว่าจะกดบันทึก)</p>",[["ไม่ล้าง",false,""],["ล้าง",true,"danger"]]);if(ok){BD.deck.main=[];BD.deck.life=[];BD.deck.arts=[];renderBuilder();}};
    const sheet=$("builder").querySelector(".db-sheet");
    sheet.addEventListener("click",e=>{
      const cl=e.target.closest("[data-close]");if(cl&&(e.target===cl||cl.tagName==="BUTTON")){BD.zoom=null;BD.zoomArt=null;BD.ov=null;renderBuilder();return;}
      const ao=e.target.closest("[data-artop]");if(ao){ao.dataset.artop==="add"?bdAddArt(ao.dataset.art):bdSubArt(ao.dataset.art);renderBuilder();return;}
      const az=e.target.closest("[data-zart]");if(az){BD.zoom=artBase(az.dataset.zart);BD.zoomArt=az.dataset.zart;renderBuilder();return;}
      const at=e.target.closest("#dbGrid [data-art]");if(at){bdAddArt(at.dataset.art);renderBuilder();return;}
      if(e.target.closest("#dbCopy")){const t=$("dbCode");t.select();try{navigator.clipboard.writeText(t.value);}catch(_){try{document.execCommand("copy");}catch(__){}}$("dbCopy").textContent="คัดลอกแล้ว ✓";return;}
      if(e.target.closest("#dbImport")){const r=dbImport($("dbCode").value);if(r.err){$("dbImpMsg").textContent=r.err;return;}BD.ov=null;$("bdName").value=BD.deck.name;renderBuilder();
        if(r.bad&&r.bad.length)modalAsk("นำเข้าแล้ว",`<p>ไม่รู้จักรหัส: ${esc(r.bad.join(", "))}</p>`,[["ตกลง",true,"primary"]]);return;}
      const zc=e.target.closest("[data-zclr]");if(zc){const z=zc.dataset.zclr,T={"dz-av":"Avatar","dz-mg":"Magic","dz-cs":"Construct"}[z];
        if(z==="dz-lf")BD.deck.life=[];else if(T)BD.deck.main=BD.deck.main.filter(([p])=>CARDS[p].type!==T||CARDS[p].ex==="Only #1");renderBuilder();return;}
      const op=e.target.closest("[data-op]");if(op){op.dataset.op==="add"?bdAdd(op.dataset.p):bdSub(op.dataset.p);renderBuilder();return;}
      const z=e.target.closest("[data-zoom]");if(z&&(z.tagName==="BUTTON"||e.target.closest(".db-deck"))){BD.zoom=z.dataset.zoom;BD.zoomArt=z.dataset.zoomart||null;renderBuilder();return;}
      const mt=e.target.closest("[data-mtab]");if(mt){BD.tab=mt.dataset.mtab;renderBuilder();return;}
      if(e.target.closest("[data-act2=pickOnly]")){BD.onlyEx=true;BD.type="all";BD.tab="pool";BD.show=120;renderBuilder();return;}
      if(e.target.closest("[data-filter-life]")){BD.type="Life";BD.tab="pool";BD.show=120;renderBuilder();return;}
      const sc=e.target.closest("[data-sclear]");if(sc){e.preventDefault();BD.q="";BD.show=120;renderBuilder();const q=$("dbSearch");if(q){q.value="";q.focus();}return;}
      const ca=e.target.closest("[data-clearall]");if(ca){$("dbClear").click();return;}
      const tb=e.target.closest("[data-type]");if(tb){BD.type=BD.type===tb.dataset.type&&tb.dataset.type!=="all"?"all":tb.dataset.type;if(BD.type!=="all"&&BD.type!=="Magic")BD.subs.clear();BD.show=120;renderBuilder();return;}
      const f=e.target.closest("[data-f]");if(f){const g=f.dataset.f,v=f.dataset.v;
        if(g==="clear"){BD.costs.clear();BD.colors.clear();BD.subs.clear();BD.syms.clear();BD.onlyEx=false;BD.ownOnly=false;BD.q="";}
        else if(g==="only")BD.onlyEx=!BD.onlyEx;else if(g==="own")BD.ownOnly=!BD.ownOnly;else{const S=g==="cost"?BD.costs:g==="color"?BD.colors:g==="sym"?BD.syms:BD.subs,vv=g==="cost"?+v:v;S.has(vv)?S.delete(vv):S.add(vv);}
        BD.show=120;renderBuilder();return;}
      if(e.target.closest("#dbMore")){BD.show+=120;renderBuilder();return;}
      const card=e.target.closest("#dbGrid [data-p]");if(card){bdAdd(card.dataset.p);renderBuilder();
        const t=$("dbGrid").querySelector(`[data-p="${card.dataset.p}"]`);if(t){t.classList.remove("pop");void t.offsetWidth;t.classList.add("pop");}return;}});
    sheet.addEventListener("contextmenu",e=>{const card=e.target.closest(".db-card[data-p]");if(!card)return;e.preventDefault();bdSub(card.dataset.p);renderBuilder();});
    dbDragInit(sheet);
    sheet.addEventListener("keydown",e=>{if(e.key==="Escape"&&(BD.zoom||BD.ov)){BD.zoom=null;BD.ov=null;renderBuilder();}});
    BD.fkey=null;}
  const sheet=$("builder").querySelector(".db-sheet");sheet.dataset.tab=BD.tab;
  const fkey=[BD.type,[...BD.costs],[...BD.colors],[...BD.subs],[...BD.syms],BD.onlyEx,BD.ownOnly?1:0,BD.q?1:0].join("|");
  if(BD.fkey!==fkey){BD.fkey=fkey;const had=document.activeElement&&document.activeElement.id==="dbSearch";$("dbFilters").innerHTML=dbFiltersHTML();const s=$("dbSearch");s.value=BD.q;
    s.oninput=e=>{BD.q=e.target.value.trim();BD.show=120;renderBuilder();};$("dbSet").value=BD.set;$("dbSet").onchange=e=>{BD.set=e.target.value;BD.show=120;renderBuilder();};
    $("dbSort").value=BD.sort;$("dbSort").onchange=e=>{BD.sort=e.target.value;renderBuilder();};
    if(had){s.focus();s.setSelectionRange(s.value.length,s.value.length);}}
$("dbMTot").textContent=d.main.reduce((s,x)=>s+x[1],0)+"/50";
  const pool=dbPool(),shown=pool.slice(0,BD.show);
  $("dbGrid").innerHTML=(shown.map(c=>dbCardTile(c)+dbArtTiles(c)).join("")||'<p class="db-none">ไม่พบการ์ดที่ตรงกับตัวกรอง</p>')+(pool.length>shown.length?`<button type="button" class="db-btn db-more" id="dbMore">แสดงเพิ่ม (${pool.length-shown.length} ใบ)</button>`:"");
  const dk=$("dbDeck"),sc=dk.scrollTop;dk.innerHTML=dbDeckHTML();dk.scrollTop=sc;
  $("dbOv").innerHTML=dbOverlayHTML();
}

/* drag & drop: pool → deck adds a copy, deck → pool (or anywhere outside the deck) takes one out.
   Mouse/pen: drag after moving 6px. Touch: hold 0.3s to lift the card, then drag; hold without moving = zoom. */
function dbDragInit(sheet){let st=null,ghost=null,skipClick=false;
  const zoneAt=(x,y)=>{const el=document.elementFromPoint(x,y);if(!el)return null;
    if(el.closest(".db-deck,[data-mtab=deck]"))return "deck";if(el.closest(".db-pool,[data-mtab=pool]"))return "pool";return "out";};
  const mark=z=>{sheet.querySelector(".db-deck").classList.toggle("drop-on",st&&st.from==="pool"&&z==="deck");sheet.querySelector(".db-pool").classList.toggle("drop-on",st&&st.from==="deck"&&z!=="deck");
    const t=sheet.querySelector("[data-mtab=deck]");t&&t.classList.toggle("drop-on",st&&st.from==="pool"&&z==="deck");};
  const lift=e=>{const img=st.el.querySelector("img");ghost=document.createElement("div");ghost.className="db-ghost";ghost.innerHTML=`<img src="${img.src}" alt=""><span>${st.from==="pool"?"+":"−"}</span>`;
    const r=img.getBoundingClientRect();ghost.style.width=Math.min(130,r.width)+"px";document.body.append(ghost);st.el.classList.add("dragging");st.drag=true;move(e);};
  const move=e=>{if(!ghost)return;ghost.style.transform=`translate(${e.clientX}px,${e.clientY}px) translate(-50%,-60%) rotate(-6deg)`;const z=zoneAt(e.clientX,e.clientY);st.z=z;mark(z);
    const ok=(st.from==="pool"&&z==="deck")||(st.from==="deck"&&z!=="deck");ghost.classList.toggle("ok",ok);};
  const end=(drop,e)=>{if(!st)return;clearTimeout(st.t);const s0=st;st=null;
    if(ghost){ghost.remove();ghost=null;}document.querySelectorAll(".drop-on,.dragging,.armed").forEach(x=>x.classList.remove("drop-on","dragging","armed"));
    if(s0.drag){skipClick=true;setTimeout(()=>skipClick=false,350);
      if(drop){const z=zoneAt(e.clientX,e.clientY);if(s0.from==="pool"&&z==="deck")bdAdd(s0.p);else if(s0.from==="deck"&&z!=="deck")bdSub(s0.p);else return;renderBuilder();}}
    else if(drop&&s0.armed){skipClick=true;setTimeout(()=>skipClick=false,350);BD.zoom=s0.p;renderBuilder();}};
  sheet.addEventListener("pointerdown",e=>{if(e.button>0||e.target.closest("button"))return;const el=e.target.closest(".db-card[data-p]");if(!el)return;
    st={p:el.dataset.p,el,from:el.closest(".db-deck")?"deck":"pool",x:e.clientX,y:e.clientY,touch:e.pointerType==="touch",drag:false,armed:false};
    if(st.touch)st.t=setTimeout(()=>{if(st){st.armed=true;el.classList.add("armed");}},300);});
  if(window.__dbDrag)for(const [k,f] of Object.entries(window.__dbDrag))removeEventListener(k,f);
  const H={pointermove:e=>{if(!st)return;const far=Math.hypot(e.clientX-st.x,e.clientY-st.y)>6;
    if(!st.drag){if(st.touch){if(!st.armed){if(far){clearTimeout(st.t);st=null;}return;}if(far)lift(e);}else if(far)lift(e);return;}move(e);},pointerup:e=>end(true,e),pointercancel:e=>end(false,e)};
  for(const [k,f] of Object.entries(H))addEventListener(k,f);window.__dbDrag=H;
  sheet.addEventListener("touchmove",e=>{if(st&&(st.armed||st.drag))e.preventDefault();},{passive:false});
  sheet.addEventListener("click",e=>{if(skipClick){e.stopPropagation();e.preventDefault();}},true);
  sheet.addEventListener("dragstart",e=>{if(e.target.closest(".db-card"))e.preventDefault();});}

/* ================= การ์ดบาป ประจำเดือนสิงหาคม 2569 — for the decks the player builds (starter decks are exempt) ================= */
const BANLIST={label:"การ์ดบาป ประจำเดือนสิงหาคม 69",
  ban:["ช็อตกัน นัยนาวุธ","ขวานเงิน","ครูแกง สอนเลข","ไสยเวท ย้อนกลับ","ล้มโต๊ะ"],
  lim:{1:["เจ้ากล้าดียังไง","ริกกี้ นักปลอมแปลง","ลุ้นเยี่ยวเหนียว","น้ำซุปชาบู","กฎร้าน","นายนิรยบาล ตัวใหญ่พิเศษ","แอสการ์ดคือสถานที่ไม่ใช่ผู้คน","พญายักษ์ ทศกัณฐ์","มนุษย์ดัดแปลง","SD Plaza สายเหนือเก่า","Micro Plaza สะพานพลาสติก","ไม้เกาหลัง"],
    2:["ชายจากอนาคต","เพื่อชาติ","ความเจริญ","เลือกมันสำหรับพวก จน !!!","กุมภกรรณ ทดน้ำ","งี่เง่า และ งอแง","เจค นักฆ่ามือเก๋า","พระนารายณ์ เทพผู้พิทักษ์","อุบัติเหตุ!!!","แมลงปอมีพิษ","ลูกแม่ศรีนวล","พี่หน่วง พิธีกรผมสวย","ไปเลยมอนตี้","มยุราซัง  ไอดอลยุค 80","โคลัมบัส นักท่องเรือ","ไอ นีด เมดิก","อาเธอร์ ราชาแห่งอัศวินโต๊ะกลม","การสละชีพของเทพธิดา","อีช่า - สาวน้อยคนเก่ง"]},
  /* each pair: only one of the two may be in the deck */
  pairs:[["เจ้ากล้าดียังไง","ริกกี้ นักปลอมแปลง"],["จอมเวทย์ กาลู","โคกอีสานนูน"],["พี่หน่วง พิธีกรผมสวย","เลือกมันสำหรับพวก จน !!!"],["หมู่บ้านเห็ด","คาถา เสกควายเข้าท้อง"]],
  /* Only #1 cards that bend the whole deck */
  cond:[{name:"ดาบศักดิ์สิทธิ์ เอกซ์คาลิเบอร์",rule:"Avatar ทุกใบต้องมีคำว่า \"อัศวินโต๊ะกลม\" ในชื่อหรือข้อความ",ok:c=>c.type!=="Avatar"||/อัศวินโต๊ะกลม/.test(c.name+" "+(c.text||""))},
    {name:"เมียพระอิศวร",rule:"Avatar ทุกใบต้องเป็นเผ่าเทพ หรือมีเผ่าเทพในข้อความ",ok:c=>c.type!=="Avatar"||c.symbol==="เทพ"||/\{\s*symbol\s*เทพ\s*\}/i.test(c.text||"")},
    {name:"สัญญาเลือด",rule:"การ์ด Only #1 ในเด็คต้องเป็นเผ่านรก",ok:c=>c.ex!=="Only #1"||c.symbol==="นรก"}]};
/* two spellings of one card */
const BAN_SAME={"พญายักษ์ ทศกัณฑ์":"พญายักษ์ ทศกัณฐ์"};
const banKey=n=>BAN_SAME[n]||n;
const BAN_LIM=(()=>{const m={};for(const n of BANLIST.ban)m[n]=0;for(const [k,l] of Object.entries(BANLIST.lim))for(const n of l)m[n]=+k;return m;})();
const banLimit=n=>{const k=banKey(n);return k in BAN_LIM?BAN_LIM[k]:null;};
const banPair=n=>BANLIST.pairs.find(pr=>pr.includes(banKey(n)))||null;
const banCond=n=>BANLIST.cond.find(x=>x.name===banKey(n))||null;
function banCounts(d){const m={};for(const [p,q] of (d&&Array.isArray(d.main)?d.main:[])){const c=CARDS[p];if(!c)continue;const k=banKey(c.name);m[k]=(m[k]||0)+(Number(q)||0);}return m;}
function banProblems(d){const out=[],cnt=banCounts(d),main=(d&&Array.isArray(d.main)?d.main:[]);
  for(const [n,q] of Object.entries(cnt)){const L=banLimit(n);if(L===0)out.push(`${n}: การ์ดบาป ห้ามใช้`);else if(L!=null&&q>L)out.push(`${n}: การ์ดบาป ใส่ได้ ${L} ใบ (ตอนนี้ ${q})`);}
  for(const [a,b] of BANLIST.pairs)if(cnt[a]&&cnt[b])out.push(`การ์ดบาป เลือกใส่ได้ใบเดียว: ${a} หรือ ${b}`);
  for(const x of BANLIST.cond)if(cnt[x.name]){const bad=[...new Set(main.map(([p])=>CARDS[p]).filter(c=>c&&!x.ok(c)).map(c=>c.name))];
    if(bad.length)out.push(`มี ${x.name}: ${x.rule} (ยังไม่ผ่าน ${bad.slice(0,3).join(", ")}${bad.length>3?` และอีก ${bad.length-3} ใบ`:""})`);}
  return out;}
/* why this card cannot go into the deck under the ban list (null = it can) */
function banCanAdd(p){const c=CARDS[p];if(!c||c.type==="Life"||!BD.deck)return null;const k=banKey(c.name),L=banLimit(c.name),cnt=banCounts(BD.deck);
  if(L===0)return `${c.name}: การ์ดบาป ห้ามใช้`;
  if(L!=null&&(cnt[k]||0)>=L)return `${c.name}: การ์ดบาป ใส่ได้ ${L} ใบ`;
  const pr=banPair(c.name);if(pr){const o=pr.find(n=>n!==k);if(cnt[o])return `การ์ดบาป: เลือกใส่ได้ใบเดียว (มี ${o} แล้ว)`;}
  return null;}
{const _dp=deckProblems;deckProblems=function(d){const out=_dp(d);return !d||d.starter?out:out.concat(banProblems(d));};}
{const _ca=dbCanAdd;dbCanAdd=function(p){return _ca(p)||banCanAdd(p);};}
{const _ba=bdAdd;bdAdd=function(p){if(banCanAdd(p))return;return _ba(p);};}
/* tiles: a red circle with 🚫 / 1 / 2, and a purple tag for the pairs and the conditional Only #1 cards */
{const _ct=dbCardTile;dbCardTile=function(c,o){const h=_ct(c,o),L=banLimit(c.name),pr=banPair(c.name),cd=banCond(c.name);if(L==null&&!pr&&!cd)return h;
  const tag=(L===0?'<span class="db-ban x" title="การ์ดบาป ห้ามใช้">🚫</span>':L!=null?`<span class="db-ban" title="การ์ดบาป ใส่ได้ ${L} ใบ">${L}</span>`:"")
    +(pr?`<span class="db-bantag" title="เลือกใส่ได้ใบเดียว: ${esc(pr.join(" / "))}">เลือกใส่</span>`:cd?`<span class="db-bantag" title="${esc(cd.rule)}">เงื่อนไข</span>`:"");
  return h.replace(/(<img [^>]*>)/,"$1"+tag);};}
/* the whole list in one window */
function banListHTML(){const tile=n=>{const c=CARD_DB.find(x=>x.name===n);return c?`<figure class="bl-c"><img src="${IMG(c.print)}" alt=""><figcaption>${esc(n)}</figcaption></figure>`:"";};
  const sec=(t,list,cls)=>`<section class="bl-sec${cls?" "+cls:""}"><h4>${t} <small>${list.length} ใบ</small></h4><div class="bl-grid">${list.map(tile).join("")}</div></section>`;
  return `<div class="bl-wrap"><p class="bl-note">ใช้กับเด็คที่จัดเอง (เด็คสำเร็จรูปไม่บังคับ) · เด็คที่ผิดกฎนำไปเล่นไม่ได้</p>
    ${sec("ห้ามใช้",BANLIST.ban,"x")}${sec("ใส่ได้ 1 ใบ",BANLIST.lim[1])}${sec("ใส่ได้ 2 ใบ",BANLIST.lim[2])}
    <section class="bl-sec"><h4>เลือกใส่ <small>ใส่ได้ใบเดียวในแต่ละคู่</small></h4><div class="bl-pairs">${BANLIST.pairs.map(([a,b])=>`<div class="bl-pair">${tile(a)}<b>หรือ</b>${tile(b)}</div>`).join("")}</div></section>
    <section class="bl-sec"><h4>เงื่อนไขพิเศษ</h4>${BANLIST.cond.map(x=>`<div class="bl-cond">${tile(x.name)}<p><b>${esc(x.name)}</b>${esc(x.rule)}</p></div>`).join("")}</section></div>`;}
async function showBanList(){const names=[...BANLIST.ban,...BANLIST.lim[1],...BANLIST.lim[2],...BANLIST.pairs.flat(),...BANLIST.cond.map(x=>x.name)];
  try{await packsFor(names.map(n=>(CARD_DB.find(x=>x.name===n)||{}).print).filter(Boolean));}catch(e){}
  modalAsk(BANLIST.label,banListHTML(),[["ปิด",true,"primary"]]);}
{const _rb=renderBuilder;renderBuilder=function(full){const r=_rb.apply(this,arguments);const hb=document.querySelector("#builder .db-hbtns");
  if(hb&&!$("dbBan")){const b=document.createElement("button");b.type="button";b.className="db-btn ban";b.id="dbBan";b.textContent="การ์ดบาป";b.title=BANLIST.label;b.onclick=showBanList;hb.prepend(b);}return r;};}

/* v138: a deck is built only from cards the player owns; a deck that still holds others (a copy, an import) cannot be saved */
{const _ca=dbCanAdd;dbCanAdd=function(p){const r=_ca(p);if(r)return r;const col=BD.coll||loadColl();return ownedN(p,col)?null:"ยังไม่มีการ์ดนี้ — สุ่มการ์ดก่อน";};}
{const _ad=bdAdd;bdAdd=function(p){const col=BD.coll||loadColl();if(!ownedN(p,col)&&!(CARDS[p]&&CARDS[p].type==="Life"&&BD.deck.life.includes(p))){zwToast("ยังไม่มีการ์ดนี้ — สุ่มการ์ดก่อน");return;}return _ad.apply(this,arguments);};}
document.addEventListener("click",e=>{if(!e.target.closest("#bdSave"))return;const m=deckMissing(BD.deck);if(!m)return;e.preventDefault();e.stopImmediatePropagation();
  modalAsk("บันทึกไม่ได้",`<p>เด็คนี้มีการ์ดที่ยังไม่มี <b>${m} ชนิด</b> (กรอบสีเทา ป้าย "ยังไม่มี")</p><p>เอาการ์ดพวกนั้นออกก่อน แล้วค่อยบันทึก</p>`,[["ตกลง",true,"primary"]]);},true);

/* ================= v148: SEC pictures in a deck =================
   deck.arts lists the special pictures used, one entry per copy (e.g. "BT01-001-PR"); a copy can only use a picture the player owns. */
function artBase(k){k=String(k||"");if(/^PRMO-/.test(k))return PRMO_MAP[k]||"";return k.replace(/-(SCR|PR|CPR|USEC)$/,"");}
function artsOwned(p,c){c=c||BD.coll||loadColl();const out=[];if(c.secr&&c.secr[p])out.push({key:p+"-SCR",tag:"SECR",n:c.secr[p]});
  for(const k of ["PR","CPR","USEC"])if(c.alts&&c.alts[p+"-"+k])out.push({key:p+"-"+k,tag:k,n:c.alts[p+"-"+k]});
  for(const k of Object.keys(c.promo||{}))if(c.promo[k]&&PRMO_MAP[k]===p)out.push({key:k,tag:"PRMO",n:1});return out;}
const deckArts=()=>(BD.deck.arts=Array.isArray(BD.deck.arts)?BD.deck.arts:[]);
const artUsed=k=>deckArts().filter(x=>x===k).length;
function bdTrimArts(p){const A=deckArts(),cnt=bdCount(p);let mine=A.filter(k=>artBase(k)===p).length;
  while(mine>cnt){const i=A.map(artBase).lastIndexOf(p);if(i<0)break;A.splice(i,1);mine--;}}
function bdAddArt(k){const p=artBase(k),own=artsOwned(p).find(a=>a.key===k);if(!p||!CARDS[p]||!own)return;
  /* v197: one SEC picture owned dresses up to 4 copies, like any card */
  if(artUsed(k)>=4){zwToast(`ใส่ภาพ ${own.tag} ใบนี้ได้สูงสุด 4 ใบ`);return;}
  const why=dbCanAdd(p);if(why){zwToast(why);return;}const before=bdCount(p);bdAdd(p);if(bdCount(p)>before)deckArts().push(k);}
function bdSubArt(k){const A=deckArts(),i=A.indexOf(k);if(i<0)return;A.splice(i,1);bdSub(artBase(k));bdTrimArts(artBase(k));}
{const _s=bdSub;bdSub=function(p){const r=_s.apply(this,arguments);try{bdTrimArts(p);}catch(e){}return r;};}
function dbArtTiles(c){if(c.type==="Life"||c.type==="Token")return "";const L=artsOwned(c.print);if(!L.length)return "";
  return L.map(a=>{const n=artUsed(a.key);return `<figure class="db-card db-sec${n?" in":""}" data-art="${a.key}" title="${esc(c.name)} (${a.tag})">
    <img src="${IMG(a.key)}" alt="${esc(c.name)}" loading="lazy"><span class="ga-holo"></span><span class="ga-rare r-${a.tag} db-sectag">${a.tag}</span>${n?`<span class="db-n">${n}</span>`:""}
    <div class="db-ctl">${n?`<button type="button" class="db-b sub" data-artop="sub" data-art="${a.key}" aria-label="เอา ${esc(c.name)} ${a.tag} ออก 1 ใบ">−</button>`:""}<button type="button" class="db-b info" data-zart="${a.key}" aria-label="ดู ${esc(c.name)} ${a.tag}">i</button><button type="button" class="db-b add" data-artop="add" data-art="${a.key}" aria-label="ใส่ ${esc(c.name)} ${a.tag} 1 ใบ">+</button></div>
    <figcaption><span>${esc(c.name)}</span></figcaption></figure>`;}).join("");}
/* in the deck panel a card shows the SEC picture its first copies use */
{const _t=dbCardTile;dbCardTile=function(c,o){let h=_t.apply(this,arguments);if(!(o&&o.mini)||!c)return h;const k=deckArts().find(x=>artBase(x)===c.print);
  return k?h.replace(`src="${IMG(c.print)}"`,`src="${IMG(k)}"`).replace('data-zoom="'+c.print+'"','data-zoom="'+c.print+'" data-zoomart="'+k+'"').replace('<figure class="db-card','<figure class="db-card has-sec'):h;};}
/* saving: only pictures still owned, never more than the copies in the deck */
document.addEventListener("click",e=>{if(!e.target.closest("#bdSave")||!BD.deck)return;const A=deckArts(),keep=[],cnt={};
  for(const k of A){const p=artBase(k),own=artsOwned(p).find(a=>a.key===k);cnt[k]=(cnt[k]||0)+1;if(own&&cnt[k]<=4)keep.push(k);}BD.deck.arts=keep;for(const p of new Set(keep.map(artBase)))bdTrimArts(p);},true);

/* v149: a "clear the whole deck" button at the bottom of the deck panel */
{const _d=dbDeckHTML;dbDeckHTML=function(){const h=_d.apply(this,arguments),d=BD.deck;
  return h+(d.main.length||d.life.length?'<button type="button" class="db-btn no db-clearall" data-clearall="1">🗑 เคลียร์เด็คทั้งหมด</button>':"");};}

/* ================= CC01–CC02 (cards not already in the pool) ================= */
X_NAMES["CC02-050"]=["บึงทมิฬ"];X_SYMS["CC02-004"]=["หุ่นยนต์"];
const ccColorAv=(p,col)=>G.players[p].hand.filter(i=>xAv(i)&&isCol(i,col));
const ccHellNames=p=>new Set(G.players[p].hell.filter(xAv).map(i=>C(i).name)).size;
async function ccSummonFromHell(p,c,o){const P=G.players[p];const owner=G.players[0].hell.includes(c)?0:1;
  if(owner!==p){const H=G.players[owner].hell;H.splice(H.indexOf(c),1);P.hell.push(c);}
  const ok=await summonFree(p,c,"hell",o);const f=findUnit(c.uid);if(f&&owner!==p)f.u.ownerP=owner;return f&&f.u;}
/* summon any number from a pool while the running total stays within a budget */
async function ccSummonBudget(p,poolFn,budget,title,costFn,inc){let left=budget;
  while(fieldRoom(p)&&!G.over){const pool=poolFn().filter(i=>costFn(i)<=left);if(!pool.length)break;const c=await pickFrom(p,pool,`${title} (เหลือ ${left})`,{min:0});if(!c)break;left-=costFn(c);const u=await ccSummonFromHell(p,c);if(u&&inc)await resolveIncarnate(p,u);}}

/* CC01-001 พระอิศวร เทพผู้ทำลาย */
async function ccShivaKill(p,src){const t=await pickAny(p,null,`${src}: ทำลาย Avatar บนสนาม 1 ใบ`);if(t)await xKill([t.uid],src);}
XC["CC01-001"]={inc:async p=>{await ccShivaKill(p,"จุติ พระอิศวร เทพผู้ทำลาย");}};
abX({print:"CC01-001",label:"สั่งใช้: ทำลายการ์ดบนสนาม 1 ใบ",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"shiva")?"ใช้ไปแล้วในเทิร์นนี้":allUnits().length<2?"ไม่มีเป้าหมาย":null,
  run:async(p,u)=>{once(u,"shiva");await ccShivaKill(p,"พระอิศวร เทพผู้ทำลาย");return true;},bot:p=>G.players[opp(p)].field.length>0});
/* CC01-003 พระพรหม เทพผู้สร้าง */
XC["CC01-003"]={inc:async p=>{const P=G.players[p];if(ccHellNames(p)<5){log("พระพรหม เทพผู้สร้าง: ในนรกมี Avatar ชื่อไม่ซ้ำไม่ถึง 5","sys");return;}
  const look=P.deck.slice(0,7);if(!look.length)return;await lookShow(p,`พระพรหม เทพผู้สร้าง: สอดแนม ${look.length} ใบ`,look);
  while(fieldRoom(p)&&!G.over){const have=new Set(P.field.map(u=>C(u).name));const ok=look.filter(i=>P.deck.includes(i)&&xAv(i)&&!have.has(C(i).name));if(!ok.length)break;
    const c=await pickFrom(p,ok,"พระพรหม: เลือก Avatar ชื่อไม่ซ้ำลงสนาม (เลือกเสร็จกดข้าม)",{min:0});if(!c)break;await summonFree(p,c,"deck");}
  shuffle(P.deck);render();}};
/* CC01-005 ปื๊ดเปรตกังฟู */
XC["CC01-005"]={pow:(u,o)=>[["LIFE ที่คว่ำ",G.players[o].life.filter(l=>!l.up).length]],last:async p=>{flipTopLife(p,"ปื๊ดเปรตกังฟู ออกจากสนาม");render();}};
/* CC01-006 ไตรตัน เจ้าสมุทร */
XC["CC01-006"]={inc:async p=>{await ccSummonBudget(p,()=>G.players[p].hell.filter(i=>xAv(i)&&hasSym(i,"ปลา")),7,"ไตรตัน: อัญเชิญ Avatar ปลา จากนรก",i=>C(i).cost||0);},
  aura:u=>hasSym(u,"ปลา")?1:0,give:(u,p,k)=>k==="สามัคคี"&&hasSym(u,"ปลา")};
/* CC01-007 วีรบุรุษสุดซอย */
XC["CC01-007"]={inc:async(p,u)=>{const P=G.players[p];for(const n of ["กุ่ย","ฮอล","นาย"]){const c=P.hell.find(i=>xAv(i)&&trioIs(i,n));if(c){P.hell.splice(P.hell.indexOf(c),1);u.mods.push({uid:c.uid,print:c.print});log(`${C(c).name} สวมใส่ให้ วีรบุรุษสุดซอย`,xcls(p));}}render();},
  afterFight:async(p,u,foe,fown,att)=>{if(!att||!["กุ่ย","ฮอล","นาย"].every(n=>u.mods.some(m=>trioIs(m,n))))return;const P=G.players[p];
    const pool=[...P.hand,...P.deck].filter(i=>C(i).name==="วีรบุรุษปากซอย");if(!pool.length)return;
    if(!(await xYes(p,u,"วีรบุรุษสุดซอย","ส่งใบนี้ลงนรก แล้วอัญเชิญ จุติ วีรบุรุษปากซอย จากมือหรือ Deck ไหม?",()=>true)))return;
    sendToHellFrom(u.uid,"วีรบุรุษสุดซอย");const c=pool.find(i=>P.hand.includes(i))||pool[0];const z=P.hand.includes(c)?"hand":"deck";
    if(await summonFree(p,c,z)){const f=findUnit(c.uid);if(f)await resolveIncarnate(p,f.u);}if(z==="deck")shuffle(P.deck);render();}};
XC["CC01-008"]={inc:async p=>{await deckToHand(p,i=>C(i).name.includes("แมลงปอทอด"),"จุติ คนอีสาน ยุคครีเตเชียส");shuffle(G.players[p].deck);}};
XC["CC01-009"]={summoned:async(p,u)=>{const P=G.players[p];if([...P.field,...P.hell].some(i=>i!==u&&C(i).name==="รัททาทุย นางพญา")){u.nameAs="รัททาทุย นางพญา";log("ชู้รักรัททาทุย นับเป็นชื่อ รัททาทุย นางพญา","sys");}}};
XC["CC01-010"]={inc:async p=>{await deckToHand(p,i=>C(i).type==="Magic"&&C(i).name.includes("สมชายห้องเช่า"),"จุติ ลุงบุญโชค");shuffle(G.players[p].deck);}};
/* CC01-011 พญายม With The Shotgun */
abX({print:"CC01-011",label:"สั่งใช้: อัญเชิญ นายนิรยบาล จากนรก",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"shotgun")?"ใช้ไปแล้วในเทิร์นนี้":!fieldRoom(p)?"Avatar Zone เต็ม":!G.players[p].hell.some(i=>xAv(i)&&(hasName(i,"นายนิรยบาล")||hasSym(i,"นรก")))?"ไม่มี นายนิรยบาล ในนรก":null,
  run:async(p,u)=>{once(u,"shotgun");await summonPick(p,"hell",i=>xAv(i)&&(hasName(i,"นายนิรยบาล")||hasSym(i,"นรก")),"พญายม Shotgun: อัญเชิญ นายนิรยบาล จากนรก");return true;},bot:()=>true});
XC["CC01-012"]={last:async p=>{await drawCards(p,2,"เฟรนชี่");const P=G.players[p];if(!P.hand.length)return;const c=await pickFrom(p,P.hand.slice(),"เฟรนชี่: เลือกการ์ดบนมือ 1 ใบ ไปไว้ใต้ Deck",{prefer:"low"});if(c&&P.hand.includes(c)){takeFromHand(p,c.uid);P.deck.push({uid:c.uid,print:c.print});log("เฟรนชี่: นำการ์ด 1 ใบไว้ใต้ Deck",xcls(p));}render();}};
/* CC01-013 เจนนี่ */
XC["CC01-013"]={noAtk:()=>"เจนนี่ โจมตีไม่ได้",end:async(q,u)=>{if(!findUnit(u.uid)||usedNow(u,"jenny"))return;once(u,"jenny");const d=await rollDie(q,"เจนนี่");
  if(d===4){await xKill([u.uid],"เจนนี่ ทอยได้ 4");flipTopLife(q,"เจนนี่");}else if(findUnit(u.uid)){if(takeControl(opp(q),u))log(`เจนนี่ ทอยได้ ${d} — ย้ายไปอยู่กับ${PN(opp(q))}`,"sys");}render();}};
XC["CC01-015"]={inc:async p=>{await scoutX(p,2,{title:"จุติ HR ผู้รู้ความจริง",rest:"topOrBottom"});}};
/* CC01-016 แมวนิค: hops sides when any Avatar is summoned; its controller can't fetch from Deck to hand */
XC["CC01-018"]={noAtk:()=>"เสามงคล ทรงจีน โจมตีไม่ได้",inc:async(p,u)=>{const t=await summonPick(p,"deck",i=>xAv(i)&&C(i).name.includes("ผู้เจริญ"),"จุติ เสามงคล ทรงจีน: อัญเชิญ ผู้เจริญ จาก Deck");const f=t&&findUnit(t.uid);if(f)f.u.ccBack=G.turnNo;shuffle(G.players[p].deck);},
  end:async(p,u,mine)=>{if(!mine)return;for(const x of G.players[p].field.slice())if(x.ccBack===G.turnNo){bounceUnit(x.uid);log(`${C(x).name} กลับขึ้นมือ (เสามงคล ทรงจีน)`,"sys");}render();}};
abX({print:"CC01-019",label:"สั่งใช้: ทำให้ Avatar ฝ่ายตรงข้ามนอนค้าง",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"silent")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[opp(p)].field.length?"ไม่มี Avatar ฝ่ายตรงข้าม":null,
  run:async(p,u)=>{const t=await pickOpp(p,null,"หมวดเงียบ: เลือก Avatar ฝ่ายตรงข้าม",{cancellable:true});if(!t)return false;once(u,"silent");if(!t.tapped){t.tapped=true;}t.ccLockBy=u.uid;log(`${nm(t)} นอนและตื่นไม่ได้จนกว่า หมวดเงียบ จะออกจากสนาม`,xcls(p));render();return true;},bot:p=>G.players[opp(p)].field.some(x=>!x.tapped)});
/* CC01-042 พรของอิศวร */
XM["CC01-042"]={run:async p=>{const P=G.players[p];const v=await choose(p,"พรของอิศวร",[{label:"จั่วให้บนมือมีครบ 5 ใบ",v:1,ok:P.hand.length<5,score:5-P.hand.length},{label:"ทำลาย Avatar ฝ่ายตรงข้ามไม่เกิน 2 ใบ",v:2,ok:G.players[opp(p)].field.length>0,score:3},{label:"นำการ์ดจากนรกขึ้นมือ 2 ใบ",v:3,ok:P.hell.length>0,score:2}]);
  if(v===1)await drawCards(p,Math.max(0,5-P.hand.length),"พรของอิศวร");
  else if(v===2){const cs=G.players[opp(p)].field.filter(u=>canTarget(u,p));const pk=await pickFrom(p,cs,"พรของอิศวร: เลือก Avatar ที่จะทำลาย (สูงสุด 2)",{many:true,min:1,max:Math.min(2,cs.length),prefer:"high"});const l=[].concat(pk||[]);if(l.length)await xKill(l.map(x=>x.uid),"พรของอิศวร");}
  else if(v===3){const pk=await pickFrom(p,P.hell.slice(),"พรของอิศวร: เลือกการ์ดในนรก 2 ใบ ขึ้นมือ",{many:true,min:1,max:Math.min(2,P.hell.length),prefer:"high"});for(const c of [].concat(pk||[]))if(P.hell.includes(c)){P.hell.splice(P.hell.indexOf(c),1);P.hand.push(c);}render();}},bot:()=>true};
XM["CC01-043"]={why:()=>!allUnits().some(u=>u.ownerP!=null&&findUnit(u.uid).p!==u.ownerP)?"ไม่มี Avatar ที่ถูกเปลี่ยนการควบคุม":null,
  run:async()=>{for(const q of [0,1])for(const u of G.players[q].field.slice())if(u.ownerP!=null&&u.ownerP!==q&&fieldRoom(u.ownerP)){G.players[q].field=G.players[q].field.filter(x=>x!==u);delete u.borrowed;G.players[u.ownerP].field.push(u);log(`${nm(u)} กลับไปหา${PN(u.ownerP)}`,"sys");}render();},bot:p=>G.players[opp(p)].field.some(u=>u.ownerP===p)};
XM["CC01-044"]={why:p=>!G.players[opp(p)].field.length||G.players[p].field.length?"ใช้ได้เมื่อฝ่ายตรงข้ามมี Avatar และเราไม่มี":/* v218: the Cost 3 is the Tank Ranger's — no tank costs 3 */!G.players[p].hell.some(i=>xAv(i)&&isTank(i))||!G.players[p].hell.some(i=>xAv(i)&&isRanger(i)&&!isTank(i)&&C(i).cost===3)?"ต้องมี รถถัง และ Tank Ranger Cost 3 ในนรก":null,
  run:async p=>{const P=G.players[p];const t=await pickFrom(p,P.hell.filter(i=>xAv(i)&&isTank(i)),"ซ่อมบำรุง: เลือก รถถัง");const r=await pickFrom(p,P.hell.filter(i=>xAv(i)&&isRanger(i)&&!isTank(i)&&C(i).cost===3&&i!==t),"ซ่อมบำรุง: เลือก Tank Ranger (Cost 3)");
    if(!t||!(await summonFree(p,t,"hell")))return;const f=findUnit(t.uid);if(f&&r&&P.hell.includes(r)){P.hell.splice(P.hell.indexOf(r),1);attachRider(f.u,r);log(`${C(r).name} ขึ้นรถถัง`,xcls(p));}render();},bot:()=>true};
/* CC01-045 กฎร้าน (React) */
XR["CC01-045"]={when:(p,ev)=>G.players[0].field.length>0&&G.players[1].field.length>0&&(ev.kind==="attack"||ev.kind==="summon"),
  run:async(p,i,ev)=>{const b=[0,1].map(q=>{const D=G.players[q].deck;return D[D.length-1];});await lookShow(p,"กฎร้าน: การ์ดล่างสุดของ Deck ทั้งสองฝ่าย",b.filter(Boolean));
    const cv=b.map(c=>c&&xAv(c)?(C(c).cost||0):0);log(`กฎร้าน: ${PN(0)} Cost ${cv[0]} · ${PN(1)} Cost ${cv[1]}`,"sys");if(cv[0]===cv[1]){log("กฎร้าน: เท่ากัน ไม่มีผล","sys");return;}
    const w=cv[0]>cv[1]?0:1,o=opp(w);const v=await choose(w,"กฎร้าน: เลือกปฏิบัติ",[{label:"ส่ง Avatar ฝ่ายตรงข้าม 1 ใบลงนรก",v:1,ok:G.players[o].field.length>0,score:2},{label:"นำ Avatar บนสนาม 1 ใบกลับเข้า Deck เจ้าของ",v:2,ok:allUnits().length>0,score:1}]);
    if(v===1){const t=await pickOpp(w,null,"กฎร้าน: เลือก Avatar ที่จะส่งลงนรก");if(t)sendToHellFrom(t.uid,"กฎร้าน");}
    else if(v===2){const t=await pickAny(w,null,"กฎร้าน: เลือก Avatar กลับเข้า Deck");const f=t&&findUnit(t.uid);if(f){const hp=t.ownerP!=null?t.ownerP:f.p;G.players[f.p].field=G.players[f.p].field.filter(x=>x!==t);for(const m of t.mods)toHell(hp,m);G.players[hp].deck.push({uid:t.uid,print:t.print});shuffle(G.players[hp].deck);log(`${C(t).name} กลับเข้า Deck`,"sys");}}render();},bot:()=>true};
XR["CC01-046"]={when:(p,ev)=>ev.kind==="fight",run:async(p,i,ev)=>{const cs=[ev.attacker,G.xfight&&G.xfight.t,ev.unit].filter(u=>u&&findUnit(u.uid)&&findUnit(u.uid).p!==p);const fs=[...new Set(cs)];
    const t=fs.length===1?fs[0]:await pickFrom(p,fs,"ขอให้ทั้งตัวมีแต่---: เลือก Avatar ที่กำลังต่อสู้");if(!t)return;const f=findUnit(t.uid);const b=xBase(t,f.p)!=null?xBase(t,f.p):(C(t).power||0);await xBuff(t,-b,"ขอให้ทั้งตัวมีแต่---",{fight:true});log(`${nm(t)} POWER ตั้งต้นเป็น 0`,xcls(p));},
  bot:(p,ev)=>!!ev.attacker&&findUnit(ev.attacker.uid)&&findUnit(ev.attacker.uid).p!==p};
/* CC01-050 SD Plaza สายเหนือเก่า (Land) */
ABILS.push({print:"CC01-050",zone:"land",label:"สั่งใช้ SD Plaza: Avatar ไป/กลับ Magic Zone",why:(p,l)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(l,"plaza"+p)?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hand.length&&!mzOf(p).some(e=>CARDS[e.print].type==="Avatar")?"ไม่มีอะไรให้ทำ":null,
  run:async(p,l)=>{const P=G.players[p],mzA=mzOf(p).filter(e=>CARDS[e.print].type==="Avatar");const v=await choose(p,"SD Plaza สายเหนือเก่า",[{label:"ทิ้ง 1 ใบ: สอดแนม 3 ใบ นำ Avatar ไป Magic Zone",v:1,ok:P.hand.length>0,score:1},{label:"อัญเชิญ Avatar จาก Magic Zone",v:2,ok:mzA.length>0&&fieldRoom(p),score:2}]);if(!v)return false;
    if(v===1){if(!(await discardN(p,1,"SD Plaza: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;once(l,"plaza"+p);const look=P.deck.slice(0,3);await lookShow(p,"SD Plaza: สอดแนม 3 ใบ",look);const c=await pickFrom(p,look.filter(xAv),"เลือก Avatar ไปวางที่ Magic Zone");if(c&&P.deck.includes(c)){P.deck.splice(P.deck.indexOf(c),1);toMZ(p,c);log(`${C(c).name} ไปวางบน Magic Zone`,xcls(p));}toBottom(p,look.filter(x=>P.deck.includes(x)));}
    else{const e=mzA.length===1?mzA[0]:await pickFrom(p,mzA,"เลือก Avatar ใน Magic Zone");if(!e)return false;once(l,"plaza"+p);await mzSummon(p,e);}render();return true;},bot:()=>true});
/* CC01-051 สมชายห้องเช่าพันล้าน (Land) */
ABILS.push({print:"CC01-051",zone:"land",label:"สั่งใช้ สมชายห้องเช่าพันล้าน: ทิ้ง 1 ใบ อัญเชิญ เสามงคล",why:(p,l)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(l,"somchai"+p)?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!fieldRoom(p)?"Avatar Zone เต็ม":!G.players[p].deck.some(i=>xAv(i)&&hasName(i,"เสามงคล"))?"ไม่มี เสามงคล ใน Deck":null,
  run:async(p,l)=>{if(!(await discardN(p,1,"สมชายห้องเช่าพันล้าน: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;once(l,"somchai"+p);await summonPick(p,"deck",i=>xAv(i)&&hasName(i,"เสามงคล"),"อัญเชิญ เสามงคล จาก Deck");shuffle(G.players[p].deck);return true;},bot:p=>G.players[p].hand.length>2});
X_PHASE.mstart.push(async p=>{if(!G.lands.some(l=>l.print==="CC01-051"))return;const n=G.players[p].field.filter(u=>hasName(u,"เสามงคล")).length;if(n)await drawCards(p,n,"สมชายห้องเช่าพันล้าน");});
/* CC02-001 มหาราชาสีนิล */
XC["CC02-001"]={fight:async(p,u)=>{u.buffs.push({v:2,src:"มหาราชาสีนิล ต่อสู้",fight:true});},
  saveSelf:async(p,u,why)=>{if(!/^(แพ้การต่อสู้|เสมอ)$/.test(why||"")||!u.mods.length)return false;if(!(await xYes(p,u,"มหาราชาสีนิล","ส่ง Modification ที่สวมใส่ทั้งหมดลงนรก เพื่อไม่ถูกทำลายไหม?",()=>true)))return false;for(const m of u.mods)toHell(p,m);u.mods=[];log("มหาราชาสีนิล ไม่ถูกทำลาย",xcls(p));render();return true;},
  last:async p=>{for(const x of fxG(G.players[p].field))await xBuff(x,1,"มหาราชาสีนิล (คำสั่งเสีย)",{perm:true});render();}};
ABILS.push({print:"CC02-002",zone:"hell",label:"สั่งใช้ บัมเบิ้ลแบงค์ (จากนรก): ทิ้ง 1 ใบ อัญเชิญ",why:p=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(G.players[p],"bumble")?"ใช้ไปแล้วในเทิร์นนี้":G.players[p].field.some(u=>C(u).name===CARDS["CC02-002"].name)?"มีบัมเบิ้ลแบงค์บนสนามแล้ว":!fieldRoom(p)?"Avatar Zone เต็ม":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":null,
  run:async(p,x)=>{if(!(await discardN(p,1,"บัมเบิ้ลแบงค์: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;once(G.players[p],"bumble");return await summonFree(p,x,"hell");},bot:()=>true});
abX({print:"CC02-003",label:"สั่งใช้: ทอยลูกเต๋า เพิ่ม POWER",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"dome")?"ใช้ไปแล้วในเทิร์นนี้":null,run:async(p,u)=>{once(u,"dome");const d=await rollDie(p,"คุณโดม");await xBuff(u,d,"คุณโดม (ลูกเต๋า)");render();return true;},bot:()=>true});
XC["CC02-003"]=Object.assign(XC["CC02-003"]||{},{last:async(p,u)=>{const P=G.players[p],h=P.hell.find(i=>i.uid===u.uid);if(h){P.hell.splice(P.hell.indexOf(h),1);P.deck.push(h);shuffle(P.deck);log("คุณโดม กลับเข้า Deck","sys");}}});
XC["CC02-004"]={afterFight:async(p,u,foe,fown,att)=>{if(att||!findUnit(u.uid))return;const t=await pickOpp(p,null,"นักดาบตะวันแดง: ทำลาย Avatar ฝ่ายตรงข้าม 1 ใบ");if(t)await xKill([t.uid],"นักดาบตะวันแดง");}};
/* the four bears: reveal an Avatar of their colour from hand, then pick */
function ccBear(pr,col,opts){XC[pr]={inc:async(p,u)=>{const cs=ccColorAv(p,col);if(!cs.length){log(`${CARDS[pr].name}: ไม่มี Avatar สี${col} บนมือให้แสดง`,"sys");return;}
  const sh=await showFromHand(p,cs,`จุติ ${CARDS[pr].name}: แตะ Avatar สี${col} บนมือ 1 ใบเพื่อแสดง`,{cancellable:true,no:"ไม่แสดง",prefer:"low",why:`จุติ ${CARDS[pr].name}: จากนั้นเลือกปฏิบัติ 1 อย่าง`});if(!sh){log(`${CARDS[pr].name}: ไม่แสดงการ์ด`,"sys");return;}const v=await choose(p,CARDS[pr].name,opts(p).map((o,k)=>({label:o[0],v:k+1,ok:o[1],score:o[2]})));if(v)await opts(p)[v-1][3](p,u);}};}
ccBear("CC02-005","แดง",p=>[["Avatar ฝ่ายเรา 1 ใบ POWER +2",G.players[p].field.length>0,1,async q=>{const t=await pickOwn(q,null,"หมีบราซิล: เลือก Avatar POWER +2");if(t)await xBuff(t,2,"หมีบราซิล",{perm:true});}],["จั่ว 2 ใบ ทิ้ง 1 ใบ",true,2,async q=>{await drawCards(q,2,"หมีบราซิล");await discardN(q,1,"หมีบราซิล: ทิ้ง 1 ใบ");}]]);
ccBear("CC02-010","ฟ้า",p=>[["สอดแนม 5 อัญเชิญ Avatar Cost ไม่เกิน 3",fieldRoom(p),2,async q=>{await scoutX(q,5,{title:"หมีขาว",filter:i=>xAv(i)&&(C(i).cost||0)<=3,dest:"field",rest:"shuffle"});}],["สอดแนม 5 นำ Avatar ขึ้นมือ",true,1,async q=>{await scoutX(q,5,{title:"หมีขาว",filter:xAv,rest:"shuffle"});}]]);
ccBear("CC02-015","ม่วง",p=>[["ธรณีสูบ 2 อัญเชิญ Avatar POWER ≤2 จากนรก",fieldRoom(p),2,async q=>{await mill(q,2,"CC02-015");await summonPick(q,"hell",i=>xAv(i)&&(C(i).power||0)<=2&&C(i).ex!=="Only #1","หมีดำ: อัญเชิญจากนรก");}],["ธรณีสูบ 2 นำการ์ดในนรกกลับใต้ Deck",true,1,async q=>{await mill(q,2,"CC02-015");const P=G.players[q];const c=await pickFrom(q,P.hell.filter(i=>C(i).ex!=="Only #1"),"หมีดำ: เลือกการ์ดกลับใต้ Deck");if(c&&P.hell.includes(c)){P.hell.splice(P.hell.indexOf(c),1);P.deck.push(c);}}]]);
ccBear("CC02-020","เขียว",p=>[["Avatar 1 ใบ ไม่ถูกทำลายจากการต่อสู้ (ถึงจบเทิร์นถัดไปฝ่ายตรงข้าม)",true,2,async q=>{const t=await pickAny(q,null,"หมีเหลือง: เลือก Avatar");if(t){t.ccBProof=G.turnNo+1;log(`${nm(t)} ไม่ถูกทำลายจากการต่อสู้`,xcls(q));}}],["Avatar 1 ใบ ไม่รับผล Magic ฝ่ายตรงข้าม",true,1,async q=>{const t=await pickAny(q,null,"หมีเหลือง: เลือก Avatar");if(t){t.mproof=G.turnNo+1;log(`${nm(t)} ไม่รับผล Magic ฝ่ายตรงข้าม`,xcls(q));}}]]);
XC["CC02-006"]={inc:async p=>{const P=G.players[p];if(lockDeckFetch(p))return;const pk=await pickFrom(p,P.deck.slice(),"ซุส: เลือกการ์ดจาก Deck 2 ใบ ขึ้นมือ",{many:true,min:1,max:Math.min(2,P.deck.length),prefer:"high"});for(const c of [].concat(pk||[]))if(P.deck.includes(c)){P.deck.splice(P.deck.indexOf(c),1);P.hand.push(c);}shuffle(P.deck);log("ซุส: นำการ์ด 2 ใบขึ้นมือ",xcls(p));render();}};
XC["CC02-007"]={inc:async(p,u)=>{const P=G.players[p],cs=P.field.filter(x=>x!==u&&hasSym(x,"สัตว์"));if(!cs.length)return;if(!(await xYes(p,u,"จุติ ไอ้ชนหมา","เซ่นไหว้ Avatar สัตว์ 1 ใบ เพื่อสอดแนม 7 ใบไหม?",()=>cs.some(x=>keepValue(x,p)<2))))return;
  const v=await pickOwn(p,x=>cs.includes(x),"เลือก Avatar สัตว์ที่จะเซ่นไหว้",{kind:"sacrifice"});if(!v)return;sacrifice(p,v);
  await scoutX(p,7,{title:"ไอ้ชนหมา",filter:i=>xAv(i)&&(C(i).cost||0)<=5,rest:"shuffle",dest:async c=>(C(c).cost||0)<=2&&fieldRoom(p)&&await xYes(p,c,"ไอ้ชนหมา","อัญเชิญใบนี้ลงสนามแทนการขึ้นมือไหม?",()=>true)?"field":"hand"});}};
XC["CC02-008"]={inc:async(p,u)=>{if(!u.exact)return;const P=G.players[p];await drawCards(p,3,"ลุงน้อย");const pk=await pickFrom(p,P.hand.slice(),"ลุงน้อย: เลือกการ์ด 2 ใบกลับเข้า Deck",{many:true,min:Math.min(2,P.hand.length),max:Math.min(2,P.hand.length),prefer:"low"});for(const c of [].concat(pk||[]))if(P.hand.includes(c)){takeFromHand(p,c.uid);P.deck.push({uid:c.uid,print:c.print});}shuffle(P.deck);render();}};
/* CC02-011 ตุตันคาเมน */
XC["CC02-011"]={inc:async p=>{const anyHell=()=>[...G.players[0].hell,...G.players[1].hell].filter(xAv);
  const v=await choose(p,"ตุตันคาเมน",[{label:"อัญเชิญ จุติ Avatar ไม่ใช่ Only #1 กี่ใบก็ได้ Cost รวม ≤8 จากนรกใครก็ได้",v:1,ok:fieldRoom(p),score:2},{label:"อัญเชิญ จุติ Avatar 1 ใบจากนรกใครก็ได้",v:2,ok:fieldRoom(p),score:1}]);
  if(v===1)await ccSummonBudget(p,()=>anyHell().filter(i=>C(i).ex!=="Only #1"),8,"ตุตันคาเมน",i=>C(i).cost||0,true);
  else if(v===2){const c=await pickFrom(p,anyHell(),"ตุตันคาเมน: เลือก Avatar จากนรก");if(c){const u=await ccSummonFromHell(p,c);if(u)await resolveIncarnate(p,u);}}}};
XC["CC02-012"]={untargetable:(t,o)=>G.players[o].field.some(x=>x!==t&&isKhunphon(x)&&isCol(x,"ม่วง"))?"เตียวเสียน: ถูกโจมตีไม่ได้":null};
abX({print:"CC02-012",label:"สั่งใช้: Avatar ฝ่ายตรงข้ามทั้งหมดตื่น",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"diao")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[opp(p)].field.some(x=>x.tapped)?"ไม่มี Avatar ฝ่ายตรงข้ามที่นอนอยู่":null,run:async(p,u)=>{once(u,"diao");for(const x of G.players[opp(p)].field)x.tapped=false;log("เตียวเสียน: Avatar ฝ่ายตรงข้ามตื่นทั้งหมด",xcls(p));render();return true;},bot:()=>false});
XC["CC02-013"]={inc:async p=>{await hellToHand(p,i=>xAv(i)&&isKhunphon(i)&&isCol(i,"ม่วง")&&i.print!=="CC02-013","จุติ ตั๋งโต๊ะ");}};
/* CC02-016 อินาริ โอคามิ: goes to the Magic Zone and works from there */
XC["CC02-016"]={inc:async(p,u)=>{const P=G.players[p];if(!findUnit(u.uid))return;P.field=P.field.filter(x=>x!==u);for(const m of u.mods)toHell(p,m);toMZ(p,{uid:u.uid,print:u.print});log("อินาริ โอคามิ ไปอยู่ใน Magic Zone",xcls(p));render();},
  mzAura:(u,o)=>1+Math.floor(G.players[o].hell.length/15),
  mz_end:async(q,e,mine)=>{if(!mine)return;await drawCards(q,1+Math.floor(G.players[q].hell.length/15),"อินาริ โอคามิ");}};
/* CC02-017 มอร์ฟีน Overdose */
const ccMorphineLock=p=>G.players[opp(p)].field.some(u=>u.print==="CC02-017"&&!noAbil(u))&&new Set(G.players[opp(p)].field.filter(isOverdose).map(u=>C(u).name)).size>=4;
abX({print:"CC02-017",label:"สั่งใช้: หงาย LIFE อัญเชิญ Avatar จากนรกใครก็ได้",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"morph")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].life.some(l=>!l.up)?"ไม่มี LIFE ให้หงาย":![0,1].some(q=>G.players[q].hell.some(xAv)&&fieldRoom(q))?"ไม่มี Avatar ในนรก":null,
  run:async(p,u)=>{const c=await pickFrom(p,[...G.players[0].hell,...G.players[1].hell].filter(xAv),"มอร์ฟีน: เลือก Avatar ในนรก",{cancellable:true});if(!c)return false;once(u,"morph");flipTopLife(p,"มอร์ฟีน Overdose");
    const q=G.players[0].hell.includes(c)?0:1;if(await summonFree(q,c,"hell")){const f=findUnit(c.uid);if(f&&q!==p){f.u.noAbilUntil=1e9;log(`${C(c).name} สั่งใช้ความสามารถไม่ได้`,"sys");}}render();return true;},bot:p=>G.players[p].hell.some(i=>xAv(i)&&(C(i).cost||0)>=5)});
abX({print:"CC02-019",label:"สั่งใช้: Cost -1 ทำลาย Avatar Cost ไม่เกินใบนี้",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"leaf")?"ใช้ไปแล้วในเทิร์นนี้":costOf(u)<=0?"Cost เหลือ 0":!G.players[opp(p)].field.some(x=>costOf(x)<=costOf(u)-1)?"ไม่มีเป้าหมาย":null,
  run:async(p,u)=>{once(u,"leaf");u.ccCost=(u.ccCost||0)-1;const c=costOf(u);const t=await pickOpp(p,x=>costOf(x)<=c,`ราชาใบก้อน: ทำลาย Avatar Cost ไม่เกิน ${c}`);if(t)await xKill([t.uid],"ราชาใบก้อน");return true;},bot:()=>true});
abX({print:"CC02-039",label:"สั่งใช้: ทิ้ง 1 ใบ อัญเชิญยักษ์ POWER 3 จาก Deck",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(u,"tosa")?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].hand.length?"ต้องมีการ์ดบนมือให้ทิ้ง":!G.players[p].deck.some(i=>xAv(i)&&hasSym(i,"ยักษ์")&&(C(i).power||0)===3&&!hasName(i,"ทศกัณ"))?"ใน Deck ไม่มี ยักษ์ POWER 3 (ที่ไม่ใช่ทศกัณฐ์)":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  run:async(p,u)=>{if(!(await discardN(p,1,"ทศกัณฐ์: ทิ้ง 1 ใบ",null,{cancellable:true})))return false;once(u,"tosa");await summonPick(p,"deck",i=>xAv(i)&&hasSym(i,"ยักษ์")&&(C(i).power||0)===3&&!hasName(i,"ทศกัณ"),"ทศกัณฐ์: อัญเชิญยักษ์ POWER 3");shuffle(G.players[p].deck);return true;},bot:()=>true});
/* CC02-041..044: scout for a colour, then wait on the Magic Zone to summon that colour cheaper */
/* v194: the summoned Avatar's Cost minus 2 (never below 0) is still paid */
const ccCut=(p,i)=>Math.max(0,handCost(p,i)-2);
function ccColorBook(pr,col){XM[pr]={run:async p=>{await scoutX(p,2,{title:CARDS[pr].name,filter:i=>isCol(i,col)});},stay:(p,r)=>{toMZ(p,{uid:r.uid,print:r.print});const e=mzOf(p).find(x=>x.uid===r.uid);if(e)e.placed=G.turnNo;log(`${CARDS[pr].name} วางบน Magic Zone`,xcls(p));render();},bot:()=>true};
  ABILS.push({print:pr,zone:"mz",label:`สั่งใช้ ${CARDS[pr].name}: อัญเชิญ Avatar สี${col} จากมือ`,why:(p,e)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":e.placed!=null&&e.placed>=G.turnNo?"ใช้ได้หลังวางไว้ 1 เทิร์น":!fieldRoom(p)?"Avatar Zone เต็ม":!ccColorAv(p,col).length?`ไม่มี Avatar สี${col} บนมือ`:!ccColorAv(p,col).some(i=>ccCut(p,i)===0||autoPay(p,ccCut(p,i),i.uid))?"GEM บนมือไม่พอจ่าย Cost (ลดแล้ว 2)":null,
    run:async(p,e)=>{const c=await pickFrom(p,ccColorAv(p,col).filter(i=>ccCut(p,i)===0||autoPay(p,ccCut(p,i),i.uid)),`เลือก Avatar สี${col} จากมือ (Cost ลด 2)`,{cancellable:true});if(!c)return false;
      const cost=ccCut(p,c),pay0=cost>0?autoPay(p,cost,c.uid):[];if(cost>0&&!pay0)return false;const pay=cost>0?await choosePay(p,cost,c,CARDS[pr].name,pay0):[];if(!pay)return false;
      mzToHell(p,e,CARDS[pr].name);for(const d of pay||[]){takeFromHand(p,d.uid);toHell(p,d);}if((pay||[]).length)log(`จ่าย Cost ${cost} (ลด 2): ${pay.map(d=>C(d).name).join(", ")}`,xcls(p));render();if(await summonFree(p,c,"hand")){const f=findUnit(c.uid);if(f)await resolveIncarnate(p,f.u);}return true;},bot:()=>true});}
ccColorBook("CC02-041","แดง");ccColorBook("CC02-042","ฟ้า");ccColorBook("CC02-043","ม่วง");ccColorBook("CC02-044","เขียว");
/* CC02-045 สิงสู่เพื่อสู่สม: worn by the opponent's chosen Avatar, which then changes sides */
XM["CC02-045"]={why:p=>!G.players[p].field.some(u=>costOf(u)>=3)?"ต้องมี Avatar Cost 3 ขึ้นไปให้เซ่นไหว้":!G.players[opp(p)].field.some(u=>!cantSteal(u))?"ฝ่ายตรงข้ามไม่มี Avatar ที่ย้ายได้":!fieldRoom(p)?"Avatar Zone เต็ม":null,
  pre:async p=>{const v=await pickOwn(p,u=>costOf(u)>=3,"สิงสู่: เลือก Avatar Cost 3+ ที่จะเซ่นไหว้",{kind:"sacrifice",cancellable:true});return v?{v}:null;},
  run:async(p,i,c)=>{if(findUnit(c.v.uid))sacrifice(p,c.v);const t=await pickOwn(opp(p),u=>!cantSteal(u),"สิงสู่: เลือก Avatar ของตัวเองที่จะถูกสิง");XM["CC02-045"]._t=t&&t.uid;},
  stay:(p,r)=>{const f=findUnit(XM["CC02-045"]._t);if(!f){toHell(p,r);return;}f.u.mods.push({uid:r.uid,print:r.print});takeControl(p,f.u);log(`สิงสู่เพื่อสู่สม: ${nm(f.u)} ถูกสิง ย้ายมาอยู่กับ${PN(p)}`,xcls(p));render();},
  bot:p=>G.players[opp(p)].field.some(u=>keepValue(u,opp(p))>=3)};
XR["CC02-046"]={when:(p,ev)=>ev.kind==="fight"&&!!G.xfight,run:async p=>{const xf=G.xfight;if(!xf)return;const mine=[xf.a,xf.t].find(u=>u&&findUnit(u.uid)&&findUnit(u.uid).p===p),foe=[xf.a,xf.t].find(u=>u&&u!==mine);if(foe&&!foe.tapped&&findUnit(foe.uid))await xKill([foe.uid],"กาจอก");else log("กาจอก: คู่ต่อสู้ไม่ได้อยู่ในสภาพตื่น","sys");},bot:()=>true};
XR["CC02-047"]={when:(p,ev)=>ev.kind==="attack"&&ev.by!==p&&ev.target==="life"&&G.players[p].battleLoss===G.turnNo,run:async(p,i,ev)=>{ev.cancelled=true;log("เราจะตายแล้วท่านหยุดเถอะ: การโจมตีนี้ไม่ทำความเสียหาย LIFE",xcls(p));},bot:()=>true};
/* CC02-048 ปืนจักรวุทธ */
XMOD["CC02-048"]={atk:async(p,a)=>{a.buffs.push({v:4,src:"ปืนจักรวุทธ",fight:true});},kill:async(p,u,foe,fown,att,m)=>{if(!att||!once(m,"chakra"))return;u.tapped=false;log("ปืนจักรวุทธ: กลับมาตื่น",xcls(p));render();}};
ABILS.push({mod:"CC02-048",zone:"field",label:"สั่งใช้ ปืนจักรวุทธ: กลับขึ้นมือ ทำให้ตื่น",why:(p,u)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(G.players[p],"chakraB")?"ใช้ไปแล้วในเทิร์นนี้":null,
  run:async(p,u)=>{const m=u.mods.find(x=>x.print==="CC02-048");if(!m)return false;once(G.players[p],"chakraB");u.mods=u.mods.filter(x=>x!==m);G.players[p].hand.push({uid:m.uid,print:m.print});u.tapped=false;log("ปืนจักรวุทธ กลับขึ้นมือ",xcls(p));render();return true;},bot:()=>false});
/* CC02-049 ดินแดนแห่งความหลากหลาย (Land) */
XC["CC02-049"]={aura:(u,o,l)=>{const F=G.players[o].field;return F.length>=2&&new Set(F.map(x=>symOf(x))).size===F.length?1:0;}};
/* CC02-050 วิหารเจ้าสมุทร (Land, counts as บึงทมิฬ) */
ABILS.push({print:"CC02-050",zone:"land",label:"สั่งใช้ วิหารเจ้าสมุทร: ปลานอน สอดแนม 3",why:(p,l)=>!myMainX(p)?"ใช้ได้ใน Main Phase ของเรา":usedNow(l,"temple"+p)?"ใช้ไปแล้วในเทิร์นนี้":!G.players[p].field.some(u=>!u.tapped&&hasSym(u,"ปลา"))?"ต้องมี Avatar ปลา ที่ตื่นอยู่":null,
  run:async(p,l)=>{const t=await pickOwn(p,u=>!u.tapped&&hasSym(u,"ปลา"),"วิหารเจ้าสมุทร: เลือก Avatar ปลา ที่จะนอน",{kind:"tap",cancellable:true});if(!t)return false;once(l,"temple"+p);t.tapped=true;render();{const h0=G.players[p].hand.slice();await scoutX(p,3,{title:"วิหารเจ้าสมุทร",filter:i=>hasSym(i,"ปลา"),rest:"hell"});await swampDrawn(p,G.players[p].hand.filter(i=>!h0.includes(i)));}return true;},bot:()=>true});

/* ---- engine extensions for CC cards ---- */
{const _sf=summonFree;summonFree=async function(p,inst,from,opt){if(from==="deck"&&allUnits().some(u=>u.print==="CC02-018"&&!noAbil(u))){log("หุ่นพิฆาต 300%: อัญเชิญจาก Deck ไม่ได้","sys");return false;}return _sf(p,inst,from,opt);};}
{const _co=costOf;costOf=function(u){return Math.max(0,_co(u)+(u.ccCost||0));};}
{const _mp=magicProof;magicProof=function(u,byP){if(u.print==="CC02-029"&&!noAbil(u)){const f=findUnit(u.uid);if(f&&f.p!==byP)return true;}return _mp(u,byP);};}
{const _hs=hasSym;hasSym=function(i,s){if(i&&i.print==="CC01-020"&&findUnit(i.uid)&&!noAbil(i))return true;return _hs(i,s);};}
{const _mc=magicCheck;magicCheck=function(p,inst){const c=C(inst);if(c&&(c.subtype==="React"||c.subtype==="Normal")&&ccMorphineLock(p))return "มอร์ฟีน Overdose: ใช้ React / Normal Magic ไม่ได้";return _mc(p,inst);};}
{const _du=destroyUnits;destroyUnits=async function(uids,why){if(/^(แพ้การต่อสู้|เสมอ)$/.test(why||""))for(const id of uids){const f=findUnit(id);if(f)G.players[f.p].battleLoss=G.turnNo;}return _du(uids,why);};}
{const _xs=xSave;xSave=async function(f,why,how){if(f.u.ccBProof!=null&&f.u.ccBProof>=G.turnNo&&/^(แพ้การต่อสู้|เสมอ)$/.test(why||"")){log(`${nm(f.u)} ไม่ถูกทำลายจากการต่อสู้ (หมีเหลือง)`,"sys");return true;}return _xs(f,why,how);};}
{const _mill=mill;mill=async function(p,n,src){const r=await _mill(p,n,src);for(const q of [0,1])for(const u of G.players[q].field.slice())if(u.print==="CC02-014"&&!noAbil(u)&&once(u,"vulture")&&!G.over)await drawCards(q,1,"แร้งทึ้งศพ");return r;};}
{const _xsum=xSummoned;xSummoned=async function(p,u,info){await _xsum(p,u,info);for(const q of [0,1])for(const c of G.players[q].field.slice())if(c.print==="CC01-016"&&!noAbil(c)&&once(c,"nick")&&!G.over){if(takeControl(opp(q),c))log("แมวนิค ย้ายไปอยู่อีกฝ่าย","sys");render();}};}
