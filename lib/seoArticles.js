"use strict";
// SEO automatique, phase 2 (ajouté le 21/12/2026) : brouillons d'articles de blog, à valider par un clic dans l'admin.
//
// Principe : chaque semaine (ou à la demande), le serveur choisit un sujet local qui n'a pas encore d'article, regarde sur Google
// (Serper) les questions que les internautes se posent, donne à Gemini la « fiche officielle » du restaurant (llms.txt + carte +
// offres, c'est-à-dire ce qui est EN LIGNE) et lui demande un article. Le texte passe ensuite des contrôles anti-invention
// (prix, horaires, téléphone, dates, affirmations interdites). RIEN n'est publié seul : le brouillon attend « Valider et publier ».
// Les brouillons sont rangés dans la table `seo_runs` (kind = 'article', status = 'a_valider' | 'publie' | 'rejete') : jamais dans
// `site_content`, qui est recopié dans le fichier public data.generated.js.
// Quota : Gemini gratuit = 20 demandes par jour, partagées avec les descriptions du plat du jour : 1 à 2 demandes par brouillon.
const crypto = require("crypto");
const seoAuto = require("./seoAuto");

const TABLE = "seo_runs";
const KIND = "article";
const { MODELS: GEMINI_MODELS, STANDARD_MODEL: GEMINI_MODEL, isPremium } = require("./geminiModels");
const DAY = 24 * 3600 * 1000;
const state = { drafting: false, startedAt: 0, lastTry: 0, lastError: "", lastErrorCode: "" };

const site = () => (process.env.SITE_URL || "https://bistroburgergardanne.com").replace(/\/+$/, "");
const alnum = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const stripTags = (h) => String(h || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const slugify = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/, "");

function fail(message, code) { const e = new Error(message); e.code = code || "error"; return e; }

// Images du site proposées pour les articles (déjà en ligne, légères).
const IMAGES = [
  ["assets/bande-1.webp", "Plats du Bistro Burger"], ["assets/bande-2.webp", "Burgers du Bistro Burger"], ["assets/bande-3.webp", "Cuisine du Bistro Burger"],
  ["assets/bande-4.webp", "Plat du jour"], ["assets/bande-5.jpg", "Burger et frites maison"], ["assets/bande-6.jpg", "Plat à emporter"],
  ["assets/salle.webp", "Salle du restaurant"], ["assets/blog-terrasse.jpg", "Terrasse"], ["assets/matin.webp", "Petit-déjeuner"],
  ["assets/tablee.jpg", "Table de convives"], ["assets/table-reservee.jpg", "Table réservée"], ["assets/livraison.jpg", "Livraison"],
  ["assets/menu-enfant.jpg", "Menu enfant"], ["assets/menu-etudiant.jpg", "Menu étudiant"], ["assets/big-bb.jpg", "Burger"],
];

// Sujets locaux, dans l'ordre. `needs` : mots qui doivent figurer dans la fiche officielle (sinon le sujet est sauté : on n'écrit pas
// sur ce que le site ne dit pas). `angle` : ce que l'article doit montrer, uniquement avec des faits de la fiche.
const SEEDS = [
  { keyword: "petit-déjeuner à Gardanne", angle: "commencer la journée au restaurant : petit-déjeuner dès 9h en semaine, avant le travail ou une réunion", img: "assets/matin.webp", category: "Restaurant", needs: ["petit-déjeuner"] },
  { keyword: "burger fait maison à Gardanne", angle: "les burgers de la carte (noms, ingrédients et prix de la fiche), sur place ou à emporter", img: "assets/big-bb.jpg", category: "Restaurant", needs: ["burger"] },
  { keyword: "restaurant avec parking gratuit à Gardanne", angle: "venir facilement à la ZAC Avon : parking gratuit devant le restaurant, accès entre Aix-en-Provence et Marseille", img: "assets/salle.webp", category: "Restaurant", needs: ["parking"] },
  { keyword: "plat du jour à Gardanne", angle: "le plat du jour du lundi au vendredi : comment ça marche, où le voir chaque jour (site, Instagram), sans citer de plat précis ni de prix qui ne soit pas dans la fiche", img: "assets/bande-4.webp", category: "Restaurant", needs: ["plat du jour"] },
  { keyword: "dîner à Gardanne en semaine", angle: "dîner du mardi au vendredi soir (horaires de la fiche) : ambiance, carte, réservation", img: "assets/tablee.jpg", category: "Restaurant", needs: ["dîner"] },
  { keyword: "restaurant avec terrasse à Gardanne", angle: "la terrasse et la salle climatisée, pour toutes les saisons", img: "assets/blog-terrasse.jpg", category: "Restaurant", needs: ["terrasse"] },
  { keyword: "menu enfant à Gardanne", angle: "le menu enfant et son offre du mardi soir et du mercredi midi (selon la fiche) pour manger en famille", img: "assets/menu-enfant.jpg", category: "Offre", needs: ["menu enfant"] },
  { keyword: "livraison de repas à Gardanne", angle: "commander par téléphone pour une livraison ou à emporter, et les communes desservies de la fiche", img: "assets/livraison.jpg", category: "Restaurant", needs: ["livraison"] },
  { keyword: "repas de groupe à Gardanne", angle: "réserver une table pour un groupe, une équipe ou des amis : comment réserver (téléphone, site)", img: "assets/table-reservee.jpg", category: "Restaurant", needs: ["réservation"] },
  { keyword: "restaurant ZAC Avon Gardanne", angle: "s'y retrouver dans la ZAC Avon : adresse, accès, horaires, parking", img: "assets/bande-1.webp", category: "Restaurant", needs: ["zac avon"] },
  { keyword: "déjeuner entre collègues à Gardanne", angle: "la pause déjeuner entre collègues : plat du jour, burgers, rapidité, parking", img: "assets/bande-6.jpg", category: "Restaurant", needs: ["déjeuner"] },
  { keyword: "carte de fidélité restaurant à Gardanne", angle: "la carte de fidélité du restaurant (fonctionnement exact de la fiche des offres)", img: "assets/bande-3.webp", category: "Offre", needs: ["fidélité"] },
  { keyword: "où manger à Gardanne", angle: "guide pratique pour choisir où manger à Gardanne selon le moment (matin, midi, soir) en parlant uniquement du Bistro Burger", img: "assets/bande-2.webp", category: "Restaurant", needs: ["gardanne"] },
];

// ---------- Fiche officielle (ce qui est en ligne) ----------
async function fetchText(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 15000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "BistroBurgerSEOBot/1.0", "Cache-Control": "no-cache" } });
    return r.ok ? await r.text() : "";
  } catch { return ""; } finally { clearTimeout(t); }
}

async function gatherFacts() {
  const base = site();
  const [llms, dataJs] = await Promise.all([fetchText(base + "/llms.txt"), fetchText(base + "/data.generated.js")]);
  let data = {};
  try { const w = {}; new Function("window", dataJs)(w); data = w.SITE_DATA || {}; } catch { /* données illisibles : on garde seulement llms.txt */ }
  const lines = [];
  // `burgers` : liste de groupes { title, items[] } (ex. « Les originaux »).
  const burgers = [].concat(...(Array.isArray(data.burgers) ? data.burgers : [data.burgers || {}]).map((g) => (g && g.items) || []));
  if (burgers.length) {
    lines.push("CARTE — LES BURGERS :");
    burgers.forEach((b) => lines.push("- " + b.name + " : " + b.desc + " (" + (b.sur ? b.sur + " sur place" : "") + (b.emp ? ", " + b.emp + " à emporter" : "") + ")"));
  }
  (Array.isArray(data.offres) ? data.offres : []).forEach((o) => lines.push("OFFRE « " + (o.tag || "") + " » : " + (o.title || "") + (o.price ? " — " + o.price : "") + (o.description ? ". " + o.description : "")));
  const cartes = data.cartes || {};
  Object.keys(cartes).forEach((mode) => {
    const m = cartes[mode] || {};
    Object.keys(m).forEach((cat) => {
      (m[cat] || []).forEach((grp) => (grp.items || []).forEach((it) => {
        if (/confirmer/i.test(it.price || "") || /confirmer/i.test(it.name || "")) return;
        lines.push("CARTE " + mode + " / " + cat + " : " + it.name + (it.price ? " (" + it.price + ")" : "") + (it.desc ? " — " + it.desc : ""));
      }));
    });
  });
  const posts = ((data.blog && data.blog.posts) || []).filter((p) => p && p.slug && p.published !== false);
  const text = ("FICHE OFFICIELLE (llms.txt) :\n" + llms + "\n\n" + lines.join("\n")).slice(0, 14000);
  return { text, posts, hasData: !!llms };
}

function internalLinks(posts) {
  const links = [["/traiteur", "service traiteur"], ["/devis-traiteur", "devis traiteur en ligne"], ["/venir-chez-nous", "venir chez nous : adresse, accès, parking"], ["/#carte", "la carte"]];
  posts.forEach((p) => links.push(["/blog/" + p.slug + ".html", "article : " + p.title]));
  return links;
}

// ---------- Google (Serper) : ce que les internautes demandent ----------
async function lookup(keyword) {
  const key = (process.env.SERPER_API_KEY || "").trim();
  if (!key) return { questions: [], related: [], titles: [] };
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch("https://google.serper.dev/search", { method: "POST", signal: ctl.signal, headers: { "x-api-key": key, "content-type": "application/json" }, body: JSON.stringify({ q: keyword, gl: "fr", hl: "fr", num: 10 }) });
    clearTimeout(t);
    if (!r.ok) return { questions: [], related: [], titles: [] };
    const j = await r.json();
    return {
      questions: (j.peopleAlsoAsk || []).map((x) => x.question).filter(Boolean).slice(0, 6),
      related: (j.relatedSearches || []).map((x) => x.query).filter(Boolean).slice(0, 8),
      titles: (j.organic || []).map((x) => x.title).filter(Boolean).slice(0, 6),
      links: (j.organic || []).filter((x) => x.link && !String(x.link).includes("bistroburgergardanne.com")).map((x) => ({ link: x.link, title: x.title || "" })).slice(0, 8),
    };
  } catch { return { questions: [], related: [], titles: [], links: [] }; }
}

// ---------- Gemini ----------
const SYSTEM = [
  "Tu es rédacteur web pour le restaurant Bistro Burger (ZAC Avon, Gardanne, Bouches-du-Rhône). Tu écris en français, avec un ton chaleureux, simple et concret, à la première personne du pluriel (« nous »).",
  "RÈGLES ABSOLUES :",
  "1. N'écris AUCUNE information qui ne figure pas dans la FICHE OFFICIELLE fournie : prix, horaires, plats, ingrédients, services, communes, numéro de téléphone, équipements. En cas de doute, ne le dis pas.",
  "2. N'invente jamais : date de création, histoire du restaurant, récompenses, classements, avis, chiffres, nom de personne, événement, partenaire, origine des produits.",
  "3. Interdits : « meilleur », « numéro un », « primé », « halal », « sans gluten », « végan », « bio », « circuit court », « produits locaux », « à confirmer », promesses de résultat.",
  "4. Pas de recette recopiée ni de phrase reprise d'un autre site. Les résultats Google ne servent qu'à savoir quelles questions les gens se posent.",
  "5. Écris pour des lecteurs humains d'abord : utile, précis, sans remplissage ni répétition du mot-clé à outrance.",
  "FORMAT : réponds UNIQUEMENT par un objet JSON avec ces clés : title (titre de l'article, 45 à 70 caractères, contient le mot-clé), seoTitle (60 caractères maximum, contient le mot-clé), seoDesc (130 à 160 caractères), excerpt (résumé de 120 à 160 caractères), imgAlt (description de l'image en une phrase), keyword (le mot-clé exact donné), body (le texte en HTML).",
  "Le HTML du body n'utilise QUE : <p>, <h2>, <h3>, <ul>, <li>, <strong>, <em>, <a href=\"…\">. Pas de <h1>. Entre 650 et 900 mots. Le mot-clé exact apparaît en <strong> dans le premier paragraphe. 4 à 6 <h2>, quelques <h3> si utile, au moins une liste à puces.",
  "Au moins 2 liens internes au milieu du texte (jamais dans les deux derniers paragraphes), choisis UNIQUEMENT dans la liste de liens autorisés, avec un texte de lien naturel.",
  "Termine par un court paragraphe pratique (adresse, téléphone, horaires de la fiche) puis une invitation à réserver ou passer commande, sans lien dans ce dernier paragraphe.",
].join("\n");

function userPrompt(topic, facts, serp, links, feedback) {
  return [
    "MOT-CLÉ PRINCIPAL : " + topic.keyword,
    topic.angle ? "ANGLE DE L'ARTICLE : " + topic.angle : "",
    serp.questions.length ? "QUESTIONS QUE LES INTERNAUTES SE POSENT (y répondre quand la fiche le permet) :\n- " + serp.questions.join("\n- ") : "",
    serp.related.length ? "RECHERCHES VOISINES (pour les intertitres, sans les recopier) :\n- " + serp.related.join("\n- ") : "",
    "LIENS INTERNES AUTORISÉS (href → usage) :\n" + links.map((l) => "- " + l[0] + " → " + l[1]).join("\n"),
    facts.text,
    feedback ? "\nCORRECTIONS OBLIGATOIRES (ton essai précédent a été refusé) :\n- " + feedback.join("\n- ") : "",
  ].filter(Boolean).join("\n\n");
}

async function askGemini(userMsg, system) {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key) throw fail("Aucune clé Gemini n'est installée sur le serveur (variable GEMINI_API_KEY).", "no_key");
  const urlFor = (m) => "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(m) + ":generateContent";
  const body = (think) => ({
    systemInstruction: { parts: [{ text: system || SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: userMsg }] }],
    generationConfig: Object.assign({ temperature: 0.7, maxOutputTokens: 16384, responseMimeType: "application/json" }, think ? { thinkingConfig: { thinkingLevel: think } } : {}),
  });
  const post = async (think, model) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 170000);
    const t0 = Date.now();
    try {
      const r = await fetch(urlFor(model), { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body(think)) });
      let data = null;
      try { data = await r.json(); } catch { /* corps vide */ }
      return { r, data };
    } catch (e) {
      throw fail(e && e.name === "AbortError" ? "Gemini n'a pas répondu en " + Math.round((Date.now() - t0) / 1000) + " s (modèle " + model + ")." : "Gemini est injoignable (" + ((e && e.message) || "erreur réseau") + ").", "network");
    } finally { clearTimeout(t); }
  };
  // Second modèle gratuit en secours si le premier est indisponible (erreurs 5xx constatées le 25/12/2026).
  // 28/12/2026 : modèle premium en premier (lib/geminiModels.js) ; refusé pour une autre raison que la clé, on passe au suivant.
  let r, data, used = GEMINI_MODEL;
  for (const m of GEMINI_MODELS) {
    used = m;
    try {
      ({ r, data } = await post(isPremium(m) ? "medium" : "minimal", m));
      if (!r.ok && r.status === 400) ({ r, data } = await post("", m));
    } catch (e) {
      if (!isPremium(m)) throw e;
      console.warn("[seoArticles] " + e.message);
      continue;
    }
    if (r.ok || !(r.status >= 500 || r.status === 404 || (isPremium(m) && r.status !== 401))) break;
  }
  state.lastModel = used;
  if (!r.ok) {
    const e = (data && data.error) || {};
    if (r.status === 402) throw fail("Le crédit Gemini est épuisé : rechargez-le sur aistudio.google.com.", "credit");
    if (r.status === 429) throw fail("La limite d'utilisation de Gemini est atteinte pour le moment. Réessayez plus tard.", "quota");
    if (r.status === 401 || r.status === 403 || /api key/i.test(e.message || "")) throw fail("La clé Gemini est refusée par Google : à remplacer dans Hostinger (GEMINI_API_KEY).", "bad_key");
    if (r.status >= 500) throw fail("Le service Gemini est momentanément indisponible.", "unavailable");
    throw fail("Gemini n'a pas pu écrire l'article (erreur " + r.status + ").", "error");
  }
  const cand = data && data.candidates && data.candidates[0];
  if (!cand || cand.finishReason === "SAFETY") throw fail("Gemini n'a pas voulu écrire cet article.", "refusal");
  return ((cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
}

function parseJson(text) {
  let s = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) throw fail("Réponse de Gemini illisible.", "parse");
  try { return JSON.parse(s.slice(a, b + 1)); } catch { throw fail("Réponse de Gemini illisible (JSON invalide).", "parse"); }
}

// ---------- Nettoyage et contrôles ----------
const ALLOWED_TAGS = new Set(["p", "h2", "h3", "ul", "ol", "li", "strong", "em", "br"]);

function normHref(h) {
  let x = String(h || "").trim();
  if (x.startsWith(site())) x = x.slice(site().length) || "/";
  return x;
}

function sanitizeBody(html, allowed) {
  let h = String(html || "").replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, "").replace(/<h1[\s>][\s\S]*?<\/h1>/gi, "");
  let dropped = 0;
  h = h.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (m, attrs, inner) => {
    const hm = /href\s*=\s*"([^"]*)"/i.exec(attrs) || /href\s*=\s*'([^']*)'/i.exec(attrs);
    const href = hm ? normHref(hm[1]) : "";
    if (href && allowed.has(href)) return '<a href="' + href + '">' + inner + "</a>";
    dropped++;
    return inner;
  });
  h = h.replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, (m, tag) => {
    tag = tag.toLowerCase();
    if (tag === "a") return m.startsWith("</") ? "</a>" : m.replace(/^<a\b[^>]*href\s*=\s*"([^"]*)"[^>]*>/i, '<a href="$1">');
    if (!ALLOWED_TAGS.has(tag)) return "";
    return m.startsWith("</") ? "</" + tag + ">" : tag === "br" ? "<br>" : "<" + tag + ">";
  });
  h = h.replace(/<p>\s*<\/p>/g, "").replace(/\n{2,}/g, "\n").trim();
  return { html: h, dropped };
}

const BANNED = [
  [/à confirmer/i, "« à confirmer » ne doit jamais apparaître"],
  [/\bmeilleur(?:e|s|es)?\b/i, "affirmation « meilleur » interdite"],
  [/\bnum[ée]ro\s+(?:un|1)\b|\bn°\s?1\b/i, "affirmation « numéro un » interdite"],
  [/prim[ée]s?\b|r[ée]compens[ée]|[ée]toil[ée]|guide michelin/i, "récompense non vérifiée"],
  [/halal|casher|kasher/i, "mention halal/casher non vérifiée"],
  [/sans gluten|sans lactose|v[ée]gan\b|vegan/i, "mention de régime alimentaire non vérifiée"],
  [/circuit court|produits locaux/i, "affirmation d'origine des produits non vérifiée"],
  [/(?:depuis|fond[ée]|cr[ée]{2}|ouvert)\s+(?:en\s+)?(?:19|20)\d{2}/i, "date de création inventée"],
];
const RISKY = [/\bbio(?:logique)?s?\b/i, /artisanal(?:e|s|es)?\b/i, /de saison/i, /\bfrais\b|\bfra[iî]che/i];

const normHour = (s) => String(s).toLowerCase().replace(/\s+/g, "").replace(/h00$/, "h");
const normPrice = (s) => String(s).replace(/\s+/g, "").replace(".", ",");

function runChecks(post, facts, existing) {
  const out = [];
  const add = (level, msg) => out.push({ level, msg });
  const text = stripTags(post.body);
  const words = text.split(/\s+/).filter(Boolean).length;
  const factsText = facts.text || "";
  if (words < 350) add("error", "Article trop court : " + words + " mots (350 au minimum).");
  else if (words < 550) add("warn", "Article un peu court : " + words + " mots (600 à 900 recommandés).");
  const h2 = (post.body.match(/<h2>/g) || []).length;
  if (h2 < 3) add("warn", "Seulement " + h2 + " intertitre(s) : 4 à 6 recommandés.");
  if (!alnum(text).includes(alnum(post.keyword))) add("warn", "Le mot-clé « " + post.keyword + " » n'apparaît pas tel quel dans le texte.");
  else if (!new RegExp("<strong>[^<]*" + post.keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+") + "[^<]*</strong>", "i").test(post.body)) add("warn", "Le mot-clé n'est pas mis en gras dans le texte.");
  if (post.title.length < 30 || post.title.length > 75) add("warn", "Titre de " + post.title.length + " caractères (45 à 70 conseillés).");
  if (!post.seoTitle || post.seoTitle.length > 65) add("warn", "Titre Google de " + (post.seoTitle || "").length + " caractères (60 maximum).");
  if (!post.seoDesc || post.seoDesc.length < 90 || post.seoDesc.length > 170) add("warn", "Description Google de " + (post.seoDesc || "").length + " caractères (130 à 160 conseillés).");
  if (!post.excerpt || post.excerpt.length > 180) add("warn", "Résumé trop long ou vide.");
  if (!alnum(text).includes("gardanne")) add("error", "Le mot « Gardanne » n'apparaît pas.");
  BANNED.forEach(([re, msg]) => { const m = re.exec(text + " " + post.title + " " + post.seoDesc); if (m) add("error", msg + " : « " + m[0].trim() + " »."); });
  RISKY.forEach((re) => { const m = re.exec(text); if (m && !re.test(factsText)) add("warn", "Affirmation à vérifier (absente de la fiche) : « " + m[0] + " »."); });
  const factPrices = new Set((factsText.match(/\d+(?:[.,]\d+)?\s?€/g) || []).map(normPrice));
  new Set((text.match(/\d+(?:[.,]\d+)?\s?€/g) || []).map(normPrice)).forEach((p) => { if (!factPrices.has(p)) add("error", "Prix non vérifié : " + p + " n'est pas dans la fiche officielle."); });
  const factHours = new Set((factsText.match(/\b\d{1,2}\s?h(?:\s?\d{2})?\b/gi) || []).map(normHour));
  new Set((text.match(/\b\d{1,2}\s?h(?:\s?\d{2})?\b/gi) || []).map(normHour)).forEach((h) => { if (!factHours.has(h)) add("error", "Horaire non vérifié : « " + h + " » n'est pas dans la fiche officielle."); });
  (text.match(/(?:\+33|0)\s?[1-9](?:[\s.]?\d{2}){4}/g) || []).forEach((t) => { if (t.replace(/\D/g, "").replace(/^33/, "0") !== "0465848918") add("error", "Numéro de téléphone inconnu : " + t); });
  const factCounts = new Set((factsText.match(/\d[\d\s]*\s*(?:avis|clients)/gi) || []).map((x) => x.replace(/\s+/g, "")));
  (text.match(/\d[\d\s]*\s*(?:avis|clients)/gi) || []).forEach((x) => { if (!factCounts.has(x.replace(/\s+/g, ""))) add("error", "Chiffre non vérifié : « " + x.trim() + " »."); });
  const links = (post.body.match(/<a href="/g) || []).length;
  if (links < 2) add("warn", "Seulement " + links + " lien(s) interne(s) : 2 au minimum recommandés.");
  if (/<a href=/.test(post.body.slice(-380))) add("warn", "Un lien se trouve dans les derniers paragraphes (à éviter).");
  const t = alnum(post.title);
  if ((existing || []).some((p) => alnum(p.title) === t)) add("error", "Un article porte déjà exactement ce titre.");
  return out;
}

// ---------- Base ----------
function db() { return seoAuto.db(); }

async function listDrafts(limit) {
  const supabase = db();
  if (!supabase) return [];
  const { data, error } = await supabase.from(TABLE).select("*").eq("kind", KIND).order("created_at", { ascending: false }).limit(limit || 12);
  if (error) throw new Error(error.message);
  return data || [];
}

async function getDraft(id) {
  const { data, error } = await db().from(TABLE).select("*").eq("id", id).eq("kind", KIND).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

function pickTopic(rows, facts, custom) {
  if (custom) return { keyword: custom, angle: "", img: null, category: "Restaurant" };
  const used = new Set();
  const cut = Date.now() - 60 * DAY;
  rows.forEach((r) => { if (r.status !== "rejete" || new Date(r.created_at).getTime() > cut) used.add(alnum(r.details && r.details.keyword)); });
  facts.posts.forEach((p) => used.add(alnum(p.keyword)));
  const have = facts.text.toLowerCase();
  return SEEDS.find((s) => !used.has(alnum(s.keyword)) && (s.needs || []).every((n) => have.includes(n))) || null;
}

const CATEGORY_IMG = (n) => IMAGES[n % IMAGES.length][0];

async function generate(opts) {
  const o = opts || {};
  if (state.drafting) return { already: true };
  state.drafting = true; state.startedAt = Date.now(); state.lastTry = Date.now(); state.lastError = ""; state.lastErrorCode = "";
  try {
    const supabase = db();
    if (!supabase) throw fail("Supabase n'est pas configuré.", "config");
    const rows = await listDrafts(60);
    const facts = await gatherFacts();
    if (!facts.hasData) throw fail("Impossible de lire la fiche officielle du site (llms.txt).", "facts");
    const custom = String(o.topic || "").replace(/\s+/g, " ").trim().slice(0, 120);
    const topic = pickTopic(rows, facts, custom);
    if (!topic) throw fail("Tous les sujets prévus ont déjà un article. Proposez un sujet dans le champ « Sujet ».", "no_topic");
    const serp = await lookup(topic.keyword);
    const links = internalLinks(facts.posts);
    const allowed = new Set(links.map((l) => l[0]));
    let post = null, checks = [], feedback = null, dropped = 0, originalityInfo = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const raw = parseJson(await askGemini(userPrompt(topic, facts, serp, links, feedback)));
      const clean = sanitizeBody(raw.body, allowed);
      dropped = clean.dropped;
      post = {
        title: String(raw.title || "").trim().slice(0, 140), seoTitle: String(raw.seoTitle || "").trim().slice(0, 120), seoDesc: String(raw.seoDesc || "").trim().slice(0, 260),
        excerpt: String(raw.excerpt || "").trim().slice(0, 260), imgAlt: String(raw.imgAlt || "").trim().slice(0, 200), keyword: topic.keyword,
        category: topic.category || "Restaurant", img: topic.img || CATEGORY_IMG(rows.length), body: clean.html,
      };
      checks = runChecks(post, facts, facts.posts);
      if (dropped) checks.push({ level: "warn", msg: dropped + " lien(s) non autorisé(s) retiré(s) du texte." });
      const orig = await originality(post, facts, rows, 0, serp.links);
      checks = checks.concat(orig.checks); originalityInfo = orig.info;
      const errs = checks.filter((c) => c.level === "error");
      if (!errs.length || attempt === 1) break;
      feedback = errs.map((c) => c.msg);
    }
    const details = { post, keyword: topic.keyword, checks, originality: originalityInfo, sources: { questions: serp.questions, related: serp.related, links: serp.links }, model: state.lastModel || GEMINI_MODEL, auto: !!o.auto };
    const { data, error } = await supabase.from(TABLE).insert({ kind: KIND, status: "a_valider", score: null, summary: post.title, details }).select().single();
    if (error) throw new Error(error.message);
    return { draft: data };
  } catch (e) {
    state.lastError = e && e.message ? e.message : String(e);
    state.lastErrorCode = (e && e.code) || "error";
    console.warn("[seoArticles] " + state.lastError);
    return { error: state.lastError, code: state.lastErrorCode };
  } finally {
    state.drafting = false;
  }
}

// ---- Originalité (25/12/2026) : plagiat sur le web (sondage Google via Serper) et ressemblance avec nos propres articles.
const wordsOf = (s) => stripTags(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
function shingles(ws, n) { const s = new Set(); for (let i = 0; i + n <= ws.length; i++) s.add(ws.slice(i, i + n).join(" ")); return s; }

// Part du nouvel article (en groupes de 5 mots) déjà présente dans chaque article publié ou brouillon existant.
function similarity(post, others) {
  const mine = shingles(wordsOf(post.body), 5);
  let best = { pct: 0, title: "" };
  if (!mine.size) return best;
  for (const o of others) {
    if (!o || !o.body || o.body === post.body) continue;
    const theirs = shingles(wordsOf(o.body), 5);
    let same = 0;
    mine.forEach((g) => { if (theirs.has(g)) same++; });
    const pct = Math.round((same / mine.size) * 100);
    if (pct > best.pct) best = { pct, title: o.title || "" };
  }
  return best;
}

async function webCopies(post) {
  const key = (process.env.SERPER_API_KEY || "").trim();
  if (!key) return { checked: 0, hits: [], skipped: true };
  const sentences = stripTags(post.body).split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => { const n = s.split(/\s+/).length; return n >= 10 && n <= 40; });
  const picks = [];
  const step = Math.max(1, Math.floor(sentences.length / 6));
  for (let i = 0; i < sentences.length && picks.length < 6; i += step) picks.push(sentences[i]);
  const hits = []; let checked = 0;
  for (const s of picks) {
    const phrase = s.replace(/["«»“”]/g, "").split(/\s+/).slice(0, 10).join(" ");
    const needle = alnum(phrase.split(" ").slice(0, 8).join(" "));
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch("https://google.serper.dev/search", { method: "POST", signal: ctl.signal, headers: { "x-api-key": key, "content-type": "application/json" }, body: JSON.stringify({ q: '"' + phrase + '"', gl: "fr", hl: "fr", num: 10 }) });
      clearTimeout(tm);
      if (!r.ok) continue;
      checked++;
      const j = await r.json();
      for (const o of j.organic || []) {
        if (String(o.link || "").includes("bistroburgergardanne.com")) continue;
        if (alnum((o.title || "") + " " + (o.snippet || "")).includes(needle)) { let host = ""; try { host = new URL(o.link).hostname; } catch { host = o.link; } hits.push({ phrase: phrase.slice(0, 70), host }); break; }
      }
    } catch { /* un sondage raté ne bloque pas */ }
  }
  return { checked, hits };
}

// Texte des pages concurrentes les mieux classées sur le mot-clé (lecture simple, 10 s par page, 6 pages au plus).
const SKIP_HOSTS = /(facebook|instagram|youtube|tiktok|pinterest|google|tripadvisor|yelp|linkedin|twitter|x\.com)/i;
async function competitorTexts(links) {
  const out = [];
  for (const l of (links || []).filter((x) => x && x.link && !SKIP_HOSTS.test(x.link)).slice(0, 6)) {
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 10000);
      const r = await fetch(l.link, { signal: ctl.signal, headers: { "user-agent": "Mozilla/5.0 (compatible; BistroBurgerSEO/1.0)", accept: "text/html" } });
      clearTimeout(tm);
      if (!r.ok || !/html/i.test(r.headers.get("content-type") || "")) continue;
      const html = (await r.text()).slice(0, 600000);
      const body = html.replace(/<(script|style|nav|footer|header|noscript|svg)[\s\S]*?<\/\1>/gi, " ");
      let host = ""; try { host = new URL(l.link).hostname.replace(/^www\./, ""); } catch { host = l.link; }
      if (stripTags(body).split(/\s+/).length > 80) out.push({ title: host, body });
    } catch { /* page illisible : ignorée */ }
  }
  return out;
}

async function originality(post, facts, drafts, selfId, competitors) {
  const checks = [];
  const others = (facts.posts || []).concat((drafts || []).filter((d) => d.id !== selfId && d.status !== "rejete" && d.details && d.details.post).map((d) => d.details.post));
  const sim = similarity(post, others);
  if (sim.pct >= 25) checks.push({ level: "error", msg: "Trop proche d'un article existant (« " + sim.title + " », " + sim.pct + " % de passages communs). Changez l'angle ou réécrivez." });
  else if (sim.pct >= 12) checks.push({ level: "warn", msg: "Ressemble en partie à « " + sim.title + " » (" + sim.pct + " % de passages communs)." });
  let comp = { pct: 0, title: "" }, compN = 0;
  if (competitors && competitors.length) {
    const texts = await competitorTexts(competitors);
    compN = texts.length;
    comp = similarity(post, texts);
    if (comp.pct >= 20) checks.push({ level: "error", msg: "Trop proche d'un article concurrent (" + comp.title + ", " + comp.pct + " % de passages communs). Reformulez avec vos propres mots et les informations de votre fiche." });
    else if (comp.pct >= 8) checks.push({ level: "warn", msg: "Quelques passages communs avec un article concurrent (" + comp.title + ", " + comp.pct + " %). À reformuler si possible." });
    if (!compN) checks.push({ level: "warn", msg: "Aucune page concurrente n'a pu être lue pour la comparaison." });
  }
  const web = await webCopies(post);
  if (web.hits.length) checks.push({ level: "error", msg: "Passage retrouvé mot pour mot sur un autre site (" + web.hits.map((h) => h.host).join(", ") + ") : « " + web.hits[0].phrase + "… ». Réécrivez ces phrases." });
  else if (web.skipped) checks.push({ level: "warn", msg: "Recherche de plagiat sur Google non faite (clé Serper absente)." });
  else if (!web.checked) checks.push({ level: "warn", msg: "Recherche de plagiat sur Google impossible pour le moment : à refaire en enregistrant le brouillon." });
  return { checks, info: { webChecked: web.checked, webHits: web.hits.length, similarPct: sim.pct, similarTitle: sim.title, competitorsRead: compN, competitorPct: comp.pct, competitorHost: comp.title } };
}

// ---- Améliorer un article existant (28/12/2026) : proposition montrée dans l'éditeur du blog, jamais publiée seule.
const IMPROVE_SYSTEM = SYSTEM + "\n" + [
  "TÂCHE PARTICULIÈRE : tu améliores un ARTICLE EXISTANT, fourni avec la fiche. Ces consignes priment sur le format ci-dessus :",
  "- Les informations de l'article existant et des précisions du restaurant sont autorisées, comme celles de la fiche. Si l'article contredit la fiche (prix, horaires, conditions), la fiche a raison.",
  "- Garde le sujet, l'intention et toutes les informations utiles. Rends le texte plus précis et concret, réponds aux questions des internautes quand les sources le permettent, supprime les répétitions et les phrases creuses.",
  "- Ne rallonge pas artificiellement : si les sources ne permettent pas 650 mots, fais plus court, sans descendre sous la longueur de l'original.",
  "- Les repères [[IMAGE_1]], [[IMAGE_2]]… sont des photos : garde chacun une fois, seul dans son paragraphe, à un endroit logique.",
  "- Garde les liens utiles déjà présents. La clé keyword reprend le mot-clé donné.",
].join("\n");

async function improve(input, slug, precisions) {
  const src = {};
  ["title", "seoTitle", "seoDesc", "excerpt", "imgAlt", "keyword"].forEach((k) => { src[k] = String((input && input[k]) || "").trim().slice(0, 300); });
  const html = String((input && input.body) || "").slice(0, 60000);
  if (stripTags(html).split(/\s+/).filter(Boolean).length < 40) throw fail("Article trop court pour être amélioré. Pour un nouvel article, utilisez la rubrique « SEO automatique ».", "short");
  const facts = await gatherFacts();
  if (!facts.hasData) throw fail("Impossible de lire la fiche officielle du site (llms.txt).", "facts");
  const others = facts.posts.filter((p) => p.slug !== slug);
  const images = [];
  const marked = html.replace(/<img\b[^>]*>/gi, (m) => "[[IMAGE_" + images.push(m) + "]]");
  const extra = String(precisions || "").trim().slice(0, 1500);
  // L'article d'origine et les précisions, écrits par le restaurant, servent aussi de référence aux contrôles.
  const known = { text: [facts.text, src.title, src.excerpt, src.seoDesc, stripTags(marked), extra].join("\n"), posts: others };
  const topic = { keyword: src.keyword || src.title };
  const serp = await lookup(topic.keyword);
  const links = internalLinks(others);
  const allowed = new Set(links.map((l) => l[0]));
  (html.match(/href\s*=\s*"([^"]+)"/gi) || []).forEach((h) => { const x = normHref(h.replace(/^[^"]*"|"$/g, "")); if (/^(https?:|\/(?!\/)|\.\.?\/|#|tel:|mailto:|[\w-]+\.html)/i.test(x)) allowed.add(x); });
  const prompt = (feedback) => [
    userPrompt(topic, facts, serp, links, feedback),
    "ARTICLE EXISTANT À AMÉLIORER\nTitre : " + src.title + "\nTitre Google : " + src.seoTitle + "\nDescription Google : " + src.seoDesc + "\nRésumé : " + src.excerpt + "\nDescription de l'image : " + src.imgAlt + "\nTexte :\n" + marked,
    extra ? "PRÉCISIONS DU RESTAURANT :\n" + extra : "",
  ].filter(Boolean).join("\n\n");
  let out = null, feedback = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = parseJson(await askGemini(prompt(feedback), IMPROVE_SYSTEM));
    const model = state.lastModel;
    const clean = sanitizeBody(raw.body, allowed);
    const post = { keyword: topic.keyword };
    [["title", 140], ["seoTitle", 120], ["seoDesc", 220], ["excerpt", 220], ["imgAlt", 200]].forEach(([k, n]) => { post[k] = String(raw[k] || src[k] || "").trim().slice(0, n); });
    if (!src.imgAlt) post.imgAlt = ""; // l'IA ne voit pas la photo : elle ne décrit pas une image non décrite
    post.body = clean.html;
    let checks = runChecks(post, known, others);
    const meta = [post.title, post.seoTitle, post.seoDesc, post.excerpt, post.imgAlt].join(". ");
    const metaErrors = runChecks(Object.assign({}, post, { body: "<p>" + meta + " Gardanne</p>" }), known, others).filter((c) => c.level === "error" && !/^Article trop court/.test(c.msg));
    checks = checks.concat(metaErrors.filter((m) => !checks.some((c) => c.msg === m.msg)));
    if (clean.dropped) checks.push({ level: "warn", msg: clean.dropped + " lien(s) non autorisé(s) retiré(s) du texte." });
    images.forEach((img, i) => {
      const mark = "[[IMAGE_" + (i + 1) + "]]";
      if (!post.body.includes(mark)) { post.body += "\n<p>" + mark + "</p>"; checks.push({ level: "warn", msg: "Une photo a été replacée à la fin de l'article : vérifiez son emplacement." }); }
      post.body = post.body.replace(mark, () => img).split(mark).join("");
    });
    checks = checks.concat((await originality(post, { posts: others }, [], 0)).checks);
    out = { post, checks, metaOk: !metaErrors.length, premium: isPremium(model), model };
    const errs = checks.filter((c) => c.level === "error");
    if (!errs.length) break;
    feedback = errs.map((c) => c.msg);
  }
  return out;
}

// La rédaction dure 1 à 3 minutes : elle tourne en arrière-plan, l'admin demande le résultat avec le numéro reçu.
const jobs = new Map();
function startImprove(input, slug, precisions) {
  const now = Date.now();
  jobs.forEach((j, id) => { if (now - j.at > 3600 * 1000) jobs.delete(id); });
  if ([...jobs.values()].some((j) => !j.result && !j.error)) throw fail("Un article est déjà en cours de rédaction. Patientez une minute.", "busy");
  if (jobs.size >= 20) throw fail("Beaucoup de demandes cette heure-ci. Réessayez un peu plus tard.", "busy");
  const id = crypto.randomUUID(), job = { at: now };
  jobs.set(id, job);
  improve(input, slug, precisions).then((r) => { job.result = r; }).catch((e) => {
    console.warn("[seoArticles] amélioration : " + (e && e.message));
    job.error = e && e.code ? e.message : "L'amélioration a échoué. Réessayez dans une minute.";
  });
  return id;
}
function improveStatus(id) {
  const j = jobs.get(id);
  if (!j) return { error: "Demande perdue (le site a redémarré). Relancez l'amélioration." };
  return { result: j.result, error: j.error };
}

const EDITABLE = ["title", "seoTitle", "seoDesc", "excerpt", "imgAlt", "keyword", "category", "img", "body"];

async function saveEdits(id, fields) {
  const row = await getDraft(id);
  if (!row) throw fail("Brouillon introuvable.", "not_found");
  if (row.status !== "a_valider") throw fail("Ce brouillon n'est plus modifiable.", "locked");
  const facts = await gatherFacts();
  const links = internalLinks(facts.posts);
  const allowed = new Set(links.map((l) => l[0]));
  const post = Object.assign({}, row.details.post);
  EDITABLE.forEach((k) => { if (fields && typeof fields[k] === "string") post[k] = fields[k].trim(); });
  if (!IMAGES.some((i) => i[0] === post.img)) post.img = row.details.post.img;
  const clean = sanitizeBody(post.body, allowed);
  post.body = clean.html;
  const checks = runChecks(post, facts, facts.posts);
  if (clean.dropped) checks.push({ level: "warn", msg: clean.dropped + " lien(s) non autorisé(s) retiré(s) du texte." });
  const orig = await originality(post, facts, await listDrafts(60), id, (row.details.sources && row.details.sources.links) || []);
  const details = Object.assign({}, row.details, { post, checks: checks.concat(orig.checks), originality: orig.info, edited: true });
  const { data, error } = await db().from(TABLE).update({ summary: post.title, details }).eq("id", id).select().single();
  if (error) throw new Error(error.message);
  return data;
}

async function reject(id, by) {
  const row = await getDraft(id);
  if (!row) throw fail("Brouillon introuvable.", "not_found");
  if (row.status !== "a_valider") throw fail("Ce brouillon est déjà traité.", "locked");
  const details = Object.assign({}, row.details, { rejectedBy: by || "", rejectedAt: new Date().toISOString() });
  const { error } = await db().from(TABLE).update({ status: "rejete", details }).eq("id", id);
  if (error) throw new Error(error.message);
}

function indexNowKey() {
  return crypto.createHash("sha256").update("indexnow:" + (process.env.SUPABASE_SERVICE_ROLE_KEY || "bistro")).digest("hex").slice(0, 32);
}
async function pingIndexNow(urls) {
  try {
    const host = new URL(site()).host;
    const r = await fetch("https://api.indexnow.org/IndexNow", {
      method: "POST", headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key: indexNowKey(), keyLocation: site() + "/seo-indexnow.txt", urlList: urls }),
    });
    return r.status;
  } catch { return 0; }
}

async function publish(id, by) {
  const supabase = db();
  const row = await getDraft(id);
  if (!row) throw fail("Brouillon introuvable.", "not_found");
  if (row.status !== "a_valider") throw fail("Ce brouillon est déjà traité.", "locked");
  const errs = (row.details.checks || []).filter((c) => c.level === "error");
  if (errs.length) throw fail("Ce brouillon a encore " + errs.length + " problème(s) à corriger avant publication.", "checks");
  const p = row.details.post;
  const { data: cur, error: e1 } = await supabase.from("site_content").select("value").eq("key", "blog").maybeSingle();
  if (e1) throw new Error(e1.message);
  const blog = cur && cur.value && Array.isArray(cur.value.posts) ? cur.value : { categories: ["Brasserie", "Traiteur", "Annonce"], posts: [] };
  let slug = slugify(p.title) || slugify(p.keyword), n = 2;
  const taken = new Set(blog.posts.map((x) => x.slug));
  const base = slug;
  while (taken.has(slug)) slug = base + "-" + n++;
  const post = {
    id: slug, img: p.img, date: seoAuto.parisDay(), slug, title: p.title, imgAlt: p.imgAlt, excerpt: p.excerpt, keyword: p.keyword,
    seoDesc: p.seoDesc, category: p.category, seoTitle: p.seoTitle, published: true, body: p.body,
  };
  const value = Object.assign({}, blog, { posts: [post].concat(blog.posts) });
  if (Array.isArray(value.categories) && post.category && !value.categories.some((c) => String(c).toLowerCase() === post.category.toLowerCase())) value.categories = value.categories.concat(post.category);
  const { error: e2 } = await supabase.from("site_content").upsert({ key: "blog", value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (e2) throw new Error(e2.message);
  try { await require("./siteDataStore").refresh(); } catch (e) { console.warn("[seoArticles] rafraîchissement : " + e.message); }
  const url = site() + "/blog/" + encodeURIComponent(slug) + ".html";
  const ping = await pingIndexNow([url, site() + "/blog/index.html", site() + "/sitemap.xml"]);
  const details = Object.assign({}, row.details, { publishedBy: by || "", publishedAt: new Date().toISOString(), slug, url, indexNow: ping });
  await supabase.from(TABLE).update({ status: "publie", details }).eq("id", id);
  return { url, slug, indexNow: ping };
}

// ---------- Planification : un brouillon par semaine ----------
async function maybeWeekly() {
  if (String(process.env.SEO_ARTICLES || "").toLowerCase() === "off") return;
  if (!(process.env.GEMINI_API_KEY || "").trim() || state.drafting) return;
  if (seoAuto.parisHour() < 13) return; // l'après-midi : le matin, le quota Gemini sert aux descriptions du plat du jour
  if (Date.now() - state.lastTry < 3 * 3600 * 1000) return;
  const rows = await listDrafts(20);
  if (rows.some((r) => r.status === "a_valider")) return; // un brouillon attend déjà : on n'en empile pas
  const last = rows[0] ? new Date(rows[0].created_at).getTime() : 0;
  if (Date.now() - last < 7 * DAY) return;
  await generate({ auto: true });
}

function getState() { return { drafting: state.drafting, startedAt: state.startedAt, lastError: state.lastError, lastErrorCode: state.lastErrorCode, geminiKey: !!(process.env.GEMINI_API_KEY || "").trim(), serperKey: !!(process.env.SERPER_API_KEY || "").trim() }; }

module.exports = { startImprove, improveStatus, competitorLinks: async (q) => (await lookup(q)).links || [], originality, similarity, generate, listDrafts, saveEdits, reject, publish, maybeWeekly, getState, indexNowKey, IMAGES, SEEDS, runChecks, sanitizeBody, gatherFacts };
