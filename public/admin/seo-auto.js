"use strict";
// Rubrique admin « SEO automatique » (ajoutée le 21/12/2026) : résultats du contrôle technique quotidien du site.
// Phase 1 : relevé seulement (rien n'est modifié sur le site). Les phases suivantes (brouillons d'articles, suivi Google,
// visibilité IA, ajustements) s'ajouteront ici ; la liste « À venir » les annonce.
(() => {
  const API_URL = "/api/admin/seo-auto";
  const container = document.getElementById("seoauto-view");
  if (!container) return;
  let state = { screen: "loading", data: null, error: "", busy: false };
  let poll = null;

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmtWhen = (iso) => { try { return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)); } catch { return iso; } };
  const ago = (iso) => {
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 2) return "à l'instant";
    if (m < 60) return "il y a " + m + " min";
    const h = Math.round(m / 60);
    if (h < 48) return "il y a " + h + " h";
    return "il y a " + Math.round(h / 24) + " jours";
  };
  const STATUS = { ok: ["Tout est bon", "is-ok"], warn: ["À améliorer", "is-warn"], error: ["Problème à corriger", "is-error"] };

  async function api(method, body) {
    const headers = await window.adminAuth.authHeader();
    const res = await fetch(API_URL, { method, headers: Object.assign(body ? { "Content-Type": "application/json" } : {}, headers), body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 202) throw new Error(json.error || "Échec de la demande.");
    return json;
  }

  async function load() {
    try {
      state.data = await api("GET");
      state.screen = "ready";
    } catch (err) { state.screen = "error"; state.error = err.message; }
    render();
    schedulePoll();
  }

  function schedulePoll() {
    clearTimeout(poll);
    if (container.hidden) return;
    if (state.data && state.data.engine && state.data.engine.running) poll = setTimeout(load, 3000);
  }

  async function runNow() {
    state.busy = true; render();
    try { await api("POST", { action: "run" }); } catch (err) { alert(err.message); }
    state.busy = false;
    await load();
  }

  const PLANNED = [
    ["Brouillons d'articles chaque semaine", "Un sujet local par semaine, rédigé avec vos vraies données, à valider d'un clic."],
    ["Position sur Google et Search Console", "Classement sur « restaurant Gardanne », clics et impressions."],
    ["Visibilité dans les IA", "Test hebdomadaire : les IA citent-elles le restaurant ? Propositions pour l'améliorer."],
    ["Ajustements automatiques proposés", "Titres, descriptions, FAQ, maillage : proposés en brouillon, appliqués par vous."],
  ];

  function findingsHtml(list) {
    const errs = list.filter((f) => f.level === "error");
    const warns = list.filter((f) => f.level === "warn");
    if (!errs.length && !warns.length) return '<p class="sa-good">Aucun problème détecté sur les pages contrôlées.</p>';
    const item = (f) => '<li class="sa-f sa-f-' + f.level + '"><span class="sa-page">' + esc(f.page || "site") + "</span><span>" + esc(f.msg) + "</span></li>";
    return (errs.length ? '<h3 class="sa-h">À corriger (' + errs.length + ')</h3><ul class="sa-list">' + errs.map(item).join("") + "</ul>" : "") +
      (warns.length ? '<h3 class="sa-h">À améliorer (' + warns.length + ')</h3><ul class="sa-list">' + warns.map(item).join("") + "</ul>" : "");
  }

  function render() {
    if (state.screen === "loading") { container.innerHTML = '<h1>SEO automatique</h1><p class="dashboard-note">Chargement…</p>'; return; }
    if (state.screen === "error") {
      container.innerHTML = '<button type="button" class="back-btn" id="sa-back">‹ Retour</button><h1>SEO automatique</h1><p class="form-message is-error">' + esc(state.error) + '</p><button type="button" class="primary-btn" id="sa-retry">Réessayer</button>';
      document.getElementById("sa-back").addEventListener("click", () => window.adminShowDashboard());
      document.getElementById("sa-retry").addEventListener("click", load);
      return;
    }
    const d = state.data || {};
    const eng = d.engine || {};
    const run = d.latest;
    const det = (run && run.details) || {};
    const st = run ? STATUS[run.status] || STATUS.warn : null;
    let html = '<button type="button" class="back-btn" id="sa-back">‹ Retour</button><h1>SEO automatique</h1>' +
      '<p class="dashboard-note sa-lead">Le site se contrôle tout seul chaque nuit, comme le ferait un robot de Google. Cette page montre ce qu\'il a trouvé. <strong>Rien n\'est modifié sur le site</strong> sans votre accord.</p>';
    if (eng.disabled) html += '<p class="form-message is-error">Le contrôle automatique est désactivé (variable SEO_AUTO=off dans Hostinger).</p>';
    if (eng.setupRequired) html += '<div class="sa-setup"><strong>Historique non conservé.</strong> Pour garder les résultats même après un redémarrage du serveur, il faut exécuter une fois le script <code>scripts/seo-auto.sql</code> dans Supabase (SQL Editor). Le contrôle fonctionne déjà sans.</div>';

    html += '<section class="px-block sa-card"><div class="sa-top">';
    if (run) {
      html += '<div class="sa-score ' + st[1] + '"><b>' + esc(run.score == null ? "–" : run.score) + '</b><span>/100</span></div>' +
        '<div class="sa-top-text"><div class="sa-status ' + st[1] + '">' + esc(st[0]) + "</div>" +
        "<p>" + esc(run.summary || "") + "</p>" +
        '<p class="sa-meta">Dernier contrôle : ' + esc(fmtWhen(run.created_at)) + " (" + esc(ago(run.created_at)) + ")" + (det.durationMs ? " · durée " + Math.round(det.durationMs / 1000) + " s" : "") + "</p></div>";
    } else {
      html += '<div class="sa-top-text"><div class="sa-status">Aucun contrôle pour l\'instant</div><p>Le premier se fait tout seul dans les minutes qui suivent le démarrage du serveur, ou lancez-le maintenant.</p></div>';
    }
    html += '<div class="sa-top-btn"><button type="button" class="primary-btn" id="sa-run"' + (eng.running || state.busy ? " disabled" : "") + ">" +
      (eng.running ? "Contrôle en cours…" : "Lancer un contrôle maintenant") + "</button><p class=\"sa-meta\">Contrôle automatique chaque nuit, vers 4 h.</p></div></div></section>";

    if (run) {
      html += '<section class="px-block sa-card"><h2>Ce qui a été trouvé</h2>' + findingsHtml(det.findings || []);
      if (det.platInfo) html += '<p class="sa-meta">Plat du jour lu par les robots : ' + esc(det.platInfo) + ".</p>";
      html += "</section>";
      if (det.speed) {
        html += '<section class="px-block sa-card"><h2>Vitesse sur mobile</h2>' + (det.speed.score != null
          ? '<p class="sa-speed"><b>' + esc(det.speed.score) + "</b>/100 · affichage du plus gros élément " + esc(det.speed.lcp || "–") + " · stabilité " + esc(det.speed.cls || "–") + '</p><p class="sa-meta">Relevé PageSpeed de Google du ' + esc(fmtWhen(det.speed.at)) + ".</p>"
          : '<p class="sa-meta">Relevé impossible : ' + esc(det.speed.error || "indisponible") + ".</p>") + "</section>";
      }
      if ((det.pages || []).length) {
        html += '<details class="px-block px-fold sa-card"><summary>Détail des ' + det.pages.length + " pages contrôlées</summary><div class=\"sa-table-wrap\"><table class=\"sa-table\"><thead><tr><th>Page</th><th>Code</th><th>Temps</th><th>Titre</th></tr></thead><tbody>" +
          det.pages.map((p) => "<tr><td>" + esc(p.path) + '</td><td class="' + (p.status === 200 ? "ok" : "bad") + '">' + esc(p.status || "–") + "</td><td>" + esc(p.ms) + " ms</td><td>" + esc(p.title) + "</td></tr>").join("") +
          "</tbody></table></div></details>";
      }
    }
    const hist = (d.history || []).slice(0, 14);
    if (hist.length > 1) {
      html += '<details class="px-block px-fold sa-card"><summary>Historique des contrôles</summary><ul class="sa-hist">' +
        hist.map((h) => '<li><span>' + esc(fmtWhen(h.created_at)) + '</span><span class="sa-pill ' + (STATUS[h.status] || STATUS.warn)[1] + '">' + esc(h.score == null ? "–" : h.score) + "/100</span><span>" + esc(h.summary || "") + "</span></li>").join("") + "</ul></details>";
    }
    html += '<section class="px-block sa-card"><h2>À venir</h2><p class="sa-meta">Ces étapes ne sont pas encore actives ; elles seront ajoutées une par une.</p><ul class="sa-planned">' +
      PLANNED.map((p) => "<li><strong>" + esc(p[0]) + "</strong><span>" + esc(p[1]) + "</span></li>").join("") + "</ul></section>";
    container.innerHTML = html;
    document.getElementById("sa-back").addEventListener("click", () => window.adminShowDashboard());
    const btn = document.getElementById("sa-run");
    if (btn) btn.addEventListener("click", runNow);
  }

  window.SeoAutoEditor = {
    async open() {
      state = { screen: "loading", data: null, error: "", busy: false };
      render();
      await load();
    },
  };
})();
