// API protégée (session admin) : connexion du compte Instagram et publication des stories.
// La clé Instagram ne repart jamais vers le navigateur. Voir lib/instagram.js.
const { createClient } = require("@supabase/supabase-js");
const ig = require("../../lib/instagram");

async function requireUser(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return null;
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

module.exports = async (req, res) => {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    res.status(500).json({ error: "Configuration serveur manquante." });
    return;
  }
  const user = await requireUser(req);
  if (!user) {
    res.status(401).json({ error: "Non authentifié." });
    return;
  }
  try {
    if (req.method === "GET") {
      res.status(200).json(await ig.status());
      return;
    }
    if (req.method === "POST") {
      const body = req.body || {};
      if (body.action === "connect") {
        res.status(200).json(await ig.connect(body.token, user.email));
        return;
      }
      if (body.action === "disconnect") {
        res.status(200).json(await ig.disconnect());
        return;
      }
      if (body.action === "story") {
        res.status(200).json(await ig.publishStory(body.image, process.env.SITE_URL));
        return;
      }
      res.status(400).json({ error: "Action inconnue." });
      return;
    }
    res.status(405).json({ error: "Méthode non autorisée." });
  } catch (err) {
    if (err instanceof ig.IgError) {
      res.status(400).json({ error: err.message });
      return;
    }
    throw err;
  }
};
