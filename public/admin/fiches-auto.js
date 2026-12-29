"use strict";
/* Préparation automatique des fiches (29/12/2026) : pour chaque burger ou plat sans liste d'ingrédients, l'IA propose les
   ingrédients, les allergènes et une présentation (api/admin/fiche-ia.js), comme dans la fiche. Le restaurant relit et publie fiche par
   fiche : rien ne part sur le site avant « Valider et publier », et la case des allergènes n'est jamais cochée d'avance.
   Les propositions non publiées restent dans ce navigateur (AdminDrafts), jamais dans site_content (qui est public). */
(() => {
  const API_URL = "/api/admin/content";
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  const flat = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe").replace(/[^a-z]+/g, " ").trim();
  const hasList = (it) => Array.isArray(it.ingredients) && it.ingredients.some((r) => r && r.n);
  // Rubriques sans recette : une liste de parfums ou de boissons n'est pas une liste d'ingrédients.
  const HORS = /boisson|cave|vins?\b|menu|suppl[ée]ment/i;

  // Toutes les fiches d'une clé (« burgers » ou « cartes ») : { id, rubrique, item }.
  function allItems(key, data) {
    if (key === "burgers") return (data || []).flatMap((c) => (c.items || []).map((item) => ({ id: c.title + " > " + item.name, rubrique: "Burgers, " + c.title, item })));
    return Object.keys(data || {}).flatMap((mode) => Object.keys(data[mode] || {}).filter((t) => t !== "_order" && Array.isArray(data[mode][t])).flatMap((tab) =>
      data[mode][tab].flatMap((g) => (g.items || []).map((item) => ({ id: [mode, tab, g.title, item.name].join(" > "), rubrique: tab + ", " + g.title, item, hors: HORS.test(tab + " " + g.title) })))));
  }
  // À préparer : une composition est écrite (au moins deux éléments) et la liste d'ingrédients manque.
  const todo = (key, data) => allItems(key, data).filter((x) => x.item.name && !x.hors && !hasList(x.item) && /,/.test(x.item.desc || ""));

  async function api(url, options) {
    const headers = Object.assign({ "Content-Type": "application/json" }, await window.adminAuth.authHeader());
    const res = await fetch(url, Object.assign({ headers }, options));
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Le serveur n'a pas répondu. Réessayez dans une minute.");
    return json;
  }
  const load = async (key) => (await api(API_URL + "?key=" + key)).value;
  const askIA = (body) => api("/api/admin/fiche-ia", { method: "POST", body: JSON.stringify(body) });

  // Ingrédient déjà vérifié par le restaurant dans une autre fiche : mêmes allergènes. Ce que l'IA annonce en plus reste « à vérifier ».
  function withKnown(rows, known) {
    const reused = [];
    const list = rows.map((r) => {
      const k = known.get(flat(r.n));
      if (!k) return { n: r.n.charAt(0).toUpperCase() + r.n.slice(1), a: r.a, v: r.v };
      reused.push(k.n);
      return { n: k.n, a: k.a, v: r.a.filter((x) => !k.a.includes(x)) };
    });
    return { list, reused };
  }

  async function prepare(x, known) {
    const base = { nom: x.item.name, rubrique: x.rubrique, desc: x.item.desc, precisions: "" };
    const ing = await askIA(Object.assign({ mode: "ingredients" }, base));
    const { list, reused } = withKnown(ing.items, known);
    const pres = await askIA(Object.assign({ presentation: true, ingredients: list.map((r) => r.n).join(", ") }, base));
    const textes = pres.list.map((p) => p.text);
    return { source: x.item.desc, textes, desc: textes[Math.min(1, textes.length - 1)], ingredients: list, allergOk: false, reused, manque: ing.manque || [] };
  }

  // Bouton de l'écran d'accueil des burgers / de la carte.
  window.fichesAutoButton = ({ key, data, container, before, onBack }) => {
    const n = todo(key, data).length;
    if (!n || !before) return;
    const box = el("div");
    box.style.cssText = "margin:0 0 18px; padding:14px; border:1px solid rgba(27,109,95,.25); border-radius:12px;";
    const btn = el("button", "btn-secondary", "✨ Préparer les fiches à compléter (" + n + ")");
    btn.type = "button";
    btn.style.margin = "0";
    btn.addEventListener("click", () => open({ key, container, onBack }));
    box.append(btn, el("p", "dashboard-note", "L'IA prépare les ingrédients, les allergènes et la présentation. Vous relisez, puis vous publiez chaque fiche."));
    before.insertAdjacentElement("beforebegin", box);
  };

  async function open({ key, container, onBack }) {
    const root = el("div");
    const back = el("button", "back-btn", "‹ Retour");
    back.type = "button";
    back.addEventListener("click", onBack);
    const status = el("p", "dashboard-note", "Chargement…");
    status.setAttribute("role", "status");
    const cards = el("div");
    root.append(back, el("h1", "", "Fiches à relire"), status, cards);
    container.replaceChildren(root);
    window.scrollTo(0, 0);

    let data;
    try { data = await load(key); } catch (err) { status.textContent = err.message; return; }
    const known = new Map();
    allItems(key, data).filter((x) => x.item.allergOk === true && hasList(x.item)).forEach((x) => x.item.ingredients.forEach((r) => {
      const k = flat(r.n), a = r.a || [], old = known.get(k);
      // Deux fiches vérifiées différentes : on garde tous les allergènes cités.
      known.set(k, { n: old ? old.n : r.n, a: old ? [...new Set(old.a.concat(a))] : a });
    }));

    const storeKey = "fiches-auto:" + key;
    const saved = (window.AdminDrafts.load(storeKey) || {}).data || {};
    const list = todo(key, data);
    // On ne garde que les propositions dont la fiche n'a pas changé depuis.
    const ready = {};
    list.forEach((x) => { if (saved[x.id] && saved[x.id].source === x.item.desc) ready[x.id] = saved[x.id]; });
    const store = () => window.AdminDrafts.save(storeKey, ready);
    const left = new Set(list.map((x) => x.id));
    let working = true, failed = 0;

    const refresh = () => {
      const r = Object.keys(ready).length;
      status.textContent = !left.size ? "Toutes les fiches préparées sont publiées. Merci !"
        : working ? "Préparation en cours : " + r + " sur " + left.size + ". Vous pouvez déjà relire les fiches prêtes."
        : r + " fiche" + (r > 1 ? "s" : "") + " à relire. Rien n'est en ligne avant « Valider et publier »." + (failed ? " " + failed + " à réessayer." : "");
    };

    const slots = list.map((x, i) => {
      const slot = el("details");
      slot.style.cssText = "margin:0 0 12px; padding:14px; border:1px solid rgba(27,109,95,.25); border-radius:12px;";
      const head = el("summary");
      head.style.cssText = "cursor:pointer; font-weight:700; font-size:17px;";
      const tag = el("span", "", "en attente");
      tag.style.cssText = "font-weight:400; font-size:13px; margin-left:8px; color:#666;";
      head.append(el("span", "", x.item.name), tag);
      const body = el("div");
      body.style.marginTop = "14px";
      slot.append(head, body);
      cards.append(slot);
      return { x, i, slot, tag, body };
    });
    const openNext = () => { const s = slots.find((o) => ready[o.x.id] && left.has(o.x.id)); if (s) { s.slot.open = true; return s; } return null; };

    function show(o) {
      const { x, i, slot, tag, body } = o;
      const p = ready[x.id];
      tag.textContent = "à relire";
      body.replaceChildren();
      const label = el("label", "field-label", "Description (modifiable : cliquez dans le texte)");
      const input = el("textarea", "field");
      input.id = "fa-desc-" + i;
      input.rows = 4;
      input.dataset.autosize = "";
      input.value = x.item.desc; // texte d'origine : source de l'IA et du bouton « Remettre »
      label.htmlFor = input.id;
      const end = el("div");
      body.append(label, input, end);
      let ing = null;
      window.attachFicheIA({
        input,
        getName: () => x.item.name,
        rubrique: x.rubrique,
        getIngredients: () => (ing ? ing.read().ingredients || [] : []).map((r) => r.n).join(", "),
        initial: p.textes,
      });
      input.value = p.desc;
      ing = window.attachIngredients({ before: end, item: p, descInput: input, getName: () => x.item.name, rubrique: x.rubrique });
      const notes = [];
      if (p.reused.length) notes.push("Allergènes repris de vos fiches déjà vérifiées : " + p.reused.join(", ") + ".");
      if (p.manque.length) notes.push("Semble oublié par l'IA : " + p.manque.join(", ") + ".");
      if (notes.length) end.append(el("p", "dashboard-note", notes.join(" ")));
      const go = el("button", "btn-primary", "Valider et publier cette fiche");
      go.type = "button";
      const msg = el("p", "dashboard-note");
      msg.setAttribute("role", "status");
      end.append(go, msg);

      const keep = () => { if (ready[x.id]) { Object.assign(ready[x.id], { desc: input.value }, ing.raw()); store(); } };
      body.oninput = keep;
      body.onchange = keep;
      // Le champ se met à la bonne hauteur seulement quand la fiche est dépliée.
      const fit = () => { if (slot.open) input.dispatchEvent(new Event("input")); };
      slot.ontoggle = fit;
      fit();

      go.addEventListener("click", async () => {
        const fields = ing.read();
        const desc = input.value.replace(/\s+/g, " ").trim();
        if (!desc || !fields.ingredients) { msg.textContent = "La description et la liste d'ingrédients doivent être remplies."; return; }
        const pending = ing.pending();
        if (fields.allergOk && pending.length && !confirm("Allergènes encore marqués « ? » :\n" + pending.join("\n") + "\n\nIls ne seront PAS indiqués aux clients. Avez-vous vérifié qu'ils sont absents ?")) return;
        if (!fields.allergOk && !confirm("La case « J'ai vérifié les allergènes » n'est pas cochée : le site invitera les clients à se renseigner auprès de l'équipe. Publier quand même ?")) return;
        cards.querySelectorAll(".btn-primary").forEach((b) => { b.disabled = true; }); // une publication à la fois
        msg.textContent = "Publication…";
        try {
          // Relecture juste avant d'écrire : les photos, prix et autres fiches restent ceux qui sont en ligne.
          const fresh = await load(key);
          const same = allItems(key, fresh).filter((y) => y.id === x.id);
          if (same.length !== 1 || (same[0].item.desc || "") !== x.item.desc || hasList(same[0].item)) throw new Error("Cette fiche a été modifiée entre-temps. Revenez en arrière, puis rouvrez cette page.");
          Object.assign(same[0].item, { desc }, fields);
          const res = await api(API_URL, { method: "PUT", body: JSON.stringify({ key, value: fresh }) });
          left.delete(x.id);
          delete ready[x.id];
          store();
          tag.textContent = res.deployTriggered === false ? "enregistrée, en ligne dans quelques minutes" : "✓ publiée";
          tag.style.color = "#1B6D5F";
          slot.open = false;
          body.replaceChildren(el("p", "dashboard-note", "Pour la modifier de nouveau, ouvrez sa fiche habituelle."));
          refresh();
          const next = openNext();
          (next ? next.slot : slot).scrollIntoView({ block: "start" });
        } catch (err) {
          msg.textContent = err.message;
        } finally {
          cards.querySelectorAll(".btn-primary").forEach((b) => { b.disabled = false; });
        }
      });
    }

    async function make(o) {
      o.tag.textContent = "préparation…";
      o.body.replaceChildren();
      try {
        const p = await prepare(o.x, known);
        ready[o.x.id] = p;
        store();
        if (!root.isConnected) return true;
        show(o);
        if (!slots.some((s) => s.slot.open)) openNext();
        return true;
      } catch (err) {
        o.tag.textContent = "à réessayer";
        const retry = el("button", "btn-secondary", "Réessayer");
        retry.type = "button";
        retry.addEventListener("click", async () => { if (await make(o)) { failed--; refresh(); } });
        o.body.replaceChildren(el("p", "dashboard-note", err.message), retry);
        return false;
      }
    }

    slots.filter((o) => ready[o.x.id]).forEach(show);
    openNext();
    for (const o of slots) {
      if (ready[o.x.id] || !left.has(o.x.id)) continue;
      refresh();
      if (!(await make(o))) failed++;
      if (!root.isConnected) return; // écran quitté : ce qui est prêt est gardé, le reste reprendra à la prochaine ouverture
    }
    working = false;
    refresh();
  }
})();
