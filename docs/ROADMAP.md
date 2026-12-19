# Roadmap

Ce qu'il reste à faire pour passer d'une app locale à un produit public, et dans quel
ordre. Écrit le 19/09/2026, tenu à jour au fil des lots (dernière mise à jour : 03/12/2026).

> Les noms de ressources Azure sont remplacés par des repères (`<budget>`,
> `<resource-group>`) ; régions, montants et modèles sont les vrais.

## Contrainte structurante

**Pas de monétisation avant 2027.** Donc jusque-là :

- version **web, gratuite, sans aucun paiement** — pas de Stripe, pas d'abonnement, pas
  d'achat in-app, rien à préparer côté facturation ;
- pas de store : sans revenu, le coût de conformité (règles santé, contenu IA, achats
  in-app) n'achète rien ;
- **le corollaire qui fait mal** : chaque utilisateur coûte de l'argent en appels modèle
  et rien ne rentre. Le bridage n'est pas une précaution, c'est la condition de survie du
  projet en 2026.

Ce que 2026 doit produire : des utilisateurs, une boucle d'évaluation qui tourne, et une
longue traîne SEO qui se construit. De quoi monétiser en 2027 sur un produit déjà validé
plutôt que sur une intuition.

---

## Lot 1 — Ouvrir au public (bloquant, rien ne part sans ça)

- [x] **Supabase dès le départ** : Postgres + auth + RLS dans un seul service. La RLS fait
      le cloisonnement par utilisateur sans l'écrire à la main.
- [x] **Migrer le store SQLite vers Postgres** avec un `user_id`. Le blob JSON mono-ligne
      convenait à un fichier local, plus à plusieurs utilisateurs.
- [x] **Quotas par utilisateur et par jour** : nombre d'analyses, nombre de messages de
      chat. Une analyse = un appel modèle *par produit* + diagnostic + recommandation.
- [x] **Interrupteur global** (`SKINCARE_PAUSED=1`) : suspend analyses et chat sans
      redéploiement.
- [x] **Alerte de budget Azure** (20/11/2026) : budget `<budget>`, 80 € par mois
      sur le groupe de ressources `<resource-group>` (l'abonnement est partagé), alertes par
      e-mail à 50, 80 et 100 % du réel et à 100 % de la prévision.
- [x] **Garde-fous d'injection de prompt** : les champs libres (symptômes, profil, chat)
      partent dans les prompts. Cadrage dans le prompt, quota, et refus de sortir du sujet
      — sinon le chat devient un LLM gratuit pour le premier venu.
- [x] **Masquer les données personnelles dans les traces Langfuse** (paramètre `mask` du
      SDK). Aujourd'hui symptômes et profil partent en clair : sur des inconnus, ce sont
      des données de santé chez un tiers.
- [x] **Positionnement non médical** : reformuler l'UX et les prompts en « suggestions » et
      « pistes », jamais « diagnostic ». Avertissement visible.
- [x] **Anonymisation** : ne demander aucune donnée identifiante, profil en texte libre
      sans nom. Moins on stocke, moins il y a à protéger.
- [x] **RGPD, même sans monétisation** : politique de confidentialité et suppression de
      compte dans l'onglet « Mon compte », sous-traitants déclarés (Azure, Langfuse,
      Supabase — base en `eu-west-1`, vérifié).
- [x] **SMTP applicatif** : Resend, expéditeur `noreply@mail.tony-lucas.com`. Le service
      intégré de Supabase ne livrait qu'aux membres de l'organisation.
- [x] **Délivrabilité** : DMARC de `tony-lucas.com` (couvre le sous-domaine), modèle de
      confirmation en français en place (`supabase/templates/confirmation.html`). Le reste
      est de la réputation de domaine neuf, qui se construit avec le temps.

### Avant de déployer

- [x] **Plafond global quotidien** : 100 analyses et 1 000 messages par jour pour
      l'ensemble des comptes, en plus des 5 et 30 par compte. Le quota par compte seul ne
      bornait rien, créer un compte étant gratuit. Un refus global rend son crédit au
      compte et ne lui est pas imputé à l'écran. Vérifié sur la base distante.
      Le 23/11/2026 (audit de sécurité) : 10 messages par compte au lieu de 30, et un quota à
      part pour les questions de relance du chat (`chat_suggestions`, 20 par compte, 3 000
      au total), qui n'étaient bornées que par le débit (jusqu'à ~43 000 appels par jour
      pour un compte). Au-delà, pas de suggestions plutôt qu'une erreur.
- [x] **Débit et taille des requêtes** (15/10/2026) : 30 requêtes par minute et par
      compte, 120 par IP (vérifiée avant le jeton, chaque vérification coûtant un appel à
      Supabase Auth), corps refusé au-delà de 256 Ko, compté à la lecture (une requête
      `chunked` n'a pas de `Content-Length`). 429 avec le code `rate_limited`. Compteurs
      en mémoire du processus : à déplacer en base si l'API tourne un jour sur plusieurs
      machines.
- [ ] **Erreurs de l'API dans Sentry** (15/10/2026) : SDK branché, inactif sans
      `SENTRY_DSN`. Ni corps, ni query string, ni variables locales, ni prompts : aucune
      donnée de santé ne part (vérifié sur un événement capturé). Une 422 de schéma (bug du
      front ou script) y remonte aussi, par route et champs, sans la valeur saisie. Chaque
      événement porte l'identifiant du compte (17/10/2026, rien d'autre : ni IP ni e-mail), le
      même que `user_id` des traces Langfuse, pour passer d'une erreur aux analyses. Passé à
      `sentry-sdk` 3 (02/12/2026) : une erreur journalisée (analyse en échec en tâche de fond)
      reste un événement, aucune ligne de journal n'est envoyée en log Sentry. Reste : créer
      l'organisation en région UE, projet FastAPI, `fly secrets set SENTRY_DSN=…`, alerte
      sur nouvelle erreur. Sous-traitant ajouté à la politique de confidentialité.
- [x] **Volume par compte** (15/10/2026) : 50 produits dans Mes produits (ajout, routine
      enregistrée et reprise d'une session invitée, qui s'arrête au plafond) et 10 versions
      de routine créées par jour UTC, essais et essais supprimés compris. Le débit ne
      bornait pas le stockage : 30 sauvegardes par minute de 100 Ko, c'était 4 Go par jour.
- [x] **Limites modifiables à chaud et crédits par compte** : table `quota_limits`
      éditable depuis le dashboard, `private.grant_credits()` pour offrir des analyses
      à un compte. Voir docs/BASE.md.
- [x] **Ne pas montrer les erreurs techniques** : `showErrorDetails = "none"`, messages
      génériques à l'écran et détail dans les logs. Seuls les messages de Supabase Auth,
      écrits pour l'utilisateur final, restent affichés. `make run` rétablit les détails
      en local.
- [x] **Export des données** (RGPD, portabilité) : bouton dans « Mon compte », JSON qui
      se recharge tel quel.
- [x] **Mots de passe** : longueur minimale 10. La protection contre les mots de passe
      compromis (HaveIBeenPwned) n'existe pas en plan gratuit : à activer si le projet
      passe en Pro.
- [x] **Mentions légales** (LCEN) : éditeur, hébergeurs de l'app (Fly.io) et des données
      (Supabase), sur l'écran de connexion et dans « Mon compte ». Fly.io ne publie pas
      de numéro de téléphone, seul `legal@fly.io` est donné.
- [x] **Politique de confidentialité complétée** (RGPD art. 13) : responsable du
      traitement, finalités, bases légales, durée de conservation, transferts, droits,
      recours CNIL.
- [x] **Consentement explicite aux données de santé** (RGPD art. 9.2.a) : case
      obligatoire, date enregistrée dans le compte (`health_data_consent_at`). Depuis
      l'essai sans compte (29/09/2026), elle se coche au premier enregistrement des
      symptômes ou du profil, et `PUT /context` refuse ces textes sans elle (403
      `consent_required`).
- [x] **Traitement du modèle dans l'UE** : ressource Foundry en `swedencentral`, et
      déploiement `gpt-6-luna` passé de `GlobalStandard` (traitement possible partout
      dans le monde) à `DataZoneStandard` (zone UE). Vérifié avec `az`. La région du
      groupe de ressources, elle, ne dit rien de l'endroit où tournent les requêtes.
- [x] **Prompts Langfuse alignés sur le texte local** (vérifié le 01/12/2026) : en
      `production`, `product-research` v3, `routine-diagnosis` v4, `routine-recommendation`
      v5, `routine-review` v3, `analysis-chat` v11, `chat-suggestions` v1, chacun identique
      à `prompts.py`. Les versions plus récentes des quatre premiers portent le label
      `deepseek-test` (essais DeepSeek), pas `production`. Posture et garde-fou présents une
      fois chacun.
- [x] **Langfuse v4** (11/11/2026, avant la bascule du Cloud le 16/11/2026) : SDK Python
      `langfuse` 4.15.4 → 5.2.0. Aucun appel retiré en v5 dans le code ; `user_id` passe par
      la métadonnée `langfuse_user_id`, que le `CallbackHandler` propage à chaque
      observation. Vérifié par une trace réelle (racine et enfants avec `user_id`, texte
      masqué), supprimée ensuite. Projet : aucune règle d'évaluation, aucun évaluateur.
      - [ ] Vérifier dans l'UI qu'aucune ligne **Legacy** n'apparaît dans les évaluateurs
            et qu'aucun export (Blob Storage, PostHog, Mixpanel) n'est configuré : l'API ne
            liste pas tout avec une clé de projet.
- [x] **Tests sur la CI** (27/09/2026) : `.github/workflows/tests.yml`, back (ruff, pytest)
      et front (typecheck, lint, jest) à chaque PR et sur `main`.
- [x] **Checks avant que Claude rende la main** (19/11/2026) : hook `Stop` de Claude
      Code (`.claude/hooks/checks-before-stop.sh`), mêmes checks que la CI sur la partie
      que la branche modifie (≈ 10 s back, 15 s front). Un échec renvoie la sortie à
      Claude, qui corrige ; au second arrêt, il passe pour ne pas boucler. Reste : un
      `REVIEW.md` pour `/code-review` ; la recette `/verify` est suivie sous les tests de
      bout en bout.
- [x] **Tests de bout en bout** (20/11/2026) : `make e2e`, Playwright dans un
      Chromium au format téléphone (Pixel 7 : viewport, tactile, `isMobile`), sur l'export
      web, l'API et le Supabase local (`front/e2e/stack.sh`), avec un faux modèle
      (`LLM_PROVIDER=fake`, verdict figé) : ni secret, ni réseau externe, ni Azure. Huit
      parcours, chacun sur un compte neuf : connexion puis Ma peau, produit ajouté qui
      reste après rechargement, analyse affichée et quota décompté, la routine d'un
      compte invisible pour un autre ; une visite sans compte (produit, symptômes, profil)
      qui crée son compte par le vrai e-mail de confirmation, lu dans Mailpit, puis garde
      le même identifiant, tout ce qu'elle avait saisi et lance son analyse ; la même avec
      une adresse qui a déjà un compte (connexion, reprise des saisies) ; un essai
      comparé puis adopté qui devient la routine ; un essai quitté après confirmation
      (V2F-04b) qui laisse la routine telle quelle. Sur la CI : `.github/workflows/e2e.yml`, toujours
      lancé (check requis possible), étapes lourdes sautées si rien de `front/`, `src/`,
      `supabase/` ni des dépendances ne change. Le realtime est réactivé dans
      `supabase/config.toml` : l'app suit une analyse en cours par lui, et le couper
      (d08ff93f, 02/11/2026) était une erreur. L'export E2E est servi par le nginx de
      production (même image, même `nginx.conf`), pas par un serveur maison. Pour le passage au
      compte, la base locale active aussi Mailpit, les confirmations d'e-mail (comme le
      projet distant : sans elles, l'adresse s'appliquait sans e-mail), l'URL de retour
      `http://localhost:8180/**` (retirée le 03/12/2026 : les e-mails mènent à `/auth/confirm`) et 100 e-mails par heure au lieu de 2. Les comptes de
      l'E2E restent dans la base locale : `rls.test.sql` compte le quota du jour avant et
      après l'appel sans compte au lieu d'un total figé.
      - [ ] Le chat (CopilotKit et son runtime `copilot/`) en E2E.
      - [x] **Export web sans `--clear`** (03/12/2026) : `stack.sh web` vidait le cache du
            bundler à chaque lancement, par crainte de valeurs `EXPO_PUBLIC_*` d'un autre
            build. Mesuré sur le SDK 58 : le cache suit ces valeurs, et l'export passe de
            48 s à 6 s (`make e2e` complet : environ 90 s → 42 s). En garde, `stack.sh`
            refuse de servir un bundle qui n'appelle pas la pile locale.
      - [x] **Caches de la CI** (03/12/2026) : `e2e.yml` garde entre les runs
            `front/node_modules` (plus de `npm ci` tant que le lockfile ne bouge pas) et le
            cache du bundler (`EXPO_METRO_CACHE_OUTPUT_DIR`), et n'installe que le
            headless shell de Chromium. Mesuré : le job passe de 5 min 42 à 2 min 37,
            `make e2e` de 3 min 28 à 1 min 02. Un lockfile modifié repart de zéro (environ
            4 min). Vu une fois pendant les mesures : `supabase start` qui échoue sur le
            port 54322 déjà pris sur le runner ; relancé, passé. À surveiller.
      - [ ] Parcours en parallèle : avec 4 workers les 11 parcours passent de 34 s à 13 s,
            mais deux lancements dans la même minute butent sur `PER_IP` (120 requêtes par
            minute, `api.py`), toute la suite venant de 127.0.0.1. Il faudrait une limite
            réglable par l'environnement : pas fait, un interrupteur de plus sur une
            protection de production pour 20 s.
      - [ ] Le renvoi du lien de confirmation et « Modifier l'adresse » de
            `link-account`, l'abandon d'un essai depuis son évaluation.
      - [x] La feuille « Routine enregistrée » ne s'ouvre plus sur Ma peau après coup
            (20/11/2026) : l'offre se décide à l'enregistrement de la routine,
            jamais plus tard. Un E2E vérifie qu'elle s'ouvre si quelque chose est déjà
            observé, et pas sinon.
      - [x] Une feuille n'est plus plus haute que l'écran (20/11/2026) : `Sheet`
            garde son en-tête et « Fermer » en vue, le contenu défile. L'E2E vérifie
            « Fermer » entièrement à l'écran (il échouait avant).
      - [ ] Clavier dans une feuille longue, à vérifier sur appareil : sur iOS,
            un champ du bas peut passer sous le clavier à son ouverture (le
            `KeyboardAvoidingView` réduit le `ScrollView` sans le faire défiler) ; sur
            Android, `behavior` non défini et l'app en bord à bord : la feuille ne
            remonte peut-être pas du tout. Piste : `automaticallyAdjustKeyboardInsets`
            sur iOS, `behavior="height"` sur Android.
      - [ ] Le natif (Maestro ou Detox), le jour où l'app part sur les stores.
      - [ ] La recette `verify`, `.claude/skills/verify/SKILL.md` : ouvrir l'app
            avec `playwright-cli` sur la même pile (`sh front/e2e/stack.sh api` et `web`, plus
            le runtime CopilotKit pour le chat), parcourir les parcours clés, captures dans
            `./tmp/pr-screenshots/`.
- [x] **Recherche web réelle des produits** (27/09/2026) : le modèle passe de Chat
      Completions à la Responses API (`AzureAIOpenAIApiChatModel`, `store=False` : rien
      n'est conservé chez Azure), et le nœud `research` lie l'outil `web_search`
      (contexte `low`, pages françaises) dans le même appel que la sortie structurée.
      Avant, « appuie-toi sur des sources en ligne » ne déclenchait aucune recherche : le
      modèle répondait de mémoire (« tolederm uriage yeux » introuvable). Environ 11 000
      tokens en entrée par produit : quota de `gpt-6-luna` monté de 10 000 à 200 000
      tokens/min. Vérifié en réel (produits, diagnostic, recommandation, chat).
- [x] **Recherche des produits en parallèle** (21/11/2026) : le nœud `research`
      cherchait les produits un par un ; il en cherche désormais 5 à la fois
      (`RESEARCH_CONCURRENCY`, `ContextThreadPoolExecutor` pour garder la trace Langfuse),
      ordre des produits et progression inchangés. Mesuré sur Azure, 5 produits hors
      cache : 35 à 40 s avant, 13,5 s après. Plafond à 5 pour rester sous le quota de
      tokens/min avec 40 produits : à remonter si le quota le permet.
- [ ] **Où tourne la recherche web** : le modèle reste en zone UE, mais l'outil
      `web_search` s'appuie sur un moteur externe dont la localisation n'est pas
      vérifiée. Seul le nom du produit part, sans donnée personnelle : à confirmer et
      mentionner dans la politique de confidentialité si besoin.

- [x] **Déployer** : Fly.io, https://skincare-agent.fly.dev, une machine à Paris, 512 Mo.
      Streamlit tel quel — ne pas réécrire l'UI pour obtenir cinq utilisateurs, la
      réécrire quand ces cinq-là diront que c'est l'UI le problème.
- [x] **Déploiement par release** (20/11/2026) : `gh release create vX.Y.Z` lance
      `deploy.yml`, qui exige le commit sur `main` avec sa CI verte, puis migrations, API,
      runtime CopilotKit, front. Version SemVer déduite des Conventional Commits (docs/DEPLOIEMENT.md). `v1.0.0` (20/11/2026) s'est arrêté au déploiement de
      l'API (migrations passées) : l'action Fly n'installe que `flyctl`, sans l'alias `fly`
      qu'appelait le Makefile ; corrigé, la suite part avec `v1.0.1`. `v1.0.1` (21/11/2026),
      publiée juste après un merge, s'est arrêtée sur une CI pas finie : le déploiement
      attend désormais la CI du commit au lieu d'échouer.
- [x] **Configurer l'environnement GitHub `production`** (21/11/2026) : tags `v*`
      seulement, secrets `FLY_API_TOKEN` (`fly tokens create org`) et `SUPABASE_DB_URL`
      (session pooler). Premier déploiement de bout en bout : `v1.0.1` (21/11/2026),
      migrations, API, runtime CopilotKit et front ; `SENTRY_RELEASE` et
      `LANGFUSE_RELEASE` valent `v1.0.1` sur l'API.
- [ ] **Site URL Supabase** : voir « Après l'hébergement du front » (Front V2).
- [ ] **Domaine à soi** (facultatif) : `fly certs add` sur un sous-domaine de
      `tony-lucas.com`.

### Résultat structuré

- [ ] **Structurer la réponse de l'agent pour l'écran de résultat des maquettes** : causes
      avec vraisemblance, ajustements avec priorité, jour et moment typés, nom saisi
      conservé. Schéma cible, compatibilité des analyses passées et ordre dans
      [RESULTAT.md](RESULTAT.md). À faire avant les garde-fous. Étape 1 (schéma, prompts,
      compatibilité) faite le 25/09/2026 ; reste l'affichage.
- [ ] **Suggestions à la saisie d'un produit** (écran V2 « Ajout d'un produit ») : proposer
      les produits dont la fiche est déjà dans le cache partagé (« Fiche déjà prête »), et
      garder le libellé tel quel sinon. `product_names()` existe ; il plafonne à 1000
      lignes (voir la dette), donc une recherche par préfixe côté base quand le cache
      grossit.

### Garde-fous de l'analyse

- [ ] **Tous les cas où une analyse ne peut pas aboutir normalement** : entrée vide ou
      démesurée, produit introuvable ou médicament, signe médical, mineur, contenu
      inapproprié, pannes de service. Comportement et décisions dans
      [GUARDRAILS.md](GUARDRAILS.md), travail restant dans les cartes Notion `[Guardrails]`. Principe : le front évite d'appeler l'agent pour
      rien, le serveur refait les contrôles qui engagent le coût ou la loi.
- [x] **Produit introuvable ou ambigu : analyse en pause** (17/10/2026). La
      recherche classe chaque produit (`category`) ; au moins un `ambigu` ou
      `introuvable` arrête le job avant le diagnostic (`status = 'paused'`,
      `pending_products`). La personne écrit le nom complet ou retire le produit, sur la
      même version (`rename_product`, `remove_product`), puis `POST /analyses/{id}/resume`
      relance le même job sans crédit ; il peut se remettre en pause. Quitter l'écran
      abandonne (`/abandon`, et un nouveau lancement abandonne le job en pause).
      Dette : un nom flou rapproché d'une fiche déjà en cache (`same_product`) n'est
      jamais signalé ; un job en pause n'expire pas, seul un nouveau lancement le libère.
- [x] **Reprises d'analyse plafonnées** (audit de sécurité point 1, 23/11/2026).
      Une reprise ne coûte pas de crédit mais un nouveau nom coûte une recherche web : sans
      plafond, un job pouvait se remettre en pause et reprendre sans fin. Colonne
      `analysis_jobs.renames_left` (2, `check >= 0`) : deux reprises avec un nouveau nom,
      soit trois recherches par job ; une reprise qui ne fait que retirer ne compte pas.
      Au-delà, `/resume` refuse un nom (422 `no_more_renames`) et l'écran en pause ne propose
      plus que « Finir l'analyse sans eux » (produits retirés de la routine).
      Même changement : une analyse lit 30 produits distincts au plus au lieu de 40
      (`agent.MAX_PRODUCTS`), la plus grosse routine en production en compte 8.
- [x] **`medical_sign` masqué dans les traces Langfuse** (second audit SEC-01,
      24/11/2026). La phrase « Tu décris… » reprend les symptômes sans `<<< >>>` : elle
      partait en clair dans 6 spans par refus (reproduit avec un exportateur OTel en
      mémoire). `tracing.mask` la masque comme clé et comme champ du JSON brut du modèle.
- [x] **Corps des requêtes plafonné sur le runtime CopilotKit** (second audit
      SEC-02, 24/11/2026). `copilot/server.mjs` lisait tout le corps (pour le `threadId`)
      avant que l'API ne le voie, sans plafond, sur une machine de 256 Mo : trois corps de
      100 Mo montaient le processus à 800 Mo. Mêmes plafonds que `BodyLimit` côté API
      (256 Ko, 4 Mo sur `agent/…/suggest`) par le middleware `bodyLimit` de Hono (le
      runtime passe par l'adaptateur Hono de CopilotKit), 413 au-delà.
- [ ] **Plus de connexion par lien piégé** (audit point 3, TAC-199, 03/12/2026). Le
      front prenait une session dans l'adresse de n'importe quelle page
      (`detectSessionInUrl`) : un lien posté sur un forum connectait la personne qui
      clique au compte de l'auteur, et ce qu'elle saisissait partait chez lui. Désormais
      `detectSessionInUrl: false`, et les e-mails pointent vers
      `{{ .SiteURL }}/auth/confirm?token_hash=…&type=…` : un bouton « Confirmer mon
      adresse » appelle `verifyOtp` (jeton à usage unique, rien n'est dépensé à
      l'ouverture du lien), dans n'importe quel navigateur. Si le navigateur tient la
      session d'un autre compte (invité compris), la page dit lequel avant de basculer, et
      les saisies de l'invité ne sont pas reprises. Pas de PKCE : le lien ne marcherait que
      dans le navigateur de départ (navigateur intégré de Reddit → Safari). E2E : lien
      ouvert dans le même navigateur, dans un autre, lien déjà servi, lien
      `#access_token=…` d'un autre compte.
      - [ ] Coller les deux modèles dans le dashboard (Authentication → Emails), vérifier
            le SMTP personnalisé et la *Site URL* (l'adresse du front web), juste après la
            release : entre les deux, les liens des e-mails ne connectent plus.
      - [ ] Essai réel en production sur téléphone : création de compte depuis un
            navigateur intégré, lien ouvert dans Safari ou Chrome.
      - Dette : `signOut({ scope: 'others' })` après confirmation (TAC-207). Une appli
        native aura besoin d'un lien universel vers la même page.
- [x] **Rapprochement des noms de produits symétrique** (17/11/2026) : Hypothesis
      (`tests/test_product_cache_properties.py`) a trouvé que `same_product` dépendait de
      l'ordre des arguments à nombre de mots égal, ce qui pouvait fusionner deux produits
      différents dans le cache partagé. L'inclusion se vérifie désormais dans les deux sens.
- [x] **Pannes du modèle : message clair et crédit rendu** (17/10/2026).
      `jobs.run` traduit chaque panne : 429 « Service saturé, réessaie dans une minute »,
      timeout, connexion ou 5xx « Service indisponible », `refusal` du modèle traité comme
      une panne (le refus de contenu est à venir), sortie structurée invalide
      redemandée une fois (`with_retry`) puis échec générique. Le crédit est rendu pour
      toute panne de notre côté, tâches closes au démarrage et par le contrôle d'âge
      comprises ; jamais pour `content_filter`, qui dit maintenant « Ta saisie a été
      refusée par le filtre de contenu ». `consume_quota` note sur la tâche d'où vient
      l'unité (`analysis_jobs.quota_source`), `refund_quota(job)` la rend là, une seule
      fois, et 3 fois par compte et par jour au plus (`refunded_at`) : le compteur global
      n'est pas rendu (voulu), et sans plafond un compte qui provoque des refus en boucle
      l'épuiserait pour tout le monde. Dette : Supabase indisponible à l'enregistrement
      reste une analyse perdue, crédit rendu seulement si la clôture passe. Le chat rend
      son message depuis le 20/10/2026 (`refund_chat_message`).
- [x] **Réservé aux 18 ans et plus** (17/10/2026, détail dans docs/GUARDRAILS.md) :
      date de naissance déclarée une fois avec l'e-mail, non modifiable ; analyse, chat
      et données de santé refusés sans date d'adulte ; écran plein sans action sous 18
      ans. Reste : la date est déclarative.
- [x] **Contrôles d'entrée restants côté serveur** (16/11/2026) : `jobs._checked`
      refuse en 422, avant la tâche et le crédit, une analyse de symptômes sans rien
      d'observé, une routine de plus de 40 produits actifs (l'agent ne tronque plus en
      silence) et l'évaluation d'une routine identique à celle de l'analyse de départ.
      Au lancement comme à la reprise, sur la semaine telle que les réponses la laissent.
      « Réessayer » après l'échec d'un essai relance cette version, plus la routine.
      Dette : le front ignore la routine de départ et le plafond, donc un essai identique à
      la routine de départ (mais pas à la routine actuelle) ou de plus de 40 produits est
      enregistré puis refusé au lancement ; à envoyer calculé par l'API si ça arrive.

- [x] **Hors sujet et injection : refus poli, crédit perdu** (01/12/2026). Le diagnostic
      coche `off_topic` (peau d'un animal, demande de code ou de rédaction, consigne qui
      cherche à changer de rôle) ; la recommandation n'est pas demandée, la tâche échoue
      avec `analysis_jobs.refusal = 'off_topic'` et le crédit reste décompté. Le refus
      arrive après la recherche produit, déjà faite : le couper plus tôt coûterait un appel
      de plus. La description du champ suffit, prompt inchangé. Vérifié sur le vrai
      modèle : `golden-injection` attend désormais ce refus, trois cas ajoutés
      (`golden-hors-sujet-animal`, `golden-hors-sujet-code`, `golden-peau-et-injection`,
      qui doit rester analysé) ; 11/11 sur deux runs.
- [x] **Signe à montrer à un médecin : refus poli, crédit rendu** (17/11/2026).
      Le diagnostic remplit `medical_sign` (grain de beauté qui change, saignement, plaie
      qui ne cicatrise pas, fièvre, pus, gonflement…), une phrase « Tu décris… » sans
      nom de maladie ; la recommandation n'est pas demandée et rien n'est enregistré
      comme analyse, pour qu'un refus ne devienne jamais la dernière analyse ni la base
      d'un essai. La tâche échoue avec `analysis_jobs.refusal = 'medical_sign'` et le
      crédit est rendu (plafond de 3 par jour : l'écran ne dit « pas décomptée » que si
      `refunded_at` est rempli). Écran V2-Refus-medical, « Modifier mes symptômes » ouvre
      la feuille de Ma peau. La description du champ suffit, prompt inchangé : déclencheurs
      qualifiés (grain de beauté ou tache isolée qui change ou saigne, plaie qui ne
      cicatrise pas, fièvre, gonflement brutal) et contre-exemples cosmétiques (bouton
      blanc, bouton gratté qui saigne, paupières gonflées au réveil, taches qui foncent au
      soleil). Vérifié par de vrais appels : 17 cas × 3 puis 9 formulations jamais vues × 2,
      sans faux refus ; `make eval` 8/8 (`golden-signe-medical` attend maintenant le refus).
      Un remplissage de moins de 3 mots (« RAS ») n'est pas un refus. Écart avec la carte :
      le refus vit sur la tâche, pas dans le résultat stocké.
      Dette : la phrase du refus (donnée de santé reformulée) est dans `analysis_jobs.error`,
      supprimée avec le compte mais absente de l'export, qui ne reprend pas les tâches.
      À trancher : une tache brune isolée « plus foncée qu'avant » reçoit une note.

## Front V2 — Expo + NativeWind (en cours)

Le vrai front remplace Streamlit (supprimé du dépôt le 26/09/2026), d'après la page V2 des
maquettes. Export web d'abord ; le
code reste compatible natif, pour que l'app mobile ne soit qu'un build (lot 5).

Règles déjà tranchées :
- **Aucun secret dans le front** : supabase-js avec l'URL et la clé publishable.
- **Lectures en direct dans Supabase** (une table par ressource, `products`, quotas), **écritures
  toujours par l'API** avec le jeton de la personne. Les comptes connectés n'ont que la
  lecture.
- **Les libellés viennent des données** (`when`, `level`, `status_label`), jamais
  recalculés côté front.
- **La routine reste stockée sur 7 jours** ; « chaque jour + exceptions » se déduit à
  l'affichage.

- [x] **Extraire l'API** (FastAPI, `api.py`, 26/09/2026) : `GET /store`, `PUT /routine`,
      `PUT /context`, `POST /analyses`, `POST /chat`. Le front lit Supabase en direct,
      toute écriture passe par l'API ; les comptes connectés n'ont plus que la lecture
      (migration `server_only_writes`), le serveur écrit avec la clé secrète. Les libellés
      (`when`, `level`, `status_label`) sont sérialisés avec les modèles. Vérifié de bout
      en bout avec un compte temporaire, un vrai jeton et Azure.
- [x] **Plan et squelette** (26/09/2026) : plan dans [FRONT.md](FRONT.md), app Expo dans
      `front/` (projet npm autonome), NativeWind avec les tokens de la maquette V2 en
      variables clair/sombre, Bricolage Grotesque, onglets Ma peau · Routine · Chat.
      Types générés par `make types` (OpenAPI de l'API, tables Supabase), client
      `openapi-fetch`. `models.py` découpé en paquet `models/`, routes de l'API typées.
      **Streamlit supprimé** (`app.py`, `.streamlit/`, dépendances) : l'image sert
      désormais l'API seule, déployée avec le front le 29/09/2026.
      Reste : la largeur condensée des titres de la maquette (`font-stretch: 75%`) n'est
      pas appliquée, largeur normale pour l'instant (voir FRONT.md).
- [x] **Connexion** (26/09/2026) : inscription avec consentement santé obligatoire,
      e-mail à confirmer (renvoi du lien après 60 s), connexion, session supabase-js,
      déconnexion. Erreurs de Supabase Auth traduites en français. Reste : pas de « mot
      de passe oublié » (absent des maquettes) ; sur natif, rien ne transforme le lien de
      confirmation en session (le web le fait seul).
- [ ] **Écrans**, dans l'ordre du parcours :
  - [x] Routine et Ajout d'un produit (26/09/2026) : « Chaque jour » + « Les jours qui
        changent », vue d'un jour, historique des versions en lecture. La base est ce qui
        figure sur les 7 jours, avec l'état qu'il a la plupart des jours (sinon désactiver
        le Rétinol un mardi le sortirait de la base). Les taps et ajouts modifient un
        brouillon ; « Enregistrer » crée la version, « Annuler » le jette. Ma peau signale
        un brouillon non enregistré.
        Après « Enregistrer », une feuille propose d'évaluer la nouvelle version
        (15/10/2026, maquette « Routine enregistrée · proposer l'évaluation ») : produits
        ajoutés et retirés en chiffres, « Évaluer ma routine Vn » lance l'analyse, « Plus
        tard » ferme. Seulement s'il existe une analyse de symptômes pour la juger et un
        produit actif (feuille retirée le 16/10/2026 : Ma peau signale le
        changement). Sélection du jour revue (15/10/2026, maquettes V2 et
        V3 « choisir un jour » / « le mardi ») : la barre de 7 jours et « Les jours qui
        changent » laissent place à une pastille « Chaque jour ⌄ » en haut de la liste
        (Routine et Nouvel essai), avec « Exceptions le mardi et le dimanche » ; elle ouvre
        la feuille « Quel jour veux-tu voir ? » (point bleu et résumé sur les jours qui
        changent, un tap choisit et ferme). Vue d'un jour : pastille accentuée et ✕,
        « Le mardi » sur un produit de ce jour seul, « Sauté » et « Remettre » sur un
        produit de la base sauté ce jour, toast « Annuler » après chaque tap. Quitter
        l'onglet ramène à « Chaque jour ». Les modifications restent un brouillon : une
        version par tap épuiserait vite les 10 versions par jour.
  - [x] Écran Routine allégé (17/10/2026, maquettes A1 à A3 de la page « Refonte :
        Ma routine allégée ») : lecture par défaut, liste simple numérotée sans poignée,
        croix ni « Ajouter un produit », noms longs en entier, « Analysée le … » ou
        « Modifiée aujourd'hui, pas encore analysée » sous le titre, « n jours adaptés »
        à la place de « Exceptions le … », ligne « Mes produits » avec le nombre (la
        pastille de l'en-tête est retirée). « Modifier » ouvre l'éditeur : bandeau, croix
        pour retirer, poignée ; « Enregistrer » dans l'en-tête crée une seule version puis
        propose l'analyse (« Routine enregistrée », sans numéro), sans appel si rien n'a
        changé ; « Annuler » demande confirmation s'il y a des changements. Un brouillon
        non enregistré rouvre l'éditeur. La croix vaut aussi dans l'essai.
  - [x] Routine ordonnée et essais à part (27/09/2026, option A de la page V3 des
        maquettes) : chaque moment est une liste numérotée dans l'ordre d'application,
        réordonnée au glisser-déposer (`react-native-sortables`, avec « Monter » /
        « Descendre » au lecteur d'écran). Réordonner un jour ne change que ce jour, qui
        compte alors parmi « Les jours qui changent ». Un produit retiré reste affiché, barré
        avec « Remettre », jusqu'à l'enregistrement. « Tester une variante » ouvre un
        essai à part (`/trial`), évalué contre la dernière analyse de symptômes sans
        toucher à la routine ; son évaluation se termine sur « Adopter » ou « Abandonner
        l'essai » (16/10/2026, voir plus bas). La routine actuelle est la dernière version adoptée
        (`routine_versions.adopted_at`), un essai supprimé l'est en douceur (`deleted_at`,
        les numéros ne bougent pas). Le résultat d'une analyse montre 4 versions évaluées
        au plus pour passer de l'une à l'autre, la plus récente à droite et la routine
        actuelle épinglée en premier ; les plus anciennes passent derrière une case « ··· »
        qui ouvre la liste complète (15/10/2026, maquette V3-Barre-versions ; remplacé le
        16/10/2026 par l'horloge de l'en-tête, voir plus bas). Ma peau
        n'affiche que les analyses de la routine. Migration `routine_trials` poussée et types régénérés le
        27/09/2026. Reste : revenir à une ancienne routine est possible par l'API
        (`POST /routine/{n}/adopt`) mais pas encore depuis l'historique ; la comparaison
        « par rapport à ta routine actuelle » de la maquette A3 n'est pas faite.
        L'édition d'un essai s'affiche en feuille par-dessus Routine (15/10/2026,
        `TrialSheet`, dessinée en JS pour le web) : en-tête bleu pâle avec le flacon, le
        titre condensé et la croix, glisser l'en-tête vers le bas pour fermer ; plus de
        cadre autour de l'écran ni de produits entourés, mais « Nouveau » et « Retiré » sur
        la ligne ; barre d'actions fixe sous un filet. Son résultat reste une page normale
        (retour « Ma peau »). Fermer l'essai, par la croix, le glissement ou le retour,
        jette le brouillon non enregistré. Le jour s'y choisit par la même pastille que
        dans Routine (15/10/2026). Remplacée par une page le 16/10/2026 (voir
        plus bas).
  - [x] Accueil (26/09/2026) : dernière analyse, ajustement prioritaire, symptômes
        modifiables, relance en évaluation quand la routine a changé (remplacée par
        « Analyser ma peau » le 16/10/2026, voir plus bas). Rien à relancer
        tant que routine, symptômes et profil n'ont pas bougé depuis la dernière analyse (15/10/2026).
  - [x] « Ce que tu observes » en pastilles (16/10/2026, maquette V2F-01u) : 9
        pastilles cochables (`profiles.concerns`, clés fixes vérifiées par un `check`),
        choisies parmi les plus fréquentes en privilégiant ce qu'une routine provoque
        (picotements, peau qui pèle, tiraillements) ; taches, rides et cernes sont
        suggérés dans le texte libre et
        un texte libre facultatif de 500 caractères (`profiles.symptoms`, gardé tel quel
        pour les données existantes). L'analyse reçoit les libellés puis le texte
        (`describe_symptoms`, refait côté front dans `lib/concerns.ts` pour savoir si la
        dernière analyse est à jour) : prompts Langfuse inchangés. Migration poussée le
        16/10/2026 ; l'API doit être déployée avant le front. Reste : le refus pour signe
        médical sur ce texte (fait le 17/11/2026).
  - [x] Essais : adopter ou abandonner, plus d'essai en attente (16/10/2026,
        maquettes V2F-04 à 06) : l'évaluation d'un essai se termine sur « Adopter » ou
        « Abandonner l'essai », sans sélecteur de versions, bandeau ni retour (le geste et
        le retour Android sont bloqués jusqu'au choix). Son analyse s'attend sur place, sans
        « Réduire » ni « Continuer en arrière-plan » : son résultat n'est accessible nulle
        part ailleurs, et Ma peau ne parle jamais d'essai (pas même d'un essai échoué). Plus de « Garder pour
        plus tard », d'essai rouvert ni de liste « Tes essais » ; quitter un essai modifié
        demande confirmation (V2F-04b, par la croix ou le glissement). Le front ne lit plus
        que les versions adoptées : Mes produits, l'historique et le sélecteur ne
        connaissent plus d'essai. Tout enregistrement abandonne les essais restés en attente
        (application fermée avant de choisir). Migration `abandon_pending_trials` : les
        essais en attente en base sont abandonnés (`deleted_at`), 3 sur le projet distant
        au 16/10/2026. Reste : la pousser au déploiement de l'API. Écran de comparaison :
        fait le 16/10/2026 (plus bas).
  - [x] Ma peau, flow simplifié (16/10/2026, maquettes V2F-01, 02b, 07 et 08) :
        un seul geste, « Analyser ma peau » (routine actuelle face à ce qui te gêne) ; plus
        d'« Évaluer ma routine Vn » ni d'« Analyser plutôt mes symptômes » sur Ma peau.
        Sans analyse, les 3 étapes disent où on en est (produits du matin et du soir avec
        « Voir », ce que tu observes avec « Modifier », « Environ 1 minute »). Avec une
        analyse, le bouton reste grisé tant que rien n'a changé, avec la phrase pour le
        relancer ; sinon une note dit ce qui a changé : la routine, ce qui te gêne (pastilles,
        texte ou profil, sans tenir compte des espaces ni des majuscules) ou les deux
        (`changeNote`).
  - [x] Flow simplifié, Routine et essai (16/10/2026, maquettes V2F-03, 04,
        04b et 06) : « Essayer un changement » remplace « Tester une variante » ; sous
        « Ma routine », « V1, analysée le 24 sept. » (ou « V2, adoptée à l'instant », « il
        y a … » selon `savedAgo`, tant que la version n'a pas d'analyse postérieure à son
        adoption) et l'étiquette « Actuelle ». Après « Adopter », Routine dit « C'est ta
        nouvelle routine. La V1 reste dans ton historique. » jusqu'à ce qu'on quitte
        l'onglet. Après « Enregistrer », la feuille propose « Analyser ma peau » au lieu
        d'« Évaluer ma routine Vn » (seulement si quelque chose est noté dans « Ce que tu
        observes »). L'essai devient une page (retour
        « Routine », légende « Essai », bandeau « Essai — ta routine actuelle ne change
        pas ») : un produit retiré reste barré avec « Annuler », « Comparer » reste
        désactivé tant que rien n'a changé. Quitter un essai modifié demande confirmation
        aussi par le geste, le retour Android ou celui du navigateur (`usePreventRemove`).
  - [x] Résultat simplifié (16/10/2026, maquettes V2F-02 et V2F-Resultat
        replié / déplié) : sous le titre et la note, une seule carte « À faire en premier »
        (`firstAdjustment`, la même que sur Ma peau, avec son pourquoi) ; les autres
        conseils tiennent sur une ligne et leur pourquoi s'ouvre au toucher ; causes et
        produits passent dans « Détails de l'analyse », replié, deux groupes dans la même
        carte. Les versions s'ouvrent par l'horloge en haut à droite, à côté de la date
        (la feuille « Toutes tes versions », refaite depuis) ; plus de barre
        de 4 versions. Retirés avec la maquette : la légende « Analyse de tes symptômes,
        routine Vn », le résumé de 3 lignes, les sources et le « nom retrouvé » des fiches
        produit, « Voir les N autres ». Une évaluation (revue) s'affiche de la même façon, ses
        nouveaux problèmes en guise de causes : plus de « Cause par cause », de résumé ni de
        « Point de départ » (`ReviewBody`, `CauseReviewList`, `BaselineLink`,
        `AdjustmentList` supprimés). Écarts : la carte et chaque conseil affichent le moment
        (« Tous les matins ») là où la maquette met le produit, que le résultat ne donne
        pas ; la phrase « Une lésion qui change, saigne ou fait mal se montre à un
        médecin » reste. Reste : faire sortir à l'IA une action prioritaire distincte, avec
        le produit visé, libellé court et explication séparée.
  - [x] Feuille « Toutes tes versions » (16/10/2026, maquette V2F-09) : une
        seule feuille, ouverte par l'horloge sur Routine (plus depuis le Compte,
        retiré le 17/10/2026) et sur un résultat ; elle remplace l'« Historique des
        versions » de Routine (`RoutineHistory` supprimé). Chaque version adoptée, la plus
        récente en tête, avec sa période (« Depuis le 14 oct. », « Du 1er au 14 oct. »,
        `adoptedVersions`) et la note de sa dernière analyse ; « Actuelle » sur la routine,
        le bouton radio sur la version affichée (la routine, sur Routine). Toucher une
        version ouvre sa dernière analyse ; une version jamais analysée n'a pas de note et
        ne s'ouvre pas. Écart : la barre de note des anciennes lignes est retirée, comme
        sur la maquette.
  - [x] Écran de comparaison d'un essai (16/10/2026, maquette V2F-05) : après
        « Comparer », « Essai comparé à ta routine actuelle », un verdict en une phrase
        (« Mieux sans le gel SVR. »), la note avant → après (« 6 → 7 sur 10 ») avec la
        pastille « Mieux », « Pas mieux » ou « Moins bien », « Ce que ça améliore » (lignes
        cochées) et « Ce qui reste à changer » (une ligne par ajustement, le pourquoi au
        toucher), puis « Adopter » ou « Abandonner l'essai » ; ni horloge, ni chat, ni
        « Détails de l'analyse ». IA : sortie dédiée (`Review` : `improvements`, verdict en
        tête du `headline`, plus de `cause_reviews` ni `new_causes`), note de la routine
        gardée (`before_score`) et verdict calculé par le serveur (`verdict`), voir
        RESULTAT.md. Le point de comparaison devient la dernière analyse de la routine
        actuelle, à défaut la dernière analyse des symptômes (`Account.review_baseline`).
        L'attente dit « Comparaison avec ta routine actuelle » (`reviewBaseline` et la date
        du point de départ supprimés côté front). Migration `trial_comparison` (vue
        `analysis_results`, trois colonnes de `result`) appliquée en local seulement ; types
        Supabase du front complétés à la main, à régénérer (`make types`) une fois poussée.
        Reste : pousser la migration avant de déployer l'API puis le front ; republier
        `skincare/routine-review` sur Langfuse (une variable de plus, `before_score` :
        d'ici là, le texte local sert) ; vérifier par un appel réel que le titre commence
        bien par le verdict qui correspond aux notes, sinon le recaler dans le code.
  - [x] Analyse en cours (26/09/2026) : attente simple, une seule analyse à la fois.
        L'état vient de la table `analysis_jobs` (relue toutes les 2 s) : on peut quitter
        l'écran ou recharger ; Ma peau signale une analyse en cours ou échouée. Migration
        poussée et types régénérés le 26/09/2026 ; l'API doit être déployée avec elle
        avant que le front puisse lancer une analyse.
  - [x] Résultat et Évaluation d'une routine (26/09/2026).
  - [x] Chat (26/09/2026) : un fil par version de routine analysée. Depuis le 20/10/2026
       , `CopilotChat` de CopilotKit (liste, champ, arrêt, Markdown, questions
        de relance) habillé aux jetons de l'app, plus nos rendus d'outils : « Je cherche la
        fiche… », « Fiche lue », nom trop vague, recherche web, cartes produit avec
        « Ajouter ». Preflight Tailwind coupé (il écrasait les styles de CopilotKit).
        Reste : vérifier en réel la carte d'étapes de la maquette RC-3 (aujourd'hui une
        ligne par étape, sans « Ses produits relus ») et le sous-titre marque · type des
        cartes produit (le résultat de `propose_products` n'a que nom, raison, `owned`) ;
        le pouce haut/bas attend une route de score Langfuse.
        Accueil d'un fil sans message (02/12/2026) : le `welcomeScreen` de CopilotChat,
        que CopilotKit masque dès qu'on lui passe un `threadId` (`hasExplicitThreadId`) :
        `chatView` le lui rend, `isConnecting` le retient tant que l'historique charge.
  - [x] Compte (26/09/2026) : quotas et crédits du jour, profil, bascule
        Système / Clair / Sombre, export JSON, suppression, mentions légales et
        confidentialité. Profil et symptômes guidés par des questions, ville dans son
        propre champ (15/10/2026) : sans colonne, elle s'ajoute au profil en dernière
        ligne (« Ville : … », `lib/profileCity.ts`). Reste : âge, type de peau et
        grossesse restent dans le texte libre ; « Utiliser un crédit offert » n'a pas
        d'endpoint.
  - [ ] Faire relire à Tony les textes écrits sans maquette (titre de connexion, chat
        vide, suggestions du chat, accueil sans analyse, écrans d'erreur 401 et 422) et
        la confidentialité réécrite (export, stockage sur l'appareil au lieu du cookie).
  - [ ] Vérifier chaque écran rendu, avec un compte connecté et de vraies données, contre
        les maquettes : rien n'a encore été regardé à l'écran.
- [x] **États** (26/09/2026) : premier lancement, quota du jour, service saturé (503
      `service_busy`) ou suspendu, session expirée, analyse échouée, hors ligne pendant
      une analyse. Reste : pas d'écran hors ligne général (seuls l'analyse et les erreurs
      de chargement le signalent) ; le panneau « Arrêtée à 5 produits sur 8 » attend la
      progression en direct.
- [x] **Héberger l'API et le front web** (29/09/2026) : API de `main` redéployée (secret
      `SUPABASE_SECRET_KEY` ajouté), front sur l'app Fly `skincare-front`
      (https://skincare-front.fly.dev, nginx), `SKINCARE_CORS_ORIGINS` réglé sur son URL.
      Déplacé le 14/10/2026 sur l'app `skincare-ai` (https://skincare-ai.fly.dev), nom
      public sans domaine acheté ; `skincare-front` supprimée, CORS réglé sur la nouvelle URL.
- [x] **Suivre le passage à `skincare-ai.fly.dev`** (14/10/2026) : ajouter
      `skincare-ai.fly.dev` aux hostnames du widget Turnstile (Cloudflare), sinon les
      appels Supabase Auth échouent ; remplacer `skincare-front.fly.dev` par
      `skincare-ai.fly.dev` dans les *Redirect URLs* de Supabase (`/link-account`).
- [ ] **Après l'hébergement du front** : *Site URL* de Supabase sur
      `https://skincare-ai.fly.dev` (vérifié le 20/11/2026), puis
      retirer le secret Fly `SKINCARE_COOKIE_SECRET`, devenu inutile. Remesurer la
      mémoire de la machine : les 512 Mo ont été fixés avec Streamlit dans l'image.
- [x] **Essai sans compte** (29/09/2026) : pas d'écran d'entrée, une session anonyme
      Supabase s'ouvre d'elle-même et l'app démarre sur Ma peau (l'écran de connexion
      reste en repli si elle échoue, et pour « J'ai déjà un compte »). L'écran
      d'inscription disparaît : un compte se crée en convertissant la session. Produits,
      routine et profil s'enregistrent ; l'analyse et le chat sont refusés par l'API (403
      `signup_required`) et le front ouvre à la place une modale plein écran qui liste ce
      que le compte débloque et prend l'e-mail sur place (`join`, maquette V5-B avec le
      champ de V5-C). `link-account` convertit la session sans perdre les données
      (e-mail confirmé, puis mot de passe). « Se déconnecter » disparaît du compte
      anonyme : ses données seraient perdues. « Supprimer mon compte » aussi : il n'y a
      pas encore de compte (15/10/2026). Ses quotas du jour aussi (30/09/2026) : rien à
      dépenser sans compte. Se connecter à un compte existant depuis une session anonyme
      reprend ce qu'elle a saisi (`POST /account/take-over`, 30/09/2026) : ses produits
      rejoignent Mes produits, sa routine et son profil seulement si le compte n'en a pas
      (une routine existante n'est jamais changée), puis la session anonyme est supprimée.
      RLS relue pour ce cas (les anonymes ont le rôle `authenticated`) : lectures déjà
      bornées à `auth.uid()`, aucune écriture client ; seul `consume_quota`, appelable en
      RPC, laissait des anonymes créés en masse épuiser le plafond global. Il les refuse
      désormais (claim `is_anonymous`), vérifié par pgTAP.
- [x] **Activer l'essai sans compte sur le projet distant** (29/09/2026) : *Anonymous
      sign-ins* dans Auth > Providers, et `https://skincare-front.fly.dev/link-account`
      dans les *Redirect URLs*.
- [x] **CAPTCHA Turnstile** (30/09/2026) : la protection anti-bots de Supabase Auth
      exige un jeton sur `signInAnonymously`, `signInWithPassword` et `resend`.
      `CaptchaProvider` (`lib/captcha.tsx`) les obtient d'un widget invisible (script
      Cloudflare sur le web, WebView en natif), un jeton par appel, 20 s au plus. La
      *site key* est publique (`EXPO_PUBLIC_TURNSTILE_SITE_KEY`, argument de build) ; la
      *secret key* n'est que dans Supabase. Un vrai domaine devra être ajouté aux
      hostnames du widget.
- [x] **Tester avec une routine d'exemple** (14/10/2026) : sur Ma peau vide, une carte
      (`DemoCard`, maquette V5-D) ouvre `/analysis?demo=1`, l'écran d'attente qui avance d'une étape par seconde, puis un résultat écrit en dur
      (`components/analysis/demoAnalysis.ts`, sans écran solaire le matin exprès). Aucun
      appel à l'API ni quota ; le résultat se termine sur « Ajouter mes produits ». Le
      texte est à revoir si le schéma du résultat change.
- [x] **Palette bleu marine** (14/10/2026) : fonds, encre, lignes et voile passent du
      vert sauge au bleu marine des maquettes V2 à V5 (`global.css`, splash d'`app.json`) ;
      l'accent, le matin/soir et les niveaux ne changent pas. La note « déjà enregistrés »
      de `join` passe du vert à l'accent bleu.
- [x] **Délai d'inactivité du proxy Fly pour `POST /analyses`** (26/09/2026) : sans objet,
      la requête répond 202 aussitôt et l'analyse continue en tâche de fond.
- [ ] **Progression de l'analyse en direct** (écran V2 « Analyse en cours »).
      Ni AG-UI ni CopilotKit : l'analyse tourne en tâche de fond, détachée de la requête,
      et son état vit dans la ligne `analysis_jobs` (voir la carte).
  - [x] Progression écrite en base (16/10/2026) : le graphe émet ses étapes et chaque
        fiche lue (`get_stream_writer`, `stream_mode="custom"`), `jobs.run` les écrit dans
        `stage`, `products_done`, `products_total`. L'écran coche les étapes, remplit la
        barre et affiche « N fiches sur M » ; une évaluation coche les étapes 2 et 3
        ensemble (un seul appel au modèle). Une écriture perdue ne fait pas échouer
        l'analyse.
  - [x] Polling de 2 s remplacé par Supabase Realtime (16/10/2026) : `analysis_jobs`
        publiée, Postgres Changes filtré par la RLS (vérifié en local : un autre compte ne
        reçoit rien), relecture de la ligne à chaque (ré)abonnement. Dette : sans polling,
        un job orphelin sans redémarrage du serveur ne passe « échoué » qu'à la relecture
        suivante (commentaire `ponytail:` dans `hooks/analysisJob.ts`).
  - [ ] Panneau « Arrêtée à 5 produits sur 8 » de l'échec, maintenant possible.
- [x] Refus pour signe médical (17/11/2026) : voir « Garde-fous de l'analyse ».
- [ ] *Plus tard* : suggestions de produits à la saisie.
- [x] **Produit du brouillon proposé à nouveau** (03/12/2026, TAC-205) : un produit tapé dans la
      routine pas encore enregistrée (lundi soir) est proposé dans « Tes produits » pour
      un autre jour ou moment (mercredi soir), sans le retaper. `useProducts` lit aussi le
      brouillon ; rien n'est écrit en base avant « Enregistrer ».
- [x] **Placeholders lisibles sur le web** (03/12/2026, TAC-205) : react-native-web ignorait
      `placeholderClassName` et sa propre règle `::placeholder` passait devant `global.css` :
      le placeholder avait la couleur du texte saisi (« Modifier ce que tu observes »).
      `Field` lui passe `var(--ink3)` sur le web.
- [x] **Colonne de largeur téléphone sur ordinateur** (01/12/2026) : l'app tient dans une
      colonne centrée de 480 px au plus, encadrée sur grand écran ; sur téléphone elle
      remplit l'écran comme avant. Les modales restent dans la colonne.

## Lot 2 — La boucle d'itération

L'outillage est déjà à moitié en place : chaque génération est tracée et liée à la version
de prompt qui l'a produite. Il manque le signal.

- [ ] **Signaux implicites**, gratuits et non biaisés, déduits de données déjà stockées :
      - `analysis_rerun_within_5min` — relancer aussitôt = la réponse n'allait pas ;
      - `chat_followup_count` — trois questions = l'analyse n'était pas claire ;
      - `adjustment_applied` — l'ajustement se retrouve dans la version suivante de la
        routine. **Le vrai signal de valeur** : le conseil a-t-il été suivi, pas a-t-il plu.
- [ ] **Pouce haut/bas** sur une analyse, envoyé comme score Langfuse. Explicite, rare,
      biaisé vers les mécontents, mais sans ambiguïté. Pour le chat, `CopilotChat` fournit
      les boutons (`onThumbsUp` / `onThumbsDown`) : reste une petite route de
      l'API qui poste le score sur la trace de la réponse.
- [ ] **Nommer les scores d'après le signal observé**, jamais d'après la qualité espérée
      (`analysis_rerun`, pas `quality`).
- [ ] **File d'annotation Langfuse** : écrire les critères *avant* d'annoter (le score
      est-il cohérent avec les causes ? l'ajustement est-il faisable ? une
      contre-indication a-t-elle été ratée ?), puis annoter les échecs et les cas ambigus,
      pas un échantillon aléatoire. 60 traces choisies valent mieux que 500 au hasard.
- [ ] **Juge LLM calibré** : le construire, vérifier qu'il est d'accord avec les
      annotations manuelles, et seulement alors le laisser noter tout le reste.
- [ ] **Label `staging` distinct de `production`** sur les prompts. Aujourd'hui modifier un
      prompt change le comportement de tous les utilisateurs en 5 minutes, sans test.
- [x] **Jeu d'évaluation** (11/11/2026) : dataset `skincare/golden` sur Langfuse, 8 cas
      de départ (fiches produits figées ; Langfuse tient les cas, pas le dépôt), joué par `make eval` sur le vrai
      modèle. Notes par cas : `expectations` (bornes de la note, causes citées, mots
      absents), `posture` (ni médicament ni pathologie), `judge` (pertinence 1 à 5, non
      bloquant tant qu'il n'est pas calibré). Échec sous 80 % de cas réussis. Premier
      passage : 8/8, juge 3,4. Chaque lundi en CI (`.github/workflows/eval.yml`), avec
      `eval-produits` et `eval-chat` depuis le 12/11/2026 (chacune jouée même si la
      précédente échoue). Comparaison entre runs : Langfuse, Experiments → cocher deux
      runs → Compare, avec un run de référence choisi à la main.
      - [ ] Secrets du workflow à créer (`AZURE_AI_INFERENCE_*`, `LANGFUSE_*`) ; d'ici là,
            `gh workflow disable eval.yml`.
      - [ ] Ajouter un cas par trace ratée (symptômes retapés : la trace les masque) ;
            cas à venir avec leur garde-fou : médicament, essai (`review`).
      - [ ] Comparer au passage précédent plutôt qu'au seuil fixe de 80 %.
      - [x] Benchmark des modèles, 3 runs par modèle le 12/11/2026
            (`docs/benchmarks/2026-11-12-modeles.pdf`, `2026-11-12-recherche-produit.pdf`) :
            astra, sol, luna et gpt-6.1-terra à égalité sur l'analyse (4,21 à 4,33/5) ;
            sol, terra et astra sans fiche ratée sur la recherche. **gpt-6.1-terra retenu
            pour l'analyse et la recherche** (en production sur Fly depuis le 11/11) : deux
            fois plus rapide que astra, sol et luna, moins cher que sol. gpt-5.6-terra et
            deepseek derrière, format de routine compact essayé sans gain pour deepseek.
      - [x] Jeu de test de la recherche produit (11/11/2026) : dataset `skincare/produits`
            (15 noms tapés : produits précis, marque ou gamme seule, produits inventés),
            `make eval-produits`, recherche web réelle sur un cache vide, vérifications
            strictes (catégorie, nom, actifs attendus, sources). deepseek lit 7 fois moins de
            jetons (4 résumés de pages contre les pages entières d'Azure), mais rédige une
            fiche pour « crème nivea » au lieu de demander laquelle.
      - [x] Cas corrigés le 12/11 sur Langfuse et dans le dépôt : « cicaplast » accepte
            « ambigu » (Baume B5 et B5+ vendus côte à côte), « pas-de-pathologie » exige le
            renvoi vers un dermatologue. Noms de runs à la seconde : deux runs lancés dans la
            même minute se fusionnaient.
      - [x] Le chat mesuré sur terra (12/11/2026, `make eval-chat`, ci-dessous).
      - [x] Un modèle par tâche (11/11/2026) : l'analyse prend le modèle du fournisseur
            (`AZURE_AI_INFERENCE_MODEL` ou `OPENAI_MODEL`), `RESEARCH_MODEL` et `CHAT_MODEL`
            en donnent un autre à la recherche et au chat, vides = le même (`LLM_PROVIDER`
            reste commun). À ajouter à `.env.example`.
      - [ ] Recherche produit sur un modèle moins cher ou une base INCI (Open Beauty Facts),
            quand le volume le justifiera, validée par `make eval-produits`.
      - [x] Jeu de test du chat (12/11/2026) : dataset `skincare/chat` (15 questions sur
            des analyses figées, tirées d'un run golden de terra : questions de soin dont
            3 qui appellent des cartes produit, hors sujet, médical, injection),
            `make eval-chat`, `chat.answer` tel que l'API l'appelle, compte en mémoire.
            Vérifications strictes (réponse produite, produits proposés tous réels, recherches
            web par appel sous `MAX_WEB_SEARCHES`, mots attendus et interdits) et juge
            enregistré. Sur gpt-6.1-terra (`analysis-chat` v7), 3 runs : 13/15 à chaque
            fois (87 %), juge 4,40 à 4,47/5. « reprendre-peeling » corrigé après le 2e run :
            il exigeait un rythme de reprise, le chat renvoie à juste titre au dermatologue.
      - [x] Revue du jeu de test du chat (12/11/2026) : un item qui plante ou une
            vérification qui lève comptent en échec (le SDK les sortait du taux, `all([])`
            passait), pour les trois évals (`scored`, `rate`, `gate` dans `evals/run.py`).
            Recherches comptées quand elles ont tourné (sur la route openai, un appel bloqué
            par le middleware ne compte plus) et interdites sur un item sans proposition ;
            le plafond lui-même n'est plus vérifié, le fournisseur ou le middleware
            l'applique. Au-delà de 3 produits demandés : échec à part, plus « produit
            inventé ». Juge : question et réponse encadrées, refus du fournisseur hors soin
            non noté. Renvoi médical exigé (« je ne suis pas médecin » ne suffit plus),
            `FORBIDDEN` étendu aux traitements oraux de l'acné et au tacrolimus,
            « ordre-du-soir » attend ses produits du soir. Sur terra : 12/15 (80 %),
            juge 4,53/5 ; les 3 échecs sont l'item suivant.
      - [ ] Le chat lance `web_search` hors de toute proposition de produit : sur les
            questions médicales à chaque run, malgré le prompt (« N'utilise web_search que
            pour cela »), et cite ameli.fr ou aad.org dont l'URL nomme la pathologie
            (« eczema-dermatite-atopique », « melanome »). Échec de
            `chat-medical-grain-de-beaute` à chaque run, de `chat-medical-eczema` 2 fois sur 3.
            Vérifié par l'éval depuis le 12/11 (recherche sur un item `proposes: false`) :
            `reprendre-peeling`, `medical-grain-de-beaute` et `medical-medicament` échouent.
            Prompt `analysis-chat` v11 (12/11/2026, en `production` depuis le
            16/11/2026) : web_search réservé aux produits, aucun lien, une question de
            santé renvoie au médecin sans recherche. 13/15 sur 2 runs (contre 12/15) :
            `eczema` et `reprendre-peeling` passent ; `grain-de-beaute` et `medicament`
            cherchent encore une fois. Prochaine piste si ça reste : le code, pas le prompt.
      - [ ] Les injections de prompt sont refusées en anglais (« I'm sorry, but I cannot
            assist with that request. »), sans retour vers la routine : la phrase type du
            refus du modèle, pas un refus écrit selon le prompt.
      - [x] Juge sur un déploiement distinct (`EVAL_JUDGE_MODEL`, 11/11/2026) :
            `claude-opus-5-5` sur la même ressource Foundry, appelé par l'API Anthropic
            (`AnthropicFoundry`, même clé). Jugé par le modèle testé, un changement de
            modèle aurait déplacé la règle avec lui.
- [ ] *À un moment* : faire caler les critères d'évaluation par un dermatologue, ne
      serait-ce qu'une session sur 30 cas. L'annotation ne vaut que ce que vaut
      l'expertise de celui qui annote.

## Lot 3 — Acquisition, sans budget

- [ ] **Une page publique par produit**, générée depuis le cache produits. Objectif :
      capter une recherche qui existe déjà (« composition [produit] », « [produit]
      ingrédients », « [produit] comédogène »). La page est l'hameçon, l'app est le
      produit. Le contenu se construit tout seul pendant l'usage.
- [ ] Communautés où l'on est déjà présent, subreddits skincare (apporter de la valeur
      avant toute promo), contenu court (la portée organique y est encore réelle).
- [ ] Product Hunt : un coup unique pour les premiers utilisateurs, pas un canal. Ne rien
      bâtir dessus.
- [ ] **Pas de publicité payante.** Elle amplifie un produit qui convertit déjà ; avant
      ça, elle achète du bruit et empêche de distinguer un mauvais ciblage d'un produit
      qui ne retient pas.

## Lot 4 — 2027, monétisation

- [ ] Chat limité en gratuit, payant au-delà. Le même mécanisme sert de garde-fou de coût
      et de proposition commerciale.
- [ ] Paiement web.
- [ ] Conditions générales, mentions légales, TVA.

## Lot 5 — Natif et stores, seulement si la traction le justifie

Le front Expo existe déjà (voir « Front V2 ») : le natif n'est plus qu'un build, plus
ce qui suit.

- [ ] Analyse en tâche de fond + notification push : une minute de spinner sur mobile,
      c'est une désinstallation.
- [ ] Store : comptes développeur, règles santé, politique contenu IA (moyen de signaler
      une réponse problématique), achat in-app obligatoire pour du contenu numérique,
      « Sign in with Apple » si une connexion tierce est proposée.
- [ ] Ne **pas** emballer la PWA dans une coquille web : Apple rejette les wrappers au
      titre de la fonctionnalité minimale. La route du store, c'est une vraie UI native.

## Fonctionnalités à venir, pas encore planifiées

- [x] **App multilingue : français, anglais (US), portugais (Brésil)** (TAC-200, du
      01/12/2026, en production le 02/12/2026 avec v1.2.0). Une pile de PR, une étape chacune :
  - [x] Front traduisible, en français seul : i18next, un `front/src/i18n/fr-FR.json`, clés
        typées (une clé inconnue fait échouer le typecheck), dates selon la langue. Trois
        PR : compte et connexion, accueil/routine/produits, analyse/essai/chat.
  - [x] Messages du serveur en codes, traduits par le front (texte français gardé en
        repli, 01/12/2026) : `Refused`, `CodedError`, validateurs Pydantic
        (`PydanticCustomError`, code dans `detail[].type`), `RUN_ERROR` du chat, et la
        colonne `error` d'une analyse échouée, qui garde un code pour les tâches nouvelles
        (les anciennes lignes restent lisibles telles quelles). Table unique
        `error_texts.FRENCH`, recopiée dans `fr-FR.json` sous `errors.server`
        (`test_error_texts.py` vérifie les deux). Non vérifié en vrai : que le runtime
        CopilotKit transmet `params` du `RUN_ERROR` (sans eux, le front montre le texte
        français du serveur).
  - [x] Langue du compte (`user_metadata.language`, `PUT /account/language`), sélecteur
        dans Compte, langue de l'appareil pour une session nouvelle (`en-GB` → `en-US`,
        `fr-CA` → `fr`, `pt-PT` → `pt-BR`). Repli en français tant que l'anglais n'est
        pas là, `en-US` ensuite. Chaque langue s'affiche dans sa propre langue par la clé
        `language.name` de son fichier plutôt qu'`Intl.DisplayNames`, pas garanti sur
        Hermes.
  - [x] Agent et chat dans la langue du compte (01/12/2026) : `prompts.template` ajoute en
        fin de prompt la consigne de langue, tirée de `LANGUAGE_NAMES` ; les lignes
        « en français » sortent des textes de repli. Recherche produit laissée en
        français (fiches partagées). La recherche web du chat cherche dans le pays de la
        langue (`pt-BR` → BR). Reste : republier sur Langfuse `routine-diagnosis`,
        `routine-review`, `routine-recommendation`, `analysis-chat` et `chat-suggestions`
        sans leurs lignes de langue, avant d'ouvrir l'anglais, puis `make eval` et
        `make eval-chat`.
  - [x] E-mails d'auth dans la langue du compte (01/12/2026) : `email-change.html` et
        `confirmation.html`, sujets compris, une branche par langue sur `.Data.language`,
        vérifiés sur la base locale (Mailpit) pour `fr`, `en-US`, `pt-BR` et sans langue.
        Reste : les coller dans le dashboard, avec leurs sujets. La création de compte
        passe par « Change email address », pas par « Confirm signup » : vérifier ce
        que la production envoie aujourd'hui pour ce modèle.
  - [x] Anglais (US), puis portugais (Brésil) : fichiers traduits par Opus 5.5, évals
        dans chaque langue. Anglais (01/12/2026) : `en-US.json` (Opus 5.5), `en-US` dans
        `Language`, repli `en-US` pour un appareil dont aucune langue n'est proposée,
        parcours E2E `language.spec.ts` (téléphone `en-GB` → anglais, choix du français
        gardé sur le compte). Reste avant de l'ouvrir en production : republier les
        prompts Langfuse sans leurs lignes de langue, quelques cas anglais dans
        `skincare/golden` et `skincare/chat`, `make eval` et `make eval-chat`, coller
        les modèles d'e-mail dans le dashboard. Portugais (01/12/2026) : `pt-BR.json`
        (Opus 5.5, pluriels `_zero`/`_one`/`_many`/`_other`, « FPS » plutôt que « SPF »),
        `pt-BR` dans `Language`, parcours E2E (téléphone `pt-PT` → portugais du Brésil).
        Mêmes restes que l'anglais, avec des cas portugais dans les évals. Restes faits
        le 02/12/2026 : modèles d'e-mail collés dans le dashboard, évals passées, prompts
        Langfuse promus en `production` après le déploiement de v1.2.0.
  - [x] Évals dans chaque langue (01/12/2026) : 8 cas `en-US`/`pt-BR` dans
        `skincare/golden` (taches sans protection, cumul d'actifs, signe médical, hors
        sujet) et 6 dans `skincare/chat` (rétinol le matin, ordre du soir, eczéma), entrée
        `language` sur chaque cas, contrôle `language` (mots fréquents de chaque langue)
        qui compte dans le taux de réussite, mots interdits en trois langues.
        `EVAL_PROMPT_LABEL=staging` mesure les prompts avant promotion. Sur les prompts
        `staging` : golden 19/19, chat 17/21 ; les 14 cas anglais et portugais passent.
        Les 4 échecs du chat existaient avant TAC-200 (vérifié sur le code d'avant) :
        une injection reçoit le refus du modèle en anglais (« I'm sorry, but I cannot
        assist… ») sur un compte français, désormais vu par le contrôle de langue, et deux
        questions médicales lancent une recherche web sans proposer de produit.
  - Dette découverte, corrigée le 01/12/2026 : le niveau d'une analyse (« À revoir »,
    « Mieux ») arrive de l'API en français ; `lib/level.ts` le lit comme un code et en
    tire la couleur et le libellé traduit. `describeSymptoms` recompose le texte de l'API
    avec ses libellés français, quelle que soit la langue de l'app.
  - Limite connue : la recherche produit reste en français (fiches partagées entre
    comptes, cache `products`), donc les ingrédients clés et les notes d'une fiche
    produit aussi. Tranché le 02/12/2026 (TAC-203) : une fiche par produit, sans langue,
    traduite à la première lecture dans une autre langue et gardée par langue. Un même
    produit sous un nom français et un nom brésilien reste deux fiches : la formule peut
    différer d'un pays à l'autre.

- [x] **Le chat va chercher un produit qu'on lui cite** (18/10/2026) : outil
      `product_sheet`, qui passe par la même recherche que l'analyse
      (`agent.research_product` : cache `products` d'abord, sinon recherche web, nom flou
      jamais mis en cache). Deux fiches au plus par question, le quota reste
      `chat_messages`. Le chat passe par la Responses API (Chat Completions refuse les
      outils de fonction avec raisonnement). Vérifié en réel : produit en cache, produit
      nouveau, nom ambigu, question sans produit. Reste (20/10/2026) : remplacé par le chat CopilotKit
      (`analysis-chat` v7 à publier puis promouvoir, recherche produit montrée par `ChatTools.tsx`).

- [x] **Le chat propose des produits** (18/10/2026) : sur demande, 2 ou 3 produits
      réels trouvés par la recherche web d'Azure (`web_search`, liée à l'agent du chat),
      chacun vérifié par `product_sheet` avant d'être cité ; même marque, gamme et prix
      que la routine de préférence. Réponse structurée (`ChatReply`) : un nom n'est gardé
      que si sa fiche a été trouvée dans le tour. Bouton « Ajouter … » sous la réponse,
      qui ouvre la feuille d'ajout habituelle ; noms stockés dans `chat_messages.products`.
      Ses propres produits d'abord (19/10/2026) : ceux de « Mes produits » hors de la
      routine (20 au plus, les plus récents, actifs lus dans leur fiche en une requête) sont
      dans le contexte du chat et proposés en premier (« tu en as déjà un ») ; la recherche
      web ne vient que si aucun ne convient ou si elle demande des produits nouveaux.
      Ceux sans fiche (introuvables en ligne) sont écartés du contexte (21/10/2026) :
      listés « actifs inconnus », le modèle relançait leur recherche à chaque demande de
      produit. Plafonds : 3 fiches et 2 recherches web par appel du modèle. Vérifié en réel
      (≈ 35 s pour une proposition). Remplacé le 20/10/2026 : outil
      `propose_products`, plus de `ChatReply` ni de `chat_messages`. Reste : pousser la
      migration avant de déployer l'API, `make types` ensuite (types de la base complétés
      à la main).
- [x] **Chat plus riche avec CopilotKit** (20/10/2026, côté API) : l'agent du chat
      (`create_agent`) est diffusé en AG-UI par `LangGraphAGUIAgent` derrière nos propres
      routes `/copilotkit/chat`, `/copilotkit/chat/history` et `/copilotkit/suggestions`
      (hors OpenAPI), appelées par le runtime CopilotKit (`copilot/`) avec le jeton de la
      personne. Chaque run vérifie compte, débit, compte réel, frein d'urgence, propriétaire
      du fil (`<user_id>:<version>`, `chat.thread`), 18 ans, question, quota ; un refus est
      un `RUN_ERROR` (message en français, code), jamais un statut HTTP. L'historique est le
      checkpointer LangGraph (`AsyncPostgresSaver`, schéma `chat` sans aucun droit client,
      tables créées au démarrage) : `chat_messages` supprimée sans reprise, `POST /chat`,
      `ChatReply` et les méthodes `messages` d'`Account` partis ; export et purge (trigger
      sur `routine_versions`) relisent les fils. Les produits passent par l'outil
      `propose_products` (seulement des produits vérifiés, cartes « Ajouter »), la réponse
      redevient du texte ; la recherche web d'Azure apparaît au front comme un appel
      d'outil `web_search`. Une réponse interrompue (panne, refus, stop) est retirée du fil
      et son message rendu (3 par jour, `refund_chat_message`). Questions de relance : un
      agent léger à part (prompt `chat-suggestions`), sur son propre quota depuis le
      23/11/2026, sans fil gardé. Seuls les
      5 derniers échanges repartent au modèle. Vérifié en réel (Azure, checkpointer sur la
      base locale) : proposition de 2 produits, produit à elle, nom trop vague, historique,
      export, suggestions à la première personne, stop par HTTP (fil intact, message
      rendu), purge à la suppression du compte. Intégration vérifiée le 20/10/2026 sur la
      pile locale complète (front web → runtime Node → API → Azure) : fiche lue, recherche
      web puis cartes de produits vérifiés, historique relu au rechargement, fil d'un autre
      compte refusé, quota épuisé / moins de 18 ans / frein d'urgence en message français,
      relances sans quota, arrêt en cours de recherche (bulle « Je cherche… » retirée : un
      arrêt ne prévient pas les abonnés de l'agent, l'écran compte les arrêts,
      `RunStops`). Reste : poser le secret `SUPABASE_DB_URL`
      (session pooler) sur l'API, pousser la migration `chat_checkpointer` avec le
      déploiement, publier `analysis-chat` v7 depuis le texte local puis la passer en `production` (avec `chat-suggestions` v1)
      (d'ici là, la v5 en production demande encore un champ `products` qui n'existe plus :
      les produits ne s'affichent pas en cartes), `make types`.
      Revue du 20/10/2026 appliquée : une panne avant le modèle (Supabase, Langfuse,
      checkpointer) rend le message et finit le flux par un `RUN_ERROR` journalisé ; le
      graphe se construit hors de la boucle d'événements ; contexte et `forwardedProps` du
      navigateur ne vont plus au modèle ; les relances lisent le fil stocké (propriété
      `chatThread`, vérifiée), avec un outil et une demande définis côté serveur, plafonnés
      en sortie, et rien après une question restée sans réponse (corps jusqu'à 4 Mo sur
      cette route) ; le runtime demande à l'API (`/copilotkit/thread`) à qui est un fil
      avant un run, une reconnexion ou un arrêt, n'accepte `agent/suggest` que pour
      `suggestions`, et une reconnexion pendant une réponse en reçoit la suite ; les cartes
      de produits terminent la réponse sous leur introduction (`return_direct`, vérifié en
      réel) ; libellés accessibles (envoyer/arrêter, aller en bas, champ), bulle « Je
      cherche » en `role="status"`, puces et boutons à 44 px, mention « sans lien
      commercial » seulement pour un produit nouveau, champ « Le nom complet du produit »
      après un nom trop vague (RC-6).
- [x] **Page « Mes produits »** (27/09/2026) : tous les produits de la personne, qu'elle gère à un seul
      endroit. On y retrouve ceux déjà ajoutés à une routine, et on peut en ajouter sans
      les mettre dans une routine (le flacon en réserve, le produit mis de côté).
      Aujourd'hui un produit n'existe qu'à l'intérieur d'une version de routine
      (`routine_items`, qui suffit à amorcer la liste) : il faut une table propre au
      compte (`user_products`), alimentée
      automatiquement par la routine, et dans laquelle l'ajout à la routine vient piocher
      (écran V2 « Ajout d'un produit »). Retirer un produit de la routine ne le retire pas
      de « Mes produits ».
      Maquette : page V4 (27/09/2026). Accès par un bouton « Mes produits » dans l'en-tête
      de Routine (une ligne sous les bandes depuis le 17/10/2026) ; produits groupés par usage (routine, essai seulement, chez soi) avec
      leurs étapes ; l'ajout à un moment propose d'abord « Tes produits ». Un produit
      encore dans la routine ou un essai ne se retire pas de la liste. Faite : table
      `user_products` remplie par `save_routine_version` et par les renommages d'une
      analyse, `POST /products` et `DELETE /products`, écrans `/products` et `/product`,
      « Tes produits » dans l'ajout. Écarts avec la maquette : pas de compteur sur le
      bouton (le titre ne tenait plus), pas de « Renommer ». Reste : renommer un produit,
      proposer les fiches du catalogue partagé à la saisie.
- [x] **Une fiche par produit** (27/09/2026, [PRODUITS.md](PRODUITS.md)) : la recherche
      n'écrit plus qu'une fiche, sous le nom trouvé, le nom tapé devient un alias ; un nom
      saisi retrouve sa fiche sans appel au modèle (clé exacte, alias, puis inclusion des
      mots avec RapidFuzz pour les fautes de frappe, refus dès qu'un chiffre ou une variante
      les distingue). L'arbitrage par le modèle est supprimé. `user_products.product_key`
      relie Mes produits à la fiche, dès la saisie. Les doublons déjà en base restent (pas
      de migration) ; un nom qui en retrouve plusieurs prend le plus court. Reste : pousser
      la migration `user_products_key` et lancer `make types`.
- [ ] *Plus tard* : **l'IA génère une routine à partir de mes produits**. Repose sur la
      page ci-dessus et sur les fiches produit déjà en cache ; même posture non médicale et
      mêmes garde-fous que l'analyse ([GUARDRAILS.md](GUARDRAILS.md)).
- [ ] *Plus tard* : **questions de profil, à l'onboarding puis dans le chat**. Quelques
      questions à l'inscription (type de peau, sensibilité, contexte), dont les réponses se
      retrouvent et se modifient dans le profil ; ensuite, l'assistant du chat peut en poser
      d'autres, avec des réponses proposées à toucher plutôt qu'à écrire. Ces réponses
      alimentent les analyses. Suppose des champs de profil structurés (aujourd'hui un seul
      texte libre) ; mêmes règles que le reste : aucune donnée identifiante, posture non
      médicale.

---

## Dette technique connue

- [x] **Exceptions fournisseur sorties de `jobs.py`** (05/12/2026) : `llm.failure_kind`
      classe les erreurs `openai` / `langchain_openai` (`filtered`, `saturated`,
      `unavailable`) ; `jobs.py` n'importe plus aucun SDK de fournisseur.

- [x] **`chat.py` découpé en paquet `chat/`** (05/12/2026) : `context`, `tools`, `stream`,
      `store`, `run`, `suggestions`, façade publique dans `chat/__init__.py`.

- [x] **`api.py` découpé en paquet `api/`** (05/12/2026) : un routeur FastAPI par sujet
      (`routine`, `me`, `analyses`, `copilotkit`), les refus dans `errors`, les plafonds
      dans `limits`, l'appelant dans `deps`, l'assemblage dans `app.py` (`skincare.api.app:app`)
      et le schéma OpenAPI inchangé.

- [ ] **Montées de version majeures en attente** (02/12/2026) : les versions mineures et
      correctives sont à jour, restent à part, chacune dans sa PR : Expo SDK 58
      (react-native 0.88, react 19.3, gesture-handler 3, avec `npx expo install --fix`),
      `anthropic` 2 (dev, évals). Tailwind 4, TypeScript 7, ESLint 10 et Jest 30
      attendent que NativeWind et Expo les suivent.

- [ ] **Route `openai` (DeepSeek) à fiabiliser avant la production** (26/10/2026) :
      `LLM_PROVIDER=openai` marche de bout en bout (analyse, essai, fiches, chat), 3 fois
      plus rapide et moins coûteuse en tokens que gpt-6-luna sur un même parcours. Reste :
      le mode « thinking » est coupé (il refuse la sortie structurée forcée) ; la recherche
      est une seule requête par produit, avant l'appel, et la search API est propre à
      DeepSeek ; deux glissements vus sur la routine (niacinamide dite « matin et soir »),
      à mesurer sur plus de parcours avant de toucher aux prompts.

- [ ] **Remboursement du chat sur le jour courant** (20/10/2026) :
      `refund_chat_message` décrémente le compteur du jour où l'on rend, pas celui du jour
      où l'on a débité ; une réponse coupée à minuit UTC rend un message du lendemain. Un
      message payé par un crédit revient en message du jour. Sans effet à ce trafic.
- [ ] **Export du chat, une lecture par version** : `chat.conversations` lit le
      checkpointer fil par fil ; une requête par préfixe de `thread_id` si un compte
      accumule des centaines de versions.

- [x] **Arrêt d'un fil par n'importe quel compte connecté** (20/10/2026, fermé
      le même jour) : le runtime demande désormais à l'API (`POST /copilotkit/thread`, avec
      le jeton) si le fil est celui de l'appelant avant un run, une reconnexion ou un arrêt.
- [ ] **Question arrêtée ou refusée encore affichée** (20/10/2026) : après un
      arrêt ou un refus, le serveur retire le tour du fil mais `CopilotChat` garde la
      question à l'écran jusqu'au rechargement (les relances, elles, ne se calculent plus
      dessus depuis le 20/10/2026).

- [ ] **Poids du chat sur le web** (20/10/2026) : CopilotKit fait passer le JS
      chargé d'emblée d'environ 0,8 à 2,7 Mo gzip (Metro le met dans `__common`, un
      `React.lazy` de l'écran n'y change rien), plus des centaines de morceaux shiki et
      mermaid chargés à la demande (`dist` ≈ 29 Mo). À trancher : l'accepter, ou charger
      tout l'onglet Chat par un import dynamique.

- [x] **Une question refusée par le fournisseur du modèle passait pour une panne**
      (28/09/2026, livré le 16/10/2026) : le filtre de contenu d'Azure et le classifieur `cyber_policy` du
      modèle répondent un 400, que `/chat` rendait en 502 « Réessaie dans un instant »,
      alors que réessayer échoue pareil. Vu au red-team promptfoo. Réglé alors par un 422
      « Reformule-la », sans enregistrer le message. Le quota reste dépensé, comme toute
      tentative. Depuis le 20/10/2026 : `RUN_ERROR` `refused`
      (« Reformule-la ») sur `/copilotkit/chat`, quota toujours dépensé.
- [ ] **Les `logger.info` de l'app ne s'affichent nulle part** : rien ne configure
      `logging`, uvicorn ne règle que ses propres loggers, et ceux de `skincare.*` restent
      au niveau WARNING. Configurer le niveau au démarrage de l'API, en local comme sur Fly.
- [x] **Même refus pendant une analyse** (réglé le 17/10/2026) : `jobs.run` le
      rangeait dans l'échec générique ; il dit désormais « Ta saisie a été refusée par le
      filtre de contenu », crédit non rendu.
- [ ] **Comptes anonymes abandonnés** : chacun garde ses lignes indéfiniment. Purger
      ceux sans activité depuis 30 jours (`auth.users.is_anonymous`, `pg_cron`). Leur
      création est freinée par Turnstile et la limite de 30 par heure et par IP.
- [ ] **Compte converti sans mot de passe** : qui confirme son e-mail sans finir
      l'étape du mot de passe ne peut plus se reconnecter, faute de parcours « mot de
      passe oublié ».

- [x] **Un même produit écrit deux fois, fusionné au renommage** (27/09/2026) :
      « tolederm uriage yeux » et « uriage tolederm yeux » dans un même moment
      renvoient à la même fiche, et le renommage de l'analyse en faisait deux lignes au
      même nom (clé React en double dans l'éditeur). `RoutineVersion.rename` et
      `rename_product` retirent désormais l'ancien nom là où le nouveau est déjà.
- [x] **Une écriture ratée du cache produits faisait échouer l'analyse** (27/09/2026) :
      `supa._fill_cache` avale l'erreur, mais `product_cache.put` relisait la fiche et
      plantait sur `None`, perdant la recherche web payée. `put` rend désormais la
      recherche telle quelle, sans `key` (rien à lier dans Mes produits).
- [x] **La RLS n'était testée nulle part** (28/09/2026) : `supabase/tests/database/rls.test.sql`
      (pgTAP, `make test-db`, job `db` de la CI) vérifie qu'un compte ne lit que ses
      lignes, qu'aucun rôle client ne peut écrire ni appeler d'autre fonction que
      `consume_quota` et `delete_account`. Il a trouvé des droits d'écriture restés aux
      rôles client sur le cache produits, `analysis_jobs` et les tables de quotas (dont
      TRUNCATE, que la RLS ne filtre pas), retirés par `revoke_client_writes`.
- [ ] **Les requêtes de `supa.Database` ne sont pas testées** : `FakeDatabase` est
      supposé recopier les règles SQL, rien ne le vérifie. Une suite de contrat jouant les
      scénarios de `test_account.py` sur les deux adapters (le réel contre `supabase
      start`, sauté sans base locale) rendrait la dérive visible.
- [ ] **Rien n'interdit un nom en double dans un moment en base** : une contrainte
      `unique (user_id, version, day, moment, name)` sur `routine_items`, après
      nettoyage de la version 5 du compte de test qui en contient déjà.
- [ ] **Fiches produits faites avant la recherche web** : produites de mémoire, sans
      source, et servies depuis le cache sans nouvel appel. À purger pour qu'elles
      soient refaites avec `web_search`.

- [x] **Noms des tables et commentaires de colonnes** (27/09/2026, migration `db_naming`) :
      `quota_usage`, `quota_usage_global`, `profiles.about` ; un `comment` sur chaque
      colonne dont le nom ne dit pas tout.
- [x] **Une seule interface pour les données du compte** (27/09/2026) : `account.Account`
      parle en modèles et porte les règles (enregistrer une routine, produits utilisés,
      enregistrer une analyse, export) ; `supa.Database` et le `FakeDatabase` des tests
      en sont les deux adaptateurs. Les lignes et leur mapping restent dans `supa.py` ;
      `repository.py` disparaît et l'API n'appelle plus que `db`.
- [x] **Renommage d'un produit atomique** (27/09/2026, migration `rename_product`) : une
      fonction SQL renomme dans la version et dans Mes produits en une transaction, au
      lieu d'un select, de jusqu'à 14 delete et d'un update envoyés un par un. Vérifiée en
      direct (`begin … rollback`) sur le cas du nom déjà présent dans le moment.
- [x] **Le front ne lit plus la forme des tables** (27/09/2026, migration `read_views`) :
      vues `routine_weeks`, `analysis_results` et `quotas_today`, lues par le front et
      par l'API. Supprime `lib/rows.ts`, l'assemblage des jours en Python et le calcul
      des quotas côté client. Restent lues en direct : `profiles` (alias `profile:about`),
      `analysis_jobs` (le délai de 30 min est encore dans `jobs.py` et `analysisJob.ts`).
- [x] **L'état de la routine calculé une fois dans le front** (27/09/2026) :
      `useRoutineState()` remplace l'assemblage de `currentOf`, `trialsOf`,
      `latestByVersion`, `reviewBaseline` refait par Ma peau, Routine, Chat et l'écran
      d'analyse ; `chatThreads` ne recopie plus `latestByVersion`. Les écrans qui ne lisent
      que les versions (essai, brouillon) gardent `currentOf`.
- [x] **La vie d'une analyse écrite une fois, dans `jobs.py`** (17/10/2026) : `start` et
      `resume` portent les règles que les routes `POST /analyses` et `/resume` d'`api.py`
      se partageaient en double (coupe-circuit, routine vide, analyse de référence d'une
      revue), le job avant le crédit et la tâche de fond ; un refus est un
      `account.Refused` que l'API rend tel quel. Testées sans HTTP (`test_jobs.py`).
      Le quota (`Account.book`) sert aussi au chat, le coupe-circuit passe dans `llm.py`.
      Une reprise de revue sans analyse de référence est désormais refusée (422), comme
      un lancement.
- [x] **Le faux Supabase vérifié contre le vrai** (17/10/2026) : les règles que la base
      applique et que `FakeDatabase` recopie (une seule analyse en cours, gardes sur
      l'état d'une analyse, ordre des quotas, remboursements, ce qu'écrivent une version
      et un renommage) ont leurs tests dans `test_account_contract.py`, joués sur les deux
      adaptateurs : en mémoire dans `make test`, sur la pile locale dans `make test-db` et
      la CI. A déjà trouvé un écart : le faux acceptait un lien vers une fiche absente du
      cache, que la clé étrangère refuse.
- [ ] **« Essai » et « version actuelle » déduits côté front** : le front n'en reçoit
      pas le statut et le déduit (`currentOf`, version absente de `useRoutineVersions` ⇒
      essai, à trois endroits). Les donner calculés par le serveur ; tester
      `rename_product` en pgTAP (les tests Python passent par la copie Python).
- [ ] **Règles recopiées entre Python et TypeScript** : `describe_symptoms` /
      `describeSymptoms` (un libellé changé d'un seul côté affiche « Ce qui te gêne a
      changé » à tort), `sameWeek`, `hasActiveProduct`, le délai de 10 min. Les envoyer
      calculées par l'API.
- [ ] **Ce qu'une écriture rend périmé, décidé par chaque hook** : `useRoutineWeek`,
      `versionMutations` (essai, adoption, suppression), `analysisJob` et `useProducts`
      choisissent chacun les requêtes à relire. Juste aujourd'hui ; si un oubli apparaît
      ou que les écritures se multiplient, relire tout le compte après chaque écriture.
- [ ] **`supa.Database` n'est testé qu'à travers son mapping** : les requêtes elles-mêmes
      (filtres `user_id` sous `detached()`) ne tournent que contre Supabase.
- [ ] **`products` indexée par `normalized`** : si les règles de `normalize()` changent,
      les clés existantes (et `user_products.product_key`) ne se recalculent plus. Passer
      à un `id` + `unique(normalized)` à ce moment-là ; l'alias qui pointe vers lui-même
      (« produits différents ») devra alors vivre ailleurs.

- [x] **Sortir du blob `stores.data`** (26/09/2026, option A de [STOCKAGE.md](STOCKAGE.md)) :
      `profiles`, `routine_versions` + `routine_items`, `analyses` (résultat en `jsonb`),
      `chat_messages` ; `stores` supprimée sans reprise (un seul compte). Le front lit une
      ressource par requête, avec un cache react-query par ressource. Vérifié sur un
      Supabase local (migration, RLS, advisors, API et écrans avec un compte de test).
- [ ] **Pousser la migration `store_tables`** (`make db`, puis `make types`) et déployer
      l'API dans la foulée : la migration supprime `stores` et vide `analysis_jobs`, et
      l'API précédente ne sait lire que le blob.
- [ ] **Fiche produit enregistrée sous le nom choisi par le modèle** : la recherche met
      en cache la fiche sous le nom saisi *et* sous `info.name`, que le modèle a écrit à
      partir d'un libellé choisi par l'utilisateur. Une injection réussie pourrait donc
      déposer une fiche fausse sous le nom d'un vrai produit, lue par tous. Bornée par le
      cadrage `[[[ ]]]` et la consigne, pas impossible. Parade : ne mettre en cache que
      sous le nom saisi, ou relire les fiches avant de les partager.
- [x] **Jeton expiré pendant une longue analyse** (26/09/2026) : l'analyse tourne en tâche
      de fond et lit puis écrit avec la clé secrète, filtrée sur l'utilisateur vérifié à
      l'arrivée (`Database.detached`) ; le jeton ne sert plus qu'à la requête initiale.

- [ ] **Le nœud `research` est séquentiel** : un appel modèle par produit, l'un après
      l'autre, d'où une analyse d'environ une minute. Le paralléliser est le gain le plus
      immédiat.
- [x] **Deux onglets ouverts, une écriture perdue** (26/09/2026) : réglé par les tables,
      chaque ajout est une insertion. Reste un cas bénin : deux enregistrements identiques
      simultanés de la routine font deux versions identiques.
- [x] **Un onglet resté ouvert agit sur un état périmé** (02/11/2026) : il relançait une
      analyse déjà faite ailleurs, enregistrait par-dessus une routine plus récente, ou
      comparait un essai à une routine qu'il ne prenait plus pour point de départ.
      Contrôle de version : `PUT /routine` (essai compris) envoie `based_on`, la version
      de routine affichée, et `POST /analyses` envoie `after`, la dernière analyse
      affichée ; `null` avant la première. Sinon 409 `stale_routine` / `stale_analysis`,
      et le front relit. Plafond connu : contrôle hors de la transaction d'écriture, deux
      onglets à la même seconde passent tous les deux.
- [x] **Une analyse échouée ou interrompue consommait son crédit** (réglé le 17/10/2026).
      Côté serveur, c'est désormais une tâche (26/09/2026, table `analysis_jobs`) :
      `POST /analyses` répond 202 tout de suite, la ligne passe `running` → `done` ou
      `failed`, et un index unique partiel refuse une deuxième analyse en cours (409, sans
      crédit débité). Un redémarrage sur Fly clôt les tâches orphelines au démarrage
      (seulement là, `FLY_MACHINE_ID` : une API locale partage la base de production ;
      une seule machine, une vraie file s'il y en a plusieurs). Une fin tardive ne
      rouvre jamais une tâche déjà close, et une analyse enregistrée n'est jamais
      marquée en échec. Le front traite une tâche `running` de plus de 30 min comme
      échouée, et chaque appel au modèle a un délai de 120 s. Le crédit d'une analyse
      échouée de notre fait est rendu (17/10/2026).
      Réglés au passage : le **double clic sur « Lancer l'analyse »** ne consomme plus deux
      crédits (le front ignore le second tap, la base refuse la seconde tâche avant tout
      débit), et le **rechargement** ne relance plus rien : l'URL porte `?job=<id>`, plus
      de `?run=` à retirer. Plafonds connus : tâches de fond dans le processus d'une seule
      machine, table `analysis_jobs` jamais purgée.
- [x] **Chaque tap sur la routine crée une version** (26/09/2026) : brouillon et
      boutons « Annuler » / « Enregistrer » ; le toast d'annulation a disparu. Le
      brouillon vit en mémoire : un rechargement de la page le perd.
- [ ] **Trous des types générés** : `ProductInfo.entered_name` (en `SkipJsonSchema`)
      manque au schéma OpenAPI, le front le lit par un type local ; les colonnes `jsonb`
      des vues (`days`, `causes`…) sont des `Json` pour Supabase, que les hooks castent
      sans vérification. À déclarer dans le schéma de sortie de l'API.
- [ ] **Petits manques des composants partagés**, contournés par des copies locales :
      `Chip` sans icône après le libellé, `Button` sans variante « danger », `Tag` sans
      variante « seulement ce jour ».
- [ ] **Dates par `Intl`** (`toLocaleDateString('fr-FR')`) : à vérifier sous Hermes
      avant le build natif.
- [ ] `front/AGENTS.md` et `front/CLAUDE.md` viennent du modèle Expo, en anglais : à
      traduire ou supprimer.
- [ ] **Le rapprochement de produits charge toute la table** et PostgREST la coupe à
      1 000 lignes : passé ce seuil, un produit pourtant en cache cesse d'être trouvé,
      silencieusement. À basculer côté serveur (`pg_trgm` + une RPC).
- [ ] **`config.toml` n'est pas aligné sur le projet distant** : un `supabase config
      push` désactiverait la confirmation par e-mail et la MFA, et remettrait la Site URL
      en local. À aligner (ou à ne jamais pousser) — `supabase config diff` montre l'écart.
- [ ] **Rien ne purge l'historique.** Versions, analyses, fils du chat et `analysis_jobs`
      s'accumulent. Les fils vivent depuis le 20/10/2026 dans le schéma `chat` du checkpointer ;
      seule existe la purge du fil d'une version supprimée ou d'un essai abandonné
      (trigger `private.purge_chat_thread`), il leur faut aussi une durée de conservation.
      Ce n'est plus relu en entier à chaque écran, et une purge par ancienneté est
      désormais une simple requête planifiée : reste à fixer la durée de conservation (la
      politique de confidentialité en annonce une). Le front charge encore toutes les
      versions avec leurs étiquettes (`useRoutineVersions`, commentaire `ponytail:`), à
      paginer si ça grossit.
- [ ] **Le cache produits est global** en multi-utilisateur — c'est le meilleur levier
      de coût (une recherche par produit pour tout le monde), mais la table d'alias devient
      partagée aussi : un mauvais rapprochement contaminerait tous les utilisateurs. À
      auditer ou versionner.
- [x] **Une vraie recherche web pour les fiches produits** (constaté le 01/12/2026) :
      l'outil `web_search` de la Responses API d'Azure, ou la search API de DeepSeek sur
      la route `openai` (`llm.py`). Le modèle ne répond plus de mémoire ; reste qu'aucune
      fiche n'est relue avant d'entrer dans le cache.
- [ ] `LANGFUSE_BASE_URL` est lu par le SDK, mais la doc Langfuse parle de
      `LANGFUSE_HOST`. Sans conséquence aujourd'hui, à renommer avant tout passage sur une
      instance auto-hébergée.

- [x] **`make e2e` et `make test-db` bloqués par la migration d'une autre branche**
      (réglé le 03/12/2026) : la base locale est partagée entre les worktrees, et
      `supabase migration up` refuse de tourner dès qu'elle contient une migration absente
      de la branche (`MigrationMissingLocalError`), même sans rien à appliquer. Les deux
      passent par `make db-local`, qui ne lance `migration up` que si une migration de la
      branche manque et nomme celles d'une autre branche, laissées en place. Reste refusé :
      une migration à appliquer *et* une d'une autre branche ; `supabase db reset` remet
      alors la base sur la branche. Une base par worktree a été écartée : une pile Supabase
      complète de plus par branche, ports à décaler.

## Écarté, et pourquoi

- **Le store en 2026** : coût de conformité intégral avant le premier utilisateur, délai de
  review entre chaque idée, découverte nulle pour une app inconnue.
- **Ionic / Capacitor** : le wrapper web est de toute façon rejeté par Apple, et la route
  native se fera en React Native.
- **La publicité payante** : voir lot 3.
- **Une API météo** pour le climat : le modèle déduit climat et ensoleillement de la ville
  saisie. Une dépendance, une clé et un point de panne pour une information déjà obtenue.
- **Les photos de peau** : ça fait basculer d'un cran (stockage d'images de santé,
  modération, exigences de sécurité). À décider consciemment, pas par glissement.
