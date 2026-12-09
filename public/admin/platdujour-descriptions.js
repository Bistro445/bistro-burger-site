"use strict";
/* Descriptions automatiques du « Plat du jour express », sans IA.
   Chaque ligne : [mot reconnu dans le nom du plat, début de phrase]. Les recettes passent avant
   les ingrédients. Les mots sont cherchés sans accents ni majuscules.
   Règle : n'écrire que ce qui est vrai par définition du plat. Jamais d'origine, de « fait maison », de
   « frais », d'allergène ni d'ingrédient que la personne n'a pas écrit. Pas de point à la fin. */
window.PlatDescriptions = (() => {
  const RECIPES = [
    // Plats végétariens, avant tout le reste
    ["veget|vegan", "Une assiette végétarienne pleine de saveurs"],
    // Desserts
    ["riz au lait", "Un dessert onctueux et réconfortant, au goût d'enfance"],
    ["creme brulee", "Une crème onctueuse sous sa fine couche de caramel craquant"],
    ["(ile|iles) flottantes?", "Un dessert léger et aérien, tout en douceur"],
    ["panna ?cotta", "Un dessert italien onctueux et tout en douceur"],
    ["tiramisu", "Un grand classique italien, onctueux et gourmand"],
    ["cheese ?cake", "Un dessert crémeux et gourmand"],
    ["mousse au chocolat", "Une mousse au chocolat légère et gourmande"],
    ["(fondant|moelleux|coulant|mi-cuit) au chocolat|brownie", "Un dessert au chocolat fondant et gourmand"],
    ["tatin$|tatin aux pommes", "Une tarte aux pommes caramélisées, fondante et gourmande"],
    ["tarte (aux (pommes|poires|fraises|fruits|abricots|framboises|figues|myrtilles)|au (citron|chocolat))", "Une tarte gourmande pour finir en douceur"],
    ["crumble", "Un dessert fondant sous sa pâte croustillante"],
    ["clafoutis", "Un dessert moelleux aux fruits, simple et gourmand"],
    ["pain perdu|brioche perdue", "Un dessert doré et moelleux, au goût d'enfance"],
    ["profiterole", "Des choux garnis et nappés, pour les gourmands"],
    ["crepe|gaufre", "Une recette dorée et gourmande"],
    ["salade de fruits", "Une assiette de fruits colorée et légère"],
    ["cafe gourmand", "Un café accompagné de ses douceurs"],
    ["burger", "Un burger généreux et gourmand"],
    // Plats mijotés
    ["hachis", "Un plat fondant et gratiné, simple et réconfortant"],
    ["pizza", "Une pizza généreuse et gourmande"],
    ["wrap|tacos|fajita|burrito|kebab", "Une recette généreuse, à savourer sans façon"],
    ["raclette|fondue savoyarde", "Un plat convivial au fromage fondant"],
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
    ["tikka|massala|masala", "Un plat aux épices douces, parfumé et généreux"],
    ["rougail", "Une spécialité réunionnaise mijotée, parfumée et relevée"],
    ["marengo", "Un classique mijoté à la tomate, tendre et savoureux"],
    ["basquaise", "Une recette ensoleillée aux tomates et aux poivrons"],
    ["joues? de (boeuf|porc|veau)", "Une viande fondante, mijotée longuement"],
    ["souris d.agneau", "Une souris d'agneau fondante, cuite longuement"],
    ["jarret", "Une pièce fondante, cuite longuement"],
    ["saute( |$)", "Un sauté tendre et savoureux"],
    ["ragout|mijote", "Un plat mijoté doucement, tendre et réconfortant"],
    ["effiloche|pulled", "Une viande effilochée, fondante et savoureuse"],
    // Gratins et plats au four
    ["lasagne", "Des couches de pâtes fondantes, gratinées au four"],
    ["parmentier", "Une garniture fondante sous une purée gratinée"],
    ["moussaka", "Un gratin d'aubergines fondantes, aux saveurs de Méditerranée"],
    ["cannelloni", "Des cannelloni généreusement garnis et gratinés au four"],
    ["tartiflette", "Un gratin montagnard généreux, au fromage fondant"],
    ["croziflette", "Un gratin de crozets généreux, au fromage fondant"],
    ["endives? au jambon", "Un gratin d'endives au jambon, simple et réconfortant"],
    ["tomates? farcie|farcis?( |$)|farcie", "Une recette farcie, généreuse et pleine de saveurs"],
    ["quenelle", "Des quenelles moelleuses, nappées de sauce"],
    // Pâtes et riz
    ["carbonara", "Des pâtes onctueuses, dans l'esprit carbonara"],
    ["bolognaise", "Un classique à la sauce tomate et à la viande, généreux et savoureux"],
    ["risotto", "Un risotto crémeux, cuit doucement"],
    ["paella", "Un plat de riz parfumé et convivial, aux saveurs d'Espagne"],
    ["gnocchi", "Des gnocchis moelleux et gourmands"],
    ["ravioli|raviole", "Des ravioles fondantes et gourmandes"],
    // Panés et fritures
    ["cordon[- ]bleu", "Un cordon bleu doré et croustillant, au cœur fondant"],
    ["milanaise", "Une escalope panée, dorée et croustillante"],
    ["fish (and|&|n) chips", "Un poisson pané, doré et croustillant"],
    ["croustillant|pane(e|s|es)?( |$)|tempura", "Une assiette dorée et croustillante"],
    ["croque", "Un croque doré, au cœur fondant"],
  ];
  // Types de plat et ingrédients : c'est le premier écrit dans le nom qui gagne (« salade au saumon » → salade).
  const MAIN = [
    ["quiche|tarte( |$)", "Une tarte dorée au four, gourmande et généreuse"],
    ["gratin", "Un gratin doré au four, fondant à l'intérieur"],
    ["spaghetti|tagliatelle|linguine|penne|rigatoni|^pates|macaroni|coquillette", "Une assiette de pâtes généreuse et gourmande"],
    ["riz cantonais|wok|nouilles|pad thai", "Une assiette parfumée, aux saveurs d'Asie"],
    ["beignets?|accras", "Des beignets dorés et croustillants"],
    // Viandes de bistrot
    ["tartare", "Un tartare de bistrot, bien assaisonné"],
    ["carpaccio", "De fines tranches assaisonnées avec soin"],
    ["boudin", "Un boudin moelleux et savoureux"],
    ["andouillette", "Une andouillette de caractère, pour les amateurs"],
    ["saucisse|merguez|chipolata|diot", "Un plat de bistrot généreux et savoureux"],
    ["bavette|entrecote|onglet|faux[- ]filet|rumsteck|steak(?! de (thon|espadon|soja))|cote de boeuf|piece de boeuf|pave de boeuf|tournedos", "Une belle pièce de viande, comme au bistrot"],
    ["magret", "Un magret savoureux et fondant"],
    ["confit d|(canard|agneau|porc|epaule|echine)( [a-z]+)? confite?( |$)", "Une viande confite, fondante et savoureuse"],
    ["travers|ribs", "Des travers fondants et gourmands"],
    ["filet mignon", "Une viande tendre et fondante"],
    ["aiguillettes", "Des aiguillettes tendres et savoureuses"],
    ["brochette", "Des brochettes gourmandes et conviviales"],
    ["roti d", "Un rôti tendre, comme au déjeuner du dimanche"],
    ["escalope", "Une escalope tendre et savoureuse"],
    ["omelette", "Une omelette moelleuse et généreuse"],
    // Poissons et fruits de mer
    ["aioli", "Un classique provençal, généreux et ensoleillé"],
    ["bouillabaisse", "Un grand classique de la cuisine provençale, aux saveurs de la mer"],
    ["brandade", "Une brandade onctueuse, aux saveurs du Sud"],
    ["moules", "Des moules généreuses, à déguster sans façon"],
    ["gambas|crevette", "Des crustacés gourmands, aux saveurs de la mer"],
    ["saint[- ]jacques", "Des Saint-Jacques délicates et fondantes"],
    ["calamar|encornet|seiche|poulpe|supion|chipiron", "Une assiette aux saveurs de la mer"],
    ["saumon", "Un saumon fondant et savoureux"],
    ["cabillaud|morue|colin|merlu|lieu|dorade|daurade|loup|thon|truite|lotte|espadon|raie|sole( |$)|poisson|maquereau|sardine", "Un poisson délicat et savoureux"],
    // Salades et soupes
    ["salade|poke|bowl", "Une assiette colorée et pleine de saveurs"],
    ["soupe|veloute|potage", "Une recette réconfortante, à savourer bien chaude"],
    // Ingrédient principal
    ["poulet|volaille|dinde|pintade|poularde|chapon", "Une volaille tendre et savoureuse"],
    ["canard", "Un canard savoureux et gourmand"],
    ["lapin", "Un lapin tendre et savoureux"],
    ["boeuf", "Un plat de bœuf généreux et savoureux"],
    ["veau", "Un plat de veau tendre et savoureux"],
    ["agneau", "Un plat d'agneau tendre et parfumé"],
    ["porc|cochon|jambon", "Un plat de porc tendre et savoureux"],
    ["legume|aubergine|courgette|champignon|poivron|lentille", "Une assiette de légumes pleine de saveurs"],
  ];
  // Plat inconnu : une phrase passe-partout, toujours la même pour un même nom.
  const OTHERS = [
    "Un plat généreux et plein de saveurs",
    "Une recette gourmande à savourer sans attendre",
    "Un plat simple et gourmand, comme on les aime au bistrot",
  ];

  // Garnitures dont l'article est connu ; les autres sont reprises telles quelles.
  const ARTICLES = [
    [/^(?:frites|potatoes|pommes|l[ée]gumes|p[âa]tes|tagliatelles|spaghettis?|haricots|lentilles|carottes|courgettes|champignons|brocolis|[ée]pinards)(?=\s|$)/i, "des "],
    [/^crudit[ée]s(?=\s|$)/i, "des "],
    [/^(?:pur[ée]e|semoule|ratatouille|polenta|salade)(?=\s|$)/i, "de la "],
    [/^(?:riz|taboul[ée]|boulgour|quinoa)(?=\s|$)/i, "du "],
    [/^(?:gratin|[ée]cras[ée]|m[ée]li-m[ée]lo)(?=\s|$)/i, "un "],
  ];
  const plain = (s) => s.toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/’/g, "'").trim();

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
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  // « à la crème de boursin », « sauce poivre » : la sauce écrite dans le nom a droit à sa phrase.
  function sauceName(title) {
    const m = title.match(/(?:^|[\s,])((?:cr[èe]me|sauce)\s+(?!fra[îi]che|br[ûu]l[ée]e|blanche|et\s|avec\s|aux?\s).+)$/i);
    return m ? lower(m[1].split(/,|\s(?:et|avec)\s/i)[0].trim()) : "";
  }
  // Garniture avec ses articles (« des frites et de la salade »), ou "" si un des mots n'est pas connu.
  function sides(rest) {
    const items = lower(rest).split(/,\s*|\s+et\s+/).map((s) => {
      const a = ARTICLES.find(([re]) => re.test(s));
      return a ? a[1] + s : "";
    });
    if (items.some((s) => !s)) return "";
    const last = items.pop();
    return (items.length ? items.join(", ") + " et " : "") + last;
  }
  // Plusieurs versions de la description, pour le bouton « Autre description ». La première est la version
  // d'origine (le plat, sa garniture, puis sa sauce) ; la dernière est la version courte. Même règle : rien d'inventé.
  function variants(title, rest) {
    if (!title.trim()) return [""];
    const i = intro(title), sauce = sauceName(title), low = rest ? lower(rest) : "", art = rest ? sides(rest) : "";
    const v = [
      i + (rest ? (art ? ", à déguster avec " + art + "." : ". Dans l'assiette : " + low + ".") : ".") +
        (sauce ? " La " + sauce + " apporte la touche de gourmandise." : ""),
      i + "." + (rest ? " Le tout servi avec " + (art || low) + "." : "") + (sauce ? " Sa " + sauce + " lui donne tout son caractère." : ""),
      "Au menu : " + lower(title) + (rest ? ", avec " + (art || low) : "") + ". " + i + ".",
      title.trim() + (rest ? " et " + low : "") + " : " + lower(i) + ".",
      i + ".",
    ];
    return [...new Set(v)];
  }
  function write(title, rest, version) {
    const v = variants(title, rest || "");
    return v[(version || 0) % v.length];
  }
  return { write, variants };
})();
