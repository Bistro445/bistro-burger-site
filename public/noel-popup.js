"use strict";
/* Popup « Noël 2026 » (demande du 04/12/2026), sur l'accueil et sur la page devis traiteur.
   - Accueil : annonce Noël 2026 et mène à la page devis traiteur (et à la page Noël).
   - Page devis : présente les offres de Noël (page Noël et PDF des offres).
   Une fois par visite (fermé = plus affiché jusqu'à la prochaine visite). Ne s'affiche plus après le 31 décembre 2026,
   ni si la page Noël est masquée dans l'admin (« Page visible » décochée). */
(function () {
  var NOEL = (window.SITE_DATA || {}).noel || {};
  if (NOEL.visible === false) return;
  var today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  if (today > "2026-12-31") return;
  var SEEN = "bb-noel-popup-vu";
  try { if (sessionStorage.getItem(SEEN)) return; } catch (e) {}

  var onDevis = /^\/devis-traiteur/.test(location.pathname);
  var prix = (NOEL.textes || {}).fetes_prix || "50";
  var C = onDevis
    ? {
        title: "Nos offres de Noël",
        text: "Menu de fêtes les 16 et 17 décembre à " + prix + " €, repas de groupe, arbre de Noël, traiteur en entreprise, Noël à emporter ou livré et buffet du lendemain.",
        main: { label: "Voir les offres de Noël", href: "/noel", track: "popup-devis-noel" },
        second: { label: "Télécharger nos offres (PDF)", href: "/noel/noel-2026-nos-offres.pdf", blank: true, track: "popup-devis-pdf" },
        close: "Continuer mon devis",
      }
    : {
        title: "Fêtez la fin d'année au Bistro",
        text: "Menu de fêtes les 16 et 17 décembre à " + prix + " €, repas de groupe, arbre de Noël, traiteur en entreprise : demandez votre devis en ligne.",
        main: { label: "Demander un devis", href: "/devis-traiteur", track: "popup-accueil-devis" },
        second: { label: "Voir les offres de Noël", href: "/noel", track: "popup-accueil-noel" },
        close: "",
      };

  function track(event) {
    try {
      fetch("/api/track", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: "noel", event: event }) });
    } catch (e) {}
  }
  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text) n.textContent = text;
    return n;
  }

  var style = el("style");
  style.textContent =
    "#noel-popup-box{position:relative;text-align:center;padding:28px 22px 22px}" +
    "#noel-popup-close{position:absolute;top:-6px;right:-6px;width:34px;height:34px;border-radius:50%;border:1px solid rgba(237,224,211,.6);background:linear-gradient(115deg,#FFFBF6 0%,var(--color-secondary) 38%,var(--cream-500) 66%,#D9C7B3 100%);color:var(--color-primary);font-size:16px;font-weight:700;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(14,70,61,.35)}" +
    "#noel-popup-box h3{font-family:var(--font-heading);font-weight:700;font-size:26px;line-height:1.2;margin:16px 0 0;text-wrap:balance}" +
    "#noel-popup-box p{font-size:15px;line-height:1.6;color:rgba(237,224,211,.85);margin:12px 0 20px}" +
    "#noel-popup-box .noel-pop-btns{display:flex;flex-direction:column;align-items:stretch;gap:10px}" +
    "#noel-popup-box .btn{justify-content:center;text-decoration:none}" +
    "#noel-popup-later{background:none;border:0;color:rgba(237,224,211,.8);font:inherit;font-size:14px;text-decoration:underline;text-underline-offset:3px;cursor:pointer;margin-top:4px;padding:6px}";
  document.head.appendChild(style);

  var back = el("div", { class: "dialog-backdrop", id: "noel-popup-backdrop", hidden: "" });
  var box = el("div", { class: "dialog-box", id: "noel-popup-box", role: "dialog", "aria-modal": "true", "aria-labelledby": "noel-popup-title" });
  var x = el("button", { type: "button", id: "noel-popup-close", "aria-label": "Fermer" }, "✕");
  var badge = el("span", { class: "badge badge-cream" }, "Noël 2026");
  var h = el("h3", { id: "noel-popup-title" }, C.title);
  var p = el("p", {}, C.text);
  var btns = el("div", { class: "noel-pop-btns" });
  [[C.main, "btn btn-on-green btn-cta"], [C.second, "btn btn-outline-on-green"]].forEach(function (b) {
    var a = el("a", { href: b[0].href, class: b[1] }, b[0].label);
    if (b[0].blank) { a.target = "_blank"; a.rel = "noopener"; }
    a.addEventListener("click", function () { track(b[0].track); remember(); });
    btns.appendChild(a);
  });
  if (C.close) {
    var later = el("button", { type: "button", id: "noel-popup-later" }, C.close);
    later.addEventListener("click", close);
    btns.appendChild(later);
  }
  box.appendChild(x); box.appendChild(badge); box.appendChild(h); box.appendChild(p); box.appendChild(btns);
  back.appendChild(box);
  document.body.appendChild(back);

  function remember() { try { sessionStorage.setItem(SEEN, "1"); } catch (e) {} }
  function close() { back.hidden = true; remember(); }
  x.addEventListener("click", close);
  back.addEventListener("click", function (e) { if (e.target === back) close(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !back.hidden) close(); });

  // Jamais par-dessus une autre fenêtre (popup des offres, panier…) : on attend qu'elle soit fermée.
  function otherOpen() {
    return Array.prototype.some.call(document.querySelectorAll(".dialog-backdrop"), function (d) { return d !== back && !d.hidden; });
  }
  function show() {
    if (otherOpen()) { setTimeout(show, 2000); return; }
    back.hidden = false;
    box.style.animation = "bbPromoIn .55s cubic-bezier(.22,.9,.3,1) both";
    remember();
    track(onDevis ? "popup-devis-vu" : "popup-accueil-vu");
    x.focus();
  }
  setTimeout(show, 6000);
})();
