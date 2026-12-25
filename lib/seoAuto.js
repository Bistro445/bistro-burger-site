"use strict";
// SEO automatique, phase 1 (ajouté le 21/12/2026) : contrôle technique quotidien du site public.
//
// Le serveur visite lui-même les pages du plan du site (comme un robot de Google) et relève : réponse, titre,
// description, lien canonique, titre H1, données structurées, images sans texte alternatif, liens internes cassés,
// vitesse ; il vérifie aussi que le plat du jour est lisible par les robots (accueil, llms.txt), que robots.txt
// annonce le plan du site, et (une fois par semaine) la note PageSpeed mobile.
// Il NE MODIFIE RIEN sur le site : il relève et prévient. Les résultats sont rangés dans la table Supabase
// `seo_runs` (scripts/seo-auto.sql) ; sans la table, ils restent en mémoire jusqu'au prochain redémarrage.
//
// Planification : au démarrage du serveur puis toutes les 30 minutes, on regarde si un contrôle est dû
// (un par nuit, vers 4 h, heure de Paris ; rattrapage si le serveur a été arrêté). `SEO_AUTO=off` désactive tout.
// Aucune dépendance npm : fetch intégré à Node ≥ 20.
const UA = "BistroBurgerSEOBot/1.0 (controle interne du site)";
const TABLE = "seo_runs";
const DAY = 24 * 3600 * 1000;

const state = { running: false, startedAt: null, memory: [], setupRequired: false, lastPageSpeedAt: 0, loaded: false, lastError: "" };

const origin = () => (process.env.SITE_URL || "https://bistroburgergardanne.com").replace(/\/+$/, "");

function db() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const { createClient } = require("@supabase/supabase-js");
  return createClient(url, key, { auth: { persistSession: false } });
}

function isSetupError(error) {
  const text = String((error && (error.code || "")) + " " + (error && error.message ? error.message : ""));
  return /42P01|PGRST20[25]|does not exist|schema cache|Could not find|permission denied/i.test(text);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parisHour(d = new Date()) {
  return Number(new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "numeric", hourCycle: "h23" }).format(d));
}
function parisDay(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
}

// ---------- Réseau ----------
async function get(url, opts) {
  const o = Object.assign({ method: "GET", timeout: 15000 }, opts || {});
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), o.timeout);
  const t0 = Date.now();
  try {
    const r = await fetch(url, {
      method: o.method,
      redirect: "manual",
      signal: ctl.signal,
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml,application/json,text/plain,*/*", "Cache-Control": "no-cache" },
    });
    const ct = r.headers.get("content-type") || "";
    let text = "";
    if (o.method === "GET" && /text|json|xml/i.test(ct)) text = await r.text();
    else { try { await r.body.cancel(); } catch { /* corps déjà vide */ } }
    return { status: r.status, ms: Date.now() - t0, text, location: r.headers.get("location") || "", ct };
  } catch (e) {
    return { status: 0, ms: Date.now() - t0, text: "", location: "", ct: "", error: e && e.name === "AbortError" ? "délai dépassé" : (e && e.message) || "injoignable" };
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Lecture du HTML (sans bibliothèque) ----------
const decode = (s) => String(s || "")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&eacute;/g, "é").replace(/&egrave;/g, "è").replace(/&agrave;/g, "à").replace(/&ocirc;/g, "ô").replace(/&rsquo;/g, "’");

function attr(tag, name) {
  const m = new RegExp("\\b" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')", "i").exec(tag);
  return m ? (m[1] !== undefined ? m[1] : m[2]) : null;
}
function metaContent(html, key, by) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const t of tags) if (String(attr(t, by || "name") || "").toLowerCase() === key) return decode(attr(t, "content") || "");
  return null;
}
function ldTypes(node, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { node.forEach((n) => ldTypes(n, out)); return; }
  if (node["@type"]) [].concat(node["@type"]).forEach((t) => out.add(String(t)));
  if (node["@graph"]) ldTypes(node["@graph"], out);
}

function analysePage(html) {
  const noScripts = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
  const titleM = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const canonTag = (html.match(/<link\b[^>]*>/gi) || []).find((t) => /\bcanonical\b/i.test(attr(t, "rel") || ""));
  const ld = { blocks: 0, invalid: 0, types: new Set() };
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    ld.blocks++;
    try { ldTypes(JSON.parse(m[1]), ld.types); } catch { ld.invalid++; }
  }
  const imgs = noScripts.match(/<img\b[^>]*>/gi) || [];
  const links = new Set();
  (noScripts.match(/<a\b[^>]*>/gi) || []).forEach((t) => {
    const href = attr(t, "href");
    if (href) links.add(href.trim());
  });
  return {
    title: titleM ? decode(titleM[1]).replace(/\s+/g, " ").trim() : "",
    description: metaContent(html, "description"),
    robots: metaContent(html, "robots"),
    canonical: canonTag ? attr(canonTag, "href") : null,
    h1: (noScripts.match(/<h1[\s>]/gi) || []).length,
    ogTitle: metaContent(html, "og:title", "property"),
    ogImage: metaContent(html, "og:image", "property"),
    lang: /<html[^>]*\blang=/i.test(html),
    ld,
    imgs: imgs.length,
    imgsNoAlt: imgs.filter((t) => attr(t, "alt") === null).length,
    links: [...links],
    text: decode(noScripts.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " "),
  };
}

const alnum = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

// ---------- Le contrôle ----------
async function runTechnicalCheck(opts) {
  const o = opts || {};
  const base = origin();
  const t0 = Date.now();
  const findings = [];
  const add = (level, page, msg) => findings.push({ level, page: page || "", msg });
  const pages = [];

  // Plan du site
  const sm = await get(base + "/sitemap.xml");
  let urls = [];
  if (sm.status === 200) urls = [...sm.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((x) => x[1]);
  else add("error", "/sitemap.xml", "Le plan du site ne répond pas (code " + (sm.status || sm.error) + ").");
  if (!urls.length) urls = [base + "/"];
  if (sm.status === 200) {
    const robots = await get(base + "/robots.txt");
    if (robots.status !== 200) add("error", "/robots.txt", "robots.txt ne répond pas (code " + (robots.status || robots.error) + ").");
    else if (!/sitemap:\s*\S*sitemap\.xml/i.test(robots.text)) add("warn", "/robots.txt", "robots.txt n'annonce pas le plan du site.");
  }

  const titles = new Map();
  const linkSources = new Map(); // lien interne -> première page qui le contient
  let home = null;
  for (const url of urls.slice(0, 40)) {
    const path = url.replace(base, "") || "/";
    const r = await get(url);
    const row = { path, status: r.status, ms: r.ms, title: "", ok: true };
    pages.push(row);
    if (r.status === 0) { add("error", path, "Page injoignable (" + r.error + ")."); row.ok = false; continue; }
    if (r.status >= 400) { add("error", path, "La page répond avec l'erreur " + r.status + " alors qu'elle est dans le plan du site."); row.ok = false; continue; }
    if (r.status >= 300) { add("warn", path, "La page est redirigée (code " + r.status + " vers " + (r.location || "?") + ") : le plan du site devrait donner l'adresse finale."); row.ok = false; continue; }
    if (r.ms > 2500) add("warn", path, "Page lente à répondre : " + (r.ms / 1000).toFixed(1) + " s.");
    const a = analysePage(r.text);
    row.title = a.title;
    if (path === "/") home = { r, a };

    if (!a.title) add("error", path, "Pas de titre (balise title).");
    else {
      if (a.title.length < 25 || a.title.length > 68) add("warn", path, "Titre de " + a.title.length + " caractères (idéal : 30 à 65) : « " + a.title.slice(0, 70) + " ».");
      const k = a.title.toLowerCase();
      if (titles.has(k)) add("warn", path, "Même titre que " + titles.get(k) + ".");
      else titles.set(k, path);
    }
    if (!a.description) add("error", path, "Pas de description (meta description).");
    else if (a.description.length < 70 || a.description.length > 170) add("warn", path, "Description de " + a.description.length + " caractères (idéal : 80 à 160).");
    if (a.h1 !== 1) add(a.h1 === 0 ? "error" : "warn", path, a.h1 === 0 ? "Aucun titre principal (H1)." : a.h1 + " titres principaux (H1) : un seul est recommandé.");
    if (a.robots && /noindex/i.test(a.robots)) add("error", path, "La page demande à Google de ne PAS l'indexer (noindex).");
    if (!a.canonical) add("warn", path, "Pas de lien canonique.");
    else {
      let same = true;
      try { const cu = new URL(a.canonical, url); same = cu.host === new URL(base).host; } catch { same = false; }
      if (!same) add("error", path, "Le lien canonique pointe vers un autre site : " + a.canonical);
    }
    if (a.ld.invalid) add("error", path, a.ld.invalid + " bloc(s) de données structurées illisible(s) (JSON invalide).");
    if ((!a.ogTitle || !a.ogImage) && !/^\/(mentions-legales|confidentialite|cgv)/.test(path)) add("warn", path, "Aperçu de partage incomplet (og:title ou og:image manquant).");
    if (!a.lang) add("warn", path, "Langue de la page non indiquée (attribut lang).");
    if (a.imgsNoAlt) add("warn", path, a.imgsNoAlt + " image(s) sans texte alternatif sur " + a.imgs + ".");
    a.links.forEach((h) => {
      let abs = "";
      if (/^\/(?!\/)/.test(h)) abs = base + h;
      else if (h.startsWith(base)) abs = h;
      else return;
      abs = abs.split("#")[0].split("?")[0];
      if (/\/(admin|api|app|seo|media|devis-traiteur\/apercu|devis-traiteur\/d)(\/|$)/.test(abs.replace(base, ""))) return;
      if (/\.(jpg|jpeg|png|webp|svg|gif|css|js|ico|woff2?)$/i.test(abs)) return;
      if (!linkSources.has(abs)) linkSources.set(abs, path);
    });
    await sleep(150);
  }
  if (home && !home.a.ld.types.size) add("warn", "/", "Aucune donnée structurée sur l'accueil.");
  else if (home && ![...home.a.ld.types].some((t) => /Restaurant|FoodEstablishment|LocalBusiness/i.test(t))) add("warn", "/", "Les données structurées de l'accueil ne décrivent pas le restaurant (type Restaurant absent).");

  // Liens internes (ceux du plan du site sont déjà contrôlés plus haut)
  const known = new Set(urls.map((u) => u.split("#")[0].split("?")[0]));
  let linksChecked = 0;
  for (const [link, from] of linkSources) {
    if (known.has(link) || linksChecked >= 80) continue;
    linksChecked++;
    let r = await get(link, { method: "HEAD", timeout: 12000 });
    if (r.status === 0 || r.status === 405 || r.status === 501) r = await get(link, { timeout: 12000 });
    if (r.status === 0 || r.status >= 400) add("error", from, "Lien cassé vers " + link.replace(base, "") + " (code " + (r.status || r.error) + ").");
    await sleep(100);
  }

  // Le plat du jour est-il lisible par les robots ?
  let platInfo = "pas de plat du jour pour aujourd'hui";
  try {
    const pj = await get(base + "/api/plat-du-jour?t=" + Date.now());
    const j = pj.status === 200 ? JSON.parse(pj.text) : null;
    const plat = j && (j.value || j).plat;
    if (plat && plat.title && plat.date === parisDay()) {
      const key = alnum(plat.title).slice(0, 18);
      platInfo = "« " + plat.title.slice(0, 60) + " »";
      if (home && !alnum(home.a.text).includes(key)) add("error", "/", "Le plat du jour (" + plat.title.slice(0, 50) + ") n'apparaît pas dans le code de l'accueil lu par les robots.");
      const llms = await get(base + "/llms.txt");
      if (llms.status !== 200) add("error", "/llms.txt", "llms.txt ne répond pas (code " + (llms.status || llms.error) + ").");
      else if (!alnum(llms.text).includes(key)) add("warn", "/llms.txt", "llms.txt ne mentionne pas encore le plat du jour.");
    } else {
      const llms = await get(base + "/llms.txt");
      if (llms.status !== 200) add("error", "/llms.txt", "llms.txt ne répond pas (code " + (llms.status || llms.error) + ").");
    }
  } catch (e) {
    add("warn", "/api/plat-du-jour", "Impossible de lire le plat du jour public : " + e.message);
  }

  // Santé du serveur
  const hz = await get(base + "/healthz");
  if (hz.status !== 200) add("error", "/healthz", "Le contrôle de santé du serveur ne répond pas (code " + (hz.status || hz.error) + ").");
  else {
    try {
      const h = JSON.parse(hz.text);
      if (h.lastDataError) add("warn", "/healthz", "Les données du site n'ont pas pu être relues : " + String(h.lastDataError).slice(0, 120));
      if (h.mediaRelay && h.mediaRelay.enabled === false) add("warn", "/healthz", "Le relais de photos est coupé : les photos repassent par Supabase (quota de transfert).");
    } catch { /* réponse non JSON : sans importance */ }
  }

  // Vitesse mobile (une fois par semaine, gratuit ; clé facultative PAGESPEED_API_KEY)
  let speed = null;
  if (o.force || Date.now() - state.lastPageSpeedAt > 6 * DAY) {
    speed = await pageSpeed();
    // Réussi : prochain relevé dans 6 jours ; refusé par Google (limite gratuite) : nouvel essai demain.
    state.lastPageSpeedAt = speed && speed.score != null ? Date.now() : Date.now() - 5 * DAY;
    if (speed && speed.score != null && speed.score < 70) add("warn", "/", "Vitesse mobile de l'accueil : " + speed.score + "/100 (PageSpeed).");
  }

  const errors = findings.filter((f) => f.level === "error").length;
  const warns = findings.filter((f) => f.level === "warn").length;
  const score = Math.max(0, 100 - errors * 15 - warns * 3);
  const status = errors ? "error" : warns ? "warn" : "ok";
  const goodPages = pages.filter((p) => p.ok).length;
  const summary = pages.length + " pages contrôlées, " + errors + " problème" + (errors > 1 ? "s" : "") + ", " + warns + " point" + (warns > 1 ? "s" : "") + " à améliorer.";
  return {
    kind: "technique",
    status,
    score,
    summary,
    details: { findings, pages, linksChecked, platInfo, speed, durationMs: Date.now() - t0, goodPages, pagesTotal: pages.length },
  };
}

async function pageSpeed() {
  const key = process.env.PAGESPEED_API_KEY;
  const url = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=" + encodeURIComponent(origin() + "/") + "&strategy=mobile&category=performance" + (key ? "&key=" + encodeURIComponent(key) : "");
  const r = await get(url, { timeout: 80000 });
  if (r.status !== 200) return { error: r.status === 429 ? "limite gratuite de Google atteinte (nouvel essai demain ; une clé gratuite PAGESPEED_API_KEY règle ça)" : "indisponible (" + (r.status || r.error) + ")", at: new Date().toISOString() };
  try {
    const lh = JSON.parse(r.text).lighthouseResult;
    const au = lh.audits || {};
    return {
      score: Math.round(lh.categories.performance.score * 100),
      lcp: au["largest-contentful-paint"] && au["largest-contentful-paint"].displayValue,
      cls: au["cumulative-layout-shift"] && au["cumulative-layout-shift"].displayValue,
      tbt: au["total-blocking-time"] && au["total-blocking-time"].displayValue,
      at: new Date().toISOString(),
    };
  } catch (e) {
    return { error: "réponse illisible", at: new Date().toISOString() };
  }
}

// ---------- Mémoire et base ----------
async function saveRun(run) {
  const row = Object.assign({ created_at: new Date().toISOString() }, run);
  state.memory.unshift(row);
  state.memory.length = Math.min(state.memory.length, 30);
  const supabase = db();
  if (!supabase) return;
  const { error } = await supabase.from(TABLE).insert({ kind: row.kind, status: row.status, score: row.score, summary: row.summary, details: row.details });
  if (error) {
    if (isSetupError(error)) state.setupRequired = true;
    else state.lastError = error.message;
  } else state.setupRequired = false;
}

async function readRuns(limit) {
  const supabase = db();
  let rows = [];
  if (supabase) {
    const { data, error } = await supabase.from(TABLE).select("*").eq("kind", "technique").order("created_at", { ascending: false }).limit(limit || 20);
    if (error) { if (isSetupError(error)) state.setupRequired = true; }
    else { rows = data || []; state.setupRequired = false; }
  }
  if (!rows.length) rows = state.memory.slice(0, limit || 20);
  return rows;
}

function summaryOf(r) {
  return { created_at: r.created_at, status: r.status, score: r.score, summary: r.summary };
}

async function alertIfNeeded(run, previous) {
  const errs = (run.details.findings || []).filter((f) => f.level === "error").map((f) => f.page + "|" + f.msg);
  if (!errs.length) return;
  const before = new Set(((previous && previous.details && previous.details.findings) || []).filter((f) => f.level === "error").map((f) => f.page + "|" + f.msg));
  const fresh = (run.details.findings || []).filter((f) => f.level === "error" && !before.has(f.page + "|" + f.msg));
  if (!fresh.length) return; // déjà signalé hier : pas de nouvel e-mail
  const supabase = db();
  if (!supabase) return;
  const { notifyAdmins } = require("../api/_lib/notify");
  const lines = fresh.map((f) => "• " + (f.page || "site") + " : " + f.msg);
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const subject = "SEO : " + fresh.length + " problème" + (fresh.length > 1 ? "s" : "") + " détecté" + (fresh.length > 1 ? "s" : "") + " sur le site";
  const text = "Le contrôle automatique du site a trouvé :\n\n" + lines.join("\n") + "\n\nDétails : " + origin() + "/admin/ > SEO automatique";
  const html = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222"><p>Le contrôle automatique du site a trouvé :</p><ul>' +
    fresh.map((f) => "<li><strong>" + esc(f.page || "site") + "</strong> : " + esc(f.msg) + "</li>").join("") +
    '</ul><p><a href="' + origin() + '/admin/">Ouvrir l\'admin &gt; SEO automatique</a></p></div>';
  try {
    await notifyAdmins(supabase, process.env.ALERT_EMAIL || "brasserie.zone.avon@gmail.com", subject, { Résumé: text }, { subject, html, text });
  } catch { /* l'alerte est un plus : jamais bloquante */ }
}

async function runNow(opts) {
  if (state.running) return { already: true };
  state.running = true;
  state.startedAt = Date.now();
  try {
    const previous = (await readRuns(1))[0];
    const run = await runTechnicalCheck(opts);
    await saveRun(run);
    await alertIfNeeded(run, previous);
    state.lastError = "";
    return { run };
  } catch (e) {
    state.lastError = e && e.message ? e.message : String(e);
    console.warn("[seoAuto] échec du contrôle : " + state.lastError);
    return { error: state.lastError };
  } finally {
    state.running = false;
  }
}

async function lastRunTime() {
  if (state.memory[0]) return new Date(state.memory[0].created_at).getTime();
  const r = (await readRuns(1))[0];
  return r ? new Date(r.created_at).getTime() : 0;
}

async function tick() {
  try {
    if (state.running) return;
    const last = await lastRunTime();
    const age = Date.now() - last;
    // Un contrôle par jour calendaire (heure de Paris), à partir de 4 h : il ne dérive pas dans la journée.
    const due = !last || age > 36 * 3600 * 1000 || (parisDay(new Date(last)) !== parisDay() && parisHour() >= 4);
    if (due) await runNow();
  } catch (e) {
    console.warn("[seoAuto] " + (e && e.message));
  }
  // Phase 2 : un brouillon d'article par semaine (lib/seoArticles.js), jamais publié sans validation.
  try { await require("./seoArticles").maybeWeekly(); } catch (e) { console.warn("[seoAuto] brouillon : " + (e && e.message)); }
  // Phases 3 et 4 : position sur Google et test des IA, une fois par semaine (lib/seoVisibility.js).
  try { await require("./seoVisibility").maybeWeekly(); } catch (e) { console.warn("[seoAuto] visibilité : " + (e && e.message)); }
}

function start() {
  if (String(process.env.SEO_AUTO || "").toLowerCase() === "off") return;
  setTimeout(tick, 3 * 60 * 1000).unref();
  setInterval(tick, 30 * 60 * 1000).unref();
}

function getState() {
  return { running: state.running, startedAt: state.startedAt, setupRequired: state.setupRequired, lastError: state.lastError, pagespeedKey: !!process.env.PAGESPEED_API_KEY, disabled: String(process.env.SEO_AUTO || "").toLowerCase() === "off" };
}

module.exports = { start, runNow, readRuns, getState, summaryOf, runTechnicalCheck, db, parisDay, parisHour };
