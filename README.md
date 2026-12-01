# skincare-agent

Suivi d'une routine skincare hebdomadaire, versionnée, avec un agent IA qui relie
les symptômes de peau déclarés aux produits utilisés.

On saisit sa semaine (matin / soir, sept jours) sous forme d'étiquettes de produits —
décocher une étiquette la met de côté sans la perdre —, on enregistre : chaque
enregistrement crée une nouvelle version si le contenu a changé. On décrit ensuite
ses symptômes (« rougeurs sur les joues depuis lundi »), éventuellement son profil (âge,
type de peau, ville), et l'agent rend une analyse attachée à cette version : une note sur
10, les causes probables, des ajustements priorisés et les fiches produits. L'historique
des versions et des analyses reste consultable.

> **Une app web ouverte au public, en production, où un agent LLM croise une routine
> skincare versionnée et des symptômes déclarés pour en tirer des causes probables et des
> ajustements, sous quotas, sans posture médicale.**
> Side project mené seul de bout en bout depuis septembre 2026 : agent, API, base, front
> mobile, évaluation et déploiement. En ligne : [skincare-ai.fly.dev](https://skincare-ai.fly.dev).
>
> Les conseils sont générés par une IA à titre informatif et ne remplacent pas l'avis d'un
> dermatologue.

```mermaid
flowchart LR
  front["Front Expo<br/>(web, mobile d'abord)"] -- lecture seule, RLS --> db[("Supabase<br/>Postgres + Auth")]
  front -- écritures, JWT --> api["API FastAPI"]
  front -- chat --> copilot["Runtime CopilotKit<br/>(sans secret)"] -- AG-UI --> api
  api -- "202 + tâche de fond" --> agent
  subgraph agent["Agent LangGraph"]
    research["recherche produit<br/>(cache partagé, web)"] --> diagnose["diagnostic"] --> recommend["ajustements"]
    diagnose -. "signe médical, sans note" .-> stop(("fin"))
  end
  api -- "clé serveur, quotas SQL" --> db
  agent -- traces masquées --> langfuse["Langfuse<br/>prompts, traces, datasets"]
```

| Ce que le projet a demandé | Où le lire |
| --- | --- |
| **Agent LLM à sortie structurée** : graphe à nœuds conditionnels (pause sur un nom de produit ambigu, arrêt sur un signe médical), sortie Pydantic qui sert aussi de format stocké | [`agent.py`](src/skincare/agent.py), [`models/`](src/skincare/models/), [`docs/RESULTAT.md`](docs/RESULTAT.md) |
| **Isolation multi-comptes portée par la base** : la RLS comme seule frontière, comptes en lecture seule, écritures par le serveur, droits testés en SQL | [`supabase/migrations/`](supabase/migrations/), [`rls.test.sql`](supabase/tests/database/rls.test.sql), [`supa.py`](src/skincare/supa.py) |
| **Maîtrise du coût LLM** : quotas vérifiés et débités en une instruction SQL sur trois niveaux, cache produit mutualisé entre comptes avec arbitrage des orthographes par le modèle, frein d'urgence, contexte du chat taillé | [`quota_limits_and_credits.sql`](supabase/migrations/20260924175310_quota_limits_and_credits.sql), [`product_cache.py`](src/skincare/product_cache.py), [`chat.py`](src/skincare/chat.py) |
| **Évaluation avant chaque changement de modèle ou de prompt** : datasets Langfuse, LLM juge, sept modèles comparés avant d'en retenir un, évaluation hebdomadaire en CI | [`evals/`](evals/), [`docs/benchmarks/`](docs/benchmarks/), [`eval.yml`](.github/workflows/eval.yml) |
| **Garde-fous d'une IA grand public** : posture non médicale injectée dans chaque prompt, saisie encadrée contre l'injection, données de santé masquées dans les traces, catalogue des cas où une analyse ne doit pas aboutir | [`prompts.py`](src/skincare/prompts.py), [`tracing.py`](src/skincare/tracing.py), [`docs/GUARDRAILS.md`](docs/GUARDRAILS.md) |
| **Tâches longues et chat en streaming** : analyse d'une minute en tâche de fond (202, suivie en direct par le front), chat AG-UI par CopilotKit avec historique dans un checkpointer Postgres, front Expo typé depuis l'OpenAPI | [`jobs.py`](src/skincare/jobs.py), [`chat.py`](src/skincare/chat.py), [`copilot/`](copilot/), [`front/`](front/) |
| **Tests à tous les étages et livraison par release** : un même contrat joué sur l'adaptateur en mémoire et sur Supabase, tests par propriétés, E2E Playwright en viewport mobile, déploiement déclenché par une release une fois la CI verte | [`test_account_contract.py`](tests/test_account_contract.py), [`test_product_cache_properties.py`](tests/test_product_cache_properties.py), [`front/e2e/`](front/e2e/), [`deploy.yml`](.github/workflows/deploy.yml) |

**Mesuré, pas affirmé** — modèle retenu après comparaison de sept : 4,21/5 au juge et
24/24 cas réussis sur le dataset d'analyse, 45/45 fiches produit correctes, en 9,7 s par
analyse contre 21 à 27 s pour les modèles de qualité égale
([analyse](docs/benchmarks/2026-11-12-modeles.pdf),
[recherche produit](docs/benchmarks/2026-11-12-recherche-produit.pdf)) ; contexte du chat
ramené de 6 594 à 2 880 tokens ; 262 tests Python, 59 assertions pgTAP, 65 tests front et
9 parcours E2E.

## Architecture en bref

- **Front Expo + NativeWind** (`front/`) : web d'abord, code compatible natif. Il lit
  Supabase directement, sous RLS, et n'écrit que par l'API.
- **API FastAPI** (`api.py`) : valide les requêtes, borne les textes qui partent dans
  les prompts, débite les quotas et lance l'analyse en tâche de fond (202, `jobs.py`).
- **Agent LangGraph** (`agent.py`) : `research` → `diagnose` → `recommend`, ou `review`
  pour comparer un essai ; sortie typée Pydantic, stockée telle quelle.
- **Chat** (`chat.py`) : un agent LangChain servi en AG-UI, relayé par un runtime
  CopilotKit sans secret (`copilot/`), historique dans un checkpointer Postgres.
- **Supabase** : Postgres et Auth ; la RLS est la seule frontière entre comptes, les
  quotas sont vérifiés et débités en SQL.
- **Modèle** : Azure AI Foundry (`gpt-6.1-terra`), une API au format OpenAI en option, un
  faux modèle pour les E2E (`llm.py`).
- **Langfuse** : prompts versionnés (le texte de `prompts.py` sert de secours), traces
  aux données de santé masquées, datasets d'évaluation.
- **Fly.io** : trois applications (API, front, runtime), déployées par une release
  GitHub une fois la CI verte ; erreurs dans Sentry.

Le détail de chaque brique et de ses choix : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Lancer en local

Sans aucune clé : Supabase local et un faux modèle. Prérequis : `uv`, Node 22, Docker et
la CLI Supabase.

```sh
make install                 # dépendances Python (uv sync)
(cd front && npm install)    # dépendances du front
supabase start               # Postgres, Auth et API Supabase en local (Docker)

cd front
sh e2e/stack.sh api          # API sur http://localhost:8100, migrations locales appliquées
sh e2e/stack.sh web          # second terminal : l'app sur http://localhost:8180
```

Les analyses rendent alors des réponses figées. Avec le vrai modèle et le chat : la
configuration de [docs/DEVELOPPEMENT.md](docs/DEVELOPPEMENT.md).

```sh
make test       # tests Python, sans réseau
make test-db    # RLS et droits en SQL (pgTAP), sur la base locale
make e2e        # parcours Playwright en viewport mobile, front → API → Supabase local
make lint
(cd front && npm test && npm run typecheck)
```

## Documentation

| Document | Contenu |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Chaque brique et ses choix |
| [DEVELOPPEMENT.md](docs/DEVELOPPEMENT.md) | Variables d'environnement, commandes, front, base locale |
| [DEPLOIEMENT.md](docs/DEPLOIEMENT.md) | Mise en production par release, numéros de version, applications Fly |
| [BASE.md](docs/BASE.md) | Droits et RLS par table, quotas et crédits |
| [STOCKAGE.md](docs/STOCKAGE.md) | Pourquoi une table par agrégat, options comparées |
| [RESULTAT.md](docs/RESULTAT.md) | Schéma du résultat structuré de l'analyse |
| [GUARDRAILS.md](docs/GUARDRAILS.md) | Quand une analyse ne doit pas aboutir, et ce que voit la personne |
| [PRODUITS.md](docs/PRODUITS.md) | Résolution des noms de produits et cache partagé |
| [FRONT.md](docs/FRONT.md) | Le front Expo, écran par écran |
| [benchmarks/](docs/benchmarks/) | Comparatifs de modèles (analyse, recherche produit) |
| [ROADMAP.md](docs/ROADMAP.md) | Ce qui reste à faire |

## Limites connues

- **Un mauvais alias produit contamine tout le monde.** Le cache est mutualisé et les
  tables n'autorisent pas la réécriture : corriger demande une intervention en base.
- **La recherche web est déléguée au modèle.** Les fiches produits reposent sur ce que
  le modèle connaît ou retrouve ; les sources citées doivent être vérifiées et peuvent
  être incomplètes ou datées.
- **Rien ne purge l'historique.** Versions, analyses et fils du chat (schéma `chat`)
  s'accumulent sans durée de conservation ; seul le fil d'une version supprimée ou d'un
  essai abandonné est purgé (et tout part avec le compte). `analysis_jobs` grandit de
  même, d'une ligne par analyse lancée.
- **Le climat n'est pas mesuré.** Le lieu saisi dans le profil est interprété par le
  modèle à partir de ce qu'il en sait ; aucune API météo n'est appelée.
