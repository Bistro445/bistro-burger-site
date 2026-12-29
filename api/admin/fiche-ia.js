// Descriptions des burgers et des plats de la carte par IA (ajouté le 28/12/2026, demande du restaurant : « version premium »).
// Appelé par public/admin/fiche-ia.js (burgers, carte, burger du moment, offres). Rien n'est enregistré ici.
// Modèle premium de Google d'abord (clé GEMINI_API_KEY avec facturation activée) ; s'il est refusé (clé gratuite, crédit
// épuisé, panne), repli sur les modèles gratuits. Les seules sources sont ce que le restaurant a écrit dans la fiche.
const { createClient } = require("@supabase/supabase-js");

const { MODELS, isPremium, geminiKey, geminiKeyName } = require("../../lib/geminiModels");
const { ALLERGENES, allergenesDe } = require("../_lib/allergenes");
const MAX_CHARS = 240;

async function requireUser(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return null;
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

// Garde-fou de dépense : 60 demandes par compte et par heure.
const calls = new Map();
function tooMany(id) {
  const now = Date.now();
  const list = (calls.get(id) || []).filter((t) => now - t < 3600e3);
  list.push(now);
  calls.set(id, list);
  return list.length > 60;
}

const SYSTEM = [
  "Tu rédiges les descriptions de la carte de Bistro Burger, un restaurant de Gardanne.",
  "Le client doit comprendre exactement ce qu'il va manger. Le texte est lu sur la carte du site et par Google.",
  "",
  "Seules sources autorisées : la fiche fournie (nom, rubrique, description actuelle, précisions du restaurant).",
  "- Cite TOUS les ingrédients de la fiche, sans en oublier, en ajouter ni en remplacer : des clients s'y fient pour leurs allergies.",
  "- N'invente rien : ni ingrédient, ni cuisson, ni origine, ni label, ni allergène, ni quantité. Si la fiche est courte, le texte est court.",
  "- « maison », « artisanal », « frais », « local », « bio » ou une origine : seulement si la fiche le dit, et seulement pour l'élément concerné.",
  "- Pas de formule de vente (généreux, savoureux, gourmand, délicieux, incontournable, laissez-vous tenter…), pas de « nous » ni « vous »,",
  "  pas de question, de point d'exclamation, d'emoji ni de prix. Ne recommence pas par le nom du plat.",
  "- Organise l'information : l'élément principal d'abord, puis la garniture, puis la sauce ou l'accompagnement.",
  "- Pour une offre : garde chaque condition (jours, justificatif, limites) avec son sens exact.",
  "Français correct, phrases naturelles et précises.",
  "",
  "Trois propositions : « courte » (100 caractères au plus si la liste d'ingrédients le permet), « moyenne » (170 au plus), « complete » (" + (MAX_CHARS - 20) + " au plus).",
  'Réponds uniquement avec un objet JSON : {"courte": "…", "moyenne": "…", "complete": "…"}.',
].join("\n");
const KEYS = ["courte", "moyenne", "complete"];

// Mode « présentation » (29/12/2026, demande du restaurant) : burgers, carte et burger du moment. Le texte met le plat en valeur au
// lieu de réciter les ingrédients, affichés juste dessous. Sans liste d'ingrédients remplie, la description reste la seule information
// du client (allergies) : le texte doit alors tous les citer.
const presentationSystem = (hasList) => [
  "Tu écris les présentations de la carte de Bistro Burger, un restaurant de Gardanne. Le texte donne envie et fait comprendre l'esprit du plat.",
  "",
  hasList
    ? "La liste complète des ingrédients est affichée juste en dessous de ton texte : ne la récite pas. Appuie-toi sur un à trois éléments qui font le caractère du plat, et raconte ce qu'ils apportent : contraste, équilibre, texture, place de la sauce."
    : "Aucune liste d'ingrédients n'est affichée ailleurs : cite TOUS ceux de la fiche, fondus dans une présentation agréable plutôt qu'en énumération.",
  "Ton chaleureux et appétissant, une ou deux phrases qui coulent, vocabulaire concret et varié. Un seul adjectif flatteur au plus par proposition.",
  "Les trois propositions ont des angles différents : le caractère du plat, le jeu des textures et des saveurs, le moment ou l'envie auxquels il répond.",
  "",
  "Seules sources autorisées : la fiche fournie. Embellir, ce n'est pas inventer :",
  "- aucun ingrédient, accompagnement, mode de cuisson, origine, label, allergène, quantité ni histoire du plat qui ne soit pas dans la fiche ;",
  "- « maison », « artisanal », « frais », « local », « bio » : seulement si la fiche le dit, et seulement pour l'élément concerné ;",
  "- pas de superlatif ni de promesse (le meilleur, unique, incontournable, inoubliable), pas de « nous » ni « vous », pas de question,",
  "  de point d'exclamation, d'emoji ni de prix. Ne commence pas par le nom du plat.",
  "- Pour une boisson ou un produit simple, reste bref et sobre.",
  "Français correct et naturel.",
  "",
  "Trois propositions : « courte » (110 caractères au plus), « moyenne » (170 au plus), « complete » (" + (MAX_CHARS - 20) + " au plus).",
  'Réponds uniquement avec un objet JSON : {"courte": "…", "moyenne": "…", "complete": "…"}.',
].join("\n");
// Mots flatteurs admis dans une présentation (refusés dans les descriptions strictes : offres).
const FLATTEUR = /^(g[ée]n[ée]reu|savoureu|gourmand|d[ée]licieu|succulent|raffin|r[ée]gal)/i;
const SUPERLATIF = /\b(meilleure?s?|uniques?|inoubliables?|in[ée]galables?|parfaite?s?)\b/i;
// Aliments et cuissons refusés s'ils ne sont pas dans la fiche : le client croirait les trouver dans son assiette.
const ALIMENT = /\b(salades?|roquette|iceberg|laitue|tomates?|oignons?|echalotes?|cornichons?|pickles|avocat|champignons?|truffes?|cepes?|olives?|poivrons?|poivre|piments?|epices?|epicee?s?|herbes?|persil|basilic|ail|citron|miel|barbecue|ketchup|bacon|lard|jambon|chorizo|poulet|boeuf|porc|canard|agneau|veau|frites?|pommes? de terre|riz|legumes?|caramel|chocolat|vanille|fraises?|fruits? rouges?|chantilly|grille(?:e?s?)|rotie?s?|fumee?s?|confite?s?|marinee?s?|mijotee?s?|caramelisee?s?|braisee?s?|flambee?s?|snackee?s?|smashee?s?|panee?s?|frite?s?|toastee?s?)\b/g;
function invented(text, source) {
  const t = flat(text);
  if ((t.match(ALIMENT) || []).some((w) => !source.includes(w.slice(0, Math.max(3, w.length - 2))))) return true;
  const known = allergenesDe(source).a;
  return allergenesDe(t).a.some((a) => !known.includes(a));
}

// Mots refusés, sauf s'ils figurent dans la fiche écrite par le restaurant.
const BANNED = /maison|artisana|\bfra[iî]ch?e?s?\b|\bloca(?:l|le|les|ux)\b|\bbio\b|de saison|allerg|g[ée]n[ée]reu|savoureu|gourmand|d[ée]licieu|succulent|raffin|r[ée]gal|incontournable|laissez-vous|proven[cç]al|fran[cç]ais|\bAOP\b|\bIGP\b|halal|sans gluten|\bvous\b|\bnous\b|!|\?|€|\d+/gi;

const flat = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe").replace(/[’']/g, " ");
const LIGHT = new Set(["maison", "avec", "sans", "sous", "dans", "pour", "servi", "servie", "notre", "votre", "double", "moment"]);
// Ingrédients de la liste d'origine (séparés par des virgules) absents de la proposition.
function missingIngredients(desc, text) {
  if (!desc.includes(",") || /[.;]\s+\S/.test(desc)) return [];
  const t = flat(text);
  return desc.split(",").map((s) => s.trim()).filter(Boolean).filter((ing) => {
    const words = flat(ing).split(/[^a-z]+/).filter((w) => w.length > 2 && !LIGHT.has(w) && !["des", "les", "aux", "une"].includes(w));
    return words.some((w) => !t.includes(w.slice(0, Math.max(3, Math.min(5, w.length - 1)))));
  });
}

function toList(text, fiche, presentation) {
  const raw = String(text || "");
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  let out;
  try { out = JSON.parse(raw.slice(a, b + 1)); } catch { return []; }
  const source = flat([fiche.nom, fiche.rubrique, fiche.desc, fiche.ingredients, fiche.precisions].join(" "));
  const seen = new Set();
  return KEYS.map((k) => String((out && out[k]) || "").replace(/^["«\s]+|["»\s]+$/g, "").replace(/\s+/g, " ").trim())
    .filter((t) => {
      if (t.length < 10 || t.length > MAX_CHARS + 40 || seen.has(t)) return false;
      seen.add(t);
      if (presentation && (SUPERLATIF.test(t) || invented(t, source))) return false;
      return !(t.match(BANNED) || []).some((w) => !source.includes(flat(w)) && !(presentation && FLATTEUR.test(w)));
    })
    // Présentation avec liste d'ingrédients affichée dessous : ne pas tout citer est voulu.
    .map((t) => ({ text: t, manque: presentation && fiche.ingredients ? [] : missingIngredients(fiche.desc, t) }));
}

// ---- Mode « ingredients » (28/12/2026, public/admin/ingredients-ia.js) : liste proposée, vérifiée par le restaurant avant affichage.
const INGREDIENTS_SYSTEM = [
  "Tu établis la liste des ingrédients d'un plat de Bistro Burger, un restaurant de Gardanne, avec leurs allergènes.",
  "Des clients allergiques s'y fieront après vérification par le restaurant : sois exact et prudent.",
  "- Reprends TOUS les ingrédients de la fiche (nom, description, liste actuelle, précisions), un par élément, dans l'ordre où on les rencontre.",
  "- N'ajoute aucun ingrédient absent de la fiche et ne décompose pas une préparation : « sauce tartare maison » reste un seul élément.",
  "- Nom court avec les mots de la fiche (« Double cheddar », « Compotée d'oignons maison »), majuscule au début, sans quantité pour x personnes ni prix.",
  "- « presents » : allergènes contenus à coup sûr dans cet ingrédient par nature (cheddar : Lait ; pain : Gluten).",
  "- « possibles » : allergènes qui dépendent de la recette ou de la marque (pain, panure, sauce, charcuterie). Dans le doute, mets-les ici.",
  "- Allergènes autorisés, écrits exactement ainsi : " + ALLERGENES.join(", ") + ".",
  'Réponds uniquement avec un objet JSON : {"ingredients": [{"nom": "…", "presents": ["…"], "possibles": ["…"]}]}.',
].join("\n");

function toIngredients(text, fiche) {
  const raw = String(text || "");
  let out;
  try { out = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { return null; }
  const source = flat([fiche.nom, fiche.desc, fiche.ingredients, fiche.precisions].join(" "));
  const seen = new Set();
  const items = (Array.isArray(out && out.ingredients) ? out.ingredients : []).map((x) => {
    const n = String((x && x.nom) || "").replace(/\s+/g, " ").trim().slice(0, 80);
    return Object.assign({ n }, allergenesDe(n, [].concat((x && x.presents) || []), [].concat((x && x.possibles) || [])));
  }).filter(({ n }) => {
    const words = flat(n).split(/[^a-z]+/).filter((w) => w.length > 2 && !["des", "les", "aux", "une", "avec"].includes(w));
    if (!words.length || seen.has(flat(n))) return false;
    seen.add(flat(n));
    return words.every((w) => source.includes(w.slice(0, Math.max(3, Math.min(5, w.length - 1))))); // rien qui ne soit pas dans la fiche
  }).slice(0, 30);
  return items.length ? { items, manque: missingIngredients(fiche.ingredients || fiche.desc, items.map((i) => i.n).join(", ")) } : null;
}

async function askGemini(key, model, userMsg, system) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
  const send = async (think) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: userMsg }] }],
        generationConfig: Object.assign({ responseMimeType: "application/json", maxOutputTokens: 4096 }, think ? { thinkingConfig: { thinkingLevel: "low" } } : {}),
      }),
      signal: AbortSignal.timeout(25000),
    });
    return { r, data: await r.json().catch(() => null) };
  };
  let { r, data } = await send(true);
  if (r.status === 400) ({ r, data } = await send(false)); // modèle sans ce réglage de réflexion
  if (!r.ok) {
    const e = (data && data.error) || {};
    console.error("[fiche-ia] " + model + " a répondu " + r.status + " : " + JSON.stringify({ status: e.status, message: e.message }).slice(0, 400));
    return { status: /api key not valid|API_KEY_INVALID/i.test(e.message || "") ? 401 : r.status, free: r.status === 429 && /free[_-]?tier/i.test(JSON.stringify(e)) };
  }
  const cand = data && data.candidates && data.candidates[0];
  return { status: 200, text: ((cand && cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || "").join("") };
}

// Google nomme la limite atteinte (« …FreeTier ») : on sait alors que la clé appartient à un projet sans facturation.
const FREE_KEY = "Google répond que cette clé est en formule gratuite : elle n'appartient pas au projet payé, ou le paiement n'est pas encore actif.";
const REASONS = {
  401: "La clé Gemini n'est pas valable : remplacez-la dans Hostinger.",
  402: "Le crédit Gemini est épuisé : rechargez-le sur aistudio.google.com.",
  403: "La clé Gemini n'a pas accès à ce modèle.",
  429: "La limite d'utilisation de Gemini est atteinte pour le moment.",
};

module.exports = async (req, res) => {
  if (req.method !== "POST") { res.status(405).json({ error: "Méthode non autorisée." }); return; }
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) { res.status(500).json({ error: "Configuration serveur manquante." }); return; }
  const user = await requireUser(req);
  if (!user) { res.status(401).json({ error: "Votre session a expiré. Reconnectez-vous." }); return; }

  const body = typeof req.body === "string" ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : req.body || {};
  const read = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n);
  const fiche = { nom: read(body.nom, 120), rubrique: read(body.rubrique, 120), desc: read(body.desc, 500), ingredients: read(body.ingredients, 900), precisions: read(body.precisions, 600) };
  if (fiche.nom.length < 2) { res.status(400).json({ error: "Écrivez d'abord le nom du plat." }); return; }
  if ((fiche.desc + fiche.ingredients + fiche.precisions).length < 5) {
    res.status(400).json({ error: "Indiquez d'abord les ingrédients (dans « Description » ou « Précisions ») : l'IA n'invente rien." });
    return;
  }
  const key = geminiKey();
  if (!key) { res.status(503).json({ error: "Aucune clé Gemini n'est installée sur le serveur (GEMINI_API_KEY dans Hostinger)." }); return; }
  if (tooMany(user.id)) { res.status(429).json({ error: "Beaucoup de demandes cette heure-ci. Réessayez un peu plus tard." }); return; }

  const ingredients = body.mode === "ingredients";
  const presentation = !ingredients && body.presentation === true;
  const system = ingredients ? INGREDIENTS_SYSTEM : presentation ? presentationSystem(!!fiche.ingredients) : SYSTEM;
  const avoid = (Array.isArray(body.avoid) ? body.avoid : []).map((s) => read(s, 300)).filter(Boolean).slice(0, 6);
  const userMsg = [
    "Nom : " + fiche.nom,
    "Rubrique : " + (fiche.rubrique || "non précisée"),
    "Description actuelle : " + (fiche.desc || "aucune"),
    ...(fiche.ingredients ? ["Liste d'ingrédients : " + fiche.ingredients] : []),
    "Précisions du restaurant : " + (fiche.precisions || "aucune"),
  ].join("\n") + (avoid.length ? "\n\nPropose d'autres tournures que celles-ci :\n- " + avoid.join("\n- ") : "");

  let reason = ""; // raison du refus du modèle premium
  const tried = []; // réponse de Google pour chaque modèle, affichée à l'admin en cas d'échec complet
  for (const model of MODELS) {
    let out;
    try { out = await askGemini(key, model, userMsg, system); } catch (e) {
      console.error("[fiche-ia] " + model + " injoignable : " + e.message);
      out = { status: 0 };
    }
    tried.push(model + " : " + (out.status || "injoignable") + (out.free ? " (formule gratuite)" : ""));
    if (out.status === 200) {
      const found = ingredients && toIngredients(out.text, fiche);
      if (found) {
        res.status(200).json(Object.assign(found, { premium: isPremium(model), model, reason }));
        return;
      }
      const list = ingredients ? [] : toList(out.text, fiche, presentation);
      if (list.length) {
        res.status(200).json({ list, premium: isPremium(model), model, reason });
        return;
      }
      if (!reason) reason = "Les propositions de l'IA ne respectaient pas la fiche.";
    } else if (!reason) reason = (out.free && FREE_KEY) || REASONS[out.status] || "Gemini est momentanément indisponible.";
    if (out.status === 401) break;
  }
  // Les 4 derniers caractères suffisent à reconnaître la clé dans AI Studio, sans la révéler (réservé aux admins connectés).
  res.status(503).json({ error: reason + " Clé utilisée par le site : " + geminiKeyName() + ", se termine par « " + key.slice(-4) + " ». Détail : " + tried.join(" ; ") + "." });
};
