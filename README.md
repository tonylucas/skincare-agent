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

## Architecture

- **Streamlit mono-process** (`src/skincare/app.py`) : toute l'UI, en français.
- **Un fichier SQLite** (`db.py`, `sqlite3` de la bibliothèque standard), qui contient
  tout : l'état applicatif et le cache des recherches produits. Les données vivaient
  jusqu'ici dans le `localStorage` du navigateur, dont le plafond (~5 Mo) était trop bas
  dès que les analyses et les conversations s'accumulaient.
- **L'état est un seul blob JSON** (`storage.py`) : versions, analyses, conversations,
  symptômes, profil. Pas de schéma normalisé — l'app relit tout à chaque rerun et réécrit
  tout à chaque changement, des tables par entité n'achèteraient que des migrations.
- **Les produits adoptent leur vrai nom.** L'agent cherche le nom commercial exact en
  ligne et le réécrit dans la routine, sur la même version : renommer n'est pas un
  changement de routine. Les saisies convergent donc vers une forme canonique, ce qui rend
  le cache de plus en plus efficace.
- **Un cache des recherches produits** (`product_cache.py`) : un même produit revient tous
  les jours de la semaine et d'une version à l'autre, il n'est documenté qu'une fois. La
  clé est le nom normalisé (sans casse, accents, ponctuation, ordre des mots) ; les
  orthographes plus éloignées (« gel moussant svr sebiaclear » vs « SEBIACLEAR Gel
  Moussant ») sont présélectionnées par recouvrement de mots puis tranchées par le modèle,
  et le verdict est mémorisé comme alias.
- **Agent LangGraph à 3 nœuds** (`agent.py`) : `research` (identifie les produits de
  la version et documente ingrédients/notes/sources) → `diagnose` (croise produits et
  symptômes pour proposer des causes) → `adjust` (propose les modifications de
  routine). Sortie typée via les modèles Pydantic de `models.py`.
- **Azure AI Foundry** comme fournisseur du modèle, par `langchain-azure-ai`
  (`llm.py`, configuration lue dans l'environnement).
- **Chat sur une analyse** (`chat.py`) : une conversation par version de routine, persistée
  comme le reste. Le contexte envoyé au modèle est volontairement taillé — mesuré sur une
  semaine de 9 produits, l'analyse brute pèse 6 594 tokens dont 65 % de fiches produits
  verbeuses ; le contexte du chat en envoie 2 880 (routine, symptômes, profil, verdict,
  causes, ajustements, noms et actifs des produits). Seuls les 10 derniers messages sont
  renvoyés, donc le coût d'un tour ne croît pas avec la longueur de la conversation.
- **Prompts pilotés depuis Langfuse** (`prompts.py`) : les trois prompts de l'agent sont
  gérés dans Langfuse (label `production`) et liés à la trace, donc chaque génération dit
  quelle version de prompt l'a produite. Le texte reste en dur dans `prompts.py` : Langfuse
  ne fait que le surcharger. Variables incohérentes, accolade orpheline, API injoignable ou
  clés absentes → repli silencieux sur le texte local.
- **Traces Langfuse optionnelles** (`tracing.py`) : le callback LangChain est branché sur
  l'invocation du graphe, donc chaque nœud et chaque appel modèle imbriqué (y compris
  l'arbitrage du cache produits) arrive dans Langfuse avec son entrée et sa sortie. Sans
  les deux clés, aucune trace n'est émise et le graphe est strictement identique.

`models.py` contient le contrat de données partagé par tous les modules.

## Configuration

Copier `.env.example` en `.env` et renseigner :

| Variable | Rôle |
| --- | --- |
| `AZURE_AI_INFERENCE_ENDPOINT` | Endpoint Azure AI Foundry (`https://<resource>.services.ai.azure.com/models`) |
| `AZURE_AI_INFERENCE_API_KEY` | Clé d'API |
| `AZURE_AI_INFERENCE_MODEL` | Nom du déploiement (défaut : `gpt-5.6-terra`) |
| `SKINCARE_DB` | Chemin du fichier SQLite (défaut : `skincare.sqlite`) |
| `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` | Clés du projet Langfuse. Vides : pas de trace |
| `LANGFUSE_BASE_URL` | `https://cloud.langfuse.com` (UE), `https://us.cloud.langfuse.com` (US) ou l'URL de l'instance auto-hébergée |
| `LANGFUSE_TRACING_ENVIRONMENT` | Sépare les traces de développement de celles de production |

Le fichier `.env` est chargé au démarrage (`python-dotenv`) et n'est pas versionné.

## Commandes

| Commande | Effet |
| --- | --- |
| `make install` | `uv sync` — installe les dépendances |
| `make run` | Lance l'application Streamlit |
| `make test` | `pytest` |
| `make lint` | `ruff check .` |
| `make format` | `ruff format .` |

La suite est dans [ROADMAP.md](ROADMAP.md).

## Limites connues

- **Les données vivent dans un fichier, à côté de l'app.** Le sauvegarder, c'est copier
  `skincare.sqlite`. Aucun export intégré pour l'instant.
- **Pas de multi-utilisateur.** Un seul fichier, pas de compte, pas de cloisonnement :
  deux personnes sur la même instance partagent la même routine.
- **La recherche web est déléguée au modèle.** Les fiches produits reposent sur ce que
  le modèle connaît ou retrouve ; les sources citées doivent être vérifiées et peuvent
  être incomplètes ou datées.
- **Le rapprochement de deux orthographes reste un pari.** Un mauvais alias colle jusqu'à
  ce qu'on vide le cache (bouton « Vider le cache produits » dans l'onglet Analyse).
- **Rien ne purge l'historique.** Versions, analyses et conversations s'accumulent
  indéfiniment. SQLite ne s'en émeut pas, mais tout est relu et réécrit à chaque
  changement.
- **Le climat n'est pas mesuré.** Le lieu saisi dans le profil est interprété par le
  modèle à partir de ce qu'il en sait ; aucune API météo n'est appelée.
- **Ce n'est pas un avis médical.** Les analyses sont indicatives ; un problème de peau
  persistant relève d'un dermatologue.
