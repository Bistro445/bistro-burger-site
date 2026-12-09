"use strict";
/* « Générer les descriptions » du Plat du jour express (09/12/2026) : 3 propositions, Simple / Soutenue / Détaillée,
   écrites SANS IA (gratuit, aucune clé) à partir de l'intitulé. Chaque clic sur « Relancer » donne d'autres tournures.
   Règle du site : n'écrire que ce que dit l'intitulé ou ce qui est vrai par définition du plat. Jamais d'origine,
   de « fait maison », de « frais », d'allergène ni d'ingrédient que la personne n'a pas écrit.
   Pour ajouter un plat : une ligne [mot cherché sans accents, phrase] dans RECIPES ou MAIN. */
window.PlatDescriptions = (() => {
  const RECIPES = [
    ["veget|vegan", "Une assiette végétarienne pleine de saveurs"],
    ["riz au lait", "Un dessert onctueux et réconfortant, au goût d'enfance"],
    ["creme brulee", "Une crème onctueuse sous sa fine couche de caramel craquant"],
    ["(ile|iles) flottantes?", "Un dessert léger et aérien, tout en douceur"],
    ["panna ?cotta", "Un dessert italien onctueux et tout en douceur"],
    ["tiramisu", "Un grand classique italien, onctueux et gourmand"],
    ["cheese ?cake", "Un dessert crémeux et gourmand"],
    ["mousse au chocolat", "Une mousse au chocolat légère et gourmande"],
    ["(fondant|moelleux|coulant|mi-cuit) au chocolat|brownie", "Un dessert au chocolat fondant et gourmand"],
    ["tatin", "Une tarte aux pommes caramélisées, fondante et gourmande"],
    ["crumble", "Un dessert fondant sous sa pâte croustillante"],
    ["clafoutis", "Un dessert moelleux aux fruits, simple et gourmand"],
    ["pain perdu|brioche perdue", "Un dessert doré et moelleux, au goût d'enfance"],
    ["profiterole", "Des choux garnis et nappés, pour les gourmands"],
    ["burger", "Un burger généreux et gourmand"],
    ["paupiette", "Une fine tranche de viande roulée autour d'une farce, puis ficelée avant cuisson"],
    ["hachis", "Un plat fondant et gratiné, simple et réconfortant"],
    ["blanquette", "Un grand classique mijoté, nappé d'une sauce blanche onctueuse"],
    ["bourguignon", "Un classique de bistrot mijoté longuement au vin rouge"],
    ["daube", "Un plat mijoté à la provençale, fondant et parfumé"],
    ["pot[- ]au[- ]feu", "Un plat réconfortant, mijoté doucement dans son bouillon"],
    ["coq au vin", "Un classique de la cuisine française, mijoté au vin"],
    ["osso ?bucco?", "Un jarret mijoté à l'italienne, fondant à souhait"],
    ["navarin", "Un ragoût mijoté doucement, tendre et parfumé"],
    ["axoa", "Une spécialité basque mijotée, parfumée et légèrement relevée"],
    ["tajine|tagine", "Un plat mijoté aux épices douces, parfumé et fondant"],
    ["couscous", "Un couscous généreux et parfumé, comme on les aime"],
    ["cassoulet", "Un cassoulet généreux et réconfortant, mijoté doucement"],
    ["choucroute", "Une choucroute généreuse et conviviale"],
    ["petit sale", "Un classique de bistrot mijoté, simple et réconfortant"],
    ["goulash|goulasch", "Un ragoût mijoté au paprika, doux et parfumé"],
    ["chili", "Un plat mijoté aux saveurs tex-mex, relevé juste comme il faut"],
    ["colombo", "Un plat mijoté aux épices colombo, parfumé et ensoleillé"],
    ["curry", "Un curry parfumé aux épices, doux et généreux"],
    ["rougail", "Une spécialité réunionnaise mijotée, parfumée et relevée"],
    ["joues? de (boeuf|porc|veau)", "Une viande fondante, mijotée longuement"],
    ["souris d.agneau", "Une souris d'agneau fondante, cuite longuement"],
    ["ragout|mijote", "Un plat mijoté doucement, tendre et réconfortant"],
    ["lasagne", "Des couches de pâtes fondantes, gratinées au four"],
    ["parmentier", "Une garniture fondante sous une purée gratinée"],
    ["moussaka", "Un gratin d'aubergines fondantes, aux saveurs de Méditerranée"],
    ["tartiflette", "Un gratin montagnard généreux, au fromage fondant"],
    ["quenelle", "Des quenelles moelleuses, nappées de sauce"],
    ["carbonara", "Des pâtes onctueuses, dans l'esprit carbonara"],
    ["bolognaise", "Un classique à la sauce tomate et à la viande, généreux et savoureux"],
    ["risotto", "Un risotto crémeux, cuit doucement"],
    ["paella", "Un plat de riz parfumé et convivial, aux saveurs d'Espagne"],
    ["gnocchi", "Des gnocchis moelleux et gourmands"],
    ["cordon[- ]bleu", "Un cordon bleu doré et croustillant, au cœur fondant"],
    ["milanaise", "Une escalope panée, dorée et croustillante"],
    ["aioli", "Un classique provençal, généreux et ensoleillé"],
    ["bouillabaisse", "Un grand classique de la cuisine provençale, aux saveurs de la mer"],
    ["brandade", "Une brandade onctueuse, aux saveurs du Sud"],
  ];
  // Types de plat et ingrédients : le premier écrit dans le nom gagne (« salade au saumon » → salade).
  const MAIN = [
    ["quiche|tarte( |$)", "Une tarte dorée au four, gourmande et généreuse"],
    ["gratin", "Un gratin doré au four, fondant à l'intérieur"],
    ["spaghetti|tagliatelle|linguine|penne|rigatoni|^pates|macaroni", "Une assiette de pâtes généreuse et gourmande"],
    ["tartare", "Un tartare de bistrot, bien assaisonné"],
    ["boudin", "Un boudin moelleux et savoureux"],
    ["andouillette", "Une andouillette de caractère, pour les amateurs"],
    ["saucisse|merguez|chipolata", "Un plat de bistrot généreux et savoureux"],
    ["bavette|entrecote|onglet|faux[- ]filet|rumsteck|steak(?! de (thon|espadon|soja))|cote de boeuf|piece de boeuf|pave de boeuf", "Une belle pièce de viande, comme au bistrot"],
    ["magret", "Un magret savoureux et fondant"],
    ["confit", "Une viande confite, fondante et savoureuse"],
    ["travers|ribs", "Des travers fondants et gourmands"],
    ["filet mignon", "Une viande tendre et fondante"],
    ["aiguillettes", "Des aiguillettes tendres et savoureuses"],
    ["brochettes", "Des brochettes gourmandes et conviviales"],
    ["brochette", "Une brochette gourmande et conviviale"],
    ["roti", "Un rôti tendre, comme au déjeuner du dimanche"],
    ["escalope", "Une escalope tendre et savoureuse"],
    ["omelette", "Une omelette moelleuse et généreuse"],
    ["moules", "Des moules généreuses, à déguster sans façon"],
    ["gambas|crevette", "Des crustacés gourmands, aux saveurs de la mer"],
    ["saint[- ]jacques", "Des Saint-Jacques délicates et fondantes"],
    ["calamar|encornet|seiche|poulpe|supion", "Une assiette aux saveurs de la mer"],
    ["saumon", "Un saumon fondant et savoureux"],
    ["cabillaud|morue|colin|merlu|lieu|dorade|daurade|loup|thon|truite|lotte|espadon|poisson|maquereau", "Un poisson délicat et savoureux"],
    ["salade|poke|bowl", "Une assiette colorée et pleine de saveurs"],
    ["soupe|veloute|potage", "Une recette réconfortante, à savourer bien chaude"],
    ["poulet|volaille|dinde|pintade", "Une volaille tendre et savoureuse"],
    ["canard", "Un canard savoureux et gourmand"],
    ["lapin", "Un lapin tendre et savoureux"],
    ["boeuf", "Un plat de bœuf généreux et savoureux"],
    ["veau", "Un plat de veau tendre et savoureux"],
    ["agneau", "Un plat d'agneau tendre et parfumé"],
    ["porc|cochon|jambon", "Un plat de porc tendre et savoureux"],
    ["legume|aubergine|courgette|champignon|lentille", "Une assiette de légumes pleine de saveurs"],
  ];
  const OTHERS = ["Un plat généreux et plein de saveurs", "Une recette gourmande à savourer sans attendre", "Un plat simple et gourmand, comme on les aime au bistrot"];
  // Ce qu'est un produit par définition (pour la version Détaillée). Rien d'autre.
  const DEFS = [
    ["polenta", "la polenta est préparée à base de semoule de maïs"],
    ["soubressade|sobrasada", "la soubressade est une charcuterie au paprika"],
    ["chorizo", "le chorizo est une charcuterie au paprika"],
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

  function intro(title) {
    const t = plain(title);
    const at = (word) => t.search(new RegExp("(?:^|[^a-z])(?:" + word + ")"));
    const recipe = RECIPES.find(([word]) => at(word) >= 0);
    if (recipe) return recipe[1];
    const main = MAIN.map(([word, text]) => [at(word), text]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0])[0];
    if (main) return main[1];
    let sum = 0;
    for (const c of t) sum += c.charCodeAt(0);
    return OTHERS[sum % OTHERS.length];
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
  function defsOf(title) {
    const t = plain(title);
    return DEFS.filter(([w]) => new RegExp("(?:^|[^a-z])(?:" + w + ")").test(t)).map(([, d]) => d);
  }

  // version : 0, 1, 2… chaque relance change de tournure. Renvoie { simple, soutenue, detaillee }.
  function propose(title, version) {
    const v = version || 0;
    const { main, sauce, sides } = split(title);
    if (!main) return { simple: "", soutenue: "", detaillee: "" };
    const i = intro(title), m = lower(main), notre = plural(main) ? "nos " : "notre ";
    const withSauce = sauce ? " et " + (/^(?:jus|beurre|coulis)/i.test(sauce) ? "son " : "sa ") + sauce : "";    const s1 = sidesText(sides, false), sDef = sidesText(sides, true);
    const defs = defsOf(title);

    const sa = sauce ? (/^(?:jus|beurre|coulis)/i.test(sauce) ? "son " : "sa ") + sauce : "";
    const nappe = sauce ? (/^(?:jus|beurre|coulis)/i.test(sauce) ? "d'un " : "d'une ") + sauce : "";
    // Intitulé seul (« Daube provençale ») : le recopier n'apprend rien, la version simple part de la phrase du plat.
    const simple = sauce || s1 ? [
      cap(m) + withSauce + (s1 ? ", avec " + s1 : ""),
      "Aujourd'hui : " + m + withSauce + (s1 ? ", avec " + s1 : ""),
      "À l'ardoise du jour : " + m + withSauce + (s1 ? ", avec " + s1 : ""),
    ] : [i, "Aujourd'hui : " + m + ", " + lower(i), "À l'ardoise du jour : " + lower(i)];
    const soutenue = [
      "Laissez-vous tenter par " + notre + m + withSauce + (sDef ? ", à savourer avec " + sDef : "") + ". " + i,
      i + "." + (sauce ? " " + cap(sa) + " lui donne tout son caractère" + (sDef ? ", et " + sDef + " vient l'accompagner en douceur" : "") : sDef ? " " + cap(sDef) + " l'accompagne en douceur" : ""),
      "Tout le charme d'un plat de bistrot : " + m + withSauce + (s1 ? ", avec " + s1 : "") + ". Une assiette chaleureuse, à partager en famille ou entre amis",
    ];
    const compo = (sauce ? " Le tout nappé " + nappe + "." : "") + (s1 ? " En accompagnement : " + s1 + "." : "");
    const why = defs.length ? " Bon à savoir : " + defs.join(", et ") + "." : "";
    const detaillee = [
      i + "." + compo + why,
      "Dans l'assiette : " + m + withSauce + (s1 ? ", et en accompagnement " + s1 : "") + ". " + i + "." + why,
      cap(m) + withSauce + "." + (s1 ? " Le tout servi avec " + s1 + "." : "") + " " + i + "." + why,
    ];
    const at = (list) => dot(list[v % list.length]);
    return { simple: at(simple), soutenue: at(soutenue), detaillee: at(detaillee) };
  }
  return { propose };
})();
