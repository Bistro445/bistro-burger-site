"use strict";
/* « Générer les descriptions » du Plat du jour express (09/12/2026) : 3 propositions, Simple / Soutenue / Détaillée,
   écrites SANS IA (gratuit, aucune clé) à partir de l'intitulé. Chaque clic sur « Relancer » donne d'autres tournures.
   Demande du restaurant (09/12/2026) : AUCUNE formule passe-partout (« un plat généreux », « savoureux », « gourmand »,
   « plein de saveurs », « à partager en famille », « laissez-vous tenter », « à savourer »…). On n'écrit que l'intitulé, sa sauce, ses accompagnements, et ce
   qu'est le plat ou un produit PAR DÉFINITION. Plat inconnu : pas de phrase en plus.
   Règle du site : jamais d'origine, de « fait maison », de « frais », d'allergène ni d'ingrédient non écrit.
   Pour ajouter un plat : une ligne [mot cherché sans accents, définition] dans DISHES ; un produit : dans DEFS. */
window.PlatDescriptions = (() => {
  // Ce qu'est le plat, par définition (sans adjectif flatteur). Le premier mot trouvé dans l'intitulé gagne.
  const DISHES = [
    ["paupiette", "Une fine tranche de viande roulée autour d'une farce, puis ficelée avant cuisson"],
    ["hachis parmentier|parmentier", "Une garniture recouverte de purée, gratinée au four"],
    ["blanquette", "Une viande mijotée, servie dans une sauce blanche"],
    ["bourguignon", "Un plat mijoté longuement au vin rouge"],
    ["daube", "Un plat mijoté longuement, à la provençale"],
    ["pot[- ]au[- ]feu", "Des viandes et des légumes cuits doucement dans leur bouillon"],
    ["coq au vin", "Un plat mijoté au vin"],
    ["osso ?bucco?", "Du jarret de veau mijoté à l'italienne"],
    ["navarin", "Un ragoût d'agneau mijoté"],
    ["tajine|tagine", "Un plat mijoté aux épices, cuit à l'étouffée"],
    ["cassoulet", "Un plat mijoté à base de haricots blancs"],
    ["choucroute", "Du chou fermenté, servi avec de la charcuterie"],
    ["petit sale", "Du porc demi-sel cuit doucement"],
    ["goulash|goulasch", "Un ragoût mijoté au paprika"],
    ["chili", "Un plat mijoté aux épices, à la mode tex-mex"],
    ["colombo", "Un plat mijoté aux épices colombo"],
    ["curry", "Un plat mijoté dans une sauce aux épices"],
    ["rougail", "Une spécialité réunionnaise mijotée et relevée"],
    ["joues? de (boeuf|porc|veau)", "Une viande mijotée longuement"],
    ["souris d.agneau", "Une pièce d'agneau cuite longuement"],
    ["ragout|mijote", "Un plat mijoté doucement"],
    ["lasagne", "Des couches de pâtes et de garniture, gratinées au four"],
    ["moussaka", "Un gratin d'aubergines, à la grecque"],
    ["tartiflette", "Un gratin de pommes de terre, à la savoyarde"],
    ["bolognaise", "Une sauce à la tomate et à la viande hachée"],
    ["risotto", "Du riz cuit doucement dans un bouillon"],
    ["paella", "Un plat de riz à l'espagnole"],
    ["bouillabaisse", "Une soupe de poissons à la provençale"],
    ["milanaise", "Une escalope panée"],
    ["confit", "Une viande cuite lentement dans sa graisse"],
    ["aiguillettes", "De fines lamelles de viande"],
    ["brochette", "Des morceaux enfilés sur une pique, puis cuits"],
    ["escalope", "Une fine tranche de viande"],
    ["tatin", "Une tarte aux pommes caramélisées, cuite à l'envers"],
    ["tiramisu", "Un dessert italien au café"],
    ["creme brulee", "Une crème recouverte d'une fine couche de sucre caramélisé"],
    ["riz au lait", "Du riz cuit doucement dans du lait, servi en dessert"],
  ];
  // Ce qu'est un produit de l'intitulé, par définition (phrase « Bon à savoir » de la version Détaillée).
  const DEFS = [
    ["polenta", "la polenta est préparée à base de semoule de maïs"],
    ["soubressade|sobrasada", "la soubressade est une charcuterie au paprika"],
    ["chorizo", "le chorizo est une charcuterie au paprika"],
    ["magret", "le magret est le filet du canard"],
    ["semoule", "la semoule est préparée à base de blé"],
    ["boulgour", "le boulgour est préparé à base de blé"],
    ["gratin dauphinois", "le gratin dauphinois est préparé à base de pommes de terre"],
    ["ecrase", "l'écrasé est préparé à base de pommes de terre"],
    ["puree", "la purée est préparée à base de pommes de terre"],
    ["aioli", "l'aïoli est une sauce à l'ail et à l'huile d'olive"],
    ["persillade", "la persillade est un mélange d'ail et de persil"],
  ];
  // Garnitures dont l'article est connu : [mot, article indéfini, article défini].
  const ARTICLES = [
    [/^(?:frites|potatoes|pommes|l[ée]gumes|p[âa]tes|tagliatelles|spaghettis?|haricots|lentilles|carottes|courgettes|champignons|brocolis|[ée]pinards|crudit[ée]s)(?=\s|$)/i, "des ", "les "],
    [/^(?:pur[ée]e|semoule|ratatouille|polenta|salade|po[êe]l[ée]e|fondue)(?=\s|$)/i, "de la ", "la "],
    [/^(?:riz|taboul[ée]|boulgour|quinoa)(?=\s|$)/i, "du ", "le "],
    [/^(?:gratin|[ée]cras[ée]|m[ée]li-m[ée]lo|risotto)(?=\s|$)/i, "un ", "le "],
  ];
  const plain = (s) => s.toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/’/g, "'").trim();
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const dot = (s) => s.replace(/\s+/g, " ").trim().replace(/[.\s]*$/, ".");
  const has = (t, word) => new RegExp("(?:^|[^a-z])(?:" + word + ")").test(t);

  // Définition du plat principal (cherchée dans le plat seul, pas dans la garniture), ou "".
  function definition(main) {
    const t = plain(main);
    const d = DISHES.find(([word]) => has(t, word));
    return d ? d[1] : "";
  }
  // « Paupiette de porc, sauce à la soubressade et polenta crémeuse » → plat, sauce, garnitures.
  function split(title) {
    const parts = title.replace(/\s+/g, " ").trim().split(/\s*,\s*|\s+(?:et|avec|accompagn[ée]e?s? d[e'’]|servie?s? avec)\s+/i).filter(Boolean);
    const main = parts.shift() || "";
    let sauce = "";
    const sides = [];
    parts.forEach((x) => {
      if (!sauce && /^(?:sauce|cr[èe]me|jus|beurre|coulis)\b/i.test(x)) sauce = lower(x);
      else sides.push(lower(x));
    });
    return { main, sauce, sides };
  }
  // Garnitures avec article (« de la polenta crémeuse et des frites ») ; article inconnu : le mot tel quel.
  function sidesText(sides, definite) {
    const items = sides.map((s) => {
      const a = ARTICLES.find(([re]) => re.test(s));
      return (a ? a[definite ? 2 : 1] : "") + s;
    });
    const last = items.pop();
    return items.length ? items.join(", ") + " et " + last : last || "";
  }
  const plural = (main) => /^(?:\S+[sx])(?:\s|$)/i.test(main.trim()) && !/^(?:\S*(?:ss|us|is|os|as|ux))(?:\s|$)/i.test(main.trim());

  // version : 0, 1, 2… chaque relance change de tournure. Renvoie { simple, soutenue, detaillee }.
  function propose(title, version) {
    const v = version || 0;
    const { main, sauce, sides } = split(title);
    if (!main) return { simple: "", soutenue: "", detaillee: "" };
    const many = plural(main), m = lower(main), notre = many ? "nos " : "notre ";
    const def = definition(main), defS = def ? " " + def + "." : "";
    const masc = sauce && /^(?:jus|beurre|coulis)/i.test(sauce);
    // « Aiguillettes de poulet et LEUR crème », « Paupiette et SA sauce », « Pavé et SON beurre blanc ».
    const withSauce = sauce ? " et " + (many ? "leur " : masc ? "son " : "sa ") + sauce : "";
    const nappe = sauce ? (masc ? "d'un " : "d'une ") + sauce : "";
    const s1 = sidesText(sides, false), sDef = sidesText(sides, true);
    const avec = s1 ? ", avec " + s1 : "";
    const t = plain(title);
    const why = DEFS.filter(([w]) => has(t, w)).map(([, d]) => d);
    const bon = why.length ? " Bon à savoir : " + why.join(", et ") + "." : "";

    // Intitulé seul et plat inconnu : on n'ajoute rien qui ne soit pas écrit.
    const simple = sauce || s1 || !def ? [
      cap(m) + withSauce + avec,
      "Aujourd'hui : " + m + withSauce + avec,
      "À l'ardoise du jour : " + m + withSauce + avec,
    ] : [def, "Aujourd'hui : " + m + ", " + lower(def), "À l'ardoise du jour : " + m + ", " + lower(def)];
    const soutenue = [
      "Au menu du jour : " + notre + m + withSauce + avec + "." + defS,
      "Aujourd'hui, nous vous proposons " + notre + m + withSauce + avec + "." + defS,
      "À l'ardoise aujourd'hui : " + notre + m + withSauce + avec + "." + defS,
    ];
    const compo = (sauce ? " Le tout nappé " + nappe + "." : "") + (s1 ? " En accompagnement : " + s1 + "." : "");
    const detaillee = [
      (def ? def + "." : cap(m) + ".") + compo + bon,
      "Dans l'assiette : " + m + withSauce + (s1 ? ", et en accompagnement " + s1 : "") + "." + defS + bon,
      cap(m) + withSauce + "." + (s1 ? " Le tout servi avec " + s1 + "." : "") + defS + bon,
    ];
    const at = (list) => dot(list[v % list.length]);
    return { simple: at(simple), soutenue: at(soutenue), detaillee: at(detaillee) };
  }
  // Pour les visuels : le plat seul en titre (« Paupiette de porc »), le reste de l'intitulé (« sauce à la soubressade et
  // polenta crémeuse ») passe dans le paragraphe. rest = "" si l'intitulé ne se découpe pas.
  function splitTitle(title) {
    const clean = String(title || "").replace(/\s+/g, " ").trim();
    const main = split(clean).main;
    const rest = clean.slice(main.length).replace(/^\s*(?:,|et\b|avec\b|accompagn[ée]e?s? d[e'’]|servie?s? avec)\s*/i, "").trim();
    return { main: main || clean, rest };
  }
  // Le paragraphe redit-il déjà chaque élément de « rest » ? (évite « Sauce à la soubressade… » deux fois)
  function mentions(text, rest) {
    const t = plain(text), r = split("x, " + rest);
    return [r.sauce, ...r.sides].filter(Boolean).every((part) => t.includes(plain(part)));
  }
  return { propose, splitTitle, mentions };
})();
