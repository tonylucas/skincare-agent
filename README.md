# skincare-agent

Suivi d'une routine skincare hebdomadaire, versionnée, avec un agent IA qui relie
les symptômes de peau déclarés aux produits utilisés.

On saisit sa semaine (matin / soir, sept jours), on enregistre : chaque
enregistrement crée une nouvelle version si le contenu a changé. On décrit ensuite
ses symptômes (« rougeurs sur les joues depuis lundi ») et l'agent rend une analyse
attachée à cette version : fiches produits, causes probables, ajustements concrets.
L'historique des versions et des analyses reste consultable.

## Architecture

- **Streamlit mono-process** (`src/skincare/app.py`) : toute l'UI, en français.
- **Pas de base de données.** L'intégralité de l'état (`Store` : versions, analyses,
  symptômes) est sérialisée en JSON dans le `localStorage` du navigateur via
  `streamlit-local-storage` (`storage.py`).
- **Agent LangGraph à 3 nœuds** (`agent.py`) : `research` (identifie les produits de
  la version et documente ingrédients/notes/sources) → `diagnose` (croise produits et
  symptômes pour proposer des causes) → `adjust` (propose les modifications de
  routine). Sortie typée via les modèles Pydantic de `models.py`.
- **Azure AI Foundry** comme fournisseur du modèle, par `langchain-azure-ai`
  (`llm.py`, configuration lue dans l'environnement).

`models.py` contient le contrat de données partagé par tous les modules.

## Configuration

Copier `.env.example` en `.env` et renseigner :

| Variable | Rôle |
| --- | --- |
| `AZURE_AI_INFERENCE_ENDPOINT` | Endpoint Azure AI Foundry (`https://<resource>.services.ai.azure.com/models`) |
| `AZURE_AI_INFERENCE_API_KEY` | Clé d'API |
| `AZURE_AI_INFERENCE_MODEL` | Nom du déploiement (défaut : `gpt-5.6-terra`) |

Le fichier `.env` est chargé au démarrage (`python-dotenv`) et n'est pas versionné.

## Commandes

| Commande | Effet |
| --- | --- |
| `make install` | `uv sync` — installe les dépendances |
| `make run` | Lance l'application Streamlit |
| `make test` | `pytest` |
| `make lint` | `ruff check .` |
| `make format` | `ruff format .` |

## Limites connues

- **Les données vivent dans le navigateur.** Vider le stockage du site, naviguer en
  privé ou changer de navigateur fait disparaître l'historique. Aucune sauvegarde
  côté serveur, aucun export pour l'instant.
- **Pas de multi-appareil ni de multi-utilisateur.** Un `localStorage` par navigateur,
  pas de compte, pas de synchronisation.
- **La recherche web est déléguée au modèle.** Les fiches produits reposent sur ce que
  le modèle connaît ou retrouve ; les sources citées doivent être vérifiées et peuvent
  être incomplètes ou datées.
- **Ce n'est pas un avis médical.** Les analyses sont indicatives ; un problème de peau
  persistant relève d'un dermatologue.
