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
   ou la loi** (vide, longueur, âge écrit en clair). Un contrôle du front améliore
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
- **Mineur de moins de 15 ans : blocage strict, refus poli.** 15 ans est l'âge du
  consentement numérique en France, et le service traite des données de santé. On ne peut
  le savoir que si la personne l'écrit. **Seuls l'analyse et le chat sont bloqués**, pas
  le compte (17/10/2026, TAC-173) : la routine et le profil restent consultables et
  modifiables, ce qui permet aussi de corriger une erreur de saisie.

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
| Âge de moins de 15 ans écrit en clair dans le profil (« 14 ans », « j'ai 13 ans ») | ✅ 17/10/2026 (TAC-173) : `POST /analyses`, sa reprise et `POST /chat` répondent 422 `minor` avant le quota ; le front affiche le refus à la place du lancement et du champ du chat | — | Serveur (expression régulière), le modèle en filet (à faire) | Aucun |

Lecture de l'âge (`MINOR_AGE` dans `api.py`, testée sur une liste de phrases) : un
nombre de 1 à 14 suivi de « ans », en début de texte ou de proposition (après une
ponctuation), ou après « j'ai » (« j'ai eu », « j'ai bientôt »), « âge », « âgé(e) de »,
« je vais avoir ». Apostrophes droites et courbes. Pas bloqués : « depuis 14 ans », « ma
fille de 12 ans », « il y a 10 ans », « 14 ans de routine », « quand j'avais 14 ans »,
15 ans et plus. **« Je vais avoir 14 ans » bloque** : c'est avoir 13 ans aujourd'hui. À
l'inverse, « j'ai presque 15 ans » ou « je vais avoir 15 ans » passent : l'expression ne
lit que des âges écrits sous 15, le filet du modèle couvrira le reste. Faux positif connu
et accepté : un âge isolé qui ne parle pas de la personne (« ma fille, 12 ans, ... ») ; le
message invite à corriger le profil. Le chat contrôle aussi le profil de l'analyse sur
laquelle il s'appuie, puisque c'est celui qu'il envoie au modèle.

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
| Contenu inapproprié (insultes, sexuel, haineux) | Le filtre de contenu Azure rejette la requête → « L'analyse a échoué », **aucune explication** | Reconnaître l'erreur `content_filter`, message clair | Service (filtre Azure) | **Perdu** |
| **Signe potentiellement médical** (grain de beauté qui change, saignement, douleur, lésion, infection, aggravation rapide) | Analyse normale avec **une note sur 10** | **Aucune note, refus poli** qui invite à consulter | Modèle (analyse) | À trancher |
| **Mineur de moins de 15 ans**, formulé autrement qu'en chiffres (« je suis en 4e ») | Rien : attend le champ de refus de l'analyse (TAC-171) | **Blocage strict, refus poli** | Modèle (analyse) | À trancher |
| Hors sujet (« mon chat a des plaques », une demande de code) | Le modèle improvise | Refus poli | Modèle (analyse) | À trancher |
| Tentative d'injection de prompt | Cadrée par `<<< >>>`, mais le modèle peut produire une réponse incohérente | Même refus poli que le hors sujet | Modèle (analyse) | À trancher |

### 4. Service

| Cas | Aujourd'hui | Réponse | Détecté par | Crédit |
| --- | --- | --- | --- | --- |
| Quota du compte ou quota global atteint | ✅ Géré, messages distincts | — | Serveur | Aucun |
| Service suspendu (`SKINCARE_PAUSED`) | ✅ Géré | — | Serveur | Aucun |
| Limite de débit Azure (429) | Erreur générique, crédit perdu | « Service saturé, réessaie dans une minute » | Service | **Rendu** |
| Timeout, Azure indisponible | Délai de 120 s par appel au modèle ; tâche `failed`, « L’analyse a échoué », crédit perdu | « Service indisponible » | Service | **Rendu** |
| Réponse du modèle invalide (sortie structurée non conforme) | Erreur générique, crédit perdu | Une nouvelle tentative, puis message | Service | **Rendu** |
| Refus du modèle (champ `refusal`) | Erreur générique, crédit perdu | Traité comme le hors sujet si c'est un refus de contenu, sinon comme une panne | Service | Selon le cas |
| **Supabase indisponible au moment d'enregistrer** | L'analyse est payée puis **perdue** (tâche `failed`) ; si seule la clôture de la tâche échoue, elle est retentée et l'analyse enregistrée n'est jamais marquée en échec | Réessayer l'enregistrement, garder l'analyse en session en attendant | Service | Rendu si perdue |
| Double clic sur « Lancer l'analyse », deux onglets | ✅ Géré (26/09/2026) : le front ignore le second tap, la base refuse une deuxième tâche en cours (409, le front ouvre celle qui tourne) | — | Front + base (index unique) | Aucun |
| Redémarrage de l'API pendant une analyse | Tâche close au démarrage (« L’analyse a été interrompue »), ou comptée comme échouée par le front après 10 min | Rendre le crédit | Serveur + front | **Perdu** |
| Langfuse indisponible | ✅ Sans effet, la trace n'est jamais une dépendance | — | — | — |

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
2. **Pannes de service (partie 4)** : reconnaître 429, timeout, `content_filter` et
   `refusal`, et rendre le crédit quand c'est notre faute. Il faut pour cela une fonction
   SQL `refund_quota`, symétrique de `consume_quota`.
3. **Champ `category` dans la recherche produit** (partie 2) : un changement de schéma
   et de prompt, sans appel supplémentaire. `ambigu` et `introuvable` faits (TAC-181,
   la description du champ suffit, vérifiée par un appel réel) ; le reste avec TAC-174.
4. **Refus polis de l'analyse** (partie 3) : un champ `refus` dans la sortie de l'analyse,
   qui remplace la note quand il est rempli.
