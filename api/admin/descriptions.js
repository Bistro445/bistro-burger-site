// API protégée (session admin) : écrit 3 descriptions d'un plat par IA, pour l'outil « Plat du jour express ».
// Ajouté le 10/12/2026 à la demande du restaurant (« il faut que ce soit plus juste »).
//   POST { titre, avoid?: [textes déjà proposés] } → { list: [courte, moyenne, complète], provider, model }
// Deux services possibles, chacun avec sa variable d'environnement (Hostinger) — jamais dans le code (dépôt public), ni dans
// le navigateur, ni dans le chat :
//   - GEMINI_API_KEY (Google, formule GRATUITE d'AI Studio, choix du restaurant le 10/12/2026) : essayé en premier ;
//     modèle GEMINI_MODEL (facultatif, par défaut « gemini-helium », seul modèle du plan gratuit le 21/12/2026).
//   - MISTRAL_API_KEY (Mistral, gratuit, ajouté le 21/12/2026) : essayé si Gemini échoue ; modèle MISTRAL_MODEL (défaut mistral-small-latest).
//   - OPENAI_API_KEY (ChatGPT, payant) : modèle OPENAI_MODEL (facultatif, par défaut gpt-5.4-mini).
// Si Gemini échoue (quota gratuit atteint…) et qu'une clé OpenAI existe, on essaie OpenAI. Sans aucune clé, l'admin repasse aux
// descriptions gratuites écrites sans IA (public/admin/platdujour-descriptions.js). Appels HTTP directs (fetch de Node ≥ 20) :
// aucun module à ajouter (package-lock.json ne peut pas être mis à jour sur le PC de travail).
// Règle du site (CLAUDE.md) : ne rien inventer (ingrédient, origine, « fait maison », allergène).
// 21/12/2026 (demande du restaurant) : l'IA cherche TOUJOURS sur Google ce qu'est chaque élément du plat avant d'écrire
// (Gemini : outil google_search ; ChatGPT : outil web_search de l'API Responses), et la version la plus complète tient
// en 4 lignes au plus sur la story (≈ 180 caractères ; MAX_CHARS).
const { createClient } = require("@supabase/supabase-js");

const { MODELS: GEMINI_MODELS, STANDARD_MODEL: GEMINI_MODEL, isPremium, geminiKey, geminiKeyName } = require("../../lib/geminiModels");
const OPENAI_MODEL = (process.env.OPENAI_MODEL || "gpt-5.4-mini").trim();
const MISTRAL_MODEL = (process.env.MISTRAL_MODEL || "mistral-small-latest").trim();

async function requireUser(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return null;
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

// Garde-fou : 40 demandes par compte et par heure, largement assez pour quelques plats par jour (et sous le quota gratuit).
const calls = new Map();
function tooMany(id) {
  const now = Date.now();
  const list = (calls.get(id) || []).filter((t) => now - t < 3600e3);
  list.push(now);
  calls.set(id, list);
  return list.length > 40;
}

// Exemple écrit par le restaurant lui-même le 10/12/2026 : c'est le ton et le niveau de justesse attendus.
const EXEMPLE_TITRE = "Échine de porc au caramel et son riz basmati";
const EXEMPLE_TEXTE =
  "L’échine de porc est un morceau prélevé dans le cou du porc, apprécié pour son persillage qui lui apporte du moelleux à la cuisson. " +
  "Le plat est accompagné de riz basmati, une variété de riz à grains longs et fins, reconnue pour son parfum délicat et sa texture légère après cuisson.";

const SYSTEM = [
  "Tu rédiges la description du plat du jour de Bistro Burger, une brasserie de Gardanne.",
  "La description explique au client ce qu'est le plat et ce qu'il contient, de façon juste et précise, comme un cuisinier qui le présente.",
  "",
  "Ce que tu peux écrire :",
  "- ce que dit l'intitulé (chaque élément : la viande ou le poisson, la sauce, la garniture, l'accompagnement) ;",
  "- ce qui est vrai par définition de chaque élément : de quelle partie de l'animal vient un morceau, ce qu'est une préparation, une sauce, un fromage, une charcuterie, une variété de riz ou de pâtes, de quoi elle est faite ;",
  "- les qualités reconnues de cet élément (texture, persillage, fondant, parfum), sans exagération.",
  "",
  "Interdit :",
  "- inventer un ingrédient, une garniture, une herbe, une épice, un mode ou un temps de cuisson qui ne sont ni dans l'intitulé ni dans la définition de l'élément ;",
  "- toute origine géographique ou producteur (pays, région, île, ville), même par définition ;",
  "- « fait maison », « maison », « frais », « local », « artisanal », « bio », « de saison » ; les allergènes ;",
  "- les formules de vente : généreux, savoureux, gourmand, délicieux, succulent, raffiné, régal, plaisir, idéal, parfait, incontournable, laissez-vous tenter, à savourer, nous vous proposons, au menu du jour, bon à savoir ;",
  "- « nous », « vous », les questions, les points d'exclamation, les emojis, les prix, les guillemets autour du texte ;",
  "- recopier l'intitulé tel quel en guise de description : explique-le.",
  "Écris en français correct, au présent, avec des phrases complètes et les bons articles.",
  "",
  "Exemple écrit par le restaurant (ton et justesse à suivre) :",
  "Intitulé : " + EXEMPLE_TITRE,
  "Description : " + EXEMPLE_TEXTE,
  "",
  "Recherche : le serveur a cherché sur le web ce qu'est chaque élément de l'intitulé (morceau, préparation, sauce, garniture) ;",
  "les résultats sont donnés à la fin de la demande. Sers-t'en seulement pour expliquer ce qu'EST chaque élément (sa définition),",
  "jamais pour ajouter ce que contiendrait une recette trouvée en ligne (farce, épices, cuisson…) : la recette du restaurant",
  "n'est pas celle d'internet. Si une information n'est ni dans l'intitulé ni dans les résultats, ne l'écris pas.",
  "",
  "Longueur (la description s'affiche sur une story, environ 45 caractères par ligne, 4 lignes au plus) :",
  "« courte » : une phrase, 80 caractères au plus ; « moyenne » : une ou deux phrases, 130 caractères au plus ;",
  "« complete » : deux phrases, " + 180 + " caractères au plus (espaces compris), la plus précise des trois.",
  "",
  'Réponds uniquement avec un objet JSON, sans texte autour : {"courte": "…", "moyenne": "…", "complete": "…"}.',
].join("\n");
// 4 lignes au plus sur la story (Carte crème : 33 px sur 814 px ≈ 45 caractères par ligne). Marge de 10 caractères.
const MAX_CHARS = 190;

const KEYS = ["courte", "moyenne", "complete"];
const SCHEMA = {
  type: "object",
  properties: Object.fromEntries(KEYS.map((k) => [k, { type: "string" }])),
  required: KEYS,
  additionalProperties: false,
};

// Dernier filet : une proposition qui contient un mot interdit est écartée (le modèle peut se tromper).
const BANNED = /fait maison|\bmaison\b|\bfrais\b|\bfraîche|\blocal|artisanal|\bbio\b|de saison|allerg|g[ée]n[ée]reu|savoureu|gourmand|d[ée]licieu|succulent|raffin|r[ée]gal|laissez-vous|à savourer|nous vous|au menu du jour|bon à savoir|\bvous\b|\bnous\b|!|\?/i;

class Fail extends Error {
  constructor(message, code) { super(message); this.code = code || "api"; }
}

async function post(url, headers, payload, timeoutMs) {
  const r = await fetch(url, { method: "POST", headers: Object.assign({ "content-type": "application/json" }, headers), body: JSON.stringify(payload), signal: AbortSignal.timeout(timeoutMs || 45000) });
  return { r, data: await r.json().catch(() => null) };
}

/* ---------- Recherche automatique des définitions (Wikipédia, gratuit, sans clé) ---------- */
// Les éléments du plat (morceau, préparation, sauce, garniture) sont repérés, puis chacun est cherché sur Wikipédia ; les
// extraits servent de source à l'IA (elle ne doit rien écrire de plus). Échec = on continue sans source, jamais d'erreur.
const STOP = new Set("de du des d la le les l un une au aux à a et en avec sans sur sous façon facon petit petits petite petites son sa ses ou ainsi".split(" "));
function heuristicTerms(titre) {
  const words = titre.toLowerCase().replace(/[(),.;:]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w));
  return [...new Set(words)].slice(0, 5);
}
async function wikiSummary(term) {
  const q = encodeURIComponent(term + " cuisine");
  const url = "https://fr.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=" + q +
    "&gsrlimit=1&prop=extracts&exintro=1&explaintext=1&exsentences=2&format=json&redirects=1";
  const r = await fetch(url, { headers: { "user-agent": "BistroBurgerSite/1.0 (descriptions du plat du jour)" }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  const page = j && j.query && j.query.pages && Object.values(j.query.pages)[0];
  const text = page && page.extract ? String(page.extract).replace(/\s+/g, " ").trim() : "";
  return text ? { page: page.title, text: text.slice(0, 380) } : null;
}
/* Recherche GÉNÉRALE sur Google (demande du restaurant le 21/12/2026 : « Wikipédia ne donne pas tout »), automatique :
   1. SERPER_API_KEY (serper.dev : résultats de Google, 2 500 recherches gratuites, sans carte bancaire) ;
   2. sinon GOOGLE_CSE_API_KEY + GOOGLE_CSE_ID (Programmable Search Engine de Google, 100 par jour) ;
   3. sinon Wikipédia (ci-dessus). Chaque élément du plat = une recherche « <élément> cuisine définition ». */
const SKIP = new Set(["sauce", "rôti", "rôtie", "roti", "farcie", "farci", "crémeux", "cremeux", "accompagné", "accompagnée", "servi", "servie", "maison"]);
async function googleSnippets(term) {
  const q = term + " cuisine définition";
  const serper = (process.env.SERPER_API_KEY || "").trim();
  if (serper) {
    const r = await fetch("https://google.serper.dev/search", {
      method: "POST", headers: { "x-api-key": serper, "content-type": "application/json" },
      body: JSON.stringify({ q, gl: "fr", hl: "fr", num: 5 }), signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error("serper " + r.status);
    const j = await r.json();
    const parts = [];
    if (j.answerBox && (j.answerBox.answer || j.answerBox.snippet)) parts.push(j.answerBox.answer || j.answerBox.snippet);
    if (j.knowledgeGraph && j.knowledgeGraph.description) parts.push(j.knowledgeGraph.description);
    (j.organic || []).slice(0, 3).forEach((o) => o.snippet && parts.push(o.snippet));
    const first = (j.organic || [])[0];
    return parts.length ? { term, page: first ? String(first.link || "").replace(/^https?:\/\/(www\.)?/, "").split("/")[0] : "google", text: parts.join(" ").replace(/\s+/g, " ").slice(0, 500) } : null;
  }
  const key = (process.env.GOOGLE_CSE_API_KEY || "").trim(), cx = (process.env.GOOGLE_CSE_ID || "").trim();
  if (key && cx) {
    const r = await fetch("https://www.googleapis.com/customsearch/v1?key=" + encodeURIComponent(key) + "&cx=" + encodeURIComponent(cx) +
      "&num=3&hl=fr&q=" + encodeURIComponent(q), { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("cse " + r.status);
    const j = await r.json();
    const items = (j.items || []).filter((o) => o.snippet);
    return items.length ? { term, page: items[0].displayLink || "google", text: items.map((o) => o.snippet).join(" ").replace(/\s+/g, " ").slice(0, 500) } : null;
  }
  return undefined; // pas de clé de recherche
}
async function lookupSources(titre, geminiKey, userMsg) {
  const terms = heuristicTerms(titre).filter((t) => !SKIP.has(t)).slice(0, 4);
  let found = null;
  try {
    const res = await Promise.all(terms.map((t) => googleSnippets(t).catch((e) => { console.error("[descriptions] recherche Google : " + e.message); return null; })));
    if (res.some((x) => x !== undefined)) found = res.filter(Boolean);
  } catch (e) { console.error("[descriptions] recherche Google : " + e.message); }
  if (!found || !found.length) found = (await Promise.all(terms.map((t) => wikiSummary(t).then((s) => s && { term: t, ...s }).catch(() => null)))).filter(Boolean);
  // Deux mots qui mènent à la même page ne sont écrits qu'une fois.
  return found.filter((f, i) => found.findIndex((g) => g.page === f.page) === i);
}

/* Définitions sans IA : pour chaque élément, la 1re phrase « X est … » trouvée dans les résultats Google (ou Wikipédia). */
function pickSentence(term, text) {
  const t = term.toLowerCase();
  const sentences = String(text || "").replace(/\s+/g, " ").split(/(?<=[.!?])\s+/);
  for (let s of sentences) {
    s = s.trim();
    if (s.length < 25 || s.length > 220 || /\.\.\.|…|\d|€|recette|minutes?|\bmin\b|cliquez|abonn|\?|!/i.test(s)) continue;
    if (!/^[A-ZÀÂÇÉÈÊËÎÏÔÛÙÜŒ]/.test(s)) continue; // début de phrase coupé
    if (!s.toLowerCase().includes(t)) continue;
    if (!new RegExp("\\b(?:est|sont|désigne|se dit)\\b", "i").test(s)) continue;
    if (BANNED.test(s)) continue;
    // Phrase trop longue : on coupe à la 1re virgule après 60 caractères (la version complète doit tenir en 4 lignes).
    if (s.length > 130) { const i = s.indexOf(", ", 60); if (i > 0) s = s.slice(0, i) + "."; }
    return s.length <= 150 ? s.replace(/\.$/, "") + "." : null;
  }
  return null;
}
async function searchDefinitions(titre) {
  const terms = heuristicTerms(titre).filter((t) => !SKIP.has(t)).slice(0, 4);
  let source = "";
  const have = (process.env.SERPER_API_KEY || process.env.GOOGLE_CSE_API_KEY || "").trim();
  let res = await Promise.all(terms.map((t) => googleSnippets(t).catch(() => null)));
  if (have && res.some(Boolean)) source = "google";
  else { res = await Promise.all(terms.map((t) => wikiSummary(t).catch(() => null))); source = "wikipedia"; }
  const defs = terms.map((term, i) => {
    const s = res[i] && pickSentence(term, res[i].text);
    return s ? { term, sentence: s, page: res[i].page } : null;
  }).filter(Boolean);
  return { defs, source };
}

/* ---------- Gemini (Google AI Studio) ---------- */
async function askGemini(key, userMsg, meta) {
  const urlFor = (m) => "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(m) + ":generateContent";
  // Recherche Google intégrée à Gemini (« grounding ») : incluse dans la formule gratuite, dans la limite d'un quota par jour.
  // Le format JSON imposé n'est pas accepté avec cet outil : le JSON est demandé dans la consigne et relu par toList().
  const body = (search, think) => ({
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: userMsg }] }],
    ...(search ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: { temperature: 0.6, ...(think ? { thinkingConfig: { thinkingLevel: think } } : {}) },
  });
  // 21/12/2026 : l'outil « google_search » de Gemini est refusé (429) sur le plan gratuit : la recherche est faite par le
  // serveur (lookupSources, Wikipédia) et donnée dans la demande. Réflexion « minimale » : réponse en quelques secondes.
  // 25/12/2026 : le modèle principal renvoyait des erreurs 5xx en continu côté Google ; second modèle gratuit en secours (Gemini Hydrogen).
  // 28/12/2026 : modèle premium en premier (lib/geminiModels.js) ; refusé pour une autre raison que la clé, on passe au suivant.
  let r, data;
  for (const m of GEMINI_MODELS) {
    meta.model = m;
    try {
      ({ r, data } = await post(urlFor(m), { "x-goog-api-key": key }, body(false, isPremium(m) ? "low" : "minimal"), 30000));
    } catch (e) {
      if (!isPremium(m)) throw e;
      console.error("[descriptions] modèle " + m + " injoignable : " + e.message);
      continue;
    }
    // Réflexion « minimale » refusée par Google (modèle sans ce réglage) : nouvel essai sans aucun réglage.
    if (!r.ok && r.status === 400) ({ r, data } = await post(urlFor(m), { "x-goog-api-key": key }, body(false, ""), 30000));
    if (r.ok || !(r.status >= 500 || r.status === 404 || (isPremium(m) && r.status !== 401))) break;
    console.error("[descriptions] modèle " + m + " indisponible (" + r.status + ") : essai du suivant");
  }
  if (!r.ok) {
    const e = (data && data.error) || {};
    console.error("[descriptions] Gemini a répondu " + r.status + " : " + JSON.stringify({ status: e.status, message: e.message }));
    if (/api key not valid|API_KEY_INVALID/i.test(e.message || "") || r.status === 401) throw new Fail("La clé Gemini n'est pas valable (refusée par Google). Remplacez-la dans Hostinger : variable " + geminiKeyName() + ".", "bad_key");
    if (r.status === 402) throw new Fail("Le crédit Gemini est épuisé : rechargez-le sur aistudio.google.com.", "quota");
    if (r.status === 403) throw new Fail("La clé Gemini n'a pas le droit d'utiliser ce service. Vérifiez-la sur aistudio.google.com.", "bad_key");
    if (r.status === 429) throw new Fail("La limite d'utilisation de Gemini est atteinte pour le moment. Réessayez dans une minute (ou demain si c'est le quota du jour).", "quota");
    if (r.status === 404) throw new Fail("Le modèle « " + GEMINI_MODEL + " » n'est pas disponible pour cette clé Gemini.");
    if (r.status >= 500) throw new Fail("Le service Gemini est momentanément indisponible. Réessayez dans une minute.");
    throw new Fail("Gemini n'a pas pu écrire les descriptions.");
  }
  const cand = data && data.candidates && data.candidates[0];
  if (!cand || (data.promptFeedback && data.promptFeedback.blockReason) || cand.finishReason === "SAFETY") throw new Fail("Gemini n'a pas voulu écrire de description pour cet intitulé.", "refusal");
  return ((cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
}

/* ---------- Mistral (société française, formule gratuite « Experiment ») ---------- */
// Ajouté le 21/12/2026 : prend le relais quand le quota gratuit de Gemini est atteint. Même consigne, mêmes résultats de recherche.
async function askMistral(key, userMsg) {
  const payload = {
    model: MISTRAL_MODEL,
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: userMsg }],
    response_format: { type: "json_object" },
    temperature: 0.4,
    max_tokens: 800,
  };
  let { r, data } = await post("https://api.mistral.ai/v1/chat/completions", { authorization: "Bearer " + key }, payload, 30000);
  // Format JSON imposé refusé : nouvel essai sans ce réglage (le JSON est de toute façon demandé dans la consigne).
  if (r.status === 400 || r.status === 422) {
    delete payload.response_format;
    ({ r, data } = await post("https://api.mistral.ai/v1/chat/completions", { authorization: "Bearer " + key }, payload, 30000));
  }
  if (!r.ok) {
    const msg = (data && (data.message || (data.error && data.error.message))) || "";
    console.error("[descriptions] Mistral a répondu " + r.status + " : " + JSON.stringify(msg).slice(0, 300));
    if (r.status === 401) throw new Fail("La clé Mistral n'est pas valable (refusée). Remplacez-la dans Hostinger : variable MISTRAL_API_KEY.", "bad_key");
    if (r.status === 429) throw new Fail("Le quota gratuit de Mistral est atteint pour le moment. Réessayez dans une minute.", "quota");
    if (r.status === 404) throw new Fail("Le modèle « " + MISTRAL_MODEL + " » n'est pas disponible pour cette clé Mistral.");
    if (r.status >= 500) throw new Fail("Le service Mistral est momentanément indisponible. Réessayez dans une minute.");
    if (r.status === 402) throw new Fail("Mistral : la formule gratuite « Experiment » n'est pas activée sur le compte. Activez-la sur console.mistral.ai (Admin, Abonnement).", "bad_key");
    if (r.status === 403) throw new Fail("Le compte Mistral n'a pas le droit d'utiliser ce service (code 403). Vérifiez la formule « Experiment » sur console.mistral.ai.", "bad_key");
    throw new Fail("Mistral n'a pas pu écrire les descriptions (code " + r.status + (msg ? " : " + String(msg).slice(0, 120) : "") + ").");
  }
  const text = (((data && data.choices && data.choices[0] && data.choices[0].message) || {}).content) || "";
  if (!text) throw new Fail("Mistral n'a pas pu écrire les descriptions.");
  return text;
}

/* ---------- OpenAI (ChatGPT) ---------- */
// API Responses + outil web_search : ChatGPT cherche sur le web avant d'écrire (21/12/2026).
async function askOpenAI(key, userMsg) {
  const payload = {
    model: OPENAI_MODEL,
    instructions: SYSTEM,
    input: userMsg,
    tools: [{ type: "web_search" }],
    text: { format: { type: "json_schema", name: "descriptions", strict: true, schema: SCHEMA } },
    reasoning: { effort: "low" },
    max_output_tokens: 4000,
  };
  let { r, data } = await post("https://api.openai.com/v1/responses", { authorization: "Bearer " + key }, payload);
  // Modèle sans réglage de réflexion (OPENAI_MODEL changé) : on relance sans ce paramètre.
  if (r.status === 400 && /reasoning/i.test(JSON.stringify(data && data.error))) {
    delete payload.reasoning;
    ({ r, data } = await post("https://api.openai.com/v1/responses", { authorization: "Bearer " + key }, payload));
  }
  if (!r.ok) {
    const e = (data && data.error) || {};
    const code = e.code || e.type || "";
    console.error("[descriptions] OpenAI a répondu " + r.status + " : " + JSON.stringify({ code, message: e.message }));
    if (r.status === 401 || code === "invalid_api_key") throw new Fail("La clé ChatGPT n'est pas valable (refusée par OpenAI). Remplacez-la dans Hostinger : variable OPENAI_API_KEY.", "bad_key");
    if (code === "insufficient_quota" || /quota|billing/i.test(e.message || "")) throw new Fail("Le compte OpenAI n'a plus de crédit. Ajoutez du crédit sur platform.openai.com (Billing).", "quota");
    if (r.status === 404 || code === "model_not_found") throw new Fail("Le modèle « " + OPENAI_MODEL + " » n'est pas disponible pour cette clé OpenAI.");
    if (r.status === 429) throw new Fail("Trop de demandes envoyées à ChatGPT en peu de temps. Réessayez dans une minute.", "quota");
    if (r.status >= 500) throw new Fail("Le service ChatGPT est momentanément indisponible. Réessayez dans une minute.");
    throw new Fail("ChatGPT n'a pas pu écrire les descriptions.");
  }
  const parts = ((data && data.output) || []).filter((o) => o.type === "message").flatMap((o) => o.content || []);
  if (parts.some((c) => c.type === "refusal")) throw new Fail("ChatGPT n'a pas voulu écrire de description pour cet intitulé.", "refusal");
  const text = parts.filter((c) => c.type === "output_text").map((c) => c.text || "").join("");
  if (!text) throw new Fail("ChatGPT n'a pas pu écrire les descriptions.");
  return text;
}

// Texte JSON du modèle → propositions propres et conformes aux règles du site.
function toList(text, titre) {
  let out;
  // Avec la recherche, le modèle peut entourer le JSON de texte ou de ``` : on garde le premier objet { … }.
  const raw = String(text || "");
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  try { out = JSON.parse(a >= 0 && b > a ? raw.slice(a, b + 1) : raw); } catch { throw new Fail("La réponse de l'IA était incomplète."); }
  // Les renvois aux sources ([1], [2]…) ajoutés par la recherche sont retirés.
  const clean = (s) => String(s || "").replace(/\s*\[\d+(?:[,\s]+\d+)*\]/g, "").replace(/^["«\s]+|["»\s]+$/g, "").replace(/\s+/g, " ").replace(/ ([:;])/g, " $1").trim();
  // Un mot « interdit » est accepté s'il figure dans l'intitulé écrit par le restaurant (ex. « sauce maison »).
  const lowTitre = titre.toLowerCase();
  const breaks = (t) => (t.match(new RegExp(BANNED.source, "gi")) || []).some((w) => !lowTitre.includes(w.toLowerCase()));
  const list = KEYS.map((k) => clean(out && out[k])).filter((t, i, a) => t.length > 10 && t.length <= MAX_CHARS && !breaks(t) && a.indexOf(t) === i);
  if (!list.length) throw new Fail("Les propositions de l'IA ne respectaient pas les règles du site.");
  return list;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Méthode non autorisée." });
    return;
  }
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    res.status(500).json({ error: "Configuration serveur manquante." });
    return;
  }
  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: "Votre session a expiré. Reconnectez-vous." });
    return;
  }
  const providers = [
    ["gemini", geminiKey(), askGemini, GEMINI_MODEL],
    ["mistral", (process.env.MISTRAL_API_KEY || "").trim(), askMistral, MISTRAL_MODEL],
    ["openai", (process.env.OPENAI_API_KEY || "").trim(), askOpenAI, OPENAI_MODEL],
  ].filter((p) => p[1]);
  const body = typeof req.body === "string" ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : req.body || {};
  const titre = String(body.titre || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (titre.length < 3) {
    res.status(400).json({ error: "Écrivez d'abord l'intitulé du plat." });
    return;
  }
  if (tooMany(user.id)) {
    res.status(429).json({ error: "Beaucoup de demandes cette heure-ci. Réessayez un peu plus tard." });
    return;
  }
  // Mode « search » (21/12/2026, choix du restaurant : descriptions SANS IA + recherche Google) : le serveur ne renvoie que les
  // phrases de définition trouvées sur Google pour chaque élément du plat ; le navigateur les assemble (platdujour-descriptions.js).
  if (body.mode === "search") {
    try {
      const defs = await searchDefinitions(titre);
      res.status(200).json({ defs: defs.defs, source: defs.source });
    } catch (e) {
      console.error("[descriptions] recherche : " + e.message);
      res.status(200).json({ defs: [], source: "" });
    }
    return;
  }
  if (!providers.length) {
    res.status(503).json({ error: "Aucune clé d'IA n'est installée sur le serveur.", code: "no_key" });
    return;
  }
  const avoid = (Array.isArray(body.avoid) ? body.avoid : []).map((s) => String(s).slice(0, 600)).slice(0, 6);
  const userMsg = "Intitulé du plat : " + titre +
    (avoid.length ? "\n\nPropose d'autres tournures que celles-ci, déjà proposées :\n- " + avoid.join("\n- ") : "");

  // Recherche automatique : les définitions trouvées sont données à l'IA comme seule source des explications.
  let sources = [];
  try { sources = await lookupSources(titre, "", userMsg); } catch (e) { console.error("[descriptions] recherche : " + e.message); }
  const fullMsg = userMsg + (sources.length
    ? "\n\nRésultats de la recherche Google. Appuie-toi dessus pour expliquer ce qu'EST chaque élément ; si un extrait ne correspond pas à cet élément du plat, ignore-le ; n'ajoute aucune information qui n'y figure pas et qui n'est pas dans l'intitulé :\n" +
      sources.map((s) => "- " + s.term + " (" + s.page + ") : " + s.text).join("\n")
    : "\n\nAucun résultat de recherche : n'explique que ce dont tu es certain.");
  let last; // 25/12/2026 : on garde l'erreur du PREMIER fournisseur (Gemini), pas celle du dernier (Mistral, inactif) : c'est la vraie raison.
  for (const [name, key, ask, model] of providers) {
    try {
      const meta = {};
      const list = toList(await ask(key, fullMsg, meta), titre);
      res.status(200).json({ list, provider: name, model: meta.model || model, premium: isPremium(meta.model), search: sources.length > 0, sources: sources.map((s) => s.page) });
      return;
    } catch (err) {
      if (!(err instanceof Fail)) console.error("[descriptions] " + name + " injoignable : " + err.message);
      if (!last) last = err instanceof Fail ? err : new Fail("Le serveur n'arrive pas à joindre l'IA. Réessayez dans une minute.");
    }
  }
  res.status(last.code === "refusal" ? 422 : 503).json({ error: last.message, code: last.code });
};
