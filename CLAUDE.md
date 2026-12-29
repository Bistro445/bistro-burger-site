# Bistro Burger Gardanne — guide pour Claude

Site vitrine + espace d'administration du restaurant Bistro Burger (Gardanne), en ligne sur
`https://bistroburgergardanne.com`. Ce fichier est lu automatiquement : suis-le avant toute modification.

## Règle d'or
**Le site est en production et des clients s'en servent (réservations, plat du jour, horaires).**
Fais des changements petits,  vérifie-les avant de les envoyer, et ne casse jamais ce qui marche.
Dans le doute, demande à la personne avant d'agir. Réponds en français, simplement : la personne
n'est pas développeuse.

## Architecture
- `server.js` : serveur Express (Node ≥ 20). Sert les pages, monte chaque fichier de `api/` comme route
  (`api/orders.js` → `/api/orders`), garde en mémoire les données du site, mode maintenance, `/healthz`.
- `pages/` : **toutes les pages HTML publiques** (accueil, blog, CGV, confidentialité, mentions légales, 404, 500 : pages d'erreur à l'image du site ; la 500 s'affiche si le serveur plante sur une page, jamais pour `/api`).
- `public/` : fichiers statiques (CSS, JS, images, `admin/`, `seo/`, `app/`). Voir le piège n°1 ci-dessous.
- `api/` : fonctions serveur. `api/admin/*` exige une session admin Supabase. `api/_lib/` = code partagé.
- `lib/siteData.js` + `lib/siteDataStore.js` : lisent Supabase et fabriquent `data.generated.js` en mémoire.
- `public/hours.js` : **source unique** de la logique d'horaires (site, admin, serveur, JSON-LD Google).
- `public/script.js` : tout le JavaScript du site public. `public/styles.css` : styles.
- `public/admin/` : espace admin (un fichier JS par section). `public/seo/` : outil d'analyse SEO.
  `public/app/` : application mobile des réservations (installable).

## Où vivent les données (Supabase)
Projet Supabase "bistro-burger". Tables : `site_content` (clé/valeur JSON), `reservations`, `orders`,
`push_subscriptions`, plus les comptes admin (Authentication).
Clés de `site_content` : `burgers`, `cartes`, `plat_du_jour`, `offres`, `reservation_settings`,
`promo_popup`, `annonces`, `burger_du_moment`, `blog` (articles), `horaires`.
Le contenu se modifie **de préférence dans l'espace admin** (`/admin/`), qui enregistre puis rafraîchit le site.
Un burger (`burgers`) a `img` (image principale) et `imgs` (jusqu'à 6 images, saisies dans l'admin : ajout multiple,
flèches pour l'ordre). Le site les affiche en carrousel sur la carte du burger (défilement au doigt, flèches et points ; un clic ouvre l'image en grand, avec flèches).
`img` doit toujours rester égale à `imgs[0]` (panier et anciens contenus s'en servent).
Corbeille des images (13/11/2026) : une image retirée avec « × » dans l'admin n'est pas effacée du stockage ; son adresse
part dans `imgsTrash` (liste `{ url, at }`, 30 au plus) et l'admin propose « Restaurer ». Le site public ignore ce champ.
Les articles du blog sont dans la clé `blog` ; leur texte est écrit en dur (une mention d'horaires dans un
article ne suit pas l'éditeur d'horaires : à relire à la main).

## Compteur de consultations du blog (ajouté le 04/11/2026)
Chaque ouverture d'un article (`/blog/<slug>.html`, humain uniquement : robots, pré-chargements et rechargements de moins de
30 min par la même adresse IP ne comptent pas) ajoute 1 dans la table Supabase `blog_views` (fonction SQL
`increment_blog_view`, appelée par `lib/blogViews.js` depuis `server.js`). La table est fermée au public (RLS sans politique) :
**les chiffres ne s'affichent que dans l'admin** (Blog : sous chaque article et dans sa fiche), via `/api/admin/blog-views`
(session admin obligatoire). **Ne jamais ranger ces chiffres dans `site_content`** : tout `site_content` est recopié dans le
fichier public `data.generated.js`. Mise en service : exécuter **une seule fois** `scripts/blog-views.sql` dans Supabase
(SQL Editor). Tant que ce n'est pas fait, le compteur ne compte rien et l'admin l'indique ; le site public n'est pas affecté.

## Demandes et suivi des clics (ajouté le 20/11/2026, pour la page Noël puis le devis traiteur)
- `POST /api/demande` (api/demande.js) : formulaire public. Contrôle des champs, anti-robots (champ piège `website`,
  délai minimum `elapsed` ≥ 3 s, 5 envois par IP et par heure), enregistrement dans la table `demandes`, alerte e-mail
  aux comptes admin (modèle `adminNewDemande`), notification push, accusé de réception au client (`clientDemandeAck`,
  si Resend est configuré). `{ dryRun: true }` contrôle tout sans rien envoyer (tests). Seule origine extérieure
  autorisée (CORS) : `http://localhost:xxxx`, pour tester la maquette locale.
- `POST /api/track` (api/track.js) : compte un clic `{ page: "noel", event }` dans `page_events` (robots ignorés).
- Admin : rubrique « Demandes & Noël » (public/admin/demandes.js, api/admin/demandes.js).
- `scripts/demandes.sql` a été exécuté dans Supabase le 20/11/2026 (testé : demande enregistrée, clic compté).
- **Piège Supabase** : sur ce projet, un tableau créé par SQL n'a **aucun droit**, même pour la clé de service. Toujours
  ajouter `grant select, insert, update, delete on public.<table> to service_role;` (jamais pour anon/authenticated).
  Le compteur du blog (`scripts/blog-views.sql`) n'a jamais été exécuté (table `blog_views` absente au 20/11/2026) :
  y ajouter cette ligne de droits avant de le lancer.
- Page Noël `/noel` (`pages/noel.html`, `public/noel.css`, `public/noel.js`) : **publiée le 27/11/2026** avec les
  documents « BB-Noel-2026-Presentation-des-offres.pdf » et « BB-Carte-Cocktail-Traiteur-Hiver-26.pdf ». Textes
  modifiables dans l'admin, rubrique « Page Noël » (public/admin/noel.js, clé site_content `noel` = { visible,
  textes, docs }) : chaque `<span data-noel="clé">texte d'origine</span>` est remplacé côté serveur par
  lib/noelPage.js (route /noel de server.js) si la case est remplie dans l'admin (+ prix du menu de fêtes dans les
  données « Event »). 2 PDF à télécharger (demande du 26/11 : la présentation des offres = noel-2026-nos-offres.pdf, et la carte traiteur d'hiver = listing-traiteur-noel.pdf ; les 3 autres fichiers déposés le 26/11 ne sont plus liés) déposés depuis l'admin dans Supabase Storage, espace `site-docs` (scripts/noel-docs.sql),
  servis à adresse fixe `/noel/<fichier>.pdf` (redirection). « Page visible » décochée → /noel répond 404 (à faire
  début janvier ; retirer alors aussi /noel du sitemap, lib/siteData.js).
- Délais (décision du 26/11/2026) : la page devis traiteur est à **48 h** comme la carte traiteur (CONFIG.delayHours ; 96 h avant le 26/11) ; la page Noël suit ses fiches Noël (traiteur en entreprise **72 h**, buffet **3 jours**, emporter avant le 19 déc.) : ce sont deux offres différentes, ne pas les aligner. Zones : carte traiteur et page devis (Gardanne, Biver, Mimet, Simiane-Collongue, Meyreuil, Fuveau) ≠ fiche Noël (Gardanne, Bouc-Bel-Air, Simiane, Meyreuil, Calas, Cabriès, Gréasque, Fuveau) : pas encore tranché.

## Devis traiteur (OUVERT AUX CLIENTS depuis le 26/11/2026, après un aperçu privé le même jour)
- Liens : menu principal de toutes les pages (« Devis traiteur »), page /traiteur, sitemap. Pour recacher en urgence :
  `DEVIS_PUBLIC=false` dans Hostinger (l'aperçu admin /devis-traiteur/apercu reste possible).
- Conditions d'annulation / modification / solde : NON définies dans les CGV (qui ne couvrent que la vente à
  emporter) → le devis indique « conditions convenues avec le gérant lors de l'échange ». Ne pas inventer de conditions.
- Page `/devis-traiteur` (pages/devis-traiteur.html, public/devis-traiteur.css/.js). Le catalogue, les règles et les
  calculs sont dans **public/devis-catalogue.js**, partagé navigateur + serveur : `api/devis.js` refait tout le calcul
  à la validation (prix du navigateur ignorés), contrôle délai (48 h, heure de Paris), jours d'ouverture, minimums,
  composition et coordonnées, numérote via la fonction SQL `next_devis_numero()` (DEV-2026-0001), enregistre dans la
  table `devis`, envoie le devis au client (`clientDevis`) et une copie aux comptes admin (`adminDevis`).
- Chaque devis a sa page : `/devis-traiteur/d/<jeton>` (lib/devisDocument.js) : A4 imprimable / PDF par le navigateur,
  bouton « Je souhaite valider ce devis » → `POST /api/devis {action:"accept"}` → statut `accepte` + alerte au restaurant
  (rien n'est validé avant l'échange avec le gérant et l'acompte de 40 %).
- Admin : rubrique « Devis traiteur » (public/admin/devis.js, api/admin/devis.js) : statuts, notes, historique,
  renvoi au client, export CSV.
- **Aperçu privé** : tant que `DEVIS_PUBLIC` n'est pas `true` dans Hostinger, `/devis-traiteur` et la création de devis
  répondent 404, sauf dans un navigateur passé par `/devis-traiteur/apercu` avec une session admin (cookie signé avec la
  clé serveur Supabase, api/devis-apercu.js et api/_lib/devisAccess.js). **Le dépôt GitHub est public : ne jamais écrire
  de clé ou de lien secret dans le code.** Pour ouvrir aux clients : `DEVIS_PUBLIC=true`, retirer le bandeau
  « Aperçu privé » et le `noindex` de la page, ajouter les liens (menu, page traiteur, QR code), et remettre le compteur
  à zéro (fin de scripts/devis.sql).
- Prix : uniquement la carte « Cocktail & bouchées » (3 formules cocktail + 3 plateaux à partager ; HT ou TTC encore à
  confirmer). Les formules à prix d'EXEMPLE (`ex: true` : lunch boxes, plateaux repas, boissons, suppléments) restent
  dans devis-catalogue.js mais sont masquées (`CONFIG.showExamples: false`). Livraison sous 15 pers. : « frais à
  confirmer » (`deliveryFee.toConfirm`). Aucun code promo.
- PDF : lib/pdfDevis.js (générateur écrit à la main, SANS dépendance npm : package-lock.json ne peut pas être mis à
  jour sur ce PC sans Node). Joint à l'e-mail du client, à la copie au restaurant et au renvoi depuis l'admin ;
  téléchargeable sur `/devis-traiteur/d/<jeton>/pdf`. Logo : lib/devis-logo.jpg (JPEG sur fond vert).
- Corrections du 04/12/2026 : prénom et nom séparés dans le formulaire (la table `devis` n'a qu'une colonne `nom` :
  le serveur y range « Prénom Nom ») ; SIRET obligatoire (14 chiffres) pour une entreprise ; astérisque sur les champs
  obligatoires ; dans le devis (page et PDF), le contenu de chaque formule est écrit en paragraphe, pas en liste.
- Popup « Noël 2026 » (public/noel-popup.js) sur l'accueil et la page devis : une fois par visite, s'arrête seul
  après le 31/12/2026 ou si « Page visible » est décochée dans l'admin « Page Noël ». À retirer des 2 pages en janvier.
- Pas encore fait : relance automatique à 3 jours, versions modifiées par le restaurant, gestion du catalogue
  depuis l'admin.

## Pop-up promo de l'accueil (branché le 28/12/2026)
- Rubrique admin « Pop-up promo » (public/admin/popup.js, clé `promo_popup` = { active, badge, title, description, button_label, link, until }).
  Avant cette date, la rubrique enregistrait mais le site ne l'affichait jamais (la fenêtre ne montrait que les `offres`).
- `script.js` l'affiche sur l'accueil après 5 s, une fois par visite, si `active` est vrai et `until` (inclus, heure de Paris) non dépassé ;
  la rotation des offres continue ensuite. `link` : page du site (« /… », « /#section ») ou adresse http(s) (nouvel onglet) ; vide = pas de bouton.

## Tester les formulaires sans prévenir toute l'équipe (ajouté le 27/11/2026)
- `{ test: true }` + en-tête `Authorization: Bearer <session admin>` sur `POST /api/devis` et `POST /api/demande` (api/_lib/testMode.js) : la copie « restaurant » part seulement à l'admin qui teste, pas de push, devis numéroté `TEST-…` (le compteur DEV n'avance pas). Sans session admin : refusé (403). Supprimer ensuite les lignes TEST dans Supabase.

## Photos : relais /media/ (ajouté le 01/12/2026, pour rester sur l'offre gratuite Supabase)
- Problème constaté le 23/11/2026 : 44 photos PNG d'environ 2,2 Mo servies directement par Supabase → « Cached Egress »
  à 112 % du quota gratuit (5 Go/mois), délai de grâce jusqu'au 23/12/2026.
- `lib/mediaRelay.js` : dans les données PUBLIQUES (data.generated.js, accueil, llms.txt), les adresses
  `…supabase.co/storage/v1/object/public/site-images/<fichier>` deviennent `<SITE_URL>/media/site-images/<fichier>`.
  La route `/media/site-images/:file` (server.js) récupère la photo chez Supabase une seule fois, la convertit en WebP
  1200 px (module `sharp`, dépendance FACULTATIVE) et la garde sur le disque (`MEDIA_CACHE_DIR`, par défaut le dossier
  temporaire), avec un cache navigateur d'un an. Navigateur sans WebP → photo d'origine. Supabase injoignable →
  redirection vers la photo Supabase. L'admin lit Supabase directement : rien ne change dans les données enregistrées.
- `/healthz` affiche `mediaRelay: { enabled, webp }` ; `webp:false` = `sharp` non installé sur l'hébergeur (le relais
  marche quand même, photos non allégées).
- Interrupteur sans code : `MEDIA_RELAY=off` dans Hostinger puis redéployer → retour exact à l'ancien fonctionnement.
- Admin : `public/admin/image-optimize.js` allège chaque photo AVANT l'envoi (WebP 1200 px, qualité 0,8 ; GIF non
  touchés ; en cas d'échec, l'original part) et les envois portent `cacheControl: "31536000"` (noms de fichiers uniques).
- Les PDF de Noël (espace `site-docs`) ne passent PAS par le relais.

## Plat du jour express (admin, ajouté en décembre 2026)
- Rubrique `public/admin/platdujour-express.js`, **refaite le 09/12/2026** : formulaire fixe, dans l'ordre « Plat du jour » puis
  « Suggestions » (liste : « + Ajouter une suggestion », ✕ pour en retirer une). Chaque plat : intitulé, description, prix sur place,
  prix à emporter (+ horaire facultatif pour le plat du jour). À l'ouverture, le formulaire montre **ce qui est en ligne** ;
  « Repartir de ce qui est en ligne » efface la saisie. « Publier » écrit la même clé `plat_du_jour` que la rubrique « Plat du jour »
  (`/api/admin/content`) : intitulé et **prix sur place obligatoires** ; le prix à emporter peut rester vide pour un plat servi seulement sur place (10/12/2026 :
  « prix unique sur place », le site affiche « 22 € sur place » et la story une seule encoche) ; publier **sans aucune suggestion** est permis (10/12/2026 : l'encadré « Suggestion du jour » de l'accueil RESTE et affiche « Pas de suggestion aujourd'hui » : demande du restaurant, ne pas le faire disparaître ; script.js + lib/aiSeo.js). Le formulaire refuse une adresse e-mail dans un champ : le 10/12/2026 le remplissage automatique de Chrome a publié l'e-mail du compte dans « Horaire » (champs en autocomplete=off),
  relecture après envoi, puis lecture de l'adresse publique `/api/plat-du-jour?t=…` pour annoncer « la page d'accueil affiche déjà
  le nouveau plat ». Refus une fois si le plat a été modifié ailleurs entre-temps ; « Remettre la version précédente » (navigateur).
- **La date publiée et affichée est toujours celle du jour** (plus de choix de date). Chaque suggestion garde dans `date` le jour où elle a été
  ajoutée ou décalée (champ en plus dans `suggestions[]`, ignoré par le site public).
- « Décaler en suggestion » (bouton du plat du jour, ou « décale » dans la discussion) : le plat passe en tête des suggestions avec la date
  du jour et la case se vide. Pas de chemin inverse (demande du restaurant) : la pile « annule » de la discussion est vidée à ce moment.
- **IA pour les descriptions (10/12/2026, demande du restaurant : « plus juste »)** : « Générer les descriptions » appelle
  d'abord `api/admin/descriptions.js` : **Gemini** (Google, formule gratuite, clé `GEMINI_API_KEY`, modèle `GEMINI_MODEL`, par défaut
  `gemini-helium`) essayé en premier, puis **ChatGPT** (`OPENAI_API_KEY`, `OPENAI_MODEL`, par défaut `gpt-5.4-mini`). Clés dans
  Hostinger, **jamais dans le code ni le chat**. 3 propositions (courte, moyenne, complète) sur le modèle de la description
  écrite par le restaurant pour l'Échine de porc ; mots interdits filtrés par le serveur ; 40 demandes/heure par compte.
  **21/12/2026 (demande du restaurant)** : l'IA cherche TOUJOURS sur Google ce qu'est chaque élément du plat avant d'écrire
  (l'outil `google_search` de Gemini est refusé en 429 sur le plan gratuit : la recherche est faite par le SERVEUR, `lookupSources` : **`SERPER_API_KEY`** = résultats de Google via serper.dev, 2 500 gratuits, sinon `GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_ID`, sinon Wikipédia en secours ; Gemini tourne en réflexion « minimale », ~4 s ; ChatGPT : API Responses), sans
  reprendre les recettes trouvées en ligne ; **la version la plus complète tient en 4 lignes sur la story** (180 caractères demandés,
  au-delà de 190 écartées ; descriptions sans IA : MAX = 170). **Approche MIXTE (21/12/2026)** : l'admin demande d'abord l'IA (recherche Google + Gemini) ; si elle ne répond pas, repli sur les descriptions sans IA enrichies de définitions Google (mode: "search" : searchDefinitions, PlatDescriptions.propose(titre, version, web)). Sans clé
  (`code: "no_key"`) ou en cas d'erreur : repli automatique sur les descriptions sans IA ci-dessous.
- Descriptions sans IA (repli, gratuites) : **lexique LEX** (10/12/2026, une centaine de morceaux, poissons, accompagnements, sauces,
  fromages, définis comme « L'échine de porc est un morceau prélevé dans le cou du porc… » / « …accompagné de riz basmati, une variété
  de riz… ») + DISHES ; jusqu'à 3 propositions **sans étiquette** (plus de « Simple / Soutenue / Détaillée »),
  de la plus courte à la plus complète, écrites **sans IA** dans le navigateur (`public/admin/platdujour-descriptions.js`,
  `PlatDescriptions.propose(intitulé, version)` → tableau de textes), à partir de l'intitulé découpé en plat, sauce et
  accompagnements ; « Relancer » change de tournure. Un clic en choisit une, elle reste modifiable. **La description décrit
  uniquement le plat et son contenu** (demande du 09/12/2026) : aucune phrase d'introduction (« Au menu du jour : »,
  « nous vous proposons », « Bon à savoir : », « Laissez-vous tenter par »…).
  **Choix du restaurant le 09/12/2026 : gratuit, pas de clé payante** (une version par Claude via le serveur a été en ligne quelques
  heures puis retirée). **Aucune formule passe-partout** (« plat généreux », « savoureux », « gourmand », « plein de saveurs »,
  « à partager en famille »… retirées à la demande du restaurant le 09/12/2026). Pour enrichir : ajouter des lignes dans LEX
  (un morceau, un produit, un accompagnement) ou DISHES (ce qu'est un plat entier) ; les définitions sont coupées à la 1re virgule pour rester courtes. Plat inconnu : aucune phrase ajoutée.
  Règle du site : rien d'inventé (ni origine, ni « fait maison », ni allergène, ni ingrédient non écrit).
- Story : **une image par plat** : le plat du jour, puis chaque suggestion à part (demande répétée du restaurant le 09/12/2026 :
  jamais deux plats sur le même visuel ; onglets « Image : Plat du jour / Suggestion 1 / Suggestion 2… »). Un plat sans intitulé
  n'a pas d'image. « Enregistrer les images » les télécharge toutes ; Instagram reçoit une story par image.
- **Design des stories (règle du 10/12/2026 : « voici les modèles de visuels que tu dois utiliser, même style exactement »)** : les
  3 modèles reproduisent 3 anciennes stories du restaurant, tailles et placements relevés sur les captures (591 px de large × 1080/591).
  Ne pas réinventer de mise en page ; ne pas changer les tailles sans demande.
  - **Carte crème** (« style beige », drawCard) = story du 4 déc. « Brochette de kefta d'agneau / sauce tahini » : logo centré (559 px),
    carte crème, rubrique « LE PLAT DU JOUR EST ARRIVÉ » (suggestion : « LA SUGGESTION DU JOUR »), intitulé Rubik 800 74 px vert,
    description Geologica 33 px alignée à gauche, 2 cases de prix vertes « Sur place / À emporter » (un prix seul : une case centrée,
    demande du 10/12), pastille « Dispo aujourd'hui » sous la carte. Modèle préféré du restaurant pour le plat du jour.
  - **Fond vert** (drawGreen) = story du 25 nov. « Enchiladas aux deux viandes » : logo en haut à gauche, cercles en haut à droite,
    « Notre plat du jour » en italique, intitulé 92 px, sous-titre, trait, description (une phrase « Servi… » passe à la ligne),
    gros prix « 16€ », pastille « Dispo aujourd'hui » avec horloge ; tout aligné à gauche, pas de date. Photo facultative en haut
    (le logo passe dessus). Utilisé pour les suggestions avec photo.
  - **Annonce** (drawAnnounce) = story du 30 nov. « Couscous / 3 viandes » : tout centré, logo, date du jour en encoche crème, phrase
    d'accroche (champ « Phrase d'annonce »), intitulé 140 px, sous-titre 104 px, trait, description, gros prix + « Réservation conseillée ».
  - Commun : **l'intitulé est toujours écrit en entier** (demande du 10/12 : « son riz basmati fait partie du plat ») . **Depuis le 21/12/2026 (demande du
    restaurant : « le titre du plat, c'est tout ce que je t'envoie, ne découpe pas en titre et sous-titre ») : un seul titre, jamais
    coupé à la virgule** (splitTitle renvoie tout l'intitulé, sous-titre toujours vide) ; ne rien ajouter ni retoucher dans l'intitulé
    donné (pas de virgule ajoutée : seulement les fautes de frappe). Prix sans espace (« 16€ ») ; avec deux prix sur Fond vert/Annonce :
    gros prix sur place + « sur place / 14€ à emporter » en petit (igPrice). Le champ « Horaire » s'ajoute après « Dispo aujourd'hui »
    (dispoText) : ne jamais écrire « jusqu'à 14h » si l'horaire est vide. Tailles fixes, réduites seulement si le texte ne tient pas
    (shrink). Un texte sous les onglets décrit le modèle choisi (MODEL_NOTES).
  - Descriptions des stories : **courtes** (« faut pas que ce soit trop long », 10/12/2026) : 2 phrases, ~200 caractères, comme les
    stories modèles. Pas encore possible : mots en gras dans la description (story du Couscous).
- « Régénérer la story » : 4 intitulés de rubrique par modèle (pick() / state.variant, le 1er = celui de la story d'origine) ;
  jamais la mise en page ni le texte des plats.
  « Demander une modification » : petite discussion SANS IA (`runCommand` : prix, nom, description donnée clairement (« description : … »),
  « génère les descriptions », horaire, accroche, modèle, photo, « décale », « suggestion 1 », « annule », « aide »).
  Une consigne n'est jamais recopiée comme description. Rien n'est publié avant « Publier ».
- Brouillon (navigateur, clé `platdujour-express-v2`) : gardé seulement si la saisie diffère de ce qui est en ligne, repris seulement le même
  jour et si le plat en ligne n'a pas changé depuis.
- **Bug corrigé le 09/12/2026 (« l'ancien plat reste affiché »)** : le CDN d'Hostinger gardait `/api/plat-du-jour` en copie (jusqu'à
  20 min constatées malgré `s-maxage=15`) et l'accueil remplaçait le nouveau plat par cette copie. Maintenant `no-store` côté serveur
  et `?t=<heure>` côté `script.js`. Ne pas remettre de cache sur cette adresse.
- **Stories Instagram automatiques** (04/12/2026) : `lib/instagram.js` + `api/admin/instagram.js`, API officielle Meta
  « Instagram API with Instagram login » (graph.instagram.com, `media_type=STORIES`, JPEG uniquement). L'admin envoie le JPEG,
  le serveur le sert quelques heures à `/media/story/<aléatoire>.jpg` (Meta va le chercher), crée le conteneur, attend
  `FINISHED`, publie. Clé Meta collée une fois dans l'admin (encadré « Instagram » en bas de la rubrique), rangée dans la
  table Supabase `instagram_connexion` (scripts/instagram.sql, fermée au public) : **jamais dans le code, site_content ni le chat**.
  Valable 60 jours, renouvelée par le serveur (chaque jour s'il tourne) ; si elle expire, en générer une nouvelle chez Meta.
  **Depuis le 11/12/2026** : Meta ne propose plus la connexion Instagram aux nouvelles apps. Le serveur accepte aussi une clé
  d'**utilisateur système** de Meta Business Suite (toute clé qui ne commence pas par `IG` ; celle du 11/12 ne commençait pas par `EAA`,
  ~212 caractères ; graph.facebook.com, n'expire pas, pas de renouvellement). Champ de l'admin = zone de texte sans remplissage automatique :
  app « Bistro Burger Stories » (portefeuille business bistroburger_gardanne), utilisateur système « StoriesSite » avec accès
  Contenu à la page « Bistro Burger Gardanne » et au compte Instagram ; le compte Instagram est trouvé via `/me/accounts`.
  **Choix des stories (21/12/2026, demande du restaurant)** : plus d'envoi automatique de tout. Une case par image (plat du jour,
  suggestions), **aucune cochée au départ** ; « Publier » met le site à jour et n'envoie sur Instagram que les images cochées ;
  le bouton **« Publier sur Instagram »**, sous « Publier », envoie les images cochées seules (sans toucher au site). Rien ne part sans case cochée.
- **Message WhatsApp (21/12/2026, demande du restaurant)** : sous les boutons de l'image affichée, un champ « Message WhatsApp de cette image
  (modifiable) » + « Copier le message WhatsApp » (waMessage / renderWa / copyWa). UN message par image : salutation, « Voici le plat du jour
  chez Bistro Burger » (ou « Une suggestion du jour… »), titre exact en gras, prix, horaire s'il y en a, « N'hésitez pas à réserver ou passer
  commande. », puis coordonnées (WA_CONTACT : téléphone, adresse, site, Instagram, repris de pages/index.html). Modifiable à la main
  (gardé tant que le plat/prix ne change pas ; « Remettre le message d'origine »). **Envoi automatique vers une Chaîne WhatsApp impossible**
  (pas d'API officielle) : on copie et on colle ; ne jamais proposer d'outil non officiel (risque de bannir le numéro).
  Le bloc est AU-DESSUS de la story (très haute : dessous, il passait inaperçu). Bouton **« Publier sur WhatsApp »** (publishWa) : prévu
  mais PAS relié (demande du 21/12 : « qu'on reliera plus tard ») ; il n'envoie rien et renvoie vers « Copier ».
- `/admin/#express` ouvre la rubrique ; `/admin/#express=<base64url de {plats, date, questions}>` l'ouvre préremplie (page
  Claude privée qui rédige le texte). Un lien ne publie jamais : il faut être connecté et cliquer sur « Publier ».

## Descriptions des burgers et de la carte par IA (ajouté le 28/12/2026, demande du restaurant : « version premium »)
- Bouton « Améliorer avec l'IA » dans chaque fiche burger / plat (public/admin/fiche-ia.js → api/admin/fiche-ia.js). Modèle premium
  `gemini-4-carbon` (payant : demande une clé `GEMINI_API_KEY` avec facturation activée ; `GEMINI_PREMIUM_MODEL` pour en changer), repli
  automatique sur les modèles gratuits, l'admin affiche lequel a servi. Seules sources : la fiche + le champ « Précisions » (pas de
  recherche web). Mots et chiffres absents de la fiche refusés ; ingrédient oublié signalé. Rien n'est publié avant « Enregistrer ».

- **Présentation plutôt que liste (29/12/2026, demande du restaurant)** : pour les burgers, la carte et le burger du moment (`presentation: true`),
  l'IA présente et embellit le plat sans réciter les ingrédients (affichés dessous) ; quelques mots flatteurs admis, mais aliment, cuisson, origine
  ou « maison » absents de la fiche refusés (`invented`). Si la liste d'ingrédients est vide, le texte doit encore tous les citer (allergies).
  Offres et plat du jour gardent leurs règles strictes.
- **Ingrédients et allergènes (28/12/2026)** : bloc « Ingrédients et allergènes » dans chaque fiche burger / plat (public/admin/ingredients-ia.js ;
  serveur : fiche-ia.js, `mode: "ingredients"`, complété par le filet api/_lib/allergenes.js). Champs de la fiche : `ingredients` = [{ n, a, v }]
  (nom, allergènes présents, à vérifier) et `allergOk`. **Le site n'affiche les allergènes que si `allergOk` est vrai** (case cochée par le
  restaurant, décochée à chaque modification de la liste) ; sinon « renseignez-vous auprès de l'équipe ». Ne jamais contourner cette case.
  Affichage (demande du restaurant : pas de cellules, trop volumineux) : liste à la suite séparée par « ; », SANS pictogramme sur chaque ingrédient (demande du 29/12/2026 : trop lourd) ; à la fin, « Allergènes présents dans ce burger / ce plat / ce dessert… » (`typeDePlat`) + pictogrammes de public/allergenes.js (style « Pastel » choisi par le restaurant, dessins Lucide), `ingredientLine` dans script.js (burgers + carte), et texte pour Google dans lib/aiSeo.js.
- **Préparer toutes les fiches (29/12/2026)** : public/admin/fiches-auto.js, bouton en haut des rubriques Burgers et Carte. Prépare les fiches sans liste
  d'ingrédients dont la description contient une composition (virgule ; hors boissons, cave, menus, suppléments), reprend les allergènes des ingrédients
  déjà vérifiés ailleurs, puis relecture et publication fiche par fiche. Ne jamais cocher `allergOk` d'avance. Propositions gardées dans le navigateur.
- **Clé payante** : variable Hostinger `GEMINI_API_KEY_PAYANTE`, prioritaire sur `GEMINI_API_KEY` (gratuite) partout, via `geminiKey()` de lib/geminiModels.js.
- **Premium partout (28/12/2026)** : `lib/geminiModels.js` donne l'ordre des modèles (premium, puis standards) à fiche-ia, descriptions
  (plat du jour, suggestions) et seoArticles ; `GEMINI_PREMIUM_MODEL=off` dans Hostinger = retour aux modèles standards. Le test de visibilité
  IA garde le modèle standard. Bouton IA aussi dans Offres, Burger du moment et l'ancien écran « Plat du jour ».
- **Blog, « Améliorer cet article »** (public/admin/blog-ia.js, `improve` dans lib/seoArticles.js) : réécrit un article existant (texte, titres,
  descriptions) avec les mêmes contrôles que les brouillons ; l'article d'origine compte comme source. En arrière-plan (numéro de demande en
  mémoire). Les photos du texte sont conservées, l'adresse de l'article ne change jamais. Rien n'est publié avant « Enregistrer ».

## SEO automatique (ajouté le 21/12/2026, demande du restaurant : « un véritable système H24 »)
Décisions du 21/12/2026 : **brouillons à valider** (rien n'est publié ni modifié sans clic de l'admin), priorités = articles de blog,
santé technique, visibilité IA, position Google ; **gratuit uniquement** (Serper, Gemini 20 demandes/jour, Search Console, PageSpeed).
Plan en 5 phases ; **phases 1 et 2 faites** (3 à 5 à faire) :
- **Phase 1 – contrôle technique de nuit** : `lib/seoAuto.js` (planificateur lancé par server.js ; au démarrage + toutes les 30 min il vérifie
  si un contrôle est dû : un par nuit vers 4 h Paris, rattrapage après arrêt ; `SEO_AUTO=off` coupe tout). Le serveur visite les pages du
  sitemap : code, titre, description, canonique, H1, JSON-LD, noindex, images sans alt, liens internes cassés, plat du jour lisible (accueil,
  llms.txt), robots.txt, /healthz, et PageSpeed mobile 1 fois par semaine (limite gratuite sans clé : `PAGESPEED_API_KEY` facultative et gratuite).
  Score = 100 − 15 par problème − 3 par point à améliorer. E-mail aux admins seulement pour les NOUVEAUX problèmes. **Il ne modifie rien.**
  Admin : rubrique « SEO automatique » (public/admin/seo-auto.js, api/admin/seo-auto.js : GET état, POST {action:"run"} en arrière-plan).
  Historique dans la table `seo_runs` (scripts/seo-auto.sql, **exécuté le 21/12/2026** dans Supabase, droits service_role compris) ; sans elle, en mémoire.
- **Phase 2 – brouillons d'articles** (25/12/2026) : `lib/seoArticles.js`. Un brouillon par semaine (après 13 h Paris, jamais deux en attente ; `SEO_ARTICLES=off` coupe) ou à la
  demande (bouton + champ « Sujet »). Sujet = liste SEEDS non encore traitée (ignorée si la fiche ne contient pas les mots `needs`) ; questions Google via Serper ;
  Gemini reçoit la FICHE OFFICIELLE (llms.txt + burgers + offres + carte du site EN LIGNE) et rédige du JSON (title, seoTitle, seoDesc, excerpt, imgAlt, body HTML) ;
  `sanitizeBody` ne garde que p/h2/h3/ul/ol/li/strong/em/br et les liens internes autorisés ; `runChecks` refuse (erreur rouge, publication bloquée) : prix, horaires,
  numéros de téléphone ou chiffres d'avis absents de la fiche, « meilleur », récompenses, halal, sans gluten, bio…, dates de création, article trop court. Un
  nouvel essai est fait une fois avec les corrections. Brouillons dans `seo_runs` (kind `article`, status `a_valider`/`publie`/`rejete`, details = post + contrôles).
  Admin : aperçu Google, contrôles, texte lisible, « Modifier le texte » (revérifié), « Valider et publier » (écrit `blog` comme l'admin Blog : nouvel article en tête,
  date du jour, puis rafraîchit les données et prévient IndexNow : clé = hash public servi par `/seo-indexnow.txt`), « Rejeter ». Jamais de publication seule.
  **Non testé avec un vrai texte de Gemini** au 25/12 (Gemini indisponible : erreurs 5xx puis délais dépassés, même sur le modèle de secours `gemini-4-hydrogen`).
- **Gemini, constats du 25/12/2026** : modèle `gemini-helium` payant ≈ 1,50 $ / 1 M de jetons en entrée et 7,50 $ en sortie (page officielle, aistudio.google.com/docs/pricing) ;
  descriptions et articles essaient `gemini-4-hydrogen` (gratuit aussi) si le premier renvoie 5xx/404 ; l'API des descriptions affiche l'erreur du PREMIER fournisseur
  (Gemini), plus celle de Mistral (inactif).
- **Piège corrigé le 25/12/2026 : tâches de fond jamais démarrées sur Hostinger.** Hostinger charge `server.js` par un lanceur : `require.main === module` y est faux, donc
  le rafraîchissement des données toutes les 5 min, `instagram.maintain` et le SEO ne tournaient pas (lastDataRefresh figé sur l'heure de démarrage de /healthz).
  `startBackgroundJobs()` les lance maintenant dans tous les cas (sauf NODE_ENV=test). Vérifier : `lastDataRefresh` de /healthz doit avancer de 5 min en 5 min.
- **Originalité des brouillons** (25/12/2026, `originality()` dans `lib/seoArticles.js`) : 6 phrases de l'article cherchées entre guillemets sur Google (Serper) ; une phrase retrouvée sur un autre site = erreur rouge (publication bloquée) ; ressemblance par groupes de 5 mots avec les articles publiés et brouillons : ≥ 25 % erreur, ≥ 12 % avertissement. **Concurrents** : les 4 à 6 pages les mieux classées sur le mot-clé (liens Serper gardés dans `details.sources.links`, réseaux sociaux/avis exclus) sont lues et comparées de la même façon : ≥ 20 % erreur, ≥ 8 % avertissement. Sondage seulement (extraits Google). Action admin `originality` {text} pour tester un texte. La FAQ et les données structurées Restaurant/FAQPage existaient déjà (`lib/aiSeo.js`).
- **Phases 3 à 5** (25/12/2026) : `lib/seoVisibility.js`, une mesure par semaine (après 5 h Paris, planificateur de seoAuto ; `SEO_VISIBILITY=off` coupe ; l'IA se retente chaque jour si elle a échoué).
  Positions : 10 recherches (liste `KEYWORDS`) via Serper (gl fr, location Gardanne, 20 résultats), kind `positions`. Test IA : 5 questions à Gemini sans recherche (indicateur de notoriété, pas un classement), kind `ia`.
  Ajustements proposés (`buildProposals`) : positions faibles, marque non première, IA qui ne cite pas le site, avertissements techniques ; bouton « Rédiger un brouillon » = brouillon d'article à valider. Rien n'est appliqué seul.
  Premières positions mesurées le 25/12 : 1re place sur burger/plat du jour, 5e brasserie, 7e restaurant Gardanne, absent sur traiteur. Search Console : facultatif, demande un compte de service Google créé par l'utilisateur (non fait).

## Déploiement
Hébergeur : Hostinger (application Node.js), déploiement depuis GitHub. **Aucun environnement de test en
ligne** : tout `push` sur la branche déployée part en production après un redéploiement.
- Après un redéploiement, **vérifie `https://bistroburgergardanne.com/healthz`** : `processStartedAt` doit
  avoir changé. Le bouton "Redéployer" ne redémarre pas toujours le processus.
- Données Supabase modifiées à la main : le site les relit toutes les 5 minutes, ou tout de suite après un
  enregistrement dans l'admin.
- Variables d'environnement (jamais dans le code, jamais dans le chat) : `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `SITE_URL`, `ALERT_EMAIL` (adresse de secours des alertes, par défaut brasserie.zone.avon@gmail.com), `RECAPTCHA_SITE_KEY`/`RECAPTCHA_SECRET_KEY`, `VAPID_*`,
  `MAINTENANCE_MODE` (="true" met le site en maintenance), `PREVIEW_KEY` (accès privé via `/preview/<clé>`).
  Facultatives : `GEMINI_API_KEY` (+ `GEMINI_MODEL`, gratuit), `MISTRAL_API_KEY` (+ `MISTRAL_MODEL`, gratuit, relais quand le quota Gemini est atteint ; ajouté le 21/12/2026) et `OPENAI_API_KEY` (+ `OPENAI_MODEL`) : descriptions du plat du jour par IA, `BREVO_*` (newsletter, pas encore reliée), `GOOGLE_CSE_*`, `SERPER_API_KEY` (recherche Google des descriptions), et `RESEND_API_KEY` + `RESEND_FROM_EMAIL` (+ `RESEND_REPLY_TO`) :
  e-mails soignés par Resend : confirmation au client quand le restaurant clique sur "Confirmer" dans l'admin, et alertes
  "nouvelle réservation/commande" au restaurant. Modèles (couleurs, texte) dans `api/_lib/emailTemplates.js`, envoi dans
  `api/_lib/mailer.js`. Sans ces variables : pas d'e-mail client (l'admin le signale) et les alertes repassent par
  formsubmit.co (ancien système, simple). Plan Resend gratuit : 3 000 e-mails par mois.
  `DEPLOY_HOOK_URL` et `SEO_TOOL_PASSWORD` sont obsolètes.

## Tester avant d'envoyer
1. Relis `git diff` : seuls les changements voulus doivent y figurer.
2. Test local **sans Node** : `powershell -File scripts/serve-local.ps1` puis ouvre `http://localhost:8099/`
   (sert `pages/` + `public/`). Les appels `/api/*` n'existent pas dans ce mode (erreurs 404 normales).
   Avec Node installé, `npm install` puis `node server.js` fait tourner le vrai serveur (variables requises).
3. Contrôle la console du navigateur (aucune erreur) et le rendu sur téléphone (≈ 390–440 px) et ordinateur.
4. Après redéploiement : `/healthz`, la page modifiée, `/admin/`, et un test de réservation si on y a touché.

## Pièges connus (appris à la dure)
1. **Hostinger sert directement le contenu de `public/`**, sans passer par Express : aucun en-tête, aucune
   règle de maintenance. C'est pour cela que les pages HTML sont dans `pages/`. N'y remets jamais de HTML public.
2. Dans `script.js`, le même fichier tourne sur toutes les pages : **protège chaque élément** qui n'existe
   pas partout (un `null.addEventListener` arrête tout le script sur les pages CGV, confidentialité, mentions).
3. Ne lance pas un traitement qui utilise une constante définie plus bas dans le fichier (erreur
   "Cannot access … before initialization", cause d'un bug de l'outil SEO).
4. Fonctionnalités **masquées par CSS** en fin de `public/styles.css` : panier / commande en ligne et
   newsletter. Pour les réactiver : supprimer le bloc concerné. (La section d'accueil `#commander`,
   « Votre burger livré ou à emporter » avec appel + Uber Eats, est affichée depuis le 15/10/2026.) La politique de confidentialité a été
   modifiée en conséquence (historique git pour restaurer la mention Brevo/newsletter). Le bouton
   "Commander" lance un appel téléphonique (`tel:`).
5. Modifier de gros blocs avec `sed`/`perl` en plusieurs lignes a déjà abîmé des fichiers : préfère l'outil
   d'édition, puis relis le diff.
6. Windows : les avertissements "LF will be replaced by CRLF" sont sans gravité.
7. Horaires : ne les écris pas en dur ailleurs que dans `hours.js` (valeurs par défaut) et l'éditeur admin
   ("Horaires d'ouverture"). Le formulaire de réservation et les données Google en dépendent.
8. Supabase gratuit n'envoie que **2 e-mails par heure** (invitations, mot de passe oublié). Dans Authentication →
   URL Configuration, l'adresse du site et les redirections doivent correspondre au domaine actuel.
9. Éditeur JSON de la table Supabase : valeur > 10 240 caractères → cliquer "Load full value" ; **ne jamais
   appuyer sur Échap** ; vérifier dans l'onglet "View" que le JSON est valide avant d'enregistrer ; supprimer les
   guillemets/accolades en trop ajoutés automatiquement ; traduction Chrome désactivée. Préfère l'admin.
10. L'espace admin et l'outil SEO partagent les mêmes comptes (Supabase). Tous les comptes ont les mêmes
    droits (dont inviter et supprimer un autre admin ; pas soi-même, ni le dernier compte). Les mots de passe sont
    illisibles, par conception : on envoie un lien (rubrique Administrateurs → e-mail français via /api/admin/password-link).
    **Inscription libre désactivée dans Supabase le 25/11/2026** (« Allow new users to sign up » = off) : sinon n'importe
    qui pourrait se créer un compte et aurait tous les droits admin, car les API admin vérifient seulement la connexion.
    Ne jamais la réactiver. Les invitations depuis l'admin fonctionnent quand même.
11. Connexion sur plusieurs appareils (corrigé le 18/11/2026) : la déconnexion utilise `signOut({ scope: "local" })`
    (admin et `/app`) ; sans ce paramètre Supabase déconnecte **tous** les appareils du compte. Arrivée par un lien
    d'invitation ou « Mot de passe oublié » : l'admin impose l'écran « Choisissez votre mot de passe » avant d'entrer
    (drapeau `bb-admin-must-set-password` en sessionStorage). Changer de mot de passe déconnecte les autres appareils
    (règle de sécurité de Supabase) : ils redemandent une fois le nouveau mot de passe.

## Sécurité
- Aucun secret dans le dépôt, les commits ou le chat. Ne modifie pas les réglages d'authentification
  (Supabase Auth, mots de passe, clés) sans demander. Ne supprime pas de comptes ni de données sans accord.
- Le fichier `Acces-Admin-Bistro-Burger.pdf` (ignoré par git) contient des accès : à ne pas versionner.

## Retour arrière si quelque chose casse
- `git log --oneline` puis `git revert <commit>` (jamais de `push --force`), push, redéployer, vérifier `/healthz`.
- Besoin de masquer le site le temps de réparer : variable `MAINTENANCE_MODE=true` sur Hostinger, redéployer.
  `/admin`, `/seo`, `/app` et `/api` restent accessibles ; l'accès privé au vrai site se fait via `/preview/<PREVIEW_KEY>`.

## SEO
Articles de blog : toutes les URL `/blog/<slug>.html` utilisent le même modèle `pages/blog/article.html` (rempli en
JavaScript). Pour que Google le lise, **le serveur injecte** titre, description, canonique, données structurées et texte
de chaque article (`lib/blogSeo.js`, appelé par `server.js`) ; un article inconnu répond 404. Ne remets jamais une
canonique commune dans le modèle. Le serveur redirige aussi `www.` vers le domaine sans `www` et `/index.html` vers `/`.
Après un changement d'article, vérifier avec `curl https://bistroburgergardanne.com/blog/<slug>.html` (le `<title>`
doit être celui de l'article). Search Console : « Pages » montre ce que Google n'indexe pas et pourquoi.

Mot-clé principal de l'accueil : "restaurant à Gardanne" (titre, description, H1, premier paragraphe). Les articles
du blog suivent : H1, H2/H3, au moins 300–500 mots, mot-clé en gras dans le texte, liens internes au milieu
(pas de lien en fin d'article), aucune information inventée. Le logo contient encore "Brasserie & Burgers" :
incohérence connue avec le positionnement "restaurant".

## Vitesse (mesurée le 13/10/2026 : mobile 55 → 90 sur PageSpeed)
- **Images** : une image ajoutée doit faire au plus ~1100 px de large et ~150 Ko (JPEG qualité ~78 ou WebP). Les images sous
  la ligne de flottaison portent `loading="lazy"` ; l'image principale de l'accueil (`hero-burger.webp` + `hero-burger-800.webp`
  pour mobile) est préchargée dans le `<head>`. Ne pas remettre d'image de plusieurs centaines de Ko.
- **reCAPTCHA** : son script (~350 Ko) ne se charge que quand le formulaire approche de l'écran ou qu'on y touche (`script.js`).
- **Polices** : `<link>` + `preconnect` dans chaque page (pas de `@import` dans `styles.css`).
- **Maillage interne** : le serveur injecte les liens vers les articles dans l'accueil (`<!--BLOG_LATEST-->` dans
  `pages/index.html`) et dans la page blog (`lib/blogSeo.js`). Ne pas supprimer ce repère.

## Lisibilité par les IA et Google (ajouté le 15/10/2026)
- La FAQ et les avis de l'accueil sont dans `public/site-content.js` (source unique). **Modifier le texte là**, pas dans `script.js`.
- Le serveur (`lib/aiSeo.js`) écrit dans le code de l'accueil le plat du jour, la carte, la FAQ et les avis (les robots IA ne
  lancent pas JavaScript), plus le balisage FAQPage (réponses sans « à confirmer » uniquement). `/llms.txt` est généré avec
  les horaires et le plat du jour à jour. Ne pas déplacer les repères `pdj-*`, `burger-track`, `carte-groups`, `faq-list`, `reviews-grid`.
- Ne jamais écrire « à confirmer » dans un texte public : il est lu par les IA et recopié. Le serveur ignore automatiquement
  les prix, descriptions et notes de la carte qui contiennent « à confirmer » (accueil et `/carte`).
- Il n'y a **pas de page `/carte`** (retirée à la demande du restaurant le 16/10/2026) : la carte vit sur l'accueil (`#carte`).
  Le serveur redirige `/carte` vers `/`. Les liens « Carte sur place / à emporter » du menu sont de vrais liens `/#carte` ;
  sur l'accueil, `script.js` les garde fluides (changement d'onglet et défilement).
- Les horaires écrits dans les articles du blog sont à relire à la main : ils ne suivent pas l'éditeur d'horaires
  (corrigés le 16/10/2026 : plus de « samedi soir »).
- Les réponses FAQ « Où déjeuner à Gardanne ? » et « Servez-vous le petit-déjeuner ? » citent l'ouverture à 9h : les mettre à jour
  (public/site-content.js) si les horaires changent. Même chose pour la ligne « Services » de `lib/aiSeo.js` (llms.txt).
