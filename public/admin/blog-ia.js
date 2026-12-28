"use strict";
/* « Améliorer cet article avec l'IA » dans l'éditeur du blog (serveur : lib/seoArticles.js, action « improve » de /api/admin/seo-auto).
   La proposition s'affiche d'abord ; elle ne remplit le formulaire que si on la choisit, et rien n'est publié avant « Enregistrer ». */
(() => {
  const FIELDS = [["title", "Titre"], ["seoTitle", "Titre Google"], ["seoDesc", "Description Google"], ["excerpt", "Résumé"], ["imgAlt", "Description de l'image"], ["keyword", "Mot-clé"]];
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  async function call(payload) {
    const headers = Object.assign({ "Content-Type": "application/json" }, await window.adminAuth.authHeader());
    const res = await fetch("/api/admin/seo-auto", { method: "POST", headers, body: JSON.stringify(payload) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Le serveur n'a pas répondu. Réessayez dans une minute.");
    return json;
  }

  // before : élément devant lequel placer le bloc ; read() : champs du formulaire ; apply(champs) : les remplit ; clean(html) : nettoyage.
  window.attachBlogIA = ({ before, slug, read, apply, clean }) => {
    const box = el("details", "seo-panel");
    box.open = true;
    box.style.cssText = "margin-bottom:22px; overflow-wrap:anywhere;";
    const body = el("div", "seo-body");
    const label = el("label", "field-label", "Précisions pour l'IA (facultatif)");
    const facts = el("textarea", "field");
    facts.id = "bl-ia-precisions";
    facts.rows = 2;
    facts.maxLength = 1500;
    facts.placeholder = "Informations vraies à ajouter : nouveauté, conditions, public visé…";
    label.htmlFor = facts.id;
    const btn = el("button", "btn-secondary", "✨ Améliorer cet article");
    btn.type = "button";
    btn.style.marginTop = "12px";
    const status = el("p", "dashboard-note", "L'IA propose un texte plus précis et mieux référencé, à partir de l'article et des informations du site. Vous comparez avant d'accepter.");
    status.setAttribute("role", "status");
    const result = el("div");
    body.append(label, facts, btn, status, result);
    box.append(el("summary", "", "Améliorer avec l'IA"), body);
    before.insertAdjacentElement("beforebegin", box);

    let original = null;
    const button = (text, action) => {
      const b = el("button", "btn-secondary", text);
      b.type = "button";
      b.style.marginTop = "10px";
      b.addEventListener("click", action);
      return b;
    };

    function show(out) {
      const p = out.post;
      const errors = out.checks.filter((c) => c.level === "error");
      const list = el("ul", "seo-checks");
      out.checks.forEach((c) => list.append(el("li", "", (c.level === "error" ? "⛔ " : "⚠️ ") + c.msg)));
      const fields = el("div");
      FIELDS.forEach(([k, name]) => {
        if (!p[k]) return;
        const line = el("p", "dashboard-note");
        line.append(el("strong", "", name + " : "), p[k]);
        fields.append(line);
      });
      const preview = el("details");
      const text = el("div");
      text.style.cssText = "max-height:420px; overflow:auto; padding:12px; margin-top:8px; border:1px solid rgba(27,109,95,.25); border-radius:10px; line-height:1.6;";
      text.innerHTML = clean(p.body);
      preview.append(el("summary", "", "Lire le nouveau texte de l'article"), text);
      const accept = (f, msg) => {
        apply(f);
        status.textContent = msg + " Relisez, puis cliquez sur « Enregistrer » en bas de page.";
        actions.replaceChildren(button("↺ Remettre l'article d'origine", () => { apply(original); show(out); status.textContent = "Article d'origine remis."; }));
      };
      const actions = el("div");
      const meta = Object.fromEntries(FIELDS.map(([k]) => [k, p[k]]).filter((x) => x[1]));
      if (!errors.length) actions.append(button("Tout utiliser (texte et référencement)", () => accept(Object.assign({ body: p.body }, meta), "Article et référencement remplacés.")));
      if (out.metaOk) actions.append(button("Utiliser seulement les titres et descriptions", () => accept(meta, "Titres et descriptions remplacés.")));
      result.replaceChildren(fields, preview, list, actions);
      status.textContent = (out.premium ? "Rédigé avec le modèle premium." : "Rédigé avec le modèle standard (premium non disponible).") +
        (errors.length ? " Le nouveau texte contient des points à corriger (⛔) : relancez, il ne peut pas être utilisé tel quel." : "");
    }

    btn.addEventListener("click", async () => {
      const f = read();
      btn.disabled = true;
      result.replaceChildren();
      status.textContent = "Rédaction et vérifications en cours… (1 à 3 minutes, restez sur cette page)";
      try {
        if (!original) original = { title: f.title, seoTitle: f.seoTitle, seoDesc: f.seoDesc, excerpt: f.excerpt, imgAlt: f.imgAlt, keyword: f.keyword, body: f.body };
        const { job } = await call({ action: "improve", slug, precisions: facts.value, post: original });
        const limit = Date.now() + 10 * 60 * 1000;
        for (;;) {
          await new Promise((r) => setTimeout(r, 4000));
          if (!box.isConnected) return; // formulaire fermé
          const s = await call({ action: "improve_status", job });
          if (s.error) throw new Error(s.error);
          if (s.result) { show(s.result); break; }
          if (Date.now() > limit) throw new Error("La rédaction prend trop de temps. Réessayez plus tard.");
        }
        btn.textContent = "✨ Nouvelle proposition";
      } catch (err) {
        status.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });
  };
})();
