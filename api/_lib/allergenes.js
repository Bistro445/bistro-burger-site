"use strict";
// Filet de sécurité de la liste d'ingrédients par IA (28/12/2026) : allergènes que le nom de l'ingrédient suffit à annoncer,
// ajoutés même si l'IA les oublie, et allergènes possibles à vérifier sur l'étiquette ou la recette.
// Mêmes intitulés que ALLERGENES dans public/admin/ingredients-ia.js (les 14 de la réglementation européenne).
const ALLERGENES = ["Gluten", "Crustacés", "Œufs", "Poisson", "Arachides", "Soja", "Lait", "Fruits à coque", "Céleri", "Moutarde", "Sésame", "Sulfites", "Lupin", "Mollusques"];
const flat = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe").replace(/[’'²-]/g, " ").replace(/\s+/g, " ").trim();

const SURE = [
  [/\b(buns?|pains?|brioche|pane|panes|panee|panees|panure|tenders|nuggets|croutons?|pates|tagliatelles?|linguines?|trofie|spaghettis?|penne|gnocchis?|semoule|boulgour|biere|tarte|fish and chips)\b/, ["Gluten"]],
  [/\b(cheddar|emmental|chevre|camembert|bleu|fourme|gorgonzola|saint marcellin|mozzarella|parmesan|pecorino|grana|fromages?|beurre|creme|mascarpone|reblochon|raclette|feta|burrata|comte|cantal|maroilles|tiramisu|lait(?! de coco| d amande| de soja))\b/, ["Lait"]],
  [/\b(oeufs?|mayo|mayonnaise|aioli|sauce tartare|tiramisu)\b/, ["Œufs"]],
  [/\b(cabillaud|saumon|thon|anchois|colin|merlu|dorade|truite|sardines?|maquereau|poissons?|fish and chips)\b/, ["Poisson"]],
  [/\b(poulpe|encornets?|calamars?|seiche|moules|huitres?|saint jacques)\b/, ["Mollusques"]],
  [/\b(crevettes?|gambas|homard|langoustines?|crabe|ecrevisses?|crustaces?)\b/, ["Crustacés"]],
  [/\b(noix(?! de (coco|muscade|saint|veau|boeuf|porc|jambon))|noisettes?|amandes?|pistaches?|cajou|pecan|praline)\b/, ["Fruits à coque"]],
  [/\b(cacahuetes?|arachides?)\b/, ["Arachides"]],
  [/\b(soja|tofu|edamame)\b/, ["Soja"]],
  [/\bsesame\b/, ["Sésame"]], [/\bmoutarde\b/, ["Moutarde"]], [/\bceleri\b/, ["Céleri"]], [/\blupin\b/, ["Lupin"]],
];
const MAYBE = [
  [/\b(buns?|pains?|brioche)\b/, ["Lait", "Œufs", "Sésame", "Soja"]],
  [/\b(pane|panes|panee|panees|panure|tenders|nuggets)\b/, ["Œufs", "Lait"]],
  [/\b(pates|tagliatelles?|linguines?|trofie|gnocchis?)\b/, ["Œufs"]],
  [/\b(sauce|mayo|mayonnaise|vinaigrette|coleslaw|pesto|bourguignon)\b/, ["Œufs", "Moutarde", "Lait", "Gluten", "Soja", "Céleri", "Sulfites"]],
  [/\bpesto\b/, ["Fruits à coque"]], [/\bcesar\b/, ["Poisson"]],
  [/\b(cornichons?|vin|bourguignon|vinaigre)\b/, ["Sulfites"]], [/\bcornichons?\b/, ["Moutarde"]],
  [/\b(lard|bacon|chorizo|porchetta|jambon|saucisses?|fume)\b/, ["Lait", "Sulfites"]],
  [/\b(frites|frits)\b/, ["Gluten"]],
];
const collect = (table, name) => { const t = flat(name); return table.flatMap(([re, list]) => (re.test(t) ? list : [])); };
const ordered = (list) => ALLERGENES.filter((a) => list.includes(a));

// nom + réponse de l'IA → { a: allergènes présents, v: à vérifier }
function allergenesDe(nom, sur, possible) {
  const a = ordered(collect(SURE, nom).concat(sur || []));
  return { a, v: ordered(collect(MAYBE, nom).concat(possible || [])).filter((x) => !a.includes(x)) };
}
module.exports = { ALLERGENES, allergenesDe, flat };
