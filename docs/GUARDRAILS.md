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
   plus. Les refus de contenu (signe médical, mineur, hors sujet) sortent de l'analyse
   elle-même.
4. **Le service** : les pannes, reconnues et traduites en message clair.

## Décisions prises

- **Crédit rendu pour toute panne de notre côté** (partie 4). **Pas rendu** quand l'entrée
  est refusée par le filtre de contenu. Les cas bloqués par le front ou par le serveur ne
  consomment rien : le contrôle a lieu avant le quota.
- **Signe potentiellement médical : aucune note, refus poli** qui invite à consulter. Une
  note sur 10 à côté d'un grain de beauté qui change serait une réponse fausse.
- **Réservé aux 18 ans et plus : blocage strict, refus poli** (17/10/2026, TAC-173, « au
  plus simple et au plus sûr pour nous »). Remplace le seuil de 15 ans (l'âge du
  consentement numérique en France) retenu le matin même : la majorité évite les
  questions de consentement parental et de capacité à contracter, pour un service qui
  traite des données de santé. **La date de naissance est demandée une fois**, avec
  l'e-mail à la création du compte (dans l'écran Compte pour un compte plus ancien),
  **et ne se modifie plus** : la base refuse un second changement, seul le support la corrige à la
  main. Elle est gardée même sous 18 ans, pour qu'un refus ne se contourne pas en
  ressaisissant une autre date. Elle reste **déclarative** : rien ne la vérifie.
  L'expression régulière sur le profil n'est plus qu'un **filet** (un profil se
  réécrit) ; le filet du modèle (« je suis en 4e ») attend toujours TAC-171. **L'analyse,
  le chat et les données de santé** (symptômes, profil, préoccupations, `PUT /context`)
  **sont bloqués**, pas le compte : la routine et les produits restent utilisables. Sans
  ce dernier blocage, le service garderait des données de santé sous un consentement
  (art. 9 RGPD) donné par une personne qu'il sait mineure.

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
| Pas de date de naissance (compte ouvert avant le 17/10/2026) | ✅ 17/10/2026 (TAC-173) : 422 `birth_date_required` sur `POST /analyses`, sa reprise et `POST /chat` ; le front renvoie vers l'écran Compte, seul endroit où la saisir après l'inscription | — | Serveur | Aucun |
| Moins de 18 ans d'après la date de naissance | ✅ 17/10/2026 (TAC-173) : 422 `minor` sur les mêmes routes, avant tout job et tout quota ; le front remplace alors toute l'app par un écran plein « Réservé aux 18 ans et plus », sans aucune action (simple affichage : le serveur reste la frontière) | — | Serveur (date de naissance) | Aucun |
| Symptômes, profil ou préoccupations envoyés sans date de naissance d'adulte | ✅ 17/10/2026 (TAC-173) : `PUT /context` refuse en 422 `birth_date_required` ou `minor`, rien n'est écrit ; vider ces champs reste possible. Une session sans compte et sans date enregistre : elle donne sa date avec l'e-mail en créant le compte, et une date sous 18 ans efface alors ce qu'elle avait enregistré (`set_birth_date`) ; `take_over` ne reprend le profil d'une session que pour un compte majeur | — | Serveur | — |
| Âge de moins de 18 ans écrit en clair dans le profil (« 16 ans », « j'ai 17 ans ») d'un compte déclaré majeur | ✅ 17/10/2026 (TAC-173) : même refus `minor`, après le contrôle de la date | — | Serveur (expression régulière), le modèle en filet (à faire) | Aucun |

Âge (`Account.refuse_minor`, `account.py`) : la date de naissance d'abord, comptée en
anniversaires entiers au jour de Paris ; née un 29 février, une personne a 18 ans le
1er mars des années non bissextiles. PUT `/account/birth-date` l'enregistre une fois
(409 ensuite, même quand deux enregistrements se croisent et que le déclencheur
tranche ; 422 avant 1900, ou à partir d'aujourd'hui : la contrainte de la table compte
le jour en UTC, en retard sur Paris après minuit).

Lecture de l'âge dans le profil (`MINOR_AGE`, testée sur une liste de phrases) : un
nombre de 1 à 17 suivi de « ans » après « j'ai » (« j'ai eu »), « âge : » ou « âgé(e)
de », ou seul en début de ligne et suivi d'une fin de proposition (« 16 ans, peau
mixte »). Apostrophes droites et courbes. **« Je vais avoir », « j'ai bientôt » et « j'ai
presque » bloquent jusqu'à 18** : c'est avoir 17 ans ou moins aujourd'hui. Pas bloqués :
les durées et l'âge d'un autre (« depuis 14 ans », « depuis l'âge de 12 ans », « ma fille
de 12 ans », « il y a 10 ans », « 14 ans de routine », « quand j'avais 14 ans »,
« Rosacée : 5 ans », « acné (2 ans) », « depuis 2-3 ans », « j'ai bientôt 15 ans de
routine »), 18 ans et plus. Un âge seul
au milieu d'une ligne (« Fille, 14 ans. ») n'est **pas** lu : la même forme est le plus
souvent une durée, et bloquer un adulte à tort coûte plus qu'attendre le filet du modèle.
Le chat ne contrôle que le profil actuel, pas celui gardé avec l'analyse : corriger son
profil rouvre le chat, et une analyse ne peut plus enregistrer un profil refusé.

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
| Contenu inapproprié (insultes, sexuel, haineux) | ✅ Erreur `content_filter` (ou `cyber_policy`) reconnue : « Ta saisie a été refusée par le filtre de contenu. Reformule-la. » (TAC-172) | — | Service (filtre Azure) | **Perdu** |
| **Signe potentiellement médical** (grain de beauté qui change, saignement, douleur, lésion, infection, aggravation rapide) | Analyse normale avec **une note sur 10** | **Aucune note, refus poli** qui invite à consulter | Modèle (analyse) | À trancher |
| **Mineur de moins de 18 ans** déclaré majeur, l'âge formulé autrement qu'en chiffres (« je suis en 4e ») | Rien : attend le champ de refus de l'analyse (TAC-171) | **Blocage strict, refus poli** | Modèle (analyse) | À trancher |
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

« Rendu » vaut pour l'analyse seulement, 3 fois par compte et par jour au plus. Le chat
garde « La réponse a échoué » pour toute panne, et le message n'est pas rendu.

## Questions ouvertes

- **Crédit des refus polis** (médicament, signe médical, mineur, hors sujet, injection) :
  ni une panne de notre côté, ni un contenu inapproprié. Proposition : rendu pour le
  médicament et le signe médical (la personne n'a rien fait de mal, elle a besoin d'un
  médecin, pas d'une facture), perdu pour le hors sujet et l'injection, sans objet pour le
  mineur (il ne pourra de toute façon pas utiliser le service).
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
   un seul compte épuiserait le plafond global en boucle. Le chat n'est pas couvert :
   ses pannes donnent toujours « La réponse a échoué » et le message est perdu.
3. **Champ `category` dans la recherche produit** (partie 2) : un changement de schéma
   et de prompt, sans appel supplémentaire. `ambigu` et `introuvable` faits (TAC-181,
   la description du champ suffit, vérifiée par un appel réel) ; le reste avec TAC-174.
4. **Refus polis de l'analyse** (partie 3) : un champ `refus` dans la sortie de l'analyse,
   qui remplace la note quand il est rempli.
