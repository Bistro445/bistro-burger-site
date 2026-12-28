"use strict";
/* Aide à la rédaction par IA dans les fiches « Les burgers » et « La carte » (api/admin/fiche-ia.js).
   Une proposition choisie remplit seulement le champ Description : rien n'est publié avant « Enregistrer ». */
(() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };

  // input : champ Description ; getName : nom du plat ; rubrique : catégorie de la carte.
  window.attachFicheIA = ({ input, getName, rubrique }) => {
    const original = input.value.trim(); // la fiche d'origine reste la source, même après avoir choisi une proposition
    let proposed = [];

    const box = el("div");
    box.style.cssText = "margin:12px 0 4px; padding:14px; border:1px solid rgba(27,109,95,.25); border-radius:12px;";
    const label = el("label", "field-label", "Précisions pour l'IA (facultatif)");
    const facts = el("input", "field");
    facts.id = input.id + "-ia-precisions";
    facts.autocomplete = "off";
    facts.placeholder = "Cuisson, origine de la viande, ce qui est fait maison…";
    label.htmlFor = facts.id;
    const btn = el("button", "btn-secondary", "✨ Améliorer avec l'IA");
    btn.type = "button";
    btn.style.marginTop = "12px";
    const status = el("p", "dashboard-note", "L'IA reprend uniquement ce que vous avez écrit. Vous choisissez, puis vous enregistrez.");
    const results = el("div");
    box.append(label, facts, btn, status, results);
    input.insertAdjacentElement("afterend", box);

    // Les précisions ne font pas partie du brouillon ; Entrée ne doit pas enregistrer la fiche.
    facts.addEventListener("input", (e) => e.stopPropagation());
    facts.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); btn.click(); } });

    function use(text) {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      status.textContent = "Texte placé dans « Description ». Vérifiez-le, puis cliquez sur « Enregistrer ».";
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

    btn.addEventListener("click", async () => {
      const current = input.value.trim();
      const desc = proposed.includes(current) ? original : current;
      btn.disabled = true;
      status.textContent = "Rédaction en cours…";
      try {
        const headers = await window.adminAuth.authHeader();
        const res = await fetch("/api/admin/fiche-ia", {
          method: "POST",
          headers: Object.assign({ "Content-Type": "application/json" }, headers),
          body: JSON.stringify({ nom: getName(), rubrique, desc, precisions: facts.value, avoid: proposed.slice(-6) }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "L'IA n'a pas répondu. Réessayez dans une minute.");
        proposed = proposed.concat(json.list.map((p) => p.text));
        results.replaceChildren(
          ...json.list.map((p) => card(p.text, p.manque.length ? "À vérifier, semble oublié : " + p.manque.join(", ") : "", () => use(p.text))),
          ...(desc ? [card("↺ Remettre : " + desc, "", () => use(desc))] : [])
        );
        status.textContent = json.premium
          ? "Rédigé avec le modèle premium. Cliquez sur un texte pour l'utiliser."
          : "Rédigé avec le modèle gratuit (premium non disponible : " + json.reason + ") Cliquez sur un texte pour l'utiliser.";
        btn.textContent = "✨ Autres propositions";
      } catch (err) {
        status.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
  };
})();
