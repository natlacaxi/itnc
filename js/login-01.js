    const CFG = {
      apiKey: "AIzaSyABc0-3-D4kTgnH4-He_yEO8km45ah0BqY",
      authDomain: "itn-2-fa6a9.firebaseapp.com",
      databaseURL: "https://itn-2-fa6a9-default-rtdb.europe-west1.firebasedatabase.app",
      projectId: "itn-2-fa6a9",
      storageBucket: "itn-2-fa6a9.firebasestorage.app",
      messagingSenderId: "599829214627",
      appId: "1:599829214627:web:a82b6c70638db8ddda1616"
    };
    /* Nom d’app « p1 » = même session que le portail et les services */
    const app = firebase.initializeApp(CFG, "p1"), auth = app.auth(), db = app.database();
    const $ = s => document.querySelector(s);

    let to = (new URLSearchParams(location.search).get("to") || "").replace(/^Talco/, "");
    if (!/^[A-Za-zÀ-ÿ]{2,40}$/.test(to)) to = "";
    const dest = () => "index.html" + (to ? "?open=" + encodeURIComponent(to) : "");

    const PSEUDO = /^[a-z0-9_-]{3,20}$/, TEL = /^\+?[0-9 .-]{6,20}$/, MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const msg = (t, ok) => { const m = $("#msg"); m.textContent = t || ""; m.className = ok ? "ok" : "bad"; m.style.display = t ? "block" : "none" };
    const busy = (f, b) => f.querySelectorAll("button").forEach(x => x.disabled = b);
    const authErr = e => ({
      "auth/invalid-credential": "Identifiants incorrects.", "auth/wrong-password": "Identifiants incorrects.",
      "auth/user-not-found": "Identifiants incorrects.", "auth/invalid-email": "Adresse e-mail invalide.",
      "auth/email-already-in-use": "Cette adresse e-mail est déjà utilisée.", "auth/weak-password": "Mot de passe trop faible.",
      "auth/too-many-requests": "Trop de tentatives. Réessayez dans quelques minutes.",
      "auth/network-request-failed": "Problème de réseau. Vérifiez votre connexion."
    })[e && e.code] || "Une erreur est survenue. Réessayez.";

    /* Onglets */
    document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => {
      document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b));
      $("#fin").classList.toggle("on", b.dataset.t === "in");
      $("#fup").classList.toggle("on", b.dataset.t === "up");
      msg(""); $("#resend").style.display = "none";
    });

    /* ===== Connexion (pseudo ou e-mail) ===== */
    let pending = null;
    $("#fin").onsubmit = async e => {
      e.preventDefault(); msg(""); $("#resend").style.display = "none";
      const id = $("#lid").value.trim().toLowerCase(), pw = $("#lpw").value;
      if (!id || !pw) return msg("Renseignez votre pseudo et votre mot de passe.");
      busy(e.target, true);
      try {
        let email = id;
        if (!id.includes("@")) {
          if (!PSEUDO.test(id)) throw { code: "auth/invalid-credential" };
          const s = await db.ref("pseudos/" + id).get();
          if (!s.exists() || !s.val().email) throw { code: "auth/invalid-credential" };
          email = s.val().email;
        }
        const cred = await auth.signInWithEmailAndPassword(email, pw), u = cred.user;
        if (!u.emailVerified) {
          pending = u;
          $("#resend").style.display = "block";
          return msg("Adresse e-mail non validée. Cliquez sur le lien reçu par mail, puis reconnectez-vous.");
        }
        const p = await db.ref("users/" + u.uid).get();
        if (!p.exists()) { await auth.signOut(); return msg("Compte incomplet. Recréez votre compte avec un code d’invitation valide.") }
        msg("Connexion réussie…", true);
        location.replace(dest());
      } catch (er) { msg(authErr(er)) }
      finally { busy(e.target, false) }
    };
    $("#resend").onclick = async () => {
      if (!pending) return;
      try { await pending.sendEmailVerification(); msg("Mail de validation renvoyé. Pensez à vérifier vos spams.", true) }
      catch (er) { msg(authErr(er)) }
      $("#resend").style.display = "none"; try { await auth.signOut() } catch (x) { } pending = null;
    };
