"use strict";
/* Pictogrammes des 14 allergènes (28/12/2026) : pastille colorée + dessin blanc. Utilisés par script.js (carte) et l'admin (ingredients-ia.js).
   Mêmes intitulés que api/_lib/allergenes.js. */
(() => {
  const P = {
    "Gluten": ["#B7791F", '<path d="M12 21V9"/><path fill="#fff" d="M12 8c-1.6-1.4-1.6-3.6 0-5 1.6 1.4 1.6 3.6 0 5zM11.3 12.6c-2.2.1-3.8-1.300-3.900-3.500 2.200-.1 3.800 1.300 3.900 3.500zM12.700 12.600c2.200.1 3.800-1.300 3.900-3.500-2.200-.1-3.800 1.300-3.900 3.500zM11.300 17.200c-2.200.1-3.800-1.300-3.900-3.500 2.200-.1 3.800 1.300 3.900 3.500zM12.700 17.200c2.200.1 3.800-1.300 3.900-3.500-2.200-.1-3.800 1.300-3.900 3.500z"/>'],
    "Crustacés": ["#D1495B", '<path d="M18 6.500C11 4.500 6 8 6 12.500S10 20 15 19"/><path d="M18 6.500c1 3-1 5.500-5 5.500-2 0-2.500 2.500-.5 3.500L15 19l2.500 1.500M15 19l3-1M9 9l2.500 3M6.500 14l5 .5M18 6.500 21 4M18 6.500l3.500.5"/>'],
    "Œufs": ["#E08E0B", '<path fill="#fff" d="M12 3.500c3.300 0 6 5.200 6 9.500a6 6 0 0 1-12 0c0-4.300 2.700-9.500 6-9.500z"/>'],
    "Poisson": ["#2B7BBB", '<path fill="#fff" d="M3 12c3-5 9.500-6 13.500-1.500L21 7v10l-4.500-3.500C12.500 18 6 17 3 12z"/><circle cx="7.500" cy="11" r=".9" fill="#2B7BBB" stroke="none"/>'],
    "Arachides": ["#A0622D", '<path fill="#fff" d="M9 3.500c3 0 4.300 2 4 4.300-.2 1.600.5 2.400 1.700 3.200 4.300 2.800 3.300 9.500-1.700 9.500-4 0-5.500-3.500-5-6.500.3-1.800-.3-2.700-1.300-3.800C4.300 7.600 5.800 3.500 9 3.500z"/>'],
    "Soja": ["#5B8C2A", '<path d="M5 19C4 11 11 4 19.500 4.500 20 13 13 20 5 19z"/><g fill="#fff" stroke="none"><circle cx="9" cy="15" r="2"/><circle cx="12.300" cy="11.700" r="2"/><circle cx="15.600" cy="8.400" r="2"/></g>'],
    "Lait": ["#4A90C4", '<path d="M9 3.500h6M9.500 3.500V8L7 11.500V20.500h10v-9L14.500 8V3.500"/><path fill="#fff" d="M7 13.500h10v7H7z"/>'],
    "Fruits à coque": ["#8B5E3C", '<path fill="#fff" d="M6 11h12c0 5-3 8.500-6 10-3-1.500-6-5-6-10z"/><path d="M4.500 11c0-3.500 3.500-5.500 7.500-5.500s7.500 2 7.500 5.500zM12 5.500V3"/>'],
    "Céleri": ["#3F9B57", '<path d="M9 21c0-5-.5-8-2-11M12 21V9M15 21c0-5 .5-8 2-11M9 21h6"/><g fill="#fff"><circle cx="6.500" cy="7.500" r="2"/><circle cx="12" cy="5.500" r="2.300"/><circle cx="17.500" cy="7.500" r="2"/></g>'],
    "Moutarde": ["#C9A400", '<path fill="#fff" d="M7 10h10v9.500a1.500 1.500 0 0 1-1.500 1.500h-7A1.500 1.500 0 0 1 7 19.500z"/><path d="M8.500 10 11 6.500V3h2v3.500l2.500 3.500"/>'],
    "Sésame": ["#9C8255", '<g fill="#fff" stroke="none"><ellipse cx="8" cy="8" rx="2" ry="3.300" transform="rotate(-30 8 8)"/><ellipse cx="16" cy="8" rx="2" ry="3.300" transform="rotate(30 16 8)"/><ellipse cx="12" cy="13" rx="2" ry="3.300"/><ellipse cx="7" cy="17" rx="2" ry="3.300" transform="rotate(35 7 17)"/><ellipse cx="17" cy="17" rx="2" ry="3.300" transform="rotate(-35 17 17)"/></g>'],
    "Sulfites": ["#7B3F8C", '<path d="M7.500 3.500h9c.5 5-1 8.500-4.500 8.500S7 8.500 7.500 3.500zM12 12v8.500M8.500 20.500h7"/><path fill="#fff" stroke="none" d="M7.700 7h8.600c-.4 3-1.900 5-4.300 5s-3.900-2-4.300-5z"/>'],
    "Lupin": ["#5C6BC0", '<path d="M12 21v-6"/><g fill="#fff" stroke="none"><circle cx="12" cy="4.500" r="1.800"/><circle cx="9.500" cy="8" r="2"/><circle cx="14.500" cy="8" r="2"/><circle cx="8.700" cy="12.300" r="2.200"/><circle cx="15.300" cy="12.300" r="2.200"/></g>'],
    "Mollusques": ["#1F8A8A", '<path fill="#fff" d="M12 20 4 11c0-4.500 3.500-7 8-7s8 2.500 8 7z"/><path stroke="#1F8A8A" d="M12 18V6.500M10.500 17 7.500 8M13.500 17l3-9"/>'],
  };
  // nom → code HTML du pictogramme ; decoratif : le nom est déjà écrit à côté.
  window.allergenIcon = (nom, taille, decoratif) => {
    const p = P[nom];
    if (!p) return "";
    const t = taille || 18;
    return '<svg viewBox="-4 -4 32 32" width="' + t + '" height="' + t + '" ' + (decoratif ? 'aria-hidden="true"' : 'role="img" aria-label="contient : ' + nom + '"') +
      ' style="display:inline-block; vertical-align:-0.28em; flex:none;" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (decoratif ? "" : "<title>" + nom + "</title>") +
      '<circle cx="12" cy="12" r="16" fill="' + p[0] + '" stroke="none"/>' + p[1] + "</svg>";
  };
})();
