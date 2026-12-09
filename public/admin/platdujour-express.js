"use strict";
/* Rubrique « Plat du jour express » : on écrit le plat en vrac, la fiche du site et la story se préparent
   ensemble, puis on publie. Aucune IA et aucune clé ici : la mise en forme est faite par des règles simples.
   Un lien /admin/#express=<données> (fabriqué par la page Claude « Plat du jour express ») ouvre la rubrique
   déjà remplie ; rien n'est jamais publié sans un clic sur « Publier ». */
(() => {
  const API_URL = "/api/admin/content";
  const DRAFT_KEY = "platdujour-express";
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
      const plats = (Array.isArray(json.plats) ? json.plats : []).slice(0, 6).map((x) => {
        const p = emptyDish();
        for (const k in p) p[k] = String(x && x[k] != null ? x[k] : "").trim().slice(0, 400);
        p.surPlace = cleanPrice(p.surPlace);
        p.emporter = cleanPrice(p.emporter);
        return p;
      });
      if (!plats.length || !plats[0].titre) return null;
      return {
        plats,
        date: /^\d{4}-\d{2}-\d{2}$/.test(json.date || "") ? json.date : "",
        questions: (Array.isArray(json.questions) ? json.questions : []).slice(0, 5).map((q) => String(q).slice(0, 200)),
      };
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
  const emptyDish = () => ({ titre: "", accompagnement: "", description: "", surPlace: "", emporter: "", horaire: "" });
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const pad2 = (n) => String(n).padStart(2, "0");
  const iso = (d) => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  const today = () => iso(new Date());
  const isToday = () => !state.date || state.date === today();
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
    if (a) return a + " €";
    return b ? b + " € à emporter" : "";
  }
  const badPrice = (p) => ["surPlace", "emporter"].some((k) => p[k].trim() && !cleanPrice(p[k]));
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

  /* ---------- Mise en forme sans IA ---------- */
  const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const SIDES = "frites|pur[ée]e|riz|semoule|gratin|salade|l[ée]gumes|pommes|p[âa]tes|tagliatelles|haricots|ratatouille|polenta|[ée]cras[ée]|crudit[ée]|m[ée]li-m[ée]lo|taboul[ée]|boulgour|quinoa|potatoes|wedges";
  const LINKS = /^(?:de|du|des|et|aux?|[àa]|la|le|les|en|sur|fa[çc]on|avec)$/i;

  function parseDish(text) {
    const p = emptyDish();
    let t = " " + text.replace(/[«»“”"]/g, " ").replace(/\s+/g, " ").replace(/[\s.,;:]+$/, "").trim() + " ";
    const take = (re, fn) => { t = t.replace(re, (...a) => { fn(...a); return " "; }); };
    // « 14h », « 14h30 » ; dans « jusqu'à 14h 16 sur place », le 16 est un prix, pas des minutes.
    const hour = "(\\d{1,2}\\s?h(?:[0-5]\\d)?)(?!\\d)";
    const tidy = (h) => h.replace(/\s/g, "");
    take(/(?:servie?s?\s+)?ce (midi|soir)(?=[\s,.;]|$)/i, (m, a) => { p.horaire = "Servi ce " + a.toLowerCase(); });
    take(new RegExp("(?:servie?s?\\s+)?(?:de\\s+)?" + hour + "\\s*(?:[àa]|-)\\s*" + hour, "i"), (m, a, b) => { p.horaire = "Servi de " + tidy(a) + " à " + tidy(b); });
    take(new RegExp("(?:servie?s?\\s+)?(jusqu['’]?\\s?[àa]|[àa] partir de)\\s*" + hour, "i"), (m, a, b) => {
      p.horaire = "Servi " + (/jusqu/i.test(a) ? "jusqu’à " : "à partir de ") + tidy(b);
    });

    const num = "(\\d{1,3}(?:\\s?[€.,]\\s?\\d{1,2}(?!\\d))?)\\s*(?:€|euros?)?\\s*";
    take(new RegExp(num + "(?:en\\s+)?sur place", "i"), (m, n) => { p.surPlace = cleanPrice(n); });
    take(new RegExp(num + "(?:[àa] |en )?emporter", "i"), (m, n) => { p.emporter = cleanPrice(n); });
    if (!p.surPlace && !p.emporter) {
      let found = false;
      t = t.replace(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:€\s?(\d{2})(?!\d)|€|euros?)/i, (m, n, c) => {
        found = true;
        p.surPlace = cleanPrice(c ? n + "," + c : n);
        return " ";
      });
      if (!found) t = t.replace(/[\s,;:]+(\d{1,3}(?:[.,]\d{1,2})?)[\s.,;:]*$/, (m, n) => { p.surPlace = cleanPrice(n); return " "; });
    }

    // Écrit vite sur un téléphone : « d agneau » → « d'agneau ».
    t = t.replace(/(\s)([dlDL]|[qQ]u) (?=[aeiouyhâàéèêîôûAEIOUYHÉ])/g, "$1$2'");
    // Sans virgule : « … d'agneau sauce tahini méli-mélo de crudités frites maison » → la sauce et chaque garniture
    // sont séparées du nom du plat (« frites de patates douces », « pommes frites » restent entières).
    const words = t.trim().split(" ");
    const loose = (i) => !LINKS.test(words[i - 1]) && !/[,;]$/.test(words[i - 1]);
    let sides = 0;
    for (let i = 2; i < words.length; i++) {
      if (/^(?:sauce|cr[èe]me)$/i.test(words[i]) && loose(i) && !sides) words[i - 1] += ",";
      else if (i >= 3 - sides * 3 && new RegExp("^(?:" + SIDES + ")s?$", "i").test(words[i]) && loose(i) && !/^pommes?$/i.test(words[i - 1])) {
        words[i - 1] += ",";
        sides++;
      }
    }
    t = words.join(" ").replace(/\s+(?:(?:servie?s?|accompagn[ée]e?s?)\s+(?:avec|de|d['’])|avec)\s+/i, ", ");

    const parts = t.split(/[,;]/)
      .map((s) => s.replace(/^[\s.:\-·/+]+|[\s.:\-·/+]+$/g, "").replace(/^et\s+/i, ""))
      .filter((s) => s && !/^(et|ou|[àa])$/i.test(s));
    let title = parts.shift() || "";
    if (parts[0] && /^(sauce|cr[èe]me|jus)(?=\s|$)/i.test(parts[0])) title += ", " + parts.shift();
    p.titre = cap(title);
    const rest = cap(parts.join(", "));
    if (rest.length <= 60) p.accompagnement = rest;
    p.description = window.PlatDescriptions.write(p.titre, rest);
    return p;
  }

  // Case des suggestions : une par ligne ; une ligne sans nom (un prix seul) complète la précédente.
  function suggestionLines(text) {
    const lines = [];
    text.split("\n").forEach((raw) => {
      const line = raw.replace(/^\s*(?:[-•*]\s*|\d[.)]\s+)?(?:suggestions?\b\s*(?:du jour|\d(?=\s*:))?\s*:?\s*)?/i, "").trim();
      if (!line) return;
      if (lines.length && !parseDish(line).titre) lines[lines.length - 1] += ", " + line;
      else lines.push(line);
    });
    return lines;
  }
  // « sources » garde le texte de chaque plat : une fiche corrigée n'est refaite que si son texte change.
  function parseAll(text, sugText) {
    let date = "";
    const blocks = text.trim().split(/(?:^|[\n.,;])\s*suggestions?\b\s*(?:du jour|\d+)?\s*:?[ \t]*/i);
    let main = blocks[0].replace(/^\s*(?:pdj|plats? du jour)\b\s*:?\s*/i, "");
    main = main.replace(new RegExp("^\\s*(?:(?:de|du|pour)\\s+)?(aujourd['’]hui|demain|" + DAYS.join("|") + ")\\b(?:\\s+(\\d{1,2})(?!\\s*(?:€|euros|h)))?(?:\\s+(?:d[ée]cembre|janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre))?\\s*:?\\s*", "i"), (m, word) => {
      const d = new Date();
      const w = word.toLowerCase();
      if (w === "demain") d.setDate(d.getDate() + 1);
      else if (DAYS.includes(w)) d.setDate(d.getDate() + ((DAYS.indexOf(w) - d.getDay() + 7) % 7));
      date = iso(d);
      return "";
    });
    const extras = [];
    blocks.slice(1).forEach((block) => {
      const lines = block.split("\n").map((s) => s.trim()).filter(Boolean);
      const isList = lines.length > 1 && lines.every((s) => /^[-•*]/.test(s) || /\d/.test(s));
      (isList ? lines : [lines.join(", ")]).forEach((s) => { if (s) extras.push(s.replace(/^[-•*]\s*/, "")); });
    });
    const mainLines = main.split("\n").map((s) => s.trim()).filter(Boolean).join(", ");
    const sources = [{ t: mainLines }, ...extras.map((t) => ({ t })), ...suggestionLines(sugText).map((t) => ({ t, box: true }))];
    return { plats: sources.map((s) => parseDish(s.t)), sources, date };
  }

  /* ---------- Données du site ---------- */
  function normalize(value) {
    const v = value || {};
    const pick = (x, keys) => keys.reduce((o, k) => { o[k] = String((x && x[k]) || ""); return o; }, {});
    const list = Array.isArray(v.suggestions) ? v.suggestions : v.suggestion ? [v.suggestion] : [];
    return {
      plat: pick(v.plat, ["label", "date", "horaire", "title", "description", "price"]),
      suggestions: list.map((s) => pick(s, ["label", "title", "description", "price"])),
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

  /* ---------- État ---------- */
  let state = null;
  let draftTimer = null;
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      window.AdminDrafts.save(DRAFT_KEY, {
        texte: $("px-texte").value, sugs: $("px-sugs").value, plats: state.plats, sources: state.sources, mainLive: state.mainLive,
        date: state.date, questions: state.questions, variant: state.variant || 0, day: today(),
      });
    }, 500);
  }
  function say(id, text, kind) {
    const box = $(id);
    box.textContent = text || "";
    box.hidden = !text;
    box.className = kind === "ok" ? "password-success" : kind === "error" ? "login-error" : "dashboard-note";
  }

  const SKELETON =
    '<button type="button" class="back-btn" id="px-back">‹ Retour</button>' +
    "<h1>Plat du jour express</h1>" +
    '<p class="dashboard-note">Écrivez le plat et son prix, puis « Publier ». Le texte et la story se font tout seuls.</p>' +
    '<div class="px-grid"><div class="px-work"><section>' +
    '<label class="px-label" for="px-texte">Le plat du jour</label>' +
    '<textarea class="field" id="px-texte" rows="3" placeholder="blanquette de veau, riz et carottes, 16"></textarea>' +
    '<div id="px-quick-zone" hidden><label class="px-label" for="px-quick">Il manque le prix du plat (€)</label><input class="field" id="px-quick" inputmode="decimal" placeholder="17"></div>' +
    '<label class="px-label" for="px-sugs">Les suggestions (une par ligne)</label>' +
    '<textarea class="field" id="px-sugs" rows="3" placeholder="risotto aux cèpes, 18&#10;pavé de saumon, purée, 18 sur place 16 à emporter"></textarea>' +
    '<div id="px-msg" role="status" hidden></div>' +
    '<ul class="px-questions" id="px-questions" hidden></ul>' +
    '<div id="px-keep-zone" hidden><h3>Suggestions déjà en ligne</h3><div id="px-keep"></div></div>' +
    '<p class="px-warn" id="px-date-warn" hidden></p>' +
    '<label class="px-check" id="px-ig-zone" hidden><input type="checkbox" id="px-ig" checked><span id="px-ig-text"></span></label>' +
    '<button type="button" class="btn-primary px-btn" id="px-publish">Publier</button>' +
    '<div id="px-pub-msg" role="status" hidden></div>' +
    '<button type="button" class="btn-secondary px-btn" id="px-ig-retry" hidden>Publier les stories sur Instagram</button>' +
    '<button type="button" class="btn-secondary px-btn" id="px-share" hidden>Partager la story</button>' +
    '<button type="button" class="px-link" id="px-undo" hidden>Remettre la version précédente en ligne</button>' +
    '<button type="button" class="px-link" id="px-live">Partir du plat déjà en ligne</button>' +
    '<button type="button" class="px-link" id="px-clear" hidden>Tout effacer</button>' +
    '<details class="px-details" id="px-ig-setup"><summary>Instagram : publication automatique des stories</summary>' +
    '<p class="dashboard-note" id="px-ig-state"></p>' +
    '<div id="px-ig-form"><ol class="px-steps">' +
    "<li>Sur <strong>developers.facebook.com</strong>, connectez-vous avec le compte qui gère Instagram, puis « Mes apps » → « Créer une app » → type <strong>Entreprise</strong>.</li>" +
    "<li>Dans l'app : ajoutez le produit <strong>Instagram</strong>, puis « Configuration de l'API avec la connexion Instagram ».</li>" +
    "<li>Ajoutez le compte <strong>bistroburger_gardanne</strong>, puis cliquez sur <strong>Générer un token</strong> (autorisations : publication de contenu).</li>" +
    "<li>Copiez la clé et collez-la ci-dessous. Ne l'envoyez à personne, ni par message, ni dans une discussion.</li></ol>" +
    '<label class="px-label" for="px-ig-token">Clé Instagram</label><input class="field" type="password" id="px-ig-token" autocomplete="off" spellcheck="false">' +
    '<button type="button" class="btn-secondary px-btn" id="px-ig-connect">Relier le compte</button></div>' +
    '<button type="button" class="px-link" id="px-ig-disconnect" hidden>Retirer la connexion Instagram</button>' +
    '<div id="px-ig-msg" role="status" hidden></div></details>' +
    "</section></div>" +
    '<aside class="px-result" id="px-result" hidden><section><h2>La story</h2>' +
    '<div class="px-tabs" id="px-models" role="group" aria-label="Modèle de story"></div>' +
    '<div class="px-tabs" id="px-tabs" role="group" aria-label="Plat affiché"></div>' +
    '<div id="px-phrase-zone" hidden><label class="px-label" for="px-phrase">Phrase d\'annonce (facultatif)</label><input class="field" id="px-phrase" maxlength="34"></div>' +
    '<canvas id="px-story" width="1080" height="1920" role="img" aria-label="Visuel de story du plat choisi"></canvas>' +
    '<button type="button" class="btn-secondary px-btn" id="px-regen">Régénérer la story</button>' +
    '<button type="button" class="btn-secondary px-btn" id="px-regen-desc">Autre description</button>' +
    '<button type="button" class="btn-secondary px-btn" id="px-download">Enregistrer l\'image</button>' +
    '<div id="px-img-msg" role="status" hidden></div></section>' +
    '<section class="px-chat"><h2>Demander une modification</h2>' +
    '<div class="px-chat-log" id="px-chat-log" aria-live="polite"></div>' +
    '<form class="px-chat-form" id="px-chat-form"><input class="field" id="px-chat-in" autocomplete="off" enterkeyhint="send" placeholder="Ex. : prix 17, fond vert" aria-label="Modification à faire">' +
    '<button type="submit" class="btn-primary">Envoyer</button></form>' +
    '<div class="px-tabs px-chat-ideas" id="px-chat-ideas" aria-label="Exemples"></div></section>' +
    '<section><h2>Sur le site</h2><div id="px-preview"></div></section></aside>' +
    '<details class="px-details" id="px-details" hidden><summary>Corriger un détail ou ajouter une photo (facultatif)</summary>' +
    '<label class="px-label" for="px-date">Date</label><input class="field" type="date" id="px-date">' +
    '<label class="px-label" for="px-photo">Photo du plat pour la story (modèle Fond vert)</label>' +
    '<input type="file" id="px-photo" accept="image/*">' +
    '<div id="px-dishes"></div></details></div>';

  /* ---------- Fiches ---------- */
  // Description automatique du plat, dans la version choisie avec « Autre description » (p.descV, 0 par défaut).
  const autoDesc = (p, rest = p.accompagnement) => window.PlatDescriptions.write(p.titre, rest, p.descV || 0);
  const isAuto = (p) => p.description === autoDesc(p);
  function field(i, key, label, hint, long) {
    const id = "px-f" + i + "-" + key;
    const input = el(long ? "textarea" : "input", { id, className: "field", value: state.plats[i][key] });
    if (long) input.rows = 3;
    if (key === "surPlace" || key === "emporter") input.inputMode = "decimal";
    input.addEventListener("input", () => {
      const p = state.plats[i];
      const auto = key !== "description" && isAuto(p);
      p[key] = input.value;
      // La description automatique suit le nom et l'accompagnement ; un texte écrit à la main n'est jamais remplacé.
      if (auto) {
        p.description = autoDesc(p);
        $("px-f" + i + "-description").value = p.description;
      }
      state.active = i;
      refresh();
    });
    return el("div", {}, el("label", { htmlFor: id, className: "px-label", textContent: label + (hint ? " (" + hint + ")" : "") }), input);
  }
  function renderDishes() {
    $("px-dishes").replaceChildren(...state.plats.map((p, i) => {
      const head = el("div", { className: "px-dish-head" }, el("h3", { textContent: i ? "Suggestion " + i : "Plat du jour" }));
      if (i) {
        const rm = el("button", { type: "button", className: "icon-btn icon-btn-beige", textContent: "✕", title: "Retirer cette suggestion" });
        rm.setAttribute("aria-label", "Retirer la suggestion " + i);
        rm.addEventListener("click", () => {
          state.plats.splice(i, 1);
          state.active = 0;
          const gone = state.sources.splice(i, 1)[0];
          if (gone && gone.box) $("px-sugs").value = state.sources.filter((s) => s.box).map((s) => s.t).join("\n");
          renderDishes();
          refresh();
        });
        head.append(rm);
      }
      const box = el("div", { className: "px-dish" }, head,
        field(i, "titre", "Nom du plat"),
        field(i, "accompagnement", "Accompagnement", "seulement sur la story"),
        field(i, "description", "Description", "", true),
        el("div", { className: "px-prices", id: "px-prices" + i }, field(i, "surPlace", "Prix sur place", "€"), field(i, "emporter", "À emporter", "€")),
        el("p", { className: "px-warn", id: "px-price-warn" + i, hidden: true }));
      if (!i) box.append(field(i, "horaire", "Horaire", "facultatif"));
      return box;
    }));
  }
  // Une suggestion en ligne reprise dans une fiche n'est ni proposée ni publiée une deuxième fois.
  const rewritten = (s) => state.plats.slice(1).some((p) => same(p.titre, s.title));
  function renderKeep() {
    $("px-keep").replaceChildren(...state.live.suggestions.map((s, i) => {
      const box = el("input", { type: "checkbox", checked: !!state.keep[i] });
      box.addEventListener("change", () => { state.keep[i] = box.checked; refresh(); });
      return el("label", { className: "px-check" }, box, el("span", {}, "Garder « " + (s.title || "sans nom") + " »" + (s.price ? ", " + s.price : "")));
    }));
  }
  // Par défaut : les suggestions en ligne restent si on n'en a pas écrit de nouvelles, ou si on en ajoute au plat déjà en ligne.
  function defaultKeep() {
    state.keep = state.live.suggestions.map(() => state.plats.length < 2 || state.mainLive);
  }

  function buildValue() {
    const p = state.plats[0];
    return {
      plat: {
        label: state.live.plat.label || "Plat du jour",
        date: state.date || today(),
        horaire: p.horaire.trim(),
        title: p.titre.trim(),
        description: p.description.trim(),
        price: priceText(p),
      },
      suggestions: state.plats.slice(1).map((s) => ({
        label: "Suggestion du jour", title: s.titre.trim(), description: s.description.trim(), price: priceText(s),
      })).concat(state.live.suggestions.filter((s, i) => state.keep[i] && !rewritten(s))),
    };
  }
  function problem() {
    for (let i = 0; i < state.plats.length; i++) {
      const p = state.plats[i];
      const name = i ? "la suggestion " + (p.titre.trim() ? "« " + p.titre.trim() + " »" : i) : "le plat du jour";
      if (!p.titre.trim()) return ["Il manque le nom pour " + name + ".", "px-f" + i + "-titre"];
      if (badPrice(p)) return ["Le prix pour " + name + " n'est pas lisible. Écrivez par exemple 17 ou 16,90.", "px-f" + i + "-surPlace"];
      if (!priceText(p)) return ["Il manque le prix pour " + name + ".", "px-f" + i + "-surPlace"];
    }
    if (state.date && state.date < today()) return ["La date choisie est passée.", "px-date"];
    const value = buildValue();
    // Sans suggestion, la page d'accueil afficherait son texte de secours (un burger et un prix périmés).
    if (!value.suggestions.length) return ["Le site a besoin d'au moins une suggestion. Gardez-en une ou écrivez-en une.", ""];
    return null;
  }

  function renderPreview() {
    const v = buildValue();
    const card = (cls, small, d) => {
      const c = el("div", { className: "px-site " + cls }, el("span", { textContent: small }), el("h3", { textContent: d.title || "Nom du plat" }));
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
      state.model = k;
      try { localStorage.setItem(MODEL_KEY, k); } catch {}
      renderTabs();
      draw();
    })));
    $("px-tabs").hidden = state.plats.length < 2;
    $("px-tabs").replaceChildren(...state.plats.map((p, i) => tab(i ? "Suggestion " + i : "Plat du jour", i === state.active, () => {
      state.active = i;
      renderTabs();
      draw();
    })));
    $("px-phrase-zone").hidden = state.model !== "annonce";
    $("px-phrase").placeholder = autoPhrase();
  }
  function refresh() {
    [...$("px-keep").children].forEach((c, i) => { c.hidden = rewritten(state.live.suggestions[i]); });
    $("px-keep-zone").hidden = state.live.suggestions.every(rewritten);
    state.plats.forEach((p, i) => {
      const warn = $("px-price-warn" + i);
      const text = badPrice(p) ? "Prix illisible. Écrivez par exemple 17 ou 16,90." : priceText(p) ? "" : "Il manque le prix.";
      warn.textContent = text;
      warn.hidden = !text;
      $("px-prices" + i).classList.toggle("is-missing", !!text);
    });
    const dw = $("px-date-warn");
    dw.hidden = isToday();
    dw.textContent = state.date < today()
      ? "Cette date est passée."
      : "Le site n'attend pas le jour prévu : si vous publiez maintenant, ce plat remplace tout de suite celui d'aujourd'hui. Pour l'annoncer, la story suffit.";
    $("px-publish").textContent = isToday() ? "Publier" : "Publier quand même maintenant";
    renderPreview();
    renderTabs();
    draw();
    saveDraft();
  }
  function showWork() {
    ["px-result", "px-details", "px-clear"].forEach((id) => { $(id).hidden = false; });
    $("px-share").hidden = !canShare();
    $("px-date").value = state.date;
    $("px-quick-zone").hidden = !!priceText(state.plats[0]);
    $("px-quick").value = "";
    const q = $("px-questions");
    q.hidden = !state.questions.length;
    q.replaceChildren(...state.questions.map((t) => el("li", { textContent: t })));
    renderDishes();
    renderKeep();
    refresh();
  }
  function showUndo() {
    const u = window.AdminDrafts.load(UNDO_KEY);
    $("px-undo").hidden = !(u && u.data && u.data.after === sign(state.live));
  }

  /* ---------- Story ---------- */
  const W = 1080, H = 1920, M = 78, CREAM = "#EDE0D3", SOFT = "rgba(237,224,211,.80)", GREEN = "#12574C";
  const MODELS = { carte: "Carte crème", vert: "Fond vert", annonce: "Annonce" };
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
  const available = () => (isToday() ? "Dispo aujourd’hui" : "Dispo " + dateFr(state.date).toLowerCase());
  // « Régénérer » : 4 présentations par modèle (décor et phrases d'accroche). Le texte du plat ne change jamais.
  const VARIANTS = 4;
  const pick = (list) => list[(state.variant || 0) % list.length];
  const dayWord = () => dateFr(state.date).split(" ")[0].toLowerCase();
  const autoPhrase = () => (isToday()
    ? pick(["Au menu aujourd’hui", "Ce midi au Bistro", "Le plat du jour", "Aujourd’hui à l’ardoise"])
    : pick(["Au menu " + dayWord(), cap(dayWord()) + " au Bistro", "Le plat du " + dayWord(), "À l’ardoise " + dayWord()]));
  const greenKicker = (i) => (i
    ? pick(["Notre suggestion", "La suggestion du jour", "En suggestion", "Notre suggestion du jour"])
    : isToday() ? pick(["Notre plat du jour", "Aujourd’hui au Bistro", "Le plat du jour", "À l’ardoise ce midi"])
      : pick(["Notre plat du jour", "Bientôt au Bistro", "Le plat du jour", "À l’ardoise"]));
  const cardKicker = (i) => (i
    ? pick(["LA SUGGESTION DU JOUR", "EN SUGGESTION", "NOTRE SUGGESTION", "LA SUGGESTION DU JOUR"])
    : isToday() ? pick(["LE PLAT DU JOUR EST ARRIVÉ", "AU MENU CE MIDI", "AUJOURD’HUI AU BISTRO", "LE PLAT DU JOUR"])
      : pick(["LE PLAT DU JOUR", "BIENTÔT AU BISTRO", "À L’ARDOISE", "LE PLAT DU JOUR"]));
  const CARD_RINGS = [[[148, 216, 450], [1080, 775, 370]], [[940, 200, 430], [0, 1560, 400]], [[540, -40, 400], [1080, 1840, 330]], [[0, 980, 420], [1080, 250, 340]]];
  const ANNOUNCE_RINGS = [[[45, 245, 470], [1080, 1640, 410]], [[1035, 245, 470], [0, 1640, 410]], [[540, -80, 430], [540, 2000, 430]], [[0, 960, 390], [1080, 960, 390]]];
  const GREEN_RINGS = [[1080 - 130, 300], [1080 - 130, 1700], [130, 1720], [1080 - 40, 1000]];
  function wrap(g, text, max) {
    const lines = [];
    let cur = "";
    // Un nombre reste collé au mot suivant (« 3 viandes »).
    for (const word of text.trim().replace(/\s+/g, " ").replace(/(^| )(\d+) /g, "$1$2 ").split(" ")) {
      const next = cur ? cur + " " + word : word;
      if (g.measureText(next).width > max && cur) { lines.push(cur); cur = word; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  // Titre et sous-titre : coupure à la première virgule, sinon l'accompagnement sert de sous-titre.
  function titles(p) {
    const t = p.titre || "Nom du plat";
    const k = t.indexOf(",");
    return k > 0 ? [t.slice(0, k).trim(), t.slice(k + 1).trim()] : [t, p.accompagnement];
  }
  // La story n'écrit pas deux fois l'accompagnement.
  const storyDesc = (p, shown) => (shown && shown === p.accompagnement && isAuto(p) ? autoDesc(p, "") : p.description);
  // Le fichier du logo est légèrement transparent : dessiné deux fois, il a la même couleur crème que le texte.
  const drawLogo = (g, x, y, w) => {
    if (logo.naturalWidth) for (let n = 0; n < 2; n++) g.drawImage(logo, x, y, w, (w * logo.naturalHeight) / logo.naturalWidth);
  };
  function box(g, x, y, w, h, r, color) { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
  function plainGround(g, circles) {
    g.fillStyle = GREEN;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "rgba(237,224,211,.11)";
    g.lineWidth = 3;
    for (const [x, y, r] of circles) { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }
  }
  // Place le bloc de texte entre « top » et « bottom » : réduit s'il est trop long ; sinon l'agrandit un peu
  // (jusqu'à « grow ») et le centre, pour que l'espace libre se répartisse en haut et en bas (demande du 04/12/2026).
  // body(s, paint, start) dessine à partir de la ligne de base « start » et renvoie le bas du bloc ; « asc » = hauteur
  // de la première ligne au-dessus de sa ligne de base.
  function place(body, top, bottom, grow, asc) {
    const room = bottom - top;
    const height = (s) => body(s, false, top + asc * s) - top;
    let s = 1;
    if (height(1) > room) {
      while (s > 0.4 && height(s) > room) s -= 0.03;
      body(s, true, top + asc * s);
      return;
    }
    while (s + 0.03 <= grow && height(s + 0.03) <= room * 0.9) s += 0.03;
    body(s, true, top + asc * s + (room - height(s)) / 2);
  }

  function drawGreen(g, p, i) {
    const photo = i === 0 ? state.photo : null;
    const f = g.createLinearGradient(0, 0, 0, H);
    f.addColorStop(0, "#1a6b5d"); f.addColorStop(0.45, GREEN); f.addColorStop(1, "#0c443b");
    g.fillStyle = f;
    g.fillRect(0, 0, W, H);
    let y0 = 605;
    if (photo) {
      const ph = 800, r = Math.max(W / photo.width, ph / photo.height), w = photo.width * r, h = photo.height * r;
      g.save(); g.beginPath(); g.rect(0, 0, W, ph); g.clip();
      g.drawImage(photo, (W - w) / 2, (ph - h) / 2, w, h);
      let d = g.createLinearGradient(0, 0, 0, 420);
      d.addColorStop(0, "rgba(8,40,34,.72)"); d.addColorStop(1, "rgba(8,40,34,0)");
      g.fillStyle = d; g.fillRect(0, 0, W, 420);
      d = g.createLinearGradient(0, 620, 0, ph);
      d.addColorStop(0, "rgba(18,87,76,0)"); d.addColorStop(1, "#155E52");
      g.fillStyle = d; g.fillRect(0, 620, W, ph - 620);
      g.restore();
      y0 = 890;
    } else {
      const [rx, ry] = pick(GREEN_RINGS);
      g.strokeStyle = "rgba(237,224,211,.10)"; g.lineWidth = 3;
      for (const r of [260, 195, 130]) { g.beginPath(); g.arc(rx, ry, r, 0, 7); g.stroke(); }
      g.fillStyle = "rgba(237,224,211,.05)"; g.beginPath(); g.arc(rx, ry, 130, 0, 7); g.fill();
    }
    drawLogo(g, M, photo ? 120 : 170, photo ? 270 : 380);
    const L = W - 2 * M;
    place((s, paint, start) => {
      let y = start;
      const put = (t, x, yy) => { if (paint) g.fillText(t, x, yy); };
      g.fillStyle = SOFT; g.font = `italic 400 ${52 * s}px Geologica`; put(greenKicker(i), M, y);
      y += 110 * s; g.fillStyle = CREAM; g.font = `800 ${92 * s}px Rubik`;
      for (const l of wrap(g, p.titre || "Nom du plat", L)) { put(l, M, y); y += 104 * s; }
      if (p.accompagnement) {
        y += 6 * s; g.font = `600 ${44 * s}px Geologica`;
        for (const l of wrap(g, p.accompagnement, L)) { put(l, M, y); y += 58 * s; }
        y += 34 * s;
      }
      if (paint) { g.fillStyle = "rgba(237,224,211,.35)"; g.fillRect(M, y - (p.accompagnement ? 0 : 30 * s), 120, 4); }
      const desc = storyDesc(p, p.accompagnement);
      if (desc) {
        y += 80 * s; g.fillStyle = SOFT; g.font = `400 ${38 * s}px Geologica`;
        for (const l of wrap(g, desc, L)) { put(l, M, y); y += 54 * s; }
      } else y += 30 * s;
      const a = cleanPrice(p.surPlace), b = cleanPrice(p.emporter);
      g.fillStyle = CREAM;
      if (a || b) {
        y += 100 * s; g.font = `800 ${110 * s}px Rubik`;
        const big = (a || b) + "€";
        put(big, M, y);
        const lg = g.measureText(big).width;
        g.font = `600 ${40 * s}px Geologica`;
        if (a && b) put("sur place", M + lg + 26 * s, y); else if (b) put("à emporter", M + lg + 26 * s, y);
        if (a && b) { y += 72 * s; g.font = `600 ${46 * s}px Geologica`; put(b + "€ à emporter", M, y); }
      }
      y += 80 * s;
      const h = 78 * s;
      if (paint) {
        g.font = `600 ${38 * s}px Geologica`;
        const t = available(), w = g.measureText(t).width + 120 * s, cx = M + 46 * s, cy = y + h / 2;
        g.strokeStyle = "rgba(237,224,211,.85)"; g.lineWidth = 3;
        g.beginPath(); g.roundRect(M, y, w, h, h / 2); g.stroke();
        g.beginPath(); g.arc(cx, cy, 14 * s, 0, 7); g.stroke();
        g.beginPath(); g.moveTo(cx, cy - 8 * s); g.lineTo(cx, cy); g.lineTo(cx + 7 * s, cy + 4 * s); g.stroke();
        g.textBaseline = "middle"; g.fillText(t, M + 76 * s, cy + 2); g.textBaseline = "alphabetic";
      }
      return y + h;
    }, y0 - 45, 1780, 1.3, 45);
  }

  // Taille du texte : réduit s'il dépasse « room », sinon agrandi un peu (jusqu'à « grow »). Renvoie l'échelle et la hauteur.
  function sizeText(body, room, grow, asc) {
    const height = (s) => body(s, false, asc * s);
    let s = 1;
    if (height(1) > room) while (s > 0.4 && height(s) > room) s -= 0.03;
    else while (s + 0.03 <= grow && height(s + 0.03) <= room * 0.9) s += 0.03;
    return { s, h: height(s) };
  }
  const logoHeight = (w, fallback) => (logo.naturalWidth ? (w * logo.naturalHeight) / logo.naturalWidth : fallback);

  // Carte crème : la carte prend la hauteur de son texte, et l'ensemble (logo, carte, « Dispo ») est centré
  // sur la story, pour que l'espace libre se répartisse en haut et en bas (demande du 04/12/2026).
  function drawCard(g, p, i) {
    plainGround(g, pick(CARD_RINGS));
    const x = 71, w = 938, tx = 134, L = w - 126, asc = 30;
    const [t, st] = titles(p), desc = storyDesc(p, st);
    const a = cleanPrice(p.surPlace), b = cleanPrice(p.emporter);
    const cells = a && b ? [["Sur place", a], ["À emporter", b]] : a ? [["Prix", a]] : b ? [["À emporter", b]] : [];
    const body = (s, paint, start) => {
      let yy = start;
      const put = (u, v) => { if (paint) g.fillText(u, tx, v); };
      g.fillStyle = "#3F7D71"; g.font = "600 31px Rubik";
      if ("letterSpacing" in g) g.letterSpacing = "2px";
      put(cardKicker(i), yy);
      if ("letterSpacing" in g) g.letterSpacing = "0px";
      yy += 100 * s; g.fillStyle = GREEN; g.font = `800 ${80 * s}px Rubik`;
      for (const l of wrap(g, t, L)) { put(l, yy); yy += 80 * s; }
      if (st) { yy -= 8 * s; g.font = `700 ${42 * s}px Rubik`; for (const l of wrap(g, st, L)) { put(l, yy); yy += 50 * s; } }
      if (desc) { yy += 26 * s; g.font = `400 ${33 * s}px Geologica`; for (const l of wrap(g, desc, L)) { put(l, yy); yy += 44 * s; } }
      // La dernière ligne descend sous sa ligne de base : on ne compte que le nécessaire.
      return yy - 20 * s;
    };
    const { s, h: th } = sizeText(body, cells.length ? 570 : 765, 1.3, asc);
    const lh = logoHeight(563, 300);
    const cardH = 62 + th + (cells.length ? 60 + 148 : 0) + 50;
    const top = Math.max(110, (H - (lh + 110 + cardH + 40 + 86)) / 2);
    drawLogo(g, 258, top, 563);
    const y = top + lh + 110;
    box(g, x, y, w, cardH, 36, CREAM);
    body(s, true, y + 62 + asc * s);
    const py = y + cardH - 50 - 148;
    const lc = cells.length > 1 ? (L - 22) / 2 : L;
    g.textAlign = "center";
    cells.forEach(([n, v], k) => {
      const cx = tx + k * (lc + 22);
      box(g, cx, py, lc, 148, 22, GREEN);
      g.fillStyle = CREAM; g.font = "400 27px Geologica"; g.fillText(n, cx + lc / 2, py + 46);
      g.font = "800 64px Rubik"; g.fillText(v + "€", cx + lc / 2, py + 118);
    });
    const hor = (p.horaire || "").replace(/^servie?s?\s+/i, ""), d = available() + (hor ? ", " + hor : "");
    const pill = y + cardH + 40;
    g.font = "600 36px Geologica";
    const lp = Math.min(W - 140, g.measureText(d).width + 90);
    g.strokeStyle = "rgba(237,224,211,.7)"; g.lineWidth = 3;
    g.beginPath(); g.roundRect((W - lp) / 2, pill, lp, 86, 43); g.stroke();
    g.fillStyle = CREAM; g.fillText(d, W / 2, pill + 56, lp - 60);
    g.textAlign = "left";
  }

  // Annonce : même principe, logo, date, texte et prix forment un bloc centré sur la story.
  function drawAnnounce(g, p) {
    plainGround(g, pick(ANNOUNCE_RINGS));
    const [t, st] = titles(p), desc = storyDesc(p, st), L = W - 190, asc = 40;
    g.textAlign = "center";
    const body = (s, paint, start) => {
      let y = start;
      const put = (u, v) => { if (paint) g.fillText(u, W / 2, v); };
      g.fillStyle = SOFT; g.font = "400 46px Geologica"; put($("px-phrase").value.trim() || autoPhrase(), y);
      y += 142 * s; g.fillStyle = CREAM; g.font = `800 ${118 * s}px Rubik`;
      for (const l of wrap(g, t, L)) { put(l, y); y += 122 * s; }
      if (st) { y -= 8 * s; g.font = `700 ${66 * s}px Rubik`; for (const l of wrap(g, st, L)) { put(l, y); y += 76 * s; } }
      y -= 14 * s; if (paint) g.fillRect(W / 2 - 68, y, 136, 5);
      if (desc) { y += 92 * s; g.fillStyle = CREAM; g.font = `400 ${43 * s}px Geologica`; for (const l of wrap(g, desc, L)) { put(l, y); y += 61 * s; } }
      return y;
    };
    const { s, h: th } = sizeText(body, 770, 1.2, asc);
    const a = cleanPrice(p.surPlace), b = cleanPrice(p.emporter), v = a || b ? (a || b) + "€" : "", R = ["Réservation", "conseillée"];
    const lh = logoHeight(340, 190);
    const top = Math.max(120, (H - (lh + 40 + 84 + 59 + th + 37 + 142 + (b ? 100 : 0))) / 2);
    drawLogo(g, 370, top, 340);
    const dy = top + lh + 40, d = dateFr(state.date || today()).toUpperCase();
    g.font = "700 38px Rubik";
    const ld = g.measureText(d).width + 90;
    box(g, (W - ld) / 2, dy, ld, 84, 42, CREAM);
    g.fillStyle = GREEN; g.fillText(d, W / 2, dy + 56);
    const ty = dy + 84 + 59;
    body(s, true, ty + asc * s);
    const pr = ty + th + 37;
    g.textAlign = "left";
    g.font = "800 140px Rubik";
    const lv = v ? g.measureText(v).width + 40 : 0;
    g.font = "600 40px Rubik";
    const lr = Math.max(...R.map((r) => g.measureText(r).width)) + 86;
    let x = (W - lv - lr) / 2;
    g.fillStyle = CREAM;
    if (v) { g.font = "800 140px Rubik"; g.fillText(v, x, pr + 120); }
    x += lv;
    g.strokeStyle = CREAM; g.lineWidth = 4;
    g.beginPath(); g.roundRect(x, pr, lr, 142, 48); g.stroke();
    g.font = "600 40px Rubik";
    R.forEach((r, k) => g.fillText(r, x + 43, pr + 61 + k * 48));
    if (b) {
      g.textAlign = "center"; g.font = "600 40px Geologica";
      g.fillText(a ? "sur place · " + b + "€ à emporter" : "à emporter", W / 2, pr + 218);
      g.textAlign = "left";
    }
  }

  // L'image est préparée après chaque dessin : le partage du téléphone exige une réponse immédiate au clic.
  let drawCount = 0;
  let blob = null;
  let blobTimer = null;
  function paint(canvas, i) {
    const g = canvas.getContext("2d"), p = state.plats[i];
    if (!p) return false;
    if (state.model === "carte") drawCard(g, p, i);
    else if (state.model === "annonce") drawAnnounce(g, p);
    else drawGreen(g, p, i);
    return true;
  }
  async function draw() {
    const mine = ++drawCount;
    blob = null;
    await assetsReady();
    const canvas = $("px-story");
    if (mine !== drawCount || !canvas) return;
    if (!paint(canvas, state.active)) return;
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
    $("px-ig-zone").hidden = !ig.connected;
    $("px-ig-text").textContent = "Publier aussi la story sur Instagram (" + name + ")";
    $("px-ig-form").hidden = !!ig.connected;
    $("px-ig-disconnect").hidden = !ig.connected;
    $("px-ig-state").textContent = ig.connected
      ? "Relié à " + name + ". Au moment de « Publier », la story de chaque plat part aussi sur Instagram."
      : ig.expired
        ? "La connexion a expiré (plus de 60 jours sans publication). Générez une nouvelle clé chez Meta et collez-la ci-dessous."
        : ig.unavailable || "Pas encore relié. À faire une seule fois :";
  }
  async function connectIg() {
    const token = $("px-ig-token").value.trim();
    if (!token) { say("px-ig-msg", "Collez d'abord la clé donnée par Meta.", "error"); return; }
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
  // Une story par plat, dans le modèle choisi. Instagram n'accepte que le JPEG.
  async function publishInstagram(indexes) {
    await assetsReady();
    const canvas = el("canvas", { width: W, height: H });
    let done = 0;
    for (const i of indexes) {
      paint(canvas, i);
      const image = canvas.toDataURL("image/jpeg", 0.9);
      await igApi("POST", { action: "story", image });
      done++;
    }
    return done;
  }
  async function sendStories(indexes, before) {
    $("px-ig-retry").hidden = true;
    const lead = before ? before + " " : "";
    say("px-pub-msg", lead + "Envoi " + (indexes.length > 1 ? "des stories" : "de la story") + " sur Instagram…");
    try {
      const n = await publishInstagram(indexes);
      say("px-pub-msg", lead + (n > 1 ? n + " stories publiées" : "Story publiée") + " sur Instagram.", "ok");
      return true;
    } catch (err) {
      state.igPending = indexes;
      $("px-ig-retry").hidden = false;
      say("px-pub-msg", lead + "La story n'est pas partie sur Instagram. " + err.message, "error");
      return false;
    }
  }
  async function storyFile() {
    const b = blob || (await new Promise((r) => $("px-story").toBlob(r, "image/png")));
    const name = (state.active ? "Suggestion" : "Plat du jour") + " - " + (state.plats[state.active].titre || "sans nom").replace(/[\\/:*?"<>|]/g, " ").slice(0, 60) + ".png";
    return new File([b], name, { type: "image/png" });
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
  const DAY_RE = "lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche";
  const STARTS = "prix|tarif|sur place|a emporter|emporter|nom|titre|accompagnement|garniture|avec|sans|description|texte|horaire|heure|accroche|phrase|fond|carte|annonce|modele|autre|regenere|change|enleve|retire|supprime|remets|remplace|mets|pas de|demain|aujourd'hui|suggestion|plat du jour|annule|photo|" + DAY_RE;
  const CUT = new RegExp("[;\\n]+\\s*|,\\s*(?=(?:" + STARTS + ")\\b)|\\s+et\\s+(?=(?:" + STARTS + ")\\b)", "g");
  const HELP = "Je comprends par exemple : « prix 17 », « 15 à emporter », « nom : Blanquette de veau », « accompagnement riz pilaf », " +
    "« description : votre texte », « autre description », « description plus courte », « sans description », « horaire de 12h à 14h », « accroche : Ce midi chez nous », « fond vert », « carte crème », " +
    "« annonce », « autre présentation », « pour demain », « sans photo », « suggestion 1 » (pour changer de plat) et « annule ».";
  const IDEAS = ["Autre présentation", "Autre description", "Description : ", "Prix 17", "Fond vert", "Annule", "Aide"];

  function chatSay(who, text) {
    const log = $("px-chat-log");
    log.append(el("p", { className: "px-chat-" + who, textContent: text }));
    log.scrollTop = log.scrollHeight;
  }
  function setField(i, key, value) {
    const p = state.plats[i];
    const auto = key !== "description" && isAuto(p);
    p[key] = value;
    if (auto) p.description = autoDesc(p);
  }
  const dishName = (i) => (i ? "suggestion " + i : "plat du jour");
  // Version suivante de la description automatique (bouton « Autre description » et « autre description » dans la discussion).
  function nextDescription(i, who) {
    const p = state.plats[i];
    const list = window.PlatDescriptions.variants(p.titre, p.accompagnement);
    const cur = isAuto(p) ? (p.descV || 0) % list.length : -1;
    p.descV = (cur + 1) % list.length;
    p.description = autoDesc(p);
    return "Description " + (p.descV + 1) + " sur " + list.length + (who || "") + " : « " + p.description + " »";
  }
  function regenerateDescription() {
    const i = Math.min(state.active, state.plats.length - 1);
    if (i < 0) return;
    state.chatUndo.push(snapshot());
    if (state.chatUndo.length > 15) state.chatUndo.shift();
    const text = nextDescription(i, " (" + dishName(i) + ")");
    renderDishes();
    refresh();
    say("px-img-msg", text + " Cliquez encore pour une autre version ; « annule » dans la discussion revient à la précédente.");
  }
  function snapshot() {
    return { plats: JSON.stringify(state.plats), model: state.model, variant: state.variant, phrase: $("px-phrase").value, date: state.date, active: state.active, photo: state.photo };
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
    if (/^(?:aide|\?|exemples?|que (?:sais|peux)-tu faire)/.test(n)) return HELP;
    if (/^(?:annule|annuler|defais|reviens|retour)/.test(n)) {
      const s = state.chatUndo.pop();
      if (!s) return "Il n'y a rien à annuler.";
      Object.assign(state, { plats: JSON.parse(s.plats), variant: s.variant, date: s.date, active: s.active, photo: s.photo });
      setModel(s.model);
      $("px-phrase").value = s.phrase;
      $("px-date").value = state.date;
      ctx.changed = true;
      ctx.noSnap = true;
      return "C'est annulé : la story est revenue comme avant.";
    }
    // « Mets le titre en plus gros » : une demande de mise en forme, pas un nouveau nom.
    const SIZE = /(?:plus|en|trop)\s+(?:gros|grand|petit|lisible|visible)|\btaille\b|\bcouleurs?\b|\bpolice\b|\bcentre|\baligne|\bdeplace/;
    if (SIZE.test(n) && !n.includes(":")) {
      return "Je ne sais pas encore changer la taille, les couleurs ou la place des textes. Essayez « autre présentation » ou un autre modèle (fond vert, carte crème, annonce).";
    }
    // Les consignes avec un texte à recopier passent avant les mots du décor (« crème » dans un nom de plat).
    if ((m = /^(?:(?:change|mets|met|ecris|remplace)\s+)?(?:le\s+)?(?:nom|titre)(?:\s+du plat)?\s*(?::|=|par|en|->)?\s*(.+)$/d.exec(n)) ||
        (m = /^(?:le plat s'appelle|appelle(?:-le|\s+le plat)|renomme(?:-le|\s+le plat)?(?:\s+en)?)\s+(.+)$/d.exec(n))) {
      const v = cap(val(m, 1));
      setField(t, "titre", v);
      return "Nom : « " + v + " »" + who + ".";
    }
    if (/^(?:sans accompagnement|pas d'accompagnement|(?:enleve|retire|supprime) (?:l'accompagnement|la garniture))/.test(n)) {
      setField(t, "accompagnement", "");
      return "Accompagnement retiré" + who + ".";
    }
    if ((m = /^(?:(?:change|mets|met|remplace)\s+)?(?:l'|le\s+|la\s+)?(?:accompagnement|garniture)\s*(?::|=|par|en)?\s*(.+)$/d.exec(n)) ||
        (m = /^avec\s+(.+)$/d.exec(n))) {
      const v = cap(val(m, 1));
      setField(t, "accompagnement", v);
      return "Accompagnement : « " + v + " »" + who + ".";
    }
    if (/^(?:sans description|pas de description|(?:enleve|retire|supprime|efface)\s+(?:la\s+)?description)/.test(n)) {
      p.description = "";
      return "Description retirée" + who + ", sur la story et sur le site.";
    }
    if (/^(?:(?:remets?|reprends?)\s+(?:la\s+)?description|description automatique)/.test(n)) {
      p.descV = 0;
      p.description = autoDesc(p);
      return "Description automatique remise" + who + ".";
    }
    // Le texte n'est recopié que s'il est clairement donné : « description : … », « remplace la description par … ».
    // Une consigne (« modifie la description pour… », « plus courte ») n'est jamais recopiée telle quelle (corrigé le 09/12/2026).
    const desc = /\b(?:description|descriptif|texte)\b/.test(n);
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
    if (/^(?:(?:une\s+)?autre|nouvelle|regenere|refais|reformule|change|modifie|ameliore)\s+(?:(?:la|une|de)\s+)?(?:description|descriptif|texte)(?:\s+(?:du plat|de la suggestion))?$/.test(n) ||
        /^(?:description|descriptif|texte)\s+(?:differente|suivante|autrement)$|^(?:reformule|autre version de (?:la )?description)$/.test(n)) {
      return nextDescription(t, who);
    }
    if (desc) {
      return "Je ne sais pas réécrire une description à partir d'une consigne (cet outil fonctionne sans IA). " +
        "Écrivez « autre description » ou cliquez sur « Autre description » pour voir d'autres versions, " +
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
      return "Prix" + (p.emporter ? " sur place" : "") + " : " + v + " €" + who + ".";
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
    if ((m = new RegExp("^(?:pour\\s+|c'est\\s+pour\\s+)?(demain|aujourd'hui|" + DAY_RE + ")$").exec(n))) {
      const d = new Date();
      if (m[1] === "demain") d.setDate(d.getDate() + 1);
      else if (m[1] !== "aujourd'hui") d.setDate(d.getDate() + ((DAYS.indexOf(m[1]) - d.getDay() + 7) % 7));
      state.date = iso(d);
      $("px-date").value = state.date;
      return "Date : " + dateFr(state.date).toLowerCase() + "." + (isToday() ? "" : " La story l'annonce ; le site, lui, change dès que vous publiez.");
    }
    if (/(?:enleve|retire|supprime|sans)\s+(?:la\s+)?photo/.test(n)) {
      if (!state.photo) return "Il n'y a pas de photo sur la story.";
      state.photo = null;
      $("px-photo").value = "";
      return "Photo retirée.";
    }
    if (/photo/.test(n)) return "Pour ajouter une photo : ouvrez « Corriger un détail ou ajouter une photo », sous le formulaire.";
    return null;
  }

  function sendChat(e) {
    e.preventDefault();
    const input = $("px-chat-in"), text = input.value.trim().slice(0, 1200);
    if (!text) return;
    input.value = "";
    chatSay("me", text);
    if (!state.plats.length) { chatSay("bot", "Écrivez d'abord le plat du jour dans la case de gauche."); return; }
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
    const ctx = { target: Math.min(state.active, state.plats.length - 1), changed: false, noSnap: false };
    const answers = [];
    let lost = [];
    for (const [a, b] of parts) {
      const o = text.slice(a, b).replace(/\b(?:s'il te pla[iî]t|s'il vous pla[iî]t|stp|svp|merci)\b/gi, "").trim();
      const nn = flat(o);
      if (!o) continue;
      const r = runCommand(o, nn, ctx);
      if (r === null) lost.push(o);
      else { answers.push(r); if (!/^(?:Je comprends|Il n'y a|Ce prix|Pour ajouter|Je ne sais)/.test(r)) ctx.changed = true; }
    }
    if (lost.length) answers.push("Je n'ai pas compris « " + lost.join(" ; ") + " ». Écrivez « aide » pour voir des exemples.");
    if (ctx.changed) {
      if (!ctx.noSnap) { state.chatUndo.push(before); if (state.chatUndo.length > 15) state.chatUndo.shift(); }
      say("px-img-msg", "");
      renderDishes();
      refresh();
    }
    chatSay("bot", answers.join(" "));
  }

  /* ---------- Actions ---------- */
  function liveToDish(d, horaire) {
    const p = emptyDish();
    p.titre = d.title;
    p.description = d.description;
    p.horaire = horaire || "";
    const both = d.price.match(/([\d.,]+)\s*€\s*sur place.*?([\d.,]+)\s*€\s*à emporter/i);
    if (both) { p.surPlace = cleanPrice(both[1]); p.emporter = cleanPrice(both[2]); }
    else if (/emporter/i.test(d.price)) p.emporter = cleanPrice(d.price.replace(/à emporter/i, ""));
    else p.surPlace = cleanPrice(d.price.replace(/sur place/i, ""));
    return p;
  }
  // Plats venus du site ou d'un lien : les deux cases sont remplies avec le même contenu, pour pouvoir continuer à écrire.
  const lineOf = (p) => [p.titre, p.accompagnement, p.horaire, priceText(p).replace(" · ", ", ")].map((x) => x.trim()).filter(Boolean).join(", ");
  function fillBoxes() {
    $("px-texte").value = lineOf(state.plats[0]);
    $("px-sugs").value = state.plats.slice(1).map(lineOf).join("\n");
    const r = parseAll($("px-texte").value, $("px-sugs").value);
    state.sources = r.sources.length === state.plats.length ? r.sources : [];
    state.mainLive = false;
  }
  // Tout se prépare pendant la frappe. Le choix des suggestions gardées n'est remis à zéro que si leur nombre change.
  let typingTimer = null;
  function typing() {
    state.typed = false;
    clearTimeout(typingTimer);
    typingTimer = setTimeout(prepare, 350);
    saveDraft();
  }
  function prepare() {
    clearTimeout(typingTimer);
    if (state.typed) return;
    state.typed = true;
    say("px-msg", "");
    say("px-pub-msg", "");
    const before = state.plats.length + "/" + state.mainLive;
    const r = parseAll($("px-texte").value, $("px-sugs").value);
    // Une suggestion sans plat écrit : le plat d'aujourd'hui déjà en ligne reste.
    const mainLive = !r.plats[0].titre && r.plats.length > 1 && !!state.live.plat.title && state.live.plat.date === today();
    if (mainLive) {
      r.plats[0] = liveToDish(state.live.plat, state.live.plat.horaire);
      r.sources[0] = { t: "(plat en ligne)" };
    }
    if (!r.plats[0].titre) {
      Object.assign(state, { plats: [], sources: [], mainLive: false });
      ["px-result", "px-details", "px-share", "px-keep-zone", "px-quick-zone", "px-date-warn", "px-questions"].forEach((id) => { $(id).hidden = true; });
      return;
    }
    const old = (i, test) => state.plats.find((o, j) => !j === !i && state.sources[j] && test(o, state.sources[j].t));
    const plats = r.plats.map((p, i) => {
      const kept = old(i, (o, t) => t === r.sources[i].t);
      if (kept) return kept;
      // Même plat, texte complété : ce qui a été saisi à part (prix, description écrite à la main) reste.
      const was = old(i, (o) => same(o.titre, p.titre));
      if (was) {
        if (!priceText(p)) Object.assign(p, { surPlace: was.surPlace, emporter: was.emporter });
        if (!p.horaire) p.horaire = was.horaire;
        if (!isAuto(was) && (!p.accompagnement || p.accompagnement === was.accompagnement)) p.description = was.description;
        // Version de description choisie avec « Autre description » : elle reste.
        else if (was.descV && isAuto(was) && isAuto(p)) { p.descV = was.descV; p.description = autoDesc(p); }
      }
      return p;
    });
    const sameMain = plats[0] === state.plats[0];
    const added = plats.findIndex((p, i) => i && !state.plats.includes(p));
    Object.assign(state, {
      plats, sources: r.sources, mainLive, questions: [],
      date: r.date || (mainLive ? state.live.plat.date : sameMain ? state.date : today()),
      // La story affichée est celle du plat qu'on est en train d'écrire.
      active: sameMain && added > 0 ? added : 0,
    });
    if (before !== plats.length + "/" + mainLive) defaultKeep();
    if (mainLive) say("px-msg", "« " + plats[0].titre + " » reste le plat du jour. La suggestion s'ajoute.");
    showWork();
  }
  function fromLive() {
    clearTimeout(typingTimer);
    state.typed = true;
    if (!state.live.plat.title) { say("px-msg", "Aucun plat n'est en ligne.", "error"); return; }
    Object.assign(state, {
      plats: [liveToDish(state.live.plat, state.live.plat.horaire), ...state.live.suggestions.map((s) => liveToDish(s))],
      date: state.live.plat.date || today(), questions: [], active: 0,
    });
    defaultKeep();
    fillBoxes();
    say("px-msg", "Voici le plat en ligne. Rien ne change sur le site tant que vous ne publiez pas.");
    say("px-pub-msg", "");
    showWork();
  }
  async function publish() {
    prepare();
    if (!state.plats.length) {
      say("px-pub-msg", $("px-sugs").value.trim() ? "Écrivez aussi le plat du jour : celui en ligne n'est pas d'aujourd'hui." : "Écrivez d'abord le plat du jour.", "error");
      $("px-texte").focus();
      return;
    }
    const p = problem();
    if (p) {
      say("px-pub-msg", p[0] + " Rien n'est publié.", "error");
      const quick = p[1] === "px-f0-surPlace" && !$("px-quick-zone").hidden;
      if (p[1] && !quick) $("px-details").open = true;
      if (p[1]) $(quick ? "px-quick" : p[1]).focus();
      return;
    }
    const btn = $("px-publish");
    btn.disabled = true;
    say("px-pub-msg", "Mise en ligne…");
    try {
      const story = $("px-share").hidden ? null : await storyFile();
      const fresh = await apiGet();
      if (sign(fresh) !== sign(state.live)) {
        state.live = fresh;
        if (state.mainLive) {
          state.typed = false;
          state.sources = [];
          prepare();
        }
        if (!state.plats.length) { say("px-pub-msg", "Le plat en ligne a changé entre-temps. Écrivez aussi le plat du jour.", "error"); return; }
        defaultKeep();
        renderKeep();
        refresh();
        say("px-pub-msg", "Le plat en ligne a été modifié ailleurs entre-temps. Vérifiez les suggestions, puis publiez de nouveau.", "error");
        return;
      }
      const value = buildValue();
      if (sign(value) === sign(fresh)) { say("px-pub-msg", "Le site affiche déjà exactement cela.", "ok"); return; }
      await apiSave(value);
      window.AdminDrafts.save(UNDO_KEY, { before: fresh, after: sign(value) });
      clearTimeout(draftTimer);
      window.AdminDrafts.clear(DRAFT_KEY);
      state.live = normalize(value);
      // Les nouvelles suggestions sont maintenant en ligne : elles restent dans leurs fiches, pas en double ici.
      state.keep = state.live.suggestions.map((s, i) => i >= state.plats.length - 1);
      renderKeep();
      refresh();
      clearTimeout(draftTimer);
      showUndo();
      // Compte Instagram relié et case cochée : une story par plat publié (pas le plat en ligne resté tel quel).
      if (state.ig && state.ig.connected && $("px-ig").checked) {
        await sendStories(state.plats.map((x, i) => i).filter((i) => i || !state.mainLive), "C'est en ligne sur le site.");
        return;
      }
      say("px-pub-msg", "C'est en ligne. La story est prête.", "ok");
      // Sur téléphone, le menu de partage s'ouvre tout seul ; si le téléphone le refuse, le bouton reste là.
      if (story && window.matchMedia("(pointer: coarse)").matches) navigator.share({ files: [story] }).catch(() => {});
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
      if (state.mainLive) {
        // Le plat affiché était celui en ligne : il est relu.
        state.typed = false;
        state.sources = [];
        prepare();
      }
      defaultKeep();
      if (state.plats.length) { renderKeep(); refresh(); }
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
  async function download() {
    const file = await storyFile();
    const url = URL.createObjectURL(file);
    const a = el("a", { href: url, download: file.name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    say("px-img-msg", "Image enregistrée dans vos téléchargements.");
  }
  async function pickPhoto(e) {
    const f = e.target.files[0];
    state.photo = null;
    say("px-img-msg", "");
    if (f) {
      try {
        state.photo = await createImageBitmap(f);
        state.active = 0;
        state.model = "vert";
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
      state = { live: null, plats: [], sources: [], mainLive: false, date: today(), questions: [], keep: [], active: 0, photo: null, model, variant: 0, chatUndo: [] };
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
      $("px-quick").addEventListener("input", (e) => {
        state.plats[0].surPlace = e.target.value;
        $("px-f0-surPlace").value = e.target.value;
        refresh();
      });
      $("px-live").addEventListener("click", fromLive);
      $("px-clear").addEventListener("click", () => { clearTimeout(draftTimer); window.AdminDrafts.clear(DRAFT_KEY); window.PlatDuJourExpress.open(); });
      state.typed = true;
      $("px-texte").addEventListener("input", typing);
      $("px-sugs").addEventListener("input", typing);
      $("px-date").addEventListener("input", (e) => { state.date = e.target.value; refresh(); });
      $("px-phrase").addEventListener("input", draw);
      $("px-photo").addEventListener("change", pickPhoto);
      $("px-publish").addEventListener("click", publish);
      $("px-undo").addEventListener("click", undo);
      $("px-share").addEventListener("click", share);
      $("px-download").addEventListener("click", download);
      $("px-regen").addEventListener("click", regenerate);
      $("px-regen-desc").addEventListener("click", regenerateDescription);
      $("px-chat-form").addEventListener("submit", sendChat);
      $("px-chat-ideas").replaceChildren(...IDEAS.map((t) => {
        const b = el("button", { type: "button", textContent: t });
        // Un exemple remplit la case ; on peut le corriger avant d'envoyer.
        b.addEventListener("click", () => { $("px-chat-in").value = t; $("px-chat-in").focus(); });
        return b;
      }));
      chatSay("bot", "Dites-moi ce qu'il faut changer sur la story, par exemple « prix 17 », « accompagnement riz », « fond vert » ou « autre présentation ». « Annule » revient en arrière.");
      $("px-ig-connect").addEventListener("click", connectIg);
      $("px-ig-disconnect").addEventListener("click", disconnectIg);
      $("px-ig-retry").addEventListener("click", async () => {
        $("px-ig-retry").disabled = true;
        await sendStories(state.igPending || [], "");
        $("px-ig-retry").disabled = false;
      });
      renderIg();
      loadIg();
      showUndo();

      const incoming = takeIncoming();
      const draft = window.AdminDrafts.load(DRAFT_KEY);
      if (incoming) {
        Object.assign(state, incoming, { date: incoming.date || today() });
        fillBoxes();
        defaultKeep();
        say("px-msg", "Texte préparé par Claude. Relisez avant de publier.");
        showWork();
      } else if (draft && draft.data.day === today() && (draft.data.texte || draft.data.sugs || draft.data.plats.length)) {
        $("px-texte").value = draft.data.texte || "";
        $("px-sugs").value = draft.data.sugs || "";
        $("px-clear").hidden = false;
        say("px-msg", "Votre texte non publié a été repris.");
        if (draft.data.plats.length) {
          Object.assign(state, {
            plats: draft.data.plats, sources: draft.data.sources || [], mainLive: !!draft.data.mainLive,
            date: draft.data.date, questions: draft.data.questions || [], variant: Number(draft.data.variant) || 0,
          });
          defaultKeep();
          showWork();
        }
      }
    },
  };

  // Arrivée par le lien alors que l'admin est déjà ouvert (session encore valable).
  const shell = document.getElementById("app-shell");
  if (window.adminStartSection && shell && !shell.hidden && window.adminOpenSection) {
    window.adminStartSection = null;
    window.adminOpenSection("pdjexpress");
  }
})();
