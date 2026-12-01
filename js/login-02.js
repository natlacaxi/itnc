    $("#forgot").onclick = async () => {
      msg("");
      let id = $("#lid").value.trim().toLowerCase();
      if (!id) return msg("Saisissez votre pseudo ou votre e-mail ci-dessus.");
      try {
        let email = id;
        if (!id.includes("@")) {
          const s = PSEUDO.test(id) ? await db.ref("pseudos/" + id).get() : null;
          if (s && s.exists()) email = s.val().email; else return msg("Si le compte existe, un mail de réinitialisation a été envoyé.", true);
        }
        await auth.sendPasswordResetEmail(email);
        msg("Si le compte existe, un mail de réinitialisation a été envoyé.", true);
      } catch (er) { msg(authErr(er)) }
    };

    /* ===== Inscription ===== */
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
      busy(e.target, true);
      let u = null;
      try {
        const taken = await db.ref("pseudos/" + pseudo).get();
        if (taken.exists()) return msg("Ce pseudo est déjà pris.");
        u = (await auth.createUserWithEmailAndPassword(email, p1)).user;
        /* Écriture atomique : profil + pseudo. Le code d’invitation est vérifié par les règles du serveur. */
        const upd = {};
        upd["users/" + u.uid] = { prenom, nom, tel, email, pseudo, invite: code, createdAt: firebase.database.ServerValue.TIMESTAMP };
        upd["pseudos/" + pseudo] = { uid: u.uid, email };
        try { await db.ref().update(upd) }
        catch (er) {
          await u.delete().catch(() => { }); u = null;
          return msg("Code d’invitation invalide (ou pseudo déjà pris).");
        }
        await u.sendEmailVerification();
        await auth.signOut(); u = null;
        e.target.reset();
        document.querySelector('.tabs button[data-t="in"]').click();
        msg("Compte créé ! Un mail de validation vient d’être envoyé à " + email + ". Cliquez sur le lien, puis connectez-vous.", true);
      } catch (er) {
        if (u) { await u.delete().catch(() => { }) }
        msg(authErr(er));
      } finally { busy(e.target, false) }
    };
