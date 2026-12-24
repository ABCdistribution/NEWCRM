# Backlog priorisé — issu de l'audit du 21/10/2026

Légende : 🔴 critique · 🟠 important · 🟡 mineur. **[ACCORD]** = décision ou accord de l'utilisateur requis avant d'agir.
Rien de ce qui touche la production n'est fait sans accord explicite.

## État au 2026-12-09 (mise à jour du backlog)
Les lots 0 à 4 ci-dessous datent de l'audit du 21/10 ; vérifiés dans le code le 2026-12-09 : **les lots 0 (hors CI de déploiement), 1.3, 1.4 et 1.6 sont toujours ouverts** (pas de `.env.example`, pas d'ESLint, aucun test dans `crm-api`, Redis/Postgres publiés sur `0.0.0.0`, ni helmet ni limitation de tentatives, `GET /articles*` sans `@Roles`). Le périmètre (1.1, 1.8 et trous de la section crm-web) est à revérifier route par route avant de le déclarer fait.

**Fait depuis l'audit** : console `/admin` (APK téléchargeable, supervision des téléphones `POST /mobile/etat` + `GET /admin/appareils`), signature de release fixe de l'APK (secrets GitHub), nom `abc-crm-<version>.apk`, classes A++ / A+ (migration `20261210100000`), `clients.actif` piloté par fichier (inactifs absents des téléphones), export des commandes vers Minos (CDE), imports Minos (CLI/ART/ARB, TAR, tables PAR), import du stock depuis le dump AS400 (désactivé par défaut), synchro DeliveryFlow (désactivée par défaut), dépôt AS400 des CDJ et TAR, une photo par étape de visite, kits, DN concurrence sur prospect.

**À valider / terminer**
- Premier build APK GitHub réussi (tag `apk-20261209-2`) et job `deposer` (APK visible dans `/admin`, onglet Application mobile). Une dernière désinstallation de l'ancienne APK sera nécessaire (changement de signature).
- Supervision : l'onglet Mobile reste vide tant que la nouvelle version de l'appli n'est pas installée.
- Classes A++ / A+ : contrôle visuel web et mobile, couleur (turquoise) à valider ; 302 clients actifs sans niveau (lignes vides du fichier d'origine).
- Règle d'`actif` pour les nouveaux clients importés de Minos (aujourd'hui `true` par défaut) ; pas de filtre `actif` dans les listes web (sauf carte).
- Activer et contrôler en staging les flux désactivés par défaut : stock, CDE, DeliveryFlow, import Minos.

**À développer**
- Données : import des CDJ (dépôt fait, import à confirmer) ; format HIS inconnu ; annulation d'une commande après export non gérée ; l'appli mobile poste encore ses commandes vers l'ancien CRM.
- Sécurité : lot 1 (périmètre, limitation des tentatives, Swagger/helmet, ports Redis/Postgres, HTTPS) ; `@Roles` sur `/articles*`.
- Qualité : lot 0 (tests `crm-api`, ESLint, `.env.example`, CI de tests).
- Admin : configuration, journal d'audit, dernière connexion.
- Web : écran Alertes encore en maquette. Bordereaux de rappel : repris de l'ancien CRM en lecture seule (`packages/database/scripts/import-bordereaux` + `scripts/copy-photos-rappels.sh`, à relancer tant que la saisie se fait dans l'ancien CRM) ; pas de saisie dans le nouveau CRM.
- Hors dépôt : problème d'affichage du filtre de « Suivi des avoirs » (AB GoBack) ; guide mobile PDF (`docs/GUIDE-APP-MOBILE.pdf`) à compléter avec des captures de la vraie appli.
- Nettoyage en attente de décision : commande de test `7770001`, dossier vide `CRMAMINTEST`.

## Lot 0 — Socle de vérification (prérequis, faible risque)
| # | Tâche | Agent |
|---|---|---|
| 0.1 | Scripts racine `typecheck` / `build` / `lint` / `test` ; config ESLint des 2 projets (crm-api, crm-web) (le `next lint` actuel est cassé) | tests-qualite |
| 0.2 | Jest dans `crm-api` + premiers tests : `RolesGuard`, `resolveRole`, échappement LDAP, jeton iCal | tests-qualite |
| 0.3 | `.env.example` racine et `crm-api` (variables requises, sans secret) | backend-db |
| 0.4 | CI GitHub Actions minimale (install, db:generate, tsc, build, tests) **[ACCORD : runner interne ou non]** | tests-qualite |

## Lot 1 — Sécurité des données (le plus urgent)
| # | Gravité | Tâche | Agent |
|---|---|---|---|
| 1.1 | 🔴 | **Périmètre et rôles sur `clients`** : tout utilisateur connecté peut lire/modifier/supprimer n'importe quel client (`/clients/:id/*`) ; `?tous=1` et `?repr=` contournent le filtre. Service central de périmètre (utilisateur/secteur/région) appliqué à clients, commandes, visites, plannings, dashboard, prospects. **[ACCORD : règles de visibilité par rôle]** | backend-db |
| 1.2 | 🔴 | Lien iCal public non révocable, dérivé de `JWT_SECRET` (repli sur chaîne vide) | backend-db |
| 1.3 | 🔴 | Redis (sans mot de passe) et Postgres exposés sur toutes les interfaces dans `docker-compose.yml` **[ACCORD : touche l'infra prod]** | backend-db |
| 1.4 | 🔴 | Aucune limitation des tentatives sur `POST /auth/login` (verrouillage de comptes AD possible) | backend-db |
| 1.6 | 🟠 | Swagger `/docs` exposé en prod ; ajouter helmet ; `forbidNonWhitelisted` | backend-db |
| 1.7 | 🟠 | Uploads : limites Multer et liste blanche MIME sur les pièces jointes prospect (DoS mémoire) | backend-db |
| 1.8 | 🟠 | `GET /commandes/:id`, `POST /notifications/relance`, `POST /commandes/apk`, `/visites` sans périmètre | backend-db |
| 1.9 | 🟠 | `/auth/me` renvoie l'entité User brute (photo BYTEA) → DTO de sortie | backend-db |
| 1.10 | 🟠 | Front : encoder/valider les identifiants insérés dans les chemins API ; remplacer les redirections basées sur l'en-tête `Host` par des URL configurées | frontend-ux |
| 1.11 | 🟠 | Cookie de session sans `Secure` (HTTP interne) → HTTPS via reverse proxy **[ACCORD : infra]** | — |

## Lot 2 — Bugs et fonctionnalités incomplètes
| # | Gravité | Tâche | Agent |
|---|---|---|---|
| 2.1 | 🟠 | Le rôle changé à la main est écrasé au login par l'OU AD (contredit le commentaire « jamais rétrogradé ») **[ACCORD : quelle source fait foi ?]** | backend-db |
| 2.2 | 🟠 | Prospect passable à `GAGNE` sans conversion ; la conversion crée un client sans commercial rattaché | backend-db |
| 2.3 | 🟠 | Front : mutations qui échouent en silence (`.catch(() => undefined)`, ~40 occurrences) ; pas de `error.tsx`/`not-found.tsx` ; pas de `loading.tsx` côté ABC Sales | frontend-ux |
| 2.4 | 🟠 | ~~Lien mort `/pilotage/imports`~~ — corrigé : l'entrée du menu est remplacée par la page Administration | frontend-ux |
| 2.5 | 🟠 | ABC Pilot : aucun menu mobile | frontend-ux |
| 2.6 | 🟠 | Validation des DTO imbriqués (visite commerciale, dates, `PATCH /plannings/:id`) → plus de 500 sur entrée invalide | backend-db |
| 2.7 | 🟡 | Pages « bientôt » (paramètres, agenda), règles d'alertes stockées en `localStorage` | frontend-ux |

## Lot 3 — Intégrité et performance de la base
| # | Gravité | Tâche | Agent |
|---|---|---|---|
| 3.1 | 🟠 | Index manquants : `Commande(idRepr, dateCommande)`, `Client.idCommercial1/2`, `Planning.datePassage`, `User.regionId` (migration additive) | backend-db |
| 3.2 | 🟠 | Contraintes et transactions : unicité planning `(promoteur, client, date)`, `idApk` (course → 500), prospect/étape/notes | backend-db |
| 3.3 | 🟠 | Trigger `commande_lignes_maj_total` et CHECK « client XOR prospect » absents du schéma Prisma (perdus au `db push`) | backend-db |
| 3.4 | 🟡 | N+1 (synchro AD, dashboard), `GET /clients/fiches` sans pagination, `GET /plannings` qui écrit en lecture | backend-db |

## Lot 4 — Dette technique (après les lots 1 à 3)
- ~~Package partagé pour les 12 fichiers dupliqués~~ : résolu par la fusion en `crm-web` (un seul front, volontairement hors workspace pnpm). Reste `crm-web/src/lib/api.ts` (plus de 1 300 lignes) à découper.
- `pnpm-lock.yaml` racine : bloc d'importer orphelin `crm-helios` (environ 850 lignes, 160 paquets), présent depuis 2026-09-22. Sans effet avec `--frozen-lockfile` (vérifié avec pnpm 9.15.9 et 10 ; `deploy.sh` n'est pas bloqué), mais il force une nouvelle résolution en mode non gelé (Dockerfile `pnpm install --prod=false`). À retirer par `pnpm install --lockfile-only --ignore-scripts` (pnpm 9.15.9) dans un commit séparé, **après** le premier déploiement de crm-web : toucher `pnpm-lock.yaml` déclenche un rebuild de l'API.
- Découper `clients.service.ts` (758 lignes), `dashboard.service.ts` (618 lignes), `tournees.controller.ts`.
- Dockerfile en multi-étapes, utilisateur non-root, healthcheck API ; Dependabot.

## Dépendances entre lots
Lot 0 avant tout → 1.1 s'appuie sur les tests du 0.2 → 3.1/3.2 après 1.1 (mêmes services) → Lot 4 en dernier.
Les agents `backend-db` et `frontend-ux` peuvent travailler en parallèle (fichiers disjoints) ; deux tâches `backend-db` ne tournent pas en parallèle sur le même module.

## Décisions attendues de l'utilisateur
1. Règles de visibilité par rôle (1.1) : qui voit quels clients, commandes, visites ?
2. Source de vérité du rôle : OU de l'AD ou rôle saisi dans le CRM (2.1) ?
3. OK pour toucher `docker-compose.yml` (1.3) et préparer HTTPS (1.11) ?
4. CI : runner GitHub interne ou pas de CI pour l'instant (0.4) ?

## Administration (console ADMIN dans crm-web) — `/admin`
- **Phase 1 faite** : page à onglets (Vue d'ensemble, Utilisateurs, Organisation, Synchronisations, Contenus) ; routes API `GET /admin/apercu` et `GET /admin/organisation` (ADMIN) ; page Utilisateurs d'ABC Sales supprimée. Indicateurs en lecture seule, sans état d'alerte.
- **À venir** : Mobile (nécessite que l'application remonte version, modèle, dernière synchro), Configuration (table de paramètres), Journal d'audit (enregistrement des opérations sensibles), « dernière connexion », diagnostic par utilisateur, relance des lignes d'import en erreur.
- **À trancher** : champs pilotés par l'AD vs modifiables dans le CRM (le rôle des comptes en OU force de vente est écrasé à chaque connexion).

## crm-web (front unique) — points relevés à la vérification finale, hors périmètre du front
Rien n'est compensé côté front : les données sont filtrées par rôle ET périmètre par l'API.

**API — nouveaux trous de périmètre** (à rattacher à la famille du point 1.1 : `GET /commandes`, `/commandes/:id`, `/clients/:id` et historique ; la mention « dashboard » y est trop générique)
- `GET /dashboard/direction` non borné pour DIRECTEUR_REGIONAL : `scopeSecteur` n'est vrai que pour CHEF_SECTEUR (`dashboard.service.ts`, ~l.227). Un DR reçoit CA, classement nominatif, CA par secteur, magasins sans commande, prospection et scatter de toute la force de vente. Le borner par le périmètre de `perimetreEquipe` (regionId / directeurId du DR).
- `blocProspection` (~l.689-715) et `scatterMagasins` (~l.556-563) n'ont aucun paramètre de périmètre : pour un CHEF_SECTEUR, le bloc prospection et « Objectif vs CA réalisé — par client » (jusqu'à 300 magasins) couvrent tout le réseau.
- COMMERCIAL sans `idRepr` : `GET /dashboard/me` (`dashboard.service.ts` ~l.45-48 et 191-193) et `GET /commandes` (`commandes.service.ts` ~l.17) basculent en vue globale ; ils doivent renvoyer un périmètre vide. Le périmètre d'un ADV (pas d'`idRepr`) est à décider avec l'utilisateur.
- Clients : `POST` / `PATCH` / `DELETE /clients` sans `@Roles` (ADMIN seul ou ADMIN + DIRECTION : décision métier) ; contacts, notes, périodicité, visites commerciales, appels et emails sans contrôle de périmètre ; `findAll` accepte n'importe quel `?repr=` pour tout rôle non COMMERCIAL.
- Prospects : `scope()` renvoie « global » pour tout rôle autre que CS / DR (un COMMERCIAL lit et écrit tout prospect : pièces jointes, notes, appels, emails) ; `secteurId` et `assignedToId` sont écrits sans vérifier le périmètre de l'appelant ; `FileInterceptor('fichier')` sans `limits` (voir 1.7).
- Un endpoint qui renvoie, par promoteur du périmètre, le nombre de clients et les visites prévues / faites de la semaine remplacerait les 2 appels par promoteur de `lignesPromoteurs` (crm-web).
- Pas de moteur d'alertes côté API : l'écran Alertes de crm-web est une maquette signalée par un bandeau « Données d'exemple ».

**Déploiement de crm-web**
- Définir `TZ=Europe/Paris` dans l'environnement du processus Next. Le code de planning ne dépend plus du fuseau du serveur (`aujourdhuiParis`, `FUSEAU`), mais des formats de date sans fuseau explicite en dépendent encore.
- Les redirections de `src/lib/redirections.ts` ne servent qu'une fois l'ancien hôte ou port d'ABC Sales (3000 en développement, 3002 en production) dirigé vers crm-web (3001) ; les anciens favoris d'ABC Pilot, déjà sur 3001, arrivent directement sur crm-web. `PERMANENT` doit passer à `true` à la mise en production, une fois la table figée.
- Pour 1.11 : HSTS et `COOKIE_SECURE=true` au reverse proxy TLS, puis une CSP stricte avec nonce, à valider écran par écran.
- Pièces jointes : `serverActions.bodySizeLimit` est à 11 Mo (`next.config.ts`). À tester avec un fichier de 9 à 10 Mo derrière le middleware ; si le corps est tronqué, ajouter `experimental.middlewareClientMaxBodySize: '11mb'`.
- **Déploiement de crm-web (`scripts/deploy.sh`)** : adapté sur `dev` le 2026-11-10 : dossier `/var/www/crm-web`, port **3001**, `TZ=Europe/Paris`, `COOKIE_SECURE` normalisé en true/false et à `false` par défaut tant que la prod est en HTTP interne (ligne de journal), attente active de la libération du port, « OK » seulement si le nouveau processus a repris le port. Testé sur un banc (vrais processus sous WSL, `pnpm` factice), **jamais exécuté sur le serveur**. Il ne prend effet qu'au passage dans `main` (cron toutes les 3 minutes + `.github/workflows/deploy.yml`). Avant la fusion dans `main` :
  1. **Fusionner en deux temps.** Le premier passage après un `git merge` exécute encore l'ANCIEN script (bash garde l'ancien fichier ouvert) : il reconstruit l'API, échoue à l'étape des fronts (`next build` sans pages) et le cron suivant, 3 minutes plus tard, utilise le nouveau ; `.deployed-sha` n'avance pas entre-temps et le workflow GitHub est rouge. Pour l'éviter : faire d'abord arriver sur `main` le seul commit de `scripts/deploy.sh` (commit isolé sur `dev`, à cherry-picker : le script est identique entre `main` et `dev`), l'ancien script voit alors un diff sans front ni API, ne déploie rien et avance le marqueur ; fusionner ensuite le reste.
  2. Sur le serveur, vérifier `grep '^COOKIE_SECURE=' /var/www/.env` (valeur non secrète) : exactement `true` ou `false`. Les anciens fronts n'activaient `secure` que pour la valeur exacte `true` ; `crm-web` seul traiterait toute autre valeur comme `true` et la session serait perdue en HTTP (le script, lui, ramène ces valeurs à `false` avec un message).
  3. Le déploiement remplace l'ancien ABC Pilot sur 3001 (le script tue le processus qui l'occupe). L'ancien ABC Sales (3002) n'est **pas** arrêté : comme les dossiers sont supprimés par la fusion, ses images et fichiers `public/` répondent en erreur ; l'arrêter à la main dès que crm-web répond sur 3001.
  4. Reverse proxy (hors dépôt) : diriger l'ancien hôte d'ABC Sales vers le port 3001.
  5. `COOKIE_SECURE=true` dans `/var/www/.env` dès que HTTPS est en place (1.11).
  6. Les anciens dossiers `/var/www/crm-helios` et `/var/www/crm-promoteur` ne restent que par leurs fichiers non versionnés (`node_modules`, `.next`) : à supprimer après vérification.
  7. Surveiller la première exécution : `/home/admininfo/logs/deploy.log` et `/home/admininfo/logs/crm-web.log`.

## Décision de visibilité du 2026-11-10 (promoteurs, commandes, visites, clients)
Décision de l'utilisateur : un **promoteur peut passer sur « Toutes »** les commandes, les visites et les clients (cases « Mes … » cochées par défaut, décochables ; `?tous=1`). C'est un élargissement volontaire du périmètre de lecture, qui répond en partie à la décision attendue n° 1 (règles de visibilité par rôle) pour ces trois écrans seulement. Les fiches (`GET /commandes/:id`, `/clients/:id`) et les autres routes restent à borner (point 1.1). À noter : un promoteur sans code représentant voyait toutes les commandes par défaut ; l'écran envoie maintenant `mes=1` (aucune commande).

## Fiche produit (`/produits/[id]`) — points à décider par le propriétaire
- **Libellés de la nomenclature** : l'import Minos (`crm-api/scripts/import-articles.cjs`) ne stocke que des codes de 5 caractères (famille ACD, sous-famille ACD, famille plan, marque, gamme, famille) et 1 caractère pour le type d'article ; `Marque.nom`, `Gamme.nom` et `Famille.nom` reçoivent le code lui-même. Sur les vrais articles, la fiche affichera donc le code (« T » pour le type) au lieu de « Textile » ou « FIL MERCERIE ». Il faut importer la nomenclature `referentiels` de l'AS400 et une table de correspondance (type article, familles ACD, famille plan).
- **Stock** (mis à jour 2026-12-09 : import quotidien depuis le dump AS400 ajouté, désactivé par défaut ; reste à l'activer et à le contrôler) : ancien constat : aucun flux n'alimente `Article.stock` (l'import Minos ne l'écrit jamais). Hors démo, tous les articles affichent « 0 / Rupture », sur la fiche comme dans la liste. Prévoir un import du stock (équivalent de `ref_article_stock` de l'ancien CRM) avant de s'y fier.
- **TVA** : aucune table de correspondance dans le dépôt. La fiche affiche « Taux normal » pour le code 1 (zéros de tête ignorés), « Code n » sinon.
- **Seuil des règles de remplacement** (`ArticleSwitch.seuil`) : sens à faire valider par le métier (la fiche l'affiche comme « Seuil de la règle », au niveau de la règle et non du stock du remplaçant).
- **Accès API** `GET /articles`, `/articles/marques`, `/articles/:id` : `JwtAuthGuard` seul, sans `RolesGuard` ni `@Roles()` (règle du projet : un rôle par route). Aucun périmètre à filtrer (catalogue commun). À poser avec `audit-architecture` : `@Roles` sur les 7 rôles, sur le modèle de `search.controller.ts`.
- **Tarifs** : la fiche expose tous les codes tarif (la liste n'exposait que le premier) à tous les rôles. À confirmer avant la production si d'autres bases que « 80 » (prix d'achat, tarif net) peuvent être importées un jour.
- **Liens vers la fiche** : elle s'ouvre depuis `/produits` et la recherche du bandeau. Les libellés produit de `/qualite`, `/promos` et des lignes de `/commandes/[id]` restent du texte simple (l'identifiant est disponible : `LienProduit` ou `hrefProduit`).
- **Code-barres** : EAN-13, UPC-A (préfixé de 0) et EAN-8 valides sont dessinés comme tels ; tout autre gencode (clé fausse, autre longueur, lettres) est dessiné en Code 128, qui encode le numéro exact. Un lecteur configuré pour les seuls EAN le lira comme un Code 128 : à vérifier au scan sur un vrai poste si cet usage existe.
