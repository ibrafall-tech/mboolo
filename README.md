# Mboolo — vos tontines, tenues avec soin

**Mboolo** (wolof : *l'ensemble, le collectif*, comme dans « Mbooloo mooy doole », l'union fait la force) est une application web progressive (PWA) pour organiser une ou plusieurs tontines : membres, cotisations, paiements partiels, ordre des bénéficiaires, distributions, historique traçable, rapports et exports. Elle fonctionne sur smartphone, tablette et ordinateur, **même sans connexion**.

> Mboolo est un **outil de suivi**. Elle ne détient pas d'argent, ne garantit aucun paiement et n'effectue aucune transaction avec Wave, Orange Money ou une banque. Les paiements sont saisis à la main.

[![CI](https://github.com/ibrafall-tech/mboolo/actions/workflows/ci.yml/badge.svg)](https://github.com/ibrafall-tech/mboolo/actions/workflows/ci.yml)

**Essayer : [mboolo-sn.vercel.app](https://mboolo-sn.vercel.app)** — choisissez « Découvrir avec un exemple » pour parcourir des données fictives, puis installez l'app sur votre écran d'accueil (Plus → Aide et installation).

## Aperçu

Captures réalisées sur la version en ligne avec le jeu de démonstration : **toutes les données sont fictives**.

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/02-accueil.png" alt="Accueil : la tontine la plus urgente, ce qu'il reste à recevoir et les cotisations à suivre" width="260"><br><sub><b>Accueil</b> — l'essentiel du jour</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/03-tontine.png" alt="Détail d'une tontine tournante : tour en cours, collecte confirmée, prochain bénéficiaire" width="260"><br><sub><b>Une tontine</b> — le tour en cours</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/04-cotisation-partielle.png" alt="Saisie d'une cotisation de 12 000 FCFA sur 20 000 : paiement partiel, reste 8 000 FCFA" width="260"><br><sub><b>Encaisser</b> — même un paiement partiel</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/05-beneficiaires.png" alt="Ordre de passage des bénéficiaires : tours distribués, à distribuer et à venir" width="260"><br><sub><b>Bénéficiaires</b> — l'ordre de passage</sub></td>
    <td align="center"><img src="docs/screenshots/07-agenda.png" alt="Agenda : échéances à régulariser et distributions" width="260"><br><sub><b>Agenda</b> — échéances et retards</sub></td>
    <td align="center"><img src="docs/screenshots/06-rapports.png" alt="Rapports : attendu, reçu, versé en avance, reste à recevoir" width="260"><br><sub><b>Rapports</b> — des totaux qui se rapprochent</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/01-bienvenue.png" alt="Écran de bienvenue de Mboolo" width="260"><br><sub><b>Bienvenue</b> — sans compte, sans connexion</sub></td>
    <td align="center"><img src="docs/screenshots/08-installation.png" alt="Aide à l'installation sur iPhone et Android" width="260"><br><sub><b>Installation</b> — iPhone et Android</sub></td>
    <td></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/09-ordinateur.png" alt="Mboolo sur grand écran : navigation latérale et tontines en cours" width="860"><br><sub><b>Sur ordinateur</b> — la même application, en colonne latérale</sub></p>

Les captures se régénèrent avec `node scripts/screenshots.mjs` (Playwright, données de démonstration).

---

## Sommaire

1. [Fonctionnalités](#fonctionnalités)
2. [Choix de conception](#choix-de-conception)
3. [Technologies](#technologies)
4. [Installation et démarrage](#installation-et-démarrage)
5. [Tests](#tests)
6. [Build et déploiement](#build-et-déploiement)
7. [Installer l'application sur un téléphone](#installer-lapplication-sur-un-téléphone)
8. [Données, synchronisation et backend](#données-synchronisation-et-backend)
9. [Architecture du code](#architecture-du-code)
10. [Limites connues](#limites-connues)

---

## Fonctionnalités

| Domaine | Ce que fait Mboolo |
|---|---|
| **Accueil** | Salutation, date, tontine la plus urgente mise en avant (tour en cours, échéance, collecte confirmée / attendue, reste à recevoir, prochain bénéficiaire), aperçu financier, cotisations à suivre avec encaissement en un geste, prochaines échéances, dernières opérations. |
| **Tontines** | Trois fonctionnements : **tournante** (prioritaire), **épargne collective** (objectif, retraits autorisés ou non), **personnalisée** (fréquence journalière à mensuelle, avec ou sans bénéficiaire). Création guidée en 5 étapes avec récapitulatif et aperçu du premier tour. Suspendre, reprendre (avec décalage des échéances), clôturer, rouvrir. |
| **Membres** | Ajout, modification, désactivation, réactivation ; fiche avec historique des cotisations et distributions reçues. Un membre désactivé reste dans l'historique. Un membre n'a pas besoin de compte. |
| **Cotisations** | Saisie en quelques secondes : le reste dû est pré-rempli, le moyen de paiement est mémorisé. Statuts : à payer, partiellement payé, payé, en retard (avec tolérance configurable), dispensé (motivé), à vérifier (jamais compté comme reçu). Paiement en avance réparti sur les tours suivants. « Annuler » immédiat après saisie. |
| **Bénéficiaires** | Ordre de passage, tirage au sort **reproductible** (graine enregistrée), modification motivée et tracée des seuls tours non distribués, distribution enregistrée manuellement (jamais automatique), montant prévu et montant remis conservés. |
| **Agenda** | Vue chronologique (avec « à régulariser ») et vue mensuelle. |
| **Historique** | Journal chronologique : qui, quand, quoi, valeurs avant/après. Annulations et rectifications liées entre elles ; rien n'est supprimé en silence. |
| **Rapports** | Attendu à date, reçu, reste, retards, à vérifier, distribué, solde comptable expliqué ; graphique par tour ; tableaux par période et par membre. |
| **Exports** | Rapport financier PDF, historique CSV, membres CSV, rapport par tour CSV (séparateur `;`, UTF-8 avec BOM pour Excel). Sauvegarde complète JSON et restauration contrôlée (vérification du fichier, aperçu, confirmation, sauvegarde automatique préalable de l'état actuel). |
| **Rappels** | Calculés sur l'appareil : retards, échéances proches (délai réglable), distributions à enregistrer, versements à vérifier. Notification locale facultative, au plus une par jour, demandée uniquement depuis les paramètres. |
| **Démonstration** | Jeu de données fictif (4 tontines, prénoms sénégalais) clairement signalé par un bandeau permanent ; « Repartir à zéro » en un geste. |

## Choix de conception

### Nom
Trois pistes étudiées : **Mboolo** (le collectif), **Weer** (« mois / lune » : la régularité), **Lëkkoo** (« être liés »). *Mboolo* a été retenu : court, prononçable en français comme en wolof, porteur de l'idée de groupe. Une recherche web indicative (décembre 2026) n'a pas trouvé d'application de tontine portant ce nom ; **ce n'est pas une vérification juridique** : une recherche d'antériorité (OAPI, INPI, stores) reste nécessaire avant tout dépôt.

### Identité
- **Symbole** : cinq segments disposés en cercle (les membres, le tour qui revient) autour d'un point terre cuite (la cagnotte commune). Lisible à 16 px. Fichiers : `public/favicon.svg`, `src/assets/symbol.svg`, icônes PNG générées par `scripts/icons.mjs` (192, 512, maskable 512, Apple 180, favicon 32).
- **Couleurs** : ivoire `#F7F5EF`, vert profond `#244E43` (confiance), vert sauge `#477A65`, terre cuite `#C77B5C` en accent rare, et `#A0553A` pour le texte d'alerte. Le gris chaud de départ (`#777C74`) a été assombri en `#5F655D` pour atteindre le contraste AA sur ivoire.
- **Typographie** : *Figtree* (texte, très lisible sur mobile) et *Fraunces* (titres et montants, chaleureuse et premium). Polices **embarquées localement** (`@fontsource-variable`), disponibles hors ligne.
- **Hiérarchie** : sur l'accueil, seule la tontine la plus urgente reçoit le fond vert ; le reste est sobre. Les statuts sont toujours portés par une icône **et** un libellé, jamais par la couleur seule.

### Navigation
Barre inférieure à 5 éléments sur mobile : **Accueil · Tontines · [+ Enregistrer] · Agenda · Plus**. Le bouton central, à portée de pouce, ouvre les actions fréquentes ; sur la page d'une tontine, il la présélectionne. Sur grand écran, la barre devient une colonne latérale. Les 22 écrans demandés sont regroupés : onglets dans chaque tontine (tour en cours, bénéficiaires, membres, historique, réglages), feuilles inférieures pour les saisies, et le menu « Plus » pour le reste.

### Règles financières (hypothèses documentées)
- Montants en **entiers** (francs CFA, XOF, sans décimales) ; aucune arithmétique flottante. Calculs centralisés et testés dans `src/domain/ledger.ts`.
- Seules les opérations **confirmées** comptent. « À vérifier » et « annulée » ne sont jamais comptées comme reçues.
- **Attendu à date** = tours dont l'échéance est atteinte : on ne réclame pas une cotisation future.
- Un retard est compté après l'échéance + la tolérance (2 jours par défaut, réglable).
- **Solde comptable** = reçu − distribué − retraits ± ajustements. Toujours présenté comme un calcul, pas comme l'argent disponible.
- Chaque période garde un **instantané** (montant attendu, membres concernés). Changer le montant crée une nouvelle version des règles appliquée aux seuls tours sans opération.
- Ajouter un membre à une tontine tournante ajoute **un tour en fin de cycle**. Le désactiver le retire des tours à venir où il n'a rien versé ; s'il devait encore recevoir, son tour reste visible pour être réattribué ou retiré (motif requis).
- Pénalités : désactivées par défaut, purement indicatives ; aucun frais ni intérêt n'est créé automatiquement.

## Technologies

| Besoin | Choix | Pourquoi |
|---|---|---|
| Interface | React 19, TypeScript strict (7.x), Vite 8 | Stack moderne, typage strict (`noUncheckedIndexedAccess`). |
| Styles | Tailwind CSS 4 (jetons dans `@theme`) | Design system centralisé dans `src/index.css`, sans bibliothèque de composants lourde. |
| Routage | React Router 8 | Écrans chargés à la demande (lazy). |
| Données locales | IndexedDB via Dexie 4 + `dexie-react-hooks` | Requêtes réactives, transactions atomiques. |
| PWA | vite-plugin-pwa (Workbox) | Manifeste, précache, mise à jour contrôlée par l'utilisateur. |
| Icônes | Lucide | Cohérentes, légères. |
| PDF | jsPDF (chargé uniquement au premier export) | Pas de coût au démarrage. |
| Graphiques | SVG maison | Un histogramme simple ne justifie pas une bibliothèque. |
| Tests | Vitest + fake-indexeddb, Playwright (Chromium et WebKit) | Logique métier, couche de données et parcours réels. |

## Installation et démarrage

Prérequis : **Node.js 26** (version utilisée par Vercel et la CI) et npm.

```powershell
npm install
npm run dev
```

Ouvrez <http://localhost:5173>. Au premier lancement, choisissez « Créer ma première tontine » ou « Découvrir avec un exemple ».

### Variables d'environnement

Aucune n'est nécessaire. Le fichier `.env.example` liste celles réservées à une future synchronisation :

| Variable | Rôle |
|---|---|
| `VITE_SUPABASE_URL` | URL du projet Supabase (facultatif, non utilisé dans cette version). |
| `VITE_SUPABASE_ANON_KEY` | Clé **publique** anon. Ne jamais mettre la clé `service_role` dans le frontend. |

## Tests

```powershell
npm test
```
Tests unitaires et d'intégration (63, dont 24 ajoutés lors de l'audit de mise en production dans `src/data/audit.test.ts`) : montants (décimales refusées), calendrier, paiements intégraux, partiels, en avance, en retard, dispenses, membres désactivés, soldes, distributions, rotations, tirage au sort, versions de règles, pauses, annulations, rectifications, doublons, sauvegarde/restauration, jeu de démonstration.

```powershell
npx playwright install chromium webkit
npm run test:e2e
```
Tests de bout en bout sur la version de production (build + preview), en profils **Android (Pixel 7)**, **iPhone 13 (WebKit)** et **desktop 1440 px** :
- parcours complet : créer une tontine, ajouter des membres, encaisser, paiement partiel, reste dû, prochain bénéficiaire, distribution, historique, export CSV, persistance après rechargement ;
- annulation et rectification traçables ;
- manifeste, service worker, rechargement **hors ligne** et saisie hors ligne ;
- absence de débordement horizontal sur 14 écrans à 360, 375, 390, 414, 430, 768, 1024, 1280 et 1440 px ;
- nom accessible pour chaque bouton et lien ;
- (`tests/e2e/audit.spec.ts`) modification des règles et journal avant/après lisible, exports PDF et CSV vérifiés (en-têtes, BOM, colonnes, montants entiers), sauvegarde téléchargée puis restaurée, fichier altéré refusé, aucun montant tronqué à 360 px.

Mesure Lighthouse (mobile simulé, version de production, avant l'audit de décembre 2026) : performance 93, accessibilité 100, bonnes pratiques 100. Elle n'a pas été relancée depuis.

## Build et déploiement

### En production

| | |
|---|---|
| Application | **https://mboolo-sn.vercel.app** |
| Dépôt | [github.com/ibrafall-tech/mboolo](https://github.com/ibrafall-tech/mboolo) (public) |
| Hébergement | Vercel, projet `mboolo`, relié au dépôt GitHub (`mboolo.vercel.app` est déjà réservé par un autre projet Vercel) |
| Branche de production | `main` |

La configuration est versionnée dans [`vercel.json`](vercel.json) : préréglage Vite, `npm ci`, `npm run build`, sortie `dist/`, réécriture des routes de l'application vers `index.html`, en-têtes de sécurité (`nosniff`, `no-referrer`, `frame-ancestors 'none'`, `Permissions-Policy`) et de cache (`sw.js` jamais mis en cache, `assets/` immuables). La version construite embarque aussi une CSP qui n'autorise que les ressources de l'application ; le jour où un backend est branché, ajoutez son domaine à `connect-src` dans `vite.config.ts`.

**Variables d'environnement** : aucune n'est nécessaire dans cette version. Ne créez pas `VITE_SUPABASE_*` sur Vercel tant que la synchronisation n'est pas écrite : le code ne les lit pas.

### Cycle de mise à jour

1. Travailler en local sur une branche : `git switch -c ma-modification`.
2. Tester : `npm run typecheck`, `npm test`, `npm run build` (et `npm run test:e2e` pour les parcours).
3. Publier la branche : `git push -u origin ma-modification`, puis ouvrir une Pull Request (`gh pr create`).
4. GitHub Actions ([`ci.yml`](.github/workflows/ci.yml)) vérifie le typage, les tests, le build et les parcours Chromium ; Vercel publie une **Preview** avec sa propre URL, indiquée dans la Pull Request.
5. Après fusion dans `main`, Vercel déploie automatiquement en **Production** sur https://mboolo-sn.vercel.app.

Les utilisateurs voient alors le bandeau « Une nouvelle version de Mboolo est prête » : rien n'est rechargé sans leur accord.

### Vérifier, consulter les journaux, revenir en arrière

Ces commandes supposent Vercel CLI installé (`npm i -g vercel`), connecté (`vercel login`) et le dossier lié au projet (`vercel link --project mboolo`).

```powershell
vercel ls mboolo                      # derniers déploiements et leur état
vercel inspect <url-du-déploiement>   # détail d'un déploiement
vercel inspect <url-du-déploiement> --logs   # journal du build
vercel logs                           # journaux récents du projet lié (30 dernières minutes)
vercel rollback <url-du-déploiement>  # revenir à un déploiement de production antérieur
vercel promote <url-du-déploiement>   # remettre en production un déploiement précis
gh run list --repo ibrafall-tech/mboolo   # état des contrôles GitHub Actions
```

Le tableau de bord Vercel (projet `mboolo` → *Deployments*) permet les mêmes opérations. Pour annuler durablement une modification, préférez `git revert <commit>` puis un push sur `main`.

### Autre hébergeur

Le dossier `dist/` est un site statique (`npm run build`, puis `npm run preview` pour le tester). Sur un autre hébergeur : servir en **HTTPS**, rediriger les routes inconnues vers `/index.html`, servir `sw.js` et `index.html` sans cache long, et reprendre les en-têtes de `vercel.json`.

### Dépendances

`npm audit` signale 4 alertes « modérées » dans `glob`/`minimatch`, utilisés uniquement au build par `workbox-build` (vite-plugin-pwa) : rien n'est livré au navigateur (`npm audit --omit=dev` : 0). La seule correction proposée rétrograde vite-plugin-pwa ; à revoir à la prochaine version de workbox.

## Installer l'application sur un téléphone

**iPhone / iPad (Safari)**
1. Ouvrir l'adresse de Mboolo dans **Safari**.
2. Toucher le bouton **Partager**.
3. Choisir **Sur l'écran d'accueil**, puis **Ajouter**.

Sur iOS, l'app installée a un stockage **séparé** de celui de Safari : installez-la avant de saisir vos données, ou transférez-les avec une sauvegarde. Les notifications ne sont possibles qu'une fois l'app installée (iOS 16.4+).

**Android (Chrome)**
- Accepter la proposition d'installation, ou utiliser **Plus → Installer Mboolo**, ou le menu ⋮ de Chrome → **Installer l'application**.

L'écran **Plus → Aide et installation** reprend ces instructions dans l'application.

## Données, synchronisation et backend

### Fonctionnement actuel : local d'abord
- Toutes les données sont dans **IndexedDB, sur l'appareil**. L'application le dit clairement (barre latérale, paramètres, aide).
- Mboolo demande au navigateur un **stockage persistant** à la création de la première tontine.
- Chaque écriture se fait dans une **transaction** et ajoute une entrée au **journal** et à une **file de synchronisation** (`outbox`). Les identifiants sont des UUID générés sur l'appareil et chaque opération financière porte une **clé d'idempotence** (`clientRequestId`) : une saisie rejouée ne crée pas de doublon.
- **Aucune synchronisation n'est simulée.** Tant qu'aucun serveur n'est branché, la file reste en attente et son compteur est affiché dans les paramètres.
- Recommandation affichée : télécharger régulièrement une sauvegarde.

### Préparé pour Supabase
`supabase/migrations/20261218000000_initial_schema.sql` contient le schéma PostgreSQL prévu :
- tables `profiles`, `tontines`, `tontine_access` (rôles organisateur, trésorier, membre, lecture seule), `people`, `memberships`, `periods`, `operations`, `activity_logs` ;
- **RLS** sur toutes les tables : lecture réservée aux personnes ayant accès à la tontine, écriture aux organisateurs et trésoriers, gestion des accès aux organisateurs ;
- opérations financières **sans politique DELETE** et protégées par un déclencheur : une opération enregistrée ne peut que passer à « annulée » ;
- montants en `bigint`, contraintes de cohérence (annulation motivée, montants positifs).

Pour brancher la synchronisation, il reste à écrire :
1. un adaptateur `SyncAdapter` (`src/sync/engine.ts`) qui pousse la file `outbox` par upsert sur `id` et la vide après accusé de réception ;
2. l'authentification (Supabase Auth, par exemple lien magique ou OTP SMS via un fournisseur configuré) ;
3. la détection de conflits sur le champ `version` des enregistrements modifiables (tontines, personnes, membres, périodes) : en cas de version distante plus récente, présenter le conflit à l'utilisateur au lieu d'écraser. Les opérations financières, en ajout seul, n'entrent pas en conflit ;
4. la génération des types (`supabase gen types typescript`).

Différence à arbitrer : localement, une personne peut appartenir à plusieurs tontines ; le schéma distant rattache chaque personne à une tontine propriétaire (`owner_tontine_id`) pour simplifier l'isolation RLS.

## Architecture du code

```
src/
  domain/        Règles métier pures et testées (types, montants, dates, calculs, calendrier, rotation)
  data/          IndexedDB (Dexie), dépôt transactionnel, hooks réactifs, sauvegarde, démonstration
  sync/          File de synchronisation et interface d'adaptateur distant
  features/      Vue calculée partagée (model.ts), feuilles d'action, listes, exports, rappels
  pages/         Écrans (accueil, tontines, détail par onglets, assistant, agenda, rapports…)
  ui/            Design system : boutons, champs, feuilles, badges, retours, mise en page
  i18n/          Traductions de type gettext (fr source, wo prêt à compléter), libellés, journal
  app/           Routeur, garde d'accueil, coque (navigation mobile/desktop, bandeaux)
  lib/           Utilitaires (réseau, installation, notifications, téléchargement)
supabase/        Migrations SQL et politiques RLS
tests/e2e/       Parcours Playwright
scripts/         Génération des icônes
```

**Ajouter une langue** : compléter `src/i18n/wo.ts` (clé = phrase française, valeur = traduction), puis passer `ready: true` dans `LANGS` (`src/i18n/index.ts`). Les phrases non traduites retombent sur le français.

## Limites connues

- **Pas de synchronisation entre appareils** dans cette version : les données restent sur l'appareil où elles sont saisies (voir ci-dessus pour la suite). Effacer les données du navigateur efface les données de Mboolo : faites des sauvegardes.
- **Un seul utilisateur par appareil** (l'organisateur). Les rôles trésorier, membre et lecture seule sont prévus dans le modèle et dans le schéma distant, mais ne prennent effet qu'avec un backend authentifié.
- **Pas de SMS, WhatsApp ni notification serveur** : seuls des rappels locaux, affichés à l'ouverture de l'application, sont proposés.
- **Wolof** : l'architecture est prête, la traduction reste à faire par une personne locutrice.
- **Pénalités** : indicatives uniquement, jamais calculées ni prélevées.
- Les dates d'échéance mensuelles conservent le jour choisi (le 31 devient le dernier jour des mois courts) ; il n'y a pas de gestion des jours fériés.
- La **tolérance avant retard** est celle des règles en vigueur : la modifier change aussi le statut « en retard » des tours passés (les montants, eux, restent ceux de chaque tour).
- Une tontine personnalisée **avec bénéficiaires** compte un tour par membre, comme une tontine tournante ; pour plusieurs cycles, créez une nouvelle tontine à la fin du cycle.
- Dans les tests, le WebKit de Playwright sous Windows a un IndexedDB très lent (≈15 ms par écriture) : le chargement de la démonstration y prend une dizaine de secondes. Ce n'est pas représentatif de Safari sur iPhone, mais un test sur un appareil iOS réel reste recommandé.
- Le texte de confidentialité décrit le fonctionnement de l'application ; il ne constitue pas un avis juridique ni une attestation de conformité (par exemple à la loi sénégalaise n° 2008-12 sur les données personnelles).
