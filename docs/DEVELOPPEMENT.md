# Développement

Configuration, commandes et base locale, pour travailler avec le vrai modèle et le vrai
projet Supabase. Pour lancer l'app sans aucune clé : « Lancer en local » dans le
[README](../README.md).

## Configuration

Copier `.env.example` en `.env` et renseigner :

| Variable | Rôle |
| --- | --- |
| `AZURE_AI_INFERENCE_ENDPOINT` | Endpoint Azure AI Foundry (`https://<resource>.services.ai.azure.com/openai/v1`) |
| `AZURE_AI_INFERENCE_API_KEY` | Clé d'API |
| `AZURE_AI_INFERENCE_MODEL` | Nom du déploiement (défaut : `gpt-6.1-terra`, retenu par le [benchmark](benchmarks/2026-11-12-modeles.pdf)) |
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
| `make install` | Installe les dépendances : Python (`uv sync`), runtime CopilotKit et front (`npm ci`) |
| `make web` | Lance le front Expo web sur `http://localhost:8081` |
| `make api` | Lance l'API FastAPI (`uvicorn`, rechargement à chaud), documentation sur `/docs` |
| `make test` | `pytest` |
| `make lint` | `ruff check .` |
| `make format` | `ruff format .` |
| `make db` | `supabase db push` — applique les migrations au projet lié |
| `make types` | Régénère les types TypeScript du front : `front/src/api/schema.d.ts` depuis le schéma OpenAPI (sans serveur lancé), `front/src/lib/database.types.ts` depuis le projet Supabase lié |

## Front

Application Expo + NativeWind (TypeScript) dans `front/`, projet npm autonome ; seul
l'export web sort pour l'instant. Détails et choix dans [FRONT.md](FRONT.md).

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

## Base locale

Une migration s'essaie d'abord sur un Supabase local (Docker), jamais sur le projet
distant :

| Commande | Effet |
| --- | --- |
| `supabase start` / `supabase stop` | Démarre / arrête la pile locale |
| `make db-local` | Applique les migrations de la branche qui manquent (lancé par `make test-db` et `make e2e`) |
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
