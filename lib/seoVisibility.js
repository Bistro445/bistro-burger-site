// SEO automatique, phases 3 à 5 (25/12/2026) : position sur Google (Serper), visibilité dans les IA (Gemini),
// ajustements proposés. Tout est enregistré dans la table seo_runs (kind "positions" ou "ia"). Rien n'est publié seul :
// les ajustements sont des propositions, et un article n'est écrit qu'à la demande (brouillon à valider).
const seoAuto = require("./seoAuto");

const SITE = "bistroburgergardanne.com";
const LOCATION = "Gardanne, Provence-Alpes-Côte d'Azur, France";
// Recherches suivies. « brand » = on doit être premier ; les autres mesurent la conquête de clients nouveaux.
const KEYWORDS = [
  { q: "bistro burger gardanne", brand: true },
  { q: "burger gardanne" },
  { q: "restaurant burger gardanne" },
  { q: "meilleur burger gardanne" },
  { q: "restaurant gardanne" },
  { q: "brasserie gardanne" },
  { q: "plat du jour gardanne" },
  { q: "burger maison gardanne" },
  { q: "traiteur gardanne" },
  { q: "repas de noël gardanne" },
];
const AI_QUESTIONS = [
  "Où manger un bon burger à Gardanne ?",
  "Quels sont les restaurants de burgers à Gardanne ?",
  "Que sais-tu du restaurant Bistro Burger à Gardanne ?",
  "Où trouver un plat du jour à Gardanne ?",
  "Quel restaurant choisir à Gardanne pour un repas en famille ?",
];
const state = { running: false, lastError: "" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function insert(kind, status, score, summary, details) {
  const supabase = seoAuto.db();
  if (!supabase) return;
  const { error } = await supabase.from("seo_runs").insert({ kind, status, score, summary, details });
  if (error) throw new Error(error.message);
}
async function readKind(kind, limit) {
  const supabase = seoAuto.db();
  if (!supabase) return [];
  try {
    const { data } = await supabase.from("seo_runs").select("*").eq("kind", kind).order("created_at", { ascending: false }).limit(limit || 2);
    return data || [];
  } catch { return []; }
}

async function serper(q) {
  const key = (process.env.SERPER_API_KEY || "").trim();
  if (!key) { const e = new Error("Clé Serper absente."); e.code = "no_key"; throw e; }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch("https://google.serper.dev/search", { method: "POST", signal: ctl.signal, headers: { "x-api-key": key, "content-type": "application/json" }, body: JSON.stringify({ q, gl: "fr", hl: "fr", location: LOCATION, num: 20 }) });
    if (!r.ok) { const e = new Error(r.status === 401 || r.status === 403 ? "Clé Serper refusée." : r.status === 429 ? "Crédits Serper épuisés." : "Serper indisponible (" + r.status + ")."); e.code = "serper"; throw e; }
    return await r.json();
  } finally { clearTimeout(t); }
}

async function runPositions() {
  const rows = [];
  for (const k of KEYWORDS) {
    const j = await serper(k.q);
    const organic = j.organic || [];
    const i = organic.findIndex((o) => String(o.link || "").includes(SITE));
    const places = j.places || [];
    const p = places.findIndex((o) => /bistro\s*burger/i.test(o.title || "") || String(o.website || "").includes(SITE));
    rows.push({
      q: k.q, brand: !!k.brand,
      pos: i >= 0 ? i + 1 : null,
      page: i >= 0 ? organic[i].link : null,
      local: p >= 0 ? p + 1 : null,
      localCount: places.length,
      top: organic.slice(0, 3).map((o) => (o.title || "").slice(0, 70)),
      questions: (j.peopleAlsoAsk || []).map((x) => x.question).filter(Boolean).slice(0, 4),
    });
  }
  const found = rows.filter((r) => r.pos && r.pos <= 10).length;
  const prev = (await readKind("positions", 1))[0];
  await insert("positions", "ok", Math.round((found / rows.length) * 100), found + " recherche(s) sur " + rows.length + " dans les 10 premiers résultats Google", { rows, previous: prev ? { at: prev.created_at, rows: (prev.details && prev.details.rows || []).map((r) => ({ q: r.q, pos: r.pos, local: r.local })) } : null });
}

async function askGemini(key, question) {
  const models = [(process.env.GEMINI_MODEL || "gemini-helium").trim(), "gemini-4-hydrogen"];
  let last = "Gemini n'a pas répondu.";
  for (const m of models) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 40000);
    try {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(m) + ":generateContent", {
        method: "POST", signal: ctl.signal, headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Réponds en français, en 4 phrases maximum, comme un assistant grand public. Si tu ne connais pas un établissement, dis-le franchement sans rien inventer.\n\nQuestion : " + question }] }], generationConfig: { maxOutputTokens: 500, temperature: 0.2 } }),
      });
      if (r.status === 429) { const e = new Error("Quota gratuit de Gemini atteint."); e.code = "quota"; throw e; }
      if (!r.ok) { last = "Gemini indisponible (" + r.status + ")."; continue; }
      const j = await r.json();
      const text = (((j.candidates || [])[0] || {}).content || {}).parts;
      const out = (text || []).map((p) => p.text || "").join("").trim();
      if (out) return out;
      last = "Réponse vide de Gemini.";
    } catch (e) {
      if (e.code === "quota") throw e;
      last = e && e.name === "AbortError" ? "Gemini n'a pas répondu à temps." : "Gemini injoignable.";
    } finally { clearTimeout(t); }
  }
  throw new Error(last);
}

async function runAi() {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key) { await insert("ia", "erreur", null, "Clé Gemini absente.", { answers: [] }); return; }
  const answers = [];
  let error = "";
  for (const q of AI_QUESTIONS) {
    try {
      const a = await askGemini(key, q);
      answers.push({ q, mentioned: /bistro\s*burger/i.test(a), answer: a.slice(0, 600) });
    } catch (e) { error = e.message; break; }
    await sleep(14000); // 5 demandes par minute au plus sur la formule gratuite
  }
  const n = answers.filter((a) => a.mentioned).length;
  if (error && !answers.length) await insert("ia", "erreur", null, error, { answers: [] });
  else await insert("ia", error ? "partiel" : "ok", answers.length ? Math.round((n / answers.length) * 100) : null, n + " réponse(s) sur " + answers.length + " citent le Bistro Burger" + (error ? " (" + error + ")" : ""), { answers, error });
}

async function runNow(parts) {
  if (state.running) return false;
  state.running = true; state.lastError = "";
  try {
    if (!parts || parts.includes("positions")) { try { await runPositions(); } catch (e) { state.lastError = e.message; await insert("positions", "erreur", null, e.message, { rows: [] }).catch(() => {}); } }
    if (!parts || parts.includes("ia")) { try { await runAi(); } catch (e) { state.lastError = state.lastError || e.message; } }
  } finally { state.running = false; }
  return true;
}

// Appelé par le planificateur toutes les 30 minutes : une fois par semaine (après 5 h, heure de Paris) ; l'IA se retente chaque jour si elle a échoué.
async function maybeWeekly() {
  if (state.running || String(process.env.SEO_VISIBILITY || "").toLowerCase() === "off") return;
  if (seoAuto.parisHour() < 5) return;
  const day = 24 * 3600 * 1000;
  const [pos] = await readKind("positions", 1);
  const [ia] = await readKind("ia", 1);
  const parts = [];
  const age = (r) => (r ? Date.now() - new Date(r.created_at).getTime() : Infinity);
  if (age(pos) > 6.5 * day || (pos && pos.status !== "ok" && age(pos) > day)) parts.push("positions");
  if (age(ia) > 6.5 * day || (ia && ia.status !== "ok" && age(ia) > day)) parts.push("ia");
  if (parts.length) await runNow(parts);
}

// Ajustements proposés : tirés des positions, des réponses des IA et du dernier contrôle technique. Aucun n'est appliqué seul.
function buildProposals(pos, ia, tech) {
  const out = [];
  const rows = (pos && pos.details && pos.details.rows) || [];
  for (const r of rows) {
    if (r.brand) {
      if (!r.pos || r.pos > 1) out.push({ level: "warn", text: "Le site n'est pas premier sur son propre nom (« " + r.q + " » : " + (r.pos ? "position " + r.pos : "absent des 20 premiers") + "). Vérifier la fiche Google et le titre de l'accueil." });
      continue;
    }
    if (!r.pos) out.push({ level: "idea", text: "Absent des 20 premiers résultats pour « " + r.q + " ».", topic: r.q });
    else if (r.pos > 10) out.push({ level: "idea", text: "Position " + r.pos + " pour « " + r.q + " » : un article ciblé pourrait le faire monter en première page.", topic: r.q });
    else if (r.pos > 3) out.push({ level: "idea", text: "Position " + r.pos + " pour « " + r.q + " » : proche du podium.", topic: r.q });
    if (r.pos && r.local === null && r.localCount) out.push({ level: "info", text: "Pour « " + r.q + " », Google affiche une carte de restaurants et le Bistro Burger n'y figure pas : compléter la fiche Google (photos, horaires, publications)." });
  }
  const answers = (ia && ia.details && ia.details.answers) || [];
  const known = answers.find((a) => /Que sais-tu/.test(a.q));
  if (known && !known.mentioned) out.push({ level: "warn", text: "Gemini ne connaît pas le Bistro Burger quand on le lui demande. Les articles, llms.txt et les avis Google sont ce qui nourrit les IA." });
  if (answers.length && !answers.some((a) => a.mentioned)) out.push({ level: "idea", text: "Aucune IA testée ne cite le Bistro Burger pour une recherche de burger à Gardanne : publier des articles locaux validés aide à y entrer.", topic: "burger à Gardanne" });
  const findings = (tech && tech.details && tech.details.findings) || [];
  for (const f of findings.filter((x) => x.level === "warn").slice(0, 4)) out.push({ level: "info", text: "Technique : " + f.msg + (f.page ? " (" + f.page + ")" : "") });
  return out;
}

async function getOverview() {
  const [pos] = await readKind("positions", 1);
  const [ia] = await readKind("ia", 1);
  const [tech] = await seoAuto.readRuns(1);
  return { running: state.running, lastError: state.lastError, positions: pos || null, ia: ia || null, proposals: buildProposals(pos, ia, tech), keywords: KEYWORDS.length, questions: AI_QUESTIONS.length };
}

module.exports = { runNow, maybeWeekly, getOverview, getState: () => ({ running: state.running, lastError: state.lastError }) };
