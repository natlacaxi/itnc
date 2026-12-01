    (async () => {
      const u = await whoAmI();
      const out = () => { try { localStorage.removeItem(KEY) } catch (e) { } };
      if (!u || !u.emailVerified) { out(); return }
      let p;
      try { const s = await dbs[AUTH_I].ref("users/" + u.uid).get(); if (!s.exists()) { out(); return } p = s.val() } catch (e) { return }
      ME = u;
      if (p.prefs) {
        P = Object.assign({}, DEF, {
          color: p.prefs.color || DEF.color, blur: +p.prefs.blur || 0, op: p.prefs.op ? +p.prefs.op : 100,
          order: String(p.prefs.order || "").split(",").filter(Boolean)
        });
        try { localStorage.setItem(PK, JSON.stringify(P)) } catch (e) { }
        applyPrefs(); renderGrid();
      }
      const prenom = p.prenom || "", nom = p.nom || "", mail = p.email || u.email || "";
      try { localStorage.setItem(KEY, JSON.stringify({ email: mail, prenom, nom, pseudo: p.pseudo || "", t: Date.now() })) } catch (e) { }
      $("#hello").textContent = prenom ? "Bonjour " + prenom : "Bonjour";
      $("#uName").textContent = (prenom + " " + nom).trim() || "Mon compte";
      $("#uMail").textContent = mail;
      $("#av").textContent = ((prenom[0] || "") + (nom[0] || "")).toUpperCase() || "T";
      $("#tag").textContent = "Session active";
      $("#login").hidden = true; $("#meBox").hidden = false;
      const o = new URLSearchParams(location.search).get("open");
      if (o) { history.replaceState(null, "", location.pathname); openSvc(o) }
    })();
    if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => { }));
