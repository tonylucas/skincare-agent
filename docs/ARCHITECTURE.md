# Architecture

Le détail de chaque brique et de ses choix. Vue d'ensemble : le [README](../README.md).

- **API FastAPI** (`src/skincare/api/`) : le front (Expo + NativeWind, dans `front/`,
  voir [FRONT.md](FRONT.md) et [DEVELOPPEMENT.md](DEVELOPPEMENT.md)) lit directement dans Supabase, mais **toute
  écriture passe par l'API** (`PUT /routine`, `PUT /context`, `POST /analyses`, et le
  chat par ses routes AG-UI `/copilotkit/*`, que relaie le runtime CopilotKit), avec le
  jeton d'accès de la personne en `Authorization: Bearer`. L'API
  borne la taille des textes, qui partent tous dans les prompts, et débite les quotas.
  `GET /export` rassemble tout le compte en un document (portabilité RGPD). Chaque route a un modèle de
  réponse : le schéma OpenAPI décrit tout ce que le front lit, libellés calculés compris.
  `api/app.py` assemble l'application ; un routeur par sujet (`routine` : semaine,
  versions, Mes produits et `/context` ; `me` : export et compte ; `analyses` ;
  `copilotkit` : le chat, hors du schéma), les refus dans `errors`, les plafonds de taille
  et de débit dans `limits`, l'appelant (jeton, débit) dans `deps`.
- **Une analyse est une tâche** (`jobs.py`) : `POST /analyses` vérifie la demande,
  inscrit une ligne `analysis_jobs`, débite le quota, puis répond **202** avec cette
  ligne ; l'analyse tourne en tâche de fond (`BackgroundTasks`) et passe la ligne à
  `done` (avec `analysis_id`, la ligne de l'analyse enregistrée) ou `failed`
  (avec un code d'erreur dans `error`, voir le point suivant ; les lignes plus anciennes y
  gardent une phrase en français). Une analyse dure une minute : tenue dans la requête,
  elle se perdait au rechargement et dépassait le délai d'inactivité d'un proxy. Une
  deuxième analyse en cours est refusée (409, sans crédit débité). La tâche de fond lit
  et écrit avec la clé secrète, filtrée sur l'utilisateur vérifié à l'arrivée
  (`Database.detached`) : le jeton peut expirer pendant l'analyse. Limites : les tâches
  tournent dans le processus de l'API (une seule machine ; au démarrage sur Fly, les
  tâches `running` sont closes comme interrompues), une analyse échouée garde son
  crédit, et la table n'est jamais purgée.
- **Les erreurs parlent en codes** (`error_texts.py`) : un refus (`account.Refused`
  du domaine, `api.CodedError` de l'API) porte un code stable (`stale_routine`,
  `analysis_quota_exhausted`…) que le front traduit (`errors.server.<code>`, dans
  `front/src/i18n/fr-FR.json`). Le corps reste `{"detail", "code"}`, plus
  `"params"` quand le texte a des blancs (`{"limit": 3}`) : `detail` garde le texte
  français, en repli pour un client ancien ou un code qu'il ne connaît pas encore. Même
  forme dans un `RUN_ERROR` du chat ; un refus d'un validateur Pydantic sort en 422 avec le
  code dans `detail[].type`, le texte dans `msg` et les blancs dans `ctx`. Une tâche
  d'analyse échouée garde le code dans `error`, sauf le signe médical : sa phrase est
  écrite par le modèle. Un code lu par un front ne change jamais de sens ;
  `tests/test_error_texts.py` vérifie que chaque code levé a son texte et que le fichier
  du front recopie la table du serveur.
- **Supabase** (Postgres + auth + RLS) comme unique service de données
  (`supa.py`, schéma dans `supabase/migrations/`). Chaque requête détient un client
  portant le JWT de la personne connectée : le cloisonnement est fait par les politiques
  RLS, jamais par un filtre applicatif. `account.Account` est la seule interface d'accès aux
  données : elle parle en modèles et porte les règles, `supa.Database` en est
  l'adaptateur Supabase et `FakeDatabase` l'adaptateur en mémoire des tests.
- **Une table par agrégat** (mapping dans `supa.py`, choix et alternatives dans
  [STOCKAGE.md](STOCKAGE.md)) : `profiles` (symptômes et profil),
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
- **Chat sur une analyse** (`chat/`) : un agent LangChain (`create_agent`) diffusé au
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
  Le paquet se découpe par responsabilité : `context` (contexte taillé), `tools`
  (`product_sheet`, recherche web, `propose_products`), `stream` (flux AG-UI visible et
  config de trace), `store` (checkpointer, propriété du fil, relecture et export), `run`
  (exécution d'un tour et rollback) et `suggestions` (agent de relance).
- **Langue dans les traces** : chaque trace d'analyse et de chat porte la langue du
  compte dans ses métadonnées (`language` : `fr-FR`, `en-US`, `pt-BR`), à filtrer dans
  Langfuse (filtre Metadata, clé `language`). Une métadonnée plutôt qu'un tag : un
  attribut structuré, comme le recommande Langfuse.
- **Prompts pilotés depuis Langfuse** (`prompts.py`) : les six prompts sont gérés dans
  Langfuse (label `production`). Les quatre de l'analyse (`product-research`,
  `routine-diagnosis`, `routine-review`, `routine-recommendation`) sont liés à la trace,
  donc chaque génération dit quelle version de prompt l'a produite ; ceux du chat
  (`analysis-chat`, `chat-suggestions`) sont lus dans Langfuse mais pas liés à la
  génération. Le texte reste en dur dans `prompts.py` : Langfuse
  ne fait que le surcharger. Variables incohérentes, accolade orpheline, API injoignable ou
  clés absentes → repli silencieux sur le texte local.
- **Langue de la réponse ajoutée par le code** (`prompts.template(..., language=)`) : les
  prompts restent écrits en français ; le code ajoute à leur fin, local comme Langfuse, une
  phrase qui demande d'écrire dans la langue du compte (`Account.language`, nom tiré de
  `LANGUAGE_NAMES`), sans nouvelle variable. Le diagnostic, l'essai, la recommandation, le
  chat et ses suggestions la reçoivent ; pas la recherche produit, dont les fiches sont
  partagées entre les comptes et restent en français, recherche web en France. La
  recherche web du chat cherche dans le pays de la langue (`llm.search_country`). Les
  prompts Langfuse ne doivent donc plus dire de langue (« Réponds en français ») : à
  republier sans avant d'ouvrir une autre langue.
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
