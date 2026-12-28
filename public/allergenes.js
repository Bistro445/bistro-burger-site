"use strict";
/* Pictogrammes des 14 allergènes : pastille pastel + dessin au trait (style choisi par le restaurant le 28/12/2026).
   Utilisés par script.js (carte) et l'admin (ingredients-ia.js). Mêmes intitulés que api/_lib/allergenes.js.
   Dessins : Lucide (https://lucide.dev), licence ISC, Copyright (c) 2026 Lucide Icons and Contributors. Permission to use, copy, modify,
   and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this
   permission notice appear in all copies. THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS
   SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
   INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF
   CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
   Arachides, Moutarde et Sésame : dessinés pour le site dans le même trait. */
(() => {
  // intitulé : [couleur du trait, couleur de la pastille, dessin 24 × 24]
  const P = {
    "Gluten": ["#9A5B00", "#FBE9C6", '<path d="M2 22 16 8"/><path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94"/><path d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94"/><path d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94"/><path d="M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4"/><path d="M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0"/><path d="M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0"/><path d="M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0"/>'],
    "Crustacés": ["#B3263A", "#FBDDE1", '<path d="M10 2a3.28 3.28 0 0 0 3.227 1.798l6.17-.561A1 1 0 1 1 19.614 8H8.5a6.44 6.44 0 0 0-5.63 9.75A6.5 6.5 0 0 0 8.5 21c1.38 0 2-.5 2.5-1"/><path d="M10 8a8.5 8.5 0 0 0 0 8"/><path d="M11 22c-.5-.5-1.12-1-2.5-1a1 1 0 0 1 0-5H12a7 7 0 0 0 7-7V8"/><path d="M13 12h.01"/><path d="M8 16c-2 0-4.5-4-4-6"/>'],
    "Œufs": ["#C25A00", "#FFE6CF", '<path d="M12 2C8 2 4 8 4 14a8 8 0 0 0 16 0c0-6-4-12-8-12"/>'],
    "Poisson": ["#2347A0", "#DFE6FA", '<path d="M6.5 12c.94-3.46 4.94-6 8.5-6s6.06 2.54 7 6c-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6"/><path d="M18 12v.5"/><path d="M16 17.93a9.77 9.77 0 0 1 0-11.86"/><path d="M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33"/><path d="M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4"/><path d="m16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98"/>'],
    "Arachides": ["#94501A", "#F9E1CB", '<path d="M8.5 2C5.500 2 3.500 4.300 3.700 7c.1 1.900 1.500 2.900 1.900 4.600.4 1.600-.3 2.600.1 4.700C6.300 19.700 9 22 12.600 22c4.200 0 7.200-3.100 7.200-6.800 0-3-1.800-4.700-3.900-5.900-1.500-.9-2-1.800-2.400-3.400C12.900 3.600 11 2 8.500 2"/><path d="M8 6h.01"/><path d="M9 14h.01"/><path d="M13 17.500h.01"/><path d="M14.500 13h.01"/>'],
    "Soja": ["#3F7414", "#E3F1D3", '<path d="M10.165 6.598C9.954 7.478 9.64 8.36 9 9s-1.521.954-2.402 1.165A6 6 0 0 0 8 22c7.732 0 14-6.268 14-14a6 6 0 0 0-11.835-1.402"/><path d="M5.341 10.62a4 4 0 1 0 5.279-5.28"/>'],
    "Lait": ["#1F6299", "#DCECF9", '<path d="M8 2h8"/><path d="M9 2v2.789a4 4 0 0 1-.672 2.219l-.656.984A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.789a4 4 0 0 0-.672-2.219l-.656-.984A4 4 0 0 1 15 4.788V2"/><path d="M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0"/>'],
    "Fruits à coque": ["#6E4320", "#F0E0D0", '<path d="M16.847 5.847 20 9a7.23 7.23 0 0 1 1.551 7.516C21.241 17.352 21 17.932 21 19v1a1 1 0 0 1-1 1h-1c-1.069 0-1.648.242-2.485.552A7.2 7.2 0 0 1 9.002 20l-3.155-3.153"/><path d="M18.21 5.43c-1.71.69-5.07 1.07-6.71 1.07.46 1.38.91 2.74.61 4.88a.88.88 0 0 1-.73.74c-1.78.28-3.54-.17-4.88-.62 0 1.64-.38 5-1.07 6.71-.21.52-.82.55-1.17.12A10 10 0 0 1 18.33 4.26c.43.35.4.97-.12 1.17"/><path d="M4.93 4.93 3 3a.7.7 0 0 1 0-1"/>'],
    "Céleri": ["#1E7A43", "#D8F1E0", '<path d="M2 22c1.25-.987 2.27-1.975 3.9-2.2a5.56 5.56 0 0 1 3.8 1.5 4 4 0 0 0 6.187-2.353 3.5 3.5 0 0 0 3.69-5.116A3.5 3.5 0 0 0 20.95 8 3.5 3.5 0 1 0 16 3.05a3.5 3.5 0 0 0-5.831 1.373 3.5 3.5 0 0 0-5.116 3.69 4 4 0 0 0-2.348 6.155C3.499 15.42 4.409 16.712 4.2 18.1 3.926 19.743 3.014 20.732 2 22"/><path d="M2 22 17 7"/>'],
    "Moutarde": ["#7D6A00", "#FAF0B4", '<path d="M10.500 6 11 2h2l.5 4"/><path d="M8.500 6h7"/><path d="M9 6v1.500A4 4 0 0 0 7 11v9a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9a4 4 0 0 0-2-3.500V6"/><path d="M7 13h10"/><path d="M7 18h10"/>'],
    "Sésame": ["#6F5A33", "#EFE7D3", '<path d="M12 2c2 2.500 3 4.200 3 5.800a3 3 0 0 1-6 0C9 6.200 10 4.500 12 2"/><path d="M6 12c2 2.500 3 4.200 3 5.800a3 3 0 0 1-6 0C3 16.200 4 14.500 6 12"/><path d="M18 12c2 2.500 3 4.200 3 5.800a3 3 0 0 1-6 0c0-1.600 1-3.300 3-5.800"/>'],
    "Sulfites": ["#6B2C86", "#EEDDF5", '<path d="M8 22h8"/><path d="M7 10h10"/><path d="M12 15v7"/><path d="M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5"/>'],
    "Lupin": ["#4650B0", "#E2E4FA", '<path d="M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1"/><circle cx="12" cy="8" r="2"/><path d="M12 10v12"/><path d="M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5"/><path d="M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5"/>'],
    "Mollusques": ["#0F6B6B", "#D3EFEE", '<path d="M14 11a2 2 0 1 1-4 0 4 4 0 0 1 8 0 6 6 0 0 1-12 0 8 8 0 0 1 16 0 10 10 0 1 1-20 0 11.93 11.93 0 0 1 2.42-7.22 2 2 0 1 1 3.16 2.44"/>'],
  };
  // nom → code HTML du pictogramme ; decoratif : le nom est déjà écrit à côté.
  window.allergenIcon = (nom, taille, decoratif) => {
    const p = P[nom];
    if (!p) return "";
    const t = taille || 24;
    return '<svg viewBox="-8 -8 40 40" width="' + t + '" height="' + t + '" ' + (decoratif ? 'aria-hidden="true"' : 'role="img" aria-label="contient : ' + nom + '"') +
      ' style="display:inline-block; vertical-align:-0.5em; flex:none;" fill="none" stroke="' + p[0] + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (decoratif ? "" : "<title>" + nom + "</title>") +
      '<circle cx="12" cy="12" r="20" fill="' + p[1] + '" stroke="none"/>' + p[2] + "</svg>";
  };
})();
