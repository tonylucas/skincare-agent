# Base de données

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

## Quotas et crédits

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

## Configuration du projet

Les réglages d'authentification (SMTP, Site URL, modèles d'e-mail) se font dans le
dashboard. **Ne pas lancer `supabase config push`** : `config.toml` contient les valeurs
par défaut de `supabase init`, prévues pour le développement local, et les pousser
désactiverait la confirmation par e-mail et remettrait la Site URL sur `127.0.0.1:3000`.
`supabase config diff` montre l'écart.

Les modèles d'e-mail sont versionnés dans `supabase/templates/`, à coller dans
Authentication → Emails → Templates, avec leur sujet (copié de `config.toml`, section
`[auth.email.template.*]`, qui les branche aussi sur la base locale) :

- `email-change.html` → Change email address. C'est celui que reçoit une session sans
  compte qui ajoute son e-mail (`join`, `link-account`), c'est-à-dire chaque création de
  compte de l'app (vérifié sur la base locale, Mailpit).
- `confirmation.html` → Confirm signup.

Leur lien n'est pas `{{ .ConfirmationURL }}`, qui rendrait des jetons de session dans
l'adresse, mais `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=…` : la
page `/auth/confirm` du front fait valider ce jeton à usage unique par `verifyOtp`, sur
un bouton. Le front n'accepte plus aucune session passée dans l'adresse
(`detectSessionInUrl: false`). D'où deux réglages du projet distant : la *Site URL* doit
être l'adresse du front web, et le SMTP doit être personnalisé (le SMTP par défaut du
plan gratuit ne permet plus de modifier les modèles).

Chaque modèle parle la langue du compte (`{{ .Data.language }}`, écrite par l'app dans
`user_metadata`) : une branche par langue, le français dans le `else`, qui sert aussi aux
comptes sans langue. Une langue ajoutée à l'app ajoute sa branche aux deux modèles et aux
deux sujets.

La base locale (Docker) est décrite dans [DEVELOPPEMENT.md](DEVELOPPEMENT.md).
