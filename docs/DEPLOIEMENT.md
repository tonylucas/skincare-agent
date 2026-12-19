# Déploiement

## Mettre en production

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

### Numéros de version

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

### Configuration (une fois)

Dans GitHub, Settings → Environments, un environnement `production` :

- *Deployment branches and tags* : seulement les tags `v*` ;
- secret `FLY_API_TOKEN` : `fly tokens create org` (un jeton `deploy` ne vaut que pour
  une application, et il y en a trois) ;
- secret `SUPABASE_DB_URL` : l'URL du **Session pooler** (dashboard Supabase → Connect),
  mot de passe compris. Les runners GitHub n'ont pas d'IPv6, et l'hôte direct n'est
  joignable qu'en IPv6.

## Les applications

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
- Côté Supabase, la *Site URL* doit être l'adresse du front web une fois hébergé : les
  e-mails de confirmation mènent à `{{ .SiteURL }}/auth/confirm` (voir
  [BASE.md](BASE.md)). Un modèle d'e-mail changé se colle dans le dashboard juste
  après la release qui le sert.
- Côté Azure, une alerte de budget (Cost Management → Budgets) : c'est elle qui prévient
  qu'il faut tirer le frein d'urgence.

La suite est dans [ROADMAP.md](ROADMAP.md).
