// API protégée (session admin) : écrit 3 descriptions d'un plat avec ChatGPT (OpenAI), pour l'outil « Plat du jour express ».
// Ajouté le 10/12/2026 à la demande du restaurant (« il faut que ce soit plus juste »).
//   POST { titre, avoid?: [textes déjà proposés] } → { list: [courte, moyenne, complète], model }
// La clé est la variable d'environnement OPENAI_API_KEY (Hostinger) : jamais dans le code (dépôt public), ni dans le
// navigateur, ni dans le chat. Modèle : OPENAI_MODEL (facultatif). Sans clé, l'admin repasse aux descriptions gratuites
// écrites sans IA (public/admin/platdujour-descriptions.js). Appel HTTP direct (fetch de Node ≥ 20) : aucun module à ajouter.
// Règle du site (CLAUDE.md) : ne rien inventer (ingrédient, origine, « fait maison », allergène).
const { createClient } = require("@supabase/supabase-js");

const MODEL = (process.env.OPENAI_MODEL || "gpt-5.4-mini").trim();
const API_URL = "https://api.openai.com/v1/chat/completions";

async function requireUser(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return null;
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

// Garde-fou de dépense : 40 demandes par compte et par heure, largement assez pour quelques plats par jour.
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
].join("\n");

const SCHEMA = {
  type: "object",
  properties: {
    courte: { type: "string", description: "Une phrase (25 mots au plus) : ce qu'est l'élément principal et ce qui l'accompagne." },
    moyenne: { type: "string", description: "Deux phrases (45 mots au plus)." },
    complete: { type: "string", description: "Deux ou trois phrases (70 mots au plus), au niveau de l'exemple : chaque élément de l'intitulé expliqué." },
  },
  required: ["courte", "moyenne", "complete"],
  additionalProperties: false,
};

// Dernier filet : une proposition qui contient un mot interdit est écartée (le modèle peut se tromper).
const BANNED = /fait maison|\bmaison\b|\bfrais\b|\bfraîche|\blocal|artisanal|\bbio\b|de saison|allerg|g[ée]n[ée]reu|savoureu|gourmand|d[ée]licieu|succulent|raffin|r[ée]gal|laissez-vous|à savourer|nous vous|au menu du jour|bon à savoir|\bvous\b|\bnous\b|!|\?/i;

// Message d'erreur lisible par le restaurant ; le détail technique part dans les journaux du serveur.
function explain(status, body) {
  const e = (body && body.error) || {};
  const code = e.code || e.type || "";
  if (status === 401 || code === "invalid_api_key") return "La clé ChatGPT n'est pas valable (refusée par OpenAI). Remplacez-la dans Hostinger : variable OPENAI_API_KEY.";
  if (code === "insufficient_quota" || /quota|billing/i.test(e.message || "")) return "Le compte OpenAI n'a plus de crédit. Ajoutez du crédit sur platform.openai.com (Billing).";
  if (status === 404 || code === "model_not_found") return "Le modèle « " + MODEL + " » n'est pas disponible pour cette clé OpenAI.";
  if (status === 429) return "Trop de demandes envoyées à ChatGPT en peu de temps. Réessayez dans une minute.";
  if (status >= 500) return "Le service ChatGPT est momentanément indisponible. Réessayez dans une minute.";
  return "ChatGPT n'a pas pu écrire les descriptions.";
}

async function ask(key, payload) {
  const r = await fetch(API_URL, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + key },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000),
  });
  return { r, data: await r.json().catch(() => null) };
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
  const key = (process.env.OPENAI_API_KEY || "").trim();
  if (!key) {
    res.status(503).json({ error: "La clé ChatGPT n'est pas encore installée sur le serveur.", code: "no_key" });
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
  const user_msg = "Intitulé du plat : " + titre +
    (avoid.length ? "\n\nPropose d'autres tournures que celles-ci, déjà proposées :\n- " + avoid.join("\n- ") : "");

  const payload = {
    model: MODEL,
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: user_msg }],
    response_format: { type: "json_schema", json_schema: { name: "descriptions", strict: true, schema: SCHEMA } },
    reasoning_effort: "low",
    max_completion_tokens: 3000,
  };
  let r, data;
  try {
    ({ r, data } = await ask(key, payload));
    // Modèle sans réglage de réflexion (OPENAI_MODEL changé) : on relance sans ce paramètre.
    if (r.status === 400 && /reasoning_effort/i.test(JSON.stringify(data && data.error))) {
      delete payload.reasoning_effort;
      ({ r, data } = await ask(key, payload));
    }
  } catch (err) {
    console.error("[descriptions] Appel à OpenAI impossible : " + err.message);
    res.status(503).json({ error: "Le serveur n'arrive pas à joindre ChatGPT. Réessayez dans une minute." });
    return;
  }
  if (!r.ok) {
    console.error("[descriptions] OpenAI a répondu " + r.status + " : " + JSON.stringify(data && data.error && { code: data.error.code, type: data.error.type, message: data.error.message }));
    res.status(503).json({ error: explain(r.status, data), code: r.status === 401 ? "bad_key" : "api" });
    return;
  }
  const msg = data && data.choices && data.choices[0] && data.choices[0].message;
  if (!msg || msg.refusal) {
    res.status(422).json({ error: "ChatGPT n'a pas voulu écrire de description pour cet intitulé." });
    return;
  }
  let out;
  try {
    out = JSON.parse(msg.content);
  } catch {
    console.error("[descriptions] Réponse illisible (" + (data.choices[0].finish_reason || "?") + ").");
    res.status(502).json({ error: "La réponse de ChatGPT était incomplète." });
    return;
  }
  const clean = (s) => String(s || "").replace(/^["«\s]+|["»\s]+$/g, "").replace(/\s+/g, " ").replace(/ ([:;])/g, " $1").trim();
  // Un mot « interdit » est accepté s'il figure dans l'intitulé écrit par le restaurant (ex. « sauce maison »).
  const lowTitre = titre.toLowerCase();
  const breaks = (t) => (t.match(new RegExp(BANNED.source, "gi")) || []).some((w) => !lowTitre.includes(w.toLowerCase()));
  const list = [out.courte, out.moyenne, out.complete].map(clean).filter((t, i, a) => t.length > 10 && !breaks(t) && a.indexOf(t) === i);
  if (!list.length) {
    res.status(502).json({ error: "Les propositions de ChatGPT ne respectaient pas les règles du site." });
    return;
  }
  res.status(200).json({ list, model: MODEL });
};
