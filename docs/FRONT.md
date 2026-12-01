# Front V2 — Expo + NativeWind

Le vrai front, qui remplace Streamlit, d'après la page **V2** des
maquettes. Écrit le 26/09/2026.
Suivi d'avancement dans la section « Front V2 » de [ROADMAP.md](ROADMAP.md).

## Principes

- **Expo + NativeWind, TypeScript.** Seul l'export web sort pour l'instant ; le code
  reste compatible natif : aucune API web sans équivalent natif.
- **Aucun secret dans le front** : supabase-js avec `EXPO_PUBLIC_SUPABASE_URL` et la clé
  publishable.
- **Lectures en direct dans Supabase**, une requête par ressource. Là où une table n'a pas
  la forme des écrans, le front lit une vue qui la lui donne : `routine_weeks` (une version
  et sa semaine assemblée), `analysis_results` (le `result` éclaté en colonnes),
  `quotas_today` (plafond, reste et crédits du jour). Ailleurs, la table : `profiles`,
  `analysis_jobs`, `products`, `user_products`. Les vues sont en
  `security_invoker` : la RLS des tables s'applique. Les comptes connectés n'ont que la
  lecture.
- **Écritures toujours par l'API**, avec `Authorization: Bearer <access token>` :
  `PUT /routine` (un essai avec `trial`), `POST /routine/{n}/adopt`, `DELETE /routine/{n}`,
  `PUT /context`, `POST /analyses`, `POST /products`, `DELETE /products`,
  `PUT /account/birth-date` (une fois, avec l'e-mail à la création du compte).
  Suppression de compte :
  `rpc('delete_account')`.
- **Les libellés viennent des données** (`Adjustment.when`, `Analysis.level`,
  `CauseReview.status_label`) : jamais recalculés. La couleur d'une note se choisit
  d'après `level`, pas d'après le score.
- **La routine reste stockée sur 7 jours** ; « chaque jour + exceptions » se déduit à
  l'affichage (`lib/routine.ts`, testé). Base = les produits présents les 7 jours, avec
  l'état qu'ils ont la plupart des jours : un Rétinol désactivé le mardi reste dans
  « Chaque jour » et le mardi affiche « sans Rétinol ». Le jour se choisit par une
  pastille en haut de la liste (`DayScope`), qui ouvre une feuille ; la vue d'un jour
  marque « Le mardi », « Sauté » et « Retiré » sur la même ligne que les différences d'un
  essai, et propose « Annuler » en toast (`UndoToast`). Quitter l'onglet Routine ramène à
  « Chaque jour ». Les modifications restent un
  brouillon (`lib/routineDraft.tsx`, partagé par l'onglet Routine et l'ajout, gardé d'un
  onglet à l'autre) ; seul « Enregistrer » renvoie les 7 jours par `PUT /routine` et crée
  une version, « Annuler » jette le brouillon. Le brouillon garde la version dont il part :
  les renommages qu'une analyse rejoue sur cette version s'y reportent, et tout autre
  changement venu d'ailleurs affiche « vérifie avant d'enregistrer » (`settleDraft`).
- **L'ordre compte** : chaque moment est une liste d'étapes (`position`). Réordonner
  « Chaque jour » range les produits de la base dans chaque jour, aux places qu'ils
  occupaient ; réordonner un jour ne touche que lui (`reorder`). L'ordre de la base est
  celui de la plupart des jours.
- **Mes produits** (`lib/products.ts`, testé) : la liste stockée plus les noms de la
  routine, groupés par usage ; chaque produit dit son moment et son
  étape. On y va par le bouton de l'en-tête de Routine ; l'ajout à un moment propose
  d'abord « Tes produits ».
- **La routine actuelle et les essais** : le front ne lit que les versions adoptées ; la
  routine est la dernière (`adopted_at`, `lib/versions.ts`). Un essai n'est jamais en
  attente : enregistré pour être évalué, puis adopté ou abandonné. Une analyse dont la
  version n'est pas dans la liste est donc celle d'un essai.
  Un écran qui croise versions et analyses (Ma peau, Routine, Chat, l'analyse) lit
  `useRoutineState()` (`hooks/routineState.ts`) : routine actuelle, analyses de ses
  versions, analyse de référence d'une revue, calculés une fois pour tous.
  Un essai a son brouillon à lui (`trial` dans `routineDraft.tsx`) et son écran
  (`/trial`), une page normale (retour « Routine », bandeau « Essai — ta routine
  actuelle ne change pas », « Comparer ») ; s'il a des changements, tout départ (retour,
  geste, bouton Android ou du navigateur, via `usePreventRemove`) demande confirmation. Son
  évaluation est une page normale, sans sélecteur, qui finit sur « Adopter » ou
  « Abandonner l'essai » (`TrialActions`). Ma peau n'affiche que les analyses de la
  routine.
- **Une analyse est une tâche serveur** : `POST /analyses` répond 202 avec la ligne
  `analysis_jobs`, que le front suit en direct tant qu'elle est `running` : abonnement
  Supabase Realtime à ses `UPDATE` (la RLS filtre ce que chaque compte reçoit), et
  relecture de la ligne à chaque (ré)abonnement (`hooks/analysisJob.ts`). L'écran d'attente et Ma peau lisent l'état en base : on peut
  partir, recharger, revenir. La base refuse une deuxième analyse en cours (409 : le front
  ouvre celle qui tourne). Une tâche `running` depuis plus de 30 min (le `STALE_AFTER` de
  l'API) compte comme échouée (`jobStatus`) : Ma peau propose de relancer, et ce
  `POST` la récupère. Un double tap est ignoré tant que le premier `POST` n'a pas
  répondu, et la base refuse de toute façon le second. La ligne porte aussi la
  progression (`stage`, `products_done`, `products_total`, écrites par le serveur au fil
  du graphe) : l'écran d'attente coche les étapes et affiche « N fiches sur M ». Le refus
  pour signe médical et les suggestions de produits viendront plus tard.
- **Le chat, c'est CopilotKit** (`CopilotChat` de `@copilotkit/react-core/v2`, seul écran
  web uniquement ; `@copilotkit/react-native` le jour où l'app part sur les stores). Il
  parle au runtime Node (`copilot/`, `EXPO_PUBLIC_COPILOT_URL`) avec le jeton Supabase en
  `Authorization`, lu à chaque requête ; le fil d'une version est `<user_id>:<version>`,
  vérifié par l'API, qui garde l'historique (checkpointer) : seul le dernier message
  monte (`messageFilter`). Liste, champ, arrêt, Markdown et questions de relance
  (`useConfigureSuggestions`, agent `suggestions` ; le fil voyage dans la propriété
  `chatThread`, l'API relit ce fil) sont ceux de CopilotKit, habillés par
  les jetons `[data-copilotkit]` de `global.css` (clair et sombre). Le code maison se
  limite aux appels d'outil (`components/chat/ChatTools.tsx` : fiche cherchée, fiche
  lue, nom trop vague, recherche web, cartes produit avec « Ajouter » ; `fullName.ts` pour
  le champ « Le nom complet du produit » de RC-6) et aux messages
  d'erreur (`chatError.ts` : le texte français de l'API, jamais le brut). Le preflight
  Tailwind est coupé : non rangé dans une couche, il écrasait les styles de CopilotKit.
- **Bibliothèques de référence plutôt que code maison.**

## Où, et avec quoi

`front/`, projet npm autonome. Le seul lien avec Python est le schéma OpenAPI.

| Besoin | Bibliothèque |
| --- | --- |
| Navigation, onglets | `expo-router` (Ma peau · Routine · Chat ; Compte par l'icône) |
| Style | `nativewind` + Tailwind, tokens en variables clair/sombre |
| Auth et lectures | `@supabase/supabase-js` + `@react-native-async-storage/async-storage` |
| Cache, mutations, états de chargement | `@tanstack/react-query` |
| Types de l'API | `openapi-typescript` (génération) + `openapi-fetch` (client) |
| Types des tables | `supabase gen types typescript` |
| Police | `@expo-google-fonts/bricolage-grotesque` |
| Icônes | `lucide-react-native` |
| Glisser-déposer des étapes | `react-native-sortables` (sur `react-native-gesture-handler` et `reanimated`) |
| Chat (liste, champ, Markdown, relances) | `@copilotkit/react-core/v2` + `zod` pour les outils |
| Tests | `jest-expo` |
| Tests de bout en bout | `@playwright/test` (Chromium, format Pixel 7) |

**E2E** : `make e2e` (ou `npx playwright test` dans `front/`), le Supabase local démarré
(`supabase start`, realtime et Mailpit compris : le passage au compte y lit l'e-mail
de confirmation), et une fois dans `front/` : `npx playwright install
chromium` (le navigateur de la version de `@playwright/test`). Playwright lance lui-même l'API sur le port 8100,
avec le faux modèle (`LLM_PROVIDER=fake`) et sans lire `.env`, puis l'export web servi
sur le port 8180 (`front/e2e/stack.sh`), servi par le nginx de production
(`nginx:1.29-alpine` et `front/nginx.conf`, dans Docker) : une route inconnue renvoie
`index.html`, et le test le vérifie au passage. En local, des serveurs déjà lancés sur ces ports
sont réutilisés : relancer `sh e2e/stack.sh web` après un changement du front. Les
parcours (`front/e2e/*.spec.ts`) créent chacun un compte neuf avec la clé secrète
locale et choisissent les éléments par rôle et texte visible.

Variables (`front/.env`, gitignoré, modèle dans `front/.env.example`) :
`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_API_URL`,
`EXPO_PUBLIC_COPILOT_URL` (facultative : le runtime local par défaut).

## Langues

Les textes affichés sont dans `front/src/i18n/fr-FR.json`, lus par i18next (`useTranslation`
dans un composant, `i18n.t` à l'appel ailleurs, jamais au chargement d'un module). Les
clés sont typées : une clé inconnue fait échouer le typecheck. Les langues viennent de
l'API (`Language` dans `models/common.py`, type `Language` du front) : `resources` dans
`i18n/index.ts` doit avoir un fichier pour chacune, sinon le typecheck échoue.

La langue est celle du compte (`user_metadata.language`, écrite par `PUT
/account/language`), et celle de l'appareil pour une session nouvelle ou sans compte :
la première langue de l'appareil que l'app parle, comparée sur la langue seule (`en-GB`
trouve `en-US`). Un compte sans langue, plus ancien que le choix, est en français.
Ajouter une langue : son nom dans `LANGUAGE_NAMES`, `make types`, son fichier JSON
traduit, sa ligne dans `resources`.

## Client API typé

- Les routes FastAPI déclarent leur modèle de réponse (`Store` pour l'export,
  `AnalysisJob`…) : sans
  cela, `/openapi.json` ne décrit rien. Les champs calculés (`when`, `level`,
  `status_label`) figurent dans le schéma de sérialisation.
- `make types` exporte `app.openapi()` sans serveur, génère `front/src/api/schema.d.ts`
  avec `openapi-typescript`, et `front/src/lib/database.types.ts` avec
  `supabase gen types`. Les deux fichiers générés sont commités.
- Les vues rendent déjà les modèles de l'API (`RoutineVersion`, `Analysis` plus son
  `id`) : aucune conversion côté front, et les écrans gardent une seule forme de données.
  Le serveur lit les mêmes vues. Hooks : `useProfile`,
  `useRoutineVersions`, `useAnalyses` (sans les fiches produits), `useAnalysis(id)`
  (entière, jamais relue : une analyse ne change pas). Cache
  par ressource, détail dans [STOCKAGE.md](STOCKAGE.md).
- Chaque refus de l'API porte un `code` stable, que le front traduit
  (`errors.server.<code>`, `front/src/i18n/fr-FR.json`) ; `detail` en garde le texte
  français, en repli. Les deux 503 se distinguent par `code` : `service_busy` (plafond
  global du jour atteint) contre service suspendu (`analyses_paused`, `paused` pour le
  chat).

## Design

Tokens repris tels quels de la maquette V2 : couleurs clair/sombre (`bg`, `surface`,
`sunken`, `ink`, `ink2`, `ink3`, `line`, `accent`, `accentSoft`, `onInk`,
`night`/`nightInk`, `dawn`/`dawnInk`, `low`/`mid`/`high` et leurs `Soft`), Bricolage
Grotesque, échelle typographique (display 36/38, title 30/32, head 21/26, body 17/25,
callout 15/22, cap 13/18), bandelette de note en 10 segments, bandes matin (aube) et
soir (nuit), rayons 18 (cartes), 24 (bandes), 16 (boutons).

- **Titres condensés** : la maquette condense les titres (`font-stretch: 75%`), ce que
  React Native ne sait pas faire avec un axe variable. `display` et `title` utilisent une
  instance statique taillée dans la police variable de Google Fonts
  (`assets/fonts/BricolageGrotesque_650Condensed.ttf`, famille `font-display`) :
  `uvx --from fonttools fonttools varLib.instancer "BricolageGrotesque[opsz,wdth,wght].ttf"
  wght=650 wdth=75 opsz=32 --static`. `head` (85 % dans la maquette) reste en largeur
  normale.
- **Mode sombre** : suit le système par défaut, forçable clair ou sombre depuis la page
  Compte (Système / Clair / Sombre), choix gardé sur l'appareil (AsyncStorage) et
  appliqué avant le premier affichage.
- Les icônes de la barre d'onglets, du compte et de la relance reprennent les tracés de
  la maquette (`components/mockupIcons.tsx`) ; les autres viennent de lucide.
- **Icône de l'app** : une goutte bicolore sur fond `#1C2663`, source `public/favicon.svg`.
  Le web lit `public/` (favicons, manifeste, déclarés dans `public/index.html`, qui
  remplace le gabarit d'Expo) ; iOS, Android (icône adaptative, fond en
  `backgroundColor`) et l'écran de démarrage lisent les PNG d'`assets/`, rendus à partir
  du même tracé.
- Les écrans V1 sans équivalent V2 (inscription, e-mail non confirmé, compte, états)
  sont repris dans le style V2.

## Structure

```
front/
  src/app/                  routes expo-router : (auth) sign-in, confirm-email ;
                            (tabs) index (Ma peau), routine, chat ; add-product, analysis,
                            account, privacy, legal, join, link-account
  src/components/           briques de la maquette : ScoreStrip, Badge, MomentPill, Band, Tag…
  src/components/<écran>/   composants propres à un écran : auth, home, routine, analysis,
                            chat, account
  src/api/                  schema.d.ts généré, client, erreurs, types dérivés
  src/lib/                  supabase (+ database.types.ts généré), session, routine
                            (base + exceptions), thème, formats de date
  src/hooks/                lectures (une par ressource, quotas) et mutations
```

Fichiers courts, un composant par fichier. `privacy` et `legal` restent hors de la
garde de connexion, pour être lisibles depuis l'inscription.

Paramètres d'URL de `analysis` : `?job=<id>` suit une tâche (attente, échec, puis
résultat), `?at=<created_at>` ouvre une analyse enregistrée, `analysis` seul affiche le
refus d'un lancement (quota, pause, hors ligne). `app/analysis.tsx` ne fait qu'aiguiller
vers `components/analysis/` (`AnalysisRun`, `AnalysisStored`, `AnalysisRefused`).
`chat?version=N` ouvre le fil d'une version.

## Écarts au plan

- **Profil** : la maquette V1 du Compte a des champs âge, type de peau, ville, grossesse ;
  le serveur n'a qu'un texte libre `profile`, que la page Compte affiche et modifie.
- **États** : pas d'écran hors ligne général ; l'analyse et les erreurs de chargement
  signalent l'absence de réseau. « Utiliser un crédit offert », « Me prévenir… » et le
  panneau de progression partielle ne sont pas construits (pas d'endpoint ; la
  progression est en base, le panneau reste à faire).
- **Analyse en cours** : aucune étape n'est cochée pendant l'attente, l'appel ne rapporte
  rien avant la fin ; le pied de page ne promet pas de notification.
- **Connexion** : un écran de connexion sans maquette, calqué sur l'inscription ; pas de
  « mot de passe oublié ». Mot de passe de 10 caractères minimum,
  comme le projet Supabase (la maquette dit 8).
- Les textes écrits sans maquette sont listés dans la ROADMAP, à relire.

## Ordre

1. Squelette : Expo, NativeWind, tokens, police, onglets, `make types`, modèles de
   réponse de l'API, suppression de Streamlit.
2. Connexion : inscription avec consentement santé obligatoire, e-mail à confirmer,
   session, déconnexion.
3. Routine et Ajout d'un produit (seule vraie logique côté front, donc testée).
4. Accueil.
5. Analyse en cours (attente simple).
6. Résultat.
7. Évaluation d'une routine.
8. Chat.
9. Compte : quotas et crédits, profil, export, suppression, mentions légales,
   confidentialité, bascule clair/sombre.
