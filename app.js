function correctList(q){
  const k = q.id && cache.keys ? cache.keys[q.id] : null;
  if(k && k.length) return k;
  if(Array.isArray(q.corrects) && q.corrects.length) return q.corrects;
  return Number.isInteger(q.correct) ? [q.correct] : [];
}
function hasKeys(q){ return correctList(q).length > 0; }
function isMultiQ(q){ return q.multi === true || correctList(q).length > 1; }
function isCorrectChoice(q, i){ return correctList(q).includes(i); }
function correctText(q){ return correctList(q).map(i => LETTERS[i] + ") " + q.options[i]).join(" · "); }
function answerPicks(ans){
  const c = toIdxList(ans && ans.choices);
  return c.length ? c : (ans && Number.isInteger(ans.choice) ? [ans.choice] : []);
}
function isAnswerCorrect(q, ans){
  const sel = answerPicks(ans), cor = correctList(q).slice().sort((a, b) => a - b);
  return sel.length === cor.length && sel.every((v, k) => v === cor[k]);
}
function correctLabel(q){ return isMultiQ(q) ? "Правильные ответы" : "Правильный ответ"; }

const POOL = QUESTIONS.map((q, i) => ({ id: "q" + String(i + 1).padStart(2, "0"), cat: q.cat, q: q.q, options: q.options.slice(), correct: q.correct }));
const POOL_BY_ID = {};
POOL.forEach(p => { POOL_BY_ID[p.id] = p; });
const DEFAULT_BLOCKS = CATEGORIES.map((title, c) => ({ id: "b" + (c + 1), title, qids: POOL.filter(p => p.cat === c).map(p => p.id) }));
const BUILTIN_BANK = { cats: CATEGORIES.slice(), qs: QUESTIONS.map(q => ({ ...q, options: q.options.slice() })) };
let bankReady = false;
const QUESTION_SECONDS = 30;
const QUESTION_MS = QUESTION_SECONDS * 1000;
const GRACE_MS = 1500;
const REVEAL_DELAY_MS = 1500;
const LETTERS = ["А","Б","В","Г"];

const svg = (p, s = 16) => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICON = {
  users: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
  help: svg('<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>'),
  trophy: svg('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>', 20),
  x: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', 20),
  alert: svg('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>', 18),
  wifiOff: svg('<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>'),
  plus: svg('<path d="M5 12h14"/><path d="M12 5v14"/>'),
  trash: svg('<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>'),
  back: svg('<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>'),
  music: svg('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
  sound: svg('<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/>'),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>')
};

const store = {
  get(k){ try{ return localStorage.getItem(k); }catch(_){ return null; } },
  set(k, v){ try{ localStorage.setItem(k, v); }catch(_){} }
};

firebase.initializeApp(FIREBASE_CONFIG);
if(typeof APP_CHECK_SITE_KEY === "string" && APP_CHECK_SITE_KEY && firebase.appCheck){
  firebase.appCheck().activate(APP_CHECK_SITE_KEY, true);
}
const db = firebase.database();
const auth = firebase.auth();
const SERVER_TS = firebase.database.ServerValue.TIMESTAMP;

function keyFor(name){
  return name.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.#$\[\]\/]/g, "_");
}

let myDeviceId = null;
const subs = [];
let subsUid = null;
function dbSub(path, onValue, onErr){ subs.push({ path, onValue, onErr }); if(subsUid) attachSub(subs[subs.length - 1]); }
function attachSub(sub){ db.ref(sub.path).off("value", sub.onValue); db.ref(sub.path).on("value", sub.onValue, sub.onErr || dbError); }
auth.onAuthStateChanged(user => {
  if(!user){ auth.signInAnonymously().catch(dbError); return; }
  if(user.uid !== subsUid){ subsUid = user.uid; subs.forEach(attachSub); ansUnwatchAll(); }
  if(user.isAnonymous){
    myDeviceId = user.uid;
    if(currentRole === "admin"){
      leaveRole("Сессия ведущего истекла. Войдите снова.");
    }
  } else if(!adminLoginInProgress && currentRole !== "admin"){
    auth.signOut();
    return;
  } else if(currentRole === "admin" && mySession){
    restoreHostSession();
  }
  scheduleRender();
});

const DEFAULT_STATE = { phase:"lobby", limit:50, qIndex:-1, qKey:null, startedAt:null, code:null };
let cache = { state:{ ...DEFAULT_STATE }, participants:{}, answers:{}, keys:{}, revealed:{} };
let lastData = cache;
let myName = store.get("quiz_my_name") || null;

let dbErrShown = 0;
function dbError(err){
  console.error(err);
  if(Date.now() - dbErrShown < 15000) return;
  dbErrShown = Date.now();
  toast("Нет доступа к базе данных. Проверьте правила (Security Rules) в Firebase.", "err");
}

dbSub("quiz/state", snap => { cache.state = { ...DEFAULT_STATE, ...(snap.val() || {}) }; scheduleRender(); });
const HOST_STALE_MS = 60000, HOST_BEAT_MS = 15000;
let mySession = null, hostSession = null, hostBeat = null, hostClaiming = false;
function checkHostSession(){
  if(currentRole === "admin" && mySession && hostBeat && hostSession && hostSession.id !== mySession){
    leaveRole("Вход ведущего выполнен на другом устройстве.");
  }
}
dbSub("quiz/hostSession", snap => { hostSession = snap.val(); checkHostSession(); });
function claimHostSession(id){
  return db.ref("quiz/hostSession").set({ id, ts: SERVER_TS }).then(() => true).catch(err => {
    return db.ref("quiz/hostSession").once("value").then(snap => {
      const cur = snap.val();
      if(cur && cur.id !== id && serverNow() - Number(cur.ts) < HOST_STALE_MS) return false;
      throw err;
    });
  });
}
function hostBeatNow(){
  if(currentRole === "admin" && hostSession && hostSession.id === mySession){
    db.ref("quiz/hostSession/ts").set(SERVER_TS).catch(dbError);
  }
}
function startHostBeat(){
  clearInterval(hostBeat);
  hostBeat = setInterval(hostBeatNow, HOST_BEAT_MS);
}
document.addEventListener("visibilitychange", () => { if(!document.hidden) hostBeatNow(); });
function restoreHostSession(){
  if(hostBeat || hostClaiming) return;
  hostClaiming = true;
  const attempt = ms => Promise.race([claimHostSession(mySession), new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("claim timeout"), { code: "claim-timeout" })), ms))]);
  attempt(8000).catch(e => {
    if(!(e && e.code === "claim-timeout")) throw e;
    try{ db.goOffline(); }catch(_){}
    return new Promise(r => setTimeout(r, 400)).then(() => { try{ db.goOnline(); }catch(_){} return attempt(12000); });
  }).then(ok => {
    if(ok){ startHostBeat(); }
    else{ leaveRole("Панель ведущего уже открыта на другом устройстве."); }
  }).catch(e => {
    const c = e && (e.code || e.message);
    leaveRole("Не удалось занять панель ведущего." + (c === "claim-timeout" ? " База не отвечает." : c === "PERMISSION_DENIED" ? " Нет доступа к базе." : ""));
  }).finally(() => { hostClaiming = false; });
}
const keyTries = {};
function fetchKeys(){
  Object.keys(cache.revealed).forEach(id => {
    if(cache.keys[id] || keyTries[id] === "busy") return;
    const n = keyTries[id] || 0;
    keyTries[id] = "busy";
    db.ref("quiz/gameKeys/" + id).once("value").then(snap => {
      const v = snap.val();
      if(v){ cache.keys[id] = toIdxList(v.corrects); keyTries[id] = n; scheduleRender(); return; }
      throw new Error("no keys");
    }).catch(() => { keyTries[id] = n + 1; setTimeout(fetchKeys, n < 8 ? 1000 : 5000); });
  });
}
dbSub("quiz/revealed", snap => { cache.revealed = snap.val() || {}; fetchKeys(); scheduleRender(); });
dbSub("quiz/participants", snap => { cache.participants = snap.val() || {}; scheduleRender(); });
const ansWhole = {}, ansOwn = {}, ansSubs = {};
let ansHostAll = {};
function rebuildAnswers(){
  const out = {};
  [ansHostAll, ansOwn, ansWhole].forEach(src => Object.keys(src).forEach(q => { out[q] = { ...(out[q] || {}), ...src[q] }; }));
  cache.answers = out;
  scheduleRender();
}
function ansWatch(id, path, onValue){
  if(ansSubs[id]) return;
  const ref = db.ref(path);
  const handler = ref.on("value", snap => { onValue(snap.val()); rebuildAnswers(); }, dbError);
  ansSubs[id] = () => ref.off("value", handler);
}
function ansUnwatchAll(){
  Object.keys(ansSubs).forEach(id => { ansSubs[id](); delete ansSubs[id]; });
  [ansWhole, ansOwn].forEach(o => Object.keys(o).forEach(q => delete o[q]));
  ansHostAll = {};
}
function syncAnswerSubs(){
  if(!subsUid || adminLoginInProgress) return;
  const isHost = !!(auth.currentUser && !auth.currentUser.isAnonymous);
  const want = {};
  if(isHost){
    want.host = () => ansWatch("host", "quiz/answers", v => { ansHostAll = v || {}; });
  }else{
    const { qIndex, phase } = cache.state;
    const myKey = myName ? keyFor(myName) : null;
    const mine = myKey && currentRole === "participant" && (cache.participants[myKey] || {}).deviceId === myDeviceId;
    const me = mine ? myKey : null;
    for(let i = 0; i <= qIndex; i++){
      const q = "q" + i;
      if(i < qIndex || phase === "reveal" || phase === "finished"){
        want["w:" + q] = () => ansWatch("w:" + q, "quiz/answers/" + q, v => { ansWhole[q] = v || {}; });
      }else if(phase === "question" && me){
        want["o:" + q + ":" + me] = () => ansWatch("o:" + q + ":" + me, "quiz/answers/" + q + "/" + me, v => { ansOwn[q] = v ? { [me]: v } : {}; });
      }
    }
  }
  let changed = false;
  Object.keys(ansSubs).forEach(id => { if(!want[id]){ ansSubs[id](); delete ansSubs[id]; changed = true; } });
  Object.keys(want).forEach(id => { if(!ansSubs[id]) want[id](); });
  if(changed){
    const live = id => !!ansSubs[id];
    Object.keys(ansWhole).forEach(q => { if(!live("w:" + q)) delete ansWhole[q]; });
    Object.keys(ansOwn).forEach(q => {
      const ownLive = Object.keys(ansSubs).some(id => id.startsWith("o:" + q + ":"));
      if(!ownLive && !(want["w:" + q] && !ansWhole[q])) delete ansOwn[q];
    });
    if(!live("host")) ansHostAll = {};
    rebuildAnswers();
  }
}

let serverTimeOffset = 0;
db.ref(".info/serverTimeOffset").on("value", snap => { serverTimeOffset = snap.val() || 0; });
function serverNow(){ return Date.now() + serverTimeOffset; }

let isOnline = false;
db.ref(".info/connected").on("value", snap => {
  isOnline = snap.val() === true;
  document.querySelectorAll(".conn").forEach(el => {
    el.classList.toggle("ok", isOnline);
    el.classList.toggle("off", !isOnline);
    el.querySelector("b").textContent = isOnline ? "Онлайн" : "Подключение…";
  });
});

function loadAll(){ return cache; }

function toast(msg, kind){
  const box = document.getElementById("toasts");
  const el = document.createElement("div");
  el.className = "toast " + (kind || "");
  el.innerHTML = (kind === "err" ? ICON.alert : kind === "ok" ? ICON.check.replace(/width="20" height="20"/, 'width="16" height="16"') : "") + `<span>${escapeHtml(msg)}</span>`;
  box.appendChild(el);
  setTimeout(() => { el.style.transition = "opacity .3s"; el.style.opacity = "0"; setTimeout(() => el.remove(), 320); }, 4200);
}

function setView(el, html, key){
  if(el._html === html && el.dataset.key === key) return;
  const keep = Array.from(el.querySelectorAll("input[id]")).map(i => ({
    id: i.id, value: i.value, focus: document.activeElement === i, s: i.selectionStart, e: i.selectionEnd
  }));
  el.innerHTML = html;
  el._html = html;
  keep.forEach(k => {
    const inp = el.querySelector("#" + k.id);
    if(inp){
      inp.value = k.value;
      if(k.focus){ inp.focus(); try{ inp.setSelectionRange(k.s, k.e); }catch(_){} }
    }
  });
  if(el.dataset.key !== key){
    el.dataset.key = key;
    el.classList.remove("enter");
    void el.offsetWidth;
    el.classList.add("enter");
    clearTimeout(el._enterT);
    el._enterT = setTimeout(() => el.classList.remove("enter"), 1200);
  }
}

function guard(promise){
  if(promise && promise.catch){
    promise.catch(err => {
      console.error(err);
      toast("Не удалось выполнить действие. Проверьте соединение и правила Firebase.", "err");
    });
  }
}

async function sha256Hex(text){
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2,"0")).join("");
}

function pwState(){
  try{ return JSON.parse(sessionStorage.getItem("pw_guard") || "{}"); } catch(_){ return {}; }
}
function pwSetState(s){
  try{ sessionStorage.setItem("pw_guard", JSON.stringify(s)); } catch(_){}
}
function pwLockRemainingMs(){
  const s = pwState();
  return Math.max(0, (s.lockUntil || 0) - Date.now());
}
function pwRegisterFail(){
  const s = pwState();
  s.fails = (s.fails || 0) + 1;
  if(s.fails >= 5){
    s.lockUntil = Date.now() + Math.min(5 * 60000, 2 ** (s.fails - 5) * 5000);
  }
  pwSetState(s);
}
function pwRegisterSuccess(){
  pwSetState({});
}

let adminUnlocked = false;
let adminLoginInProgress = false;
let pwOnSuccess = null;
let pwLockTimer = null;

function openPasswordModal(onSuccess, heading, desc){
  pwOnSuccess = onSuccess;
  document.getElementById("pwTitle").textContent = heading;
  document.getElementById("pwDesc").textContent = desc;
  document.getElementById("pwErr").textContent = "";
  document.getElementById("pwInput").value = "";
  document.getElementById("pwModal").classList.add("show");
  pwTickLock();
  setTimeout(() => document.getElementById("pwInput").focus(), 60);
}
function closePasswordModal(){
  document.getElementById("pwModal").classList.remove("show");
  pwOnSuccess = null;
  clearInterval(pwLockTimer);
}
function pwTickLock(){
  clearInterval(pwLockTimer);
  const input = document.getElementById("pwInput");
  const btn = document.getElementById("pwSubmitBtn");
  const err = document.getElementById("pwErr");
  const tick = () => {
    const left = pwLockRemainingMs();
    if(left > 0){
      input.disabled = true; btn.disabled = true;
      err.textContent = `Слишком много попыток. Повторите через ${Math.ceil(left/1000)} с.`;
    } else {
      input.disabled = false; btn.disabled = false;
      if(err.textContent.startsWith("Слишком много")) err.textContent = "";
      clearInterval(pwLockTimer);
    }
  };
  tick();
  pwLockTimer = setInterval(tick, 500);
}
async function verifyHostPassword(pw){
  let tmp = null;
  try{
    tmp = firebase.initializeApp(FIREBASE_CONFIG, "pwcheck" + Date.now());
    const a = tmp.auth();
    await a.setPersistence(firebase.auth.Auth.Persistence.NONE);
    await a.signInWithEmailAndPassword(ADMIN_EMAIL, pw);
    return "ok";
  }catch(e){
    const c = (e && e.code) || "";
    if(c === "auth/too-many-requests") return "locked";
    if(c === "auth/network-request-failed") return "network";
    return "wrong";
  }finally{
    if(tmp){
      try{ await tmp.auth().signOut(); }catch(_){}
      try{ await tmp.delete(); }catch(_){}
    }
  }
}
let pwChecking = false;
async function checkPassword(){
  if(pwChecking || pwLockRemainingMs() > 0) return;
  const input = document.getElementById("pwInput");
  const btn = document.getElementById("pwSubmitBtn");
  const err = document.getElementById("pwErr");
  if(!input.value) return;
  pwChecking = true; input.disabled = true; btn.disabled = true; err.textContent = "Проверка…";
  const typed = input.value;
  const res = await verifyHostPassword(typed);
  pwChecking = false; input.disabled = false; btn.disabled = false; err.textContent = "";
  if(res === "ok"){
    pwRegisterSuccess();
    const action = pwOnSuccess;
    closePasswordModal();
    if(action) action(typed);
  } else if(res === "network"){
    err.textContent = "Нет соединения с сервером. Проверьте интернет и повторите.";
    input.focus();
  } else {
    pwRegisterFail();
    err.textContent = res === "locked" ? "Вход временно заблокирован из-за частых попыток. Подождите несколько минут и повторите." : "Неверный пароль.";
    input.value = "";
    input.focus();
    pwTickLock();
  }
}
const pkB64 = {
  toBuf: s => { const b = atob(String(s).replace(/-/g, "+").replace(/_/g, "/")); const u = new Uint8Array(b.length); for(let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; },
  fromBuf: buf => { let s = ""; new Uint8Array(buf).forEach(c => { s += String.fromCharCode(c); }); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
};
function pkOverlay(title, text, buttons, extra){
  const ui = {};
  {
    const wrap = document.createElement("div");
    wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true");
    wrap.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.72);backdrop-filter:blur(6px)";
    const card = document.createElement("div");
    card.style.cssText = "max-width:420px;width:100%;background:#18181b;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:22px;color:#fafafa;font:15px/1.45 system-ui,sans-serif";
    const h = document.createElement("h2"); h.textContent = title; h.style.cssText = "margin:0 0 12px;font-size:18px";
    card.append(h);
    if(text){ const p = document.createElement("p"); p.textContent = text; p.style.cssText = "margin:0 0 16px;color:#a1a1aa"; card.append(p); }
    if(extra) card.append(extra);
    const row = document.createElement("div"); row.style.cssText = "display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap";
    buttons.forEach(b => {
      const el = document.createElement("button"); el.type = "button"; el.className = "btn " + (b.primary ? "btn-primary" : "btn-ghost"); el.textContent = b.label;
      el.onclick = () => { b.onTap(el, ui); };
      row.append(el);
    });
    card.append(row); wrap.append(card); document.body.append(wrap);
    ui.close = () => wrap.remove();
  }
  return ui;
}
function pkErrorText(e){
  const c = (e && (e.code || e.name)) || "";
  if(c === "pk/cancelled" || c === "NotAllowedError" || c === "AbortError") return "Face ID не подтверждён. Вход отменён.";
  if(c === "pk/unsupported") return "Этот браузер не поддерживает вход с Face ID. Откройте сайт в Safari на iPhone.";
  if(c === "pk-failed") return "Ключ доступа не принят" + (e.reason ? " (" + e.reason + ")" : "") + ". Попробуйте ещё раз.";
  if(c === "unauthorized" || c === "music/unauthenticated") return "Не удалось проверить пароль ведущего. Попробуйте ещё раз.";
  if(c === "music/network" || c === "auth-network") return "Нет связи с функцией Yandex Cloud. Проверьте интернет; если включены блокировщики контента Safari, отключите их для этого сайта.";
  if(c === "music/timeout") return "Функция Yandex Cloud не ответила за 25 секунд. Повторите; если повторяется, увеличьте «Таймаут» функции до 30 секунд в её настройках.";
  if(/^music\/http-5/.test(c)) return "Функция Yandex Cloud вернула ошибку сервера (" + c.replace("music/http-", "") + "). Скорее всего, не хватает времени выполнения: увеличьте «Таймаут» функции до 30 секунд.";
  return "Не удалось войти с Face ID. Попробуйте ещё раз." + (c ? " [" + c + "]" : "");
}
function pkTap(title, text, label, action){
  return new Promise((done, fail) => {
    pkOverlay(title, text, [
      { label, primary: true, onTap: (btn, ui) => { btn.disabled = true; action().then(v => { ui.close(); done(v); }, err => { ui.close(); fail(err); }); } },
      { label: "Отмена", onTap: (_btn, ui) => { ui.close(); fail(Object.assign(new Error("cancelled"), { code: "pk/cancelled" })); } }
    ]);
  });
}
async function passkeyLogin(){
  if(!MUSIC_API_URL) return "skip";
  let ch;
  try{ ch = await musicApi({ op: "pk-challenge", purpose: "login" }); }
  catch(e){
    if(e.code === "pk-none"){ await passkeySetup(); return "skip"; }
    if(e.code === "pk-not-configured") return "skip";
    throw e;
  }
  if(!window.PublicKeyCredential || !navigator.credentials) throw Object.assign(new Error("no webauthn"), { code: "pk/unsupported" });
  const challenge = new TextEncoder().encode(ch.challenge);
  const allow = ch.ids.map(id => ({ type: "public-key", id: pkB64.toBuf(id) }));
  const out = await pkTap("Подтвердите вход", "Подтвердите вход с помощью Face ID.", "Подтвердить Face ID", async () => {
    const cred = await navigator.credentials.get({ publicKey: { challenge, rpId: ch.rpId, allowCredentials: allow, userVerification: "required", timeout: 60000 } });
    const r = cred.response;
    return musicApi({ op: "pk-login", id: pkB64.fromBuf(cred.rawId), clientDataJSON: pkB64.fromBuf(r.clientDataJSON), authenticatorData: pkB64.fromBuf(r.authenticatorData), signature: pkB64.fromBuf(r.signature) });
  });
  await auth.signInWithCustomToken(out.customToken);
  try{ await auth.currentUser.getIdToken(true); }catch(_){}
  return "passkey";
}
async function passkeySetup(){
  if(!window.PublicKeyCredential || !navigator.credentials) return;
  let ch;
  try{ ch = await musicApi({ op: "pk-challenge", purpose: "reg" }); }catch(_){ return; }
  let out;
  try{
    out = await pkTap("Привязать iPhone", "Face ID ещё не привязан. Привяжите этот iPhone сейчас (один раз) или пропустите — вход будет только по паролю.", "Привязать iPhone", async () => {
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: new TextEncoder().encode(ch.challenge),
        rp: { id: ch.rpId, name: "Квиз СибГИУ" },
        user: { id: pkB64.toBuf(ch.userId), name: ch.userName, displayName: "Ведущий квиза" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
        attestation: "none", timeout: 60000
      } });
      const r = cred.response;
      return musicApi({ op: "pk-register", clientDataJSON: pkB64.fromBuf(r.clientDataJSON), attestationObject: pkB64.fromBuf(r.attestationObject) });
    });
  }catch(e){
    if(!(e && (e.code === "pk/cancelled" || e.name === "NotAllowedError"))) toast(pkErrorText(e), "err");
    return;
  }
  const value = JSON.stringify([out.credential]);
  const ta = document.createElement("textarea");
  ta.readOnly = true; ta.value = value; ta.rows = 6;
  ta.style.cssText = "width:100%;box-sizing:border-box;margin:0 0 14px;background:#09090b;color:#fafafa;border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:10px;font:12px/1.4 ui-monospace,monospace";
  await new Promise(resolve => {
    pkOverlay("iPhone привязан", "Скопируйте эту строку и вставьте её в настройки функции Yandex Cloud как переменную PASSKEY_CREDS. Пока этого не сделано, вход идёт только по паролю.", [
      { label: "Скопировать", primary: true, onTap: btn => { ta.select(); try{ navigator.clipboard.writeText(value); }catch(_){ try{ document.execCommand("copy"); }catch(__){} } btn.textContent = "Скопировано"; } },
      { label: "Готово", onTap: (_btn, ui) => { ui.close(); resolve(); } }
    ], ta);
  });
}
function openAdminPassword(){
  openPasswordModal(async pw => {
    if(adminLoginInProgress) return;
    adminLoginInProgress = true;
    const busy = pkOverlay("Входим…", "", []);
    const stopBusy = () => { try{ busy.close(); }catch(_){} };
    try{
      await auth.signInWithEmailAndPassword(ADMIN_EMAIL, pw);
      await passkeyLogin();
      const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      mySession = id;
      try{ sessionStorage.setItem("quiz_host_session", id); }catch(_){}
    }
    catch(e){
      adminLoginInProgress = false; console.error(e);
      stopBusy();
      const pk = e && (/^pk/.test(e.code || "") || e.name === "NotAllowedError" || e.code === "pk-failed" || e.code === "unauthorized" || e.code === "music/network" || e.code === "auth-network");
      const code = e && (e.code || e.name || e.message) ? String(e.code || e.name || e.message) : "";
      const msg = pk ? pkErrorText(e) : "Не удалось войти ведущим. " + (/^auth\/(invalid-custom-token|custom-token-mismatch)/.test(code) ? "Firebase не принял токен Face ID: используйте ключ сервисного аккаунта firebase-adminsdk (см. инструкцию). " : "") + (code ? "[" + code + "]" : "");
      pkOverlay("Вход не выполнен", msg, [{ label: "OK", primary: true, onTap: (_b, ui) => ui.close() }]);
      try{ await auth.signOut(); }catch(_){}
      return;
    }
    adminUnlocked = true; try{ sessionStorage.setItem("quiz_admin_ok", "1"); }catch(_){}
    stopBusy();
    goTo(ROLE_PAGES.admin);
    setTimeout(() => {
      pkOverlay("Панель не открылась", "", [
        { label: "Открыть панель", primary: true, onTap: () => { location.href = ROLE_PAGES.admin; } },
        { label: "Закрыть", onTap: (_b, ui) => ui.close() }
      ]);
    }, 4000);
  },
    "Панель ведущего", "Введите пароль, чтобы открыть панель администратора.");
}
function requestRoleChange(){
  openPasswordModal(() => { leaveRole(); },
    "Смена роли", "Введите пароль ведущего, чтобы выйти из текущей роли на этом устройстве.");
}

let currentRole = null;
let tickTimer = null;

const ROLE_PAGES = { admin:"admin.html", screen:"screen.html", participant:"participant.html" };
const HOME_PAGE = "index.html";
function pageUrl(name){ return new URL(name, location.href).href; }
function goTo(name){ location.href = name; }

function chooseRole(role){
  if(role === "admin" && !adminUnlocked){ openAdminPassword(); return; }
  goTo(ROLE_PAGES[role]);
}
function isFramed(){ try{ return window.top !== window.self; }catch(_){ return true; } }
let wakeLock = null;
async function keepAwake(){
  try{
    if(!("wakeLock" in navigator) || document.hidden) return;
    if(wakeLock && !wakeLock.released) return;
    wakeLock = await navigator.wakeLock.request("screen");
  }catch(_){ }
}
function releaseAwake(){ try{ if(wakeLock) wakeLock.release(); }catch(_){} wakeLock = null; }
document.addEventListener("visibilitychange", () => { if(!document.hidden && (currentRole === "admin" || currentRole === "screen")) keepAwake(); });
function enterRole(role){
  if(role === "admin" && isFramed()){ document.body.innerHTML = ""; return; }
  currentRole = role;
  if(role === "admin" || role === "screen") keepAwake();
  if(role === "admin") startBlocksListener();
  store.set("quiz_role", role);
  const picker = document.getElementById("rolePicker");
  if(picker) picker.style.display = "none";
  ["adminScreen","screenScreen","partScreen"].forEach(id => { const e = document.getElementById(id); if(e) e.classList.remove("active"); });
  const map = { admin:"adminScreen", screen:"screenScreen", participant:"partScreen" };
  const target = document.getElementById(map[role]);
  if(target) target.classList.add("active");
  window.scrollTo(0, 0);
  clearInterval(tickTimer);
  render();
  tickTimer = setInterval(tickCountdown, 250);
}
function goHome(){
  requestRoleChange();
}
function leaveRole(flash){
  currentRole = null;
  releaseAwake();
  adminUnlocked = false;
  const release = (hostSession && mySession && hostSession.id === mySession)
    ? db.ref("quiz/hostSession").remove().catch(() => {}) : Promise.resolve();
  clearInterval(hostBeat); hostBeat = null;
  mySession = null;
  try{ sessionStorage.removeItem("quiz_host_session"); }catch(_){}
  store.set("quiz_role", "");
  try{ sessionStorage.removeItem("quiz_admin_ok"); }catch(_){}
  if(flash){ try{ sessionStorage.setItem("quiz_flash", flash); }catch(_){} }
  clearInterval(tickTimer);
  let left = false;
  const finish = () => { if(left) return; left = true; goTo(HOME_PAGE); };
  const done = (auth.currentUser && !auth.currentUser.isAnonymous) ? release.then(() => auth.signOut()).catch(() => {}) : release;
  done.then(finish, finish);
  setTimeout(finish, 3000);
}

let renderT = null;
function scheduleRender(){
  if(renderT) return;
  renderT = setTimeout(() => { renderT = null; render(); }, 60);
}
function render(){
  lastData = loadAll();
  syncAnswerSubs();
  if(!currentRole) return;
  if(!bankReady) return;
  if(currentRole === "admin") renderAdmin(lastData);
  else if(currentRole === "screen") renderScreen(lastData);
  else if(currentRole === "participant") renderParticipant(lastData);
  if(currentRole === "admin") adminBlocksTick();
  if(currentRole === "screen") screenMusicSync(lastData.state); else if(screenAudio) screenMusicStop();
}
document.addEventListener("visibilitychange", () => { if(!document.hidden) render(); });

function tickCountdown(){
  if(currentRole === "screen"){ updateScreenTimer(lastData); if(bankReady) screenMusicSync(lastData.state); }
  if(currentRole === "participant") updatePartTimer(lastData);
  if(currentRole === "admin"){ updateAdminTimer(lastData); adminCutTimerWhenAllAnswered(lastData); adminAutoReveal(lastData.state); }
}

function secondsLeft(state){
  if(state.phase !== "question" || !state.startedAt) return 0;
  const elapsed = (serverNow() - Number(state.startedAt)) / 1000;
  return Math.max(0, Math.min(QUESTION_SECONDS, Math.ceil(QUESTION_SECONDS - elapsed)));
}
function scoreFor(elapsedMs){
  const capped = Math.min(Math.max(0, elapsedMs), QUESTION_MS);
  return Math.round(500 + 500 * (1 - capped/QUESTION_MS));
}

function pointsFor(ans, q){
  if(!ans || !isAnswerCorrect(q, ans)) return 0;
  const ms = Number(ans.ms);
  if(!(ms >= 0) || ms > QUESTION_MS + GRACE_MS) return 0;
  return scoreFor(ms);
}
function computeScores(participants, answers){
  const scores = {};
  Object.keys(participants).forEach(k => { scores[k] = 0; });
  QUESTIONS.forEach((q, i) => {
    if(!hasKeys(q)) return;
    const qa = answers["q" + i] || {};
    Object.keys(qa).forEach(k => { if(k in scores) scores[k] += pointsFor(qa[k], q); });
  });
  return scores;
}
function leaderboard(participants, answers){
  const scores = computeScores(participants, answers);
  const rows = Object.keys(participants).map(key => {
    const p = participants[key] || {};
    return { key, name: String(p.name || ""), score: scores[key] || 0, joinedAt: Number(p.joinedAt) || 0 };
  });
  rows.sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt || (a.key < b.key ? -1 : 1));
  let prev = null, rank = 0;
  rows.forEach((r, i) => {
    if(r.score !== prev){ rank = i + 1; prev = r.score; }
    r.rank = rank;
  });
  return rows;
}

function adminOpenRegistration(){
  if(!QUESTIONS.length || !QUESTIONS[0].id || !Object.keys(cache.keys).length){
    toast("Состав вопросов ещё не опубликован. Подождите несколько секунд и повторите.", "err");
    return;
  }
  const raw = parseInt(document.getElementById("limitInput").value, 10);
  const limit = Math.min(500, Math.max(1, isNaN(raw) ? 50 : raw));
  const code = String(Math.floor(100000 + Math.random() * 900000));
  guard(db.ref("quiz").update({
    state: { phase:"registration", limit, qIndex:-1, qKey:null, startedAt:null, code },
    participants: null,
    answers: null,
    regByUid: null,
    regCount: null,
    revealed: null
  }));
}
function adminKick(key){
  const p = lastData.participants[key];
  if(!p || !confirm("Удалить участника «" + p.name + "» из квиза?")) return;
  db.ref("quiz/regCount").once("value").then(snap => {
    const n = Math.max(0, Number(snap.val() || 0) - 1);
    return db.ref("quiz").update({ ["participants/" + key]: null, regCount: n });
  }).catch(err => { console.error(err); toast("Не удалось удалить участника.", "err"); });
}
let partListOpen = false;
function adminStartQuestion(){
  const { state } = lastData;
  if(state.phase !== "registration" && state.phase !== "reveal") return;
  const nextIndex = state.phase === "registration" ? 0 : state.qIndex + 1;
  if(nextIndex >= QUESTIONS.length){ adminFinish(); return; }
  const intro = isCategoryStart(nextIndex);
  guard(db.ref("quiz/state").set({
    phase: intro ? "category" : "question", limit:state.limit, qIndex:nextIndex, qKey:"q" + nextIndex, startedAt: intro ? null : SERVER_TS, code:state.code || null
  }));
}
function adminOpenCategoryQuestion(){
  const { state } = lastData;
  if(state.phase !== "category" || !QUESTIONS[state.qIndex]) return;
  guard(db.ref("quiz/state").set({
    phase:"question", limit:state.limit, qIndex:state.qIndex, qKey:"q" + state.qIndex, startedAt:SERVER_TS, code:state.code || null
  }));
}
function adminReveal(){
  if(lastData.state.phase !== "question") return;
  const rq = QUESTIONS[lastData.state.qIndex];
  if(!rq || !rq.id){ toast("Состав вопросов ещё не опубликован. Подождите несколько секунд и повторите.", "err"); return; }
  guard(db.ref("quiz").update({ "state/phase": "reveal", ["revealed/" + rq.id]: true }));
}
function adminFinish(){
  if(lastData.state.phase !== "reveal") return;
  guard(db.ref("quiz/state/phase").set("finished"));
}
function adminReset(){
  if(!confirm("Сбросить квиз и удалить всех участников?")) return;
  guard(db.ref("quiz").update({ state: DEFAULT_STATE, participants: null, answers: null, regByUid: null, regCount: null, revealed: null }));
}

const ALL_ANSWERED_LEFT_MS = 5000;
function adminCutTimerWhenAllAnswered({ state, participants, answers }){
  if(state.phase !== "question" || !state.startedAt) return;
  const remainingMs = QUESTION_MS - (serverNow() - Number(state.startedAt));
  if(remainingMs <= ALL_ANSWERED_LEFT_MS) return;
  const keys = Object.keys(participants || {});
  if(!keys.length) return;
  const qa = (answers || {})["q" + state.qIndex] || {};
  if(!keys.every(k => qa[k])) return;
  guard(db.ref("quiz/state/startedAt").set(Math.round(serverNow() + ALL_ANSWERED_LEFT_MS - QUESTION_MS)));
}

let autoRevealKey = null;
function adminAutoReveal(state){
  if(state.phase !== "question" || !state.startedAt) return;
  const key = state.qIndex + ":" + state.startedAt;
  if(autoRevealKey === key) return;
  if(serverNow() - Number(state.startedAt) >= QUESTION_MS + REVEAL_DELAY_MS){
    autoRevealKey = key;
    adminReveal();
  }
}
function updateAdminTimer(data){
  const el = document.getElementById("adminTimer");
  if(!el || data.state.phase !== "question" || !el.firstChild) return;
  el.firstChild.nodeValue = secondsLeft(data.state);
}

function renderAdmin({state, participants, answers}){
  const limitInput = document.getElementById("limitInput");
  if(document.activeElement !== limitInput) limitInput.value = state.limit;
  const pillWrap = document.getElementById("statusPillWrap");
  const labels = { lobby:["Ожидание", ""], registration:["Регистрация открыта","on"], category:["Заставка группы","live"], question:["Идёт вопрос","live"], reveal:["Показ результатов","live"], finished:["Квиз завершён","on"] };
  const [label, cls] = labels[state.phase] || ["—",""];
  pillWrap.innerHTML = `<div class="statusPill ${cls}"><span class="dot"></span>${label}</div>`;

  document.getElementById("openRegBtn").style.display = (state.phase==="lobby"||state.phase==="finished") ? "flex" : "none";
  document.getElementById("startFirstBtn").style.display = (state.phase==="registration") ? "flex" : "none";
  document.getElementById("catNextBtn").style.display = (state.phase==="category") ? "flex" : "none";
  document.getElementById("revealBtn").style.display = (state.phase==="question") ? "flex" : "none";
  const hasNext = state.qIndex < QUESTIONS.length - 1;
  document.getElementById("nextBtn").style.display = (state.phase==="reveal" && hasNext) ? "flex" : "none";
  document.getElementById("finishBtn").style.display = (state.phase==="reveal" && !hasNext) ? "flex" : "none";

  const pCount = Object.keys(participants).length;
  const main = document.getElementById("adminMain");
  let html = "";

  const fill = state.limit ? Math.min(100, pCount / state.limit * 100) : 0;
  html += `<div class="card"><h3>${ICON.users}Участники</h3>
    <div class="rowSplit"><div class="bigNum">${pCount}<span class="of"> / ${state.limit}</span></div></div>
    <div class="bar" style="margin-top:14px"><i style="width:${fill}%"></i></div>
    ${pCount ? `<details ${partListOpen ? "open" : ""} ontoggle="partListOpen = this.open" style="margin-top:14px"><summary style="cursor:pointer;color:var(--dim);font-size:13px">Список участников</summary>
      <div style="max-height:320px;overflow:auto">${Object.keys(participants).sort((a, b) => (participants[a].joinedAt || 0) - (participants[b].joinedAt || 0)).map(k =>
        `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-top:1px solid rgba(255,255,255,.08)"><span style="overflow:hidden;text-overflow:ellipsis">${escapeHtml(participants[k].name)}</span><button class="btn btn-ghost" style="flex:none;padding:6px 12px" data-key="${escapeHtml(k)}" onclick="adminKick(this.dataset.key)">Удалить</button></div>`).join("")}</div></details>` : ""}</div>`;

  if(state.phase === "category" && QUESTIONS[state.qIndex]){
    html += `<div class="card"><h3>${ICON.help}Группа ${QUESTIONS[state.qIndex].cat+1} из ${CATEGORIES.length}</h3><div class="qPreview">${CATEGORIES[QUESTIONS[state.qIndex].cat]}</div></div>`;
  }

  if((state.phase === "question" || state.phase === "reveal") && QUESTIONS[state.qIndex]){
    const q = QUESTIONS[state.qIndex];
    const qAnswers = answers["q" + state.qIndex] || {};
    const answered = Object.keys(qAnswers).filter(k => k in participants).length;
    const aFill = pCount ? Math.min(100, answered / pCount * 100) : 0;
    html += `<div class="card"><h3>${ICON.help}Вопрос ${state.qIndex+1} из ${QUESTIONS.length}</h3><div class="qPreview">${q.q}</div>
      <div class="rowSplit" style="margin-top:14px;">
        <div style="color:var(--dim);font-size:13px;">Ответили: ${answered} / ${pCount}</div>
        ${state.phase==="question" ? `<div class="bigNum" id="adminTimer">${secondsLeft(state)}<span class="of">с</span></div>` : `<div style="color:var(--green);font-size:13px;font-weight:600;">${correctList(q).length > 1 ? "Верные ответы" : "Верный ответ"}: ${correctText(q)}</div>`}
      </div>
      <div class="bar" style="margin-top:12px"><i style="width:${aFill}%"></i></div></div>`;
  }

  const lb = leaderboard(participants, answers);
  if(lb.length){
    html += `<div class="card"><h3>${ICON.trophy}Таблица лидеров</h3><div class="miniList">${
      lb.map(r => `<div class="miniRow"><span class="n">${r.rank}. ${escapeHtml(r.name)}</span><span class="s">${r.score}</span></div>`).join("")
    }</div></div>`;
  } else {
    html += `<div class="card"><h3>${ICON.trophy}Таблица лидеров</h3><div class="empty"><div class="ico">${ICON.trophy}</div>Пока никто не набрал баллов</div></div>`;
  }

  html += blocksCardHtml();
  setView(main, html, "admin-" + state.phase + "-" + state.qIndex);
}

function ringHtml(left){
  const pct = Math.max(0, Math.min(100, left / QUESTION_SECONDS * 100));
  return `<div class="ring ${left<=10?'low':''}" id="screenRing" role="timer" aria-label="Осталось секунд">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#818cf8"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs>
        <circle class="ring-track" cx="60" cy="60" r="52"/>
        <circle class="ring-bar" id="screenRingBar" cx="60" cy="60" r="52" pathLength="100" transform="rotate(-90 60 60)" style="stroke-dashoffset:${100 - pct}"/>
      </svg>
      <div class="ringNum" id="screenTimer">${left}</div>
    </div>`;
}

function joinUrlFor(){
  if(location.protocol === "file:") return null;
  return pageUrl(ROLE_PAGES.participant);
}

function renderScreen({state, participants, answers}){
  const wrap = document.getElementById("projWrap");
  const pCount = Object.keys(participants).length;
  const joinUrl = joinUrlFor();
  const qr = joinUrl
    ? `<div class="qrBox">${qrSvg(joinUrl)}</div>
       <div class="hint faint">${escapeHtml(joinUrl)}</div>`
    : `<div class="hint faint">Страница открыта как файл (file://). Чтобы участники могли зайти с телефонов, разместите файл на https-хостинге и откройте экран по его адресу.</div>`;
  let html = "";

  if(state.phase === "lobby"){
    html = `<div class="projEyebrow">Квиз СибГИУ</div>
      <h1 class="projTitle">Отсканируйте <span class="grad">QR-код</span>, чтобы принять участие</h1>
      ${qr}`;
  } else if(state.phase === "registration"){
    html = `<div class="projEyebrow">Регистрация открыта</div>
      <h1 class="projTitle">Отсканируйте QR-код и введите код мероприятия</h1>
      ${qr}
      <div class="codeBig grad">${(state.code||"------").replace(/(\d{3})(\d{3})/, "$1 $2")}</div>
      <div class="hint">код мероприятия — введите его при регистрации</div>
      <div class="countBig grad">${pCount} / ${state.limit}</div>
      <div class="hint">зарегистрировано участников</div>`;
  } else if(state.phase === "category" && QUESTIONS[state.qIndex]){
    html = `<h1 class="catTitle"><span class="grad">${CATEGORIES[QUESTIONS[state.qIndex].cat]}</span></h1>`;
  } else if(state.phase === "question" && QUESTIONS[state.qIndex]){
    const q = QUESTIONS[state.qIndex];
    const left = secondsLeft(state);
    html = `<div class="projEyebrow">Вопрос ${state.qIndex+1} из ${QUESTIONS.length}</div>
      <h1 class="projTitle">${q.q}</h1>
      ${ringHtml(left)}
      ${qMediaHtml(q, `<div class="optRowsBig">${q.options.map((o,i)=>`<div class="optBig"><span class="badge">${LETTERS[i]}</span>${o}</div>`).join("")}</div>`)}`;
  } else if(state.phase === "reveal" && QUESTIONS[state.qIndex] && !hasKeys(QUESTIONS[state.qIndex])){
    html = `<div class="projEyebrow">Загружаем результат…</div>`;
  } else if(state.phase === "reveal" && QUESTIONS[state.qIndex]){
    const q = QUESTIONS[state.qIndex];
    html = `<div class="projEyebrow">${correctLabel(q)}</div>
      <h1 class="projTitle sm">${correctText(q)}</h1>
      <div class="optRowsBig">${q.options.map((o,i)=>`<div class="optBig ${isCorrectChoice(q,i)?'correct':''}"><span class="badge">${LETTERS[i]}</span>${o}</div>`).join("")}</div>`;
  } else if(state.phase === "finished"){
    const lb = leaderboard(participants, answers);
    const max = Math.max(1, ...lb.map(r=>r.score));
    html = `<div class="projEyebrow">Квиз завершён</div>
      <h1 class="projTitle">Итоговая <span class="grad">таблица лидеров</span></h1>
      <div class="lbWrap">${lbHtml(lb.slice(0,10), max)}</div>`;
  }
  document.body.classList.toggle("projFit", state.phase === "question" && !!QUESTIONS[state.qIndex]);
  setView(wrap, html, "screen-" + state.phase + "-" + state.qIndex);
  projFit();
}
function projFit(){
  const w = document.getElementById("projWrap");
  if(!w || !document.body.classList.contains("projFit")) return;
  const key = (w.dataset.key || "") + "|" + innerWidth + "x" + innerHeight + "|" + (w._html || "").length + "|" + (w.querySelector(".qMedia.noImg") ? 1 : 0);
  if(w._fitKey === key) return;
  w._fitKey = key;
  const top = el => { let y = 0; for(; el; el = el.offsetParent) y += el.offsetTop; return y; };
  const items = Array.from(w.querySelectorAll(".projTitle,.ring,.qMediaImg,.optBig"));
  const room = top(w) + w.clientHeight - (parseFloat(getComputedStyle(w).paddingBottom) || 0);
  const over = () => Math.max(0, ...items.map(el => top(el) + el.offsetHeight)) - room;
  let pf = 1; w.style.setProperty("--pf", pf);
  while(pf > 0.4 && over() > 0){ pf = Math.round((pf - 0.05) * 100) / 100; w.style.setProperty("--pf", pf); }
}
window.addEventListener("resize", projFit);
function updateScreenTimer(data){
  const el = document.getElementById("screenTimer");
  if(!el || data.state.phase !== "question") return;
  const left = secondsLeft(data.state);
  el.textContent = left;
  const ring = document.getElementById("screenRing");
  const bar = document.getElementById("screenRingBar");
  if(ring) ring.classList.toggle("low", left <= 10);
  if(bar) bar.style.strokeDashoffset = 100 - Math.max(0, Math.min(100, left / QUESTION_SECONDS * 100));
}
function lbHtml(lb, max){
  if(!lb.length){
    return `<div class="empty"><div class="ico">${ICON.trophy}</div>Пока никто не набрал баллов</div>`;
  }
  return lb.map(r => `<div class="lbRow" data-rank="${r.rank}">
      <div class="lbRank">${r.rank}</div>
      <div class="lbTrack"><div class="lbFill" style="width:${Math.max(4,(r.score/max)*100)}%"></div><span class="lbName">${escapeHtml(r.name)}</span><span class="lbScore">${r.score}</span></div>
    </div>`).join("");
}

let regBusy = false;
let regError = "";

function formatCode(inp){
  const d = inp.value.replace(/\D/g, "").slice(0, 6);
  inp.value = d.length > 3 ? d.slice(0, 3) + " " + d.slice(3) : d;
}
function setRegError(msg, focusId){
  regError = msg;
  const err = document.getElementById("regErr");
  if(err) err.textContent = msg;
  if(focusId){ const f = document.getElementById(focusId); if(f) f.focus(); }
}

function partRegister(){
  if(regBusy) return;
  const input = document.getElementById("nameInput");
  const codeInput = document.getElementById("codeInput");
  const name = (input.value || "").trim().slice(0, 60);
  const enteredCode = ((codeInput && codeInput.value) || "").replace(/\D/g, "");
  setRegError("");
  if(!name){ setRegError("Введите имя, чтобы продолжить.", "nameInput"); return; }
  if(!myDeviceId){ setRegError("Подключение ещё устанавливается. Повторите через секунду."); return; }
  const { state, participants } = lastData;
  if(state.phase !== "registration"){
    setRegError("Регистрация сейчас закрыта.");
    return;
  }
  if(enteredCode.length !== 6 || enteredCode !== String(state.code || "")){
    setRegError("Неверный код. Посмотрите код на экране мероприятия.", "codeInput");
    return;
  }
  const myKey = keyFor(name);
  const existing = participants[myKey];
  if(existing && existing.deviceId === myDeviceId){
    myName = name; store.set("quiz_my_name", name); render(); return;
  }
  if(existing){
    setRegError("Этот никнейм уже используется.");
    return;
  }
  if(Object.keys(participants).length >= state.limit){
    setRegError("Лимит участников на это мероприятие уже достигнут.");
    return;
  }
  regBusy = true;
  render();
  const up = {};
  up["participants/" + myKey] = { name, deviceId: myDeviceId, joinedAt: SERVER_TS };
  up["regByUid/" + myDeviceId] = myKey;
  up["regCount"] = firebase.database.ServerValue.increment(1);
  db.ref("quiz").update(up).then(() => {
    regBusy = false;
    regError = "";
    myName = name;
    store.set("quiz_my_name", name);
    render();
  }).catch(err => {
    console.error(err);
    regBusy = false;
    db.ref("quiz/participants/" + myKey).once("value").then(s2 => {
      const cur = s2.val();
      if(cur && cur.deviceId === myDeviceId){ regError = ""; myName = name; store.set("quiz_my_name", name); }
      else if(cur){ regError = "Этот никнейм уже используется."; }
      else{ regError = "Не удалось зарегистрироваться: регистрация закрыта, лимит достигнут или этот аккаунт уже зарегистрирован."; }
    }).catch(() => { regError = "Не удалось зарегистрироваться. Проверьте соединение и попробуйте ещё раз."; }).finally(render);
  });
}

let limitCheckT = null;
function scheduleLimitCheck(){
  clearTimeout(limitCheckT);
  limitCheckT = setTimeout(() => {
    const { state, participants } = lastData;
    if(currentRole !== "participant" || state.phase !== "registration" || !myName) return;
    const myKey = keyFor(myName);
    const me = participants[myKey];
    if(!me || me.deviceId !== myDeviceId) return;
    const order = Object.keys(participants)
      .map(k => ({ k, t: Number((participants[k] || {}).joinedAt) || 0 }))
      .sort((a, b) => a.t - b.t || (a.k < b.k ? -1 : 1));
    const idx = order.findIndex(x => x.k === myKey);
    if(idx >= state.limit){
      db.ref("quiz/participants/" + myKey).remove().then(() => {
        regError = "Лимит участников на это мероприятие уже достигнут.";
        render();
      }).catch(err => console.error(err));
    }
  }, 1500);
}

let leftQs = [];
try{ leftQs = JSON.parse(store.get("quiz_left_q") || "[]"); }catch(_){}
function partQKey(state){ return state.qIndex + ":" + state.startedAt; }
function partLeft(state){ return leftQs.includes(partQKey(state)); }
function markPartLeft(){
  if(currentRole !== "participant" || !lastData || !lastData.state || !myName) return;
  const { state, participants, answers } = lastData;
  if(state.phase !== "question" || secondsLeft(state) <= 0) return;
  const myKey = keyFor(myName), me = (participants || {})[myKey];
  if(!me || me.deviceId !== myDeviceId) return;
  if(((answers || {})["q" + state.qIndex] || {})[myKey]) return;
  if(partLeft(state)) return;
  leftQs = leftQs.concat(partQKey(state)).slice(-50);
  store.set("quiz_left_q", JSON.stringify(leftQs));
  scheduleRender();
}
document.addEventListener("visibilitychange", () => { if(document.visibilityState === "hidden") markPartLeft(); });
window.addEventListener("pagehide", markPartLeft);

let multiSel = { qk:"", picks:[] };
function multiPicks(qk){ return multiSel.qk === qk ? multiSel.picks : []; }
function partToggle(i){
  const { state, participants, answers } = lastData;
  if(state.phase !== "question" || secondsLeft(state) <= 0) return;
  if(partLeft(state)) return;
  const qk = "q" + state.qIndex;
  if(myName && (answers[qk] || {})[keyFor(myName)]) return;
  const cur = multiPicks(qk).slice();
  const at = cur.indexOf(i);
  if(at >= 0) cur.splice(at, 1); else cur.push(i);
  multiSel = { qk, picks: cur.sort((a, b) => a - b) };
  scheduleRender();
}
function partSubmitMulti(){
  const qk = "q" + lastData.state.qIndex;
  const picks = multiPicks(qk);
  if(!picks.length){ toast("Выберите хотя бы один вариант.", "err"); return; }
  partAnswer(null, picks.slice());
}
function partAnswer(choiceIndex, picks){
  if(!myName) return;
  const { state, participants, answers } = lastData;
  if(state.phase !== "question") return;
  if(partLeft(state)){ toast("Вы покидали страницу во время вопроса, поэтому ответ не засчитывается.", "err"); return; }
  const myKey = keyFor(myName);
  const me = participants[myKey];
  if(!me || me.deviceId !== myDeviceId) return;
  const qk = "q" + state.qIndex;
  if((answers[qk] || {})[myKey]) return;
  if(secondsLeft(state) <= 0){ toast("Время вышло.", "err"); return; }
  if(!isOnline){ toast("Нет соединения. Подождите несколько секунд и нажмите снова.", "err"); return; }
  const startedAt = Number(state.startedAt);
  db.ref(`quiz/answers/${qk}/${myKey}`).transaction(cur => {
    if(cur) return;
    const ms = Math.max(0, Math.round(serverNow() - startedAt));
    return picks ? { choice: picks[0], choices: picks, ms } : { choice: choiceIndex, ms };
  }, err => {
    if(err){
      console.error(err);
      toast("Не удалось отправить ответ. Нажмите на вариант ещё раз.", "err");
      scheduleRender();
    }
  });
}

function renderParticipant({state, participants, answers}){
  const wrap = document.getElementById("partWrap");
  const myKey = myName ? keyFor(myName) : null;
  const me = myKey ? participants[myKey] : null;
  const isRegistered = !!(me && me.deviceId === myDeviceId);
  const qk = "q" + state.qIndex;
  const myAnswer = isRegistered ? (answers[qk] || {})[myKey] : null;
  const myAnswered = !!myAnswer;
  const q = QUESTIONS[state.qIndex];
  let html = "";
  let slotText = null;

  if(isRegistered && state.phase === "registration") scheduleLimitCheck();

  if(state.phase === "lobby"){
    html = `<div class="waitBox"><div class="pulse"></div><div>Регистрация ещё не открыта. Подождите, пока ведущий начнёт мероприятие.</div></div>`;
  } else if(state.phase === "registration" && !isRegistered){
    const count = Object.keys(participants).length;
    const full = count >= state.limit;
    slotText = "Занято мест: " + count + " / " + state.limit;
    html = `<div class="regCard">
        <div class="lbl">Регистрация</div>
        <div class="ttl">Введите ФИО, чтобы участвовать</div>
        <input id="nameInput" type="text" autocomplete="name" maxlength="60" placeholder="Иван Иванович Иванов" aria-label="ФИО" ${full||regBusy?'disabled':''}>
        <div class="field" style="margin-top:12px"><label for="codeInput">Код с экрана мероприятия</label>
        <input id="codeInput" type="text" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="482 913" aria-label="Код мероприятия" oninput="formatCode(this)" ${full||regBusy?'disabled':''}></div>
        <button class="btn btn-primary fullBtn" onclick="partRegister()" ${full||regBusy?'disabled':''}>${regBusy?'Регистрация…':(full?'Мест не осталось':'Зарегистрироваться')}</button>
        <div class="errMsg" id="regErr" role="alert">${escapeHtml(regError)}</div>
      </div>
      <div class="smallNote" id="slotNote"></div>`;
  } else if(state.phase === "registration" && isRegistered){
    html = `<div class="waitBox"><div class="pulse"></div><div>Вы зарегистрированы как <b>${escapeHtml(me.name || myName)}</b>.<br>Ждите начала первого вопроса.</div></div>`;
  } else if(!isRegistered){
    html = `<div class="waitBox">Регистрация на это мероприятие уже закрыта.</div>`;
  } else if(state.phase === "category" && q){
    html = `<h1 class="catTitle" style="min-height:60vh;display:flex;align-items:center;justify-content:center"><span class="grad">${CATEGORIES[q.cat]}</span></h1>`;
  } else if(state.phase === "question" && q){
    const left = secondsLeft(state);
    const pct = Math.max(0, Math.min(100, left / QUESTION_SECONDS * 100));
    const timer = `<div class="timerSmall ${left<=10?'low':''}" id="partTimer" role="timer">${left}</div>
        <div class="bar" style="margin-top:-6px"><i id="partBar" style="width:${pct}%;transition:width .3s linear"></i></div>`;
    if(myAnswered){
      html = `${timer}
        <div class="qText">${q.q}</div>
        <div class="waitBox" style="padding:24px 10px"><div class="pulse"></div><div>Ответ принят. Ждите окончания времени.</div></div>`;
    } else if(left <= 0){
      html = `<div class="qText">${q.q}</div><div class="waitBox">Время вышло. Ждите результатов.</div>`;
    } else if(partLeft(state)){
      html = `${timer}
        <div class="qText">${q.q}</div>
        <div class="waitBox" style="padding:24px 10px"><div>Вы покидали страницу во время вопроса, поэтому ответ на него не засчитывается. Ждите следующего вопроса.</div></div>`;
    } else {
      if(isMultiQ(q)){
        const picks = multiPicks("q" + state.qIndex);
        html = `${timer}
        <div class="qText">${q.q}</div>
        <div class="smallNote">Можно выбрать несколько вариантов. Отметьте все правильные и нажмите «Отправить ответ». Если не успеете, отмеченное отправится само.</div>
        ${qMediaHtml(q, `<div class="optList">${q.options.map((o,i)=>`<button type="button" role="checkbox" aria-checked="${picks.includes(i)}" class="optBtn${picks.includes(i) ? " picked" : ""}" onclick="partToggle(${i})"><span class="badge">${picks.includes(i) ? ICON.check : LETTERS[i]}</span>${o}</button>`).join("")}</div>`)}
        <button type="button" class="btn btn-primary"${picks.length ? "" : " disabled"} onclick="partSubmitMulti()">Отправить ответ</button>`;
      } else {
        html = `${timer}
        <div class="qText">${q.q}</div>
        ${qMediaHtml(q, `<div class="optList">${q.options.map((o,i)=>`<button class="optBtn" onclick="partAnswer(${i})"><span class="badge">${LETTERS[i]}</span>${o}</button>`).join("")}</div>`)}`;
      }
    }
  } else if(state.phase === "reveal" && q && !hasKeys(q)){
    html = `<div class="waitBox"><div class="pulse"></div><div>Загружаем результат…</div></div>`;
  } else if(state.phase === "reveal" && q){
    const isCorrect = !!myAnswer && isAnswerCorrect(q, myAnswer);
    html = `<div class="resultBanner ${isCorrect ? 'correct' : 'wrong'}">${isCorrect ? ICON.check + "Верно" : ICON.x + (myAnswer ? "Неверно" : "Вы не ответили")}</div>
      <div class="scoreLine">${correctLabel(q)}: ${correctText(q)}</div>`;
  } else if(state.phase === "finished"){
    const lb = leaderboard(participants, answers);
    const row = lb.find(r => r.key === myKey);
    html = `<div class="smallNote">Квиз завершён</div>
      <div class="finalRank grad">#${row ? row.rank : "—"}</div>
      <div class="scoreLine">Ваш итоговый счёт: <b>${row ? row.score : 0}</b></div>`;
  }
  setView(wrap, html, `part-${state.phase}-${state.qIndex}-${isRegistered}`);
  if(slotText !== null){
    const note = document.getElementById("slotNote");
    if(note) note.textContent = slotText;
  }
}

let expiredKey = null;
function updatePartTimer(data){
  const el = document.getElementById("partTimer");
  if(!el || data.state.phase !== "question") return;
  const left = secondsLeft(data.state);
  el.textContent = left;
  el.classList.toggle("low", left <= 10);
  const bar = document.getElementById("partBar");
  if(bar) bar.style.width = Math.max(0, Math.min(100, left / QUESTION_SECONDS * 100)) + "%";
  if(left <= 1) autoSubmitPicks(data.state);
  if(left <= 0){
    const k = data.state.qIndex + ":" + data.state.startedAt;
    if(expiredKey !== k){ expiredKey = k; render(); }
  }
}
let autoSentKey = "";
function autoSubmitPicks(state){
  const k = state.qIndex + ":" + state.startedAt;
  if(autoSentKey === k) return;
  const qk = "q" + state.qIndex, q = QUESTIONS[state.qIndex];
  if(!q || partLeft(state) || !isMultiQ(q) || !myName || (lastData.answers[qk] || {})[keyFor(myName)]) return;
  if(!multiPicks(qk).length) return;
  autoSentKey = k;
  partSubmitMulti();
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

const ID_RE = /^[A-Za-z0-9_-]{1,16}$/;
const MAX_Q_TEXT = 400, MAX_OPT_TEXT = 200;
function blocksFromObj(obj){
  if(!obj || typeof obj !== "object") return null;
  const list = Object.keys(obj).filter(id => ID_RE.test(id)).map(id => {
    const b = obj[id] || {};
    const raw = b.qids ? (Array.isArray(b.qids) ? b.qids : Object.values(b.qids)) : [];
    return { id, order: Number(b.order) || 0, title: String(b.title || ""), qids: raw.filter(x => typeof x === "string" && ID_RE.test(x)) };
  }).sort((a, c) => a.order - c.order || (a.id < c.id ? -1 : 1));
  return list.length ? list : null;
}
function blocksToObj(list){
  const o = {};
  list.forEach((b, i) => { o[b.id] = { order: i + 1, title: b.title, qids: b.qids }; });
  return o;
}
function toIdxList(v){
  const raw = Array.isArray(v) ? v : (v && typeof v === "object" ? Object.values(v) : []);
  return Array.from(new Set(raw.map(Number).filter(Number.isInteger))).sort((a, b) => a - b);
}
function normMusic(m){
  if(!m || typeof m !== "object") return null;
  const url = String(m.url || ""), path = String(m.path || ""), name = String(m.name || "");
  if(!/^https:\/\/(firebasestorage\.googleapis\.com|([a-z0-9.\-]+\.)?storage\.yandexcloud\.net)\//.test(url) || !/^music\/[A-Za-z0-9_\-\/.]+$/.test(path) || !name) return null;
  return { name: name.slice(0, 200), url, path, size: Number(m.size) || 0, type: String(m.type || "") };
}
function normImage(m){
  if(!m || typeof m !== "object") return null;
  const url = String(m.url || ""), path = String(m.path || ""), name = String(m.name || "");
  if(!/^https:\/\/([a-z0-9.\-]+\.)?storage\.yandexcloud\.net\//.test(url) || !/^images\/[A-Za-z0-9_\-\/.]+$/.test(path) || !name) return null;
  return { name: name.slice(0, 200), url, path, size: Number(m.size) || 0, type: String(m.type || "") };
}
function questionFromDoc(id, o){
  if(!o || typeof o !== "object" || typeof o.text !== "string") return null;
  const opts = Array.isArray(o.options) ? o.options : Object.values(o.options || {});
  let corrects = toIdxList(o.corrects);
  if(!corrects.length && Number.isInteger(Number(o.correct))) corrects = [Number(o.correct)];
  return { id, bid: String(o.bid || ""), q: o.text, options: opts.map(String), correct: corrects[0], corrects, multi: o.multi === true || corrects.length > 1, music: normMusic(o.music), image: normImage(o.image), custom: !POOL_BY_ID[id] };
}
function effQuestion(id){
  const fromDb = questionFromDoc(id, (cache.questions || {})[id]);
  if(fromDb) return fromDb;
  const p = POOL_BY_ID[id];
  return p ? { id, bid: "b" + (p.cat + 1), q: p.q, options: p.options.slice(), correct: p.correct, corrects: [p.correct], music: null, image: null, custom: false } : null;
}
function validQ(q, noKeys){
  return !!q && ID_RE.test(q.id) && ID_RE.test(q.bid) && typeof q.q === "string" && !!q.q.trim()
    && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 4 && q.options.every(o => typeof o === "string" && !!o.trim())
    && (noKeys || (Array.isArray(q.corrects) && q.corrects.length >= 1 && q.corrects.every(i => Number.isInteger(i) && i >= 0 && i < q.options.length)));
}
function blockActive(b){ return b.qids.map(effQuestion).filter(q => validQ(q) && q.bid === b.id); }

function bankFromBlocks(list, getQ, noKeys){
  const cats = [], qs = [];
  list.forEach(b => {
    const items = b.qids.map(getQ).filter(q => validQ(q, noKeys) && q.bid === b.id);
    if(!items.length) return;
    const ci = cats.length;
    cats.push(escapeHtml(b.title));
    items.forEach(q => qs.push({ id: q.id, cat: ci, q: escapeHtml(q.q), options: q.options.map(escapeHtml), multi: noKeys ? !!q.multi : q.corrects.length > 1, ...(q.music ? { music: { url: q.music.url, name: q.music.name } } : {}), ...(q.image ? { image: { url: q.image.url } } : {}) }));
  });
  return { cats, qs };
}
function bankSig(bank){
  return bank ? bank.cats.join("\u0001") + "\u0002" + bank.qs.map(q => [q.id, q.cat, q.q, q.options.join("\u0003"), q.multi ? 1 : 0, q.music ? q.music.url : "", q.image ? q.image.url : ""].join("\u0004")).join("\u0005") : "";
}
function applyBank(bank){
  CATEGORIES.length = 0; QUESTIONS.length = 0;
  bank.cats.forEach(c => CATEGORIES.push(c));
  bank.qs.forEach(q => QUESTIONS.push(q));
}
function gameBankToBank(gb){
  if(!gb || typeof gb !== "object") return null;
  const list = blocksFromObj(gb.blocks);
  if(!list || !gb.questions) return null;
  return bankFromBlocks(list, id => questionFromDoc(id, gb.questions[id]), true);
}
dbSub("quiz/gameBank", snap => {
  cache.gameBank = snap.val();
  const bank = gameBankToBank(cache.gameBank);
  applyBank(bank && bank.qs.length ? bank : BUILTIN_BANK);
  bankReady = true;
  scheduleRender();
}, err => { bankReady = true; dbError(err); scheduleRender(); });
setTimeout(() => { if(!bankReady){ bankReady = true; scheduleRender(); } }, 3000);

let blocksListening = false, keysReady = false;
function startBlocksListener(){
  if(blocksListening) return;
  blocksListening = true;
  db.ref("quiz/gameKeys").on("value", snap => {
    const v = snap.val() || {}, keys = {};
    Object.keys(v).forEach(id => { keys[id] = toIdxList(v[id] && v[id].corrects); });
    cache.keys = keys; keysReady = true; scheduleRender();
  }, dbError);
  db.ref("quiz/blocks").on("value", snap => { cache.blocks = snap.val(); scheduleRender(); }, dbError);
  db.ref("quiz/questions").on("value", snap => { cache.questions = snap.val(); scheduleRender(); }, dbError);
  db.ref("quiz/builder").on("value", snap => { cache.builder = snap.val(); builderReady = true; scheduleRender(); },
    err => { console.error(err); cache.builder = null; builderDenied = true; builderReady = true; scheduleRender(); });
}
const blk = { open:false, id:null, view:"list", editId:null, draftId:null, form:null, formOrig:"", err:"", saving:false, renderedLocked:false, musicFile:null, origMusic:null, imageFile:null, origImage:null };
function blocksCurrentList(){ return blocksFromObj(cache.blocks) || DEFAULT_BLOCKS; }
function editingLocked(){ const p = cache.state.phase; return p === "category" || p === "question" || p === "reveal"; }

let syncTried = { sig:"", at:0 };
function adminSyncGameBank(){
  const ph = cache.state.phase;
  if(ph !== "lobby" && ph !== "registration") return;
  if(!keysReady || !builderReady) return;
  const list = gameCompositionList() || blocksCurrentList();
  const live = bankFromBlocks(list, effQuestion);
  if(!live.qs.length) return;
  const questions = {}, keys = {};
  list.forEach(b => blockActive(b).forEach(q => {
    questions[q.id] = { bid: q.bid, text: q.q, options: q.options, multi: q.corrects.length > 1, ...(q.music ? { music: q.music } : {}), ...(q.image ? { image: q.image } : {}) };
    keys[q.id] = { corrects: q.corrects };
  }));
  const keysSig = o => Object.keys(o).sort().map(id => id + ":" + (Array.isArray(o[id]) ? o[id] : o[id].corrects).join(",")).join(";");
  const sig = bankSig(live) + "\u0006" + keysSig(keys);
  if(sig === bankSig(gameBankToBank(cache.gameBank)) + "\u0006" + keysSig(cache.keys)) return;
  if(syncTried.sig === sig && Date.now() - syncTried.at < 10000) return;
  syncTried = { sig, at: Date.now() };
  guard(db.ref("quiz").update({ gameBank: { blocks: blocksToObj(list), questions }, gameKeys: keys }));
}
function adminBlocksTick(){ adminSyncGameBank(); if(blk.open) renderBlockModal(); builderRefresh(); }

function migratedCount(){ return POOL.filter(p => (cache.questions || {})[p.id]).length; }
function isMigrated(){ return !!blocksFromObj(cache.blocks) && migratedCount() === POOL.length; }
function blkAskMigrate(){
  if(editingLocked()){ toast("Редактирование недоступно во время мероприятия.", "err"); return; }
  const need = POOL.length - migratedCount();
  askConfirm({ title:"Перенести вопросы в Firebase?",
    html:`В базу Firebase будут записаны встроенные вопросы (${need} шт.) и состав блоков. Вопросы, которые вы уже исправили, не изменятся. Игра продолжит работать так же.` }, migrateToFirebase);
}
function migrateToFirebase(){
  if(editingLocked()){ toast("Редактирование недоступно во время мероприятия.", "err"); return; }
  const updates = {};
  POOL.forEach(p => {
    if(!(cache.questions || {})[p.id]) updates["questions/" + p.id] = { bid: "b" + (p.cat + 1), text: p.q, options: p.options.slice(), correct: p.correct, corrects: [p.correct] };
  });
  if(!blocksFromObj(cache.blocks)) updates["blocks"] = blocksToObj(DEFAULT_BLOCKS.map(b => ({ ...b, qids: b.qids.slice() })));
  if(!Object.keys(updates).length){ toast("Все вопросы уже хранятся в Firebase.", "ok"); return; }
  db.ref("quiz").update(updates)
    .then(() => toast("Вопросы перенесены в Firebase", "ok"))
    .catch(e => { console.error(e); toast("Не удалось перенести. Проверьте соединение и правила Firebase.", "err"); });
}

function blocksCardHtml(){
  const list = blocksCurrentList();
  const locked = editingLocked();
  const dis = locked ? " disabled" : "";
  const rows = list.map((b, i) =>
    `<div class="miniRow blockWrap"><button type="button" class="blockRow blockMain" onclick="openBlock('${b.id}')"><span class="n">${i + 1}. ${escapeHtml(b.title)}</span><span class="s">${blockActive(b).length}</span></button>`
    + `<span class="rowBtns"><button type="button" class="iconBtn sm"${dis} onclick="blkAskRename('${b.id}')" aria-label="Переименовать блок ${i + 1}">${ICON.edit}</button>`
    + `<button type="button" class="iconBtn sm danger"${locked || list.length <= 1 ? " disabled" : ""} onclick="blkAskDeleteBlock('${b.id}')" aria-label="Удалить блок ${i + 1}">${ICON.trash}</button></span></div>`
  ).join("");
  return `<div class="card"><div class="cardHead"><h3>${ICON.help}Блоки вопросов</h3><button type="button" class="iconBtn primary sm"${dis} onclick="blkAskAddBlock()" aria-label="Добавить блок">${ICON.plus}</button></div>${
    locked ? `<div class="statusPill" style="margin-bottom:12px">Редактирование недоступно во время мероприятия</div>` : ""
  }<div class="miniList">${rows}</div>${builderEntryHtml()}${
    isMigrated()
      ? `<div class="statusPill" style="margin-top:14px">${ICON.check}Все вопросы хранятся в Firebase</div>`
      : `<button type="button" class="btn btn-ghost" style="margin-top:14px"${locked ? " disabled" : ""} onclick="blkAskMigrate()">Перенести вопросы в Firebase</button>`
  }</div>`;
}

const MAX_BLOCK_TITLE = 120;
let inputCb = null, inputValidate = null;
function askInput(o, cb){
  inputCb = cb; inputValidate = o.validate; confirmCb = null;
  const m = document.getElementById("confirmModal");
  m.innerHTML = `<div class="pwCard confirmCard">
    <h2 id="confirmTitle">${escapeHtml(o.title)}</h2>
    <div class="field"><label for="inputVal">${escapeHtml(o.label)}</label><input id="inputVal" type="text" maxlength="${MAX_BLOCK_TITLE}" value="${escapeHtml(o.value || "")}" placeholder="${escapeHtml(o.placeholder || "")}" onkeydown="if(event.key==='Enter'){event.preventDefault();runInput();}"><div class="formErr" id="inputErr" role="alert"></div></div>
    <div class="pwActions"><button type="button" class="btn btn-ghost" onclick="closeConfirm()">Отмена</button><button type="button" class="btn btn-primary" onclick="runInput()">Далее</button></div>
  </div>`;
  m.classList.add("show");
  setTimeout(() => { const i = document.getElementById("inputVal"); if(i){ i.focus(); i.select(); } }, 40);
}
function runInput(){
  const el = document.getElementById("inputVal");
  if(!el) return;
  const v = el.value.trim().replace(/\s+/g, " ");
  const err = inputValidate ? inputValidate(v) : "";
  if(err){ const e = document.getElementById("inputErr"); if(e) e.textContent = err; return; }
  const cb = inputCb;
  closeConfirm();
  if(cb) cb(v);
}
function blockTitleError(v, exceptId){
  if(!v) return "Введите название блока.";
  if(v.length > MAX_BLOCK_TITLE) return "Название длиннее " + MAX_BLOCK_TITLE + " символов.";
  if(blocksCurrentList().some(b => b.id !== exceptId && b.title.trim().toLowerCase() === v.toLowerCase())) return "Блок с таким названием уже есть.";
  return "";
}
function newBlockId(){ return ("n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)).slice(0, 16); }
function blockLockedMsg(){ if(editingLocked()){ toast("Редактирование недоступно во время мероприятия.", "err"); return true; } return false; }

function blkAskAddBlock(){
  if(blockLockedMsg()) return;
  askInput({ title:"Новый блок вопросов", label:"Название блока", placeholder:"Например: Спорт", validate: v => blockTitleError(v, null) }, title => {
    askConfirm({ title:"Добавить блок?", html:`<div class="sumQ">${escapeHtml(title)}</div><p class="confirmNote">Будет создан новый пустой блок. Вопросы в него можно добавить, нажав на блок.</p>` }, () => blkAddBlock(title));
  });
}
function blkAddBlock(title){
  if(blockLockedMsg()) return;
  const id = newBlockId();
  blocksTxn(list => {
    if(list.some(b => b.title.trim().toLowerCase() === title.toLowerCase())) return null;
    list.push({ id, title, qids: [] });
    return list;
  }, "Блок добавлен");
}
function blkAskRename(id){
  if(blockLockedMsg()) return;
  const b = blocksCurrentList().find(x => x.id === id); if(!b) return;
  askInput({ title:"Переименовать блок", label:"Новое название", value:b.title, validate: v => blockTitleError(v, id) }, title => {
    if(title === b.title.trim()){ toast("Название не изменилось.", "ok"); return; }
    askConfirm({ title:"Переименовать блок?", html:`<div class="sumQ">${escapeHtml(b.title)}</div><div class="sumQ" style="color:var(--green)">→ ${escapeHtml(title)}</div><p class="confirmNote">Вопросы блока не изменятся.</p>` }, () => blkRenameBlock(id, title));
  });
}
function blkRenameBlock(id, title){
  if(blockLockedMsg()) return;
  blocksTxn(list => {
    const b = list.find(x => x.id === id);
    if(!b || list.some(x => x.id !== id && x.title.trim().toLowerCase() === title.toLowerCase())) return null;
    b.title = title;
    return list;
  }, "Блок переименован");
}
function blkAskDeleteBlock(id){
  if(blockLockedMsg()) return;
  const list = blocksCurrentList();
  const b = list.find(x => x.id === id); if(!b) return;
  if(list.length <= 1){ toast("Нельзя удалить единственный блок.", "err"); return; }
  const n = blockActive(b).length;
  askConfirm({ title:"Удалить блок?", danger:true,
    html:`<div class="sumQ">${escapeHtml(b.title)}</div><p class="confirmNote">${n ? "Вместе с блоком будут удалены его вопросы: " + n + " шт. " : "В блоке нет вопросов. "}Другие блоки не изменятся. Отменить удаление будет нельзя.</p>` + cfgUseNote(cfgUsing(id)) + `<p class="confirmNote">Это удаление из библиотеки. Чтобы просто не использовать блок в мероприятии, уберите его из текущего квиза в конструкторе.</p>` }, () => blkDeleteBlock(id));
}
function blkDeleteBlock(id){
  if(blockLockedMsg()) return;
  const own = Object.keys(cache.questions || {}).filter(qid => ((cache.questions || {})[qid] || {}).bid === id);
  const musics = own.map(qid => ({ qid, m: normMusic(((cache.questions || {})[qid] || {}).music) })).filter(x => x.m);
  const images = own.map(qid => ({ qid, m: normImage(((cache.questions || {})[qid] || {}).image) })).filter(x => x.m);
  blocksTxn(list => {
    if(list.length <= 1 || !list.some(x => x.id === id)) return null;
    const rest = list.filter(x => x.id !== id);
    if(!rest.some(x => blockActive(x).length)) return null;
    return rest;
  }, "Блок удалён", ok => {
    if(!ok || !own.length) return;
    const up = {};
    own.forEach(qid => { up["questions/" + qid] = null; });
    db.ref("quiz").update(up).catch(e => console.error(e));
    musics.forEach(x => deleteMusicFile(x.m.path, x.qid));
    images.forEach(x => deleteImageFile(x.m.path, x.qid));
  });
}
function openBlock(id){
  if(!blocksCurrentList().some(b => b.id === id)) return;
  blk.open = true; blk.id = id; blk.view = "list"; blk.err = ""; blk.saving = false;
  renderBlockModal(true);
}
function closeBlock(){
  blkClearMusicDraft(); blkClearImageDraft();
  blk.open = false; blk.form = null; blk.musicFile = null; blk.imageFile = null;
  closeConfirm();
  document.getElementById("blockModal").classList.remove("show");
}
function formDirty(){ return !!blk.form && JSON.stringify(blk.form) !== blk.formOrig; }
function requestClose(){
  if(blk.view === "edit" && formDirty()){
    askConfirm({ title:"Закрыть без сохранения?", html:"Введённые изменения будут потеряны.", danger:true }, closeBlock);
    return;
  }
  closeBlock();
}
function blkBack(){
  const toList = () => { blkClearMusicDraft(); blk.musicFile = null; blkClearImageDraft(); blk.imageFile = null; blk.view = "list"; blk.form = null; blk.err = ""; renderBlockModal(true); };
  if(blk.view === "edit" && formDirty()){
    askConfirm({ title:"Выйти без сохранения?", html:"Введённые изменения будут потеряны.", danger:true }, toList);
    return;
  }
  toList();
}

let confirmCb = null;
function askConfirm(o, cb){
  confirmCb = cb;
  const m = document.getElementById("confirmModal");
  m.innerHTML = `<div class="pwCard confirmCard">
    <h2 id="confirmTitle">${escapeHtml(o.title)}</h2>
    <div class="confirmBody">${o.html}</div>
    <div class="pwActions"><button type="button" class="btn btn-ghost" id="confirmCancel" onclick="closeConfirm()">Отмена</button><button type="button" class="btn ${o.danger ? "btn-danger" : "btn-primary"}" onclick="runConfirm()">Подтвердить</button></div>
  </div>`;
  m.classList.add("show");
  setTimeout(() => { const c = document.getElementById("confirmCancel"); if(c) c.focus(); }, 30);
}
function closeConfirm(){ confirmCb = null; document.getElementById("confirmModal").classList.remove("show"); }
function runConfirm(){ const cb = confirmCb; closeConfirm(); if(cb) cb(); }
function qSummaryHtml(q){
  const cs = q.corrects || [q.correct];
  return `<div class="sumQ">${escapeHtml(q.q)}</div><div class="sumOpts">${q.options.map((o, i) =>
    `<div class="sumOpt${cs.includes(i) ? " ok" : ""}">${cs.includes(i) ? ICON.check : '<span class="dot"></span>'}<span>${LETTERS[i]}) ${escapeHtml(o)}</span></div>`).join("")}</div>`;
}

function blocksTxn(mutator, doneMsg, after){
  if(editingLocked()){ toast("Редактирование недоступно во время мероприятия.", "err"); if(after) after(false); return; }
  db.ref("quiz/blocks").transaction(cur => {
    if(editingLocked()) return;
    const list = blocksFromObj(cur) || DEFAULT_BLOCKS.map(b => ({ ...b, qids: b.qids.slice() }));
    const next = mutator(list);
    return next ? blocksToObj(next) : undefined;
  }, (err, committed) => {
    if(err){ console.error(err); toast("Не удалось сохранить. Проверьте соединение и правила Firebase.", "err"); }
    else if(committed && doneMsg) toast(doneMsg, "ok");
    if(after) after(!err && !!committed);
  }, false);
}
function blkAskDelete(qid){
  const q = effQuestion(qid); if(!q) return;
  askConfirm({ title:"Удалить вопрос?", danger:true,
    html:qSummaryHtml(q) + `<p class="confirmNote">Вопрос будет удалён из этого блока. Другие блоки не изменятся.</p>` + cfgUseNote(cfgUsing(q.bid, qid)) + `<p class="confirmNote">Это удаление из библиотеки: вопрос пропадёт и из конфигураций квиза. Чтобы просто не использовать его в мероприятии, уберите его из текущего квиза в конструкторе.</p>` }, () => blkDelete(qid));
}
function blkDelete(qid){
  if(editingLocked()){ toast("Редактирование недоступно во время мероприятия.", "err"); return; }
  const bid = blk.id;
  const q = effQuestion(qid);
  if(!q || q.bid !== bid) return;
  blocksTxn(list => {
    const b = list.find(x => x.id === bid);
    if(!b || !b.qids.includes(qid)) return null;
    b.qids = b.qids.filter(x => x !== qid);
    return list;
  }, "Вопрос удалён", ok => {
    if(ok && (cache.questions || {})[qid]) db.ref("quiz/questions/" + qid).remove().catch(e => console.error(e));
    if(ok && q.music) deleteMusicFile(q.music.path, qid);
    if(ok && q.image) deleteImageFile(q.image.path, qid);
  });
}

function newQuestionId(){ return ("c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)).slice(0, 16); }
function openForm(form, editId){
  if(editingLocked()){ toast("Редактирование недоступно во время мероприятия.", "err"); return; }
  blk.editId = editId; blk.draftId = editId ? null : newQuestionId();
  blk.form = form; blk.formOrig = JSON.stringify(form); blk.err = ""; blk.saving = false; blk.view = "edit";
  blk.musicFile = null; blk.origMusic = form.music ? { ...form.music } : null;
  blk.imageFile = null; blk.origImage = form.image ? { ...form.image } : null;
  renderBlockModal(true);
  setTimeout(() => { const t = document.getElementById("qfText"); if(t) t.focus(); }, 60);
}
function blkNewQuestion(){ openForm({ text:"", options:["", "", "", ""], corrects:[], music:null, image:null }, null); }
function blkEditQuestion(qid){
  const q = effQuestion(qid); if(!q) return;
  openForm({ text:q.q, options:q.options.slice(), corrects:q.corrects.slice(), music:q.music ? { ...q.music } : null, image:q.image ? { ...q.image } : null }, qid);
}
function blkFormText(v){ blk.form.text = v; const c = document.getElementById("qfCount"); if(c) c.textContent = v.length + " / " + MAX_Q_TEXT; }
function blkFormOpt(i, v){ blk.form.options[i] = v; }
function blkToggleCorrect(i){
  const cs = blk.form.corrects;
  blk.form.corrects = cs.includes(i) ? cs.filter(x => x !== i) : cs.concat(i).sort((a, b) => a - b);
  blk.err = ""; renderBlockModal(true);
}
function blkAddOpt(){ if(blk.form.options.length < 4){ blk.form.options.push(""); renderBlockModal(true); } }
function blkAskRemoveOpt(i){
  const f = blk.form;
  if(f.options.length <= 2) return;
  const txt = f.options[i].trim();
  askConfirm({ title:"Удалить вариант ответа?", danger:true,
    html:`<div class="sumQ">${LETTERS[i]}) ${txt ? escapeHtml(txt) : "<i>пустой вариант</i>"}</div>${f.corrects.includes(i) ? '<p class="confirmNote">Этот вариант отмечен как правильный. Отметка тоже будет снята.</p>' : ""}` },
    () => {
      const g = blk.form;
      g.options.splice(i, 1);
      g.corrects = g.corrects.filter(x => x !== i).map(x => x > i ? x - 1 : x);
      renderBlockModal(true);
    });
}
function formError(){
  const f = blk.form, text = f.text.trim(), opts = f.options.map(o => o.trim());
  if(!text) return "Введите текст вопроса.";
  if(text.length > MAX_Q_TEXT) return "Текст вопроса длиннее " + MAX_Q_TEXT + " символов.";
  if(opts.length < 2) return "Нужно минимум два варианта ответа.";
  if(opts.some(o => !o)) return "Заполните все варианты ответа или удалите лишние.";
  if(opts.some(o => o.length > MAX_OPT_TEXT)) return "Вариант ответа длиннее " + MAX_OPT_TEXT + " символов.";
  if(!f.corrects.length) return "Отметьте галочкой хотя бы один правильный ответ.";
  return "";
}
function musicSummaryHtml(){
  const f = blk.form, o = blk.origMusic;
  if(blk.musicFile) return `<p class="confirmNote">Музыка: ♪ ${escapeHtml(blk.musicFile.name)} — будет ${o ? "заменена" : "загружена"}.</p>`;
  if(f.music && !f.music.local) return `<p class="confirmNote">Музыка: ♪ ${escapeHtml(f.music.name)}</p>`;
  if(o && !f.music) return `<p class="confirmNote">Музыка «${escapeHtml(o.name)}» будет удалена из вопроса.</p>`;
  return "";
}
function blkAskSave(){
  if(blk.saving) return;
  const err = formError();
  blk.err = err;
  const el = document.getElementById("qfErr"); if(el) el.textContent = err;
  if(err) return;
  const f = blk.form;
  const q = { q:f.text.trim(), options:f.options.map(o => o.trim()), corrects:f.corrects.slice().sort((a, b) => a - b) };
  askConfirm({ title: blk.editId ? "Сохранить изменения вопроса?" : "Добавить и сохранить новый вопрос?",
    html:qSummaryHtml(q) + musicSummaryHtml() + imageSummaryHtml() + `<p class="confirmNote">${blk.editId ? "Новая версия вопроса заменит прежнюю." : "Вопрос появится в конце списка этого блока."}</p>` }, blkDoSave);
}

const MUSIC_MAX = 20 * 1024 * 1024;
function musicMime(file){
  const n = (file.name || "").toLowerCase();
  if(/\.mp3$/.test(n)) return "audio/mpeg";
  if(/\.wav$/.test(n)) return "audio/wav";
  if(/\.ogg$/.test(n)) return "audio/ogg";
  return /^audio\/(mpeg|mp3|wav|x-wav|wave|ogg)$/.test(file.type || "") ? (file.type === "audio/mp3" ? "audio/mpeg" : file.type) : "";
}
function blkClearMusicDraft(){
  const m = blk.form && blk.form.music;
  if(m && m.local){ try{ URL.revokeObjectURL(m.url); }catch(e){} }
}
function blkPickMusic(input){
  const file = input.files && input.files[0];
  input.value = "";
  if(!file || !blk.form) return;
  if(editingLocked()){ toast("Редактирование недоступно во время мероприятия.", "err"); return; }
  if(!musicMime(file)){ toast("Выберите аудиофайл в формате MP3, WAV или OGG.", "err"); return; }
  if(!file.size){ toast("Файл пустой. Выберите другой файл.", "err"); return; }
  if(file.size > MUSIC_MAX){ toast("Файл слишком большой. Максимум 20 МБ.", "err"); return; }
  blkClearMusicDraft();
  blk.musicFile = file;
  blk.form.music = { name:file.name, url:URL.createObjectURL(file), local:true, size:file.size };
  renderBlockModal(true);
}
function blkAskRemoveMusic(){
  const m = blk.form && blk.form.music; if(!m) return;
  const restore = m.local && blk.origMusic;
  askConfirm({ title:"Удалить музыку у вопроса?", danger:true,
    html:`<div class="sumQ">♪ ${escapeHtml(m.name)}</div><p class="confirmNote">${
      m.local ? (restore ? "Выбранный файл будет убран, останется прежняя музыка." : "Выбранный файл будет убран, ничего не загружено.")
              : "Музыка будет удалена из вопроса, а файл из хранилища — после нажатия «Сохранить». Сам вопрос не изменится."}</p>` }, () => {
    blkClearMusicDraft();
    blk.musicFile = null;
    blk.form.music = restore ? { ...blk.origMusic } : null;
    renderBlockModal(true);
  });
}
function musicErrorText(e){
  const c = e && e.code ? String(e.code) : "";
  if(c === "music/not-configured") return "Хранилище музыки не подключено: в файле не указан адрес функции Yandex Cloud (MUSIC_API_URL).";
  const why = e && e.reason ? " Причина: " + e.reason + "." : "";
  if(c === "music/unauthenticated" || c === "unauthorized") return "Нет доступа к загрузке музыки. Выйдите из панели ведущего и войдите заново." + why;
  if(c === "auth-network") return "Функция Yandex Cloud не смогла проверить вход ведущего." + why;
  if(c === "music/network") return "Не удалось загрузить музыку: нет соединения. Попробуйте ещё раз.";
  if(/^music\/put-4/.test(c)) return "Хранилище Yandex Cloud не приняло файл. Проверьте настройки доступа к хранилищу.";
  return "Не удалось загрузить музыку. Попробуйте ещё раз.";
}
function musicApi(payload){
  if(!MUSIC_API_URL) return Promise.reject(Object.assign(new Error("music api url"), { code:"music/not-configured" }));
  const user = auth.currentUser;
  if(!user || user.isAnonymous) return Promise.reject(Object.assign(new Error("not signed in"), { code:"music/unauthenticated", reason:"на этом устройстве нет входа ведущего Firebase (вход потерян или страница открыта без пароля)" }));
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = setTimeout(() => { if(ctl) ctl.abort(); }, 25000);
  return user.getIdToken().then(token => fetch(MUSIC_API_URL, { method:"POST", headers:{ "Content-Type":"text/plain" }, body:JSON.stringify({ ...payload, token }), signal: ctl ? ctl.signal : undefined }))
    .catch(e => { clearTimeout(timer); throw (e && e.code ? e : Object.assign(new Error("network"), { code: (e && e.name === "AbortError") ? "music/timeout" : "music/network" })); })
    .then(res => res.json().catch(() => null).then(data => {
      clearTimeout(timer);
      if(!res.ok || !data || data.error) throw Object.assign(new Error((data && data.error) || ("HTTP " + res.status)), { code: (data && data.code) || ("music/http-" + res.status), reason: data && data.reason });
      return data;
    }));
}
function putMusicFile(url, file, type, onProgress){
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", type);
    x.upload.onprogress = e => { if(e.lengthComputable && onProgress) onProgress(Math.round(e.loaded / e.total * 100)); };
    x.onload = () => (x.status >= 200 && x.status < 300) ? resolve() : reject(Object.assign(new Error("PUT " + x.status), { code:"music/put-" + x.status }));
    x.onerror = () => reject(Object.assign(new Error("network"), { code:"music/network" }));
    x.send(file);
  });
}
function uploadMusic(id, file, onProgress){
  const type = musicMime(file);
  return musicApi({ op:"sign-upload", qid:id, name:file.name, type, size:file.size })
    .then(r => putMusicFile(r.uploadUrl, file, type, onProgress).then(() => ({ name:file.name, url:r.publicUrl, path:r.path, size:file.size, type })));
}
function musicInUse(path, exceptQid){
  const qs = cache.questions || {};
  return Object.keys(qs).some(id => id !== exceptQid && ((normMusic((qs[id] || {}).music)) || {}).path === path);
}
function deleteMusicFile(path, exceptQid){
  if(!MUSIC_API_URL || !path || musicInUse(path, exceptQid)) return;
  musicApi({ op:"delete", path }).catch(e => console.warn("Не удалось удалить файл музыки:", e));
}
function setSaveLabel(text){ const b = document.getElementById("qfSaveBtn"); if(b) b.textContent = text; }

const IMAGE_MAX = 5 * 1024 * 1024;
function imageMime(file){
  const n = (file.name || "").toLowerCase();
  if(/\.jpe?g$/.test(n)) return "image/jpeg";
  if(/\.png$/.test(n)) return "image/png";
  if(/\.webp$/.test(n)) return "image/webp";
  return "";
}
function blkClearImageDraft(){
  const m = blk.form && blk.form.image;
  if(m && m.local){ try{ URL.revokeObjectURL(m.url); }catch(e){} }
}
function blkPickImage(input){
  const file = input.files && input.files[0];
  input.value = "";
  if(!file || !blk.form) return;
  if(editingLocked()){ toast("Редактирование недоступно во время мероприятия.", "err"); return; }
  if(!imageMime(file)){ toast("Выберите изображение в формате JPG, JPEG, PNG или WEBP.", "err"); return; }
  if(!file.size){ toast("Файл пустой. Выберите другой файл.", "err"); return; }
  if(file.size > IMAGE_MAX){ toast("Файл слишком большой. Максимум 5 МБ.", "err"); return; }
  blkClearImageDraft();
  blk.imageFile = file;
  blk.form.image = { name:file.name, url:URL.createObjectURL(file), local:true, size:file.size };
  renderBlockModal(true);
}
function blkAskRemoveImage(){
  const m = blk.form && blk.form.image; if(!m) return;
  const restore = m.local && blk.origImage;
  askConfirm({ title:"Удалить изображение у вопроса?", danger:true,
    html:`<div class="sumQ">${escapeHtml(m.name)}</div><p class="confirmNote">${
      m.local ? (restore ? "Выбранный файл будет убран, останется прежнее изображение." : "Выбранный файл будет убран, ничего не загружено.")
              : "Изображение будет удалено из вопроса, а файл из хранилища — после нажатия «Сохранить». Сам вопрос не изменится."}</p>` }, () => {
    blkClearImageDraft();
    blk.imageFile = null;
    blk.form.image = restore ? { ...blk.origImage } : null;
    renderBlockModal(true);
  });
}
function imageErrorText(e){
  const c = e && e.code ? String(e.code) : "";
  if(c === "music/not-configured") return "Хранилище не подключено: в файле не указан адрес функции Yandex Cloud (MUSIC_API_URL).";
  const why = e && e.reason ? " Причина: " + e.reason + "." : "";
  if(c === "music/unauthenticated" || c === "unauthorized") return "Нет доступа к загрузке изображения. Выйдите из панели ведущего и войдите заново." + why;
  if(c === "auth-network") return "Функция Yandex Cloud не смогла проверить вход ведущего." + why;
  if(c === "bad-type" || c === "bad-op") return "Функция Yandex Cloud ещё не обновлена для изображений: загрузите в неё новую версию index.js.";
  if(c === "music/network") return "Не удалось загрузить изображение: нет соединения. Попробуйте ещё раз.";
  if(/^music\/put-4/.test(c)) return "Хранилище Yandex Cloud не приняло файл. Проверьте настройки доступа к хранилищу.";
  return "Не удалось загрузить изображение. Попробуйте ещё раз.";
}
function uploadImage(id, file, onProgress){
  const type = imageMime(file);
  return musicApi({ op:"sign-upload", kind:"image", qid:id, name:file.name, type, size:file.size })
    .then(r => putMusicFile(r.uploadUrl, file, type, onProgress).then(() => ({ name:file.name, url:r.publicUrl, path:r.path, size:file.size, type })));
}
function imageInUse(path, exceptQid){
  const qs = cache.questions || {};
  return Object.keys(qs).some(id => id !== exceptQid && ((normImage((qs[id] || {}).image)) || {}).path === path);
}
function deleteImageFile(path, exceptQid){
  if(!MUSIC_API_URL || !path || imageInUse(path, exceptQid)) return;
  musicApi({ op:"delete", path }).catch(e => console.warn("Не удалось удалить файл изображения:", e));
}
function imageSummaryHtml(){
  const f = blk.form, o = blk.origImage;
  if(blk.imageFile) return `<p class="confirmNote">Изображение: ${escapeHtml(blk.imageFile.name)} — будет ${o ? "заменено" : "загружено"}.</p>`;
  if(f.image && !f.image.local) return `<p class="confirmNote">Изображение: ${escapeHtml(f.image.name)}</p>`;
  if(o && !f.image) return `<p class="confirmNote">Изображение «${escapeHtml(o.name)}» будет удалено из вопроса.</p>`;
  return "";
}
function qMediaHtml(q, inner){
  if(!q.image) return inner;
  return `<div class="qMedia"><div class="qMediaImg"><img src="${escapeHtml(q.image.url)}" alt="Изображение к вопросу" decoding="async" onerror="imgFail(this)"></div>${inner}</div>`;
}
function imgFail(img){ const w = img.closest(".qMedia"); if(w){ w.classList.add("noImg"); projFit(); } }


function blkDoSave(){
  if(blk.saving) return;
  if(editingLocked()){ toast("Редактирование недоступно во время мероприятия.", "err"); return; }
  if(formError()) return;
  const f = blk.form, bid = blk.id, isNew = !blk.editId;
  const id = isNew ? blk.draftId : blk.editId;
  const existing = isNew ? null : effQuestion(id);
  const corrects = f.corrects.slice().sort((a, b) => a - b);
  const orig = blk.origMusic, file = blk.musicFile;
  const imgOrig = blk.origImage, imgFile = blk.imageFile;
  let music = f.music && !f.music.local ? f.music : null;
  let image = f.image && !f.image.local ? f.image : null;
  let uploaded = null, imgUploaded = null, docWritten = false;
  blk.saving = true; renderBlockModal(true);
  (file ? uploadMusic(id, file, pct => setSaveLabel("Загрузка музыки… " + pct + "%")).then(m => { uploaded = m; music = m; }) : Promise.resolve())
    .then(() => imgFile ? uploadImage(id, imgFile, pct => setSaveLabel("Загрузка изображения… " + pct + "%")).then(m => { imgUploaded = m; image = m; }) : null)
    .then(() => {
      const doc = { bid: existing ? existing.bid : bid, text:f.text.trim(), options:f.options.map(o => o.trim()), correct:corrects[0], corrects };
      if(music) doc.music = { name:music.name, url:music.url, path:music.path, size:music.size || 0, type:music.type || "" };
      if(image) doc.image = { name:image.name, url:image.url, path:image.path, size:image.size || 0, type:image.type || "" };
      return db.ref("quiz/questions/" + id).set(doc);
    })
    .then(() => { docWritten = true; return new Promise(res => {
      blocksTxn(list => {
        if(isNew){
          const b = list.find(x => x.id === bid);
          if(!b) return null;
          if(!b.qids.includes(id)) b.qids = b.qids.concat(id);
        }
        return list;
      }, null, res);
    }); })
    .then(ok => {
      blk.saving = false;
      if(ok === false){ toast("Не удалось сохранить вопрос в блок.", "err"); renderBlockModal(true); return; }
      if(orig && (!music || music.path !== orig.path)) deleteMusicFile(orig.path, id);
      if(imgOrig && (!image || image.path !== imgOrig.path)) deleteImageFile(imgOrig.path, id);
      const mus = uploaded ? (orig ? " Музыка заменена." : " Музыка загружена.") : (orig && !music ? " Музыка удалена." : "");
      const img = imgUploaded ? (imgOrig ? " Изображение заменено." : " Изображение загружено.") : (imgOrig && !image ? " Изображение удалено." : "");
      toast((isNew ? "Вопрос сохранён и добавлен в блок." : "Изменения вопроса сохранены.") + mus + img, "ok");
      blkClearMusicDraft(); blk.musicFile = null; blkClearImageDraft(); blk.imageFile = null;
      blk.view = "list"; blk.form = null; renderBlockModal(true);
    })
    .catch(e => {
      console.error(e); blk.saving = false;
      if(uploaded && !docWritten) deleteMusicFile(uploaded.path, id);
      if(imgUploaded && !docWritten) deleteImageFile(imgUploaded.path, id);
      toast(file && !uploaded ? musicErrorText(e) : (imgFile && !imgUploaded ? imageErrorText(e) : "Не удалось сохранить вопрос. Проверьте соединение и правила Firebase."), "err");
      renderBlockModal(true);
    });
}

function musicSectionHtml(f, dis){
  const m = f.music;
  const state = !m ? `<div class="musicState off">Музыка не добавлена</div>`
    : `<div class="musicState on">${ICON.music}<span class="musicName">${escapeHtml(m.name)}</span><span class="tagMine">${m.local ? "будет загружена при сохранении" : "прикреплена"}</span></div>`;
  const player = m ? `<audio class="musicPlayer" controls preload="metadata" src="${escapeHtml(m.url)}"></audio>` : "";
  const pick = `document.getElementById('musicFile').click()`;
  const btns = m
    ? `<button type="button" class="btn btn-ghost"${dis} onclick="${pick}">Заменить</button><button type="button" class="btn btn-ghost dangerText"${dis} onclick="blkAskRemoveMusic()">${ICON.trash}Удалить музыку</button>`
    : `<button type="button" class="btn btn-ghost"${dis} onclick="${pick}">${ICON.plus}Загрузить музыку</button>`;
  return `<div class="field musicBox"><label>Музыка к вопросу</label>${state}${player}<div class="musicBtns">${btns}</div>
    <div class="optHint">MP3, WAV или OGG, до 20 МБ. Музыка звучит только на вкладке «Экран».</div>
    <input type="file" id="musicFile" hidden accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg" onchange="blkPickMusic(this)"></div>`;
}
function imageSectionHtml(f, dis){
  const m = f.image;
  const state = !m ? `<div class="musicState off">Изображение не добавлено</div>`
    : `<div class="musicState on"><span class="musicName">${escapeHtml(m.name)}</span><span class="tagMine">${m.local ? "будет загружено при сохранении" : "прикреплено"}</span></div>`;
  const preview = m ? `<div class="imgPreviewBox"><img class="imgPreview" src="${escapeHtml(m.url)}" alt="Предпросмотр изображения" onerror="this.parentNode.classList.add('bad')"><div class="imgPreviewErr">Не удалось показать изображение</div></div>` : "";
  const pick = `document.getElementById('imageFile').click()`;
  const btns = m
    ? `<button type="button" class="btn btn-ghost"${dis} onclick="${pick}">Заменить</button><button type="button" class="btn btn-ghost dangerText"${dis} onclick="blkAskRemoveImage()">${ICON.trash}Удалить изображение</button>`
    : `<button type="button" class="btn btn-ghost"${dis} onclick="${pick}">${ICON.plus}Загрузить изображение</button>`;
  return `<div class="field musicBox"><label>Изображение к вопросу</label>${state}${preview}<div class="musicBtns">${btns}</div>
    <div class="optHint">JPG, JPEG, PNG или WEBP, до 5 МБ. Изображение показывается на «Экране» и у участников рядом с вариантами ответа.</div>
    <input type="file" id="imageFile" hidden accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onchange="blkPickImage(this)"></div>`;
}
function renderBlockModal(force){
  const modal = document.getElementById("blockModal");
  if(!blk.open){ modal.classList.remove("show"); return; }
  const list = blocksCurrentList();
  const b = list.find(x => x.id === blk.id);
  if(!b){ closeBlock(); return; }
  const locked = editingLocked();
  if(!force && blk.view === "edit" && blk.renderedLocked === locked) return;
  blk.renderedLocked = locked;
  const dis = locked ? " disabled" : "";
  const note = locked ? "Редактирование недоступно во время мероприятия." : "Блок можно менять до начала и после завершения мероприятия.";
  let inner;
  if(blk.view === "edit"){
    const f = blk.form;
    const rows = f.options.map((o, i) => {
      const on = f.corrects.includes(i);
      return `<div class="optEdit"><button type="button" role="checkbox" aria-checked="${on}" class="correctBtn${on ? " on" : ""}" aria-label="Вариант ${LETTERS[i]} правильный"${dis} onclick="blkToggleCorrect(${i})">${on ? ICON.check : LETTERS[i]}</button>`
        + `<input type="text" maxlength="${MAX_OPT_TEXT}" value="${escapeHtml(o)}" placeholder="Вариант ${LETTERS[i]}" aria-label="Текст варианта ${LETTERS[i]}"${dis} oninput="blkFormOpt(${i},this.value)">`
        + `<button type="button" class="iconBtn danger" aria-label="Удалить вариант ${LETTERS[i]}"${f.options.length <= 2 || locked ? " disabled" : ""} onclick="blkAskRemoveOpt(${i})">${ICON.trash}</button></div>`;
    }).join("");
    inner = `<div class="rowSplit"><span class="lbl">${blk.editId ? "Редактирование вопроса" : "Новый вопрос"}</span><button type="button" class="iconBtn" onclick="blkBack()" aria-label="Назад к списку">${ICON.back}</button></div>
      <div class="blockList formArea">
        <div class="field"><label for="qfText">Текст вопроса</label><textarea id="qfText" maxlength="${MAX_Q_TEXT}" rows="3" placeholder="Введите вопрос"${dis} oninput="blkFormText(this.value)">${escapeHtml(f.text)}</textarea><div class="charCount" id="qfCount">${f.text.length} / ${MAX_Q_TEXT}</div></div>
        <div class="field"><label>Варианты ответа</label><div class="optHint">Поставьте галочку напротив правильного ответа. Можно отметить несколько: засчитывается любой из отмеченных.</div>${rows}
          <button type="button" class="btn btn-ghost addOptBtn"${f.options.length >= 4 || locked ? " disabled" : ""} onclick="blkAddOpt()">${ICON.plus}Добавить вариант</button></div>
        ${musicSectionHtml(f, dis)}
        ${imageSectionHtml(f, dis)}
        <div class="formErr" id="qfErr" role="alert">${escapeHtml(blk.err)}</div>
      </div>`;
  } else {
    const items = blockActive(b);
    const cards = items.map((q, i) =>
      `<div class="qCard"><div class="qHead"><span class="qNum">${i + 1}</span><span class="qText">${escapeHtml(q.q)}${q.custom ? ' <span class="tagMine">свой</span>' : ""}${q.music ? ' <span class="tagMine tagMusic" title="К вопросу прикреплена музыка">♪ музыка</span>' : ""}${q.image ? ' <span class="tagMine" title="К вопросу прикреплено изображение">изображение</span>' : ""}</span>`
      + `<span class="rowBtns"><button type="button" class="iconBtn"${dis} onclick="blkEditQuestion('${q.id}')" aria-label="Редактировать вопрос ${i + 1}">${ICON.edit}</button>`
      + `<button type="button" class="iconBtn danger"${dis} onclick="blkAskDelete('${q.id}')" aria-label="Удалить вопрос ${i + 1}">${ICON.trash}</button></span></div>`
      + `<div class="qOpts">${q.options.map((o, k) => `<div class="qOpt${q.corrects.includes(k) ? " ok" : ""}">${q.corrects.includes(k) ? ICON.check : '<span class="dot"></span>'}<span>${LETTERS[k]}) ${escapeHtml(o)}</span></div>`).join("")}</div></div>`
    ).join("");
    inner = `<button type="button" class="btn btn-primary newQBtn"${dis} onclick="blkNewQuestion()">${ICON.plus}Добавить вопрос</button>
      <div class="lbl sub">Вопросов в блоке: ${items.length}</div>
      ${cards ? `<div class="blockList">${cards}</div>` : `<div class="empty">В этом блоке пока нет вопросов. Нажмите «Добавить вопрос».</div>`}`;
  }
  const footer = blk.view === "edit"
    ? `<div class="pwActions"><button type="button" class="btn btn-ghost" onclick="blkBack()">Отмена</button><button type="button" class="btn btn-primary" id="qfSaveBtn"${dis || (blk.saving ? " disabled" : "")} onclick="blkAskSave()">${blk.saving ? "Сохранение…" : "Сохранить"}</button></div>`
    : `<div class="pwActions"><button type="button" class="btn btn-ghost" onclick="requestClose()">Закрыть</button></div>`;
  modal.innerHTML = `<div class="pwCard blockCard"><h2 id="blockTitle">${escapeHtml(b.title)}</h2><p>${note}</p>${inner}${footer}</div>`;
  modal.classList.add("show");
}
document.addEventListener("keydown", e => {
  if(e.key !== "Escape") return;
  if(confirmCb){ closeConfirm(); return; }
  if(blk.open) requestClose();
  else if(cq.open && !document.getElementById("confirmModal").classList.contains("show")) requestBuilderClose();
});

let builderReady = false, builderDenied = false;
const cq = { open:false, cid:null, title:"", items:[], orig:"[]", expanded:{}, drag:null, sig:"" };
function newCfgId(){ return ("k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)).slice(0, 16); }
function cfgFromObj(id, o){
  if(!ID_RE.test(id) || !o || typeof o !== "object") return null;
  const raw = o.items ? (Array.isArray(o.items) ? o.items : Object.values(o.items)) : [];
  const items = [], seen = {};
  raw.forEach(it => {
    if(!it || typeof it.bid !== "string" || !ID_RE.test(it.bid) || seen[it.bid]) return;
    seen[it.bid] = true;
    const q = it.qids ? (Array.isArray(it.qids) ? it.qids : Object.values(it.qids)) : [];
    items.push({ bid: it.bid, qids: Array.from(new Set(q.filter(x => typeof x === "string" && ID_RE.test(x)))) });
  });
  return { id, title: String(o.title || "").slice(0, MAX_BLOCK_TITLE), order: Number(o.order) || 0, items };
}
function builderConfigs(){
  const c = (cache.builder && cache.builder.configs) || {};
  return Object.keys(c).map(id => cfgFromObj(id, c[id])).filter(Boolean).sort((a, b) => a.order - b.order || (a.title < b.title ? -1 : 1));
}
function builderActiveId(){ const a = cache.builder && cache.builder.active; return typeof a === "string" && ID_RE.test(a) ? a : null; }
function builderActive(){ const id = builderActiveId(); return id ? (builderConfigs().find(c => c.id === id) || null) : null; }
function cfgToList(items){
  const lib = blocksCurrentList(), out = [];
  items.forEach(it => {
    const b = lib.find(x => x.id === it.bid); if(!b) return;
    out.push({ id: b.id, title: b.title, qids: it.qids.filter(id => b.qids.includes(id)) });
  });
  return out;
}
function gameCompositionList(){
  if(!builderReady) return null;
  const cfg = builderActive();
  if(!cfg) return blocksFromObj(cache.blocks);
  const list = cfgToList(cfg.items);
  return list.some(b => blockActive(b).length) ? list : null;
}
function cfgUsing(bid, qid){ return builderConfigs().filter(c => c.items.some(it => it.bid === bid && (!qid || it.qids.includes(qid)))); }
function cfgUseNote(list){ return list.length ? `<p class="confirmNote">Используется в конфигурациях квиза: ${list.map(c => escapeHtml(c.title)).join(", ")}.</p>` : ""; }
function cfgTitleError(v, exceptId){
  if(!v) return "Введите название конфигурации.";
  if(v.length > MAX_BLOCK_TITLE) return "Название длиннее " + MAX_BLOCK_TITLE + " символов.";
  if(builderConfigs().some(c => c.id !== exceptId && c.title.trim().toLowerCase() === v.toLowerCase())) return "Конфигурация с таким названием уже есть.";
  return "";
}
function builderFail(e, what){ console.error(e); toast("Не удалось " + what + ". Проверьте правила Firebase: нужен узел quiz/builder.", "err"); }
function builderEntryHtml(){
  const a = builderActive();
  return `<div class="statusPill" style="margin-top:14px">${ICON.check}В игре: ${a ? escapeHtml(a.title) : "вся библиотека"}</div>`
    + `<button type="button" class="btn btn-primary" style="margin-top:10px;width:100%" onclick="openBuilder()">${ICON.edit}Конструктор квиза</button>`;
}

function cqDirty(){ return JSON.stringify(cq.items) !== cq.orig; }
function cqLibBlock(bid){ return blocksCurrentList().find(b => b.id === bid) || null; }
function cqItem(bid){ return cq.items.find(i => i.bid === bid) || null; }
function cqClone(items){ return items.map(it => ({ bid: it.bid, qids: it.qids.slice() })); }
function cqCleanItems(){
  const out = [];
  cq.items.forEach(it => {
    const b = cqLibBlock(it.bid); if(!b) return;
    const have = blockActive(b).map(q => q.id);
    const ids = it.qids.filter(id => have.includes(id));
    if(ids.length) out.push({ bid: it.bid, qids: ids });
  });
  return out;
}
function cqStats(items){
  let blocks = 0, qs = 0;
  cfgToList(items).forEach(b => { const n = blockActive(b).length; if(n){ blocks++; qs += n; } });
  return { blocks, qs };
}
function cqLoad(c){ cq.cid = c.id; cq.title = c.title; cq.items = cqClone(c.items); cq.orig = JSON.stringify(cq.items); }
function cqReset(){ cq.cid = null; cq.title = ""; cq.items = []; cq.orig = "[]"; }
function cqGuardDirty(fn){
  if(!cqDirty()){ fn(); return; }
  askConfirm({ title:"Есть несохранённые изменения", danger:true, html:"Изменения в текущем квизе будут потеряны. Библиотека вопросов не изменится." }, fn);
}
function openBuilder(){
  cq.open = true; cq.sig = "";
  if(!cq.cid && !cq.items.length){ const a = builderActive(); if(a) cqLoad(a); }
  renderBuilder();
}
function closeBuilder(){ cq.open = false; cq.drag = null; cqReset(); const m = document.getElementById("builderModal"); if(m) m.classList.remove("show"); }
function requestBuilderClose(){
  if(cqDirty()){ askConfirm({ title:"Закрыть без сохранения?", danger:true, html:"Несохранённые изменения в текущем квизе будут потеряны. Библиотека вопросов не изменится." }, closeBuilder); return; }
  closeBuilder();
}
function cqAskNew(){ cqGuardDirty(() => { cqReset(); renderBuilder(); }); }
function cqAskOpen(id){
  if(id === cq.cid) return;
  cqGuardDirty(() => { const c = builderConfigs().find(x => x.id === id); if(c){ cqLoad(c); renderBuilder(); } });
}
function bToggleLib(bid){ cq.expanded[bid] = !cq.expanded[bid]; renderBuilder(); }

function cqAddBlock(bid, targetBid, before){
  if(blockLockedMsg()) return;
  const b = cqLibBlock(bid); if(!b) return;
  const ids = blockActive(b).map(q => q.id);
  if(!ids.length){ toast("В этом блоке нет вопросов.", "err"); return; }
  const it = cqItem(bid);
  if(it){
    const add = ids.filter(id => !it.qids.includes(id));
    if(!add.length){ toast("Все вопросы этого блока уже в квизе.", "ok"); return; }
    it.qids = it.qids.concat(add);
  } else {
    const at = targetBid ? cq.items.findIndex(x => x.bid === targetBid) : -1;
    const n = { bid, qids: ids };
    if(at >= 0) cq.items.splice(before ? at : at + 1, 0, n); else cq.items.push(n);
  }
  renderBuilder();
}
function cqAddQuestion(bid, qid, targetQid, before){
  if(blockLockedMsg()) return;
  const b = cqLibBlock(bid), q = effQuestion(qid);
  if(!b || !q || q.bid !== bid || !blockActive(b).some(x => x.id === qid)) return;
  let it = cqItem(bid);
  if(it && it.qids.includes(qid)){ toast("Этот вопрос уже в квизе.", "ok"); return; }
  if(!it){ it = { bid, qids: [] }; cq.items.push(it); }
  const at = targetQid ? it.qids.indexOf(targetQid) : -1;
  if(at >= 0) it.qids.splice(before ? at : at + 1, 0, qid); else it.qids.push(qid);
  renderBuilder();
}
function cqAskRemoveBlock(bid){
  if(blockLockedMsg()) return;
  const it = cqItem(bid), b = cqLibBlock(bid); if(!it) return;
  const n = b ? blockActive(b).filter(q => it.qids.includes(q.id)).length : 0;
  askConfirm({ title:"Убрать блок из текущего квиза?",
    html:`<div class="sumQ">${escapeHtml(b ? b.title : "Блок")}</div><p class="confirmNote">Блок и его вопросы в квизе (${n} шт.) будут убраны из текущего квиза. В библиотеке они останутся: ничего не удаляется.</p>` }, () => cqRemoveBlock(bid));
}
function cqRemoveBlock(bid){
  if(blockLockedMsg()) return;
  cq.items = cq.items.filter(i => i.bid !== bid);
  renderBuilder();
}
function cqAskRemoveQuestion(bid, qid){
  if(blockLockedMsg()) return;
  const q = effQuestion(qid), it = cqItem(bid); if(!q || !it) return;
  askConfirm({ title:"Убрать вопрос из текущего квиза?",
    html:qSummaryHtml(q) + `<p class="confirmNote">Вопрос будет убран только из текущего квиза. В библиотеке он останется.${it.qids.length <= 1 ? " Это последний вопрос своего блока в квизе, поэтому блок тоже будет убран из квиза." : ""}</p>` }, () => cqRemoveQuestion(bid, qid));
}
function cqRemoveQuestion(bid, qid){
  if(blockLockedMsg()) return;
  const it = cqItem(bid); if(!it) return;
  it.qids = it.qids.filter(x => x !== qid);
  if(!it.qids.length) cq.items = cq.items.filter(i => i.bid !== bid);
  renderBuilder();
}
function cqMoveBlock(bid, targetBid, before){
  if(blockLockedMsg() || bid === targetBid) return;
  const from = cq.items.findIndex(i => i.bid === bid); if(from < 0) return;
  const it = cq.items.splice(from, 1)[0];
  const at = cq.items.findIndex(i => i.bid === targetBid);
  if(at < 0) cq.items.push(it); else cq.items.splice(before ? at : at + 1, 0, it);
  renderBuilder();
}
function cqMoveQuestion(bid, qid, targetQid, before){
  if(blockLockedMsg() || qid === targetQid) return;
  const it = cqItem(bid); if(!it || !it.qids.includes(qid) || !it.qids.includes(targetQid)) return;
  it.qids = it.qids.filter(x => x !== qid);
  const at = it.qids.indexOf(targetQid);
  it.qids.splice(before ? at : at + 1, 0, qid);
  renderBuilder();
}

function cqSumHtml(title, items){
  const s = cqStats(items);
  return `<div class="sumQ">${escapeHtml(title)}</div><div class="sumOpts"><div class="sumOpt"><span class="dot"></span><span>Блоков: ${s.blocks}</span></div><div class="sumOpt"><span class="dot"></span><span>Вопросов: ${s.qs}</span></div></div>`;
}
function cqAskSave(){
  if(blockLockedMsg()) return;
  const items = cqCleanItems();
  if(!items.length){ toast("Добавьте в квиз хотя бы один вопрос.", "err"); return; }
  const saved = cq.cid ? builderConfigs().find(c => c.id === cq.cid) : null;
  if(saved){
    askConfirm({ title:"Перезаписать конфигурацию?", html:cqSumHtml(saved.title, items) + `<p class="confirmNote">Сохранённая конфигурация будет заменена текущим составом. Библиотека вопросов не изменится.</p>` }, () => cqSave(saved.id, saved.title));
    return;
  }
  askInput({ title:"Сохранить конфигурацию", label:"Название конфигурации", placeholder:"Например: Короткий квиз для школьников", validate: v => cfgTitleError(v, null) }, title => {
    askConfirm({ title:"Сохранить конфигурацию?", html:cqSumHtml(title, items) + `<p class="confirmNote">Будет создана новая конфигурация. Вопросы не копируются: в ней хранятся только ссылки на блоки и вопросы библиотеки.</p>` }, () => cqSave(newCfgId(), title));
  });
}
function cqSave(id, title){
  if(blockLockedMsg()) return;
  const items = cqCleanItems();
  if(!items.length){ toast("Добавьте в квиз хотя бы один вопрос.", "err"); return; }
  const prev = builderConfigs().find(c => c.id === id);
  db.ref("quiz/builder/configs/" + id).set({ title, order: prev ? prev.order : Date.now(), items: cqClone(items) })
    .then(() => { cq.cid = id; cq.title = title; cq.items = cqClone(items); cq.orig = JSON.stringify(cq.items); toast("Конфигурация сохранена", "ok"); renderBuilder(); })
    .catch(e => builderFail(e, "сохранить конфигурацию"));
}
function cqAskCopy(){
  if(blockLockedMsg()) return;
  const src = cq.cid ? builderConfigs().find(c => c.id === cq.cid) : null; if(!src) return;
  askInput({ title:"Копия конфигурации", label:"Название копии", value:("Копия — " + src.title).slice(0, MAX_BLOCK_TITLE), validate: v => cfgTitleError(v, null) }, title => {
    askConfirm({ title:"Создать копию?", html:cqSumHtml(title, src.items) + `<p class="confirmNote">Будет создана новая конфигурация с тем же составом. Исходная конфигурация и библиотека не изменятся.</p>` }, () => cqCopy(src.id, title));
  });
}
function cqCopy(srcId, title){
  if(blockLockedMsg()) return;
  const src = builderConfigs().find(c => c.id === srcId); if(!src) return;
  const id = newCfgId();
  db.ref("quiz/builder/configs/" + id).set({ title, order: Date.now(), items: cqClone(src.items) })
    .then(() => { cqLoad({ id, title, items: src.items }); toast("Копия создана", "ok"); renderBuilder(); })
    .catch(e => builderFail(e, "создать копию"));
}
function cqAskRename(){
  if(blockLockedMsg()) return;
  const c = cq.cid ? builderConfigs().find(x => x.id === cq.cid) : null; if(!c) return;
  askInput({ title:"Переименовать конфигурацию", label:"Новое название", value:c.title, validate: v => cfgTitleError(v, c.id) }, title => {
    if(title === c.title.trim()){ toast("Название не изменилось.", "ok"); return; }
    askConfirm({ title:"Переименовать конфигурацию?", html:`<div class="sumQ">${escapeHtml(c.title)}</div><div class="sumQ" style="color:var(--green)">→ ${escapeHtml(title)}</div><p class="confirmNote">Состав конфигурации не изменится.</p>` }, () => {
      if(blockLockedMsg()) return;
      db.ref("quiz/builder/configs/" + c.id + "/title").set(title).then(() => { cq.title = title; toast("Конфигурация переименована", "ok"); renderBuilder(); }).catch(e => builderFail(e, "переименовать конфигурацию"));
    });
  });
}
function cqAskDelete(){
  if(blockLockedMsg()) return;
  const c = cq.cid ? builderConfigs().find(x => x.id === cq.cid) : null; if(!c) return;
  const live = builderActiveId() === c.id;
  askConfirm({ title:"Удалить конфигурацию?", danger:true,
    html:`<div class="sumQ">${escapeHtml(c.title)}</div><p class="confirmNote">Будет удалена только эта сохранённая подборка. Блоки и вопросы в библиотеке останутся.${live ? " Игра шла по этой конфигурации: после удаления будет использоваться вся библиотека." : ""} Отменить удаление будет нельзя.</p>` }, () => cqDelete(c.id));
}
function cqDelete(id){
  if(blockLockedMsg()) return;
  const up = { ["configs/" + id]: null };
  if(builderActiveId() === id) up.active = null;
  db.ref("quiz/builder").update(up)
    .then(() => { if(cq.cid === id) cqReset(); toast("Конфигурация удалена", "ok"); renderBuilder(); })
    .catch(e => builderFail(e, "удалить конфигурацию"));
}
function cqAskUse(){
  if(blockLockedMsg()) return;
  const c = cq.cid ? builderConfigs().find(x => x.id === cq.cid) : null; if(!c) return;
  if(cqDirty()){ toast("Сначала сохраните изменения.", "err"); return; }
  if(!cqStats(c.items).qs){ toast("В этой конфигурации нет доступных вопросов.", "err"); return; }
  askConfirm({ title:"Играть по этой конфигурации?", html:cqSumHtml(c.title, c.items) + `<p class="confirmNote">В игре будут только вопросы этой конфигурации, в заданном порядке. Библиотека не изменится.</p>` }, () => {
    if(blockLockedMsg()) return;
    db.ref("quiz/builder/active").set(c.id).then(() => toast("Конфигурация выбрана для игры", "ok")).catch(e => builderFail(e, "выбрать конфигурацию"));
  });
}
function cqAskUseAll(){
  if(blockLockedMsg()) return;
  askConfirm({ title:"Играть всей библиотекой?", html:`<p class="confirmNote" style="margin-top:0">Конфигурация будет отключена: в игре будут все блоки и вопросы библиотеки, как раньше. Сохранённые конфигурации останутся.</p>` }, () => {
    if(blockLockedMsg()) return;
    db.ref("quiz/builder/active").remove().then(() => toast("Играет вся библиотека", "ok")).catch(e => builderFail(e, "изменить выбор для игры"));
  });
}

function builderOpenBlock(bid){ openBlock(bid); }
function builderEditQuestion(bid, qid){ openBlock(bid); blkEditQuestion(qid); }
function builderNewQuestion(bid){ openBlock(bid); blkNewQuestion(); }

function bDragStart(e, kind, bid, qid){
  if(editingLocked()){ e.preventDefault(); return; }
  e.stopPropagation();
  cq.drag = { kind, bid, qid: qid || "" };
  try{ e.dataTransfer.effectAllowed = "copyMove"; e.dataTransfer.setData("text/plain", kind + ":" + bid + (qid ? ":" + qid : "")); }catch(_){}
}
function bMarksClear(){ document.querySelectorAll("#builderModal .bMarkTop,#builderModal .bMarkBottom,#builderModal .bOver").forEach(el => el.classList.remove("bMarkTop", "bMarkBottom", "bOver")); }
function bDragEnd(){ cq.drag = null; bMarksClear(); cq.sig = ""; builderRefresh(); }
function bTarget(e){
  const t = e.target && e.target.closest ? e.target : null;
  const row = t ? t.closest("[data-cqrow]") : null, card = t ? t.closest("[data-cqitem]") : null, el = row || card;
  let before = false;
  if(el){ const r = el.getBoundingClientRect(); before = e.clientY < r.top + r.height / 2; }
  return { row, card, el, before };
}
function bDragOver(e){
  const d = cq.drag; if(!d || editingLocked()) return;
  const t = bTarget(e);
  if(d.kind === "cq" && !(t.row && t.row.dataset.bid === d.bid && t.row.dataset.qid !== d.qid)) return;
  e.preventDefault();
  try{ e.dataTransfer.dropEffect = (d.kind === "lb" || d.kind === "lq") ? "copy" : "move"; }catch(_){}
  bMarksClear();
  const list = document.getElementById("bCurList"); if(list) list.classList.add("bOver");
  let mark = null;
  if(d.kind === "cq" || d.kind === "lq"){ if(t.row && (d.kind === "cq" || t.row.dataset.bid === d.bid)) mark = t.row; }
  else if(t.card) mark = t.card;
  if(mark) mark.classList.add(t.before ? "bMarkTop" : "bMarkBottom");
}
function bDrop(e){
  e.preventDefault();
  const d = cq.drag; cq.drag = null; bMarksClear();
  if(!d || editingLocked()){ cq.sig = ""; builderRefresh(); return; }
  const t = bTarget(e);
  if(d.kind === "lb") cqAddBlock(d.bid, t.card ? t.card.dataset.bid : "", t.before);
  else if(d.kind === "cb"){ if(t.card) cqMoveBlock(d.bid, t.card.dataset.bid, t.before); else { const it = cqItem(d.bid); if(it){ cq.items = cq.items.filter(x => x !== it).concat(it); renderBuilder(); } } }
  else if(d.kind === "lq"){ const same = t.row && t.row.dataset.bid === d.bid; cqAddQuestion(d.bid, d.qid, same ? t.row.dataset.qid : "", t.before); }
  else if(d.kind === "cq"){ if(t.row && t.row.dataset.bid === d.bid) cqMoveQuestion(d.bid, d.qid, t.row.dataset.qid, t.before); }
  cq.sig = ""; builderRefresh();
}

function builderSig(){ return JSON.stringify([cache.blocks || null, cache.questions || null, cache.builder || null, builderDenied, editingLocked()]); }
function builderRefresh(){ if(!cq.open || cq.drag) return; if(builderSig() === cq.sig) return; renderBuilder(); }
function renderBuilder(){
  let m = document.getElementById("builderModal");
  if(!cq.open){ if(m) m.classList.remove("show"); return; }
  if(cq.drag) return;
  if(!m){
    m = document.createElement("div");
    m.id = "builderModal"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true"); m.setAttribute("aria-labelledby", "builderTitle");
    m.addEventListener("click", ev => { if(ev.target === m) requestBuilderClose(); });
    document.body.appendChild(m);
  }
  cq.sig = builderSig();
  const locked = editingLocked(), dis = locked ? " disabled" : "";
  const lib = blocksCurrentList(), cfgs = builderConfigs(), activeId = builderActiveId(), active = builderActive();
  const saved = cq.cid ? cfgs.find(c => c.id === cq.cid) : null;
  const dirty = cqDirty();
  const drag = locked ? "false" : "true";

  const libHtml = lib.map(b => {
    const qs = blockActive(b), it = cqItem(b.id), open = !!cq.expanded[b.id];
    const inCnt = it ? qs.filter(q => it.qids.includes(q.id)).length : 0;
    const tag = inCnt ? `<span class="bTag ok">${inCnt === qs.length ? "весь блок в квизе" : "в квизе " + inCnt + " из " + qs.length}</span>` : "";
    const head = `<div class="bBlockHead" draggable="${drag}" ondragstart="bDragStart(event,'lb','${b.id}')" ondragend="bDragEnd()">`
      + `<button type="button" class="bChev${open ? " open" : ""}" aria-expanded="${open}" aria-label="Показать вопросы блока ${escapeHtml(b.title)}" onclick="bToggleLib('${b.id}')">›</button>`
      + `<span class="bName">${escapeHtml(b.title)}</span><span class="bCnt">${qs.length}</span>${tag}`
      + `<span class="rowBtns"><button type="button" class="iconBtn sm primary"${dis} title="Добавить весь блок в текущий квиз" aria-label="Добавить весь блок ${escapeHtml(b.title)} в текущий квиз" onclick="cqAddBlock('${b.id}')">${ICON.plus}</button>`
      + `<button type="button" class="iconBtn sm" title="Вопросы блока: изменить, добавить, удалить" aria-label="Открыть блок ${escapeHtml(b.title)} в библиотеке" onclick="builderOpenBlock('${b.id}')">${ICON.edit}</button>`
      + `<button type="button" class="iconBtn sm danger"${locked || lib.length <= 1 ? " disabled" : ""} title="Удалить блок из библиотеки" aria-label="Удалить блок ${escapeHtml(b.title)} из библиотеки" onclick="blkAskDeleteBlock('${b.id}')">${ICON.trash}</button></span></div>`;
    const body = open ? `<div class="bQList">${qs.map((q, i) => {
      const on = !!(it && it.qids.includes(q.id));
      return `<div class="bQRow${on ? " on" : ""}" draggable="${drag}" ondragstart="bDragStart(event,'lq','${b.id}','${q.id}')" ondragend="bDragEnd()"><span class="bNum">${i + 1}</span><span class="bQText">${escapeHtml(q.q)}</span>${on ? '<span class="bTag ok">в квизе</span>' : ""}`
        + `<span class="rowBtns"><button type="button" class="iconBtn sm primary"${on || locked ? " disabled" : ""} title="Добавить вопрос в текущий квиз" aria-label="Добавить вопрос ${i + 1} в текущий квиз" onclick="cqAddQuestion('${b.id}','${q.id}')">${ICON.plus}</button>`
        + `<button type="button" class="iconBtn sm" title="Изменить вопрос в библиотеке" aria-label="Изменить вопрос ${i + 1}" onclick="builderEditQuestion('${b.id}','${q.id}')">${ICON.edit}</button></span></div>`;
    }).join("")}${qs.length ? "" : '<div class="bEmpty">В блоке пока нет вопросов.</div>'}<button type="button" class="btn btn-ghost bAddQ"${dis} onclick="builderNewQuestion('${b.id}')">${ICON.plus}Новый вопрос в этот блок</button></div>` : "";
    return `<div class="bBlock${inCnt ? " used" : ""}">${head}${body}</div>`;
  }).join("");

  let n = 0, nb = 0;
  const curHtml = cq.items.map(it => {
    const b = lib.find(x => x.id === it.bid); if(!b) return "";
    const libQs = blockActive(b), qs = it.qids.map(id => libQs.find(q => q.id === id)).filter(Boolean);
    if(!qs.length) return "";
    nb++;
    const rows = qs.map(q => {
      n++;
      return `<div class="bQRow" data-cqrow="1" data-bid="${b.id}" data-qid="${q.id}" draggable="${drag}" ondragstart="bDragStart(event,'cq','${b.id}','${q.id}')" ondragend="bDragEnd()"><span class="bNum">${n}</span><span class="bQBody"><span class="bQText">${escapeHtml(q.q)}</span><span class="bOrigin" title="${escapeHtml(b.title)}">Исходный блок: ${escapeHtml(b.title)}</span></span>`
        + `<span class="rowBtns"><button type="button" class="iconBtn sm"${dis} title="Убрать из текущего квиза (в библиотеке останется)" aria-label="Убрать вопрос ${n} из текущего квиза" onclick="cqAskRemoveQuestion('${b.id}','${q.id}')">${ICON.x}</button></span></div>`;
    }).join("");
    return `<div class="bItem" data-cqitem="1" data-bid="${b.id}"><div class="bBlockHead" draggable="${drag}" ondragstart="bDragStart(event,'cb','${b.id}')" ondragend="bDragEnd()">`
      + `<span class="bNum">${nb}</span><span class="bName">${escapeHtml(b.title)}</span><span class="bTag">${qs.length === libQs.length ? "весь блок" : "выбрано " + qs.length + " из " + libQs.length}</span>`
      + `<span class="rowBtns"><button type="button" class="iconBtn sm"${dis} title="Убрать блок из текущего квиза (в библиотеке останется)" aria-label="Убрать блок ${escapeHtml(b.title)} из текущего квиза" onclick="cqAskRemoveBlock('${b.id}')">${ICON.x}</button></span></div>`
      + `<div class="bQList">${rows}</div></div>`;
  }).join("");

  const chips = cfgs.map(c => `<button type="button" class="bChip${c.id === cq.cid ? " on" : ""}" onclick="cqAskOpen('${c.id}')">${c.id === activeId ? '<span class="bLive" title="По этой конфигурации идёт игра"></span>' : ""}${escapeHtml(c.title)}</button>`).join("")
    + `<button type="button" class="bChip${cq.cid ? "" : " on"}" onclick="cqAskNew()">${ICON.plus}Новая конфигурация</button>`;
  const useBtn = (active && activeId === cq.cid)
    ? `<button type="button" class="btn btn-ghost"${dis} onclick="cqAskUseAll()">Играть всей библиотекой</button>`
    : `<button type="button" class="btn btn-ghost"${locked || !cq.cid || dirty ? " disabled" : ""} onclick="cqAskUse()">Использовать в игре</button>`;
  const warn = (activeId && active && !cqStats(active.items).qs) ? `<div class="formErr" role="alert">Для игры выбрана конфигурация без доступных вопросов: игра продолжит идти по прежней подборке.</div>` : "";
  const denied = builderDenied ? `<div class="formErr" role="alert">Нет доступа к узлу quiz/builder в правилах Firebase: конфигурации сохранять нельзя. Добавьте правило для quiz/builder (по образцу quiz/blocks).</div>` : "";
  const title = saved ? saved.title : (cq.title || "Новая конфигурация");

  const prevScroll = Array.prototype.map.call(m.querySelectorAll(".bScroll"), el => el.scrollTop);
  m.innerHTML = `<div class="pwCard builderCard">
    <div class="rowSplit"><h2 id="builderTitle">Конструктор квиза</h2><button type="button" class="iconBtn" onclick="requestBuilderClose()" aria-label="Закрыть конструктор">${ICON.x}</button></div>
    <p class="bNote">${locked ? "Редактирование недоступно во время мероприятия." : "Соберите квиз из блоков и вопросов библиотеки: перетащите их вправо или нажмите «+». Библиотека при этом не меняется."}</p>
    <div class="bStatus"><span class="statusPill">${ICON.check}Сейчас в игре: ${active ? escapeHtml(active.title) : "вся библиотека"}</span></div>
    ${denied}${warn}
    <div class="bChips">${chips}</div>
    <div class="bActions">
      <button type="button" class="btn btn-primary"${locked || (cq.cid && !dirty) ? " disabled" : ""} onclick="cqAskSave()">Сохранить</button>
      <button type="button" class="btn btn-ghost"${locked || !cq.cid || dirty ? " disabled" : ""} onclick="cqAskCopy()">Создать копию</button>
      <button type="button" class="btn btn-ghost"${locked || !cq.cid ? " disabled" : ""} onclick="cqAskRename()">Переименовать</button>
      ${useBtn}
      <button type="button" class="btn btn-danger"${locked || !cq.cid ? " disabled" : ""} onclick="cqAskDelete()">Удалить конфигурацию</button>
    </div>
    <div class="bCols">
      <section class="bCol" aria-label="Библиотека вопросов">
        <div class="cardHead"><h3>Библиотека вопросов</h3><button type="button" class="iconBtn primary sm"${dis} title="Новый блок в библиотеке" aria-label="Добавить блок в библиотеку" onclick="blkAskAddBlock()">${ICON.plus}</button></div>
        <div class="bScroll">${libHtml}</div>
      </section>
      <section class="bCol" aria-label="Текущий квиз">
        <div class="cardHead"><h3>Текущий квиз: ${escapeHtml(title)}</h3>${dirty ? '<span class="bTag">не сохранён</span>' : (saved ? '<span class="bTag ok">сохранён</span>' : "")}</div>
        <div class="bSub">Блоков: ${nb} · вопросов: ${n}${active && activeId === cq.cid ? " · идёт игра по этой конфигурации" : ""}</div>
        <div class="bScroll bCurList" id="bCurList" ondragover="bDragOver(event)" ondragleave="if(!this.contains(event.relatedTarget))bMarksClear()" ondrop="bDrop(event)">${curHtml || '<div class="bEmpty">Пока пусто. Перетащите сюда блок или вопрос из библиотеки либо нажмите «+».</div>'}</div>
      </section>
    </div>
    <div class="pwActions"><button type="button" class="btn btn-ghost" onclick="requestBuilderClose()">Закрыть</button></div>
  </div>`;
  Array.prototype.forEach.call(m.querySelectorAll(".bScroll"), (el, i) => { el.scrollTop = prevScroll[i] || 0; });
  m.classList.add("show");
}

let screenAudio = null, screenMusicKey = "";
function screenAudioEl(){
  if(!screenAudio){
    screenAudio = new Audio();
    screenAudio.preload = "auto";
    screenAudio.addEventListener("error", () => { if(screenMusicKey){ toast("Не удалось загрузить музыку к вопросу.", "err"); } });
  }
  return screenAudio;
}
function soundBtnShow(show){
  let b = document.getElementById("soundBtn");
  if(!show){ if(b) b.remove(); return; }
  if(b) return;
  b = document.createElement("button");
  b.id = "soundBtn"; b.type = "button"; b.className = "btn btn-primary";
  b.innerHTML = ICON.sound + "Включить звук";
  b.onclick = screenMusicResume;
  document.body.appendChild(b);
}
function screenMusicStop(){
  screenMusicKey = "";
  soundBtnShow(false);
  if(screenAudio){ screenAudio.pause(); screenAudio.removeAttribute("src"); screenAudio.load(); }
}
function screenMusicPlay(){
  const p = screenAudioEl().play();
  if(p && p.then) p.then(() => soundBtnShow(false)).catch(e => {
    if(!screenMusicKey || (e && e.name === "AbortError")) return;
    if(e && e.name === "NotAllowedError") soundBtnShow(true);
    else toast("Не удалось воспроизвести музыку.", "err");
  });
}
function screenMusicResume(){ if(screenMusicKey) screenMusicPlay(); }
function screenMusicSync(state){
  const q = (state.phase === "question" && secondsLeft(state) > 0) ? QUESTIONS[state.qIndex] : null;
  const m = q && q.music;
  const key = m ? state.qIndex + "|" + m.url : "";
  if(key === screenMusicKey) return;
  screenMusicStop();
  if(!key) return;
  screenMusicKey = key;
  const a = screenAudioEl();
  a.src = m.url;
  screenMusicPlay();
}
document.addEventListener("pointerdown", () => { if(screenMusicKey && screenAudio && screenAudio.paused && document.getElementById("soundBtn")) screenMusicResume(); });

(function bootPage(){
  const page = document.body.getAttribute("data-page");
  if(page === "home"){
    if(new URLSearchParams(location.search).get("role") === "participant"){ location.replace(ROLE_PAGES.participant); return; }
    const saved = store.get("quiz_role");
    if(saved === "screen" || saved === "participant"){ location.replace(ROLE_PAGES[saved]); return; }
    if(saved === "admin"){
      let ok = false;
      try{ ok = sessionStorage.getItem("quiz_admin_ok") === "1" && !!sessionStorage.getItem("quiz_host_session"); }catch(_){}
      if(ok){ location.replace(ROLE_PAGES.admin); return; }
      store.set("quiz_role", "");
    }
    try{
      const flash = sessionStorage.getItem("quiz_flash");
      if(flash){ sessionStorage.removeItem("quiz_flash"); toast(flash, "err"); }
    }catch(_){}
    return;
  }
  if(page === "admin"){
    let ok = false;
    try{
      ok = sessionStorage.getItem("quiz_admin_ok") === "1";
      mySession = sessionStorage.getItem("quiz_host_session");
    }catch(_){}
    if(!(ok && mySession)){
      try{ sessionStorage.setItem("quiz_flash", "Панель не открылась: не сохранился вход. Войдите снова."); }catch(_){}
      store.set("quiz_role", ""); location.replace(HOME_PAGE); return;
    }
    adminUnlocked = true;
  }
  enterRole(page);
})();

if(document.body && document.body.dataset.page === "participant"){
  const blockCopy = e => {
    const t = e.target, el = t && (t.nodeType === 1 ? t : t.parentElement);
    if(el && el.closest && el.closest("input,textarea")) return;
    e.preventDefault();
  };
  ["copy", "cut", "contextmenu", "selectstart", "dragstart"].forEach(n => document.addEventListener(n, blockCopy));
}
