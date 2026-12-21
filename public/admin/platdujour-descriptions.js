"use strict";
/* « Générer les descriptions » du Plat du jour express : jusqu'à 3 propositions sans étiquette, de la plus courte à la plus
   complète, qui décrivent UNIQUEMENT le plat et son contenu (aucune phrase d'introduction), écrites SANS IA (gratuit, aucune
   clé) à partir de l'intitulé. Chaque clic sur « Relancer » donne d'autres tournures. Sert aussi de secours quand l'IA du
   serveur (api/admin/descriptions.js : Gemini ou ChatGPT) n'est pas installée ou ne répond pas.
   10/12/2026 (« il faut que ce soit plus juste ») : LEXIQUE de définitions, sur le modèle de la description écrite par le
   restaurant : « L'échine de porc est un morceau prélevé dans le cou du porc, apprécié pour son persillage qui lui apporte du
   moelleux à la cuisson. Le plat est accompagné de riz basmati, une variété de riz à grains longs et fins, reconnue pour son
   parfum délicat et sa texture légère après cuisson. »
   Demande du restaurant (09/12/2026) : AUCUNE formule passe-partout (« généreux », « savoureux », « gourmand », « laissez-vous
   tenter », « à savourer »…). On n'écrit que l'intitulé, sa sauce, ses accompagnements, et ce qu'est un plat ou un produit
   PAR DÉFINITION. Mot inconnu : pas de phrase en plus.
   Règle du site : jamais d'origine géographique, de « fait maison », de « frais », d'allergène ni d'ingrédient non écrit.
   Pour enrichir : une ligne dans LEX (un produit, un morceau, un accompagnement) ou dans DISHES (un plat entier). */
window.PlatDescriptions = (() => {
  // LEX : [mot cherché (minuscules, sans accents ; « œ » gardé), genre, définition au singulier, au pluriel, toujours pluriel ?]
  // La définition se lit après « X est … » / « Les X sont … » et après une virgule (« de riz basmati, une variété de riz… »).
  // L'ordre compte : le plus précis d'abord (« dos de cabillaud » avant « cabillaud »).
  const LEX = [
    // Porc
    ["echines?(?: de porc)?", "f", "un morceau prélevé dans le cou du porc, apprécié pour son persillage qui lui apporte du moelleux à la cuisson", "des morceaux prélevés dans le cou du porc, appréciés pour leur persillage qui leur apporte du moelleux à la cuisson"],
    ["filets? mignons?(?: de porc| de veau)?", "m", "un morceau maigre et très tendre, prélevé dans la longe", "des morceaux maigres et très tendres, prélevés dans la longe"],
    ["travers(?: de porc)?|ribs", "m", "", "des morceaux de poitrine pris avec leurs os, dont la viande devient fondante à la cuisson", true],
    ["poitrines?(?: de porc)?", "f", "un morceau à la fois gras et charnu, qui devient fondant à la cuisson", ""],
    ["jarrets?(?: de porc| de veau| de b(?:oe|œ)uf)?", "m", "un morceau pris dans le bas de la patte, riche en tissus qui le rendent fondant après une longue cuisson", "des morceaux pris dans le bas de la patte, riches en tissus qui les rendent fondants après une longue cuisson"],
    ["joues?(?: de porc| de b(?:oe|œ)uf| de veau)?", "f", "un petit muscle très travaillé, qui devient fondant après une longue cuisson", "de petits muscles très travaillés, qui deviennent fondants après une longue cuisson"],
    // Bœuf
    ["palerons?(?: de b(?:oe|œ)uf)?", "m", "un morceau de l'épaule du bœuf, traversé d'un nerf qui le rend fondant après une longue cuisson", ""],
    ["bavettes?(?: de b(?:oe|œ)uf)?", "f", "un morceau du bas-ventre du bœuf, aux fibres longues, apprécié pour son goût prononcé", ""],
    ["onglets?(?: de b(?:oe|œ)uf)?", "m", "un morceau de bœuf tendre au goût prononcé", ""],
    ["entrecotes?", "f", "une pièce de bœuf persillée, prise entre les côtes, appréciée pour son goût et son moelleux", ""],
    ["faux[- ]filets?", "m", "un morceau de bœuf tendre, pris le long de l'échine et bordé d'une fine couche de gras", ""],
    ["rumstecks?|romstecks?", "m", "un morceau de bœuf maigre et tendre, pris en haut de la cuisse", ""],
    ["cotes? de b(?:oe|œ)uf", "f", "une pièce de bœuf épaisse, cuite avec son os, appréciée pour son persillage", ""],
    // Agneau
    ["souris d'agneau", "f", "le muscle du bas du gigot, qui devient fondant après une longue cuisson", "les muscles du bas du gigot, qui deviennent fondants après une longue cuisson"],
    ["gigots?(?: d'agneau)?", "m", "la cuisse de l'agneau, une viande tendre au goût marqué", ""],
    ["epaules? d'agneau", "f", "un morceau à la chair moelleuse, légèrement persillée", ""],
    ["cotelettes?(?: d'agneau)?", "f", "une petite côte d'agneau, tendre et peu épaisse, qui se cuit rapidement", "de petites côtes, tendres et peu épaisses, qui se cuisent rapidement"],
    ["carres? d'agneau", "m", "le morceau qui réunit les côtes premières de l'agneau, tendre et délicat", ""],
    ["colliers?(?: d'agneau)?", "m", "un morceau du cou, qui devient fondant en mijotant", ""],
    // Volaille
    ["magrets?(?: de canard)?", "m", "le filet du canard, recouvert d'une couche de gras qui le garde moelleux à la cuisson", "les filets du canard, recouverts d'une couche de gras qui les garde moelleux à la cuisson"],
    ["cuisses? de canard", "f", "un morceau charnu, à la chair goûteuse", "des morceaux charnus, à la chair goûteuse"],
    ["supremes?(?: de volaille| de poulet| de pintade)?", "m", "le blanc de la volaille, servi avec sa peau", ""],
    ["(?:blancs?|filets?) de (?:poulet|volaille|dinde)", "m", "la partie la plus maigre et la plus tendre de la volaille", "les parties les plus maigres et les plus tendres de la volaille"],
    ["cuisses? de (?:poulet|volaille)", "f", "un morceau à la chair moelleuse, qui reste juteuse à la cuisson", "des morceaux à la chair moelleuse, qui reste juteuse à la cuisson"],
    ["aiguillettes?(?: de poulet| de canard| de volaille)?", "f", "une fine lamelle prélevée le long du filet, très tendre", "de fines lamelles prélevées le long du filet, très tendres"],
    // Veau
    ["quasis?(?: de veau)?", "m", "un morceau du haut de la cuisse du veau, tendre et peu gras", ""],
    ["noix de veau", "f", "le morceau le plus tendre de la cuisse du veau", ""],
    ["tendrons?(?: de veau)?", "m", "un morceau de la poitrine du veau, qui devient fondant en mijotant", "des morceaux de la poitrine du veau, qui deviennent fondants en mijotant"],
    ["escalopes?(?: de veau| de poulet| de dinde)?", "f", "une fine tranche de viande, taillée dans un morceau tendre", "de fines tranches de viande, taillées dans un morceau tendre"],
    // Charcuterie
    ["andouillettes?", "f", "une charcuterie à base de tripes de porc", "des charcuteries à base de tripes de porc"],
    ["boudin blanc", "m", "une charcuterie fine à base de viande blanche et de lait", ""],
    ["boudin noir", "m", "une charcuterie à base de sang et de gras de porc", ""],
    ["merguez", "f", "une petite saucisse fine et épicée", "de petites saucisses fines et épicées"],
    ["saucisses?(?: de toulouse)?", "f", "une charcuterie de viande hachée et assaisonnée, présentée dans un boyau", "des charcuteries de viande hachée et assaisonnée, présentées dans un boyau"],
    ["soubressade|sobrasada", "f", "une charcuterie au paprika, à tartiner", ""],
    ["chorizo", "m", "une charcuterie au paprika", ""],
    ["coppa", "f", "une charcuterie faite à partir de l'échine de porc, salée et séchée", ""],
    ["rosette", "f", "un saucisson sec à la chair fine", ""],
    ["viande des grisons", "f", "une viande de bœuf séchée, coupée en très fines tranches", ""],
    ["jambon cru", "m", "un jambon salé puis séché lentement", ""],
    // Poissons et fruits de mer
    ["dos de cabillaud", "m", "la partie la plus épaisse du filet de cabillaud, à la chair ferme et nacrée", ""],
    ["cabillaud", "m", "un poisson blanc à la chair ferme, qui se détache en larges lamelles", ""],
    ["saumon", "m", "un poisson à la chair rose et fondante", ""],
    ["merlu", "m", "un poisson blanc à la chair fine et délicate", ""],
    ["lieu (?:noir|jaune)", "m", "un poisson blanc à la chair fine", ""],
    ["daurades?|dorades?", "f", "un poisson à la chair blanche, fine et ferme", ""],
    ["truites?", "f", "un poisson à la chair fine et délicate", ""],
    ["thon", "m", "un poisson à la chair rouge et ferme", ""],
    ["seiches?", "f", "un mollusque proche du calamar, à la chair ferme", "des mollusques proches du calamar, à la chair ferme"],
    ["encornets?|calamars?", "m", "un mollusque à la chair fine et tendre", "des mollusques à la chair fine et tendre"],
    ["poulpes?", "m", "un mollusque à la chair ferme, qui devient tendre à la cuisson", ""],
    ["moules", "f", "", "des coquillages à la chair tendre et iodée", true],
    ["gambas", "f", "", "de grosses crevettes à la chair ferme", true],
    ["crevettes", "f", "", "des crustacés à la chair fine et légèrement sucrée", true],
    ["(?:noix de )?saint[- ]jacques", "f", "", "des coquillages à la chair blanche, fine et délicate", true],
    // Accompagnements
    ["riz basmati", "m", "une variété de riz à grains longs et fins, reconnue pour son parfum délicat et sa texture légère après cuisson", ""],
    ["riz thai", "m", "une variété de riz à grains longs, au parfum délicat", ""],
    ["riz pilaf", "m", "un riz revenu dans un peu de matière grasse avant sa cuisson, pour des grains bien détachés", ""],
    ["risotto", "m", "un riz cuit doucement dans un bouillon ajouté petit à petit, jusqu'à une texture crémeuse", ""],
    ["polenta", "f", "une préparation à base de semoule de maïs", ""],
    ["semoule", "f", "une préparation à base de blé dur", ""],
    ["boulgour", "m", "du blé dur précuit puis concassé, à la texture légèrement ferme", ""],
    ["quinoa", "m", "une petite graine à la texture légère", ""],
    ["lentilles", "f", "", "des légumineuses qui gardent leur tenue à la cuisson", true],
    ["pois chiches", "m", "", "des légumineuses à la texture fondante", true],
    ["haricots verts", "m", "", "de fines gousses vertes, tendres et croquantes", true],
    ["gratin dauphinois", "m", "des pommes de terre en fines tranches, cuites au four dans de la crème", ""],
    ["ecrase(?: de pommes? de terre)?", "m", "des pommes de terre écrasées à la fourchette, plus rustiques qu'une purée", ""],
    ["puree(?: de pommes? de terre)?", "f", "une préparation de pommes de terre écrasées, lisse et onctueuse", ""],
    ["aligot", "m", "une purée de pommes de terre mélangée à du fromage, qui devient filante", ""],
    ["pommes de terre sautees", "f", "", "des morceaux de pommes de terre dorés à la poêle", true],
    ["pommes? grenailles?", "f", "", "de petites pommes de terre à la peau fine", true],
    ["potatoes", "f", "", "des quartiers de pommes de terre assaisonnés et dorés", true],
    ["frites", "f", "", "des bâtonnets de pommes de terre frits", true],
    ["ratatouille", "f", "un mélange de légumes cuits doucement", ""],
    ["tagliatelles?", "f", "", "des pâtes en longs rubans plats", true],
    ["linguines?", "f", "", "des pâtes longues et légèrement aplaties", true],
    ["trofies?", "f", "", "de petites pâtes courtes et torsadées", true],
    ["pennes?", "f", "", "des pâtes courtes en forme de tube, coupées en biseau", true],
    ["gnocchis?", "m", "", "de petites boules de pâte à base de pomme de terre", true],
    ["coquillettes", "f", "", "de petites pâtes courtes et coudées", true],
    // Sauces, fromages, aromates
    ["bearnaise", "f", "une sauce au beurre et aux jaunes d'œufs, parfumée à l'estragon", ""],
    ["aioli", "m", "une sauce à l'ail et à l'huile d'olive", ""],
    ["persillade", "f", "un mélange d'ail et de persil", ""],
    ["pesto", "m", "une sauce au basilic et à l'huile d'olive", ""],
    ["tapenade", "f", "une préparation à base d'olives", ""],
    ["encre de seiche", "f", "l'encre naturelle de la seiche, qui colore les pâtes en noir", ""],
    ["truffe", "f", "un champignon rare au parfum puissant", ""],
    ["herbes de provence", "f", "", "un mélange d'herbes aromatiques séchées", true],
    ["gorgonzola", "m", "un fromage à pâte persillée, doux et crémeux", ""],
    ["roquefort", "m", "un fromage de brebis à pâte persillée", ""],
    ["parmesan", "m", "un fromage à pâte dure, au goût prononcé", ""],
    ["maroilles", "m", "un fromage à pâte molle et à croûte lavée, au goût prononcé", ""],
    ["reblochon", "m", "un fromage à pâte pressée, fondant et crémeux", ""],
    ["comte", "m", "un fromage à pâte pressée cuite, au goût fruité", ""],
    ["saint[- ]marcellin", "m", "un petit fromage à pâte molle, crémeux", ""],
  ];
  // Ce qu'est le plat, par définition (sans adjectif flatteur), quand le LEX ne le connaît pas. Le premier mot trouvé gagne.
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
    ["ragout|mijote", "Un plat mijoté doucement"],
    ["lasagne", "Des couches de pâtes et de garniture, gratinées au four"],
    ["moussaka", "Un gratin d'aubergines, à la grecque"],
    ["tartiflette", "Un gratin de pommes de terre, à la savoyarde"],
    ["bolognaise", "Une sauce à la tomate et à la viande hachée"],
    ["paella", "Un plat de riz à l'espagnole"],
    ["bouillabaisse", "Une soupe de poissons à la provençale"],
    ["milanaise", "Une escalope panée"],
    ["confit", "Une viande cuite lentement dans sa graisse"],
    ["brochette", "Des morceaux enfilés sur une pique, puis cuits"],
    ["tatin", "Une tarte aux pommes caramélisées, cuite à l'envers"],
    ["tiramisu", "Un dessert italien au café"],
    ["creme brulee", "Une crème recouverte d'une fine couche de sucre caramélisé"],
    ["riz au lait", "Du riz cuit doucement dans du lait, servi en dessert"],
  ];
  // Garnitures dont l'article est connu : [mot, article indéfini, article défini].
  const ARTICLES = [
    [/^(?:frites|potatoes|pommes|(?:petits\s+)?l[ée]gumes|p[âa]tes|tagliatelles|spaghettis?|haricots|lentilles|carottes|courgettes|champignons|brocolis|[ée]pinards|crudit[ée]s|gnocchis|linguine|penne|trofie|coquillettes|pois)(?=\s|$)/i, "des ", "les "],
    [/^(?:pur[ée]e|mousseline|semoule|ratatouille|polenta|salade|po[êe]l[ée]e|fondue)(?=\s|$)/i, "de la ", "la "],
    [/^(?:riz|taboul[ée]|boulgour|quinoa)(?=\s|$)/i, "du ", "le "],
    [/^(?:gratin|[ée]cras[ée]|m[ée]li-m[ée]lo|risotto|aligot)(?=\s|$)/i, "un ", "le "],
  ];
  const plain = (s) => s.toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'").trim();
  // Comme plain(), mais de même longueur que le texte d'origine (pour en recopier un morceau tel qu'il est écrit).
  const sameLen = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'");
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const dot = (s) => s.replace(/\s+/g, " ").trim().replace(/[.\s]*$/, ".");
  const has = (t, word) => new RegExp("(?:^|[^a-z])(?:" + word + ")").test(t);
  const VOWEL = /^[aeiouyhâàéèêëîïôûœ]/i, H_ASPIRE = /^h(?:aricot|achis|omard)/i;
  const plural = (main) => /^(?:\S+[sx])(?:\s|$)/i.test(main.trim()) && !/^(?:\S*(?:ss|us|is|os|as|ux))(?:\s|$)/i.test(main.trim());
  const joinList = (items) => { const a = items.slice(), last = a.pop(); return a.length ? a.join(", ") + " et " + last : last || ""; };

  // Mots du LEX trouvés dans un morceau d'intitulé, dans l'ordre du texte : { e, at, end, slice, pl }.
  function findLex(text) {
    const t = sameLen(text), all = [], found = [];
    LEX.forEach((e) => {
      const m = new RegExp("(?:^|[^a-zœ])(" + e[0] + ")(?![a-zœ])").exec(t);
      if (!m) return;
      const at = m.index + m[0].length - m[1].length;
      all.push({ e, at, end: at + m[1].length });
    });
    // Le mot le plus long gagne (« encre de seiche » plutôt que « seiche »).
    all.sort((a, b) => (b.end - b.at) - (a.end - a.at)).forEach((f) => {
      if (found.some((g) => f.at < g.end && f.end > g.at)) return;
      f.slice = text.slice(f.at, f.end);
      f.pl = !!f.e[4] || plural(f.slice);
      found.push(f);
    });
    return found.sort((a, b) => a.at - b.at);
  }
  const defOf = (f) => (f.pl ? f.e[3] || "" : f.e[2] || "");
  const article = (f) => (f.pl ? "les " : VOWEL.test(f.slice) && !H_ASPIRE.test(f.slice) ? "l'" : f.e[1] === "f" ? "la " : "le ");
  // « L'échine de porc est un morceau… » / « Les herbes de Provence sont un mélange… »
  // Demande du 10/12/2026 (« les descriptions, faut pas que ce soit trop long », modèle : les anciennes stories, 2 phrases) :
  // on ne garde que le début de la définition, jusqu'à la 1re virgule (« un morceau prélevé dans le cou du porc »).
  const shortDef = (f) => defOf(f).split(", ")[0];
  const sentence = (f) => (defOf(f) ? cap(article(f) + lower(f.slice)) + (f.pl ? " sont " : " est ") + shortDef(f) + "." : "");
  // 4 lignes au plus sur la story pour la version la plus complète (demande du 21/12/2026 ; ≈ 45 caractères par ligne).
  const MAX = 170;

  // Définition du plat principal (cherchée dans le plat seul, pas dans la garniture), ou "".
  function definition(main) {
    const t = plain(main);
    const d = DISHES.find(([word]) => has(t, word));
    return d ? d[1] : "";
  }
  // « Paupiette de porc, sauce à la soubressade et polenta crémeuse » → plat, sauce, garnitures.
  // « … marinées à l'ail et aux herbes de Provence » reste d'un seul tenant (« et aux … » continue le plat).
  function split(title) {
    const raw = title.replace(/\s+/g, " ").trim().split(/\s*,\s*|\s+(?:et|avec|accompagn[ée]e?s? d[e'’]|servie?s? avec)\s+/i).filter(Boolean);
    const parts = [];
    raw.forEach((x) => { if (parts.length && /^(?:aux?|à|a la|de|du|des|d['’])\s?/i.test(x)) parts[parts.length - 1] += " et " + x; else parts.push(x); });
    const main = parts.shift() || "";
    let sauce = "";
    const sides = [];
    parts.forEach((x) => {
      if (!sauce && /^(?:sauce|cr[èe]me|jus|beurre|coulis)\b/i.test(x)) sauce = lower(x);
      else sides.push(lower(x));
    });
    return { main, sauce, sides };
  }
  // « son riz basmati » → « riz basmati » (l'accompagnement sans article ni possessif).
  const bare = (s) => s.replace(/^(?:son|sa|ses|leur|leurs|le|la|les|l['’]|du|de la|de l['’]|des|un|une)\s*/i, "");
  const indef = (s) => { const a = ARTICLES.find(([re]) => re.test(s)); return (a ? a[1] : "") + s; };
  const deForm = (s) => (VOWEL.test(s) && !H_ASPIRE.test(s) ? "d'" : "de ") + s;

  // version : 0, 1, 2… chaque relance change de tournure. Renvoie jusqu'à 3 descriptions différentes (tableau),
  // de la plus courte à la plus complète. Demande du 09/12/2026 : la description décrit le plat et son contenu, rien
  // d'autre (pas de « Au menu du jour : », « nous vous proposons », « Bon à savoir : »…) et pas d'étiquette au-dessus.
  // web (facultatif) : phrases de définition trouvées sur Google pour les éléments que le lexique ne connaît pas
  // ([{ term, sentence }], fournies par /api/admin/descriptions en mode « search » : descriptions sans IA + recherche Google).
  function propose(title, version, web) {
    const v = version || 0;
    const parts = split(title);
    let { main, sauce } = parts;
    const rawSides = parts.sides;
    if (!main) return [];
    // « Magret de canard sauce au miel » (sans virgule) : la sauce est quand même reconnue.
    // Pas après « à la », « au »… : « Linguine à la crème de gorgonzola » garde « à la crème… » dans le plat.
    const inSauce = !sauce && /\s((?:sauce|cr[èe]me|jus|beurre|coulis)\s.+)$/i.exec(main);
    if (inSauce && /(?:^|\s)(?:à la|a la|au|aux|à l['’]|de|d['’]|en)$/i.test(main.slice(0, inSauce.index))) inSauce.length = 0;
    if (inSauce && inSauce[1]) { sauce = lower(inSauce[1]); main = main.slice(0, inSauce.index).trim(); }
    // « Moules frites » : deux produits côte à côte → le second est l'accompagnement (pas « elles sont frites »).
    const pair = findLex(main);
    if (pair.length > 1 && pair[0].at === 0 && !main.slice(pair[0].end, pair[1].at).trim()) {
      rawSides.unshift(main.slice(pair[1].at).trim());
      main = main.slice(0, pair[0].end).trim();
    }
    // « sauce au cèpe mousseline de butternut » (sans virgule) : l'accompagnement est séparé de la sauce.
    const sideStart = /\s+((?:mousseline|pur[ée]e|gratin|[ée]cras[ée]|risotto|polenta|riz|pommes|po[êe]l[ée]e|ratatouille|semoule|tagliatelles|frites|(?:petits\s+)?l[ée]gumes?)\b.*)$/i.exec(sauce);
    if (sauce && sideStart && sideStart.index > 0) { rawSides.unshift(lower(sideStart[1])); sauce = sauce.slice(0, sideStart.index).trim(); }
    // « petit légume d'antan » : au singulier dans l'intitulé, mais on parle de petits légumes.
    const sides = rawSides.map((s) => bare(s.replace(/\bpetit l[ée]gumes?\b/i, "petits légumes")));
    const many = plural(main), m = cap(lower(main));
    const masc = sauce && /^(?:jus|beurre|coulis)/i.test(sauce);
    // « Aiguillettes de poulet et LEUR crème », « Paupiette et SA sauce », « Pavé et SON beurre blanc ».
    const withSauce = sauce ? " et " + (many ? "leur " : masc ? "son " : "sa ") + sauce : "";
    const uneSauce = sauce ? (masc ? "un " : "une ") + sauce : "";
    const s1 = joinList(sides.map(indef));
    const all = [uneSauce, s1].filter(Boolean).join(" et ");

    // Définitions web : seulement pour les éléments que le lexique ne connaît pas déjà.
    const lexSeen = findLex(title).map((f) => plain(f.slice));
    const webAll = (Array.isArray(web) ? web : []).filter((w) => w && w.sentence && w.term && !lexSeen.some((s) => s.includes(plain(w.term)) || plain(w.term).includes(s)));
    const webMain = webAll.find((w) => plain(main).includes(plain(w.term))) || null;
    const webExtra = webAll.filter((w) => w !== webMain).map((w) => w.sentence);
    // 1. Le plat : définition du LEX (« L'échine de porc est… ») + ce que l'intitulé ajoute (« Elle est préparée au caramel. »).
    const lexMain = findLex(main);
    const head = lexMain.find((f) => f.at === 0 && defOf(f)) || (lexMain[0] && !definition(main) && defOf(lexMain[0]) ? lexMain[0] : null);
    let platText = "", extras = [];
    if (head) {
      platText = sentence(head);
      const fem = head.e[1] === "f", pron = head.pl ? (fem ? "Elles sont" : "Ils sont") : fem ? "Elle est" : "Il est";
      const rest = main.slice(head.end).replace(/^[\s,]+/, "").trim();
      const first = (rest.split(/\s+/)[0] || "").toLowerCase();
      if (rest && /^[a-zàâçéèêëîïôûùüÿœ'-]+(?:é|ée|és|ées|i|ie|is|ies|it|ite|its|ites|u|ue|us|ues)$/i.test(first) && !/^(?:au|aux|du|de|des)$/.test(first)) {
        // « rôti » seul : « Il est servi rôti. » (et non la phrase sèche « Il est rôti. »)
        platText += " " + pron + (/^\S+$/.test(rest) ? " servi" + (fem ? "e" : "") + (head.pl ? "s" : "") + " " : " ") + rest + ".";
      } else if (rest && /^(?:aux?|à|a|en|façon)\s/i.test(rest + " ")) {
        platText += " " + pron + " préparé" + (fem ? "e" : "") + (head.pl ? "s" : "") + " " + rest + ".";
      }
      // Produits cités dans le reste du plat (« aux herbes de Provence ») : expliqués dans la version complète.
      extras = lexMain.filter((f) => f !== head && f.at >= head.end).map(sentence);
    } else {
      // « Brochette d'agneau : des morceaux enfilés sur une pique, puis cuits. » (l'intitulé garde « d'agneau »).
      const d = definition(main);
      platText = d ? m + " : " + lower(d) + "." : dot(m);
      extras = lexMain.map(sentence);
      // Plat inconnu du lexique : la définition trouvée sur Google pour son nom remplace la simple répétition du titre.
      if (!d && !lexMain.length && webMain) platText = webMain.sentence;
    }
    // 2. La sauce, et ce qu'est son produit (« La soubressade est une charcuterie au paprika, à tartiner. »).
    const sauceText = sauce ? " Le tout est nappé d'" + uneSauce + "." : "";
    const sauceDefs = sauce ? findLex(sauce).map(sentence) : [];
    // 3. Les accompagnements, avec leur définition dans la version complète.
    const sideLex = sides.map((s) => findLex(s)[0] || null);
    const sideWords = [
      (list) => "Le plat est accompagné " + joinList(list.map((x) => deForm(x))),
      (list) => "En accompagnement : " + joinList(list.map(indef)),
      (list) => "Le tout est servi avec " + joinList(list.map(indef)),
    ];
    const phrase = sideWords[v % 3];
    const sidesShort = sides.length ? " " + phrase(sides) + "." : "";
    let sidesFull = sidesShort;
    if (sides.length === 1 && sideLex[0] && defOf(sideLex[0])) sidesFull = " " + phrase(sides) + ", " + shortDef(sideLex[0]) + ".";
    else if (sides.length > 1) sidesFull = sidesShort + sideLex.filter(Boolean).map((f) => " " + sentence(f)).join("");

    const medium = platText + sauceText + sidesShort;
    // Version complète : les définitions en plus (sauce, produits cités) seulement tant que le texte reste court.
    let complete = platText + sauceText + sidesFull;
    sauceDefs.concat(extras, webExtra).filter(Boolean).forEach((x) => { if ((complete + " " + x).length <= MAX) complete += " " + x; });
    const short = sauce || s1
      ? [m + withSauce + (s1 ? ", avec " + s1 : ""), m + (all ? ", avec " + all : ""), m + withSauce + (s1 ? ". En accompagnement : " + s1 : "")][v % 3]
      : platText;

    const out = [];
    // Espace insécable avant « : » (jamais en début de ligne, ni dans l'admin ni sur le site).
    [short, medium, complete].map((x) => dot(x).replace(/ :/g, " :")).forEach((x) => { if (x.length > 1 && !out.includes(x) && out.length < 3) out.push(x); });
    // Du plus court au plus complet ; rien de plus long que MAX (sauf s'il n'y a rien d'autre).
    const kept = out.filter((x) => x.length <= MAX + 20);
    return (kept.length ? kept : out.slice(0, 1)).sort((a, b) => a.length - b.length);
  }
  return { propose };
})();
