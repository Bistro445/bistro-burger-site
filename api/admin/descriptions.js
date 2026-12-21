// API protégée (session admin) : écrit 3 descriptions d'un plat par IA, pour l'outil « Plat du jour express ».
// Ajouté le 10/12/2026 à la demande du restaurant (« il faut que ce soit plus juste »).
//   POST { titre, avoid?: [textes déjà proposés] } → { list: [courte, moyenne, complète], provider, model }
// Deux services possibles, chacun avec sa variable d'environnement (Hostinger) — jamais dans le code (dépôt public), ni dans
// le navigateur, ni dans le chat :
//   - GEMINI_API_KEY (Google, formule GRATUITE d'AI Studio, choix du restaurant le 10/12/2026) : essayé en premier ;
//     modèle GEMINI_MODEL (facultatif, par défaut « gemini-helium », seul modèle du plan gratuit le 21/12/2026).
//   - OPENAI_API_KEY (ChatGPT, payant) : modèle OPENAI_MODEL (facultatif, par défaut gpt-5.4-mini).
// Si Gemini échoue (quota gratuit atteint…) et qu'une clé OpenAI existe, on essaie OpenAI. Sans aucune clé, l'admin repasse aux
// descriptions gratuites écrites sans IA (public/admin/platdujour-descriptions.js). Appels HTTP directs (fetch de Node ≥ 20) :
// aucun module à ajouter (package-lock.json ne peut pas être mis à jour sur le PC de travail).
// Règle du site (CLAUDE.md) : ne rien inventer (ingrédient, origine, « fait maison », allergène).
// 21/12/2026 (demande du restaurant) : l'IA cherche TOUJOURS sur Google ce qu'est chaque élément du plat avant d'écrire
// (Gemini : outil google_search ; ChatGPT : outil web_search de l'API Responses), et la version la plus complète tient
// en 4 lignes au plus sur la story (≈ 180 caractères ; MAX_CHARS).
const { createClient } = require("@supabase/supabase-js");

const GEMINI_MODEL = (process.env.GEMINI_MODEL || "gemini-helium").trim();
const OPENAI_MODEL = (process.env.OPENAI_MODEL || "gpt-5.4-mini").trim();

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
  "Recherche : avant d'écrire, cherche TOUJOURS sur Google ce qu'est chaque élément de l'intitulé (morceau, préparation, sauce,",
  "garniture, accompagnement) pour que la description soit juste. Sers-toi de la recherche seulement pour expliquer ce qu'EST",
  "chaque élément (sa définition), jamais pour ajouter ce que contiendrait une recette trouvée en ligne (farce, épices, cuisson…) :",
  "la recette du restaurant n'est pas celle d'internet. Si la recherche ne confirme pas une information, ne l'écris pas.",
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

/* ---------- Gemini (Google AI Studio) ---------- */
async function askGemini(key, userMsg, meta) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(GEMINI_MODEL) + ":generateContent";
  // Recherche Google intégrée à Gemini (« grounding ») : incluse dans la formule gratuite, dans la limite d'un quota par jour.
  // Le format JSON imposé n'est pas accepté avec cet outil : le JSON est demandé dans la consigne et relu par toList().
  const body = (search, think) => ({
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: userMsg }] }],
    ...(search ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: { temperature: 0.6, ...(think ? { thinkingConfig: { thinkingLevel: "minimal" } } : {}) },
  });
  let { r, data } = await post(url, { "x-goog-api-key": key }, body(true, true), 25000).catch((e) => ({ r: { ok: false, status: 0 }, data: { error: { message: "délai dépassé : " + e.message } } }));
  meta.search = r.ok;
  // 21/12/2026 : si Google refuse la recherche (quota de recherche à 0 sur le plan gratuit, outil non permis…), on réessaie
  // SANS la recherche plutôt que de ne rien proposer ; la consigne reste la même (aucun ingrédient inventé).
  if (!r.ok && (r.status === 0 || r.status === 429 || r.status === 400 || r.status === 403 || r.status >= 500)) {
    const e0 = (data && data.error) || {};
    console.error("[descriptions] Gemini avec recherche a répondu " + r.status + " : " + JSON.stringify({ status: e0.status, message: String(e0.message || "").slice(0, 300) }) + " → nouvel essai sans recherche");
    meta.searchError = r.status + " " + String(e0.status || "") + " " + String(e0.message || "").slice(0, 200);
    ({ r, data } = await post(url, { "x-goog-api-key": key }, body(false, true)));
    // Réflexion « minimale » refusée par Google (modèle sans ce réglage) : dernier essai sans aucun réglage.
    if (!r.ok && (r.status === 400 || r.status === 0)) ({ r, data } = await post(url, { "x-goog-api-key": key }, body(false, false)));
  }
  if (!r.ok) {
    const e = (data && data.error) || {};
    console.error("[descriptions] Gemini a répondu " + r.status + " : " + JSON.stringify({ status: e.status, message: e.message }));
    if (/api key not valid|API_KEY_INVALID/i.test(e.message || "") || r.status === 401) throw new Fail("La clé Gemini n'est pas valable (refusée par Google). Remplacez-la dans Hostinger : variable GEMINI_API_KEY.", "bad_key");
    if (r.status === 403) throw new Fail("La clé Gemini n'a pas le droit d'utiliser ce service. Vérifiez-la sur aistudio.google.com.", "bad_key");
    if (r.status === 429) throw new Fail("Le quota gratuit de Gemini est atteint pour le moment. Réessayez dans une minute (ou demain si c'est le quota du jour).", "quota");
    if (r.status === 404) throw new Fail("Le modèle « " + GEMINI_MODEL + " » n'est pas disponible pour cette clé Gemini.");
    if (r.status >= 500) throw new Fail("Le service Gemini est momentanément indisponible. Réessayez dans une minute.");
    throw new Fail("Gemini n'a pas pu écrire les descriptions.");
  }
  const cand = data && data.candidates && data.candidates[0];
  if (!cand || (data.promptFeedback && data.promptFeedback.blockReason) || cand.finishReason === "SAFETY") throw new Fail("Gemini n'a pas voulu écrire de description pour cet intitulé.", "refusal");
  return ((cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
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
    ["gemini", (process.env.GEMINI_API_KEY || "").trim(), askGemini, GEMINI_MODEL],
    ["openai", (process.env.OPENAI_API_KEY || "").trim(), askOpenAI, OPENAI_MODEL],
  ].filter((p) => p[1]);
  if (!providers.length) {
    res.status(503).json({ error: "Aucune clé d'IA n'est installée sur le serveur.", code: "no_key" });
    return;
  }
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
  const avoid = (Array.isArray(body.avoid) ? body.avoid : []).map((s) => String(s).slice(0, 600)).slice(0, 6);
  const userMsg = "Intitulé du plat : " + titre +
    (avoid.length ? "\n\nPropose d'autres tournures que celles-ci, déjà proposées :\n- " + avoid.join("\n- ") : "");

  let last;
  for (const [name, key, ask, model] of providers) {
    try {
      const meta = {};
      const list = toList(await ask(key, userMsg, meta), titre);
      res.status(200).json({ list, provider: name, model, search: !!meta.search, searchError: meta.searchError || undefined });
      return;
    } catch (err) {
      if (!(err instanceof Fail)) console.error("[descriptions] " + name + " injoignable : " + err.message);
      last = err instanceof Fail ? err : new Fail("Le serveur n'arrive pas à joindre l'IA. Réessayez dans une minute.");
    }
  }
  res.status(last.code === "refusal" ? 422 : 503).json({ error: last.message, code: last.code });
};
