"use strict";
/* Rubrique « Plat du jour express » (refaite le 09/12/2026) : un formulaire fixe dans l'ordre Plat du jour, Suggestions
   (chaque plat : intitulé, description, prix sur place, prix à emporter), une story qui montre tout ce qui est rempli,
   et « Publier ». « Générer les descriptions » donne jusqu'à 3 propositions sans étiquette, écrites sans IA (platdujour-descriptions.js,
   gratuit, aucune clé). Un lien /admin/#express=<données> ouvre la rubrique déjà remplie ; rien n'est jamais
   publié sans un clic sur « Publier ». */
(() => {
  const API_URL = "/api/admin/content";
  const PUBLIC_URL = "/api/plat-du-jour";
  const DRAFT_KEY = "platdujour-express-v2";
  const UNDO_KEY = "platdujour-express-annuler";
  const INCOMING_KEY = "bb-admin-express-incoming";
  const MODEL_KEY = "bb-admin-express-modele";
  const IG_URL = "/api/admin/instagram";
  const view = document.getElementById("pdjexpress-view");
  if (!view) return;

  /* ---------- Lien entrant ---------- */
  (function readLink() {
    const m = window.location.hash.match(/^#express(?:=([\w-]+))?$/);
    if (!m) return;
    // Gardé le temps de la connexion, puis retiré de l'adresse.
    try { if (m[1]) sessionStorage.setItem(INCOMING_KEY, m[1]); } catch {}
    history.replaceState(null, "", window.location.pathname + window.location.search);
    window.adminStartSection = "pdjexpress";
  })();

  function takeIncoming() {
    let raw = null;
    try {
      raw = sessionStorage.getItem(INCOMING_KEY);
      sessionStorage.removeItem(INCOMING_KEY);
    } catch {}
    if (!raw) return null;
    try {
      const bin = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
      const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
      const plats = (Array.isArray(json.plats) ? json.plats : []).slice(0, 6).map((x, i) => {
        const s = (k) => String(x && x[k] != null ? x[k] : "").trim().slice(0, 400);
        return fixDish({
          titre: s("titre") + (s("accompagnement") ? ", " + s("accompagnement") : ""),
          description: s("description"), surPlace: cleanPrice(s("surPlace")), emporter: cleanPrice(s("emporter")),
          horaire: i ? "" : s("horaire"), date: i ? today() : "",
        });
      });
      if (!plats.length || !plats[0].titre) return null;
      return { plats, questions: (Array.isArray(json.questions) ? json.questions : []).slice(0, 5).map((q) => String(q).slice(0, 200)) };
    } catch {
      return null;
    }
  }

  /* ---------- Petits outils ---------- */
  const $ = (id) => document.getElementById(id);
  const el = (tag, props, ...kids) => {
    const node = Object.assign(document.createElement(tag), props || {});
    node.append(...kids);
    return node;
  };
  // « date » : jour où la suggestion a été ajoutée ou décalée (le site et la story affichent toujours le jour en cours).
  const emptyDish = (date) => ({ titre: "", description: "", surPlace: "", emporter: "", horaire: "", date: date || "" });
  const fixDish = (x) => Object.assign(emptyDish(), ...["titre", "description", "surPlace", "emporter", "horaire", "date"].map((k) => ({ [k]: String((x && x[k]) || "") })));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const pad2 = (n) => String(n).padStart(2, "0");
  const iso = (d) => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  const today = () => iso(new Date());
  function dateFr(value) {
    if (!value) return "";
    return cap(new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(value + "T12:00:00")));
  }
  // « 16.9 », « 16,90 € » → « 16,90 » ; « 17 » → « 17 »
  function cleanPrice(value) {
    const m = String(value || "").replace(/\s/g, "").match(/^(\d{1,3})(?:[.,€](\d{1,2}))?€?$/);
    if (!m) return "";
    return m[2] && Number(m[2]) ? m[1] + "," + m[2].padEnd(2, "0") : m[1];
  }
  function priceText(p) {
    const a = cleanPrice(p.surPlace);
    const b = cleanPrice(p.emporter);
    if (a && b) return a + " € sur place · " + b + " € à emporter";
    if (a) return a + " € sur place";
    return b ? b + " € à emporter" : "";
  }
  const badPrice = (p) => ["surPlace", "emporter"].some((k) => p[k].trim() && !cleanPrice(p[k]));
  const filled = (p) => !!(p.titre.trim() || p.description.trim() || p.surPlace.trim() || p.emporter.trim());

  /* ---------- Données du site ---------- */
  function normalize(value) {
    const v = value || {};
    const pick = (x, keys) => keys.reduce((o, k) => { o[k] = String((x && x[k]) || ""); return o; }, {});
    const list = Array.isArray(v.suggestions) ? v.suggestions : v.suggestion ? [v.suggestion] : [];
    return {
      plat: pick(v.plat, ["label", "date", "horaire", "title", "description", "price"]),
      suggestions: list.map((s) => pick(s, ["label", "title", "description", "price", "date"])),
    };
  }
  const sign = (value) => JSON.stringify(normalize(value));

  async function apiGet() {
    const headers = await window.adminAuth.authHeader();
    const res = await fetch(API_URL + "?key=plat_du_jour", { headers, cache: "no-store" });
    if (!res.ok) throw new Error(res.status === 401 ? "Votre session a expiré. Reconnectez-vous, votre texte est gardé." : "Le site ne répond pas. Vérifiez la connexion et réessayez.");
    return normalize((await res.json()).value);
  }
  async function apiSave(value) {
    const headers = await window.adminAuth.authHeader();
    const res = await fetch(API_URL, {
      method: "PUT",
      headers: Object.assign({ "Content-Type": "application/json" }, headers),
      body: JSON.stringify({ key: "plat_du_jour", value }),
    });
    if (!res.ok) throw new Error(res.status === 401 ? "Votre session a expiré. Reconnectez-vous, votre texte est gardé." : "L'enregistrement a échoué. Réessayez.");
    if ((await res.json()).deployTriggered === false) {
      throw new Error("Enregistré, mais le site met un peu plus de temps à se mettre à jour. Vérifiez la page d'accueil dans 5 minutes.");
    }
    // Relecture : on n'annonce « en ligne » que si le site a bien gardé ce qu'on a envoyé.
    if (sign(await apiGet()) !== sign(value)) throw new Error("Le site n'affiche pas ce qui a été envoyé. Rouvrez la rubrique et vérifiez.");
  }
  // Bug du 09/12/2026 : la page d'accueil relit /api/plat-du-jour, qu'Hostinger gardait en copie (jusqu'à 20 min constatées).
  // Après « Publier », on lit cette même adresse publique, sans copie, pour annoncer « visible sur le site ».
  async function publicShows(value) {
    try {
      const res = await fetch(PUBLIC_URL + "?t=" + Date.now(), { cache: "no-store" });
      return res.ok && sign((await res.json()).value) === sign(value);
    } catch {
      return false;
    }
  }

  /* ---------- État ---------- */
  // state.plats[0] = plat du jour (intitulé vide possible), state.plats[1…] = suggestions.
  let state = null;
  let draftTimer = null;
  // Ce qui compte pour savoir si la saisie diffère de ce qui est en ligne.
  const formKey = () => JSON.stringify(state.plats.filter((p, i) => !i || filled(p))
    .map((p) => [p.titre.trim(), p.description.trim(), cleanPrice(p.surPlace), cleanPrice(p.emporter), p.horaire.trim()]));
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      // Une saisie identique à ce qui est en ligne n'est pas un brouillon (sinon elle revenait comme « non publiée »).
      if (formKey() === state.base) window.AdminDrafts.clear(DRAFT_KEY);
      else window.AdminDrafts.save(DRAFT_KEY, { plats: state.plats, variant: state.variant || 0, day: today(), base: sign(state.live) });
    }, 500);
  }
  function say(id, text, kind) {
    const box = $(id);
    if (!box) return;
    box.textContent = text || "";
    box.hidden = !text;
    box.className = kind === "ok" ? "password-success" : kind === "error" ? "login-error" : "dashboard-note";
  }

  const SKELETON =
    '<button type="button" class="back-btn" id="px-back">‹ Retour</button>' +
    "<h1>Plat du jour express</h1>" +
    '<p class="dashboard-note px-lead">Trois étapes : écrivez le plat du jour, ajoutez vos suggestions, puis publiez. La story et le message WhatsApp se font tout seuls.</p>' +
    '<div class="px-layout" id="px-layout" role="group" aria-label="Largeur des panneaux"><span>Largeur des panneaux</span>' +
    '<button type="button" data-w="eq">Équilibrée</button><button type="button" data-w="form">Formulaire large</button><button type="button" data-w="prev">Aperçu large</button></div>' +
    '<div class="px-grid" id="px-grid"><div class="px-work">' +
    '<div id="px-msg" role="status" hidden></div>' +
    '<ul class="px-questions" id="px-questions" hidden></ul>' +
    '<section class="px-block"><h2>Plat du jour</h2><div id="px-plat"></div></section>' +
    '<section class="px-block"><h2>Suggestions</h2><div id="px-sug-list"></div>' +
    '<button type="button" class="btn-secondary px-btn" id="px-add-sug">+ Ajouter une suggestion</button></section>' +
    '<section class="px-block px-publish"><h2>Publier</h2>' +
    '<div id="px-ig-zone" hidden><p class="px-label" id="px-ig-text"></p><div id="px-ig-list"></div></div>' +
    '<button type="button" class="btn-primary px-btn" id="px-publish">Publier</button>' +
    '<button type="button" class="btn-secondary px-btn" id="px-ig-only" hidden>Publier sur Instagram</button>' +
    '<div id="px-pub-msg" role="status" hidden></div>' +
    '<button type="button" class="btn-secondary px-btn" id="px-ig-retry" hidden>Publier la story sur Instagram</button>' +
    '<button type="button" class="btn-secondary px-btn" id="px-share" hidden>Partager l\'image affichée</button>' +
    '<button type="button" class="px-link" id="px-undo" hidden>Remettre la version précédente en ligne</button>' +
    '<button type="button" class="px-link" id="px-reset">Repartir de ce qui est en ligne</button>' +
    '<details class="px-details" id="px-ig-setup"><summary>Instagram : publication automatique des stories</summary>' +
    '<p class="dashboard-note" id="px-ig-state"></p>' +
    '<div id="px-ig-form"><ol class="px-steps">' +
    "<li>Sur <strong>business.facebook.com</strong> → Paramètres → <strong>Utilisateur(ice)s système</strong> → « StoriesSite » (accès Contenu à la page et au compte Instagram, app « Bistro Burger Stories »).</li>" +
    "<li>Cliquez sur <strong>Générer un token</strong> : app « Bistro Burger Stories », expiration <strong>Jamais</strong>, autorisations <strong>instagram_basic, instagram_content_publish, pages_show_list, pages_read_engagement, business_management</strong>.</li>" +
    "<li>Copiez la clé et collez-la ci-dessous. Ne l'envoyez à personne, ni par message, ni dans une discussion.</li></ol>" +
    '<label class="px-label" for="px-ig-token">Clé Instagram</label><textarea class="field" id="px-ig-token" rows="3" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore placeholder="Collez ici la clé copiée chez Meta"></textarea>' +
    '<button type="button" class="btn-secondary px-btn" id="px-ig-connect">Relier le compte</button></div>' +
    '<button type="button" class="px-link" id="px-ig-disconnect" hidden>Retirer la connexion Instagram</button>' +
    '<div id="px-ig-msg" role="status" hidden></div></details>' +
    "</section></div>" +
    // Panneau de droite (refait le 21/12/2026 : « trop d'éléments, aère, occupe tout l'espace ») : l'image et son message WhatsApp
    // côte à côte ; la modification par discussion, la photo et l'aperçu du site sont repliés.
    '<aside class="px-result" id="px-result">' +
    '<section class="px-block px-pick"><h2>Aperçu et messages</h2>' +
    '<p class="px-sub">Choisissez l\'image : le message WhatsApp qui l\'accompagne s\'affiche à côté.</p>' +
    '<div class="px-tabs" id="px-tabs" role="group" aria-label="Image affichée" hidden></div>' +
    '<div class="px-pair">' +
    '<div class="px-box px-story-box"><h3>Story</h3>' +
    '<div class="px-tabs" id="px-models" role="group" aria-label="Modèle de story"></div>' +
    '<p class="dashboard-note" id="px-model-note"></p>' +
    '<div id="px-phrase-zone" hidden><label class="px-label" for="px-phrase">Phrase d\'annonce (facultatif)</label><input class="field" id="px-phrase" maxlength="34"></div>' +
    '<canvas id="px-story" width="1080" height="1920" role="img" aria-label="Visuel de story du plat sélectionné"></canvas>' +
    '<div class="px-actions"><button type="button" class="btn-secondary px-btn" id="px-regen">Régénérer la story</button>' +
    '<button type="button" class="btn-secondary px-btn" id="px-download">Enregistrer les images</button></div>' +
    '<details class="px-details"><summary>Ajouter une photo du plat (modèle Fond vert)</summary>' +
    '<input type="file" id="px-photo" accept="image/*" aria-label="Photo du plat"></details>' +
    '<div id="px-img-msg" role="status" hidden></div></div>' +
    '<div class="px-box" id="px-wa-zone" hidden><h3>Message WhatsApp</h3>' +
    '<p class="px-sub">Modifiable. Collez-le dans la Chaîne avec l\'image enregistrée.</p>' +
    '<div class="px-tabs" id="px-wa-forms" role="group" aria-label="Longueur du message"></div>' +
    '<textarea class="field" id="px-wa" rows="12" autocomplete="off" spellcheck="true" aria-label="Message WhatsApp de cette image"></textarea>' +
    '<div class="px-actions"><button type="button" class="btn-secondary px-btn" id="px-wa-copy">Copier le message</button>' +
    '<button type="button" class="btn-secondary px-btn" id="px-wa-regen">Régénérer le message</button></div>' +
    '<button type="button" class="btn-primary px-btn" id="px-wa-publish">Publier sur WhatsApp</button>' +
    '<button type="button" class="px-link" id="px-wa-reset">Remettre le message d\'origine</button>' +
    '<div id="px-wa-msg" role="status" hidden></div></div>' +
    '</div></section>' +
    '<details class="px-block px-fold px-chat"><summary>Demander une modification</summary>' +
    '<div class="px-chat-log" id="px-chat-log" aria-live="polite"></div>' +
    '<form class="px-chat-form" id="px-chat-form"><input class="field" id="px-chat-in" autocomplete="off" enterkeyhint="send" placeholder="Ex. : prix 17, fond vert" aria-label="Modification à faire">' +
    '<button type="submit" class="btn-primary">Envoyer</button></form>' +
    '<div class="px-tabs px-chat-ideas" id="px-chat-ideas" aria-label="Exemples"></div></details>' +
    '<details class="px-block px-fold"><summary>Voir le plat tel qu\'il apparaîtra sur le site</summary><div id="px-preview"></div></details></aside></div>';

  /* ---------- Descriptions : IA du serveur d'abord (api/admin/descriptions.js : Gemini gratuit ou ChatGPT, clés GEMINI_API_KEY / OPENAI_API_KEY, 10/12/2026),
     sinon jusqu'à 3 propositions écrites SANS IA (platdujour-descriptions.js, gratuit) ---------- */
  const gens = new WeakMap();
  async function generate(p) {
    const prev = gens.get(p);
    const titre = p.titre.trim();
    if (!titre) {
      gens.set(p, { error: "Écrivez d'abord l'intitulé du plat." });
      updateGen(p);
      return;
    }
    if (prev && prev.loading) return;
    // Chaque relance demande d'autres tournures ; un nouvel intitulé repart de zéro.
    const same = prev && prev.titre === titre;
    const version = same ? prev.version + 1 : 0;
    gens.set(p, Object.assign({}, same ? prev : {}, { loading: true, error: "", titre, version }));
    updateGen(p);
    // 21/12/2026 : approche MIXTE. 1) le serveur cherche sur Google puis Gemini rédige à partir des résultats ; 2) si Gemini ne répond
    // pas (quota, panne, aucune clé), repli automatique : descriptions sans IA + définitions trouvées sur Google.
    let list = null, web = [], note = "", reason = "";
    const headers = Object.assign({ "Content-Type": "application/json" }, await window.adminAuth.authHeader());
    try {
      const r = await fetch("/api/admin/descriptions", { method: "POST", headers, body: JSON.stringify({ titre, avoid: same && prev.ai ? prev.list : [] }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && Array.isArray(j.list) && j.list.length) { list = j.list; note = j.premium ? "Rédigé avec le modèle premium." : ""; }
      else reason = j.code === "no_key" ? "Aucune clé d'IA n'est installée sur le serveur." : j.error || "";
    } catch { /* repli ci-dessous */ }
    if (!list) {
      // La vraie raison du refus (quota Gemini atteint, clé refusée, service indisponible…) est donnée par le serveur.
      note = (reason || "L'IA n'a pas répondu.") + " Voici des descriptions écrites sans IA, avec les définitions trouvées sur Google.";
      try {
        const r = await fetch("/api/admin/descriptions", { method: "POST", headers, body: JSON.stringify({ titre, mode: "search" }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok && Array.isArray(j.defs)) web = j.defs;
      } catch { note = "L'IA n'a pas répondu : voici des descriptions écrites sans IA."; }
    }
    if (titre !== p.titre.trim()) return; // l'intitulé a changé pendant l'attente : on ne mélange pas
    if (list) {
      gens.set(p, { list, version, titre, ai: true, note });
    } else if (window.PlatDescriptions) {
      // Propositions sans étiquette (plus de « Simple / Soutenue / Détaillée » : demande du 09/12/2026).
      gens.set(p, { list: window.PlatDescriptions.propose(p.titre, version, web), version, titre, note });
    } else {
      gens.set(p, { error: "Les descriptions automatiques n'ont pas pu se charger. Rechargez la page, ou écrivez la description à la main." });
    }
    updateGen(p);
  }
  function genZone(p, i) {
    const g = gens.get(p) || {};
    const zone = el("div", { className: "px-gen", id: "px-gen" + i });
    if (g.error) zone.append(el("p", { className: "login-error", textContent: g.error }));
    if (g.loading) zone.append(el("p", { className: "dashboard-note", textContent: "Recherche du plat sur Google puis rédaction… (quelques secondes)" }));
    if (g.note) zone.append(el("p", { className: "dashboard-note", textContent: g.note }));
    if (g.list && !g.loading) {
      zone.append(el("p", { className: "dashboard-note", textContent: "Cliquez sur celle qui vous plaît. Vous pourrez encore la modifier." }));
      g.list.forEach((text) => {
        const b = el("button", { type: "button", className: "px-gen-card" }, el("span", { textContent: text }));
        b.setAttribute("aria-pressed", String(p.description.trim() === text));
        b.addEventListener("click", () => {
          p.description = text;
          const k = state.plats.indexOf(p);
          if ($("px-f" + k + "-description")) $("px-f" + k + "-description").value = text;
          updateGen(p);
          refresh();
        });
        zone.append(b);
      });
    }
    zone.hidden = !zone.children.length;
    return zone;
  }
  function updateGen(p) {
    const i = state.plats.indexOf(p);
    const old = $("px-gen" + i);
    if (old) old.replaceWith(genZone(p, i));
    const btn = $("px-gen-btn" + i);
    if (btn) {
      const g = gens.get(p) || {};
      btn.textContent = g.loading ? "Écriture en cours…" : g.list ? "Relancer la génération" : "Générer les descriptions";
      btn.disabled = !!g.loading;
    }
  }

  /* ---------- Formulaire ---------- */
  function field(p, i, key, label, opts) {
    const o = opts || {};
    const id = "px-f" + i + "-" + key;
    // autocomplete « off » + nom neutre : le 10/12/2026, le remplissage automatique de Chrome a mis l'adresse e-mail du compte
    // dans « Horaire » (le champ mot de passe de la clé Instagram, plus bas, lui fait croire à un formulaire de connexion).
    const input = el(o.long ? "textarea" : "input", { id, className: "field", value: p[key], autocomplete: "off", name: "px-" + key + "-" + i });
    input.setAttribute("autocomplete", "off");
    input.setAttribute("data-1p-ignore", "");
    input.setAttribute("data-lpignore", "true");
    if (o.long) input.rows = 3;
    if (o.placeholder) input.placeholder = o.placeholder;
    if (key === "surPlace" || key === "emporter") input.inputMode = "decimal";
    input.addEventListener("input", () => {
      p[key] = input.value;
      if (key === "description") updateGen(p);
      if (key === "titre" && !i) $("px-move").disabled = !p.titre.trim();
      refresh();
    });
    const wrapBox = el("div", {}, el("label", { htmlFor: id, className: "px-label", textContent: label }), input);
    if (o.hint) wrapBox.append(el("p", { className: "dashboard-note", textContent: o.hint }));
    return wrapBox;
  }
  function dishEditor(p, i) {
    const head = el("div", { className: "px-dish-head" });
    if (i) {
      const k = state.plats.slice(1).indexOf(p) + 1;
      head.append(el("h3", { textContent: "Suggestion " + k + (p.date ? " · du " + dateFr(p.date).toLowerCase() : "") }));
      const rm = el("button", { type: "button", className: "icon-btn icon-btn-beige", textContent: "✕", title: "Retirer cette suggestion" });
      rm.setAttribute("aria-label", "Retirer la suggestion " + k);
      rm.addEventListener("click", () => {
        state.plats.splice(state.plats.indexOf(p), 1);
        state.active = 0;
        renderDishes();
        refresh();
      });
      head.append(rm);
    }
    const gen = el("button", { type: "button", className: "btn-secondary px-btn", id: "px-gen-btn" + i, textContent: gens.get(p) && gens.get(p).list ? "Relancer la génération" : "Générer les descriptions" });
    gen.addEventListener("click", () => generate(p));
    const box = el("div", { className: "px-dish" + (i ? " is-sug" : "") }, head,
      field(p, i, "titre", "Intitulé", { placeholder: i ? "Ex. : Côtelettes d'agneau marinées aux herbes" : "Ex. : Brochette de kefta d'agneau, sauce tahini",
        hint: "L'intitulé s'écrit tel quel sur la story, en un seul titre." }),
      field(p, i, "description", "Description", { long: true, placeholder: "Cliquez sur « Générer les descriptions » ou écrivez-la vous-même",
        hint: "Courte : 2 phrases, comme sur les anciennes stories. Sur Fond vert, une phrase qui commence par « Servi… » passe à la ligne." }),
      gen, genZone(p, i),
      el("div", { className: "px-prices", id: "px-prices" + i },
        field(p, i, "surPlace", "Prix sur place (€)", { placeholder: "16" }),
        field(p, i, "emporter", "Prix à emporter (€)", { placeholder: "Ex. : 15" })),
      el("p", { className: "px-warn", id: "px-price-warn" + i, hidden: true }));
    if (!i) {
      box.append(field(p, i, "horaire", "Horaire (facultatif)", { placeholder: "Ex. : jusqu'à 14h",
        hint: "Sur la story, il s'ajoute après « Dispo aujourd'hui » (ex. : « Dispo aujourd'hui, jusqu'à 14h »). Vide : « Dispo aujourd'hui » seul." }));
      const move = el("button", { type: "button", className: "btn-secondary px-btn", id: "px-move", textContent: "Décaler en suggestion ↓", disabled: !p.titre.trim() });
      move.addEventListener("click", moveToSuggestions);
      box.append(move, el("p", { className: "dashboard-note px-move-note", textContent: "Le plat passe dans les suggestions et la case se vide pour le nouveau plat du jour." }));
    }
    // La discussion modifie le plat sur lequel on travaille.
    // La story montre l'image du plat qu'on remplit.
    box.addEventListener("focusin", () => {
      state.active = state.plats.indexOf(p);
      const page = pageOf(p);
      if (page !== state.page) { state.page = page; renderTabs(); draw(); }
    });
    return box;
  }
  function renderDishes() {
    $("px-plat").replaceChildren(dishEditor(state.plats[0], 0));
    const sugs = state.plats.slice(1);
    $("px-sug-list").replaceChildren(...(sugs.length
      ? sugs.map((p, k) => dishEditor(p, k + 1))
      : [el("p", { className: "dashboard-note", textContent: "Aucune suggestion pour l'instant." })]));
  }
  // « Décaler en suggestion » : le plat du jour devient une suggestion datée d'aujourd'hui, la case se vide.
  // Pas de chemin inverse (demande du 09/12/2026) : « annule » dans la discussion ne revient pas avant ce moment.
  function moveToSuggestions() {
    const p = state.plats[0];
    if (!p.titre.trim()) return;
    p.date = today();
    p.horaire = "";
    state.plats.splice(1, 0, p);
    state.plats[0] = emptyDish();
    state.active = 0;
    state.chatUndo = [];
    renderDishes();
    refresh();
    say("px-msg", "« " + p.titre.trim() + " » est maintenant en suggestion. Écrivez le nouveau plat du jour.", "ok");
    $("px-f0-titre").focus();
  }
  function addSuggestion() {
    state.plats.push(emptyDish(today()));
    renderDishes();
    refresh();
    $("px-f" + (state.plats.length - 1) + "-titre").focus();
  }

  function buildValue() {
    const p = state.plats[0];
    return {
      plat: {
        label: state.live.plat.label || "Plat du jour",
        // La date publiée est toujours celle du jour (demande du 09/12/2026).
        date: today(),
        horaire: p.horaire.trim(),
        title: p.titre.trim(),
        description: p.description.trim(),
        price: priceText(p),
      },
      suggestions: state.plats.slice(1).filter((s) => s.titre.trim()).map((s) => ({
        label: "Suggestion du jour", title: s.titre.trim(), description: s.description.trim(), price: priceText(s), date: s.date || today(),
      })),
    };
  }
  function problem() {
    for (let i = 0; i < state.plats.length; i++) {
      const p = state.plats[i];
      if (i && !filled(p)) continue;
      const name = i ? "la suggestion " + (p.titre.trim() ? "« " + p.titre.trim() + " »" : i) : "le plat du jour";
      if (!p.titre.trim()) return [i ? "Il manque l'intitulé de la suggestion " + i + "." : "Écrivez le plat du jour.", "px-f" + i + "-titre"];
      // Une adresse e-mail n'a rien à faire sur l'accueil (remplissage automatique du navigateur, 10/12/2026).
      const mail = ["titre", "description", "horaire", "surPlace", "emporter"].find((k) => /\S+@\S+\.\S+/.test(p[k] || ""));
      if (mail) return ["Une adresse e-mail s'est glissée dans « " + ({ titre: "Intitulé", description: "Description", horaire: "Horaire", surPlace: "Prix sur place", emporter: "Prix à emporter" })[mail] + " » pour " + name + " (remplissage automatique du navigateur). Effacez-la avant de publier.", "px-f" + i + "-" + mail];
      if (badPrice(p)) return ["Le prix pour " + name + " n'est pas lisible. Écrivez par exemple 17 ou 16,90.", "px-f" + i + "-surPlace"];
      // Le prix sur place est obligatoire ; le prix à emporter peut rester vide pour un plat servi seulement sur place
      // (demande du 10/12/2026 : « prix unique sur place à 22 euros ») : le site et la story n'affichent alors que « sur place ».
      if (!cleanPrice(p.surPlace)) return ["Il manque le prix sur place pour " + name + ".", "px-f" + i + "-surPlace"];
    }
    // Aucune suggestion : permis depuis le 10/12/2026 (l'accueil écrit alors « Pas de suggestion aujourd'hui » dans l'encadré).
    return null;
  }

  function renderPreview() {
    const v = buildValue();
    const card = (cls, small, d) => {
      const c = el("div", { className: "px-site " + cls }, el("span", { textContent: small }), el("h3", { textContent: d.title || "Plat du jour à écrire" }));
      if (d.description) c.append(el("p", { textContent: d.description }));
      c.append(el("strong", { textContent: d.price || "Prix à compléter" }));
      return c;
    };
    $("px-preview").replaceChildren(
      card("", dateFr(v.plat.date) + (v.plat.horaire ? " · " + v.plat.horaire : ""), v.plat),
      ...v.suggestions.map((s) => card("is-sug", "Suggestion du jour", s)));
  }
  function renderTabs() {
    const tab = (text, on, click) => {
      const b = el("button", { type: "button", textContent: text });
      b.setAttribute("aria-pressed", String(on));
      b.addEventListener("click", click);
      return b;
    };
    $("px-models").replaceChildren(...Object.keys(MODELS).map((k) => tab(MODELS[k], k === state.model, () => {
      setModel(k);
      renderTabs();
      draw();
    })));
    // Une image par plat : plat du jour, suggestion 1, suggestion 2… (demande du 09/12/2026).
    const list = sections();
    state.page = Math.max(0, Math.min(state.page || 0, list.length - 1));
    $("px-tabs").hidden = list.length < 2;
    $("px-tabs").replaceChildren(...list.map((sec, k) => tab("Image : " + sec.label, k === state.page, () => {
      state.page = k;
      renderTabs();
      draw();
    })));
    renderIgPick();
    renderWa();
    $("px-model-note").textContent = MODEL_NOTES[state.model] || "";
    $("px-phrase-zone").hidden = state.model !== "annonce";
    $("px-phrase").placeholder = autoPhrase();
  }
  /* ---------- Message WhatsApp (21/12/2026, demande du restaurant) : un message par image, pour la Chaîne WhatsApp.
     Salutation, plat, prix, invitation à réserver, coordonnées (celles du site : pages/index.html). Modifiable à la main ;
     il se recopie et se colle dans WhatsApp avec l'image (WhatsApp n'a pas d'envoi automatique vers une Chaîne). ---------- */
  const WA_CONTACT = ["📞 04 65 84 89 18", "📍 ZAC Avon, Bretelle de la Plaine, 13120 Gardanne", "🌐 bistroburgergardanne.com", "📸 @bistroburger_gardanne"];
  const waEdits = new WeakMap(); // plat → { auto, text } : le message modifié à la main, tant que le plat n'a pas changé
  let waCur = null; // { p, auto } du message affiché
  // « Régénérer le message » : chaque clic passe à la formulation suivante (salutation + accroche) ; le 1er message (v = 0) est celui validé le 21/12.
  const waVar = new WeakMap();
  const waForm = new WeakMap(); // plat → 0 courte, 1 moyenne (par défaut), 2 complète
  const WA_FORMS = ["Courte", "Moyenne", "Complète"];
  const WA_HELLO = ["Bonjour à tous 👋", "Bonjour à toutes et à tous 👋", "Bonjour tout le monde 👋", "Bonjour, c'est Bistro Burger 👋"];
  const WA_HOOK_PLAT = ["Voici le plat du jour chez Bistro Burger :", "Le plat du jour est arrivé :", "Au menu aujourd'hui chez Bistro Burger :", "Aujourd'hui, notre plat du jour :"];
  const WA_HOOK_SUG = ["Une suggestion du jour à découvrir :", "Notre suggestion du jour :", "Aujourd'hui, côté suggestion :", "Une suggestion du jour pour vous :"];
  const WA_HOOK_SUG2 = ["Une autre suggestion du jour :", "Et aussi, une suggestion du jour :", "Notre autre suggestion du jour :", "Une seconde suggestion du jour :"];
  function waMessage(sec, k) {
    const p = sec.dishes[0], v = waVar.get(p) || 0;
    const a = cleanPrice(p.surPlace), b = cleanPrice(p.emporter);
    const prix = a && b ? a + " € sur place · " + b + " € à emporter" : a ? a + " € sur place" : b ? b + " € à emporter" : "";
    const bonjour = WA_HELLO[v === 0 ? k % 2 : (v + k) % WA_HELLO.length];
    const hooks = sec.big ? WA_HOOK_PLAT : k > 1 ? WA_HOOK_SUG2 : WA_HOOK_SUG;
    const accroche = hooks[v % hooks.length];
    const f = waForm.has(p) ? waForm.get(p) : 1;
    const titre = (sec.big ? "🍽️ *" : "⭐ *") + p.titre.trim().replace(/\s+/g, " ") + "*";
    const prixL = prix ? "💶 " + prix : null, horL = p.horaire.trim() ? "⏰ " + dispoText(p) : null;
    const desc = p.description.trim().replace(/\s+/g, " ");
    // Trois formes, comme les descriptions : courte (titre, prix, téléphone, site), moyenne (le message validé le 21/12),
    // complète (moyenne + description du plat).
    const lines = f === 0
      ? [accroche, "", titre, prixL, horL, "", WA_CONTACT[0], WA_CONTACT[2]]
      : f === 2
        ? [bonjour, accroche, "", titre, desc ? desc : null, prixL, horL, "", "N'hésitez pas à réserver ou passer commande.", "", ...WA_CONTACT]
        : [bonjour, accroche, "", titre, prixL, horL, "", "N'hésitez pas à réserver ou passer commande.", "", ...WA_CONTACT];
    return lines.filter((x) => x !== null).join("\n");
  }
  function renderWa(force) {
    const zone = $("px-wa-zone"), ta = $("px-wa");
    if (!zone || !ta) return;
    const list = sections(), k = state.page || 0, sec = list[k];
    zone.hidden = !sec;
    if (!sec) { waCur = null; return; }
    const p = sec.dishes[0], auto = waMessage(sec, k), e = waEdits.get(p);
    const same = waCur && waCur.p === p && waCur.auto === auto;
    waCur = { p, auto };
    // Les trois formes (courte / moyenne / complète) : on clique sur celle qui convient.
    const cur = waForm.has(p) ? waForm.get(p) : 1;
    $("px-wa-forms").replaceChildren(...WA_FORMS.map((label, i) => {
      const b = el("button", { type: "button", textContent: label });
      b.setAttribute("aria-pressed", String(i === cur));
      b.addEventListener("click", () => { waForm.set(p, i); waEdits.delete(p); renderWa(true); $("px-wa-msg").hidden = true; });
      return b;
    }));
    // On ne touche pas au texte pendant qu'on le modifie, ni quand rien n'a changé pour ce plat.
    if (!force && same) return;
    ta.value = e && e.auto === auto ? e.text : auto;
  }
  async function copyWa() {
    const ta = $("px-wa"), msg = $("px-wa-msg");
    let ok = false;
    try { await navigator.clipboard.writeText(ta.value); ok = true; } catch { /* repli ci-dessous */ }
    if (!ok) { ta.select(); try { ok = document.execCommand("copy"); } catch { ok = false; } }
    msg.hidden = false;
    msg.textContent = ok ? "Message copié. Collez-le dans la Chaîne WhatsApp avec l'image (« Enregistrer les images » pour l'avoir)." : "La copie a échoué : sélectionnez le texte et copiez-le à la main.";
  }
  // « Publier sur WhatsApp » : bouton prévu, pas encore relié (demande du 21/12/2026 : « qu'on reliera plus tard »).
  // Rien n'est envoyé. Quand la liaison existera (API WhatsApp Business), c'est ici qu'on enverra waCur + l'image de la page.
  function publishWa() {
    const msg = $("px-wa-msg");
    msg.hidden = false;
    msg.textContent = "WhatsApp n'est pas encore relié : rien n'a été envoyé. En attendant, utilisez « Copier le message WhatsApp » puis collez-le dans la Chaîne avec l'image.";
  }
  function refresh() {
    state.plats.forEach((p, i) => {
      const warn = $("px-price-warn" + i);
      if (!warn) return;
      const a = cleanPrice(p.surPlace), b = cleanPrice(p.emporter);
      const text = badPrice(p) ? "Prix illisible. Écrivez par exemple 17 ou 16,90."
        : !p.titre.trim() || (a && b) ? ""
        : !a && !b ? "Il manque les deux prix (sur place et à emporter)."
        : !a ? "Il manque le prix sur place." : "Il manque le prix à emporter.";
      warn.textContent = text;
      warn.hidden = !text;
      $("px-prices" + i).classList.toggle("is-missing", !!text);
    });
    renderPreview();
    renderTabs();
    draw();
    saveDraft();
  }
  function showUndo() {
    const u = window.AdminDrafts.load(UNDO_KEY);
    $("px-undo").hidden = !(u && u.data && u.data.after === sign(state.live));
  }

  /* ---------- Story : une image pour le plat du jour, une autre pour toutes les suggestions ---------- */
  const W = 1080, H = 1920, CREAM = "#EDE0D3", SOFT = "rgba(237,224,211,.82)", GREEN = "#12574C";
  const MODELS = { carte: "Carte crème", vert: "Fond vert", annonce: "Annonce" };
  // Chaque modèle reprend exactement une ancienne story du restaurant (demande du 10/12/2026). Texte affiché sous les onglets.
  const MODEL_NOTES = {
    carte: "Style beige, comme la story « Brochette de kefta » du 4 décembre : logo centré, carte crème, prix dans des cases vertes (un prix seul : case centrée), « Dispo aujourd’hui » dessous.",
    vert: "Comme la story « Enchiladas » du 25 novembre : logo en haut à gauche, textes alignés à gauche, gros prix, « Dispo aujourd’hui » avec une horloge. Photo du plat possible en haut.",
    annonce: "Comme la story « Couscous 3 viandes » du 30 novembre : tout centré, date du jour, phrase d’accroche, gros prix et « Réservation conseillée ».",
  };
  const logo = new Image();
  let ready = null;
  function assetsReady() {
    if (!ready) {
      logo.src = "../assets/logo-cream-sm.png";
      ready = Promise.all([
        logo.decode().catch(() => {}),
        ...["800 92px Rubik", "700 42px Rubik", "600 31px Rubik", "400 38px Geologica", "600 44px Geologica"].map((f) => document.fonts.load(f).catch(() => {})),
      ]);
    }
    return ready;
  }
  // « Régénérer » : 4 intitulés de rubrique par modèle (« LE PLAT DU JOUR EST ARRIVÉ », « AU MENU AUJOURD'HUI »…), le 1er étant
  // celui de la story d'origine. La mise en page et le texte des plats ne changent jamais.
  const VARIANTS = 4;
  const pick = (list) => list[(state.variant || 0) % list.length];
  const todayText = () => dateFr(today());
  const autoPhrase = () => pick(["Au menu aujourd’hui", "Ce midi au Bistro", "Aujourd’hui à l’ardoise", "Aujourd’hui au Bistro"]);
  const platKicker = () => pick(["LE PLAT DU JOUR", "AU MENU AUJOURD’HUI", "À L’ARDOISE", "NOTRE PLAT DU JOUR"]);
  const sugKicker = (n) => (n > 1
    ? pick(["LES SUGGESTIONS", "NOS SUGGESTIONS", "EN SUGGESTION", "LES SUGGESTIONS DU JOUR"])
    : pick(["LA SUGGESTION", "NOTRE SUGGESTION", "EN SUGGESTION", "LA SUGGESTION DU JOUR"]));
  const CARD_RINGS = [[[148, 216, 450], [1080, 775, 370]], [[940, 200, 430], [0, 1560, 400]], [[540, -40, 400], [1080, 1840, 330]], [[0, 980, 420], [1080, 250, 340]]];
  function wrap(g, text, max) {
    const lines = [];
    let cur = "";
    // Un nombre reste collé au mot suivant (« 3 viandes ») ; « : ; ! ? » restent collés au mot d'avant (jamais en début de ligne).
    for (const word of text.trim().replace(/\s+/g, " ").replace(/(^| )(\d+) /g, "$1$2 ").replace(/ ([:;!?»])/g, " $1").replace(/« /g, "« ").split(" ")) {
      const next = cur ? cur + " " + word : word;
      if (g.measureText(next).width > max && cur) { lines.push(cur); cur = word; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  const drawLogo = (g, x, y, w) => {
    // Le fichier du logo est légèrement transparent : dessiné deux fois, il a la même couleur crème que le texte.
    if (logo.naturalWidth) for (let n = 0; n < 2; n++) g.drawImage(logo, x, y, w, (w * logo.naturalHeight) / logo.naturalWidth);
  };
  const logoHeight = (w, fallback) => (logo.naturalWidth ? (w * logo.naturalHeight) / logo.naturalWidth : fallback);
  function box(g, x, y, w, h, r, color) { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
  function plainGround(g, circles) {
    g.fillStyle = GREEN;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(237,224,211,.11)";
    g.lineWidth = 3;
    for (const [x, y, r] of circles) { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }
  }
  // Une image par plat, dans l'ordre du formulaire : le plat du jour, puis chaque suggestion à part
  // (demande du 09/12/2026 : jamais le plat du jour et une suggestion, ni deux suggestions, sur la même image).
  // Un plat sans intitulé n'a pas d'image.
  function sections() {
    const out = [];
    const plat = state.plats[0];
    if (plat && plat.titre.trim()) out.push({ kicker: platKicker(), dishes: [plat], big: true, label: "Plat du jour" });
    const sugs = state.plats.slice(1).filter((p) => p.titre.trim());
    sugs.forEach((p, j) => out.push({ kicker: sugKicker(1), dishes: [p], big: false,
      label: sugs.length > 1 ? "Suggestion " + (j + 1) : "Suggestion" }));
    return out;
  }
  const pageOf = (p) => Math.max(0, sections().findIndex((sec) => sec.dishes.includes(p)));
  // Prix du plat : [intitulé, prix]. Un prix vide n'est pas dessiné (seul le prix sur place est obligatoire pour publier).
  const priceParts = (p) => [cleanPrice(p.surPlace) && ["SUR PLACE", cleanPrice(p.surPlace) + " €"], cleanPrice(p.emporter) && ["À EMPORTER", cleanPrice(p.emporter) + " €"]].filter(Boolean);
  // L'intitulé est toujours écrit EN ENTIER sur le visuel (demande du 10/12/2026 : « son riz basmati fait partie du plat ») :
  // splitTitle() ne fait que passer la partie après la 1re virgule en sous-titre.
  function emptyNote(g, y, color) {
    g.textAlign = "center"; g.fillStyle = color; g.font = "400 40px Geologica";
    g.fillText("Remplissez le plat du jour", W / 2, y);
    g.textAlign = "left";
  }

  /* Les 3 modèles reproduisent EXACTEMENT les anciennes stories du restaurant (demande du 10/12/2026 : « voici les modèles de
     visuels que tu dois utiliser, même style exactement ») : Carte crème = story du 4 déc. (Brochette de kefta), Annonce = story
     du 30 nov. (Couscous 3 viandes), Fond vert = story du 25 nov. (Enchiladas). Mesures relevées sur les captures (591 px de
     large) puis × 1080/591. Tailles fixes : elles ne grossissent jamais, elles diminuent seulement si le texte ne tient pas.
     Intitulé : un seul titre, écrit en entier, sans sous-titre (voir splitTitle). Description sur Fond vert : une phrase qui commence par « Servi… » passe à la ligne (comme « Servies avec une salade verte. »). */
  // 21/12/2026 (demande du restaurant : « le titre du plat, c'est tout ce que je t'envoie, ne découpe pas en titre et
  // sous-titre ») : l'intitulé est UN SEUL titre, jamais coupé à la virgule ; « sub » reste vide (les dessins le gèrent).
  const splitTitle = (p) => ({ title: p.titre.trim().replace(/\s+/g, " "), sub: "" });
  const descParas = (p) => p.description.trim().replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=Servie?s?\s)/).filter(Boolean);
  const dispoText = (p) => { const h = p.horaire.trim(); return /^dispo/i.test(h) ? h : "Dispo aujourd’hui" + (h ? ", " + h.charAt(0).toLowerCase() + h.slice(1) : ""); };
  const spaced = (g, px) => { if ("letterSpacing" in g) g.letterSpacing = px + "px"; };
  // Écrit des lignes l'une sous l'autre ; o.y = ligne de base courante. Les tailles (first, lead) sont multipliées par s.
  function writer(g, s, paint, y) {
    const o = { y };
    o.text = (t, font, color, x, w, align, first, lead) => {
      g.font = font; g.fillStyle = color; g.textAlign = align;
      wrap(g, t, w).forEach((l, n) => { o.y += (n ? lead : first) * s; if (paint) g.fillText(l, align === "center" ? x + w / 2 : x, o.y); });
      g.textAlign = "left";
    };
    return o;
  }
  // Gros prix (« 16€ ») ; s'il y a aussi un prix à emporter, petit texte à droite : « sur place » / « 14€ à emporter ».
  function bigPrice(g, p, x, base, size, paint) {
    const a = cleanPrice(p.surPlace), b = cleanPrice(p.emporter);
    if (!a && !b) return 0;
    g.textAlign = "left"; g.font = `800 ${size}px Rubik`;
    const t = (a || b) + "€", w1 = g.measureText(t).width;
    if (paint) { g.fillStyle = CREAM; g.fillText(t, x, base); }
    if (!(a && b)) return w1;
    const fs = size * 0.31, gap = size * 0.22;
    g.font = `500 ${fs}px Geologica`;
    const l1 = "sur place", l2 = b + "€ à emporter", w2 = Math.max(g.measureText(l1).width, g.measureText(l2).width);
    if (paint) { g.fillStyle = SOFT; g.fillText(l1, x + w1 + gap, base - fs * 1.35); g.fillText(l2, x + w1 + gap, base); }
    return w1 + gap + w2;
  }
  function shrink(height, room) { let s = 1; while (s > 0.5 && height(s) > room) s -= 0.02; return s; }

  // Carte crème = story du 4 décembre : logo centré, carte crème, deux cases de prix vertes, « Dispo aujourd'hui » dessous.
  function drawCard(g, list) {
    plainGround(g, CARD_RINGS[0]);
    const lw = 559, lh = logoHeight(lw, 296), cx = 69, cw = 942, pad = 64, iw = cw - 2 * pad, X = cx + pad;
    const sec = list[0], p = sec && sec.dishes[0];
    const kicker = sec && sec.big ? pick(["LE PLAT DU JOUR EST ARRIVÉ", "AU MENU AUJOURD’HUI", "À L’ARDOISE AUJOURD’HUI", "NOTRE PLAT DU JOUR"])
      : pick(["LA SUGGESTION DU JOUR", "EN SUGGESTION AUJOURD’HUI", "NOTRE SUGGESTION", "AUSSI AUJOURD’HUI"]);
    const body = (s, paint, top) => {
      const o = writer(g, s, paint, top);
      const { title, sub } = splitTitle(p);
      g.fillStyle = "#3F7D71"; g.font = `600 ${33 * s}px Rubik`; spaced(g, 3);
      o.y += 43 * s;
      if (paint) g.fillText(kicker, X, o.y);
      spaced(g, 0);
      o.text(title, `800 ${74 * s}px Rubik`, GREEN, X, iw, "left", 96, 70);
      if (sub) o.text(sub, `700 ${43 * s}px Rubik`, GREEN, X, iw, "left", 64, 48);
      if (p.description.trim()) o.text(p.description.trim(), `400 ${33 * s}px Geologica`, GREEN, X, iw, "left", sub ? 78 : 84, 48);
      const prices = priceParts(p).map(([label, v]) => [label === "SUR PLACE" ? "Sur place" : "À emporter", v.replace(" €", "€")]);
      if (prices.length) {
        o.y += (p.description.trim() ? 110 : 80) * s;
        // Toujours la largeur de deux cases côte à côte (comme la story) ; un prix seul garde une case de cette taille, CENTRÉE
        // (demande du 10/12/2026 : « centre le prix »).
        const bh = 148 * s, gap = 24, bw = (iw - gap) / 2;
        prices.forEach(([label, v], k) => {
          const x = prices.length === 1 ? X + (iw - bw) / 2 : X + k * (bw + gap);
          if (!paint) return;
          box(g, x, o.y, bw, bh, 18, GREEN);
          g.textAlign = "center"; g.fillStyle = SOFT;
          g.font = `500 ${26 * s}px Geologica`; g.fillText(label, x + bw / 2, o.y + 46 * s);
          g.fillStyle = CREAM; g.font = `800 ${64 * s}px Rubik`; g.fillText(v, x + bw / 2, o.y + 112 * s);
          g.textAlign = "left";
        });
        o.y += bh;
      } else o.y += 20 * s;
      return o.y - top;
    };
    const GAP_LOGO = 115, GAP_PILL = 40, PILL = 84, padT = 51, padB = 56;
    const s = p ? shrink((k) => body(k, false, 0), H - 180 - lh - GAP_LOGO - GAP_PILL - PILL - padT - padB) : 1;
    const cardH = (p ? body(s, false, 0) : 120) + padT + padB;
    const total = lh + GAP_LOGO + cardH + GAP_PILL + PILL;
    // Sur la story d'origine, l'ensemble est un peu sous le milieu (68 px) : décalage gardé s'il y a la place.
    const top = Math.max(90, Math.min((H - total) / 2 + 68, H - 90 - total));
    drawLogo(g, (W - lw) / 2, top, lw);
    const y = top + lh + GAP_LOGO;
    box(g, cx, y, cw, cardH, 29, CREAM);
    if (p) body(s, true, y + padT); else emptyNote(g, y + padT + 70, "#3B6B62");
    const py = y + cardH + GAP_PILL, d = p ? dispoText(p) : "Dispo aujourd’hui";
    g.textAlign = "center"; g.font = "600 36px Rubik";
    const lp = Math.min(W - 140, g.measureText(d).width + 96);
    g.strokeStyle = CREAM; g.lineWidth = 3.5;
    g.beginPath(); g.roundRect((W - lp) / 2, py, lp, PILL, PILL / 2); g.stroke();
    g.fillStyle = CREAM; g.fillText(d, W / 2, py + 55, lp - 60);
    g.textAlign = "left";
  }

  // Fond vert = story du 25 novembre (Enchiladas) : logo en haut à gauche, cercles en haut à droite, tout aligné à gauche,
  // gros prix, « Dispo aujourd'hui » avec une horloge. Photo facultative en haut (le logo passe alors dessus).
  function drawGreen(g, list) {
    const M = 80, TW = W - 2 * M, photo = state.photo;
    const f = g.createLinearGradient(0, 0, 0, H);
    f.addColorStop(0, "#1d6d5f"); f.addColorStop(0.45, "#155a4e"); f.addColorStop(1, "#0d463d");
    g.fillStyle = f;
    g.fillRect(0, 0, W, H);
    let k0;
    if (photo) {
      const ph = 640, r = Math.max(W / photo.width, ph / photo.height), w = photo.width * r, h = photo.height * r;
      g.save(); g.beginPath(); g.rect(0, 0, W, ph); g.clip();
      g.drawImage(photo, (W - w) / 2, (ph - h) / 2, w, h);
      let d = g.createLinearGradient(0, 0, 0, 360);
      d.addColorStop(0, "rgba(8,40,34,.72)"); d.addColorStop(1, "rgba(8,40,34,0)");
      g.fillStyle = d; g.fillRect(0, 0, W, 360);
      d = g.createLinearGradient(0, 460, 0, ph);
      // Fondu vers la couleur exacte du fond à 640 px (dégradé ci-dessus), sans ligne visible.
      d.addColorStop(0, "rgba(23,95,82,0)"); d.addColorStop(1, "#175f52");
      g.fillStyle = d; g.fillRect(0, 460, W, ph - 460);
      g.restore();
      drawLogo(g, 68, 90, 250);
      k0 = ph + 60;
    } else {
      g.fillStyle = "rgba(237,224,211,.06)"; g.beginPath(); g.arc(937, 294, 128, 0, 7); g.fill();
      g.strokeStyle = "rgba(237,224,211,.12)"; g.lineWidth = 3;
      for (const r of [247, 183]) { g.beginPath(); g.arc(937, 294, r, 0, 7); g.stroke(); }
      drawLogo(g, 68, 170, 380);
      k0 = 596;
    }
    const sec = list[0], p = sec && sec.dishes[0];
    if (!p) { emptyNote(g, k0 + 120, SOFT); return; }
    const kicker = sec.big ? pick(["Notre plat du jour", "Aujourd’hui au Bistro", "À l’ardoise aujourd’hui", "Le plat du jour"])
      : pick(["Notre suggestion du jour", "En suggestion aujourd’hui", "La suggestion du jour", "Aussi aujourd’hui"]);
    const body = (s, paint, top) => {
      const o = writer(g, s, paint, top);
      const { title, sub } = splitTitle(p);
      o.text(kicker, `italic 400 ${52 * s}px Geologica`, "rgba(237,224,211,.75)", M, TW, "left", 0, 50);
      o.text(title, `800 ${92 * s}px Rubik`, CREAM, M, TW, "left", 108, 102);
      if (sub) o.text(sub, `600 ${44 * s}px Rubik`, CREAM, M, TW, "left", 117, 54);
      const paras = descParas(p);
      if (paras.length) {
        o.y += (sub ? 93 : 90) * s;
        if (paint) { g.fillStyle = "rgba(237,224,211,.45)"; g.fillRect(M, o.y - 2, 117, 3.5); }
        paras.forEach((d, k) => o.text(d, `400 ${38 * s}px Geologica`, SOFT, M, TW, "left", k ? 84 : 77, 53));
      }
      o.y += 153 * s;
      if (bigPrice(g, p, M, o.y, 109 * s, paint) === 0) o.y -= 100 * s;
      // « Dispo aujourd'hui » avec une petite horloge.
      const pt = o.y + 82 * s, ph = 79 * s, d = dispoText(p);
      g.font = `600 ${38 * s}px Rubik`;
      const pw = Math.min(TW, 78 * s + g.measureText(d).width + 46 * s);
      if (paint) {
        g.strokeStyle = "rgba(237,224,211,.75)"; g.lineWidth = 3;
        g.beginPath(); g.roundRect(M - 4, pt, pw, ph, ph / 2); g.stroke();
        const cx = M - 4 + 44 * s, cy = pt + ph / 2, r = 12 * s;
        g.strokeStyle = CREAM; g.lineWidth = 2.5;
        g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
        g.beginPath(); g.moveTo(cx, cy - r * 0.6); g.lineTo(cx, cy); g.lineTo(cx + r * 0.45, cy + r * 0.3); g.stroke();
        g.fillStyle = CREAM; g.textAlign = "left"; g.font = `600 ${38 * s}px Rubik`;
        g.fillText(d, M - 4 + 78 * s, pt + ph / 2 + 12 * s, pw - 110 * s);
      }
      return pt + ph - top;
    };
    const s = shrink((k) => body(k, false, 0), H - 110 - k0);
    body(s, true, k0);
  }

  // Annonce = story du 30 novembre (Couscous 3 viandes) : tout centré, date dans une encoche crème, phrase d'accroche,
  // grand intitulé, trait, description, gros prix et « Réservation conseillée » côte à côte.
  function drawAnnounce(g, list) {
    plainGround(g, [[150, 240, 450], [1090, 1690, 470]]);
    const lw = 331, lh = logoHeight(lw, 175), sec = list[0], p = sec && sec.dishes[0];
    const head = lh + 57 + 80 + 103;
    const body = (s, paint, top) => {
      const o = writer(g, s, paint, top);
      const { title, sub } = splitTitle(p);
      o.text(title, `800 ${140 * s}px Rubik`, CREAM, 60, W - 120, "center", 153, 140);
      if (sub) o.text(sub, `800 ${104 * s}px Rubik`, CREAM, 60, W - 120, "center", 116, 106);
      const paras = p.description.trim() ? [p.description.trim()] : [];
      if (paras.length) {
        o.y += (sub ? 60 : 70) * s;
        if (paint) { g.fillStyle = CREAM; g.fillRect(W / 2 - 68, o.y - 2, 137, 4.5); }
        paras.forEach((d, k) => o.text(d, `400 ${44 * s}px Geologica`, CREAM, 130, W - 260, "center", k ? 93 : 88, 62));
      }
      // Gros prix + encadré « Réservation conseillée » (sous le prix s'il n'y a pas la place à côté).
      const rowT = o.y + (paras.length ? 163 : 120) * s, rh = 141 * s;
      const RF = `600 ${40 * s}px Rubik`;
      g.font = RF;
      const pw = g.measureText("Réservation").width + 86 * s;
      const prW = bigPrice(g, p, 0, 0, 136 * s, false), gap = 44 * s;
      const side = prW + gap + pw <= W - 160;
      const rowW = side ? prW + gap + pw : Math.max(prW, pw);
      const px = side ? (W - rowW) / 2 : (W - prW) / 2;
      if (prW) bigPrice(g, p, px, rowT + 118 * s, 136 * s, paint);
      const bx = side ? px + prW + gap : (W - pw) / 2, by = side || !prW ? rowT : rowT + rh + 30 * s;
      if (paint) {
        g.strokeStyle = CREAM; g.lineWidth = 4;
        g.beginPath(); g.roundRect(bx, by, pw, rh, 47 * s); g.stroke();
        g.fillStyle = CREAM; g.textAlign = "center"; g.font = RF;
        g.fillText("Réservation", bx + pw / 2, by + 58 * s);
        g.fillText("conseillée", bx + pw / 2, by + 106 * s);
        g.textAlign = "left";
      }
      return by + rh - top;
    };
    const s = p ? shrink((k) => body(k, false, 0), H - 180 - head) : 1;
    const total = head + (p ? body(s, false, 0) : 200);
    const top = Math.max(90, Math.min((H - total) / 2 - 36, H - 90 - total));
    drawLogo(g, (W - lw) / 2, top, lw);
    let y = top + lh + 57;
    const d = todayText().toUpperCase();
    g.font = "700 42px Rubik";
    const ld = g.measureText(d).width + 92;
    box(g, (W - ld) / 2, y, ld, 80, 40, CREAM);
    g.textAlign = "center"; g.fillStyle = GREEN; g.fillText(d, W / 2, y + 55);
    y += 80 + 103;
    g.fillStyle = CREAM; g.font = "400 46px Geologica";
    g.fillText($("px-phrase").value.trim() || autoPhrase(), W / 2, y);
    g.textAlign = "left";
    if (p) body(s, true, y); else emptyNote(g, y + 120, SOFT);
  }

  // L'image est préparée après chaque dessin : le partage du téléphone exige une réponse immédiate au clic.
  let drawCount = 0;
  let blob = null;
  let blobTimer = null;
  // Image n° k : la rubrique Plat du jour ou la rubrique Suggestions. Une rubrique vide n'a pas d'image.
  function paint(canvas, k) {
    const all = sections(), g = canvas.getContext("2d"), list = all[k] ? [all[k]] : [];
    if (state.model === "carte") drawCard(g, list);
    else if (state.model === "annonce") drawAnnounce(g, list);
    else drawGreen(g, list);
  }
  async function draw() {
    const mine = ++drawCount;
    blob = null;
    await assetsReady();
    const canvas = $("px-story");
    if (mine !== drawCount || !canvas) return;
    paint(canvas, state.page || 0);
    clearTimeout(blobTimer);
    blobTimer = setTimeout(() => canvas.toBlob((b) => { if (mine === drawCount) blob = b; }, "image/png"), 250);
  }

  /* ---------- Instagram (publication par le serveur, voir lib/instagram.js) ---------- */
  async function igApi(method, body) {
    const headers = Object.assign({ "Content-Type": "application/json" }, await window.adminAuth.authHeader());
    const res = await fetch(IG_URL, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Instagram n'a pas répondu. Réessayez.");
    return json;
  }
  async function loadIg() {
    try {
      state.ig = await igApi("GET");
    } catch (err) {
      state.ig = { connected: false, unavailable: err.message };
    }
    renderIg();
  }
  function renderIg() {
    const ig = state.ig || {};
    const name = ig.username ? "@" + ig.username : "le compte Instagram";
    $("px-ig-text").textContent = "Stories à envoyer sur Instagram (" + name + ") : cochez celles que vous voulez";
    renderIgPick();
    $("px-ig-form").hidden = !!ig.connected;
    $("px-ig-disconnect").hidden = !ig.connected;
    $("px-ig-state").textContent = ig.connected
      ? "Relié à " + name + ". Cochez les images voulues : « Publier » les envoie en même temps que le site, « Publier sur Instagram » les envoie seules. Rien ne part sans case cochée."
      : ig.expired
        ? "La connexion a expiré (plus de 60 jours sans publication). Générez une nouvelle clé chez Meta et collez-la ci-dessous."
        : ig.unavailable || "Pas encore relié. À faire une seule fois :";
  }
  async function connectIg() {
    // Une clé de Meta n'a ni espace ni retour à la ligne : on retire ceux ajoutés par le copier-coller.
    const token = $("px-ig-token").value.replace(/\s+/g, "");
    if (!token) { say("px-ig-msg", "Collez d'abord la clé donnée par Meta.", "error"); return; }
    // Un mot de passe glissé par le navigateur est court ; une clé de Meta fait environ 200 caractères.
    if (token.length < 100) {
      say("px-ig-msg", "Ce qui est collé ne ressemble pas à une clé de Meta (environ 200 caractères ; ici : " + token.length + "). Recopiez-la avec le bouton « Copier » chez Meta.", "error");
      return;
    }
    $("px-ig-connect").disabled = true;
    say("px-ig-msg", "Vérification auprès d'Instagram…");
    try {
      state.ig = await igApi("POST", { action: "connect", token });
      $("px-ig-token").value = "";
      say("px-ig-msg", "Compte relié.", "ok");
      renderIg();
    } catch (err) {
      say("px-ig-msg", err.message, "error");
    } finally {
      $("px-ig-connect").disabled = false;
    }
  }
  async function disconnectIg() {
    if (!window.confirm("Retirer la connexion Instagram ? Les stories ne partiront plus toutes seules.")) return;
    try {
      state.ig = await igApi("POST", { action: "disconnect" });
      say("px-ig-msg", "Connexion retirée.", "ok");
    } catch (err) {
      say("px-ig-msg", err.message, "error");
    }
    renderIg();
  }
  // Instagram n'accepte que le JPEG.
  // Une story par image (plat du jour, puis suggestions). En cas d'échec, « réessayer » ne renvoie que celles qui manquent.
  // 21/12/2026 : on n'envoie que les images COCHÉES (igSelected), jamais tout automatiquement.
  async function sendStory(before) {
    $("px-ig-retry").hidden = true;
    const lead = before ? before + " " : "";
    const todo = state.igPending || igSelected();
    if (!todo.length) { say("px-pub-msg", lead + "Aucune image n'est cochée pour Instagram.", "error"); return false; }
    say("px-pub-msg", lead + "Envoi " + (todo.length > 1 ? "des " + todo.length + " stories" : "de la story") + " sur Instagram…");
    setIgBusy(true);
    try {
      await assetsReady();
      const canvas = el("canvas", { width: W, height: H });
      while (todo.length) {
        paint(canvas, todo[0]);
        await igApi("POST", { action: "story", image: canvas.toDataURL("image/jpeg", 0.9) });
        todo.shift();
      }
      state.igPending = null;
      say("px-pub-msg", lead + "Stories publiées sur Instagram.", "ok");
      return true;
    } catch (err) {
      state.igPending = todo;
      $("px-ig-retry").hidden = false;
      say("px-pub-msg", lead + "La story n'est pas partie sur Instagram. " + err.message, "error");
      return false;
    } finally {
      setIgBusy(false);
    }
  }
  // Choix des images à envoyer sur Instagram : une case par image (plat du jour, suggestions), aucune cochée au départ.
  const igSel = new Set();
  const igSelected = () => sections().map((s, k) => (igSel.has(s.label) ? k : -1)).filter((k) => k >= 0);
  function setIgBusy(busy) {
    ["px-ig-only", "px-publish"].forEach((id) => { if ($(id)) $(id).disabled = busy; });
  }
  function renderIgPick() {
    const connected = !!(state.ig && state.ig.connected);
    $("px-ig-zone").hidden = !connected;
    $("px-ig-only").hidden = !connected;
    if (!connected) return;
    const secs = sections();
    // Une image qui n'existe plus ne reste pas cochée.
    [...igSel].forEach((l) => { if (!secs.some((s) => s.label === l)) igSel.delete(l); });
    $("px-ig-list").replaceChildren(...secs.map((s) => {
      const cb = el("input", { type: "checkbox", checked: igSel.has(s.label) });
      cb.addEventListener("change", () => {
        if (cb.checked) igSel.add(s.label); else igSel.delete(s.label);
        state.igPending = null;
        renderIgPick();
      });
      return el("label", { className: "px-check" }, cb, el("span", { textContent: s.label + " : " + (s.dishes[0].titre.trim().slice(0, 60)) }));
    }));
    const n = igSelected().length;
    $("px-ig-only").textContent = n ? "Publier sur Instagram (" + n + (n > 1 ? " stories)" : " story)") : "Publier sur Instagram";
  }
  const fileName = (k) => "Story " + (sections()[k] ? sections()[k].label.toLowerCase() : "plat du jour") + " " + today() + ".png";
  async function storyFile() {
    const b = blob || (await new Promise((r) => $("px-story").toBlob(r, "image/png")));
    return new File([b], fileName(state.page || 0), { type: "image/png" });
  }
  // Toutes les images d'un coup (partage après « Publier »).
  async function storyFiles() {
    await assetsReady();
    const canvas = el("canvas", { width: W, height: H });
    const files = [];
    for (let k = 0; k < sections().length; k++) {
      paint(canvas, k);
      files.push(new File([await new Promise((r) => canvas.toBlob(r, "image/png"))], fileName(k), { type: "image/png" }));
    }
    return files;
  }

  /* ---------- Régénérer et demander une modification (règles simples, sans IA) ---------- */
  function regenerate() {
    state.variant = ((state.variant || 0) + 1) % VARIANTS;
    renderTabs();
    draw();
    saveDraft();
    say("px-img-msg", "Présentation " + (state.variant + 1) + " sur " + VARIANTS + ". Cliquez encore pour en voir une autre.");
  }

  // Minuscules sans accents, même longueur que le texte d'origine : les positions trouvées servent à recopier le texte tel qu'écrit.
  const flat = (s) => s.toLowerCase().replace(/[àâä]/g, "a").replace(/[éèêë]/g, "e").replace(/[îï]/g, "i").replace(/[ôö]/g, "o")
    .replace(/[ùûü]/g, "u").replace(/ç/g, "c").replace(/[’`]/g, "'");
  const NUM = "(\\d{1,3}(?:[.,]\\d{1,2})?)\\s*(?:€|euros?)?";
  const STARTS = "prix|tarif|sur place|a emporter|emporter|nom|titre|intitule|description|texte|horaire|heure|accroche|phrase|fond|carte|annonce|modele|autre|regenere|genere|change|enleve|retire|supprime|remets|remplace|mets|pas de|suggestion|plat du jour|annule|photo|decale";
  // « prix 17, 15 à emporter » : une virgule suivie d'une espace puis d'un nombre sépare aussi deux consignes (pas « 16,90 »).
  const CUT = new RegExp("[;\\n]+\\s*|,\\s+(?=\\d)|,\\s*(?=(?:" + STARTS + ")\\b)|\\s+et\\s+(?=(?:" + STARTS + ")\\b)", "g");
  const HELP = "Je comprends par exemple : « prix 17 », « 15 à emporter », « nom : Blanquette de veau », « description : votre texte », " +
    "« génère les descriptions », « description plus courte », « sans description », « horaire de 12h à 14h », « accroche : Ce midi chez nous », " +
    "« fond vert », « carte crème », « annonce », « autre présentation », « sans photo », « décale en suggestion », « suggestion 1 » (pour changer de plat) et « annule ».";
  const IDEAS = ["Autre présentation", "Génère les descriptions", "Description : ", "Prix 17", "Fond vert", "Annule", "Aide"];

  function chatSay(who, text) {
    const log = $("px-chat-log");
    log.append(el("p", { className: "px-chat-" + who, textContent: text }));
    log.scrollTop = log.scrollHeight;
  }
  const dishName = (i) => (i ? "suggestion " + i : "plat du jour");
  function snapshot() {
    return { plats: JSON.stringify(state.plats), model: state.model, variant: state.variant, phrase: $("px-phrase").value, active: state.active, photo: state.photo };
  }
  function setModel(m) {
    state.model = m;
    try { localStorage.setItem(MODEL_KEY, m); } catch {}
  }

  // Une consigne = une phrase courte. Renvoie la réponse, ou null si elle n'est pas comprise.
  function runCommand(orig, n, ctx) {
    const val = (m, k) => orig.slice(m.indices[k][0], m.indices[k][1]).replace(/^[\s«"“:=-]+|[\s»"”.!]+$/g, "").trim();
    const t = ctx.target, p = state.plats[t], who = " (" + dishName(t) + ")";
    let m;
    if ((m = /^(?:la\s+)?(?:suggestion\s*(\d)|(plat du jour))\s*:?\s*/d.exec(n))) {
      const i = m[2] ? 0 : Number(m[1]);
      if (!state.plats[i]) return "Il n'y a pas de " + dishName(i) + ".";
      ctx.target = state.active = i;
      ctx.changed = true;
      const rest = orig.slice(m[0].length), restN = n.slice(m[0].length);
      return rest.trim() ? runCommand(rest, restN, ctx) : "D'accord, je modifie maintenant le " + dishName(i) + ".";
    }
    // Le plat nommé en fin de phrase : « génère les descriptions de la suggestion 1 », « prix 12 pour le plat du jour ».
    if ((m = /\s+(?:de |du |pour |a |dans )?(?:la\s+|le\s+)?(?:suggestion\s*(\d)|(plat du jour))\s*[.!]*$/.exec(n)) && m.index > 0) {
      const i = m[2] ? 0 : Number(m[1]);
      if (!state.plats[i]) return "Il n'y a pas de " + dishName(i) + ".";
      ctx.target = state.active = i;
      return runCommand(orig.slice(0, m.index), n.slice(0, m.index), ctx);
    }
    if (/^(?:aide|\?|exemples?|que (?:sais|peux)-tu faire)/.test(n)) return HELP;
    if (/^(?:annule|annuler|defais|reviens|retour)/.test(n)) {
      const s = state.chatUndo.pop();
      if (!s) return "Il n'y a rien à annuler.";
      Object.assign(state, { plats: JSON.parse(s.plats).map(fixDish), variant: s.variant, active: s.active, photo: s.photo });
      setModel(s.model);
      $("px-phrase").value = s.phrase;
      ctx.changed = true;
      ctx.noSnap = true;
      return "C'est annulé : tout est revenu comme avant.";
    }
    if (/^decale/.test(n)) {
      if (!state.plats[0].titre.trim()) return "Le plat du jour est vide : rien à décaler.";
      ctx.after = moveToSuggestions;
      return "C'est fait : le plat du jour est passé dans les suggestions.";
    }
    // « Mets le titre en plus gros » : une demande de mise en forme, pas un nouveau nom.
    const SIZE = /(?:plus|en|trop)\s+(?:gros|grand|petit|lisible|visible)|\btaille\b|\bcouleurs?\b|\bpolice\b|\bcentre|\baligne|\bdeplace/;
    if (SIZE.test(n) && !n.includes(":")) {
      return "Je ne sais pas encore changer la taille, les couleurs ou la place des textes. Essayez « autre présentation » ou un autre modèle (fond vert, carte crème, annonce).";
    }
    // Les consignes avec un texte à recopier passent avant les mots du décor (« crème » dans un nom de plat).
    if ((m = /^(?:(?:change|mets|met|ecris|remplace)\s+)?(?:le\s+|l')?(?:nom|titre|intitule)(?:\s+du plat)?\s*(?::|=|par|en|->)?\s*(.+)$/d.exec(n)) ||
        (m = /^(?:le plat s'appelle|appelle(?:-le|\s+le plat)|renomme(?:-le|\s+le plat)?(?:\s+en)?)\s+(.+)$/d.exec(n))) {
      const v = cap(val(m, 1));
      p.titre = v;
      return "Intitulé : « " + v + " »" + who + ".";
    }
    if (/^(?:sans description|pas de description|(?:enleve|retire|supprime|efface)\s+(?:la\s+)?description)/.test(n)) {
      p.description = "";
      return "Description retirée" + who + ", sur la story et sur le site.";
    }
    // Le texte n'est recopié que s'il est clairement donné : « description : … », « remplace la description par … ».
    // Une consigne (« modifie la description pour… », « plus courte ») n'est jamais recopiée telle quelle (corrigé le 09/12/2026).
    const desc = /\b(?:description|descriptif|texte)s?\b/.test(n);
    const ORDER = /^(?:mets?|ajoute|rajoute|enleve|retire|supprime|parle|fais|rends?|precise|dis|indique|explique|ecris|change|remplace|modifie|corrige|reformule|ameliore|raccourcis|allonge|il faut|elle doit|je (?:veux|voudrais|souhaite)|peux-tu|pourrais-tu|tu peux|plus\s|moins\s|trop\s|pas\s|sans\s|avec plus|en\s+parlant|qui parle|pour qu|un peu|quelque chose)/;
    if (desc && (m = /^(?:(?:change|modifie|mets|met|ecris|remplace)\s+)?(?:la\s+|le\s+)?(?:description|descriptif|texte)(?:\s+(?:du plat|de la suggestion))?\s*(?::|=|par\b|->)\s*([\s\S]+)$/d.exec(n)) ||
        desc && (m = /(?:description|descriptif|texte)(?:\s+(?:du plat|de la suggestion))?\s*(?::|=|par\b)?\s*[«"“]\s*([^»"”]+)/d.exec(n))) {
      const quoted = /[«"“]/.test(orig.slice(Math.max(0, m.indices[1][0] - 2), m.indices[1][0] + 1));
      if (quoted || !ORDER.test(flat(val(m, 1)))) {
        const v = cap(val(m, 1));
        p.description = /[.!?…]$/.test(v) ? v : v + ".";
        return "Description changée" + who + ", sur la story et sur le site.";
      }
    }
    if (desc && /(?:plus\s+court|moins\s+long|raccourci|trop\s+long|courte|resume)/.test(n)) {
      const first = (p.description.match(/^.*?[.!?…](?=\s|$)/) || [p.description])[0].trim();
      if (!first || first === p.description.trim()) return "Il n'y a pas plus court : la description tient déjà en une phrase" + who + ".";
      p.description = first;
      return "Description raccourcie" + who + " : « " + first + " »";
    }
    // Nouvelles propositions : même chose que le bouton « Générer les descriptions ».
    if (desc && /(?:autre|nouvelle|regenere|genere|refais|reformule|propose|ameliore|change|modifie|differente|suivante)/.test(n)) {
      if (!p.titre.trim()) return "Écrivez d'abord l'intitulé" + who + ".";
      ctx.after = () => generate(state.plats[ctx.target]);
      return "Voici des descriptions" + who + " : elles s'affichent sous la case Description, cliquez sur celle qui vous plaît.";
    }
    if (desc) {
      return "Pour changer la description, cliquez sur « Générer les descriptions » (ou écrivez « génère les descriptions »), " +
        "ou donnez le texte exact : « description : votre texte ».";
    }
    if (/^(?:sans horaire|pas d'horaire|(?:enleve|retire|supprime)\s+l'horaire)/.test(n)) {
      state.plats[0].horaire = "";
      return "Horaire retiré.";
    }
    if ((m = /^(?:l')?(?:horaire|heure)s?\s*(?::|=)?\s*(.+)$/d.exec(n)) || (m = /^((?:servie?s?\s+)?(?:de\s+)?\d{1,2}\s?h\d{0,2}\s*(?:a|-)\s*\d{1,2}\s?h\d{0,2})$/d.exec(n))) {
      let v = val(m, 1);
      if (/^(?:de\s+)?\d/i.test(v)) v = "Servi " + (/^de\s/i.test(v) ? "" : "de ") + v.replace(/\s*-\s*/, " à ");
      state.plats[0].horaire = cap(v);
      return "Horaire : « " + cap(v) + " ».";
    }
    if (/^(?:sans accroche|(?:enleve|retire)\s+l'accroche)/.test(n)) {
      $("px-phrase").value = "";
      return "Accroche remise par défaut.";
    }
    if ((m = /^(?:(?:change|mets|met|ecris)\s+)?(?:l')?(?:accroche|phrase(?: d'annonce)?)\s*(?::|=|par)?\s*(.+)$/d.exec(n))) {
      const v = val(m, 1).slice(0, 34);
      $("px-phrase").value = v;
      setModel("annonce");
      return "Accroche : « " + v + " » (modèle Annonce).";
    }
    if (/(?:pas de|sans|enleve|retire|supprime)\s+(?:le\s+)?prix\s+(?:a|en)\s+emporter/.test(n)) {
      p.emporter = "";
      return "Prix à emporter retiré" + who + ".";
    }
    if ((m = new RegExp("(?:prix\\s+)?(?:a|en)\\s+emporter\\s*(?::|=|a)?\\s*" + NUM, "d").exec(n)) ||
        (m = new RegExp(NUM + "\\s*(?:a|en)\\s+emporter", "d").exec(n))) {
      const v = cleanPrice(val(m, 1));
      if (!v) return "Ce prix n'est pas lisible. Écrivez par exemple « 15 à emporter ».";
      p.emporter = v;
      return "Prix à emporter : " + v + " €" + who + ".";
    }
    if ((m = new RegExp("(?:prix|tarif)(?:\\s+sur place)?(?:\\s+du plat)?\\s*(?::|=|a|de|est de|passe a)?\\s*" + NUM, "d").exec(n)) ||
        (m = new RegExp("^" + NUM + "\\s*(?:sur place)?$", "d").exec(n)) || (m = new RegExp(NUM + "\\s*sur place", "d").exec(n))) {
      const v = cleanPrice(val(m, 1));
      if (!v) return "Ce prix n'est pas lisible. Écrivez par exemple « prix 17 » ou « prix 16,90 ».";
      p.surPlace = v;
      return "Prix sur place : " + v + " €" + who + ".";
    }
    if (/(?:regenere|autre (?:version|presentation|story|proposition|mise en page)|nouvelle (?:version|proposition)|refais|change (?:la )?presentation)/.test(n)) {
      state.variant = ((state.variant || 0) + 1) % VARIANTS;
      return "Voici la présentation " + (state.variant + 1) + " sur " + VARIANTS + ".";
    }
    if (/(?:autre|change(?:r)? de|modele suivant)\s*modele|modele suivant/.test(n)) {
      const keys = Object.keys(MODELS);
      setModel(keys[(keys.indexOf(state.model) + 1) % keys.length]);
      return "Modèle : " + MODELS[state.model] + ".";
    }
    if (/\bvert\b/.test(n)) { setModel("vert"); return "Modèle : Fond vert."; }
    if (/carte creme|\bcreme\b|modele carte/.test(n)) { setModel("carte"); return "Modèle : Carte crème."; }
    if (/\bannonce\b/.test(n)) { setModel("annonce"); return "Modèle : Annonce."; }
    if (/^(?:pour\s+)?(?:demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/.test(n)) {
      return "La story et le site affichent toujours la date du jour.";
    }
    if (/(?:enleve|retire|supprime|sans)\s+(?:la\s+)?photo/.test(n)) {
      if (!state.photo) return "Il n'y a pas de photo sur la story.";
      state.photo = null;
      $("px-photo").value = "";
      return "Photo retirée.";
    }
    if (/photo/.test(n)) return "Pour ajouter une photo : bouton « Photo du plat », sous la story (modèle Fond vert).";
    return null;
  }

  function sendChat(e) {
    e.preventDefault();
    const input = $("px-chat-in"), text = input.value.trim().slice(0, 1200);
    if (!text) return;
    input.value = "";
    chatSay("me", text);
    const before = snapshot();
    const n = flat(text);
    // Plusieurs consignes dans le même message : coupées aux points-virgules, retours à la ligne, ou virgules suivies d'une consigne.
    // Un texte donné après « description : » est gardé en entier (virgules, « avec », retours à la ligne compris).
    const textAt = n.search(/\b(?:description|descriptif|texte)\b[^:=«"“]{0,25}(?::|=|\bpar\s|[«"“])/);
    const parts = [];
    let from = 0;
    for (const m of n.matchAll(CUT)) {
      if (textAt >= 0 && m.index > textAt) break;
      parts.push([from, m.index]);
      from = m.index + m[0].length;
    }
    parts.push([from, n.length]);
    const ctx = { target: Math.max(0, Math.min(state.active, state.plats.length - 1)), changed: false, noSnap: false, after: null };
    const answers = [];
    const lost = [];
    for (const [a, b] of parts) {
      const o = text.slice(a, b).replace(/\b(?:s'il te pla[iî]t|s'il vous pla[iî]t|stp|svp|merci)\b/gi, "").trim();
      const nn = flat(o);
      if (!o) continue;
      const r = runCommand(o, nn, ctx);
      if (r === null) lost.push(o);
      else { answers.push(r); if (!/^(?:Je comprends|Il n'y a|Ce prix|Pour |Je ne sais|Voici des descriptions|Écrivez|La story|Le plat du jour est vide)/.test(r)) ctx.changed = true; }
    }
    if (lost.length) answers.push("Je n'ai pas compris « " + lost.join(" ; ") + " ». Écrivez « aide » pour voir des exemples.");
    if (ctx.changed) {
      if (!ctx.noSnap) { state.chatUndo.push(before); if (state.chatUndo.length > 15) state.chatUndo.shift(); }
      say("px-img-msg", "");
      renderDishes();
      refresh();
    }
    if (ctx.after) ctx.after();
    chatSay("bot", answers.join(" "));
  }

  /* ---------- Actions ---------- */
  function liveToDish(d, extra) {
    const p = Object.assign(emptyDish(), extra || {});
    p.titre = d.title;
    p.description = d.description;
    const both = d.price.match(/([\d.,]+)\s*€?\s*sur place.*?([\d.,]+)\s*€?\s*à emporter/i);
    if (both) { p.surPlace = cleanPrice(both[1]); p.emporter = cleanPrice(both[2]); }
    else if (/emporter/i.test(d.price)) p.emporter = cleanPrice(d.price.replace(/à emporter/i, ""));
    else p.surPlace = cleanPrice(d.price.replace(/sur place/i, ""));
    return p;
  }
  // Le formulaire montre ce qui est en ligne : le plat (même d'un jour précédent, pour pouvoir le décaler) et les suggestions.
  function fillFromLive() {
    const l = state.live;
    state.plats = [
      l.plat.title ? liveToDish(l.plat, { horaire: l.plat.horaire }) : emptyDish(),
      ...l.suggestions.filter((s) => s.title).map((s) => liveToDish(s, { date: s.date })),
    ];
    state.active = 0;
    state.base = formKey();
  }
  function liveNote() {
    const d = state.live.plat.date;
    if (state.live.plat.title && d && d !== today()) {
      return "Le plat du jour en ligne date du " + dateFr(d).toLowerCase() + ". Gardez-le, modifiez-le, ou cliquez sur « Décaler en suggestion » puis écrivez le nouveau.";
    }
    return state.live.plat.title ? "Voici ce qui est en ligne. Modifiez ce qu'il faut, puis « Publier »." : "";
  }
  function resetToLive() {
    clearTimeout(draftTimer);
    window.AdminDrafts.clear(DRAFT_KEY);
    fillFromLive();
    state.chatUndo = [];
    renderDishes();
    refresh();
    say("px-msg", liveNote());
    say("px-pub-msg", "");
  }
  async function publish() {
    const pb = problem();
    if (pb) {
      say("px-pub-msg", pb[0] + " Rien n'est publié.", "error");
      if (pb[1] && $(pb[1])) $(pb[1]).focus();
      return;
    }
    const btn = $("px-publish");
    btn.disabled = true;
    say("px-pub-msg", "Mise en ligne…");
    try {
      // Images préparées avant l'envoi, seulement sur téléphone (le partage doit suivre de près le clic).
      const phone = window.matchMedia("(pointer: coarse)").matches;
      const stories = $("px-share").hidden || !phone ? null : await storyFiles();
      const fresh = await apiGet();
      if (sign(fresh) !== sign(state.live)) {
        // Modifié ailleurs (autre appareil, rubrique « Plat du jour ») : on prévient une fois, le clic suivant publie.
        state.live = fresh;
        showUndo();
        say("px-pub-msg", "Le plat du jour a été modifié ailleurs pendant que vous écriviez. Vérifiez votre saisie : si elle est bonne, cliquez de nouveau sur « Publier » (ou « Repartir de ce qui est en ligne » pour voir l'autre version).", "error");
        return;
      }
      const value = buildValue();
      if (sign(value) === sign(fresh)) {
        // 21/12/2026 : site déjà à jour mais case Instagram cochée (test, ou story oubliée) : les stories partent quand même.
        if (state.ig && state.ig.connected && igSelected().length) { state.igPending = null; await sendStory("Le site affiche déjà exactement cela."); return; }
        say("px-pub-msg", "Le site affiche déjà exactement cela.", "ok");
        return;
      }
      await apiSave(value);
      window.AdminDrafts.save(UNDO_KEY, { before: fresh, after: sign(value) });
      clearTimeout(draftTimer);
      window.AdminDrafts.clear(DRAFT_KEY);
      state.live = normalize(value);
      state.base = formKey();
      say("px-msg", "");
      showUndo();
      const seen = await publicShows(value);
      const done = seen ? "C'est en ligne : la page d'accueil affiche déjà le nouveau plat." : "C'est enregistré. La page d'accueil l'affichera d'ici une minute.";
      // Compte Instagram relié et case cochée : la story part aussi sur Instagram.
      if (state.ig && state.ig.connected && igSelected().length) {
        state.igPending = null;
        await sendStory(done);
        return;
      }
      say("px-pub-msg", done + (sections().length > 1 ? " Les " + sections().length + " images de story sont prêtes (une par plat)." : " La story est prête.") + (state.ig && state.ig.connected ? " Rien n'est parti sur Instagram (aucune case cochée)." : ""), "ok");
      // Sur téléphone, le menu de partage s'ouvre tout seul ; si le téléphone le refuse, le bouton reste là.
      if (stories) navigator.share({ files: stories }).catch(() => {});
    } catch (err) {
      say("px-pub-msg", err.message, "error");
    } finally {
      btn.disabled = false;
    }
  }
  async function undo() {
    const u = window.AdminDrafts.load(UNDO_KEY);
    if (!u || !window.confirm("Remettre en ligne « " + (u.data.before.plat.title || "la version précédente") + " » à la place du plat actuel ?")) return;
    $("px-undo").disabled = true;
    say("px-pub-msg", "Retour en arrière…");
    try {
      const fresh = await apiGet();
      if (sign(fresh) !== u.data.after) throw new Error("Le plat en ligne a changé depuis. Passez par la rubrique « Plat du jour ».");
      await apiSave(u.data.before);
      window.AdminDrafts.clear(UNDO_KEY);
      state.live = normalize(u.data.before);
      resetToLive();
      say("px-pub-msg", "La version précédente est de nouveau en ligne.", "ok");
    } catch (err) {
      say("px-pub-msg", err.message, "error");
    } finally {
      $("px-undo").disabled = false;
      showUndo();
    }
  }
  async function share() {
    try {
      await navigator.share({ files: [await storyFile()] });
    } catch (err) {
      if (err.name !== "AbortError") say("px-img-msg", "Le partage n'a pas fonctionné. Enregistrez l'image, puis ajoutez-la dans Instagram.", "error");
    }
  }
  // Enregistre toutes les images (plat du jour et suggestions).
  async function download() {
    const files = await storyFiles();
    for (const file of files) {
      const url = URL.createObjectURL(file);
      const a = el("a", { href: url, download: file.name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      await new Promise((r) => setTimeout(r, 400));
    }
    say("px-img-msg", files.length > 1 ? "Les " + files.length + " images sont dans vos téléchargements." : files.length ? "Image enregistrée dans vos téléchargements." : "Remplissez d'abord le plat du jour.");
  }
  async function pickPhoto(e) {
    const f = e.target.files[0];
    state.photo = null;
    say("px-img-msg", "");
    if (f) {
      try {
        state.photo = await createImageBitmap(f);
        setModel("vert");
      } catch {
        say("px-img-msg", "Cette photo ne s'ouvre pas. Essayez une photo JPG ou PNG.", "error");
      }
    }
    renderTabs();
    draw();
  }
  function canShare() {
    try {
      return !!(navigator.canShare && navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] }));
    } catch {
      return false;
    }
  }

  window.PlatDuJourExpress = {
    async open() {
      clearTimeout(draftTimer);
      let model = "carte";
      try { if (MODELS[localStorage.getItem(MODEL_KEY)]) model = localStorage.getItem(MODEL_KEY); } catch {}
      state = { live: null, plats: [emptyDish()], base: "", active: 0, photo: null, model, variant: 0, chatUndo: [] };
      const mine = state;
      view.innerHTML = '<div class="editor-loading">Chargement…</div>';
      let live;
      try {
        live = await apiGet();
      } catch (err) {
        if (mine !== state) return;
        const back = el("button", { type: "button", className: "back-btn", textContent: "‹ Retour" });
        back.addEventListener("click", () => window.adminShowDashboard());
        view.replaceChildren(back, el("div", { className: "login-error", textContent: err.message }));
        return;
      }
      if (mine !== state) return;
      state.live = live;
      view.innerHTML = SKELETON;
      $("px-back").addEventListener("click", () => window.adminShowDashboard());
      $("px-add-sug").addEventListener("click", addSuggestion);
      $("px-reset").addEventListener("click", resetToLive);
      $("px-phrase").addEventListener("input", draw);
      $("px-photo").addEventListener("change", pickPhoto);
      $("px-publish").addEventListener("click", publish);
      $("px-undo").addEventListener("click", undo);
      $("px-share").addEventListener("click", share);
      $("px-download").addEventListener("click", download);
      $("px-wa").addEventListener("input", () => { if (waCur) waEdits.set(waCur.p, { auto: waCur.auto, text: $("px-wa").value }); });
      $("px-wa-copy").addEventListener("click", copyWa);
      $("px-wa-publish").addEventListener("click", publishWa);
      // Largeur des panneaux (21/12/2026) : équilibrée, formulaire large ou aperçu large ; le choix est gardé dans ce navigateur.
      const LAYOUT_KEY = "px-largeur";
      const setLayout = (w) => {
        const grid = $("px-grid");
        grid.classList.remove("px-w-form", "px-w-prev");
        if (w === "form" || w === "prev") grid.classList.add("px-w-" + w);
        document.querySelectorAll("#px-layout button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.w === (w === "form" || w === "prev" ? w : "eq"))));
      };
      let savedW = "eq";
      try { savedW = localStorage.getItem(LAYOUT_KEY) || "eq"; } catch { /* navigateur sans stockage : largeur par défaut */ }
      setLayout(savedW);
      document.querySelectorAll("#px-layout button").forEach((b) => b.addEventListener("click", () => {
        setLayout(b.dataset.w);
        try { localStorage.setItem(LAYOUT_KEY, b.dataset.w); } catch { /* ignoré */ }
      }));
      $("px-wa-regen").addEventListener("click", () => {
        if (!waCur) return;
        waEdits.delete(waCur.p);
        waVar.set(waCur.p, (waVar.get(waCur.p) || 0) + 1);
        renderWa(true);
        $("px-wa-msg").hidden = true;
      });
      $("px-wa-reset").addEventListener("click", () => { if (waCur) waEdits.delete(waCur.p); renderWa(true); $("px-wa-msg").hidden = true; });
      $("px-regen").addEventListener("click", regenerate);
      $("px-chat-form").addEventListener("submit", sendChat);
      $("px-chat-ideas").replaceChildren(...IDEAS.map((t) => {
        const b = el("button", { type: "button", textContent: t });
        // Un exemple remplit la case ; on peut le corriger avant d'envoyer.
        b.addEventListener("click", () => { $("px-chat-in").value = t; $("px-chat-in").focus(); });
        return b;
      }));
      chatSay("bot", "Dites-moi ce qu'il faut changer, par exemple « prix 17 », « génère les descriptions », « fond vert » ou « autre présentation ». « Annule » revient en arrière.");
      $("px-ig-connect").addEventListener("click", connectIg);
      $("px-ig-disconnect").addEventListener("click", disconnectIg);
      $("px-ig-only").addEventListener("click", async () => {
        state.igPending = null;
        await sendStory("");
      });
      $("px-ig-retry").addEventListener("click", async () => {
        $("px-ig-retry").disabled = true;
        await sendStory("");
        $("px-ig-retry").disabled = false;
      });
      $("px-share").hidden = !canShare();
      renderIg();
      loadIg();
      showUndo();

      fillFromLive();
      const incoming = takeIncoming();
      const draft = window.AdminDrafts.load(DRAFT_KEY);
      // Un brouillon n'est repris que s'il date d'aujourd'hui et que le plat en ligne n'a pas changé depuis.
      const useDraft = draft && draft.data && draft.data.day === today() && draft.data.base === sign(live) &&
        Array.isArray(draft.data.plats) && draft.data.plats.length;
      if (incoming) {
        state.plats = incoming.plats;
        const q = $("px-questions");
        q.hidden = !incoming.questions.length;
        q.replaceChildren(...incoming.questions.map((t) => el("li", { textContent: t })));
        say("px-msg", "Texte préparé par Claude. Relisez avant de publier.");
      } else if (useDraft) {
        state.plats = draft.data.plats.map(fixDish);
        state.variant = Number(draft.data.variant) || 0;
        say("px-msg", "Votre saisie non publiée a été reprise. « Repartir de ce qui est en ligne » l'efface.");
      } else {
        if (draft) window.AdminDrafts.clear(DRAFT_KEY);
        say("px-msg", liveNote());
      }
      renderDishes();
      refresh();
    },
  };

  // Arrivée par le lien alors que l'admin est déjà ouvert (session encore valable).
  const shell = document.getElementById("app-shell");
  if (window.adminStartSection && shell && !shell.hidden && window.adminOpenSection) {
    window.adminStartSection = null;
    window.adminOpenSection("pdjexpress");
  }
})();
