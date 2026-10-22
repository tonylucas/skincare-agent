# Sortir du blob `stores.data`

**Mis en œuvre le 26/09/2026 : option A** (migration `store_tables`, `repository.py` — fondu depuis dans `account.py` et `supa.py` —,
hooks par ressource côté front). Écarts avec le plan ci-dessous, décidés en le faisant :

- **Les versions ont pour clé `(user_id, number)`**, le numéro affiché (« V7 »), plutôt
  qu'un identifiant technique : analyses et tâches y pointent par des clés étrangères
  composées (le chat, depuis TAC-188, par un trigger : voir plus bas), sans recherche
  intermédiaire, et une analyse ne peut pas pointer vers la version d'un autre compte.
- **« Semaine identique à la précédente » se vérifie en Python** avant l'appel à
  `save_routine_version`, qui ne fait que numéroter et insérer en une transaction.
- **Le front lit toutes les versions en une requête** (Routine et historique) et les
  analyses sans leurs fiches produits (Ma peau, Chat, Évaluation), l'analyse entière
  seulement sur l'écran Résultat. Pas de vue `home_summary` : trois petites requêtes
  parallèles suffisent.
- Les anciennes données et leurs validateurs de compatibilité sont partis ; la priorité
  inconnue reste ramenée à « moyenne », parce qu'elle protège aussi la sortie du modèle.

- **Essais** (27/09/2026, migration `routine_trials`) : `routine_versions.adopted_at`
  (la routine actuelle est la dernière version adoptée ; nul pour un essai) et
  `deleted_at` (un essai supprimé reste en base, hors des listes ; seul un essai peut
  l'être, contrainte `routine_versions_deleted_trial`). `save_routine_version` prend
  `p_trial`. Depuis le 16/10/2026 (migration `abandon_pending_trials`), un essai n'est
  jamais en attente : adopté ou abandonné juste après son évaluation, et tout
  enregistrement abandonne ceux qui resteraient.

- **Mes produits** (27/09/2026, migration `user_products`) : `user_products (user_id, name)`,
  remplie à chaque version enregistrée et depuis les versions existantes ; le front y ajoute
  les noms de la routine. `product_key` pointe vers
  `products(normalized)`, voir [PRODUITS.md](PRODUITS.md).

- **Noms** (27/09/2026, migration `db_naming`) : `usage` et `usage_global` deviennent
  `quota_usage` et `quota_usage_global`, `profiles.profile` devient `profiles.about`
  (`analyses.profile` garde son nom, champ du modèle `Analysis`). Chaque colonne porte un
  `comment` en base.

- **Chat** (20/10/2026, migration `chat_checkpointer`, TAC-188) : la table `chat_messages`
  est supprimée, sans reprise des messages. L'historique est celui du checkpointer
  LangGraph (`AsyncPostgresSaver`) dans le schéma `chat`, un fil par version
  (`<user_id>:<numéro>`) ; ses tables sont créées par l'API au démarrage
  (`SUPABASE_DB_URL`), et `anon`/`authenticated` n'ont aucun droit sur le schéma : le front
  ne lit plus le chat dans Supabase mais par CopilotKit, et l'API vérifie le propriétaire du
  fil. Pas de clé étrangère possible vers les checkpoints : un trigger sur
  `routine_versions` (`private.purge_chat_thread`) purge le fil d'un essai abandonné ou
  d'une version supprimée (la suppression du compte passe par la cascade). `GET /export`
  relit les fils (`chat.conversations`). `quota_usage.chat_messages` reste le compteur du
  quota ; `chat_refunds` compte les messages rendus (`refund_chat_message`, 3 par jour).
  Les mentions de `chat_messages` et de `POST /chat` plus bas datent du plan.

Le reste du document est le plan tel qu'il a été choisi.

Plan de migration du stockage des données de chaque compte : aujourd'hui une ligne
`stores` par compte, tout dans une colonne `data jsonb`. Ce que le front lit écran par
écran, plusieurs options, une recommandation, le cache côté front. Écrit le 26/09/2026. Suivi dans [ROADMAP.md](ROADMAP.md).

## Ce qu'il y a aujourd'hui

`Store` (`src/skincare/models/store.py`) est sérialisé en entier dans `stores.data` :

| Clé | Contenu | Écrit par |
| --- | --- | --- |
| `versions` | versions de routine, chacune 7 jours × matin/soir × étiquettes `{name, active}` | `PUT /routine`, renommages après une analyse |
| `analyses` | analyses complètes : fiches produits, causes, revues, ajustements, instantané de la routine | tâche d'analyse (`jobs.py`) |
| `conversations` | messages du chat, une conversation par version | `POST /chat` |
| `symptoms`, `profile` | deux textes libres | `PUT /context` |

Chaque écriture relit tout le blob, le valide avec Pydantic, le modifie et le réécrit
en entier. Le front lit le blob entier (`useStore`) à chaque écran.

Ce qui était juste : aucune migration pour faire évoluer le schéma, une seule lecture
par écran, un export RGPD trivial. Ça convenait à un fichier SQLite mono-utilisateur.

## Ce qui ne va plus

1. **Écritures perdues.** Relire puis réécrire tout, sans contrôle de version : deux
   onglets, ou une analyse de fond qui enregistre pendant un `PUT /routine`, et la
   dernière écriture écrase l'autre (dette déjà listée dans la ROADMAP, et commentaire
   `ponytail:` dans `jobs.py`).
2. **Tout se relit, tout grossit.** Versions, analyses (fiches produits verbeuses) et
   messages s'accumulent sans purge ; chaque écran du front télécharge le tout, chaque
   message de chat réécrit le tout.
3. **Aucune intégrité en base.** Les numéros de version sont calculés en Python
   (`len + 1`), le lien analyse → version et chat → version est un entier sans clé
   étrangère, `analysis_jobs` pointe vers une analyse par sa date.
4. **Aucune requête SQL possible.** Les signaux du lot 2 (`adjustment_applied`,
   `analysis_rerun_within_5min`, `chat_followup_count`), une purge par ancienneté ou une
   simple statistique demandent de tout relire en Python.
5. **Typage bancal côté front.** `stores.data` est un `Json` : le front le caste en
   `Store` (`as unknown as Store`) sans garantie.
6. **La page « Mes produits »** (fonctionnalité à venir) veut une liste de produits
   propre au compte : dans le blob, ce serait une clé de plus à tout réécrire.

## Principes communs à toutes les options

- **Les comptes connectés ne font que lire ; le serveur écrit avec la clé secrète**,
  en filtrant sur l'identifiant vérifié par Supabase Auth. Inchangé.
- **RLS sur chaque table** : lecture de ses propres lignes, aucune écriture pour
  `anon`/`authenticated`. Clés étrangères vers `auth.users` en `on delete cascade` :
  `delete_account()` reste une seule instruction.
- **Valeurs fermées en `text` + `check`**, comme `analysis_jobs`, pas d'`enum`
  Postgres (plus simple à faire évoluer).
- **Une analyse est un instantané immuable** : elle garde sa routine, ses symptômes,
  son profil et ses fiches telles qu'elles étaient.
- **Les libellés restent calculés par le serveur** (`level`, `when`, `status_label`) et
  écrits avec la donnée, comme aujourd'hui dans le blob : le front ne les recalcule
  jamais.
- **Les contrats d'écriture de l'API ne changent pas** (`PUT /routine`, `PUT /context`,
  `POST /analyses`, `POST /chat`) : seul le stockage derrière change.

## Ce que le front lit, écran par écran

Le besoin ne dépend pas de l'option : c'est ce que chaque écran affiche. Aujourd'hui,
tout sort d'une seule requête (`stores?select=data`, le blob entier) filtrée en
TypeScript ; `analysis_jobs` et les quotas sont déjà des tables à part.

| Écran | Ce qu'il affiche | Données nécessaires |
| --- | --- | --- |
| **Ma peau** | dernière analyse (phrase-titre, note, niveau), ajustement prioritaire, « ce que tu observes », bouton Analyser / Évaluer, analyse en cours | la dernière analyse (sans les fiches produits), les symptômes, le numéro de la version courante et s'il reste un produit actif, la dernière tâche |
| **Routine** | la semaine en « chaque jour + exceptions », « V7, enregistrée il y a 2 min » | la dernière version et ses étiquettes |
| **Historique des versions** | la liste des versions | numéro et date de chaque version |
| **Ajout d'un produit** | la saisie | rien (le brouillon est en mémoire) ; plus tard, les suggestions du cache `products` |
| **Analyse en cours** | l'attente, puis le résultat | une tâche (`analysis_jobs`), suivie en direct (Realtime) tant qu'elle tourne |
| **Résultat** | l'analyse complète | une analyse, résultat et fiches produits compris |
| **Évaluation** | la revue et les causes de départ | une analyse et l'analyse des symptômes qu'elle évalue |
| **Chat** | le choix de l'analyse, les messages | la liste légère des analyses (date, version), les messages d'une version |
| **Compte** | quotas, profil, export | `quota_limits`, `usage`, `quota_credits`, le profil, tout le compte pour l'export |

Ce que ça donne en requêtes PostgREST (supabase-js), par option :

| Écran | A / A′ | B | C |
| --- | --- | --- | --- |
| Ma peau | 3 à 4 en parallèle : `analyses` (dernière, colonnes + `result->adjustments`), `profiles`, `routine_versions` (dernière, numéro), `analysis_jobs` ; ou une vue `home_summary` en 1 | idem, l'ajustement prioritaire par `adjustments` imbriqué (`order`, `limit 1`) | le blob entier |
| Routine | 1 : `routine_versions?select=number,created_at,routine_items(*)&order=number.desc&limit=1` (A′ : `days` au lieu des lignes) | idem A | le blob entier |
| Historique | 1 : `routine_versions?select=number,created_at` | idem | le blob entier |
| Résultat | 1 : `analyses?id=eq.…` (ligne + `result`) | 1 avec 4 tables imbriquées | le blob entier |
| Évaluation | 2 : l'analyse, puis son analyse de départ (ou 1 avec l'embarquement sur `baseline`) | idem, en plus lourd | le blob entier |
| Chat | 2 : `analyses?select=id,created_at,routine_version_id` et `chat_messages?routine_version_id=eq.…&order=created_at` (paginé) | idem A | le blob entier + `chat_messages` |
| Compte | quotas (3, inchangé), `profiles` ; export par `GET /export` | idem | le blob entier |

En clair : avec A, chaque écran lit ce qu'il affiche, en une à quatre petites requêtes
parallèles ; Ma peau est le seul écran assez composite pour mériter une vue SQL.

## Option A — Une table par agrégat, le résultat d'analyse en `jsonb` (recommandée)

```
profiles          user_id (pk), symptoms, profile, updated_at
routine_versions  id, user_id, number, created_at            unique (user_id, number)
routine_items     version_id, day, moment, position, name, active
analyses          id, user_id, routine_version_id, baseline_version_id, kind,
                  created_at, symptoms, profile, routine_text,
                  score, headline, summary, result jsonb      ← produits, causes,
                                                                revues, ajustements
chat_messages     id, user_id, routine_version_id, role, content, created_at
analysis_jobs     + analysis_id (fk analyses)                 remplace analysis_created_at
```

- **Colonnes pour ce qu'on filtre, trie ou joint** (version, type, date, note) ;
  `jsonb` pour ce qu'on affiche d'un bloc et qui ne change jamais (le résultat).
  Pydantic reste le schéma du `result` : `Analysis` valide avant l'insertion, et le
  front type la colonne avec le schéma OpenAPI, comme aujourd'hui.
- **Chaque ajout devient un `insert`** : un message de chat, une analyse, une version.
  Plus d'écriture perdue sur ces trois-là. Seuls les deux textes de `profiles` se
  réécrivent, sur leur propre ligne.
- **La routine en lignes** (`routine_items`) plutôt qu'en `jsonb` : la page « Mes
  produits », le renommage d'un produit (un `update … where name = …`) et le signal
  `adjustment_applied` (« le produit visé a-t-il disparu de la version suivante ? »)
  deviennent des requêtes. Une version fait 50 à 100 lignes, et on les insère en une
  seule instruction.
- **Enregistrer une version = deux instructions** (la version, puis ses lignes). Pour
  que ce soit atomique : une fonction SQL `save_routine_version(user_id, days jsonb)`
  en `security invoker`, exécutable par la seule clé secrète (révoquée pour
  `authenticated`). Elle attribue le numéro (`max + 1`, protégé par l'unicité) et
  refuse une semaine identique à la précédente. Aucune `security definer` de plus.
- **Le front lit par écran** : dernière version et ses lignes (Routine), dernière
  analyse (Ma peau), une analyse (Résultat), messages d'une version (Chat), paginés.
  Les types viennent de `supabase gen types` pour les tables, de l'OpenAPI pour
  `result`.
- **Export RGPD** : `GET /export` côté API, qui réassemble tout en un JSON.

Coût : 5 tables et une fonction, `storage.py` remplacé par un module de dépôt
(`repository.py`), `Store` et ses méthodes (`current`, `last_symptom_analysis`,
`analyses_for`, `messages_for`) deviennent des requêtes, `useStore` éclate en hooks
par écran. Le plus gros morceau du plan, mais d'un seul tenant.

**Variante A′ — la routine en `jsonb`** : `routine_versions.days jsonb` au lieu de
`routine_items`. Une table et la fonction SQL en moins (une version = une ligne, donc
atomique), mais « Mes produits » et `adjustment_applied` repartent en Python. À
choisir si ces deux sujets restent loin.

## Option B — Tout normalisé

L'option A, plus le résultat d'analyse éclaté en tables : `analysis_products`,
`causes`, `cause_reviews`, `adjustments` (avec `days` en `text[]`).

- Tout est requêtable en SQL, jusqu'à « quels ajustements haute priorité ont été
  suivis ».
- Mais une analyse s'écrit dans cinq tables : il faut une fonction SQL pour
  l'atomicité, un ordre explicite (`position`) partout, et chaque lecture du résultat
  devient une jointure ou une requête imbriquée PostgREST.
- Le schéma du résultat bouge encore (refus pour signe médical, catégorie de produit,
  suggestions) : chaque évolution devient une migration, là où l'option A ajoute un
  champ Pydantic.
- Les fiches produits en double avec le cache partagé `products` : tentant de les
  lier, mais une analyse doit garder la fiche *telle qu'elle était*, pas la fiche du
  jour.

À garder pour plus tard, table par table, quand une requête précise le justifie
(par exemple `adjustments` pour le lot 2). L'option A n'empêche pas d'y aller.

## Option C — Garder le blob, soigner ses défauts

- **Contrôle de version** : une colonne `revision`, `update … where revision = $lue`,
  nouvel essai si zéro ligne touchée. Règle les écritures perdues.
- **Sortir le chat** dans une table `chat_messages` : le cas d'écriture concurrente
  le plus fréquent, et la partie qui grossit le plus vite.
- Le reste inchangé.

Le moins cher (une journée), mais seuls les défauts 1 et une partie du 2 sont
réglés : pas d'intégrité, pas de SQL, le front télécharge toujours tout. Une étape
intermédiaire si l'option A doit attendre, pas une cible.

## Comparaison

| | A (recommandée) | A′ | B | C |
| --- | --- | --- | --- | --- |
| Écritures perdues | réglé | réglé | réglé | réglé (revision) |
| Volume lu par le front | par écran | par écran | par écran | tout |
| Intégrité (clés étrangères) | oui | oui | oui | non |
| Requêtes lot 2 / « Mes produits » | routine oui, résultat en `jsonb` | non | tout | non |
| Évolution du schéma du résultat | un champ Pydantic | idem | une migration | un champ Pydantic |
| Tables / fonctions SQL | 5 / 1 | 4 / 0 | 9 / 2 | 1 / 0 |
| Effort | ~2 à 3 jours | ~2 jours | ~5 à 7 jours | ~1 jour |

## Pas de reprise des données

Un seul compte, celui du propriétaire : les données actuelles ne se migrent pas, elles
se suppriment. Ce qui simplifie tout :

1. **Une migration SQL** : les nouvelles tables, RLS, index, la fonction de version ;
   `drop table public.stores` ; vidage de `analysis_jobs` (ses lignes pointent vers des
   analyses du blob). Poussée comme d'habitude (`supabase migration new`, `make db`,
   vérification en `begin … rollback`, `supabase db advisors --linked`), puis
   `make types`.
2. **La bascule dans la même PR** : API et front lisent et écrivent les nouvelles
   tables.
3. **Le code de compatibilité part tout de suite** : les validateurs des anciens formats
   (`_as_items`, `_as_cause`, `target`, la priorité inconnue) et
   `analysis_created_at` n'ont plus rien à relire.

Pas de script de reprise, pas de `stores_legacy`, pas de retour arrière des données :
on repart d'un compte vide. À refaire si un deuxième compte existe avant la bascule.

## Cache côté front (react-query)

Il est déjà en place : toutes les lectures passent par `@tanstack/react-query`
(`staleTime` 30 s, une relance en lecture, aucune en écriture), chaque écriture
invalide ce qu'elle change, et la tâche d'analyse est suivie en direct (Supabase
Realtime) tant qu'elle tourne. Sa limite vient du blob : une seule clé (`store`), donc chaque
écriture, même un message de chat, fait retélécharger tout le compte.

Avec l'option A, le cache devient fin :

| Clé | Données | Fraîcheur | Invalidée par |
| --- | --- | --- | --- |
| `['profile']` | symptômes, profil | 30 s | `PUT /context` (mise à jour directe du cache avec la valeur envoyée) |
| `['routine', 'latest']`, `['routine', 'versions']` | dernière version, historique | 30 s | `PUT /routine` ; fin d'analyse (renommages) |
| `['analyses', 'latest']`, `['analyses', 'list']` | Ma peau, choix du chat | 30 s | fin d'analyse |
| `['analysis', id]` | une analyse complète | **infinie** : une analyse ne change jamais | jamais |
| `['chat', versionId]` | messages d'une version | 30 s | `POST /chat` (ajout optimiste de la question, puis de la réponse) |
| `['job', 'latest']` | dernière tâche | suivie en direct (Realtime) tant qu'elle tourne | lancement d'une analyse |
| `['quotas']` | quotas du jour | à chaque ouverture de Compte | — |

- Une analyse ouverte depuis Ma peau s'affiche aussitôt si la liste l'a déjà amenée
  (`initialData` depuis `['analyses', 'latest']`), et se précharge au survol ou à
  l'appui (`prefetchQuery`).
- **Cache persistant** (`@tanstack/react-query-persist-client` +
  `@tanstack/query-async-storage-persister`, sur AsyncStorage) : l'app s'ouvrirait
  sur les dernières données, même hors ligne (état « hors ligne » des maquettes). Mais
  ce sont des données de santé gardées en clair sur l'appareil (localStorage sur le
  web) : à vider à la déconnexion, à mentionner dans la politique de confidentialité.
  Recommandation : pas maintenant, avec l'écran hors ligne.
- Supabase Realtime a remplacé le polling de la tâche (TAC-179).

## Ce que ça touche (option A)

- `supabase/migrations/` : une migration (nouvelles tables, suppression de `stores`).
- `src/skincare/` : `repository.py` remplace `storage.py` ; `api.py`, `jobs.py`,
  `chat.py` et `agent.py` prennent des objets au lieu du `Store` ;
  `models/store.py` disparaît ou devient le format d'export.
- `tests/` : `FakeDatabase` rejoue les nouvelles opérations.
- `front/` : `useStore` remplacé par des hooks par écran, clés de requête par
  ressource (voir le cache), export du compte via `GET /export`, `make types`.
- Docs : README (architecture, base de données), CLAUDE.md (règle du schéma du
  résultat), ROADMAP (dettes réglées : écritures perdues, historique jamais purgé
  devient possible à purger).

## Questions ouvertes

- **Purge** : durée de conservation des analyses et des messages (la politique de
  confidentialité en annonce une) ; devient une simple requête planifiée.
- **Mes produits** : table `user_products` dès cette migration, ou quand la page se
  fait ? Recommandation : quand la page se fait, `routine_items` suffit à l'amorcer.
- **Temps réel** : fait pour `analysis_jobs` (TAC-179), en Postgres Changes. Passer à
  Broadcast depuis la base si le volume le demande.
