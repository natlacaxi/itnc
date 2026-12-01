    function renderGrid() {
      $("#grid").innerHTML = order().map((name, k) => {
        const m = BYNAME[name], [a, b] = m[2].split(","), emo = name === "Music", soon = !SERVICES[name];
        return `<button class="m${soon ? " soon" : ""}" data-n="${name}" data-s="${("talco" + name + " " + m[1]).toLowerCase()}">
    <span class="n">${L(name)} · ${String(k + 1).padStart(2, "0")}</span>
    <div class="ic" style="background:linear-gradient(145deg,${a},${b})"><b${emo ? ' class="em"' : ""}>${emo ? "🎵" : L(name)}</b></div>
    <h3>Talco${name}${soon ? "<small>Bientôt</small>" : ""}</h3><p>${m[1]}</p></button>`;
      }).join("") + `<div class="m more"><div class="plus">+</div><b>Et bien d’autres…</b><span>De nouvelles fonctionnalités seront ajoutées très prochainement.</span></div>`;
      /* Favicon de chaque service si disponible (sinon la lettre reste affichée) */
      document.querySelectorAll(".m[data-n] .ic").forEach(el => {
        const u = urlOf(el.parentNode.dataset.n); if (!u) return;
        const c = [u + "icon-192.png", u + "favicon.ico", u + "icons/icon-192.png", u + "icons/favicon-48.png"];
        (function next(i) {
          if (i >= c.length) return;
          const im = new Image();
          im.onload = () => { if (im.naturalWidth >= 16) { el.innerHTML = ""; el.style.background = "#0b1020"; el.appendChild(im) } else next(i + 1) };
          im.onerror = () => next(i + 1);
          im.src = c[i];
        })(0);
      });
      filter();
    }
    function filter() {
      const v = $("#q").value.trim().toLowerCase(); let n = 0;
      document.querySelectorAll(".m[data-n]").forEach(b => { const ok = !v || b.dataset.s.includes(v); b.style.display = ok ? "" : "none"; if (ok) n++ });
      $("#none").style.display = n ? "none" : "block";
    }
    $("#q").oninput = filter;
    addEventListener("keydown", e => { if (e.key === "/" && document.activeElement !== $("#q") && !$("#ov").classList.contains("on")) { e.preventDefault(); $("#q").focus() } });
    $("#grid").onclick = e => { const b = e.target.closest(".m[data-n]"); if (b) openSvc(b.dataset.n) };

    /* ===== Toast ===== */
    let tt;
    function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => el.classList.remove("on"), 3200) }

    /* ===== Ouverture d’un service (iframe) — connexion obligatoire ===== */
    const frame = $("#frame"), back = $("#back");
    function openSvc(name) {
      name = String(name || "").replace(/^Talco/, "");
      if (!BYNAME[name]) return;
      if (!ME) { location.assign(LOGIN_URL + "?to=" + encodeURIComponent(name)); return }
      const u = urlOf(name);
      if (!u) { toast("Service provisoire : Talco" + name + " n’est pas encore disponible."); return }
      frame.src = u; frame.classList.add("on"); back.classList.add("on");
      document.documentElement.style.overflow = "hidden"; history.pushState({ svc: name }, "");
    }
    function closeSvc(pop) {
      if (!frame.classList.contains("on")) return;
      frame.classList.remove("on"); back.classList.remove("on"); document.documentElement.style.overflow = "";
      setTimeout(() => { if (!frame.classList.contains("on")) frame.removeAttribute("src") }, 700);
      if (!pop && history.state && history.state.svc) history.back();
    }
    back.onclick = () => closeSvc();
    addEventListener("popstate", () => closeSvc(true));

    /* ===== Menu compte ===== */
    $("#av").onclick = e => { e.stopPropagation(); $("#menu").classList.toggle("on") };
    addEventListener("click", () => $("#menu").classList.remove("on"));
    $("#out").onclick = async () => {
      try { localStorage.removeItem(KEY) } catch (e) { }
      await Promise.allSettled(auths.map(a => a.signOut())); location.reload();
    };
