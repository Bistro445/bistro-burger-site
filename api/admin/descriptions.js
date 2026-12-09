// API protégée (session admin) : écrit 3 descriptions d'un plat avec Claude (Anthropic),
// pour l'outil « Plat du jour express ». Ajouté le 09/12/2026.
//   POST { titre } → { simple, soutenue, detaillee }
// La clé est la variable d'environnement ANTHROPIC_API_KEY (Hostinger) : jamais dans le code ni dans
// le navigateur. Appel HTTP direct (fetch de Node ≥ 20) : sur le PC de travail, sans Node, le fichier
// package-lock.json ne peut pas être mis à jour pour ajouter le module @anthropic-ai/sdk sans risque.
// Règle du site (CLAUDE.md) : ne rien inventer (ingrédient, origine, « fait maison », allergène).
const { createClient } = require("@supabase/supabase-js");

const MODEL = "claude-opus-5-5";
const API_URL = "https://api.anthropic.com/v1/messages";

async function requireUser(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return null;
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

// Garde-fou de dépense : 40 demandes par compte et par heure, largement assez pour un plat par jour.
const calls = new Map();
function tooMany(id) {
  const now = Date.now();
  const list = (calls.get(id) || []).filter((t) => now - t < 3600e3);
  list.push(now);
  calls.set(id, list);
  return list.length > 40;
}

const SYSTEM =
  "Tu écris les descriptions du plat du jour de Bistro Burger, un restaurant de Gardanne (Provence). " +
  "Ton : chaleureux et familial, en français, avec « vous » si tu t'adresses aux clients. " +
  "Règle absolue : n'écris que ce que l'intitulé dit ou ce qui est vrai par définition du plat " +
  "(une paupiette est une tranche de viande roulée autour d'une farce, une polenta est à base de semoule de maïs). " +
  "N'invente jamais un ingrédient, une origine, un producteur, « fait maison », « frais », « local », un allergène, " +
  "un temps ou un mode de cuisson qui n'est pas dans l'intitulé ou dans la définition du plat. " +
  "Pas d'emoji, pas de point d'exclamation, pas de prix, pas de guillemets autour du texte.";

const SCHEMA = {
  type: "object",
  properties: {
    simple: { type: "string", description: "Une seule phrase courte et directe (15 mots au plus)." },
    soutenue: { type: "string", description: "Une ou deux phrases au style élégant et travaillé (35 mots au plus)." },
    detaillee: { type: "string", description: "Deux ou trois phrases : ce qui compose le plat, sa préparation telle que l'intitulé ou la définition du plat la donne, et son accompagnement (60 mots au plus)." },
  },
  required: ["simple", "soutenue", "detaillee"],
  additionalProperties: false,
};

// Message d'erreur lisible par le restaurant ; le détail technique part dans les journaux du serveur.
function explain(status, body) {
  const type = body && body.error && body.error.type;
  const msg = (body && body.error && body.error.message) || "";
  if (status === 401 || type === "authentication_error") return [503, "La clé Claude n'est pas valable (refusée par Anthropic). Remplacez-la dans Hostinger : variable ANTHROPIC_API_KEY."];
  if (status === 403 || type === "permission_error") return [503, "La clé Claude n'a pas le droit d'utiliser ce service. Vérifiez le compte sur console.anthropic.com."];
  if (/credit balance|billing/i.test(msg)) return [503, "Le compte Claude n'a plus de crédit. Ajoutez du crédit sur console.anthropic.com (Billing)."];
  if (status === 429) return [503, "Trop de demandes envoyées à Claude en peu de temps. Réessayez dans une minute."];
  if (status === 529 || status >= 500) return [503, "Le service Claude est momentanément surchargé. Réessayez dans une minute."];
  return [502, "Claude n'a pas pu écrire les descriptions. Réessayez."];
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
  const key = (process.env.ANTHROPIC_API_KEY || "").trim();
  if (!key) {
    res.status(503).json({ error: "La clé Claude n'est pas encore installée sur le serveur (variable ANTHROPIC_API_KEY dans Hostinger).", code: "no_key" });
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

  let r, data;
  try {
    r = await fetch(API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2026-10-21",
        // Si Claude Opus 5.5 refuse par prudence, l'API relance la même demande sur un autre modèle.
        "anthropic-beta": "server-side-fallback-2026-07-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        fallbacks: "default",
        // Tâche courte et simple : réflexion minimale.
        output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
        system: SYSTEM,
        messages: [{ role: "user", content: "Intitulé du plat : " + titre }],
      }),
      signal: AbortSignal.timeout(45000),
    });
    data = await r.json().catch(() => null);
  } catch (err) {
    console.error("[descriptions] Appel à Claude impossible : " + err.message);
    res.status(503).json({ error: "Le serveur n'arrive pas à joindre Claude. Réessayez dans une minute." });
    return;
  }
  if (!r.ok) {
    console.error("[descriptions] Claude a répondu " + r.status + " : " + JSON.stringify(data && data.error));
    const [status, error] = explain(r.status, data);
    res.status(status).json({ error, code: r.status === 401 ? "bad_key" : "api" });
    return;
  }
  if (data.stop_reason === "refusal") {
    res.status(422).json({ error: "Claude n'a pas voulu écrire de description pour cet intitulé. Reformulez-le ou écrivez la description à la main." });
    return;
  }
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  let out;
  try {
    out = JSON.parse(text);
  } catch {
    console.error("[descriptions] Réponse illisible (" + data.stop_reason + ").");
    res.status(502).json({ error: "La réponse de Claude était incomplète. Réessayez." });
    return;
  }
  const clean = (s) => String(s || "").replace(/^["«\s]+|["»\s]+$/g, "").trim();
  res.status(200).json({ simple: clean(out.simple), soutenue: clean(out.soutenue), detaillee: clean(out.detaillee) });
};
