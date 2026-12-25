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
    const d = state.data;
    if (d && ((d.engine && d.engine.running) || (d.articles && d.articles.drafting) || (d.visibility && d.visibility.running))) poll = setTimeout(load, 3000);
  }

  async function runNow() {
    state.busy = true; render();
    try { await api("POST", { action: "run" }); } catch (err) { alert(err.message); }
    state.busy = false;
    await load();
  }

  const PLANNED = [
    ["Search Console (clics et impressions réels)", "Demande un compte de service Google à créer par vous ; facultatif, les positions sont déjà suivies."],
  ];

  function findingsHtml(list) {
    const errs = list.filter((f) => f.level === "error");
    const warns = list.filter((f) => f.level === "warn");
    if (!errs.length && !warns.length) return '<p class="sa-good">Aucun problème détecté sur les pages contrôlées.</p>';
    const item = (f) => '<li class="sa-f sa-f-' + f.level + '"><span class="sa-page">' + esc(f.page || "site") + "</span><span>" + esc(f.msg) + "</span></li>";
    return (errs.length ? '<h3 class="sa-h">À corriger (' + errs.length + ')</h3><ul class="sa-list">' + errs.map(item).join("") + "</ul>" : "") +
      (warns.length ? '<h3 class="sa-h">À améliorer (' + warns.length + ')</h3><ul class="sa-list">' + warns.map(item).join("") + "</ul>" : "");
  }

  const REASONS = { no_key: "Aucune clé Gemini n'est installée.", quota: "Le quota gratuit de Gemini est atteint (il se remet à zéro chaque matin vers 9 h)." };

  function checksHtml(list) {
    const errs = list.filter((c) => c.level === "error"), warns = list.filter((c) => c.level === "warn");
    if (!errs.length && !warns.length) return '<p class="sa-good">Tous les contrôles sont passés.</p>';
    const li = (c) => '<li class="sa-f sa-f-' + c.level + '"><span>' + esc(c.msg) + "</span></li>";
    return '<ul class="sa-list">' + errs.map(li).join("") + warns.map(li).join("") + "</ul>";
  }

  function field(label, key, value, tag, rows) {
    return '<label class="sa-fld"><span>' + esc(label) + "</span>" + (tag === "textarea"
      ? '<textarea data-f="' + key + '" rows="' + (rows || 3) + '">' + esc(value) + "</textarea>"
      : '<input type="text" data-f="' + key + '" value="' + esc(value) + '">') + "</label>";
  }

  function draftCard(x, images) {
    const det = x.details || {}, p = det.post || {}, checks = det.checks || [];
    const errs = checks.filter((c) => c.level === "error").length;
    const words = String(p.body || "").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
    return '<article class="sa-draft" data-id="' + esc(x.id) + '">' +
      '<div class="sa-draft-head"><span class="sa-tag">' + esc(p.category || "") + "</span><span class=\"sa-meta\">Mot-clé : " + esc(p.keyword) + " · " + words + " mots · préparé le " + esc(fmtWhen(x.created_at)) + (det.auto ? " (automatique)" : "") + (det.edited ? " · retouché" : "") + "</span></div>" +
      "<h3>" + esc(p.title) + "</h3>" +
      '<div class="sa-serp"><div class="sa-serp-t">' + esc(p.seoTitle) + '</div><div class="sa-serp-u">bistroburgergardanne.com › blog</div><div class="sa-serp-d">' + esc(p.seoDesc) + "</div></div>" +
      '<h4 class="sa-h">Contrôles anti-invention et originalité</h4>' + (det.originality ? '<p class="sa-meta">Originalité : ' + (det.originality.webChecked ? (det.originality.competitorsRead ? "comparé à " + det.originality.competitorsRead + " article(s) concurrent(s) : jusqu'à " + esc(det.originality.competitorPct) + " % de passages communs" + (det.originality.competitorPct && det.originality.competitorHost ? " (" + esc(det.originality.competitorHost) + ")" : "") + " · " : "") + det.originality.webChecked + " phrases cherchées sur Google, " + (det.originality.webHits ? det.originality.webHits + " copie(s) trouvée(s)" : "aucune copie trouvée") : "recherche web non faite") + " · ressemblance maximale avec vos articles : " + esc(det.originality.similarPct) + " %" + (det.originality.similarPct && det.originality.similarTitle ? " (« " + esc(det.originality.similarTitle) + " »)" : "") + ".</p>" : "") + checksHtml(checks) +
      '<details class="sa-more" open><summary>Lire l\'article</summary>' + (p.img ? '<img class="sa-thumb" src="/' + esc(p.img) + '" alt="">' : "") + '<div class="sa-article">' + (p.body || "") + "</div></details>" +
      '<details class="sa-more"><summary>Modifier le texte</summary><div class="sa-edit">' +
      field("Titre de l'article", "title", p.title) + field("Titre Google (60 caractères max.)", "seoTitle", p.seoTitle) +
      field("Description Google", "seoDesc", p.seoDesc, "textarea", 2) + field("Résumé (page du blog)", "excerpt", p.excerpt, "textarea", 2) +
      field("Mot-clé", "keyword", p.keyword) + field("Description de l'image", "imgAlt", p.imgAlt) +
      '<label class="sa-fld"><span>Image</span><select data-f="img">' + (images || []).map((i) => '<option value="' + esc(i[0]) + '"' + (i[0] === p.img ? " selected" : "") + ">" + esc(i[1]) + "</option>").join("") + "</select></label>" +
      field("Texte (HTML : p, h2, h3, ul, li, strong, a)", "body", p.body, "textarea", 14) +
      '<button type="button" class="secondary-btn" data-act="save" data-id="' + esc(x.id) + '">Enregistrer les modifications et revérifier</button></div></details>' +
      '<div class="sa-actions"><button type="button" class="primary-btn" data-act="publish" data-id="' + esc(x.id) + '"' + (errs ? " disabled" : "") + ">Valider et publier sur le site</button>" +
      '<button type="button" class="secondary-btn" data-act="reject" data-id="' + esc(x.id) + '">Rejeter ce brouillon</button>' +
      (errs ? '<span class="sa-meta">Corrigez les problèmes en rouge (ou rejetez) pour pouvoir publier.</span>' : "") + "</div></article>";
  }

  function draftsSection(d) {
    const art = d.articles || {}, drafts = d.drafts || [];
    const pending = drafts.filter((x) => x.status === "a_valider");
    const done = drafts.filter((x) => x.status !== "a_valider").slice(0, 6);
    let h = '<section class="px-block sa-card"><h2>Brouillons d\'articles</h2><p class="sa-meta">Chaque semaine, le système prépare un article sur un sujet local à partir de ce qui est en ligne sur le site (carte, offres, horaires). <strong>Rien n\'est publié sans votre clic.</strong></p>';
    if (!art.geminiKey) h += '<p class="form-message is-error">Aucune clé Gemini n\'est installée : impossible de rédiger.</p>';
    if (art.drafting) h += '<p class="sa-busy">Rédaction en cours… (1 à 2 minutes, la page se met à jour toute seule)</p>';
    else if (art.lastError) h += '<p class="form-message is-error">Dernier essai : ' + esc(REASONS[art.lastErrorCode] || art.lastError) + "</p>";
    h += '<div class="sa-gen"><input type="text" id="sa-topic" maxlength="120" placeholder="Sujet (facultatif), ex. : brunch à Gardanne" autocomplete="off"><button type="button" class="primary-btn" id="sa-draft"' + (art.drafting || !art.geminiKey ? " disabled" : "") + ">Rédiger un brouillon maintenant</button></div>";
    h += pending.length ? pending.map((x) => draftCard(x, art.images)).join("") : '<p class="sa-meta">Aucun brouillon en attente.</p>';
    if (done.length) {
      h += '<details class="sa-more"><summary>Derniers articles traités</summary><ul class="sa-hist">' + done.map((x) => {
        const det = x.details || {}, p = det.post || {};
        return "<li><span>" + esc(fmtWhen(x.created_at)) + '</span><span class="sa-pill ' + (x.status === "publie" ? "" : "is-warn") + '">' + (x.status === "publie" ? "Publié" : "Rejeté") + "</span><span>" +
          (x.status === "publie" && det.url ? '<a href="' + esc(det.url) + '" target="_blank" rel="noopener">' + esc(p.title) + "</a>" : esc(p.title)) + "</span></li>";
      }).join("") + "</ul></details>";
    }
    return h + "</section>";
  }

  async function post(body) {
    const headers = await window.adminAuth.authHeader();
    const res = await fetch(API_URL, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, headers), body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 202) throw new Error(json.error || "Échec de la demande.");
    return json;
  }

  const SHORT = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
  function visibilityHtml(v) {
    if (!v) return "";
    let h = "";
    const pos = v.positions;
    h += '<section class="px-block sa-card"><h2>Position sur Google</h2>';
    if (!pos || !pos.details || !(pos.details.rows || []).length) {
      h += '<p class="sa-meta">' + esc(pos && pos.summary ? pos.summary : "Pas encore de mesure : elle se fait toute seule une fois par semaine.") + "</p>";
    } else {
      const prev = {}; ((pos.details.previous && pos.details.previous.rows) || []).forEach((r) => { prev[r.q] = r.pos; });
      h += '<p class="sa-meta">Mesuré le ' + esc(fmtWhen(pos.created_at)) + " · " + esc(pos.summary) + ". Recherche faite depuis Gardanne.</p>" +
        '<div class="sa-table-wrap"><table class="sa-table"><thead><tr><th>Recherche</th><th>Position</th><th>Évolution</th><th>Carte Google</th></tr></thead><tbody>' +
        pos.details.rows.map((r) => {
          const p0 = prev[r.q]; let evo = "–";
          if (r.q in prev) { if (r.pos && p0) evo = r.pos < p0 ? "▲ +" + (p0 - r.pos) : r.pos > p0 ? "▼ −" + (r.pos - p0) : "="; else if (r.pos && !p0) evo = "▲ entré"; else if (!r.pos && p0) evo = "▼ sorti"; }
          return "<tr><td>" + esc(r.q) + '</td><td class="' + (r.pos && r.pos <= 3 ? "ok" : r.pos && r.pos <= 10 ? "" : "bad") + '">' + (r.pos ? esc(r.pos) : "hors des 20") + "</td><td>" + esc(evo) + "</td><td>" + (r.local ? "n° " + esc(r.local) : r.localCount ? "absent" : "–") + "</td></tr>";
        }).join("") + "</tbody></table></div>";
    }
    h += "</section>";
    const ia = v.ia;
    h += '<section class="px-block sa-card"><h2>Visibilité dans les IA</h2>';
    if (!ia) h += '<p class="sa-meta">Pas encore de test : il se fait tout seul une fois par semaine.</p>';
    else {
      h += '<p class="sa-meta">Testé le ' + esc(fmtWhen(ia.created_at)) + " · " + esc(ia.summary || "") + ". Ce test montre ce que Gemini répond sans faire de recherche : c'est un indicateur de notoriété, pas un classement.</p>";
      const ans = (ia.details && ia.details.answers) || [];
      if (ans.length) h += '<ul class="sa-hist">' + ans.map((a) => "<li><span>" + (a.mentioned ? "✅ cité" : "❌ non cité") + "</span><span><strong>" + esc(a.q) + "</strong><br>" + esc(SHORT(a.answer, 260)) + "</span></li>").join("") + "</ul>";
    }
    h += "</section>";
    const pr = v.proposals || [];
    h += '<section class="px-block sa-card"><h2>Ajustements proposés</h2><p class="sa-meta">Rien n\'est appliqué seul. Un article proposé est d\'abord rédigé en brouillon, que vous relisez avant publication.</p>';
    h += pr.length ? '<ul class="sa-hist">' + pr.map((x) => "<li><span>" + (x.level === "warn" ? "⚠️" : x.level === "idea" ? "💡" : "ℹ️") + "</span><span>" + esc(x.text) + (x.topic ? ' <button type="button" class="secondary-btn" data-vtopic="' + esc(x.topic) + '">Rédiger un brouillon</button>' : "") + "</span></li>").join("") + "</ul>" : '<p class="sa-meta">Aucun ajustement à proposer pour le moment.</p>';
    h += '<div class="sa-actions"><button type="button" class="secondary-btn" id="sa-vis-run"' + (v.running ? " disabled" : "") + ">" + (v.running ? "Mesure en cours…" : "Mesurer maintenant (positions et IA)") + "</button></div></section>";
    return h;
  }

  function bindDrafts() {
    const vb = document.getElementById("sa-vis-run");
    if (vb) vb.addEventListener("click", async () => { vb.disabled = true; try { await post({ action: "visibility" }); } catch (err) { alert(err.message); } await load(); });
    container.querySelectorAll("[data-vtopic]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      try { await post({ action: "draft", topic: b.dataset.vtopic }); } catch (err) { alert(err.message); }
      await load();
    }));
    const gen = document.getElementById("sa-draft");
    if (gen) gen.addEventListener("click", async () => {
      gen.disabled = true;
      try { await post({ action: "draft", topic: (document.getElementById("sa-topic").value || "").trim() }); } catch (err) { alert(err.message); }
      await load();
    });
    container.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", async () => {
      const id = Number(b.dataset.id), act = b.dataset.act, card = b.closest(".sa-draft");
      try {
        if (act === "publish") {
          if (!confirm("Publier cet article sur le site maintenant ?")) return;
          b.disabled = true; b.textContent = "Publication…";
          const out = await post({ action: "draft_publish", id });
          alert("Article publié : " + out.url);
        } else if (act === "reject") {
          if (!confirm("Rejeter ce brouillon ? Il ne sera pas publié.")) return;
          b.disabled = true;
          await post({ action: "draft_reject", id });
        } else if (act === "save") {
          b.disabled = true; b.textContent = "Enregistrement…";
          const fields = {};
          card.querySelectorAll("[data-f]").forEach((el) => { fields[el.dataset.f] = el.value; });
          await post({ action: "draft_save", id, fields });
        }
      } catch (err) { alert(err.message); b.disabled = false; }
      await load();
    }));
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

    html += draftsSection(d);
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
    html += visibilityHtml(d.visibility);
    html += '<section class="px-block sa-card"><h2>À venir</h2><p class="sa-meta">Ces étapes ne sont pas encore actives ; elles seront ajoutées une par une.</p><ul class="sa-planned">' +
      PLANNED.map((p) => "<li><strong>" + esc(p[0]) + "</strong><span>" + esc(p[1]) + "</span></li>").join("") + "</ul></section>";
    container.innerHTML = html;
    document.getElementById("sa-back").addEventListener("click", () => window.adminShowDashboard());
    const btn = document.getElementById("sa-run");
    if (btn) btn.addEventListener("click", runNow);
    bindDrafts();
  }

  window.SeoAutoEditor = {
    async open() {
      state = { screen: "loading", data: null, error: "", busy: false };
      render();
      await load();
    },
  };
})();
