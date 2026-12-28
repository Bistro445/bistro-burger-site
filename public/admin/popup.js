"use strict";
(() => {
  const API_URL = "/api/admin/content";
  const container = document.getElementById("popup-view");

  let state = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[c]);
  }

  // Destinations proposées pour le bouton. « autre » = adresse saisie à la main (page externe, article du blog…).
  const PAGES = [
    ["/devis-traiteur", "Devis traiteur (faire un devis en ligne)"],
    ["/traiteur", "Présentation du service traiteur"],
    ["/#reservation", "Réserver une table"],
    ["/#plat-du-jour", "Plat du jour"],
    ["/#carte", "La carte"],
    ["/#offres", "Offres du moment"],
    ["/blog/index.html", "Blog"],
    ["/venir-chez-nous", "Venir chez nous"],
    ["/#contact", "Contact"],
  ];

  // Renvoie l'adresse prête à enregistrer, ou null si elle n'est pas valable.
  function cleanLink(raw) {
    let s = String(raw || "").trim();
    if (!s || /\s/.test(s)) return null;
    if (/^\/(?![\/\\])/.test(s)) return s;
    if (!/^https?:\/\//i.test(s)) {
      if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) || s.includes("@")) return null;
      s = "https://" + s;
    }
    try {
      const u = new URL(s);
      return u.hostname.includes(".") ? u.href : null;
    } catch {
      return null;
    }
  }

  function todayParis() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  }

  function statusText(d) {
    if (d.active !== true) return "Actuellement : pop-up non affiché sur le site.";
    if (d.until && todayParis() > d.until) return "Actuellement : date de fin dépassée, le pop-up n'est plus affiché.";
    return "Actuellement : pop-up affiché sur la page d'accueil" + (d.until ? " jusqu'au " + d.until.split("-").reverse().join("/") + " inclus." : ", sans date de fin.");
  }

  async function apiGet() {
    const headers = await window.adminAuth.authHeader();
    const res = await fetch(API_URL + "?key=promo_popup", { headers });
    if (!res.ok) throw new Error("Échec du chargement.");
    const json = await res.json();
    return (
      json.value || {
        badge: "Offre du moment",
        title: "Le menu enfant offert",
        description: "Le mardi soir et le mercredi midi, le menu enfant est offert pour tout menu adulte acheté. Réservez votre table pour en profiter.",
        button_label: "Réserver",
        link: "/#reservation",
        until: "",
        active: false,
      }
    );
  }

  async function apiSave(data) {
    const headers = await window.adminAuth.authHeader();
    const res = await fetch(API_URL, {
      method: "PUT",
      headers: Object.assign({ "Content-Type": "application/json" }, headers),
      body: JSON.stringify({ key: "promo_popup", value: data }),
    });
    if (!res.ok) throw new Error("Échec de l'enregistrement.");
    const json = await res.json();
    if (json.deployTriggered === false) {
      throw new Error(
        "Enregistré, mais la republication du site a échoué. Contactez la personne qui gère le site."
      );
    }
  }

  function render() {
    if (state.screen === "loading") {
      container.innerHTML = '<div class="editor-loading">Chargement…</div>';
      return;
    }
    if (state.screen === "error") {
      container.innerHTML =
        '<button type="button" class="back-btn" id="pop-back-menu-error">‹ Retour</button>' +
        '<div class="login-error">' + esc(state.error) + "</div>";
      document.getElementById("pop-back-menu-error").addEventListener("click", () => window.adminShowDashboard());
      return;
    }

    const d = state.data;
    const link = d.link || "";
    const known = PAGES.some((p) => p[0] === link);
    const other = state.linkOther || (link && !known);
    const linkOptions =
      '<option value="">Aucun lien (pas de bouton)</option>' +
      PAGES.map((p) => '<option value="' + esc(p[0]) + '"' + (!other && p[0] === link ? " selected" : "") + ">" + esc(p[1]) + "</option>").join("") +
      '<option value="autre"' + (other ? " selected" : "") + ">Autre adresse (page externe, article du blog…)</option>";

    container.innerHTML =
      '<button type="button" class="back-btn" id="pop-back-menu">‹ Retour</button>' +
      "<h1>Pop-up promo</h1>" +
      '<p class="dashboard-note">La fenêtre qui s\'affiche sur la page d\'accueil quelques secondes après l\'arrivée d\'un visiteur, une fois par visite. Les offres de la rubrique « Offres » continuent de s\'afficher ensuite.</p>' +
      '<p class="dashboard-note"><strong>' + esc(state.savedStatus) + "</strong></p>" +
      '<form id="pop-form" autocomplete="off">' +
      '<label style="display:flex; align-items:center; gap:10px; margin:0 0 18px; cursor:pointer;"><input type="checkbox" id="pop-active" style="width:20px; height:20px; flex:none;"' + (d.active === true ? " checked" : "") + "> Afficher ce pop-up sur le site</label>" +
      '<label class="field-label" for="pop-badge">Étiquette</label>' +
      '<input class="field" id="pop-badge" required placeholder="Offre du moment" value="' + esc(d.badge) + '">' +
      '<label class="field-label" for="pop-title">Titre</label>' +
      '<input class="field" id="pop-title" required placeholder="Le menu enfant offert" value="' + esc(d.title) + '">' +
      '<label class="field-label" for="pop-desc">Description</label>' +
      '<textarea class="field" id="pop-desc" rows="4" required>' + esc(d.description) + "</textarea>" +
      '<label class="field-label" for="pop-link">Le bouton mène vers</label>' +
      '<select class="field" id="pop-link">' + linkOptions + "</select>" +
      '<div id="pop-url-wrap"' + (other ? "" : " hidden") + ">" +
      '<label class="field-label" for="pop-url">Adresse de la page</label>' +
      '<input class="field" id="pop-url" inputmode="url" autocomplete="off" placeholder="https://www.exemple.fr/page" value="' + esc(other ? link : "") + '">' +
      "</div>" +
      '<div id="pop-btn-wrap"' + (link || other ? "" : " hidden") + ">" +
      '<label class="field-label" for="pop-btn">Texte du bouton</label>' +
      '<input class="field" id="pop-btn" maxlength="40" autocomplete="off" placeholder="Faire mon devis" value="' + esc(d.button_label) + '">' +
      "</div>" +
      '<label class="field-label" for="pop-until">Afficher jusqu\'au (inclus, facultatif)</label>' +
      '<input class="field" type="date" id="pop-until" value="' + esc(d.until || "") + '">' +
      '<button type="submit" class="btn-primary" id="pop-save"' + (state.saving ? " disabled" : "") + ">" +
      (state.saving ? "Enregistrement…" : "Enregistrer") +
      "</button>" +
      (state.saveSuccess ? '<div class="password-success">Enregistré.</div>' : "") +
      (state.saveError ? '<div class="login-error">' + esc(state.saveError) + "</div>" : "") +
      "</form>";

    document.getElementById("pop-back-menu").addEventListener("click", () => window.adminShowDashboard());

    const linkSelect = document.getElementById("pop-link");
    linkSelect.addEventListener("change", () => {
      document.getElementById("pop-url-wrap").hidden = linkSelect.value !== "autre";
      document.getElementById("pop-btn-wrap").hidden = !linkSelect.value;
    });

    document.getElementById("pop-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const isOther = linkSelect.value === "autre";
      const typed = isOther ? document.getElementById("pop-url").value.trim() : linkSelect.value;
      const cleaned = isOther ? cleanLink(typed) : typed;
      state.data = {
        badge: document.getElementById("pop-badge").value.trim(),
        title: document.getElementById("pop-title").value.trim(),
        description: document.getElementById("pop-desc").value.trim(),
        button_label: document.getElementById("pop-btn").value.trim(),
        link: cleaned === null ? typed : cleaned,
        until: document.getElementById("pop-until").value,
        active: document.getElementById("pop-active").checked,
      };
      state.linkOther = isOther;
      state.saveSuccess = false;
      state.saveError =
        cleaned === null
          ? "L'adresse de la page n'est pas valable. Exemple : https://www.exemple.fr/page"
          : cleaned && !state.data.button_label
            ? "Indiquez le texte du bouton."
            : null;
      if (state.saveError) { render(); return; }

      state.saving = true;
      render();
      try {
        await apiSave(state.data);
        state.saveSuccess = true;
        state.savedStatus = statusText(state.data);
      } catch (err) {
        state.saveError = err.message;
      } finally {
        state.saving = false;
        render();
      }
    });
  }

  window.PopupEditor = {
    async open() {
      state = { screen: "loading", data: null, saving: false, saveError: null, saveSuccess: false };
      render();
      try {
        state.data = await apiGet();
        state.savedStatus = statusText(state.data);
        state.screen = "ready";
      } catch (err) {
        state.screen = "error";
        state.error = err.message;
      }
      render();
    },
  };
})();
