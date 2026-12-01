
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, setPersistence, inMemoryPersistence, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut, deleteUser }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase, ref, get, set, update, onValue, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

/* ============================================================================
   LOGIN COMMUN À TOUS LES SERVICES TALCO
   Ce fichier est identique dans chaque service. Seul service.json change (id, nom, couleur)
   avec le manifest et les icônes. L’adresse du site réel (secrète) n’est PAS ici :
   elle est lue dans Firebase (itn-2 > services/<id>) uniquement après connexion validée.
   ============================================================================ */
const C2 = {
  apiKey: "AIzaSyABc0-3-D4kTgnH4-He_yEO8km45ah0BqY", authDomain: "itn-2-fa6a9.firebaseapp.com",
  databaseURL: "https://itn-2-fa6a9-default-rtdb.europe-west1.firebasedatabase.app", projectId: "itn-2-fa6a9",
  appId: "1:599829214627:web:a82b6c70638db8ddda1616"
};
const ADMINS = ["anton", "talco"];
const $ = s => document.querySelector(s);
const PSEUDO = /^[a-z0-9_-]{3,20}$/, TEL = /^\+?[0-9 .-]{6,20}$/, MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const frame = $("#frame");
const hexOf = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");

let SVC = { id: "exchange", name: "Talco", tag: "", color: "#2f6bff" };
try { SVC = { ...SVC, ...(await (await fetch("service.json", { cache: "no-store" })).json()) }; } catch (e) {}
document.title = SVC.name + " | Talco-IT-Networks";
document.querySelector('meta[name="apple-mobile-web-app-title"]').content = SVC.name;
$("#sName").textContent = SVC.name; if (SVC.tag) $("#sTag").textContent = SVC.tag;
document.documentElement.style.setProperty("--ac", SVC.color);

/* Serveur principal itn-2 : session ENREGISTRÉE (même session que le portail ITN, même domaine). */
const app2 = getApps().find(a => a.name === "p1") || initializeApp(C2, "p1");
const a2 = getAuth(app2), db2 = getDatabase(app2);

/* ===== Affichage ===== */
let step = "démarrage", wd;
const setStep = t => { step = t; const e = $("#sStep"); if (e) e.textContent = t; };
const show = w => {
  clearTimeout(wd);
  if (w === "splash") wd = setTimeout(() => { show("login"); msg("Le chargement est bloqué à l’étape : " + step + " (" + diag() + "). Réessayez ou envoyez ce message à l’administrateur."); }, 25000);
  $("#splash").classList.toggle("hidden", w !== "splash"); $("#login").classList.toggle("hidden", w !== "login"); $("#susp").classList.toggle("hidden", w !== "susp"); frame.classList.toggle("on", w === "app"); $("#bn").style.display = w === "app" ? "none" : ""; document.body.classList.toggle("hasbn", w !== "app" && !$("#bn").classList.contains("hidden")); };
const msg = (t, ok) => { const m = $("#msg"); m.textContent = t || ""; m.className = t ? (ok ? "ok" : "bad") : ""; };
const busy = (f, b) => { f.querySelectorAll("input,button").forEach(x => x.disabled = b); const bt = f.querySelector(".btn"); if (bt) bt.classList.toggle("load", b); };
const authErr = e => ({
  "auth/invalid-credential": "Identifiants incorrects.", "auth/wrong-password": "Identifiants incorrects.", "auth/user-not-found": "Identifiants incorrects.",
  "auth/invalid-email": "Adresse e-mail invalide.", "auth/email-already-in-use": "Cette adresse e-mail est déjà utilisée.", "auth/weak-password": "Mot de passe trop faible.",
  "auth/too-many-requests": "Trop de tentatives. Réessayez dans quelques minutes.", "auth/network-request-failed": "Problème de réseau. Vérifiez votre connexion."
})[e && e.code] || (e && e.userMessage) || ("Une erreur est survenue (" + why(e) + "). Réessayez.");
$("#tabs").addEventListener("click", e => {
  const b = e.target.closest("button[data-t]"); if (!b) return;
  document.querySelectorAll("#tabs button").forEach(x => x.classList.toggle("on", x === b));
  $("#tabs").classList.toggle("up", b.dataset.t === "up");
  $("#fin").classList.toggle("on", b.dataset.t === "in"); $("#fup").classList.toggle("on", b.dataset.t === "up");
  msg(""); $("#resend").classList.add("hidden");
});
document.addEventListener("click", e => {
  const b = e.target.closest("[data-eye]"); if (!b) return;
  const i = document.getElementById(b.dataset.eye); i.type = i.type === "password" ? "text" : "password"; b.textContent = i.type === "password" ? "Afficher" : "Masquer";
});

/* ===== Bannière et suspension (lecture publique : itn-2 > status) ===== */
let suspended = false, suspMsg = "", defMsg = "Ce service est temporairement suspendu. Réessayez plus tard.";
function paintBanner(b) {
  const el = $("#bn");
  if (!b || !b.on || !b.text) { el.classList.add("hidden"); return; }
  el.className = b.tone || ""; el.textContent = "";
  if (b.scroll) { const w = document.createElement("div"); w.className = "mq"; const sp = document.createElement("span"); sp.textContent = b.text; w.appendChild(sp); el.appendChild(w); }
  else el.textContent = b.text;
}
let isAdminUser = false, started = false;
function applyStatus(st) {
  st = st || {};
  paintBanner(st.banner);
  if (st.defaultMessage) defMsg = st.defaultMessage;
  const me = (st.services || {})[SVC.id] || {};
  const was = suspended;
  suspended = me.suspended === true; suspMsg = me.message || "";
  if (!started) return;
  if (suspended && !isAdminUser) {                       // suspension : tout le monde est sorti immédiatement
    clearTimeout(readyT); frame.src = "about:blank"; ctx = null; expected = "";
    showSusp(true);
  } else if (!suspended && was && !$("#susp").classList.contains("hidden")) location.reload();   // reprise : on rouvre tout seul
  else if (suspended && !$("#susp").classList.contains("hidden")) $("#suMsg").textContent = suspMsg || defMsg;   // message modifié en direct
}
function loadStatus() {                                   // abonnement permanent (itn-2 > status, lecture publique)
  setStep("lecture du statut…");
  return new Promise(res => {
    let first = true; const done = () => { if (first) { first = false; res(); } };
    onValue(ref(db2, "status"), snap => { applyStatus(snap.val()); done(); }, done);
    setTimeout(done, 6000);
  });
}
function showSusp(canAdmin) {
  $("#suMsg").textContent = suspMsg || defMsg;
  $("#suAdmin").classList.toggle("hidden", !canAdmin);
  show("susp");
}
$("#suAdmin").onclick = () => show("login");

/* ===== Comptes dérivés sur les serveurs des services (même principe pour les 19 services) ===== */
async function credsFor(uid, id, sso) {
  const kRef = ref(db2, "users/" + uid + "/sso/" + id);
  let key = sso && sso[id];
  if (!key) {
    try { key = hexOf(crypto.getRandomValues(new Uint8Array(24))); await set(kRef, key); }
    catch (e) { key = (await get(kRef)).val(); }
  }
  if (!key) throw { userMessage: "Impossible de préparer l’accès au service." };
  const h = hexOf(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid))).slice(0, 32);
  return { email: "x" + h + "@" + id + ".talco.invalid", key };
}

const st = async (label, f) => { try { return await f(); } catch (e) { if (e && typeof e === "object" && !e.step) e.step = label; throw e; } };
const why = e => ((e && e.step) ? e.step + " — " : "") + ((e && (e.code || e.message)) || "erreur");
/* Profils à créer sur le serveur d’un service (un par type de service). */
const PROFILES = {
  async exchange({ db, uid, prof }) {
    if ((await st("lecture du profil", () => get(ref(db, "users/" + uid)))).exists()) return;
    const id = prof.pseudo, name = (((prof.prenom || "") + " " + (prof.nom || "")).trim() || id).slice(0, 40);
    const owner = (await st("lecture de l’identifiant", () => get(ref(db, "idIndex/" + id)))).val();
    if (owner && owner !== uid) throw { step: "identifiant déjà pris", code: "ancien compte « " + id + " » encore présent dans itn-3 : supprimer les nœuds idIndex, users et admins de la Realtime Database d’itn-3" };
    if (ADMINS.includes(id)) {
      const k = await st("clé admin (itn-2 > config/adminKeys/exchange)", async () => (await get(ref(db2, "config/adminKeys/exchange"))).val());
      if (!k) throw { step: "clé admin", code: "absente (importer DONNEES_itn-2_a_importer.json dans itn-2)" };
      if (!(await get(ref(db, "admins/" + uid))).exists()) await st("droits admin (règles itn-3)", () => set(ref(db, "admins/" + uid), k));
    }
    if (owner !== uid) await st("identifiant (règles itn-3)", () => set(ref(db, "idIndex/" + id), uid));
    await st("profil (règles itn-3)", () => set(ref(db, "users/" + uid), { id, idLower: id, name, createdAt: serverTimestamp(), terms: 1 }));
  },
  async map({ db, uid, prof }) {
    if (ADMINS.includes(String(prof.pseudo).toLowerCase())) {
      const k = await st("clé admin (itn-2 > config/adminKeys/map)", async () => (await get(ref(db2, "config/adminKeys/map"))).val());
      if (!k) throw { step: "clé admin", code: "absente (importer DONNEES_itn-2_a_importer.json dans itn-2)" };
      if (!(await get(ref(db, "admins/" + uid))).exists()) await st("droits admin (règles itn-5)", () => set(ref(db, "admins/" + uid), k));
    }
    if (!(await st("lecture du profil", () => get(ref(db, "users/" + uid)))).exists())
      await st("profil (règles itn-5)", () => set(ref(db, "users/" + uid), { pseudo: String(prof.pseudo).slice(0, 20), createdAt: serverTimestamp() }));
  },
  async cloud({ db, uid, prof }) {
    if (!(await st("lecture du profil", () => get(ref(db, "profiles/" + uid)))).exists())
      await st("profil (règles itn-4)", () => set(ref(db, "profiles/" + uid), { name: String(prof.pseudo).slice(0, 40) }));
    if (ADMINS.includes(prof.pseudo)) {
      const k = await st("clé admin (itn-2 > config/adminKeys/cloud)", async () => (await get(ref(db2, "config/adminKeys/cloud"))).val());
      if (!k) throw { step: "clé admin", code: "absente (importer DONNEES_itn-2_a_importer.json dans itn-2)" };
      if (!(await get(ref(db, "admins/" + uid))).exists()) await st("droits admin (règles itn-4)", () => set(ref(db, "admins/" + uid), k));
    }
  },
  async itn6({ db, uid, prof, id }) {                        // services 5 en 1 sur itn-6 : prog, news, player, word, time
    if (ADMINS.includes(String(prof.pseudo).toLowerCase())) {
      const k = await st("clé admin (itn-2 > config/adminKeys/" + id + ")", async () => (await get(ref(db2, "config/adminKeys/" + id))).val());
      if (!k) throw { step: "clé admin", code: "absente (importer les données itn-2 : config/adminKeys/" + id + ")" };
      if (!(await get(ref(db, "admins/" + id + "/" + uid))).exists()) await st("droits admin (règles itn-6)", () => set(ref(db, "admins/" + id + "/" + uid), k));
    }
    if (!(await st("lecture du profil", () => get(ref(db, "profiles/" + uid)))).exists())
      await st("profil (règles itn-6)", () => set(ref(db, "profiles/" + uid), { name: String(prof.pseudo).slice(0, 40), svc: id, createdAt: serverTimestamp() }));
  }
};
async function provisionService(id, svc, prof, creds) {
  const app = getApps().find(a => a.name === "s_" + id) || initializeApp(svc.firebase, "s_" + id);
  const a = getAuth(app); await setPersistence(a, inMemoryPersistence);
  let cred;
  try { cred = await signInWithEmailAndPassword(a, creds.email, creds.key); }
  catch (e) {
    if (!/user-not-found|invalid-credential|invalid-login/.test(e?.code || "")) throw e;
    cred = await createUserWithEmailAndPassword(a, creds.email, creds.key);
  }
  const h = PROFILES[svc.profile];
  if (h) await h({ db: getDatabase(app), uid: cred.user.uid, prof, id });
  await signOut(a);
}

/* ===== Entrée dans le service (session valide) ===== */
let IORIGIN = "", expected = "", sent = false, recovered = false, readyT, ctx = null, lastErr = "", helloSeen = false, ifaceV = "";
const diag = () => lastErr || ("site secret " + (helloSeen ? "joint (version " + (ifaceV || "ancienne") + ")" : "muet") + ", identifiants " + (sent ? "envoyés" : "non envoyés") + ", pas de confirmation");
const sendLogin = () => { const c = { email: ctx.creds.email, password: ctx.creds.key }; toFrame({ type: "talco-login", ...c }); toFrame({ type: "exchange-login", ...c }); };
const toFrame = m => frame.contentWindow && frame.contentWindow.postMessage(m, IORIGIN);

async function enter(u) {
  show("splash");
  try {
    setStep("lecture du compte…");
    const pS = await get(ref(db2, "users/" + u.uid));
    isAdminUser = pS.exists() && ADMINS.includes(pS.val().pseudo);
    if (pS.exists() && suspended && !isAdminUser) { started = true; showSusp(false); return; }
    setStep("lecture du service…");
    const [sS, ssoS] = await Promise.all([get(ref(db2, "services/" + SVC.id)), get(ref(db2, "users/" + u.uid + "/sso"))]);
    if (!pS.exists()) { await signOut(a2); show("login"); return msg("Compte incomplet. Recréez votre compte avec un code d’invitation valide."); }
    const svc = sS.val(), sso = ssoS.val() || {};
    if (!svc || !svc.url) { show("login"); return msg("Ce service n’est pas disponible pour le moment."); }
    setStep("préparation de l’accès…");
    const creds = await credsFor(u.uid, SVC.id, sso);
    if (!sso[SVC.id]) setStep("création du compte du service…");
    if (!sso[SVC.id]) await provisionService(SVC.id, svc, pS.val(), creds);
    ctx = { u, svc, prof: pS.val(), creds };
    IORIGIN = new URL(svc.url).origin; expected = creds.email; sent = false; recovered = false;
    clearTimeout(readyT); readyT = setTimeout(recover, 15000);
    setStep("chargement du site (" + IORIGIN.replace("https://", "").slice(0, 24) + "…)");
    helloSeen = false;
    frame.onload = () => setTimeout(() => { if (!helloSeen && !frame.classList.contains("on")) lastErr = lastErr || ("aucune réponse de " + IORIGIN.replace("https://", "")); }, 6000);
    frame.src = svc.url;                       // l’adresse secrète n’apparaît qu’ici, après validation
    provisionOthers(u, pS.val(), sso);         // compte créé en arrière-plan sur les autres services
  } catch (e) { show("login"); msg(authErr(e)); }
}
async function provisionOthers(u, prof, sso) {
  try {
    const ids = Object.keys((await get(ref(db2, "status/services"))).val() || {});
    for (const id of ids) {
      if (id === SVC.id || sso[id]) continue;
      try { const s = (await get(ref(db2, "services/" + id))).val(); if (!s || !PROFILES[s.profile]) continue; const c = await credsFor(u.uid, id, sso); await provisionService(id, s, prof, c); } catch (x) {}
    }
  } catch (e) {}
}
async function recover() {                      // une seule tentative de réparation du compte du service
  if (recovered || !ctx) { if (!frame.classList.contains("on")) { show("login"); msg("Le service ne répond pas. Réessayez. (" + diag() + ")"); } return; }
  recovered = true;
  try { await provisionService(SVC.id, ctx.svc, ctx.prof, ctx.creds); sent = true; sendLogin(); readyT = setTimeout(recover, 12000); }
  catch (e) { lastErr = "compte du service : " + why(e); show("login"); msg("Le service ne répond pas. Réessayez. (" + lastErr + ")"); }
}
addEventListener("message", async e => {
  if (!IORIGIN || e.origin !== IORIGIN || e.source !== frame.contentWindow) return;
  const m = { ...(e.data || {}) };
  if (typeof m.type === "string") m.type = m.type.replace(/^exchange-/, "talco-");
  if (m.type === "talco-need-login") { m.type = "talco-hello"; m.email = null; }
  if (m.type === "talco-hello") {
    helloSeen = true; ifaceV = m.v || "ancienne";
    setStep("connexion au site…");
    if (ctx && m.email !== expected && !sent) { sent = true; sendLogin(); }
  } else if (m.type === "talco-error") { lastErr = String(m.message || "").slice(0, 160); }
  else if (m.type === "talco-ready") { clearTimeout(readyT); show("app"); if (dip) toFrame({ type: "talco-install-ready" }); }
  else if (m.type === "talco-login-error") { lastErr = "connexion au site : " + String(m.code || m.message || "refusée").slice(0, 140); clearTimeout(readyT); recover(); }
  else if (m.type === "talco-install" && dip) { dip.prompt(); dip.userChoice.catch(() => {}).finally(() => { dip = null; }); }
  else if (m.type === "talco-logout") {      // déconnexion = déconnexion de la session enregistrée
    clearTimeout(readyT); expected = ""; ctx = null; frame.src = "about:blank";
    try { await signOut(a2); } catch (x) {}
    suspended ? showSusp(true) : show("login"); msg("");
  }
});
let dip = null;
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
if (isIOS && !standalone && !lsGet("talco-ios-hint")) $("#iosHint").classList.add("on");
$("#iosX").onclick = () => { $("#iosHint").classList.remove("on"); lsSet("talco-ios-hint", "1"); };
addEventListener("beforeinstallprompt", e => { e.preventDefault(); dip = e; if (!standalone) $("#instBtn").classList.remove("hidden"); if (frame.classList.contains("on")) toFrame({ type: "talco-install-ready" }); });
$("#instBtn").onclick = () => { if (dip) { dip.prompt(); dip.userChoice.catch(() => {}).finally(() => { dip = null; $("#instBtn").classList.add("hidden"); }); } };
addEventListener("appinstalled", () => { dip = null; $("#instBtn").classList.add("hidden"); if (frame.classList.contains("on")) toFrame({ type: "talco-installed" }); });
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

/* ===== Connexion ===== */
let pending = null;
$("#fin").onsubmit = async e => {
  e.preventDefault(); msg(""); $("#resend").classList.add("hidden");
  const id = $("#lid").value.trim().toLowerCase(), pw = $("#lpw").value;
  if (!id || !pw) return msg("Renseignez votre pseudo et votre mot de passe.");
  busy(e.target, true);
  try {
    let email = id;
    if (!id.includes("@")) {
      if (!PSEUDO.test(id)) throw { code: "auth/invalid-credential" };
      const s = await get(ref(db2, "pseudos/" + id));
      if (!s.exists() || !s.val().email) throw { code: "auth/invalid-credential" };
      email = s.val().email;
    }
    const u = (await signInWithEmailAndPassword(a2, email, pw)).user;
    if (!u.emailVerified) { pending = u; $("#resend").classList.remove("hidden"); return msg("Adresse e-mail non validée. Cliquez sur le lien reçu par mail, puis reconnectez-vous."); }
    $("#lpw").value = "";
    await enter(u);
  } catch (er) { msg(authErr(er)); }
  finally { busy(e.target, false); }
};
$("#resend").onclick = async () => {
  if (!pending) return;
  try { await sendEmailVerification(pending); msg("Mail de validation renvoyé. Pensez à vérifier vos spams.", true); }
  catch (er) { msg(authErr(er)); }
  $("#resend").classList.add("hidden"); try { await signOut(a2); } catch (x) {} pending = null;
};
$("#forgot").onclick = async () => {
  msg("");
  const id = $("#lid").value.trim().toLowerCase();
  if (!id) return msg("Saisissez votre pseudo ou votre e-mail ci-dessus.");
  try {
    let email = id;
    if (!id.includes("@")) {
      const s = PSEUDO.test(id) ? await get(ref(db2, "pseudos/" + id)) : null;
      if (s && s.exists()) email = s.val().email; else return msg("Si le compte existe, un mail de réinitialisation a été envoyé.", true);
    }
    await sendPasswordResetEmail(a2, email);
    msg("Si le compte existe, un mail de réinitialisation a été envoyé.", true);
  } catch (er) { msg(authErr(er)); }
};

/* ===== Inscription (un seul compte : les accès aux services en sont déduits) ===== */
$("#fup").onsubmit = async e => {
  e.preventDefault(); msg("");
  const code = $("#sinv").value.trim(), prenom = $("#spre").value.trim(), nom = $("#snom").value.trim(),
    pseudo = $("#sps").value.trim().toLowerCase(), tel = $("#stel").value.trim(),
    email = $("#smail").value.trim().toLowerCase(), p1 = $("#sp1").value, p2 = $("#sp2").value;
  if (!code) return msg("Le code d’invitation est obligatoire.");
  if (!prenom || !nom) return msg("Prénom et nom obligatoires.");
  if (!PSEUDO.test(pseudo)) return msg("Pseudo invalide (3 à 20 caractères : a-z, 0-9, _ ou -).");
  if (!TEL.test(tel)) return msg("Numéro de téléphone invalide.");
  if (!MAIL.test(email)) return msg("Adresse e-mail invalide.");
  if (p1.length < 8) return msg("Le mot de passe doit contenir au moins 8 caractères.");
  if (p1 !== p2) return msg("Les deux mots de passe ne correspondent pas.");
  if (!$("#sterms").checked) return msg("Vous devez accepter les conditions pour créer un compte.");
  busy(e.target, true);
  let u = null;
  try {
    if ((await get(ref(db2, "pseudos/" + pseudo))).exists()) return msg("Ce pseudo est déjà pris.");
    u = (await createUserWithEmailAndPassword(a2, email, p1)).user;
    try { await update(ref(db2), { ["users/" + u.uid]: { prenom, nom, tel, email, pseudo, invite: code, createdAt: serverTimestamp() }, ["pseudos/" + pseudo]: { uid: u.uid, email } }); }
    catch (er) { await deleteUser(u).catch(() => {}); u = null; return msg("Code d’invitation invalide (ou pseudo déjà pris)."); }
    await sendEmailVerification(u);
    await signOut(a2); u = null;
    e.target.reset();
    document.querySelector('#tabs button[data-t="in"]').click();
    msg("Compte créé ! Un mail de validation vient d’être envoyé à " + email + ". Cliquez sur le lien, puis connectez-vous.", true);
  } catch (er) { if (u) await deleteUser(u).catch(() => {}); msg(authErr(er)); }
  finally { busy(e.target, false); }
};

/* ===== Démarrage : session enregistrée ? alors direct dans le service ===== */
await loadStatus();
const u0 = await new Promise(res => { const off = onAuthStateChanged(a2, u => { off(); res(u); }); setTimeout(() => res(null), 6000); });
started = true;
if (u0 && u0.emailVerified) enter(u0); else if (suspended) showSusp(true); else show("login");
