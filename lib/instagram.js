"use strict";
// Publication des stories Instagram (ajouté le 04/12/2026, rubrique admin « Plat du jour express »).
//
// Passe par l'API officielle de Meta, « Instagram API with Instagram login » (graph.instagram.com) :
//  1. l'admin envoie l'image de la story (JPEG, seul format accepté par Meta) ;
//  2. le serveur la garde quelques heures sur son disque et la sert à une adresse publique
//     /media/story/<nom-aléatoire>.jpg, car Meta va la chercher lui-même ;
//  3. POST /<compte>/media (media_type=STORIES), attente que Meta ait fini, puis POST /<compte>/media_publish.
//
// La clé d'accès (jeton Instagram) n'est JAMAIS dans le code (le dépôt GitHub est public) : elle est collée une
// fois dans l'admin et rangée dans la table Supabase `instagram_connexion` (scripts/instagram.sql), fermée au public.
// Elle vaut 60 jours : le serveur la renouvelle tout seul (au plus une fois par semaine, et chaque jour s'il tourne).
// Si personne ne s'en sert pendant 60 jours, elle expire : il faut en générer une nouvelle chez Meta.
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");

const GRAPH = "https://graph.instagram.com/v27.0";
// Deux sortes de clés (11/12/2026) :
//  - clé « Instagram login » (commence par IG…) : graph.instagram.com, valable 60 jours, renouvelée par le serveur ;
//  - clé « utilisateur système » de Meta Business Suite (tout autre début) : graph.facebook.com, sans expiration.
//    Meta n'offre plus la connexion Instagram aux apps créées après fin 2026 : c'est cette clé que le restaurant utilise
//    (utilisateur système « StoriesSite », portefeuille bistroburger_gardanne, accès Contenu à la page et au compte Instagram).
const FB_GRAPH = "https://graph.facebook.com/v27.0";
// Les clés « Instagram login » commencent par IG (IGAA…, IGQV…). Tout le reste est une clé Facebook / Business Suite
// (EAA… jusqu'ici ; le 11/12/2026 Meta a donné une clé d'utilisateur système de 212 caractères commençant autrement).
const isFbToken = (token) => !/^IG/.test(String(token || ""));
const graphFor = (token) => (isFbToken(token) ? FB_GRAPH : GRAPH);
const TABLE = "instagram_connexion";
const STORY_DIR = path.join(process.env.MEDIA_CACHE_DIR || path.join(os.tmpdir(), "bistro-burger-media"), "stories");
const STORY_ROUTE = "/media/story/";
const STORY_RE = /^[a-f0-9]{32}\.jpg$/;
const STORY_TTL = 6 * 3600 * 1000;
const MAX_BYTES = 8 * 1024 * 1024;
const DAY = 24 * 3600 * 1000;

function db() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

class IgError extends Error {
  constructor(message, meta) {
    super(message);
    this.metaCode = meta && meta.code;
    this.metaMessage = (meta && (meta.error_user_msg || meta.message)) || "";
  }
}

// Appel à Meta : renvoie le JSON, ou une erreur en français (le message de Meta est gardé pour le diagnostic).
async function graph(method, url, params) {
  const body = method === "POST" ? new URLSearchParams(params) : undefined;
  const full = method === "GET" ? url + "?" + new URLSearchParams(params) : url;
  let res;
  try {
    res = await fetch(full, { method, body, signal: AbortSignal.timeout(30000) });
  } catch {
    throw new IgError("Instagram ne répond pas. Réessayez dans un moment.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error || {};
    console.error("[instagram] " + res.status + " " + (e.code || "") + " " + (e.message || ""));
    if (e.code === 190) throw new IgError("La connexion à Instagram a expiré. Reliez de nouveau le compte (rubrique Plat du jour express, en bas).", e);
    if (e.code === 4 || e.code === 9 || e.code === 32 || e.code === 613) throw new IgError("Instagram limite le nombre de publications. Réessayez plus tard.", e);
    throw new IgError("Instagram a refusé : " + (e.error_user_msg || e.message || "erreur " + res.status) + ".", e);
  }
  return json;
}

async function load() {
  const { data, error } = await db().from(TABLE).select("*").eq("id", 1).maybeSingle();
  if (error) {
    console.error("[instagram] lecture de la connexion : " + error.message);
    throw new IgError("La connexion Instagram n'est pas encore installée sur le serveur (scripts/instagram.sql).");
  }
  return data;
}
async function save(row) {
  const { error } = await db().from(TABLE).upsert(Object.assign({ id: 1, updated_at: new Date().toISOString() }, row), { onConflict: "id" });
  if (error) {
    console.error("[instagram] enregistrement de la connexion : " + error.message);
    throw new IgError("Impossible d'enregistrer la connexion Instagram.");
  }
}

// Renouvelle la clé si elle a plus d'une semaine (Meta exige au moins 24 h) et n'a pas expiré.
async function freshRow(force) {
  const row = await load();
  if (!row || !row.token) return null;
  if (isFbToken(row.token)) return row; // clé d'utilisateur système : n'expire pas, rien à renouveler
  const now = Date.now();
  const expires = row.expires_at ? Date.parse(row.expires_at) : 0;
  if (expires && expires < now) return Object.assign(row, { expired: true });
  const age = now - Date.parse(row.refreshed_at || row.updated_at);
  if (age > (force ? DAY : 7 * DAY)) {
    try {
      const r = await graph("GET", "https://graph.instagram.com/refresh_access_token", { grant_type: "ig_refresh_token", access_token: row.token });
      if (r.access_token) {
        const next = { token: r.access_token, refreshed_at: new Date().toISOString(), expires_at: new Date(now + (Number(r.expires_in) || 60 * 86400) * 1000).toISOString() };
        await save(next);
        Object.assign(row, next);
      }
    } catch (err) {
      console.error("[instagram] renouvellement de la clé : " + err.message);
    }
  }
  return row;
}

async function status() {
  const row = await freshRow(false);
  if (!row) return { connected: false };
  return { connected: !row.expired, expired: !!row.expired, username: row.username || "", expiresAt: row.expires_at || null };
}

// Au moment de relier le compte, une clé refusée n'est pas « expirée » : on montre la raison donnée par Meta.
async function connect(token, by) {
  try {
    return await connectChecked(token, by);
  } catch (err) {
    if (err instanceof IgError && err.metaCode === 190) {
      const t = String(token || "").replace(/\s+/g, "");
      throw new IgError("Meta refuse cette clé" + (err.metaMessage ? " (« " + err.metaMessage.slice(0, 200) + " »)" : "") +
        ". Clé reçue : " + t.length + " caractères, traitée comme une clé " + (isFbToken(t) ? "Meta Business Suite" : "Instagram") +
        ". Vérifiez que toute la clé a été copiée, ou générez-en une nouvelle.");
    }
    throw err;
  }
}
async function connectChecked(token, by) {
  token = String(token || "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9_.|%-]{20,1000}$/.test(token)) throw new IgError("Cette clé n'a pas la bonne forme. Copiez toute la clé donnée par Meta.");
  if (isFbToken(token)) {
    // Clé de Meta Business Suite : on cherche le compte Instagram relié aux pages auxquelles elle donne accès.
    const pages = await graph("GET", FB_GRAPH + "/me/accounts", { fields: "name,instagram_business_account{id,username}", limit: "50", access_token: token });
    const page = (pages.data || []).find((p) => p.instagram_business_account && p.instagram_business_account.id);
    if (!page) throw new IgError("Cette clé ne donne accès à aucun compte Instagram. Chez Meta, donnez à l'utilisateur système l'accès à la page Facebook et au compte Instagram, puis générez une nouvelle clé.");
    const acc = page.instagram_business_account;
    await save({ token, ig_user_id: String(acc.id), username: acc.username || "", refreshed_at: new Date().toISOString(), expires_at: null, updated_by: by || "" });
    return { connected: true, username: acc.username || "" };
  }
  const me = await graph("GET", GRAPH + "/me", { fields: "user_id,username,account_type", access_token: token });
  if (!me.user_id) throw new IgError("Meta n'a pas reconnu ce compte Instagram.");
  const now = Date.now();
  // Clé générée dans le tableau de bord de Meta : valable 60 jours.
  await save({ token, ig_user_id: String(me.user_id), username: me.username || "", refreshed_at: new Date(now).toISOString(), expires_at: new Date(now + 60 * DAY).toISOString(), updated_by: by || "" });
  return { connected: true, username: me.username || "" };
}

async function disconnect() {
  const { error } = await db().from(TABLE).delete().eq("id", 1);
  if (error) throw new IgError("Impossible de retirer la connexion Instagram.");
  return { connected: false };
}

/* ---------- Images servies à Meta ---------- */
function cleanStories() {
  try {
    for (const f of fs.readdirSync(STORY_DIR)) {
      const p = path.join(STORY_DIR, f);
      if (Date.now() - fs.statSync(p).mtimeMs > STORY_TTL) fs.unlinkSync(p);
    }
  } catch {}
}
function storeImage(base64) {
  const buf = Buffer.from(String(base64 || "").replace(/^data:image\/jpeg;base64,/, ""), "base64");
  if (buf.length < 1000 || buf.length > MAX_BYTES || buf[0] !== 0xff || buf[1] !== 0xd8) throw new IgError("L'image de la story n'est pas valable.");
  fs.mkdirSync(STORY_DIR, { recursive: true });
  cleanStories();
  const name = crypto.randomBytes(16).toString("hex") + ".jpg";
  fs.writeFileSync(path.join(STORY_DIR, name), buf);
  return name;
}
function storyHandler(req, res) {
  const name = req.params.file;
  if (!STORY_RE.test(name)) return res.status(404).end();
  const file = path.join(STORY_DIR, name);
  if (!fs.existsSync(file)) return res.status(404).end();
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.type("image/jpeg").sendFile(file);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function publishStory(base64, siteUrl) {
  const row = await freshRow(false);
  if (!row) throw new IgError("Le compte Instagram n'est pas encore relié.");
  if (row.expired) throw new IgError("La connexion à Instagram a expiré. Reliez de nouveau le compte (rubrique Plat du jour express, en bas).");
  const name = storeImage(base64);
  const imageUrl = String(siteUrl || "https://bistroburgergardanne.com").replace(/\/$/, "") + STORY_ROUTE + name;
  const base = graphFor(row.token);
  const box = await graph("POST", base + "/" + row.ig_user_id + "/media", { media_type: "STORIES", image_url: imageUrl, access_token: row.token });
  // Meta prépare l'image : on attend qu'elle soit prête (au plus une trentaine de secondes).
  for (let k = 0; k < 15; k++) {
    const s = await graph("GET", base + "/" + box.id, { fields: "status_code", access_token: row.token });
    if (s.status_code === "FINISHED") break;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new IgError("Instagram n'a pas pu lire l'image de la story.");
    await wait(2000);
  }
  const done = await graph("POST", base + "/" + row.ig_user_id + "/media_publish", { creation_id: box.id, access_token: row.token });
  return { id: done.id };
}

// Appelé par server.js chaque jour : la clé est renouvelée même si personne ne publie pendant un moment.
function maintain() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  freshRow(true).catch(() => {});
  cleanStories();
}

module.exports = { IgError, status, connect, disconnect, publishStory, storyHandler, maintain, STORY_ROUTE };
