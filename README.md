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

- **Streamlit mono-process** (`src/skincare/app.py`) : toute l'UI, en français. La session
  survit à un rafraîchissement par un cookie chiffré qui ne contient que le *refresh
  token* — le jeton d'accès vit une heure et est reforgé à partir de lui. Ce cookie est
  écrit en JavaScript, donc il ne peut pas être `HttpOnly` : n'importe quel script de la
  page peut le lire. C'est le plafond connu de cette approche, `st.session_state` mourant
  avec l'onglet et Streamlit n'offrant aucun moyen d'écrire un cookie côté serveur.
- **Supabase** (Postgres + auth + RLS) comme unique service de données
  (`supa.py`, schéma dans `supabase/migrations/`). Chaque session détient un client
  portant le JWT de la personne connectée : le cloisonnement est fait par les politiques
  RLS, jamais par un filtre applicatif. `supa.Database` est la seule surface d'accès aux
  données — une dizaine d'opérations, ce qui la rend auditable et remplaçable en test.
- **L'état est un seul blob JSON** (`storage.py`), une ligne par compte : versions,
  analyses, conversations, symptômes, profil. Pas de schéma normalisé — l'app relit tout
  à chaque rerun et réécrit tout à chaque changement, des tables par entité
  n'achèteraient que des migrations.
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

`models.py` contient le contrat de données partagé par tous les modules.

## Configuration

Copier `.env.example` en `.env` et renseigner :

| Variable | Rôle |
| --- | --- |
| `AZURE_AI_INFERENCE_ENDPOINT` | Endpoint Azure AI Foundry (`https://<resource>.services.ai.azure.com/models`) |
| `AZURE_AI_INFERENCE_API_KEY` | Clé d'API |
| `AZURE_AI_INFERENCE_MODEL` | Nom du déploiement (défaut : `gpt-6-luna`) |
| `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` | Projet Supabase (Project Settings → API Keys). La clé `sb_publishable_…` remplace la clé `anon`, dépréciée fin 2026 : c'est la seule qu'un front puisse détenir |
| `SUPABASE_SECRET_KEY` | Clé `sb_secret_…`, **côté serveur uniquement** (API, Streamlit). Les comptes connectés ne font que lire : c'est le serveur qui écrit leurs données et le cache des produits, avec cette clé. Sans elle, rien ne s'enregistre |
| `SKINCARE_CORS_ORIGINS` | Origines autorisées à appeler l'API, séparées par des virgules (défaut : `http://localhost:8081`, Expo web) |
| `SKINCARE_COOKIE_SECRET` | Chiffre le cookie de session. Doit rester stable, sinon tout le monde est déconnecté. Vide : la session ne survit pas à un rafraîchissement |
| `SKINCARE_PAUSED` | `1` suspend analyses et chat sans redéploiement |
| `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` | Clés du projet Langfuse. Vides : pas de trace |
| `LANGFUSE_BASE_URL` | `https://cloud.langfuse.com` (UE), `https://us.cloud.langfuse.com` (US) ou l'URL de l'instance auto-hébergée |
| `LANGFUSE_TRACING_ENVIRONMENT` | Sépare les traces de développement de celles de production |

Le fichier `.env` est chargé au démarrage (`python-dotenv`) et n'est pas versionné.

## Commandes

| Commande | Effet |
| --- | --- |
| `make install` | `uv sync` — installe les dépendances |
| `make run` | Lance l'application Streamlit |
| `make api` | Lance l'API FastAPI (`uvicorn`, rechargement à chaud), documentation sur `/docs` |
| `make test` | `pytest` |
| `make lint` | `ruff check .` |
| `make format` | `ruff format .` |
| `make db` | `supabase db push` — applique les migrations au projet lié |

## Déploiement

Fly.io, application `skincare-agent`, une machine à Paris (`cdg`), toujours allumée :
**https://skincare-agent.fly.dev**. La base est chez Supabase, rien n'est stocké sur la
machine.

| Commande | Effet |
| --- | --- |
| `make deploy` | Construit l'image et la déploie (`fly deploy --ha=false`) |
| `fly secrets set SKINCARE_PAUSED=1 -a skincare-agent` | **Frein d'urgence** : suspend analyses et chat, redémarrage en quelques secondes, sans rebuild. `=0` pour reprendre |
| `fly logs -a skincare-agent` | Logs, où partent les détails des erreurs masquées à l'écran |
| `fly secrets list -a skincare-agent` | Noms des secrets (jamais leurs valeurs) |

- **Les secrets ne sont jamais dans l'image** : `.dockerignore` exclut `.env`, et les
  clés sont posées avec `fly secrets`. Le `SKINCARE_COOKIE_SECRET` de production est
  distinct de celui du poste de développement.
- **Une seule machine**, parce que Streamlit garde les sessions en mémoire. En ajouter
  une double la facture sans rien apporter à ce volume.
- **512 Mo** : l'app pèse 220 Mo une fois tout importé, mesuré dans l'image.
- Côté Supabase, la *Site URL* doit être `https://skincare-agent.fly.dev`, sinon le lien
  de confirmation renvoie vers le poste local. `http://localhost:8501` reste dans les
  *Redirect URLs* pour le développement.
- Côté Azure, une alerte de budget (Cost Management → Budgets) : c'est elle qui prévient
  qu'il faut tirer le frein d'urgence.

La suite est dans [ROADMAP.md](ROADMAP.md).

## Base de données

Le schéma vit dans `supabase/migrations/`. `make db` l'applique au projet lié
(`supabase link` au préalable). Les politiques RLS sont la frontière de sécurité :

- `stores`, `usage` : lisibles par leur seul propriétaire, **jamais modifiables par un
  compte connecté**. Un front détient le jeton de la personne : s'il pouvait écrire, il
  écrirait n'importe quelle taille de texte, que chaque analyse enverrait au modèle.
  Le serveur écrit donc avec la clé secrète, en filtrant sur l'identifiant renvoyé par
  Supabase Auth, jamais sur une valeur envoyée par l'appelant ;
- `products`, `product_aliases` : lisibles par tout compte connecté, écrits par le
  serveur seul (une fiche plantée par un compte serait lue par tous) ;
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

## Limites connues

- **Aucun export.** Les données sont dans Supabase ; il n'y a pas encore de bouton pour
  les récupérer (la suppression, elle, existe).
- **Un mauvais alias produit contamine tout le monde.** Le cache est mutualisé et les
  tables n'autorisent pas la réécriture : corriger demande une intervention en base.
- **La recherche web est déléguée au modèle.** Les fiches produits reposent sur ce que
  le modèle connaît ou retrouve ; les sources citées doivent être vérifiées et peuvent
  être incomplètes ou datées.
- **Rien ne purge l'historique.** Versions, analyses et conversations s'accumulent
  indéfiniment, et tout est relu et réécrit à chaque changement.
- **Le climat n'est pas mesuré.** Le lieu saisi dans le profil est interprété par le
  modèle à partir de ce qu'il en sait ; aucune API météo n'est appelée.
- **Ce n'est pas un avis médical.** Les analyses sont indicatives ; un problème de peau
  persistant relève d'un dermatologue.
