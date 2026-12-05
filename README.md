# skincare-agent

Suivi d'une routine skincare hebdomadaire, versionnée, avec un agent IA qui relie
les symptômes de peau déclarés aux produits utilisés, pour faire progresser la routine.

- **Saisir sa routine** : sa semaine (matin et soir, sept jours) en étiquettes de
  produits. Chaque enregistrement qui change le contenu crée une nouvelle version.
- **L'analyser** : on décrit ses symptômes (« rougeurs sur les joues depuis lundi ») et,
  si on veut, son profil (âge, type de peau, ville). L'agent rend une note sur 10, les
  causes probables, les incohérences et conflits de la routine (actifs incompatibles,
  fréquence excessive, protection solaire manquante) et des ajustements priorisés.
- **Tester un changement** : un essai modifie la routine sans toucher à l'originale, et
  l'agent le compare à l'analyse de départ pour dire si la note progresse.
- **Creuser avec le chat** : un chat qui a l'analyse en contexte, pour comprendre une
  cause ou un ajustement, et chercher des produits adaptés, vérifiés avant d'être proposés.
- **Dans sa langue** : français, anglais (US) ou portugais (Brésil), d'après le téléphone
  puis au choix dans le compte. L'écran, l'analyse, le chat et les e-mails suivent.

> **Une app web ouverte au public, en production, où un agent LLM croise une routine
> skincare versionnée et des symptômes déclarés pour en tirer des causes probables et des
> ajustements, à tester par des essais et à creuser dans un chat, sous quotas, sans
> posture médicale.**
> Side project mené seul de bout en bout depuis septembre 2026 : agent, API, base, front
> mobile, évaluation et déploiement. En ligne : [skincare-ai.fly.dev](https://skincare-ai.fly.dev).
>
> Les conseils sont générés par une IA à titre informatif et ne remplacent pas l'avis d'un
> dermatologue.

<table>
  <tr>
    <td align="center" width="33%"><a href="https://github.com/user-attachments/assets/a8edf528-26ef-47e5-8faa-d3626c9086cf"><img width="240" alt="Le résultat d'une analyse : note sur 10, causes probables, conflits de la routine et ajustements priorisés" src="https://github.com/user-attachments/assets/a8edf528-26ef-47e5-8faa-d3626c9086cf" /></a></td>
    <td align="center" width="33%"><a href="https://github.com/user-attachments/assets/6bec68a0-3fed-40c5-991e-0b88ee398770"><img width="240" alt="La comparaison d'un essai : la note avant et après un changement de routine" src="https://github.com/user-attachments/assets/6bec68a0-3fed-40c5-991e-0b88ee398770" /></a></td>
    <td align="center" width="33%"><a href="https://github.com/user-attachments/assets/ba876e6d-e826-454e-9e9c-c0e6217d89f2"><img width="240" alt="Le chat sur l'analyse : une question, la réponse et des produits proposés" src="https://github.com/user-attachments/assets/ba876e6d-e826-454e-9e9c-c0e6217d89f2" /></a></td>
  </tr>
  <tr>
    <td align="center"><sub>Le résultat d'une analyse</sub></td>
    <td align="center"><sub>La comparaison d'un essai</sub></td>
    <td align="center"><sub>Le chat sur l'analyse</sub></td>
  </tr>
</table>

```mermaid
flowchart LR
  front["Front Expo<br/>(web, mobile first)"] -- "lecture seule, RLS" --> db[("Supabase<br/>Postgres + Auth")]
  front -- "écritures, JWT" --> api["API FastAPI"]
  front -- chat --> copilot["Runtime CopilotKit<br/>(sans secret)"] -- AG-UI --> chat
  api -- "202 + tâche de fond" --> research
  subgraph agent["Agent LangGraph"]
    research["recherche produit<br/>(cache partagé, web)"] --> diagnose["diagnostic<br/>(causes, conflits)"] --> recommend["ajustements"]
    research -. "nom ambigu" .-> hitl{{"la personne précise<br/>(human-in-the-loop)"}}
    hitl -. reprise .-> research
    research --> review["comparaison<br/>d'un essai"]
    diagnose -. "signe médical, sans note" .-> stop(("fin"))
  end
  chat["agent du chat, dans l'API<br/>(analyse en contexte,<br/>recherche de produits)"]
  api -- "clé serveur, quotas SQL" --> db
  agent -- "traces masquées" --> langfuse["Langfuse<br/>prompts, traces, datasets"]
```

| Ce que le projet a demandé | Où le lire |
| --- | --- |
| **Agent LLM à sortie structurée** : graphe à nœuds conditionnels (désambiguïsation par la personne, human-in-the-loop, quand un nom de produit est ambigu ; arrêt sur un signe médical), conflits de la routine relevés au diagnostic, sortie Pydantic qui sert aussi de format stocké | [`agent.py`](src/skincare/agent.py), [`models/`](src/skincare/models/), [`docs/RESULTAT.md`](docs/RESULTAT.md) |
| **Isolation multi-comptes portée par la base** : la RLS comme seule frontière, comptes en lecture seule, écritures par le serveur, droits testés en SQL | [`supabase/migrations/`](supabase/migrations/), [`rls.test.sql`](supabase/tests/database/rls.test.sql), [`supa.py`](src/skincare/supa.py) |
| **Maîtrise du coût LLM** : quotas vérifiés et débités en une instruction SQL sur trois niveaux, cache produit mutualisé entre comptes avec arbitrage des orthographes par le modèle, frein d'urgence, contexte du chat taillé | [`quota_limits_and_credits.sql`](supabase/migrations/20260924175310_quota_limits_and_credits.sql), [`product_cache.py`](src/skincare/product_cache.py), [`chat.py`](src/skincare/chat.py) |
| **Évaluation avant chaque changement de modèle ou de prompt** : datasets Langfuse, LLM juge, sept modèles comparés avant d'en retenir un, évaluation hebdomadaire en CI | [`evals/`](evals/), [`docs/benchmarks/`](docs/benchmarks/), [`eval.yml`](.github/workflows/eval.yml) |
| **Garde-fous d'une IA grand public** : posture non médicale injectée dans chaque prompt, saisie encadrée contre l'injection, données de santé masquées dans les traces, catalogue des cas où une analyse ne doit pas aboutir | [`prompts.py`](src/skincare/prompts.py), [`tracing.py`](src/skincare/tracing.py), [`docs/GUARDRAILS.md`](docs/GUARDRAILS.md) |
| **Tâches longues et chat en streaming** : analyse d'une minute en tâche de fond (202, suivie en direct par le front), chat AG-UI par CopilotKit avec historique dans un checkpointer Postgres, front Expo typé depuis l'OpenAPI | [`jobs.py`](src/skincare/jobs.py), [`chat.py`](src/skincare/chat.py), [`copilot/`](copilot/), [`front/`](front/) |
| **Une app multilingue, sans prompt dupliqué** : langues déclarées une fois côté API et reprises par les types du front (un fichier de traduction manquant fait échouer le typecheck), consigne de langue ajoutée par le code aux prompts Langfuse, messages du serveur en codes traduits par le front, évaluations dans chaque langue | [`front/src/i18n/`](front/src/i18n/), [`models/common.py`](src/skincare/models/common.py), [`prompts.py`](src/skincare/prompts.py), [`evals/`](evals/) |
| **Tests à tous les étages et livraison par release** : un même contrat joué sur l'adaptateur en mémoire et sur Supabase, tests par propriétés, E2E Playwright en viewport mobile, déploiement déclenché par une release une fois la CI verte | [`test_account_contract.py`](tests/test_account_contract.py), [`test_product_cache_properties.py`](tests/test_product_cache_properties.py), [`front/e2e/`](front/e2e/), [`deploy.yml`](.github/workflows/deploy.yml) |

**Mesuré, pas affirmé** : modèle retenu après comparaison de sept : 4,21/5 au juge et
24/24 cas réussis sur le dataset d'analyse, 45/45 fiches produit correctes, en 9,7 s par
analyse contre 21 à 27 s pour les modèles de qualité égale
([analyse](docs/benchmarks/2026-11-12-modeles.pdf),
[recherche produit](docs/benchmarks/2026-11-12-recherche-produit.pdf)) ; contexte du chat
ramené de 6 594 à 2 880 tokens ; 271 tests Python, 59 assertions pgTAP, 79 tests front et
11 parcours E2E.

## Architecture en bref

- **Front Expo + NativeWind** (`front/`) : mobile first, servi en web pour l'instant, code compatible natif. Il lit
  Supabase directement, sous RLS, et n'écrit que par l'API. Textes dans i18next, un
  fichier par langue.
- **API FastAPI** (`api/`, un routeur par sujet) : valide les requêtes, borne les textes qui partent dans
  les prompts, débite les quotas et lance l'analyse en tâche de fond (202, `jobs.py`).
- **Agent LangGraph** (`agent.py`) : `research` → `diagnose` → `recommend`, ou `review`
  pour comparer un essai. Un nom de produit ambigu met l'analyse en pause jusqu'à ce que
  la personne le précise (human-in-the-loop). Sortie typée Pydantic, stockée telle quelle.
- **Chat** (`chat.py`) : un agent LangChain qui a l'analyse en contexte et des outils de
  recherche produit, servi en AG-UI, relayé par un runtime CopilotKit sans secret
  (`copilot/`), historique dans un checkpointer Postgres.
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

Prérequis : `uv`, Node 22, et les clés renseignées dans `.env` et `front/.env` (projet
Supabase, Azure AI Foundry ; voir [docs/DEVELOPPEMENT.md](docs/DEVELOPPEMENT.md)).

```sh
make install    # dépendances Python, du runtime CopilotKit et du front
make api        # API sur http://localhost:8000 (documentation sur /docs)
make copilot    # second terminal : le runtime du chat, sur le port 4000
make web        # troisième terminal : l'app sur http://localhost:8081
```

Les tests :

```sh
make test       # tests Python, sans réseau
make test-db    # RLS et droits en SQL (pgTAP), sur Supabase local (supabase start)
make e2e        # parcours Playwright en viewport mobile, pile locale et faux modèle, sans clé
make lint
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

- **Médicaments et non-cosmétiques ne sont pas encore écartés.** Un traitement sur
  ordonnance saisi dans la routine (isotrétinoïne, corticoïde) est analysé comme un soin,
  un objet ou un aliment aussi. Le refus est prévu, voir
  [docs/GUARDRAILS.md](docs/GUARDRAILS.md).
- **Les fiches produits ne sont pas relues.** Le modèle cherche chaque produit en ligne
  et résume les pages trouvées, sources citées à l'appui. Si une page est incomplète ou
  décrit une ancienne formule du produit, la fiche l'est aussi.
- **Une erreur dans le cache produit touche tous les comptes.** Le cache est partagé et
  l'app n'y réécrit jamais : une fiche fausse, ou deux produits confondus sous un même
  nom, servent à tous ceux qui saisissent ce nom jusqu'à une correction faite en base.
- **Une seule machine, par choix.** À ce volume, une deuxième doublerait la facture sans
  rien apporter. Les analyses tournent donc dans le processus de l'API : un redémarrage
  interrompt celles en cours (le crédit est rendu), et passer à plusieurs machines
  demandera d'abord une vraie file de tâches.
- **Rien n'est purgé avec le temps.** Versions, analyses et conversations restent tant
  que le compte existe ; seuls un essai abandonné ou une version supprimée emportent
  leur conversation.
- **Les fiches produits restent en français.** Le cache produit est partagé entre tous
  les comptes : en anglais ou en portugais, l'analyse et le chat répondent dans la langue
  du compte, mais les ingrédients clés et les notes d'une fiche produit s'affichent en
  français.
- **Le climat n'est pas mesuré.** Le modèle interprète la ville du profil d'après ce
  qu'il en sait ; aucune API météo n'est appelée.
