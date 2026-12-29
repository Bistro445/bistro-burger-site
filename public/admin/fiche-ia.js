"use strict";
/* Aide à la rédaction par IA dans les fiches burgers, carte, burger du moment et offres (api/admin/fiche-ia.js), et dans
   l'écran « Plat du jour » (mode « plat » : api/admin/descriptions.js, à partir de l'intitulé seul).
   Une proposition choisie remplit seulement le champ Description : rien n'est publié avant « Enregistrer ». */
(() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };

  // input : champ Description ; getName : nom du plat ; rubrique : catégorie de la carte ; getIngredients : liste des ingrédients
  // affichée à part (burgers, carte, burger du moment) → mode présentation ; plat : true pour le plat du jour.
  window.attachFicheIA = ({ input, getName, rubrique, getIngredients, plat, exemple, initial }) => {
    const original = input.value.trim(); // la fiche d'origine reste la source, même après avoir choisi une proposition
    let proposed = [];

    // Description sur plusieurs lignes (burgers, carte) : le champ grandit avec le texte, qui reste un seul paragraphe.
    if (input.dataset.autosize !== undefined) {
      const fit = () => { input.style.height = "auto"; input.style.height = input.scrollHeight + 4 + "px"; };
      input.style.resize = "vertical";
      input.style.lineHeight = "1.5";
      input.addEventListener("input", fit);
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
      fit();
    }

    const box = el("div");
    box.style.cssText = "margin:12px 0 4px; padding:14px; border:1px solid rgba(27,109,95,.25); border-radius:12px;";
    const label = el("label", "field-label", "Précisions pour l'IA (facultatif)");
    const facts = el("input", "field");
    facts.id = input.id + "-ia-precisions";
    facts.autocomplete = "off";
    facts.placeholder = exemple || "Cuisson, origine de la viande, ce qui est fait maison…";
    label.htmlFor = facts.id;
    const btn = el("button", "btn-secondary", "✨ Améliorer avec l'IA");
    btn.type = "button";
    btn.style.marginTop = "12px";
    const status = el("p", "dashboard-note", "L'IA reprend uniquement ce que vous avez écrit. Vous choisissez, puis vous enregistrez.");
    const results = el("div");
    if (getIngredients) status.textContent = "L'IA présente le plat et le met en valeur, sans réciter la liste d'ingrédients ni rien inventer. Vous choisissez, vous pouvez corriger, puis vous enregistrez.";
    if (plat) status.textContent = "L'IA explique le plat à partir de son intitulé. Vous choisissez, puis vous enregistrez.";
    box.append(...(plat ? [] : [label, facts]), btn, status, results);
    input.insertAdjacentElement("afterend", box);

    // Les précisions ne font pas partie du brouillon ; Entrée ne doit pas enregistrer la fiche.
    facts.addEventListener("input", (e) => e.stopPropagation());
    facts.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); btn.click(); } });

    function use(text) {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      status.textContent = "Texte placé dans « Description » : vous pouvez le modifier, puis cliquez sur « Enregistrer ».";
    }

    function card(text, note, action) {
      const b = el("button", "btn-secondary");
      b.type = "button";
      b.style.cssText = "display:block; width:100%; margin-top:8px; text-align:left; white-space:normal; line-height:1.5; height:auto;";
      b.append(el("span", "", text));
      if (note) {
        const n = el("span", "", note);
        n.style.cssText = "display:block; margin-top:6px; font-size:13px; color:#a33a2a;";
        b.append(n);
      }
      b.addEventListener("click", action);
      return b;
    }

    function show(list, previous) {
      results.replaceChildren(
        ...list.map((p) => card(p.text, p.manque.length ? "À vérifier, semble oublié : " + p.manque.join(", ") : "", () => use(p.text))),
        ...(previous ? [card("↺ Remettre : " + previous, "", () => use(previous))] : [])
      );
    }
    // Propositions déjà préparées (fiches-auto.js).
    if (initial && initial.length) {
      proposed = initial.slice();
      show(initial.map((text) => ({ text, manque: [] })), original);
      status.textContent = "Cliquez sur un texte pour l'utiliser. Vous pouvez ensuite le corriger.";
      btn.textContent = "✨ Autres propositions";
    }

    btn.addEventListener("click", async () => {
      const current = input.value.trim();
      const previous = proposed.includes(current) ? original : current;
      // getIngredients (burgers, carte, burger du moment) : l'IA écrit une présentation du plat au lieu de réciter les ingrédients.
      const ingredients = getIngredients ? getIngredients().trim() : "";
      const extra = getIngredients ? { presentation: true, ingredients } : {};
      btn.disabled = true;
      status.textContent = "Rédaction en cours…";
      try {
        const headers = await window.adminAuth.authHeader();
        const res = await fetch(plat ? "/api/admin/descriptions" : "/api/admin/fiche-ia", {
          method: "POST",
          headers: Object.assign({ "Content-Type": "application/json" }, headers),
          body: JSON.stringify(plat ? { titre: getName(), avoid: proposed.slice(-6) } : Object.assign({ nom: getName(), rubrique, desc: previous, precisions: facts.value, avoid: proposed.slice(-6) }, extra)),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "L'IA n'a pas répondu. Réessayez dans une minute.");
        const list = json.list.map((p) => (typeof p === "string" ? { text: p, manque: [] } : p));
        proposed = proposed.concat(list.map((p) => p.text));
        show(list, previous);
        status.textContent = json.premium
          ? "Rédigé avec le modèle premium. Cliquez sur un texte pour l'utiliser."
          : "Rédigé avec le modèle standard (premium non disponible" + (json.reason ? " : " + json.reason : "") + ") Cliquez sur un texte pour l'utiliser.";
        if (getIngredients && !ingredients) status.textContent += " Pour une présentation plus libre, remplissez d'abord la liste d'ingrédients : sans elle, le texte doit tous les citer.";
        btn.textContent = "✨ Autres propositions";
      } catch (err) {
        status.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
  };
})();
