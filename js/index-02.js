    const BYNAME = Object.fromEntries(MODULES.map((m, i) => [m[0], m]));
    const DEF = { color: "#22d3ee", blur: 0, op: 100, order: [] };

    /* ===== Firebase ===== */
    const $ = s => document.querySelector(s);
    const apps = CONFIGS.map((c, i) => firebase.initializeApp(c, "p" + i));
    const auths = apps.map(a => a.auth()), dbs = apps.map(a => a.database());
    /* Bannière du haut : texte, défilement et couleur réglés depuis TalcoAdministration (itn-2 > status/banner, lecture publique) */
    dbs[AUTH_I].ref("status/banner").on("value", snap => {
      const b = snap.val(), el = document.getElementById("prov");
      if (!b || !el) return;
      if (!b.on) { el.style.display = "none"; return }
      el.style.display = ""; el.className = b.tone ? "tone-" + b.tone : "";
      el.textContent = "";
      if (b.scroll) { const w = document.createElement("div"); w.className = "mq"; const sp = document.createElement("span"); sp.textContent = b.text || ""; w.appendChild(sp); el.appendChild(w) }
      else el.textContent = b.text || "";
    }, () => { });
    $("#cnt").textContent = MODULES.length;
    $("#subc").textContent = MODULES.length + " modules, classés de A à Z, qui composent la plateforme";

    /* Statut des serveurs */
    $("#dots").innerHTML = dbs.map(() => "<i></i>").join("");
    dbs.forEach((d, i) => d.ref(".info/connected").on("value", s => {
      $("#dots").children[i].classList.toggle("up", !!s.val());
      $("#srv").textContent = $("#dots").querySelectorAll(".up").length + "/5";
    }));

    /* ===== Préférences (ordre, couleur, verre, opacité, fond) ===== */
    let ME = null, P = Object.assign({}, DEF), WP = "";
    try { Object.assign(P, JSON.parse(localStorage.getItem(PK)) || {}) } catch (e) { }
    try { WP = localStorage.getItem(WK) || "" } catch (e) { }
    const order = () => { const o = (P.order || []).filter(n => NAMES.includes(n)); NAMES.forEach(n => { if (!o.includes(n)) o.push(n) }); return o };
    function applyPrefs() {
      const r = document.documentElement.style;
      r.setProperty("--cy", P.color); r.setProperty("--blur", P.blur + "px"); r.setProperty("--op", P.op / 100);
      $("#wp").style.backgroundImage = WP ? "url(" + WP + ")" : "none";
    }
    let tmr;
    function persist() {
      try { localStorage.setItem(PK, JSON.stringify(P)) } catch (e) { }
      if (!ME) return;
      clearTimeout(tmr);
      tmr = setTimeout(() => dbs[AUTH_I].ref("users/" + ME.uid + "/prefs")
        .set({ color: P.color, blur: +P.blur, op: +P.op, order: order().join(",") }).catch(() => { }), 600);
    }

    /* ===== Grille ===== */
    const L = n => n.slice(0, 1);
    const urlOf = n => SERVICES[n] ? new URL(SERVICES[n], BASE).href : null;
