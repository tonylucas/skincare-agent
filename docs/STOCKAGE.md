# Sortir du blob `stores.data`

Plan de migration du stockage des données de chaque compte : aujourd'hui une ligne
`stores` par compte, tout dans une colonne `data jsonb`. Plusieurs options, une
recommandation. Écrit le 26/09/2026. Suivi dans [ROADMAP.md](ROADMAP.md).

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
- **Les contrats d'écriture de l'API ne changent pas** (`PUT /routine`, `PUT /context`,
  `POST /analyses`, `POST /chat`) : seul le stockage derrière change.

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
| Effort | ~3 à 4 jours | ~3 jours | ~6 à 8 jours | ~1 jour |

## Migration des données

Un seul compte à ce jour, donc pas de double écriture ni de bascule progressive :

1. **Migration SQL** : les nouvelles tables, RLS, index, la fonction de version.
   Poussée comme d'habitude (`supabase migration new`, `make db`, vérification en
   `begin … rollback`, `supabase db advisors --linked`), puis `make types`.
2. **Reprise** : un script Python ponctuel relit chaque `stores.data` avec les modèles
   actuels (dont les validateurs de compatibilité), écrit les lignes, puis compare
   ligne à ligne. À blanc par défaut, supprimé une fois passé (comme le script de
   remise en forme du 26/09/2026).
3. **Bascule** : API et front lisent et écrivent les nouvelles tables dans la même
   PR. `stores` est renommée `stores_legacy` et passe en lecture seule pour le service,
   comme filet de secours.
4. **Nettoyage**, après quelques semaines sans incident : suppression de
   `stores_legacy`, des validateurs de compatibilité (`_as_items`, `_as_cause`,
   `target`, la priorité inconnue) devenus inutiles, et de `analysis_created_at`.

Retour arrière avant l'étape 4 : `stores_legacy` intact, revenir au commit précédent.

## Ce que ça touche (option A)

- `supabase/migrations/` : une migration, plus une pour le nettoyage de l'étape 4.
- `src/skincare/` : `repository.py` remplace `storage.py` ; `api.py`, `jobs.py`,
  `chat.py` et `agent.py` prennent des objets au lieu du `Store` ;
  `models/store.py` disparaît ou devient le format d'export.
- `tests/` : `FakeDatabase` rejoue les nouvelles opérations.
- `front/` : `useStore` remplacé par des hooks par écran, clés de requête revues,
  export du compte via `GET /export`, `make types`.
- Docs : README (architecture, base de données), CLAUDE.md (règle du schéma du
  résultat), ROADMAP (dettes réglées : écritures perdues, historique jamais purgé
  devient possible à purger).

## Questions ouvertes

- **Purge** : durée de conservation des analyses et des messages (la politique de
  confidentialité en annonce une) ; devient une simple requête planifiée.
- **Mes produits** : table `user_products` dès cette migration, ou quand la page se
  fait ? Recommandation : quand la page se fait, `routine_items` suffit à l'amorcer.
- **Temps réel** : les tables permettraient Supabase Realtime à la place du polling
  de `analysis_jobs`. Pas nécessaire aujourd'hui.
