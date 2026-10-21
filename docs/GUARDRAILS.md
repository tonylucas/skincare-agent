# Garde-fous de l'analyse

Tous les cas où une analyse ne peut pas, ou ne doit pas, aboutir normalement. Écrit le
24/09/2026, à compléter au fil des cas rencontrés. Suivi d'avancement dans
[ROADMAP.md](ROADMAP.md).

## Principe : le contrôle le moins cher d'abord

Chaque cas est arrêté au premier niveau capable de le détecter :

1. **Le front** détecte ce qui se voit dans la saisie (routine vide, champ vide, texte
   trop long, rien n'a changé) et **n'appelle pas l'agent pour rien** : pas de crédit
   consommé, pas d'appel au modèle, réponse instantanée.
2. **Le serveur**, avant de débiter le quota, **refait les contrôles qui engagent le coût
   ou la loi** (vide, longueur, âge). Un contrôle du front améliore
   l'expérience, il ne protège rien : il se contourne. Front (Expo) et serveur (l'API)
   sont séparés : c'est à l'API de refaire ces contrôles.
3. **Le modèle**, pendant l'appel qu'il fait déjà : la recherche produit interroge le
   modèle pour chaque produit, un champ `categorie` suffit à classer chacun sans appel de
   plus. Les refus de contenu (signe médical, hors sujet) sortent de l'analyse
   elle-même.
4. **Le service** : les pannes, reconnues et traduites en message clair.

## Décisions prises

- **Crédit rendu pour toute panne de notre côté** (partie 4). **Pas rendu** quand l'entrée
  est refusée par le filtre de contenu. Les cas bloqués par le front ou par le serveur ne
  consomment rien : le contrôle a lieu avant le quota.
- **Signe potentiellement médical : aucune note, refus poli** qui invite à consulter. Une
  note sur 10 à côté d'un grain de beauté qui change serait une réponse fausse.
- **Réservé aux 18 ans et plus : blocage strict** (17/10/2026, TAC-173). Seule compte la
  date de naissance déclarée une fois, avec l'e-mail à la création du compte : elle ne se
  modifie plus (le support la corrige à la main) et reste déclarative. La majorité évite
  le consentement parental et la capacité à contracter ; refuser aussi les données de
  santé évite de les garder sous un consentement (art. 9 RGPD) donné par un mineur.

## Les cas

Colonne « Détecté par » : le premier niveau capable de l'arrêter. Colonne « Crédit » :
*aucun* = rien n'est consommé, *rendu*, *perdu*.

### 1. Avant tout appel au modèle

| Cas | Aujourd'hui | Réponse | Détecté par | Crédit |
| --- | --- | --- | --- | --- |
| Aucun produit actif (routine vide, ou tous désactivés) | Renvoie « Aucun produit » mais **le crédit est déjà débité** | Bouton désactivé, « ajoute au moins un produit » | Front + serveur | Aucun |
| Symptômes vides (« Analyser ma peau ») | Le modèle reçoit un bloc vide et comble le vide | Bloquer : la feuille « Ce que tu observes » s'ouvre pour le décrire d'abord | Front + serveur | Aucun |
| « Évaluer cette routine » sur une routine identique à celle de l'analyse de départ | Juge la routine fautive comme si elle était neuve : incohérent | « Modifie d'abord ta routine » | Front + serveur | Aucun |
| Plus de 40 produits | Tronqué en silence, sans dire lesquels | Prévenir à la saisie, refuser au-delà | Front + serveur | Aucun |
| Texte démesuré (symptômes, profil, nom de produit) | **Aucune limite de longueur** : coût et débit explosent | `max_chars` sur chaque champ, rejet au-delà côté serveur | Front + serveur | Aucun |
| Même routine et mêmes symptômes que la dernière analyse | Relance payante pour un résultat quasi identique | Proposer de revoir l'analyse existante | Front | Aucun |
| Pas de date de naissance (ne devrait pas arriver : elle est demandée avec l'e-mail) | ✅ 17/10/2026 (TAC-173) : 422 sur `POST /analyses` et sa reprise ; le chat refuse de même (`RUN_ERROR` `birth_date_required` / `under_18`, 20/10/2026, TAC-188) | — | Serveur | Aucun |
| Moins de 18 ans d'après la date de naissance | ✅ 17/10/2026 (TAC-173) : 422 sur les mêmes routes, avant tout job et tout quota ; le front affiche un écran plein sans action | — | Serveur | Aucun |
| Symptômes, profil ou préoccupations envoyés sans date de naissance d'adulte | ✅ 17/10/2026 (TAC-173) : `PUT /context` refuse en 422, rien n'est écrit. Une session sans compte enregistre sans date ; déclarer une date sous 18 ans efface ce qu'elle avait enregistré | — | Serveur | — |

Âge compté en anniversaires entiers au jour de Paris (`Account.refuse_under_18`) ; bornes
de la date validées par le schéma de `PUT /account/birth-date`.


### 2. Pendant la recherche produits

Classés par le champ `category` de la fiche produit : `soin`, `autre_cosmetique`,
`medicament`, `hors_cosmetique`, `introuvable`, `ambigu`. En place depuis le 17/10/2026 :
`soin`, `ambigu` et `introuvable` (TAC-181) ; les autres viennent avec TAC-174.

| Cas | Aujourd'hui | Réponse | Détecté par | Crédit |
| --- | --- | --- | --- | --- |
| Produit introuvable ou ambigu (« crème Nivea », « truc du matin ») | ✅ L'analyse se met **en pause** avant le diagnostic : la personne écrit le nom complet ou retire le produit (sur la même version), puis reprend ; elle peut se remettre en pause sur un nom encore flou. Quitter l'écran en pause l'abandonne (TAC-181) | — | Modèle (recherche) | Consommé au lancement, reprise gratuite, pas rendu à l'abandon |
| Pas de la skincare mais cosmétique (shampoing, maquillage, protection solaire corps) | Traité comme un soin | **Le garder** : un shampoing peut expliquer des boutons sur le front | Modèle (recherche) | Consommé |
| Pas un cosmétique du tout (café, objet, aliment) | Traité comme un soin | Ignoré dans l'analyse, signalé | Modèle (recherche) | Consommé |
| **Médicament** (isotrétinoïne, trétinoïne ou corticoïde sur ordonnance, antibiotique) | Traité comme un soin, **alors que la posture interdit de parler de médicaments** | Refus poli : « à voir avec ton médecin ou ton dermatologue » | Modèle (recherche) | À trancher |
| Fiche erronée dans le cache partagé | Contamine silencieusement tous les comptes | Bouton « cette fiche est fausse », audit des alias (voir la dette dans la ROADMAP) | Utilisateur | — |

### 3. Contenu

| Cas | Aujourd'hui | Réponse | Détecté par | Crédit |
| --- | --- | --- | --- | --- |
| Contenu inapproprié (insultes, sexuel, haineux) | ✅ Erreur `content_filter` (ou `cyber_policy`) reconnue : « Ta saisie a été refusée par le filtre de contenu. Reformule-la. » (TAC-172) ; chat : « Cette question ne peut pas être traitée. Reformule-la. », message rendu (3/jour, TAC-188) | — | Service (filtre Azure) | **Perdu** (analyse) / **Rendu** (chat, 3 par jour) |
| **Signe potentiellement médical** (grain de beauté qui change, saignement, douleur, lésion, infection, aggravation rapide) | Analyse normale avec **une note sur 10** | **Aucune note, refus poli** qui invite à consulter | Modèle (analyse) | À trancher |
| **Produits proposés par le chat** (« propose-moi d'autres nettoyants ») | ✅ 18/10/2026 (TAC-186) : 2 ou 3 cosmétiques en vente libre, jamais un médicament ni un produit sur ordonnance, aucun présenté comme un traitement, compatibles avec les actifs de la routine, pas de marque mise en avant sans raison tirée de la routine. D'abord ses produits de « Mes produits » hors de la routine s'ils conviennent (19/10/2026), Internet ensuite. Un nom n'est proposé (carte avec « Ajouter ») que si c'est un de ces produits ou si sa fiche a été trouvée pendant la même question : jamais de produit inventé. Depuis le 20/10/2026 (TAC-188), les produits passent par l'outil `propose_products`, qui écarte tout autre nom ; 3 fiches lues au plus par question | — | Prompt `analysis-chat` + code (`chat.verified`, outil `propose_products`) | Une question |
| Hors sujet (« mon chat a des plaques », une demande de code) | Le modèle improvise | Refus poli | Modèle (analyse) | À trancher |
| Tentative d'injection de prompt | Cadrée par `<<< >>>`, mais le modèle peut produire une réponse incohérente | Même refus poli que le hors sujet | Modèle (analyse) | À trancher |

### 4. Service

| Cas | Aujourd'hui | Réponse | Détecté par | Crédit |
| --- | --- | --- | --- | --- |
| Quota du compte ou quota global atteint | ✅ Géré, messages distincts | — | Serveur | Aucun |
| Service suspendu (`SKINCARE_PAUSED`) | ✅ Géré | — | Serveur | Aucun |
| Limite de débit Azure (429) | ✅ « Service saturé, réessaie dans une minute » (TAC-172) | — | Service | **Rendu** |
| Timeout, Azure indisponible | ✅ Délai de 120 s par appel ; timeout, connexion perdue ou erreur 5xx : « Service indisponible » (TAC-172) | — | Service | **Rendu** |
| Réponse du modèle invalide (sortie structurée non conforme) | ✅ Une nouvelle tentative de l'appel, puis « L’analyse a échoué » (TAC-172) | — | Service | **Rendu** |
| Refus du modèle (champ `refusal`) | Traité comme une panne : « Service indisponible », crédit rendu (TAC-172) | Traité comme le hors sujet si c'est un refus de contenu (TAC-171), sinon comme une panne | Service | Selon le cas |
| **Supabase indisponible au moment d'enregistrer** | L'analyse est payée puis **perdue** (tâche `failed`) ; si seule la clôture de la tâche échoue, elle est retentée et l'analyse enregistrée n'est jamais marquée en échec | Réessayer l'enregistrement, garder l'analyse en session en attendant | Service | Rendu si perdue |
| Double clic sur « Lancer l'analyse », deux onglets | ✅ Géré (26/09/2026) : le front ignore le second tap, la base refuse une deuxième tâche en cours (409, le front ouvre celle qui tourne) | — | Front + base (index unique) | Aucun |
| Redémarrage de l'API pendant une analyse | ✅ Tâche close au démarrage, ou par le contrôle d'âge au lancement suivant (« L’analyse a été interrompue »), crédit rendu (TAC-172) ; le front la compte comme échouée après 30 min (10 min avant TAC-172 : une première analyse de 40 produits peut dépasser 10 min) | — | Serveur + front | **Rendu** |
| Langfuse indisponible | ✅ Sans effet, la trace n'est jamais une dépendance | — | — | — |

« Rendu » vaut pour l'analyse, 3 fois par compte et par jour au plus. Depuis le 20/10/2026
(TAC-188), une réponse du chat qui n'aboutit pas (panne : « La réponse a échoué. Réessaie
dans un instant. » ; refus du fournisseur : « Cette question ne peut pas être traitée.
Reformule-la. » ; bouton stop) ne laisse rien dans le fil et son message est rendu,
3 fois par compte et par jour aussi (`refund_chat_message`) : un refus peut venir de la
saisie, et un stop juste avant la fin rendrait sinon chaque réponse gratuite. Le chat
signale ses refus et ses pannes par un événement `RUN_ERROR` (message en français et
code), jamais par un statut HTTP.

## Questions ouvertes

- **Crédit des refus polis** (médicament, signe médical, hors sujet, injection) :
  ni une panne de notre côté, ni un contenu inapproprié. Proposition : rendu pour le
  médicament et le signe médical (la personne n'a rien fait de mal, elle a besoin d'un
  médecin, pas d'une facture), perdu pour le hors sujet et l'injection.
- **Un refus poli coûte un appel** quand il sort du modèle. Pour le signe médical, un
  pré-filtre par mots-clés côté serveur éviterait l'appel, au prix de faux positifs
  (« douleur » peut désigner un simple picotement). Pas de pré-filtre tant que le volume ne
  le justifie pas.

## Ordre de mise en œuvre suggéré

1. **Contrôles front + serveur de la partie 1** : gratuits, immédiats, et ils corrigent le
   crédit débité pour une routine vide.
2. **Pannes de service (partie 4)** : fait le 17/10/2026 (TAC-172). `jobs.run` reconnaît
   429, timeout et indisponibilité, sortie invalide (une nouvelle tentative), `refusal` et
   `content_filter`. `consume_quota` note sur la tâche en cours d'où vient l'unité
   (`quota_source` : quota du jour ou crédit) ; `refund_quota(job)`, réservée au serveur,
   la rend là, une seule fois par tâche et seulement à une tâche `failed`. Le compteur
   global n'est pas rendu : il borne la facture, et l'appel au modèle a pu être payé.
   D'où un plafond de 3 remboursements par compte et par jour (`refunded_at`) : un refus
   du modèle ou une sortie deux fois invalide peuvent venir de la saisie, et sans plafond
   un seul compte épuiserait le plafond global en boucle. Le chat est couvert depuis le
   20/10/2026 (TAC-188) : le fil est rembobiné et le message rendu, même plafond.
3. **Champ `category` dans la recherche produit** (partie 2) : un changement de schéma
   et de prompt, sans appel supplémentaire. `ambigu` et `introuvable` faits (TAC-181,
   la description du champ suffit, vérifiée par un appel réel) ; le reste avec TAC-174.
4. **Refus polis de l'analyse** (partie 3) : un champ `refus` dans la sortie de l'analyse,
   qui remplace la note quand il est rempli.
