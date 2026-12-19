# skincare-agent

Suivi de routine de soin versionnée, analysée par un agent IA. Python 3.12 : LangGraph +
Azure AI Foundry (agent), Supabase (comptes, données, quotas), Langfuse (traces et
prompts), FastAPI (`api/`, toutes les écritures du front). Front Expo + NativeWind +
TypeScript dans `front/` (expo-router, supabase-js, react-query, openapi-fetch), web
d'abord : voir `docs/FRONT.md` et la section « Front V2 » de la ROADMAP.

Les préférences globales (langue, uv) s'appliquent ; ce fichier les précise.

## Documents de référence

- `docs/ROADMAP.md` : ce qui reste à faire. **À tenir à jour dans le même changement** que le
  travail qu'il suit : cocher, corriger, ajouter la dette découverte, dater.
- `docs/RESULTAT.md` : schéma du résultat structuré. `docs/GUARDRAILS.md` : cas où une
  analyse ne doit pas aboutir. `docs/STOCKAGE.md` : le stockage par tables et pourquoi.
- `docs/ARCHITECTURE.md`, `docs/DEVELOPPEMENT.md` (configuration, base locale),
  `docs/DEPLOIEMENT.md`, `docs/BASE.md` (droits, quotas) : le détail que le README résume.

## Commandes

`make test`, `make test-db` (RLS et droits, pgTAP sur la base locale, migrations locales
appliquées d'abord), `make eval` (l'agent sur le dataset `skincare/golden` de Langfuse, vrai modèle :
avant de changer de modèle, de prompt ou de schéma du résultat), `make eval-produits`
(la recherche produit sur le dataset `skincare/produits`, recherches web réelles),
`make eval-chat` (le chat sur le dataset `skincare/chat` : une question par analyse figée,
vrai modèle, avant de changer `CHAT_MODEL` ou le prompt du chat), `make lint`, `make format`, `make api` (FastAPI),
`make db` (migrations), `make copilot` (runtime CopilotKit, `copilot/`, port 4000, devant
`make api`). Mise en production : `gh release create vX.Y.Z --target main --generate-notes`
(`deploy.yml`, numéro de version selon `docs/DEPLOIEMENT.md`) ;
`make deploy`, `make deploy-front` et `make deploy-copilot` ne servent qu'en secours.
`make types` (types TypeScript du front, depuis l'OpenAPI et Supabase : à relancer après
tout changement des modèles, de l'API ou du schéma SQL). Python toujours via
`uv run`. Un hook `Stop` (`.claude/hooks/checks-before-stop.sh`) lance lint et tests
sur ce que la branche modifie avant de rendre la main : un échec se corrige, il ne se
contourne pas.

Front, dans `front/`, avec npm : `npm run web` (Expo web, port 8081), `npm run typecheck`,
`npm run lint`, `npm test` (jest-expo), `npm run export:web`. Dépendances Expo ajoutées
avec `npx expo install`. Rien de web seul sans équivalent natif (pas de `window`,
`document` ni `localStorage` directs), sauf le chat CopilotKit (voir les règles du projet).

`make e2e` : les parcours Playwright de bout en bout (front web → API → Supabase local),
faux modèle (`LLM_PROVIDER=fake`), sans secret ni réseau externe. Avant d'ouvrir une PR qui
touche `front/`, `src/` ou `supabase/` ; trop lent pour le hook `Stop`.

## Preuve d'un changement : l'observer, pas le raisonner

Un changement se prouve en le regardant tourner, pas en expliquant pourquoi il devrait
marcher.

- **Toujours en mode mobile** : c'est une app mobile, même servie en web pour l'instant.
  Les E2E, les vérifications et les captures se font dans une fenêtre de téléphone
  (viewport, `isMobile`, tactile), jamais en fenêtre de bureau.
- **Changement d'UI** : le vérifier et prendre les captures de preuve avec `playwright-cli`,
  sur la pile locale. Les fichiers vont dans `./tmp/pr-screenshots/` (ignoré par git).
- **Captures jointes à la PR** avec `gh pr create --attach` ou `gh pr comment --attach`,
  dans une section « Preuve ». Changement d'API sans écran : une vraie requête et sa
  réponse, en texte.
- **Jamais** de fichier PNG ou MP4 commité, ni de Gist pour héberger des images.
- **E2E sans `sleep` ni retry** : attendre un état visible, pas une durée. Un test instable
  dont on ne trouve pas la cause est supprimé, la raison notée dans la ROADMAP.

## Tâches Notion

Un changement lié à une tâche Notion (identifiant `TAC-<n>`, base « Skincare AI ») :

- **Titre de PR suffixé par l'identifiant** entre crochets : `feat(front): … [TAC-164]`.
  La propriété « PR » de la carte retrouve la PR par cette recherche.
- **Carte tenue à jour** avec `ntn` : état « En dev » au début, « En review » à
  l'ouverture de la PR, lien de la PR en commentaire, et ce qui reste à faire ou a
  changé par rapport à la carte.

## Commits : Conventional Commits

`type(scope): description`, description en français, courte, à l'impératif ou nominale,
sans majuscule initiale ni point final. Le corps explique le pourquoi quand il n'est pas
évident.

- Types : `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `build`, `ci`.
- Scopes en usage : `agent`, `api`, `ui`, `compte`, `db`, `llm`, `legal`, `deploy`,
  `roadmap`, `resultat`, `front`. En ajouter un seulement s'il reviendra.
- Un commit = un sujet : pas de fonctionnalité et de refonte mêlées.
- Rupture de compatibilité (API, schéma des tables ou du résultat) : `!` après le scope et un pied
  `BREAKING CHANGE:`.

## Worktrees (`worktrunk`)

On gère les worktrees avec `wt` (worktrunk) plutôt que `git worktree` directement :

- **Créer / ouvrir** : `wt switch --create <branche>`, `wt switch <branche>`,
  `wt switch pr:<numéro>` (pour ouvrir directement le worktree d'une PR), `wt list`
  pour l'état. Le hook `[pre-start]` de `.config/wt.toml` copie automatiquement les
  fichiers ignorés listés dans `.worktreeinclude` (`.env`).
- **Après un merge, nettoyer sans attendre qu'on le demande** — dès qu'une PR est mergée,
  la sienne ou une PR d'une pile, dans la même foulée :
  - `git fetch --prune` et remettre `main` à jour (pour que `wt` voie le merge) ;
  - `wt remove <branche>` (avec `--foreground` si besoin d'attendre la fin) : supprime le
    worktree et la branche locale, y compris après un squash-merge (`-D` uniquement si `wt`
    ne détecte plus l'intégration). `wt remove` refuse un worktree avec des modifications
    non commitées : ne pas passer `-f`/`--force`, les signaler ;
  - supprimer la branche distante si GitHub ne l'a pas fait.
  - Seulement les branches dont la PR est mergée : jamais celle d'une PR ouverte ou d'un
    autre travail en cours.

## Règles du projet

- **Secrets** : `.env` n'est jamais commité ni copié dans une image, et aucune clé
  n'apparaît dans une réponse, un log, une trace ou la base. Ne jamais afficher l'objet
  modèle LangChain (sa sérialisation expose la clé).
- **Supabase** : les comptes connectés ne font que lire ; le serveur écrit avec
  `SUPABASE_SECRET_KEY`, qui n'existe que côté serveur, jamais dans un front. La RLS
  reste la frontière : pas de filtre `user_id` côté application pour la sécurité.
  Nouvelle migration avec `supabase migration new`, poussée avec
  `supabase db push --remote --yes </dev/null`, vérifiée en direct (`supabase db query --remote
  --read-only`) puis `supabase db advisors --remote`. Sans `--remote`, la CLI vise
  désormais la base locale. Une table, une vue ou
  une fonction nouvelle passe par `supabase/tests/database/rls.test.sql` (`make test-db`).
  **Droits explicites dans chaque migration** : à partir du 30/10/2026, une nouvelle table
  n'a plus aucun droit par défaut ([annonce](https://github.com/orgs/supabase/discussions/45329)).
  Accorder `select` à `authenticated` si le front la lit, les écritures à `service_role`
  pour le serveur, rien d'autre aux rôles client ; une fonction commence par
  `revoke execute … from public, anon, authenticated`. **Jamais
  `supabase config push`** : `supabase/config.toml` ne reflète pas le projet distant.
- **Prompts** : le texte de `prompts.py` sert de repli, la version Langfuse `production`
  gagne. Modifier un prompt, c'est le republier sur Langfuse, sinon l'ancien reste en
  service. Les limites de longueur vont aussi dans la `description` des champs du
  schéma : le modèle les suit mieux que le prompt.
- **Schéma du résultat** : les modèles de `models/` sont à la fois le schéma que le
  modèle remplit et le format stocké (colonnes d'`analyses` et son `result` en `jsonb`,
  voir le mapping de `supa.py`). Les champs remplis par le code sont cachés au modèle
  (`SkipJsonSchema`, `computed_field`). Un champ ajouté au résultat doit avoir une valeur
  par défaut : les analyses déjà enregistrées doivent toujours se relire.
- **Tests** : sans réseau. `FakeDatabase` (`tests/conftest.py`), l'adaptateur en mémoire
  d'`account.Account`, remplace Supabase, un faux modèle remplace Azure. La RLS et les
  droits se testent en SQL sur la base locale (Docker), jamais sur le projet distant.
  Une règle que la base applique (contrainte, garde d'un `update`, fonction SQL) et que
  `FakeDatabase` recopie a son test dans `tests/test_account_contract.py`, joué sur les
  deux adaptateurs (`make test-db` pour le côté Supabase). Vérifier un changement de
  prompt ou de schéma par un appel réel au modèle avant de le dire fini.
- **Une règle métier s'écrit une fois** : les routes d'`api/` ne font que valider la
  requête et traduire ; la règle va dans le module qui la possède (`jobs.py` pour la vie
  d'une analyse, les règles d'`account.Account` pour les données du compte), et un refus
  y est un `account.Refused`. Si le front a besoin d'une règle, l'API l'envoie calculée
  plutôt que de la recopier en TypeScript.
- **Bibliothèques reconnues plutôt que de la plomberie maison** : quand une bibliothèque
  établie gère proprement un besoin, on prend ses composants et ses hooks built-in au lieu
  de le recoder. Le code maison se limite à ce qu'elle ne fait pas. Pour le chat, c'est
  CopilotKit (composants de chat, états de chargement, appels d'outil rendus, suggestions)
  sur l'agent LangChain enveloppé en AG-UI, avec le checkpointer LangGraph comme historique.
  Ses composants sont web : le front reste web d'abord, et leur équivalent natif est
  `@copilotkit/react-native`, à brancher si l'app part un jour sur les stores.
- **Noms parlants** : un nom dit ce que la chose est ou fait sans qu'on ait à lire son
  corps. Une fonction qui agit porte un verbe (`fetch_user`), une qui renvoie une valeur ou
  un générateur de test porte le nom de ce qu'elle renvoie (`comparable_words`,
  `misspelled_ranges`). Pas d'abréviation ni de nom d'une lettre hors index de boucle, pas
  de terme qui a déjà un autre sens dans le projet (« tokens » désigne ceux du modèle), un
  booléen se lit comme une condition (`typo_tolerated`). Un mauvais nom se corrige au fil
  des fichiers modifiés de toute façon, comme la traduction.
- **Posture non médicale** : jamais de diagnostic, de pathologie ni de médicament ; le
  texte saisi par la personne est toujours encadré (`<<< >>>`, `[[[ ]]]`).
