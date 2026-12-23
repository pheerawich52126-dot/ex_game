/**
 * ============================================================================
 * 06-realtime-net.js (ต้นฉบับ index.html บรรทัด 12260–13215)
 * ============================================================================
 * หน้าที่:
 *   ระบบเครือข่ายแบบ Real-time ผ่าน Public MQTT Broker (TC_NET) สำหรับฟีเจอร์สดข้ามอุปกรณ์
 *
 * หลักการทำงาน:
 *   - เชื่อมต่อ WebSocket MQTT (EMQX / HiveMQ ผ่าน Paho MQTT) เพื่อส่ง/รับ Event แบบ Pub/Sub
 *     โดยไม่ต้องพึ่ง Backend เพิ่มเติมในส่วน Broadcast:
 *     * นับจำนวนผู้เล่นออนไลน์แบบ Real-time (onlPresence, onlCountPaint)
 *     * จับคู่ด่วนข้ามอุปกรณ์ (tcStartQuickMatch / matchmaking pool)
 *     * แชทโลกแบบเรียลไทม์ (World Chat)
 *     * แชร์เด็คลิสต์สาธารณะ (TC_DECKS_KEY) และซิงค์ชื่อผู้สร้าง/ลบเด็ค (tcOwnerDeleteDeck)
 *     * ซิงค์รายการแอดมินและส่งของขวัญข้ามเครื่อง (PC <-> Mobile)
 *
 * สัญลักษณ์สำคัญ:
 *   TC_NET, onlCountPaint, onlPresence, tcStartQuickMatch, tcGetSharedDecks, tcOwnerDeleteDeck
 * ============================================================================
 */

/* ================= Real-time Zero-Config Network Engine (TC_NET) =================
   Works everywhere without backend setup:
   - Live real-time player count across all devices & browsers via EMQX / HiveMQ public MQTT
   - Real-time Quick Match (หาห้องทันที) matchmaking pool
   - Real-time Admin list sync across devices (PC <-> Mobile)
   - Real-time Admin gift deliveries
   - Real-time World Chat (แชทโลก) cross-device broadcasting
   - Real-time Published Deck List (เด็คลิสต์) sharing
*/
const TC_DECKS_KEY = "botcg_shared_decks_v2";
const TC_DELETED_DECKS_KEY = "botcg_deleted_decks_v1";
const TC_CHAT_KEY = "botcg_world_chat_v2";

function tcGetDeletedDecks(){
  try {
    return new Set(JSON.parse(localStorage.getItem(TC_DELETED_DECKS_KEY) || "[]"));
  } catch(e){
    return new Set();
  }
}

function tcAddDeletedDeck(id){
  if(!id) return;
  try {
    const s = tcGetDeletedDecks();
    s.add(String(id));
    localStorage.setItem(TC_DELETED_DECKS_KEY, JSON.stringify([...s].slice(-100)));
  } catch(e){}
}

function tcDeckItemSig(x){
  if(!x) return "";
  let mainArr = [];
  if(Array.isArray(x.main)){
    mainArr = x.main.map(([p, q]) => p + "x" + q);
  } else if(x.main && typeof x.main === "object"){
    mainArr = Object.entries(x.main).map(([p, q]) => p + "x" + q);
  }
  const lifeArr = Array.isArray(x.life) ? x.life.slice() : [];
  return JSON.stringify([mainArr.sort(), lifeArr.sort()]);
}

function tcGetDeckAuthorDisplay(x){
  if(!x) return "ผู้เล่น";
  const activeUser = typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "";
  const myKey = activeUser ? activeUser.toLowerCase() : "";
  const dUid = String(x.uid || "").toLowerCase();
  const dAuthId = String(x.authorId || "").toLowerCase();

  // If this deck belongs to current player
  if(myKey && (dUid === myKey || dAuthId === myKey)){
    if(typeof profName === "function"){
      const pn = profName();
      if(pn && pn !== "ผู้เล่น") return pn;
    }
    const p = typeof loadProf === "function" ? loadProf() : {};
    if(p && (p.displayName || p.name)) return p.displayName || p.name;
  }

  // Look up in registered accounts
  const accounts = typeof tcGetAllPlayerAccounts === "function" ? tcGetAllPlayerAccounts() : (typeof tcGetAccounts === "function" ? tcGetAccounts() : {});
  if(dAuthId && accounts[dAuthId]){
    const a = accounts[dAuthId];
    return a.displayName || a.name || x.author || "ผู้เล่น";
  }
  if(dUid && accounts[dUid]){
    const a = accounts[dUid];
    return a.displayName || a.name || x.author || "ผู้เล่น";
  }

  // If author string is in form "@username#tag" or "username#tag"
  const authClean = String(x.author || "").replace(/^@/, "").toLowerCase();
  if(accounts[authClean]){
    const a = accounts[authClean];
    return a.displayName || a.name || x.author || "ผู้เล่น";
  }

  // If author string is formatted like "Display Name(@username#tag)"
  const m = String(x.author || "").match(/^(.*?)\s*\(@/);
  if(m && m[1].trim()) return m[1].trim();

  return x.author || "ผู้เล่น";
}

function tcSyncSharedDecksAuthors(list){
  if(!Array.isArray(list)) return { list: [], changed: false };
  const accounts = typeof tcGetAllPlayerAccounts === "function" ? tcGetAllPlayerAccounts() : (typeof tcGetAccounts === "function" ? tcGetAccounts() : {});
  const activeUser = typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "";
  const myKey = activeUser ? activeUser.toLowerCase() : "";
  const myDisplayName = typeof profName === "function" ? profName() : "";

  let changed = false;
  for(const d of list){
    if(!d) continue;
    const dUid = String(d.uid || "").toLowerCase();
    const dAuthId = String(d.authorId || "").toLowerCase();

    if(myKey && (dUid === myKey || dAuthId === myKey) && myDisplayName && myDisplayName !== "ผู้เล่น"){
      if(d.author !== myDisplayName){
        d.author = myDisplayName;
        d.authorId = myKey;
        changed = true;
      }
    } else if(dAuthId && accounts[dAuthId]){
      const acc = accounts[dAuthId];
      const targetName = acc.displayName || acc.name;
      if(targetName && d.author !== targetName){
        d.author = targetName;
        changed = true;
      }
    } else if(dUid && accounts[dUid]){
      const acc = accounts[dUid];
      const targetName = acc.displayName || acc.name;
      if(targetName && d.author !== targetName){
        d.author = targetName;
        d.authorId = dUid;
        changed = true;
      }
    } else {
      const authClean = String(d.author || "").replace(/^@/, "").toLowerCase();
      if(accounts[authClean]){
        const acc = accounts[authClean];
        const targetName = acc.displayName || acc.name;
        if(targetName && d.author !== targetName){
          d.author = targetName;
          d.authorId = authClean;
          changed = true;
        }
      }
    }
  }
  return { list, changed };
}

function tcGetSharedDecks(){
  let list = [];
  try {
    const d = JSON.parse(localStorage.getItem(TC_DECKS_KEY) || "[]");
    if(Array.isArray(d)) list = d;
  }catch(e){}
  if(!list.length){
    try {
      const fb = JSON.parse(localStorage.getItem("mock-fb") || "{}");
      if(fb.decks) list = Object.entries(fb.decks).map(([id, x]) => Object.assign({ id }, x));
    }catch(e){}
  }
  const deleted = tcGetDeletedDecks();
  if(deleted.size > 0){
    list = list.filter(x => x && !deleted.has(String(x.id)));
  }
  const res = tcSyncSharedDecksAuthors(list);
  if(res.changed){
    tcSaveSharedDecks(res.list);
  }
  return res.list;
}

function tcSaveSharedDecks(list){
  try {
    const deleted = tcGetDeletedDecks();
    const cleanList = (list || []).filter(x => x && x.id && !deleted.has(String(x.id)));
    localStorage.setItem(TC_DECKS_KEY, JSON.stringify(cleanList.slice(0, 100)));
    let fb = {};
    try { fb = JSON.parse(localStorage.getItem("mock-fb") || "{}"); }catch(e){}
    fb.decks = {};
    for(const d of cleanList){
      if(d && d.id) fb.decks[d.id] = d;
    }
    localStorage.setItem("mock-fb", JSON.stringify(fb));
  }catch(e){}
}

function tcIsDeckStillShared(d){
  if(!d) return false;
  const sig = typeof shSig === "function" ? shSig(d) : "";
  const shared = tcGetSharedDecks();
  const deleted = tcGetDeletedDecks();
  if(d.pubDeckId && deleted.has(String(d.pubDeckId))) return false;

  const activeUser = typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "";
  const myKey = activeUser ? activeUser.toLowerCase() : "";

  // 1. By ID
  if(d.pubDeckId){
    const foundById = shared.find(x => x && String(x.id) === String(d.pubDeckId));
    if(foundById) return true;
  }

  // 2. By signature & author
  return shared.some(x => {
    if(!x || deleted.has(String(x.id))) return false;
    const xUid = String(x.uid || "").toLowerCase();
    const xAuthId = String(x.authorId || "").toLowerCase();
    const isMine = myKey && (xUid === myKey || xAuthId === myKey);
    if(isMine && tcDeckItemSig(x) === sig) return true;
    return false;
  });
}

async function tcOwnerDeleteDeck(deckId){
  if(typeof tcIsOwner === "function" && !tcIsOwner()){
    if(typeof zwToast === "function") zwToast("⚠️ เฉพาะ Owner เท่านั้นที่มีสิทธิ์ลบเด็ค");
    return;
  }
  const allShared = tcGetSharedDecks();
  const deck = (typeof shFind === "function" ? shFind(deckId) : null) || allShared.find(x => x && String(x.id) === String(deckId));
  const deckName = deck ? (deck.name || "เด็ค") : "เด็ค";
  const authorName = deck ? tcGetDeckAuthorDisplay(deck) : "ผู้เล่น";
  const dSig = deck ? (deck.sig || tcDeckItemSig(deck)) : "";
  const dUid = deck ? (deck.uid || deck.authorId || "") : "";

  const ok = await modalAsk(
    "🗑️ ลบเด็คออกจาก Decklist",
    `<p>คุณต้องการลบเด็ค <b>${esc(deckName)}</b> (โดย ${esc(authorName)}) ออกจาก Decklist หรือไม่?</p>
     <p class="sh-warn">⚠️ การลบนี้จะมีผลทันที และผู้สร้างเด็คนี้จะสามารถกดเผยแพร่ใหม่ได้ทันที</p>`,
    [["ยกเลิก", false], ["ลบเด็ค", true, "primary"]]
  );
  if(!ok) return;

  // 1. Add to deleted tracking
  tcAddDeletedDeck(deckId);

  // 2. Remove from shared decks
  const filtered = allShared.filter(x => x && String(x.id) !== String(deckId));
  tcSaveSharedDecks(filtered);
  if(typeof SH !== "undefined"){
    if(Array.isArray(SH.list)) SH.list = SH.list.filter(x => x && String(x.id) !== String(deckId));
    if(Array.isArray(SH.newList)) SH.newList = SH.newList.filter(x => x && String(x.id) !== String(deckId));
    SH.at = Date.now();
  }

  // 3. Delete from Firebase / server API if connected
  try {
    const api = await shA();
    if(api && typeof api.delete === "function"){
      await api.delete(deckId);
    }
  } catch(e){}

  // 4. Clear pubSig on customDecks if this was author's own deck
  try {
    const myDecks = (typeof customDecks === "function") ? customDecks() : [];
    let myDeckChanged = false;
    for(const cd of myDecks){
      if(!cd) continue;
      if(String(cd.pubDeckId) === String(deckId) || (dSig && tcDeckItemSig(cd) === dSig)){
        delete cd.pubSig;
        delete cd.pubDeckId;
        myDeckChanged = true;
      }
    }
    if(myDeckChanged && typeof saveCustomDecks === "function") saveCustomDecks(myDecks);
  } catch(e){}

  // 5. Broadcast deletion over TC_NET to all players
  if(typeof TC_NET !== "undefined" && TC_NET.publish){
    TC_NET.publish(TC_NET.topicDecks, {
      type: "delete_deck",
      id: deckId,
      sig: dSig,
      uid: dUid,
      name: deckName
    }, true);
  }

  if(typeof zwToast === "function") zwToast(`🗑️ ลบเด็ค "${deckName}" เรียบร้อยแล้ว`);
  if(typeof PG !== "undefined" && PG.kind === "decklist" && typeof renderPage === "function"){
    renderPage();
  }
}

function tcGetLocalChats(){
  try {
    const c = JSON.parse(localStorage.getItem(TC_CHAT_KEY) || "[]");
    if(Array.isArray(c) && c.length > 0) return c;
  }catch(e){}
  try {
    const fb = JSON.parse(localStorage.getItem("mock-fb") || "{}");
    if(Array.isArray(fb.chat)) return fb.chat;
  }catch(e){}
  return [];
}

function tcSaveLocalChats(list){
  try {
    localStorage.setItem(TC_CHAT_KEY, JSON.stringify(list.slice(-100)));
    let fb = {};
    try { fb = JSON.parse(localStorage.getItem("mock-fb") || "{}"); }catch(e){}
    fb.chat = list.slice(-100);
    localStorage.setItem("mock-fb", JSON.stringify(fb));
  }catch(e){}
}

const TC_NET = {
  client: null,
  connected: false,
  onlineUsers: new Map(),
  bc: null,
  myId: "",
  matchQueue: null,
  roomListeners: new Map(),
  topicPresence: "botcg/v2/presence",
  topicMatch: "botcg/v2/match",
  topicGifts: "botcg/v2/gifts",
  topicAdmins: "botcg/v2/admins",
  topicEconomy: "botcg/v2/economy",
  topicAccounts: "botcg/v2/accounts",
  topicChat: "botcg/v2/chat",
  topicDecks: "botcg/v2/decks",

  init(){
    if(this.client) return;
    try{
      this.bc = new BroadcastChannel("botcg-realtime");
      this.bc.onmessage = e => {
        if(e.data) TC_NET.handleMessage(e.data.topic, JSON.stringify(e.data.payload));
      };
    }catch(e){}

    const clientId = "tc_" + Math.random().toString(36).substring(2, 10);
    this.myId = clientId;
    if(typeof Paho === "undefined" || !Paho.MQTT){
      setTimeout(()=>TC_NET.init(), 1000);
      return;
    }
    try{
      this.client = new Paho.MQTT.Client("broker.emqx.io", Number(8084), "/mqtt", clientId);
      this.client.onConnectionLost = resp => {
        this.connected = false;
        setTimeout(()=>TC_NET.connect(), 5000);
      };
      this.client.onMessageArrived = msg => {
        TC_NET.handleMessage(msg.destinationName, msg.payloadString);
      };
      this.connect();
    }catch(e){
      console.warn("TC_NET init err:", e);
    }
  },

  connect(){
    if(!this.client || this.connected) return;
    try{
      this.client.connect({
        useSSL: true,
        timeout: 8,
        keepAliveInterval: 30,
        cleanSession: true,
        onSuccess: ()=>{
          TC_NET.connected = true;
          try{
            TC_NET.client.subscribe(TC_NET.topicPresence);
            TC_NET.client.subscribe(TC_NET.topicMatch);
            TC_NET.client.subscribe(TC_NET.topicGifts);
            TC_NET.client.subscribe(TC_NET.topicAdmins);
            TC_NET.client.subscribe(TC_NET.topicEconomy);
            TC_NET.client.subscribe(TC_NET.topicAccounts);
            TC_NET.client.subscribe(TC_NET.topicChat);
            TC_NET.client.subscribe(TC_NET.topicDecks);
            if(TC_NET.roomListeners){
              for(const code of TC_NET.roomListeners.keys()){
                try{ TC_NET.client.subscribe("botcg/v2/room/" + code); }catch(e){}
              }
            }
            TC_NET.sendPresence();
            TC_NET.publish(TC_NET.topicChat, { type: "req_chat" });
            TC_NET.publish(TC_NET.topicDecks, { type: "req_decks" });
            if(tcIsOwner()){
              TC_NET.publish(TC_NET.topicAdmins, tcGetAdminList(), true);
              TC_NET.publish(TC_NET.topicEconomy, { active: true }, true);
              TC_NET.publish(TC_NET.topicGifts, { type: "sync_all", gifts: tcGetGifts() }, true);
              TC_NET.publish(TC_NET.topicAccounts, { type: "sync_users", list: tcGetKnownUsers() }, true);
              TC_NET.publish(TC_NET.topicAccounts, { type: "request_users" });
            }
          }catch(e){}
        },
        onFailure: (err)=>{
          TC_NET.connected = false;
          setTimeout(()=>{
            try{
              if(!TC_NET.connected){
                TC_NET.client = new Paho.MQTT.Client("broker.hivemq.com", Number(8884), "/mqtt", TC_NET.myId);
                TC_NET.client.onConnectionLost = ()=>setTimeout(()=>TC_NET.connect(), 5000);
                TC_NET.client.onMessageArrived = m => TC_NET.handleMessage(m.destinationName, m.payloadString);
                TC_NET.connect();
              }
            }catch(x){}
          }, 6000);
        }
      });
    }catch(e){}
  },

  subscribe(topic){
    if(!this.connected || !this.client) return;
    try{ this.client.subscribe(topic); }catch(e){}
  },

  unsubscribe(topic){
    if(!this.connected || !this.client) return;
    try{ this.client.unsubscribe(topic); }catch(e){}
  },

  publish(topic, payloadObj, retained){
    const str = typeof payloadObj === "string" ? payloadObj : JSON.stringify(payloadObj);
    if(this.bc){
      try{ this.bc.postMessage({ topic, payload: payloadObj }); }catch(e){}
    }
    if(!this.connected || !this.client) return;
    try{
      const msg = new Paho.MQTT.Message(str);
      msg.destinationName = topic;
      if(retained){
        msg.retained = true;
        msg.qos = 1;
      }
      this.client.send(msg);
    }catch(e){}
  },

  sendPresence(){
    const active = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "");
    if(!active) return;
    const p = (typeof loadProf === "function") ? (loadProf()||{}) : {};
    let myTag = active;

    // Auto-fix if user is owner:
    if(myTag.toLowerCase() === "keeheexd123" || (typeof tcIsGhostOwner === "function" && tcIsGhostOwner(myTag)) || (p.username && p.username.toLowerCase() === "keeheexd123")){
      myTag = "Keeheexd123#7575";
      tcSetActiveUser("Keeheexd123#7575");
      p.username = "Keeheexd123";
      p.tag = "7575";
      saveProf(p);
    }

    const myLow = myTag.toLowerCase();
    let isDel = false;
    try {
      const del = JSON.parse(localStorage.getItem("botcg_deleted_accounts") || "[]");
      if(del.some(x => String(x).toLowerCase() === myLow)) isDel = true;
    }catch(e){}
    if((typeof tcIsGhostOwner === "function" && tcIsGhostOwner(myLow)) || isDel){
      tcSignOut();
      return;
    }
    const c = (typeof loadColl === "function") ? loadColl() : { coins: 1000 };
    const s = (typeof loadStats === "function") ? loadStats() : { level: 1, xp: 0 };
    const myUname = p.username || myTag.split("#")[0] || "Player";
    const myDisp = p.displayName || p.name || myUname;
    const myTagNum = p.tag || myTag.split("#")[1] || (myUname.toLowerCase()==="keeheexd123"?"7575":"1000");
    this.publish(this.topicPresence, {
      uid: myTag,
      username: myUname,
      displayName: myDisp,
      tag: myTagNum,
      t: Date.now(),
      coins: c.coins || 0,
      level: s.level || 1,
      xp: s.xp || 0
    });
    this.onlineUsers.set(myTag, Date.now());
    if(typeof tcUpdateAccountLastSeen === "function"){
      tcUpdateAccountLastSeen(myTag, Date.now(), c.coins, s.level, s.xp, myDisp, myUname);
    }
    if(myTag && myTag.includes("#")){
      if(typeof tcSaveKnownUser === "function") tcSaveKnownUser(myTag);
    }
    this.updateOnlineBadge();
  },

  getOnlineCount(){
    const now = Date.now();
    for(const [k, v] of this.onlineUsers.entries()){
      if(now - v > 80000 || (typeof tcIsGhostOwner === "function" && tcIsGhostOwner(k))) this.onlineUsers.delete(k);
    }
    return Math.max(1, this.onlineUsers.size);
  },

  updateOnlineBadge(){
    const b = document.getElementById("hmOnl");
    if(b) b.textContent = this.getOnlineCount().toLocaleString("th-TH");
  },

  handleMessage(topic, payloadStr){
    let data = null;
    try{ data = JSON.parse(payloadStr); }catch(e){ return; }
    if(!data) return;

    if(topic.startsWith("botcg/v2/room/")){
      const code = topic.replace("botcg/v2/room/", "");
      if(this.roomListeners && this.roomListeners.has(code)){
        try{ this.roomListeners.get(code)(data); }catch(e){}
      }
      return;
    }

    if(topic === this.topicPresence){
      if(data.uid){
        const uidLow = String(data.uid).toLowerCase();
        let isDel = false;
        try {
          const del = JSON.parse(localStorage.getItem("botcg_deleted_accounts") || "[]");
          if(del.some(x => String(x).toLowerCase() === uidLow)) isDel = true;
        }catch(e){}
        if((typeof tcIsGhostOwner === "function" && (tcIsGhostOwner(uidLow) || tcIsGhostOwner(data.username + "#" + data.tag))) || isDel){
          this.onlineUsers.delete(data.uid);
          this.onlineUsers.delete(uidLow);
          this.updateOnlineBadge();
          return;
        }
        this.onlineUsers.set(data.uid, Date.now());
        if(typeof tcSaveKnownUser === "function" && data.uid.includes("#")) tcSaveKnownUser(data.uid);
        if(typeof tcUpdateAccountLastSeen === "function"){
          tcUpdateAccountLastSeen(data.uid, data.t || Date.now(), data.coins, data.level, data.xp, data.displayName, data.username);
        }
        this.updateOnlineBadge();
        if(typeof tcRefreshPlayerPanelIfNeeded === "function") tcRefreshPlayerPanelIfNeeded();
      }
    } else if(topic === this.topicEconomy){
      if(data && data.reset){
        tcResetAllEconomy();
        const homeEl = document.getElementById("home");
        if(homeEl && !homeEl.hidden && typeof showHome === "function") showHome();
      }
    } else if(topic === this.topicAdmins){
      if(Array.isArray(data) && data.some(x => tcIsOwner(x))){
        tcSaveAdminList(data);
        tcSyncPermissions();
      }
    } else if(topic === this.topicAccounts){
      if(data && data.type === "register" && data.user){
        if(typeof tcSaveKnownUser === "function") tcSaveKnownUser(data.user);
        if(typeof tcUpsertAccount === "function") tcUpsertAccount(data);
      } else if(data && data.type === "sync_users" && Array.isArray(data.list)){
        if(typeof tcSaveKnownUser === "function"){
          for(const u of data.list) tcSaveKnownUser(u);
        }
      } else if(data && data.type === "sync_accounts" && data.accounts && typeof data.accounts === "object"){
        if(typeof tcSaveAccounts === "function"){
          const localAccs = tcGetAccounts();
          const merged = Object.assign({}, localAccs, data.accounts);
          tcSaveAccounts(merged);
        }
      } else if(data && data.type === "announce_user" && data.user){
        if(typeof tcSaveKnownUser === "function") tcSaveKnownUser(data.user);
        if(typeof tcUpsertAccount === "function") tcUpsertAccount(data);
      } else if(data && data.type === "request_users"){
        const myTag = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || ((loadProf()||{}).name || "");
        if(myTag && myTag.includes("#")){
          const p = (typeof loadProf === "function") ? (loadProf()||{}) : {};
          const c = (typeof loadColl === "function") ? loadColl() : { coins: 1000 };
          const s = (typeof loadStats === "function") ? loadStats() : { level: 1, xp: 0 };
          this.publish(this.topicAccounts, {
            type: "announce_user",
            user: myTag,
            full: myTag,
            username: p.username || myTag.split("#")[0],
            displayName: p.displayName || p.name || myTag.split("#")[0],
            name: p.displayName || p.name || myTag.split("#")[0],
            tag: p.tag || myTag.split("#")[1],
            coins: c.coins || 0,
            level: s.level || 1,
            xp: s.xp || 0,
            lastSeen: Date.now()
          });
        }
      } else if(data && data.type === "update_display_name" && data.user && data.displayName){
        const accounts = tcGetAccounts();
        const k = data.user.toLowerCase();
        if(accounts[k]){
          accounts[k].displayName = data.displayName;
          accounts[k].name = data.displayName;
          tcSaveAccounts(accounts);
        }
        try {
          const shared = tcGetSharedDecks();
          let ch = false;
          for(const d of shared){
            if(d && (d.uid === data.user || (d.authorId && d.authorId.toLowerCase() === k))){
              d.author = data.displayName;
              ch = true;
            }
          }
          if(ch) tcSaveSharedDecks(shared);
        } catch(e){}
        if(typeof tcRefreshPlayerPanelIfNeeded === "function") tcRefreshPlayerPanelIfNeeded();
      } else if(data && data.type === "rename_user" && data.oldUser && data.newUser){
        if(typeof tcRenamePlayer === "function"){
          tcRenamePlayer(data.oldUser, data.newUser, true);
        }
      } else if(data && data.type === "admin_modify_player" && data.target){
        const myTag = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "") || ((loadProf()||{}).username || "");
        if(myTag.toLowerCase() === data.target.toLowerCase()){
          const c = loadColl();
          if(typeof data.coins === "number") c.coins = data.coins;
          saveColl(c);
          const s = loadStats();
          if(typeof data.level === "number") s.level = data.level;
          if(typeof data.xp === "number") s.xp = data.xp;
          saveStats(s);
          const homeEl = document.getElementById("home");
          if(homeEl && !homeEl.hidden && typeof showHome === "function") showHome();
          if(typeof zwToast === "function"){
            zwToast(`👑 เจ้าของระบบปรับเปลี่ยนข้อมูลของคุณ: 💰 ${(data.coins||0).toLocaleString('th-TH')} Coins | ⭐ Lv.${data.level||1} (${(data.xp||0).toLocaleString('th-TH')} XP)`);
          }
        }
        if(typeof tcUpsertAccount === "function"){
          tcUpsertAccount({ full: data.target, coins: data.coins, level: data.level, xp: data.xp, lastSeen: Date.now() });
        }
        if(typeof tcRefreshPlayerPanelIfNeeded === "function") tcRefreshPlayerPanelIfNeeded();
      } else if(data && (data.type === "admin_delete_account" || data.type === "force_logout") && data.target){
        const k = data.target.toLowerCase();
        const accounts = tcGetAccounts();
        if(data.type === "admin_delete_account"){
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
          try {
            let deleted = JSON.parse(localStorage.getItem("botcg_deleted_accounts") || "[]");
            if(!deleted.some(x => x.toLowerCase() === k)) deleted.push(data.target);
            localStorage.setItem("botcg_deleted_accounts", JSON.stringify(deleted));
          }catch(e){}
        }
        if(typeof TC_NET !== "undefined" && TC_NET.onlineUsers){
          TC_NET.onlineUsers.delete(data.target);
          if(typeof TC_NET.updateOnlineBadge === "function") TC_NET.updateOnlineBadge();
        }
        const activeUser = (typeof tcGetActiveUser === "function" ? tcGetActiveUser() : "");
        if(activeUser && activeUser.toLowerCase() === k){
          tcSetActiveUser(null);
          localStorage.removeItem("botcg-coll");
          localStorage.removeItem("botcg-stats");
          localStorage.removeItem("botcg-profile");
          alert(data.reason || (data.type === "admin_delete_account" ? "❌ บัญชีของคุณถูกลบออกจากระบบโดยเจ้าของระบบ (Owner) แล้ว คุณจะไม่สามารถเข้าใช้งานบัญชีนี้ได้อีก" : "⚠️ คุณถูกบังคับให้ออกจากระบบโดยเจ้าของระบบ (Owner)"));
          location.reload();
        }
        if(typeof tcRefreshPlayerPanelIfNeeded === "function") tcRefreshPlayerPanelIfNeeded();
      } else if(data && data.type === "update_password" && data.user && data.newPass){
        const k = data.user.toLowerCase();
        const accounts = tcGetAccounts();
        if(accounts[k]){
          accounts[k].pass = data.newPass;
          tcSaveAccounts(accounts);
        }
      }
    } else if(topic === this.topicGifts){
      let gifts = tcGetGifts();
      if(data && data.type === "sync_all" && Array.isArray(data.gifts)){
        const map = new Map();
        for(const g of data.gifts){
          if(g && g.code) map.set(g.code.toUpperCase(), g);
        }
        for(const g of gifts){
          if(g && g.code && !map.has(g.code.toUpperCase())) map.set(g.code.toUpperCase(), g);
        }
        gifts = Array.from(map.values());
        tcSaveGifts(gifts);
      } else if(data && data.type === "delete"){
        const code = String(data.code || "").toUpperCase();
        gifts = gifts.filter(x => (x.code || "").toUpperCase() !== code);
        tcSaveGifts(gifts);
      } else if(data && data.type === "claim"){
        const code = String(data.code || "").toUpperCase();
        const g = gifts.find(x => (x.code || "").toUpperCase() === code);
        if(g){
          if(Array.isArray(data.claimedBy)) g.claimedBy = data.claimedBy;
          if(Array.isArray(data.claimedList)) g.claimedList = data.claimedList;
          else if(data.claim){
            g.claimedList = g.claimedList || [];
            if(!g.claimedList.some(x => (typeof x === "object" ? x.user : x) === data.claim.user)){
              g.claimedList.push(data.claim);
            }
          }
          tcSaveGifts(gifts);
        }
      } else if(data && data.type === "add" && data.gift){
        const gCode = (data.gift.code || "").toUpperCase();
        if(!gifts.some(g => (g.code || "").toUpperCase() === gCode)){
          gifts.unshift(data.gift);
          tcSaveGifts(gifts);
        }
      } else if(data && data.code){
        if(!gifts.some(g => (g.code || "").toUpperCase() === String(data.code).toUpperCase())){
          gifts.unshift(data);
          tcSaveGifts(gifts);
        }
      }
      if(typeof tcRefreshGiftInspectIfNeeded === "function") tcRefreshGiftInspectIfNeeded();
    } else if(topic === this.topicChat){
      if(data && data.type === "msg" && data.msg){
        const list = tcGetLocalChats();
        if(!list.some(x => x.id === data.msg.id)){
          list.push(data.msg);
          tcSaveLocalChats(list);
          if(typeof WC !== "undefined"){
            WC.list = list.slice(-50);
            if(typeof wcPaint === "function" && WC.open) wcPaint(true);
          }
        }
      } else if(data && data.type === "sync_chat" && Array.isArray(data.list)){
        const list = tcGetLocalChats();
        const map = new Map();
        for(const m of list) if(m && m.id) map.set(m.id, m);
        for(const m of data.list) if(m && m.id) map.set(m.id, m);
        const merged = Array.from(map.values()).sort((a,b) => (a.t||0) - (b.t||0)).slice(-100);
        tcSaveLocalChats(merged);
        if(typeof WC !== "undefined"){
          WC.list = merged.slice(-50);
          if(typeof wcPaint === "function" && WC.open) wcPaint(true);
        }
      } else if(data && data.type === "req_chat"){
        const list = tcGetLocalChats();
        if(list.length > 0){
          this.publish(this.topicChat, { type: "sync_chat", list: list.slice(-40) });
        }
      }
    } else if(topic === this.topicDecks){
      if(data && data.type === "publish_deck" && data.deck){
        const list = tcGetSharedDecks();
        const dId = data.deck.id;
        const idx = list.findIndex(x => x.id === dId);
        if(idx >= 0) list[idx] = data.deck;
        else list.unshift(data.deck);
        tcSaveSharedDecks(list);
        if(typeof SH !== "undefined"){
          SH.list = list;
          SH.at = Date.now();
          if(typeof PG !== "undefined" && PG.kind === "decklist" && typeof renderPage === "function"){
            renderPage();
          }
        }
      } else if(data && data.type === "like_deck" && data.id){
        const list = tcGetSharedDecks();
        const d = list.find(x => x.id === data.id);
        if(d){
          d.likes = Math.max(0, (d.likes || 0) + (data.on ? 1 : -1));
          tcSaveSharedDecks(list);
          if(typeof SH !== "undefined"){
            SH.list = list;
            if(typeof PG !== "undefined" && PG.kind === "decklist" && typeof renderPage === "function"){
              renderPage();
            }
          }
        }
      } else if(data && data.type === "delete_deck" && data.id){
        if(typeof tcAddDeletedDeck === "function") tcAddDeletedDeck(data.id);
        const list = tcGetSharedDecks().filter(x => x && String(x.id) !== String(data.id));
        tcSaveSharedDecks(list);
        if(typeof SH !== "undefined"){
          if(Array.isArray(SH.list)) SH.list = SH.list.filter(x => x && String(x.id) !== String(data.id));
          if(Array.isArray(SH.newList)) SH.newList = SH.newList.filter(x => x && String(x.id) !== String(data.id));
          SH.at = Date.now();
        }
        try {
          const myDecks = (typeof customDecks === "function") ? customDecks() : [];
          let myDeckChanged = false;
          for(const cd of myDecks){
            if(!cd) continue;
            if(String(cd.pubDeckId) === String(data.id) || (data.sig && typeof tcDeckItemSig === "function" && tcDeckItemSig(cd) === data.sig)){
              delete cd.pubSig;
              delete cd.pubDeckId;
              myDeckChanged = true;
            }
          }
          if(myDeckChanged && typeof saveCustomDecks === "function") saveCustomDecks(myDecks);
        } catch(e){}

        if(typeof PG !== "undefined" && (PG.kind === "decklist" || PG.kind === "mydeck") && typeof renderPage === "function"){
          renderPage();
        }
      } else if(data && data.type === "update_author" && data.uid && data.displayName){
        const list = tcGetSharedDecks();
        let ch = false;
        const uKey = String(data.uid).toLowerCase();
        for(const d of list){
          if(!d) continue;
          const dUid = String(d.uid || "").toLowerCase();
          const dAuthId = String(d.authorId || "").toLowerCase();
          if(dUid === uKey || dAuthId === uKey || d.uid === data.user){
            d.author = data.displayName;
            ch = true;
          }
        }
        if(ch){
          tcSaveSharedDecks(list);
          if(typeof SH !== "undefined"){
            SH.list = list;
            if(typeof PG !== "undefined" && PG.kind === "decklist" && typeof renderPage === "function"){
              renderPage();
            }
          }
        }
      } else if(data && data.type === "req_decks"){
        const list = tcGetSharedDecks();
        if(list.length > 0){
          this.publish(this.topicDecks, { type: "sync_decks", decks: list.slice(0, 50) });
        }
      } else if(data && data.type === "sync_decks" && Array.isArray(data.decks)){
        const list = tcGetSharedDecks();
        const deleted = (typeof tcGetDeletedDecks === "function") ? tcGetDeletedDecks() : new Set();
        const map = new Map();
        for(const d of list) if(d && d.id && !deleted.has(String(d.id))) map.set(d.id, d);
        for(const d of data.decks) if(d && d.id && !deleted.has(String(d.id))) {
          if(!map.has(d.id)) map.set(d.id, d);
          else {
            const ex = map.get(d.id);
            if((d.likes || 0) > (ex.likes || 0)) ex.likes = d.likes;
          }
        }
        const merged = Array.from(map.values()).sort((a,b) => (b.likes||0) - (a.likes||0) || (b.t||0) - (a.t||0));
        tcSaveSharedDecks(merged);
        if(typeof SH !== "undefined"){
          SH.list = merged;
          SH.at = Date.now();
          if(typeof PG !== "undefined" && PG.kind === "decklist" && typeof renderPage === "function"){
            renderPage();
          }
        }
      }
    } else if(topic === this.topicMatch){
      this.handleMatchEvent(data);
    }
  },

  handleMatchEvent(m){
    if(!this.matchQueue || !this.matchQueue.on || NET.inGame) return;
    const myTag = (typeof loadProf === "function" ? (loadProf()||{}).name : "") || tcGetActiveUser() || "";
    if(m.type === "find" && m.uid !== myTag && Date.now() - m.t < 30000){
      if(this.matchQueue.role === "seeking" || this.matchQueue.role === "hosting"){
        const shouldJoin = (myTag > m.uid) || (this.matchQueue.role === "seeking" && this.matchQueue.t0 > m.t);
        if(shouldJoin && this.matchQueue.role !== "joining"){
          this.matchQueue.role = "joining";
          this.matchQueue.code = m.code;
          if(NET.tr){ try{ NET.tr.close(); }catch(e){} NET.tr = null; }
          this.publish(this.topicMatch, { type: "accept", hostUid: m.uid, guestUid: myTag, code: m.code });
          const myDeck = this.matchQueue.deck;
          MQ.found = { role: "guest", name: m.name || "" };
          if(typeof mqBarPaint === "function") mqBarPaint();
          setTimeout(async ()=>{
            await netJoin(m.code);
            NET.match = true;
            if(myDeck) netSetDeck(myDeck.id);
            netSetReady(true);
          }, 300);
        }
      }
    } else if(m.type === "accept" && m.hostUid === myTag && (this.matchQueue.role === "hosting" || this.matchQueue.role === "seeking")){
      this.matchQueue.role = "matched";
      MQ.found = { role: "host", name: m.guestUid || "" };
      if(typeof mqBarPaint === "function") mqBarPaint();
    }
  }
};

function onlCountHTML(){
  const n = (typeof TC_NET !== "undefined" && TC_NET.getOnlineCount) ? TC_NET.getOnlineCount() : 1;
  return `<div class="hm-onl" role="status" aria-live="polite"><i class="hm-onl-dot" aria-hidden="true"></i><b id="hmOnl">${n.toLocaleString("th-TH")}</b><small>คนออนไลน์ตอนนี้</small></div>`;
}

function onlCountPaint(){
  const b = document.getElementById("hmOnl");
  if(!b) return;
  const n = (typeof TC_NET !== "undefined" && TC_NET.getOnlineCount) ? TC_NET.getOnlineCount() : 1;
  b.textContent = n.toLocaleString("th-TH");
}

async function onlPresence(){
  if(typeof TC_NET !== "undefined" && TC_NET.sendPresence){
    TC_NET.sendPresence();
  }
}
setInterval(onlPresence, 25000);
document.addEventListener("visibilitychange", ()=>{ if(!document.hidden) onlPresence(); });
{const _sh = showHome; showHome = function(){ const r = _sh.apply(this, arguments); onlPresence(); return r; };}

async function tcStartQuickMatch(deck){
  if(typeof netAvail === "function" && !netAvail()) return;
  netReset();
  const myTag = (typeof loadProf === "function" ? (loadProf()||{}).name : "") || tcGetActiveUser() || "Player#1000";
  const myName = typeof netName === "function" ? netName() : myTag;
  const roomCode = String(Math.floor(100000 + Math.random() * 900000));

  TC_NET.matchQueue = {
    on: true,
    deck: deck,
    code: roomCode,
    role: "hosting",
    t0: Date.now()
  };

  NET.code = roomCode;
  NET.role = "host";
  NET.match = true;
  NET.room = { me: { name: myName, ava: (typeof netAva === "function" ? netAva() : 1), deckId: deck.id, ready: true }, peer: null, err: "" };
  
  try {
    const tr = await netTransport(roomCode);
    if(await tr.open(true)){
      NET.tr = tr;
      NET.me = tr.me;
      tr.onMsg(netRecv);
      try { tr.onState(netApplyState); } catch(e){}
    }
  } catch(e){
    console.warn("Match host tr err:", e);
  }

  MQ.bar = true;
  MQ.on = true;
  MQ.t0 = Date.now();
  MQ.deck = deck;
  MQ.msg = "";
  MQ.found = null;
  if(typeof showHome === "function") showHome();
  if(typeof mqBarPaint === "function") mqBarPaint();

  const sendFind = () => {
    if(!TC_NET.matchQueue || !TC_NET.matchQueue.on || NET.inGame || (NET.room && NET.room.peer)) return;
    TC_NET.publish(TC_NET.topicMatch, {
      type: "find",
      uid: myTag,
      name: myName,
      deckId: deck.id,
      code: roomCode,
      t: Date.now()
    });
  };

  sendFind();
  const findLoop = setInterval(()=>{
    if(!TC_NET.matchQueue || !TC_NET.matchQueue.on || NET.inGame || (NET.room && NET.room.peer)){
      clearInterval(findLoop);
      return;
    }
    TC_NET.matchQueue.role = "seeking";
    sendFind();
  }, 3000);

  setTimeout(()=>{
    if(TC_NET.matchQueue && TC_NET.matchQueue.on && !NET.inGame && !(NET.room && NET.room.peer)){
      clearInterval(findLoop);
      if(typeof mqBot === "function") mqBot();
    }
  }, 300000);
}
mqStart = tcStartQuickMatch;
