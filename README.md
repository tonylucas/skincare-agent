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

## Architecture

- **API FastAPI** (`src/skincare/api.py`) : le front (Expo + NativeWind, dans `front/`,
  voir [docs/FRONT.md](docs/FRONT.md) et la section Front ci-dessous) lit directement dans Supabase, mais **toute
  écriture passe par l'API** (`PUT /routine`, `PUT /context`, `POST /analyses`, et le
  chat par ses routes AG-UI `/copilotkit/*`, que relaie le runtime CopilotKit), avec le
  jeton d'accès de la personne en `Authorization: Bearer`. L'API
  borne la taille des textes, qui partent tous dans les prompts, et débite les quotas.
  `GET /export` rassemble tout le compte en un document (portabilité RGPD). Chaque route a un modèle de
  réponse : le schéma OpenAPI décrit tout ce que le front lit, libellés calculés compris.
- **Une analyse est une tâche** (`jobs.py`) : `POST /analyses` vérifie la demande,
  inscrit une ligne `analysis_jobs`, débite le quota, puis répond **202** avec cette
  ligne ; l'analyse tourne en tâche de fond (`BackgroundTasks`) et passe la ligne à
  `done` (avec `analysis_id`, la ligne de l'analyse enregistrée) ou `failed`
  (avec un message en français). Une analyse dure une minute : tenue dans la requête,
  elle se perdait au rechargement et dépassait le délai d'inactivité d'un proxy. Une
  deuxième analyse en cours est refusée (409, sans crédit débité). La tâche de fond lit
  et écrit avec la clé secrète, filtrée sur l'utilisateur vérifié à l'arrivée
  (`Database.detached`) : le jeton peut expirer pendant l'analyse. Limites : les tâches
  tournent dans le processus de l'API (une seule machine ; au démarrage sur Fly, les
  tâches `running` sont closes comme interrompues), une analyse échouée garde son
  crédit, et la table n'est jamais purgée.
- **Supabase** (Postgres + auth + RLS) comme unique service de données
  (`supa.py`, schéma dans `supabase/migrations/`). Chaque requête détient un client
  portant le JWT de la personne connectée : le cloisonnement est fait par les politiques
  RLS, jamais par un filtre applicatif. `account.Account` est la seule interface d'accès aux
  données : elle parle en modèles et porte les règles, `supa.Database` en est
  l'adaptateur Supabase et `FakeDatabase` l'adaptateur en mémoire des tests.
- **Une table par agrégat** (mapping dans `supa.py`, choix et alternatives dans
  [docs/STOCKAGE.md](docs/STOCKAGE.md)) : `profiles` (symptômes et profil),
  `routine_versions` et `routine_items` (une ligne par étiquette), `analyses` (colonnes
  pour ce qu'on filtre ou trie, le reste du résultat en `jsonb`, validé par Pydantic),
  et, hors de ces tables, l'historique du chat dans le checkpointer LangGraph (schéma
  `chat`). Chaque ajout est une insertion : plus d'écriture perdue entre deux
  onglets ou pendant une analyse. Une version se numérote par compte (`V7`) ; la fonction
  SQL `save_routine_version` l'enregistre avec ses étiquettes en une transaction.
- **Quotas quotidiens** vérifiés et incrémentés dans une seule instruction SQL
  (`consume_quota`, `SECURITY DEFINER`) : un contrôle côté application serait contourné
  par un second onglet, et un plafond passé en argument par le client n'est pas un
  plafond. Trois niveaux, dans l'ordre : le quota du jour par compte, puis les crédits
  offerts à ce compte, puis un plafond pour l'ensemble des comptes — le seul qui borne
  vraiment la facture, créer un compte étant gratuit. Le quota est débité par la
  tentative, pas par le succès.
- **Un interrupteur global** (`SKINCARE_PAUSED`) suspend les appels au modèle sans
  redéploiement. C'est comme ça que meurent les side projects IA publics : une facture à
  quatre chiffres un lundi matin.
- **Les produits adoptent leur vrai nom.** L'agent cherche le nom commercial exact en
  ligne et le réécrit dans la routine, sur la même version : renommer n'est pas un
  changement de routine. Les saisies convergent donc vers une forme canonique, ce qui rend
  le cache de plus en plus efficace.
- **Un cache des recherches produits** (`product_cache.py`), partagé par tous les comptes :
  une recherche en ligne par produit pour l'ensemble des utilisateurs, c'est le premier
  levier de coût. Les tables acceptent l'insertion mais pas la réécriture. La
  clé est le nom normalisé (sans casse, accents, ponctuation, ordre des mots) ; les
  orthographes plus éloignées (« gel moussant svr sebiaclear » vs « SEBIACLEAR Gel
  Moussant ») sont présélectionnées par recouvrement de mots puis tranchées par le modèle,
  et le verdict est mémorisé comme alias.
- **Agent LangGraph à 4 nœuds** (`agent.py`) : `research` (identifie les produits de
  la version et documente ingrédients/notes/sources, en parallèle) → `diagnose` (croise
  produits et symptômes pour proposer des causes) → `recommend` (propose les ajustements
  de routine). Un nom de produit ambigu met l'analyse en pause après `research` ; un
  signe à montrer à un médecin l'arrête après `diagnose`, sans note. `review` remplace
  `diagnose` et `recommend` pour « Comparer » un essai à l'analyse de départ. Sortie
  typée via les modèles Pydantic de `models/`.
- **Azure AI Foundry** comme fournisseur du modèle, par `langchain-azure-ai`
  (`llm.py`, configuration lue dans l'environnement). `LLM_PROVIDER=openai` bascule sur
  une API au format OpenAI (DeepSeek aujourd'hui) : Chat Completions, sortie structurée
  par appel d'outil, recherche web par la search API de DeepSeek.
- **Chat sur une analyse** (`chat.py`) : un agent LangChain (`create_agent`) diffusé au
  front en AG-UI (`LangGraphAGUIAgent` de CopilotKit), une conversation par version de
  routine (fil `<user_id>:<version>`, vérifié par l'API contre le jeton). Outils :
  `product_sheet` (la recherche produit de l'analyse, cache d'abord), la recherche web
  d'Azure, et `propose_products`, qui ne laisse passer que des produits vérifiés (fiche lue
  pour cette question, ou dans Mes produits hors routine) et que le front affiche en cartes
  « Ajouter ». L'historique est celui du checkpointer LangGraph (`AsyncPostgresSaver`, schéma
  `chat` de la base, illisible par les comptes) : `POST /copilotkit/chat/history` le relit à
  l'ouverture, `GET /export` l'inclut, la suppression d'un essai ou du compte le purge (trigger
  SQL). Une réponse qui n'aboutit pas (échec, refus du fournisseur, bouton stop) ne laisse
  rien dans le fil et rend son message (3 fois par jour). Les questions de relance sous la
  dernière réponse viennent d'un petit agent à part (`POST /copilotkit/suggestions`), hors
  quota, qui lit le fil stocké plutôt que ce qu'envoie le navigateur. Le runtime demande à
  l'API (`POST /copilotkit/thread`) si un fil est bien celui de l'appelant avant de lancer,
  reprendre ou arrêter une réponse. Le contexte envoyé au modèle est volontairement taillé — mesuré sur une semaine de
  9 produits, l'analyse brute pèse 6 594 tokens dont 65 % de fiches produits verbeuses ; le
  contexte du chat en envoie 2 880 (routine, symptômes, profil, verdict, causes, ajustements,
  noms et actifs des produits). Seuls les 5 derniers échanges sont renvoyés, donc le coût
  d'un tour ne croît pas avec la longueur de la conversation.
- **Prompts pilotés depuis Langfuse** (`prompts.py`) : les six prompts sont gérés dans
  Langfuse (label `production`). Les quatre de l'analyse (`product-research`,
  `routine-diagnosis`, `routine-review`, `routine-recommendation`) sont liés à la trace,
  donc chaque génération dit quelle version de prompt l'a produite ; ceux du chat
  (`analysis-chat`, `chat-suggestions`) sont lus dans Langfuse mais pas liés à la
  génération. Le texte reste en dur dans `prompts.py` : Langfuse
  ne fait que le surcharger. Variables incohérentes, accolade orpheline, API injoignable ou
  clés absentes → repli silencieux sur le texte local.
- **Positionnement non médical et garde-fous d'injection** (`prompts.py`) : le cadrage
  (« pas de diagnostic, pas de pathologie, pas de médicament ») et la consigne sur le
  texte utilisateur sont écrits une fois et injectés dans chaque prompt. Tout champ libre
  est encadré par `<<< >>>` et présenté comme une description, jamais comme une consigne.
- **Traces Langfuse optionnelles** (`tracing.py`) : le callback LangChain est branché sur
  l'invocation du graphe, donc chaque nœud et chaque appel modèle imbriqué (y compris
  l'arbitrage du cache produits) arrive dans Langfuse avec son entrée et sa sortie. Sans
  les deux clés, aucune trace n'est émise et le graphe est strictement identique. Les
  symptômes et le profil sont masqués avant envoi (`mask`) : ce sont des données de santé,
  et le même marquage `<<< >>>` qui cadre l'injection rend la redaction fiable jusque dans
  le prompt rendu.

`models/` contient le contrat de données partagé par tous les modules, un fichier par
sujet (`common.py` : jours et moments, `routine.py`, `analysis.py`, `chat.py`,
`store.py`, le format de l'export) ; `from skincare.models import X` suffit. `make types` en tire les types
TypeScript du front, via le schéma OpenAPI de l'API.

## Configuration

Copier `.env.example` en `.env` et renseigner :

| Variable | Rôle |
| --- | --- |
| `AZURE_AI_INFERENCE_ENDPOINT` | Endpoint Azure AI Foundry (`https://<resource>.services.ai.azure.com/openai/v1`) |
| `AZURE_AI_INFERENCE_API_KEY` | Clé d'API |
| `AZURE_AI_INFERENCE_MODEL` | Nom du déploiement (défaut : `gpt-6.1-terra`, retenu par le [benchmark](docs/benchmarks/2026-11-12-modeles.pdf)) |
| `LLM_PROVIDER` | `azure` (défaut) ou `openai` : la route au format OpenAI ci-dessous |
| `OPENAI_BASE_URL` / `OPENAI_API_KEY` / `OPENAI_MODEL` | API au format OpenAI de `LLM_PROVIDER=openai` (`https://api.deepseek.com/v1`, `deepseek-flash`). La recherche web passe par `OPENAI_BASE_URL/tools/search`, propre à DeepSeek |
| `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` | Projet Supabase (Project Settings → API Keys). La clé `sb_publishable_…` remplace la clé `anon`, dépréciée fin 2026 : c'est la seule qu'un front puisse détenir |
| `SUPABASE_SECRET_KEY` | Clé `sb_secret_…`, **côté serveur uniquement** (l'API). Les comptes connectés ne font que lire : c'est le serveur qui écrit leurs données et le cache des produits, avec cette clé. Sans elle, rien ne s'enregistre |
| `SUPABASE_DB_URL` | URL Postgres de la base (en production le *session pooler* de Supabase, port 5432), pour l'historique du chat : le checkpointer y crée ses tables dans le schéma `chat`. Absente : l'historique reste en mémoire et se perd au redémarrage. En local : `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| `SKINCARE_CORS_ORIGINS` | Origines autorisées à appeler l'API, séparées par des virgules (défaut : `http://localhost:8081`, Expo web) |
| `SKINCARE_PAUSED` | `1` suspend analyses et chat sans redéploiement |
| `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` | Clés du projet Langfuse. Vides : pas de trace |
| `LANGFUSE_BASE_URL` | `https://cloud.langfuse.com` (UE), `https://us.cloud.langfuse.com` (US) ou l'URL de l'instance auto-hébergée |
| `LANGFUSE_TRACING_ENVIRONMENT` | Sépare les traces de développement de celles de production |

Le fichier `.env` est chargé au démarrage (`python-dotenv`) et n'est pas versionné.

## Commandes

| Commande | Effet |
| --- | --- |
| `make install` | `uv sync` — installe les dépendances |
| `make api` | Lance l'API FastAPI (`uvicorn`, rechargement à chaud), documentation sur `/docs` |
| `make test` | `pytest` |
| `make lint` | `ruff check .` |
| `make format` | `ruff format .` |
| `make db` | `supabase db push` — applique les migrations au projet lié |
| `make types` | Régénère les types TypeScript du front : `front/src/api/schema.d.ts` depuis le schéma OpenAPI (sans serveur lancé), `front/src/lib/database.types.ts` depuis le projet Supabase lié |

## Front

Application Expo + NativeWind (TypeScript) dans `front/`, projet npm autonome ; seul
l'export web sort pour l'instant. Détails et choix dans [docs/FRONT.md](docs/FRONT.md).

```sh
cd front
cp .env.example .env   # puis renseigner les trois variables
npm install
npm run web            # Expo web sur http://localhost:8081, l'API doit tourner (make api)
```

| Variable (`front/.env`) | Rôle |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Projet Supabase, clé publishable seulement : tout ce qui est `EXPO_PUBLIC_` finit dans le bundle |
| `EXPO_PUBLIC_API_URL` | Adresse de l'API (défaut du modèle : `http://localhost:8000`) |

Autres scripts : `npm run typecheck`, `npm run lint`, `npm test`, `npm run export:web`.
Après un changement des modèles, de l'API ou du schéma SQL, `make types` (à la racine)
régénère les types du front.

## Déploiement

### Mettre en production

On ne déploie plus depuis son poste : **une release GitHub déclenche le déploiement**.

```sh
gh release create v1.4.0 --target main --generate-notes
```

Cette commande crée le tag `v1.4.0` sur `main` et une page de release dont les notes
listent les PR fusionnées depuis la précédente. Le tag lance
`.github/workflows/deploy.yml`, qui :

1. **vérifie que le commit tagué est sur `main`** ;
2. **vérifie que la CI est déjà verte sur ce commit**. Elle a tourné au push sur `main`
   (`tests.yml` : jobs `back`, `db`, `front` ; `e2e.yml` : job `e2e`). Le déploiement
   ne relance aucun test. Si elle tourne encore (release juste après un merge), il
   l'attend, 45 minutes au plus ; si un job échoue, il s'arrête sans rien toucher :
   corriger, fusionner, publier la version suivante ;
3. **applique les migrations** au projet Supabase (`supabase db push`) ;
4. **déploie l'API**, puis **le runtime CopilotKit**, puis **le front web** sur Fly
   (`make deploy`, `make deploy-copilot`, `make deploy-front`). L'API reçoit le numéro
   de version (`SENTRY_RELEASE`, `LANGFUSE_RELEASE`) : chaque erreur Sentry et chaque
   trace Langfuse porte la version qui l'a produite, ce qui permet de filtrer par release.
   Un déploiement de secours (`make deploy` sans `RELEASE=`) n'en porte aucune.

Les migrations passent avant le code. Une migration doit donc rester compatible avec
l'API encore en service pendant quelques minutes : on ajoute une colonne avec une valeur
par défaut, on ne renomme pas et on ne supprime pas dans la même release que le code qui
cesse de s'en servir. Deux déploiements ne tournent jamais en même temps. Un
déploiement qui échoue en route laisse les étapes déjà faites en place : on corrige, on
fusionne, et on publie une nouvelle version.

**Ce qui ne part pas avec une release** : les prompts (publiés sur Langfuse, voir
`prompts.py`), les secrets (`fly secrets set`) et les réglages des dashboards Supabase
et Azure.

**Revenir en arrière** : relancer le workflow `deploy` du tag précédent (Actions, son run,
« Re-run all jobs »). Le code revient, **pas les migrations** : elles ne se défont pas,
c'est pourquoi elles doivent rester compatibles avec la version précédente.

**Secours** : `make deploy`, `make deploy-copilot` et `make deploy-front` marchent
toujours depuis un poste connecté à Fly (`fly auth login`), mais ils sautent la
vérification de la CI et les migrations.

#### Numéros de version

`vMAJEUR.MINEUR.CORRECTIF` ([SemVer](https://semver.org/lang/fr/)). Le numéro se
déduit des commits fusionnés depuis la dernière release, qui suivent les Conventional
Commits (voir `CLAUDE.md`). Le plus fort l'emporte :

| Depuis la dernière release, au moins un… | On monte | Exemple |
| --- | --- | --- |
| commit avec `!` ou un pied `BREAKING CHANGE:` : API incompatible, schéma des tables ou du résultat cassé | **MAJEUR** (remet les deux autres à 0) | `v1.4.2` → `v2.0.0` |
| `feat` : quelque chose de nouveau pour la personne qui utilise l'app ou pour l'API | **MINEUR** (remet le correctif à 0) | `v1.4.2` → `v1.5.0` |
| seulement des `fix`, `perf`, `refactor`, `docs`, `chore`, `build`, `ci`, `test` | **CORRECTIF** | `v1.4.2` → `v1.4.3` |

- La première release est `v1.0.0` : l'app est déjà en production.
- Un tag ne se déplace et ne se réutilise jamais. Une release ratée se corrige par la
  suivante (`v1.4.3` après `v1.4.2`), pas en reposant `v1.4.2` sur un autre commit.
- Pas de suffixe (`-rc`, `-beta`) : le workflow ne réagit qu'à `vX.Y.Z`.
- Pour voir ce qui partira : `git log --oneline $(git describe --tags --abbrev=0)..origin/main`.

#### Configuration (une fois)

Dans GitHub, Settings → Environments, un environnement `production` :

- *Deployment branches and tags* : seulement les tags `v*` ;
- secret `FLY_API_TOKEN` : `fly tokens create org` (un jeton `deploy` ne vaut que pour
  une application, et il y en a trois) ;
- secret `SUPABASE_DB_URL` : l'URL du **Session pooler** (dashboard Supabase → Connect),
  mot de passe compris. Les runners GitHub n'ont pas d'IPv6, et l'hôte direct n'est
  joignable qu'en IPv6.

### Les applications

Fly.io, application `skincare-agent`, une machine à Paris (`cdg`), toujours allumée :
**https://skincare-agent.fly.dev**. L'image sert l'API FastAPI (`uvicorn`, port 8000,
contrôle de santé `GET /health`). La base est chez Supabase, rien n'est stocké sur la
machine.

Le front web est une deuxième application, `skincare-ai`
(**https://skincare-ai.fly.dev**) : l'export web d'Expo servi par nginx
(`front/Dockerfile`, `front/fly.toml`), arrêtée hors trafic. Les `EXPO_PUBLIC_*` sont
figées au build (`[build.args]` de `front/fly.toml`) ; l'API accepte son origine par
le secret `SKINCARE_CORS_ORIGINS`. Déploiement : `make deploy-front`.

Le chat passe par une troisième application, `skincare-copilot`
(**https://skincare-copilot.fly.dev/api/copilotkit**) : le runtime CopilotKit (Node 22,
`copilot/server.mjs`, `copilot/Dockerfile`, `copilot/fly.toml`). Il relaie le chat du
front aux routes `/copilotkit/*` de l'API par le réseau privé de Fly
(`http://skincare-agent.internal:8000`), en ne transmettant que le jeton de la personne
(`Authorization`) et son IP (`fly-client-ip`) : c'est l'API qui vérifie tout (compte, âge,
frein d'urgence, quota, propriétaire de la conversation). Il ne détient **aucun secret**
(ni clé de modèle, ni clé Supabase) et sa télémétrie CopilotKit est coupée. Ses seules
routes servies sont `info`, `agent/:id/run|connect|stop|suggest` ; sans `Authorization`,
il répond 401. Une seule machine, toujours allumée : le verrou « une question à la fois »
et le bouton stop vivent dans sa mémoire. Déploiement : `make deploy-copilot`.

| Variable (runtime, `[env]` de `copilot/fly.toml`) | Production | En local (défaut) |
| --- | --- | --- |
| `SKINCARE_API_URL` | `http://skincare-agent.internal:8000` | `http://127.0.0.1:8000` |
| `SKINCARE_CORS_ORIGINS` | `https://skincare-ai.fly.dev` (plusieurs : séparées par des virgules) | `http://localhost:8081` |
| `PORT` | `4000` | `4000` |
| `COPILOTKIT_TELEMETRY_DISABLED` | `true` | `true` (posée par `make copilot`) |

En local : `make api` puis `make copilot` (installe `copilot/node_modules` au premier
lancement), et le front pointe sur `EXPO_PUBLIC_COPILOT_URL=http://localhost:4000/api/copilotkit`.
`curl localhost:4000/health` répond `{"status":"ok"}`.

Première mise en production (à faire une fois, à la main) :

1. `fly apps create skincare-copilot` ;
2. `make deploy` : l'API écoute désormais aussi en IPv6 (`--host=` vide dans le
   `Dockerfile` : IPv4 et IPv6), seul protocole du réseau privé ;
3. `make deploy-copilot` ;
4. `EXPO_PUBLIC_COPILOT_URL` dans les `[build.args]` de `front/fly.toml`, puis
   `make deploy-front`.

| Commande | Effet |
| --- | --- |
| `gh release create vX.Y.Z --target main --generate-notes` | **Mise en production** (voir plus haut) |
| `make deploy` | Secours : construit l'image de l'API et la déploie (`fly deploy --ha=false`) |
| `make deploy-front` | Secours : idem pour le front web (`skincare-ai`, depuis `front/`) |
| `make deploy-copilot` | Secours : idem pour le runtime CopilotKit (`skincare-copilot`, depuis `copilot/`) |
| `fly logs -a skincare-copilot` | Logs du runtime (erreurs de relais vers l'API) |
| `fly secrets set SKINCARE_PAUSED=1 -a skincare-agent` | **Frein d'urgence** : suspend analyses et chat, redémarrage en quelques secondes, sans rebuild. `=0` pour reprendre |
| `fly logs -a skincare-agent` | Logs, où partent les détails des erreurs masquées à l'écran |
| `fly secrets list -a skincare-agent` | Noms des secrets (jamais leurs valeurs) |

- **Les secrets ne sont jamais dans l'image** : `.dockerignore` exclut `.env`, et les
  clés sont posées avec `fly secrets`.
- **Une seule machine** : en ajouter une double la facture sans rien apporter à ce
  volume. Les analyses tournent en tâche de fond dans le processus de l'API, et chaque
  démarrage sur Fly clôt les tâches `running` comme interrompues : une deuxième machine
  couperait celles de la première. En ajouter une demandera d'abord une vraie file de
  tâches.
- **512 Mo** suffisent à l'API.
- Côté Supabase, la *Site URL* doit être l'adresse du front web une fois hébergé, sinon
  le lien de confirmation renvoie vers le poste local. `http://localhost:8081` (Expo web)
  va dans les *Redirect URLs* pour le développement.
- Côté Azure, une alerte de budget (Cost Management → Budgets) : c'est elle qui prévient
  qu'il faut tirer le frein d'urgence.

La suite est dans [docs/ROADMAP.md](docs/ROADMAP.md).

## Base de données

Le schéma vit dans `supabase/migrations/`. `make db` l'applique au projet lié
(`supabase link` au préalable). Les politiques RLS sont la frontière de sécurité :

- `profiles`, `routine_versions`, `routine_items`, `analyses`, `quota_usage` :
  lisibles par leur seul propriétaire, **jamais modifiables par un compte connecté**. Un front détient le jeton de la personne : s'il pouvait écrire, il
  écrirait n'importe quelle taille de texte, que chaque analyse enverrait au modèle.
  Le serveur écrit donc avec la clé secrète, en filtrant sur l'identifiant renvoyé par
  Supabase Auth, jamais sur une valeur envoyée par l'appelant ;
- schéma `chat` (checkpoints LangGraph du chat) : **aucun droit** pour `anon` ni
  `authenticated`, pas même l'usage du schéma ; l'API le lit et l'écrit seule, et vérifie
  le propriétaire du fil. Ses tables sont créées par le checkpointer lui-même au démarrage ;
- `products`, `product_aliases` : lisibles par tout compte connecté, écrits par le
  serveur seul (une fiche plantée par un compte serait lue par tous) ;
- `analysis_jobs` : une ligne par analyse lancée (`running`, `done`, `failed`), lisible
  par son seul propriétaire, écrite par le serveur seul (une personne qui repasserait sa
  tâche à `running` se bloquerait, ou simulerait une analyse finie). Un index unique
  partiel sur `user_id` quand `status = 'running'` interdit deux analyses en cours pour
  un même compte : deux onglets ou un double clic passeraient tous deux un contrôle
  applicatif ;
- `consume_quota(kind)` et `delete_account()` : deux fonctions `SECURITY DEFINER`, la
  seconde permettant à quelqu'un d'effacer son compte depuis un front, sans passer par
  le serveur. `supabase db advisors` les signale comme exécutables par les
  comptes connectés : c'est voulu, c'est leur raison d'être. Chacune vérifie `auth.uid()`
  dans son corps, tourne avec `search_path = ''`, et n'est exécutable ni par `anon` ni par
  `public`. Ce sont les deux seules fonctions de ce type, et il ne faut pas en ajouter
  pour contourner une erreur de permission.

### Quotas et crédits

Tout se règle depuis le dashboard, sans migration ni déploiement, effet immédiat :

- **Limites** : Table Editor → `quota_limits`. `per_user` par compte et par jour,
  `global` pour tous les comptes ensemble. Valeurs initiales : 5 et 100 analyses, 30 et
  1 000 messages.
- **Crédits** pour un compte (le sien pour tester, ou pour compenser un bug), dans le SQL
  Editor :

  ```sql
  select private.grant_credits('quelquun@example.org', 'analyses', 5, 'bug du 24/09');
  ```

  Les crédits s'ajoutent au solde, ne se remettent pas à zéro chaque jour, et ne servent
  qu'une fois le quota du jour épuisé. Ils restent soumis au plafond global. La fonction
  vit dans le schéma `private`, non exposé, et n'est exécutable par aucun rôle de l'API.

Aucune de ces tables n'est modifiable par un client : chacun peut lire ses propres
limites et son solde, personne ne peut les changer.

### Configuration du projet

Les réglages d'authentification (SMTP, Site URL, modèles d'e-mail) se font dans le
dashboard. **Ne pas lancer `supabase config push`** : `config.toml` contient les valeurs
par défaut de `supabase init`, prévues pour le développement local, et les pousser
désactiverait la confirmation par e-mail et remettrait la Site URL sur `127.0.0.1:3000`.
`supabase config diff` montre l'écart.

Le modèle de l'e-mail de confirmation est versionné dans
`supabase/templates/confirmation.html`, à coller dans Authentication → Emails → Templates
→ Confirm signup.

### Base locale

Une migration s'essaie d'abord sur un Supabase local (Docker), jamais sur le projet
distant :

| Commande | Effet |
| --- | --- |
| `supabase start` / `supabase stop` | Démarre / arrête la pile locale |
| `supabase db reset --local` | Rejoue toutes les migrations sur une base vide |
| `supabase db advisors --local` | Contrôles de sécurité et de performance |
| `supabase gen types typescript --local --schema public` | Types des tables, avant le push |
| `supabase status -o env` | URL et clés locales |

Base : `postgresql://postgres:postgres@127.0.0.1:54322/postgres`, API sur
`http://127.0.0.1:54321`, Studio sur `http://127.0.0.1:54323` (identifiants par défaut
de Supabase local, pas des secrets). Pour faire tourner l'API et le front dessus, passer
`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` et `SUPABASE_SECRET_KEY` (et leurs
équivalents `EXPO_PUBLIC_*`) en variables d'environnement : elles priment sur les `.env`.
L'analyse et le chat appellent toujours Azure.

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
- **Ce n'est pas un avis médical.** Les analyses sont indicatives ; un problème de peau
  persistant relève d'un dermatologue.
