// API protégée de la rubrique admin « SEO automatique » (ajoutée le 21/12/2026).
// GET : derniers contrôles techniques + état du moteur. POST { action: "run" } : lance un contrôle maintenant
// (en arrière-plan : le contrôle dure environ une minute ; l'admin interroge ensuite l'état toutes les 3 secondes).
const { createClient } = require("@supabase/supabase-js");
const seoAuto = require("../../lib/seoAuto");
const seoArticles = require("../../lib/seoArticles");
const seoVisibility = require("../../lib/seoVisibility");

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
let lastManual = 0;

async function requireUser(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return null;
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    res.status(500).json({ error: "Configuration serveur manquante." });
    return;
  }
  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: "Non authentifié." });
    return;
  }

  if (req.method === "POST") {
    const body = (typeof req.body === "string" ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : req.body) || {};
    const action = body.action;
    // Brouillons d'articles (phase 2) : rédiger, enregistrer des retouches, publier, rejeter.
    if (["draft", "draft_save", "draft_publish", "draft_reject"].includes(action)) {
      const id = Number(body.id);
      try {
        if (action === "draft") {
          if (seoArticles.getState().drafting) { res.status(202).json({ started: false, drafting: true }); return; }
          seoArticles.generate({ topic: body.topic }).catch(() => {});
          res.status(202).json({ started: true, drafting: true });
          return;
        }
        if (!Number.isInteger(id) || id < 1) { res.status(400).json({ error: "Brouillon inconnu." }); return; }
        if (action === "draft_save") { const row = await seoArticles.saveEdits(id, body.fields || {}); res.status(200).json({ draft: row }); return; }
        if (action === "draft_reject") { await seoArticles.reject(id, user.email); res.status(200).json({ ok: true }); return; }
        const out = await seoArticles.publish(id, user.email);
        res.status(200).json(out);
      } catch (e) {
        res.status(e && ["not_found", "locked", "checks"].includes(e.code) ? 400 : 500).json({ error: e.message || "Échec." });
      }
      return;
    }
    // Améliorer un article existant (éditeur du blog, public/admin/blog-ia.js).
    if (action === "improve") {
      try { res.status(202).json({ job: seoArticles.startImprove(body.post, String(body.slug || ""), body.precisions) }); }
      catch (e) { res.status(429).json({ error: e.message || "Échec." }); }
      return;
    }
    if (action === "improve_status") { res.status(200).json(seoArticles.improveStatus(String(body.job || ""))); return; }
    if (action === "originality") {
      // Vérifie un texte quelconque (collé dans l'admin ou par un test) : plagiat web + ressemblance avec nos articles.
      try {
        const facts = await seoArticles.gatherFacts();
        const out = await seoArticles.originality({ body: "<p>" + String(body.text || "").slice(0, 8000).replace(/</g, " ") + "</p>" }, facts, [], 0, body.query ? (await seoArticles.competitorLinks(String(body.query).slice(0, 120))) : []);
        res.status(200).json(out);
      } catch (e) { res.status(500).json({ error: e.message || "Échec." }); }
      return;
    }
    if (action === "visibility") {
      if (seoVisibility.getState().running) { res.status(202).json({ started: false, running: true }); return; }
      if (Date.now() - lastManual < 60 * 1000) { res.status(429).json({ error: "Patientez une minute avant de relancer." }); return; }
      lastManual = Date.now();
      seoVisibility.runNow(["positions", "ia"].filter((x) => !body.only || body.only === x)).catch(() => {});
      res.status(202).json({ started: true, running: true });
      return;
    }
    if (action !== "run") {
      res.status(400).json({ error: "Action inconnue." });
      return;
    }
    if (seoAuto.getState().running) {
      res.status(202).json({ started: false, running: true });
      return;
    }
    if (Date.now() - lastManual < 60 * 1000) {
      res.status(429).json({ error: "Un contrôle vient d'être lancé : patientez une minute." });
      return;
    }
    lastManual = Date.now();
    seoAuto.runNow({ force: true }).catch(() => {});
    res.status(202).json({ started: true, running: true });
    return;
  }

  if (req.method !== "GET") {
    res.status(405).json({ error: "Méthode non autorisée." });
    return;
  }
  const rows = await seoAuto.readRuns(20);
  let drafts = [];
  try { drafts = await seoArticles.listDrafts(12); } catch { /* table absente : pas de brouillons */ }
  res.status(200).json({
    engine: seoAuto.getState(),
    latest: rows[0] || null,
    history: rows.map(seoAuto.summaryOf),
    articles: Object.assign(seoArticles.getState(), { images: seoArticles.IMAGES, topicsLeft: seoArticles.SEEDS.length }),
    drafts,
    visibility: await seoVisibility.getOverview().catch(() => null),
  });
};
