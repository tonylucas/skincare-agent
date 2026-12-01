# Garde-fous de l'analyse

Ce que fait l'application quand une analyse, ou une question du chat, ne peut pas ou ne
doit pas aboutir normalement : qui l'arrête, ce que la personne voit, ce que devient son
crédit. Ce document décrit le comportement en place et les décisions ; le travail restant
vit dans Notion (base « Tâches », cartes `[Guardrails]`), cité ici par son identifiant.
État vérifié sur `main` le 16/11/2026.

## Principe : le contrôle le moins cher d'abord

Chaque cas est arrêté au premier niveau capable de le détecter :

1. **Le front** détecte ce qui se voit dans la saisie (routine vide, champ vide, rien n'a
   changé) et **n'appelle pas l'agent pour rien** : pas de crédit, pas d'appel au modèle,
   réponse instantanée.
2. **Le serveur**, avant de débiter le quota, **refait les contrôles qui engagent le coût
   ou la loi** (vide, longueur, âge). Un contrôle du front améliore l'expérience, il ne
   protège rien : il se contourne.
3. **Le modèle**, pendant l'appel qu'il fait déjà : la recherche produit classe chaque
   produit (`category`), l'analyse refuse ce qui n'est pas de son ressort, sans appel de
   plus.
4. **Le service** : les pannes, reconnues et traduites en message clair.

## Décisions

- **Crédit rendu pour toute panne de notre côté**, **pas rendu** quand le filtre de
  contenu refuse la saisie. Un cas arrêté par le front ou le serveur ne consomme rien :
  le contrôle a lieu avant le quota.
- **Signe potentiellement médical : aucune note, refus poli** qui invite à consulter, et
  **crédit rendu** (16/11/2026) : la personne n'a rien fait de mal. Une note sur 10 à côté
  d'un grain de beauté qui change serait une réponse fausse.
- **Pas de pré-filtre par mots-clés** pour le signe médical : il éviterait un appel au
  modèle au prix de faux positifs (« douleur » pour un simple picotement). À revoir si le
  volume le justifie.
- **Réservé aux 18 ans et plus : blocage strict** (17/10/2026). Seule compte la
  date de naissance déclarée une fois, avec l'e-mail à la création du compte : elle ne se
  modifie plus (le support la corrige à la main) et reste déclarative. La majorité évite
  le consentement parental et la capacité à contracter ; refuser aussi les données de
  santé évite de les garder sous un consentement (art. 9 RGPD) donné par un mineur. Un âge
  formulé en lettres (« je suis en 4e ») n'est pas cherché.

## Les cas

Colonne « Crédit » : *aucun* = rien n'est consommé, *rendu*, *perdu*. Une ligne marquée
**À faire** n'a pas encore le comportement voulu ; la carte Notion porte le détail.

### 1. Avant tout appel au modèle

| Cas | Comportement | Détecté par | Crédit |
| --- | --- | --- | --- |
| Aucun produit actif (routine vide, ou tous désactivés) | Bouton désactivé ; le serveur refuse en 422 avant la tâche et le quota (`jobs._checked`) | Front + serveur | Aucun |
| Texte démesuré (symptômes, profil, nom de produit) | `max_length` sur chaque champ de l'API (texte 2000, note 500, nom 120 caractères), corps limité à 256 Ko | Serveur | Aucun |
| Même routine et mêmes symptômes que la dernière analyse | Le front ne propose pas de relancer : la dernière analyse est à jour | Front | Aucun |
| Onglet en retard sur une analyse faite ailleurs | 409 `stale_analysis` : « Une analyse plus récente a été faite entre-temps. » | Serveur | Aucun |
| Symptômes vides (« Analyser ma peau ») | La feuille « Ce que tu observes » s'ouvre d'abord ; le serveur refuse en 422 une analyse sans pastille ni texte, au lancement comme à la reprise | Front + serveur | Aucun |
| Essai identique à la routine de l'analyse de départ | « Comparer » désactivé ; le serveur refuse en 422 l'évaluation de la version déjà analysée, ou d'une semaine identique | Front + serveur | Aucun |
| Plus de 30 produits actifs dans la routine | Mes produits en garde 50 ; l'analyse en lit 30 au plus et refuse au-delà en 422 au lieu de tronquer en silence | Serveur | Aucun |
| Pas de date de naissance (ne devrait pas arriver : elle est demandée avec l'e-mail) | 422 sur `POST /analyses` et sa reprise ; le chat refuse de même (`RUN_ERROR` `birth_date_required`) | Serveur | Aucun |
| Moins de 18 ans d'après la date de naissance | 422 `under_18` sur les mêmes routes et le chat, avant tout job et tout quota ; écran plein sans action | Serveur | Aucun |
| Symptômes, profil ou préoccupations envoyés sans date d'adulte | `PUT /context` refuse en 422, rien n'est écrit. Une session sans compte enregistre sans date ; déclarer une date sous 18 ans efface ce qu'elle avait enregistré | Serveur | — |

Âge compté en anniversaires entiers au jour de Paris (`Account.refuse_under_18`) ; bornes
de la date validées par le schéma de `PUT /account/birth-date`.

### 2. Pendant la recherche produits

Chaque fiche produit porte une `category`. En place : `soin`, `ambigu`, `introuvable`.
À venir : `autre_cosmetique`, `medicament`, `hors_cosmetique`.

| Cas | Comportement | Détecté par | Crédit |
| --- | --- | --- | --- |
| Produit introuvable ou ambigu (« crème Nivea », « truc du matin ») | L'analyse se met **en pause** avant le diagnostic : la personne écrit le nom complet ou retire le produit (sur la même version), puis reprend ; elle peut se remettre en pause sur un nom encore flou. Deux reprises avec un nouveau nom au plus (trois recherches) : ensuite, l'analyse ne finit qu'en retirant les produits encore introuvables. Quitter l'écran en pause l'abandonne | Modèle (recherche) | Consommé au lancement, reprise gratuite, pas rendu à l'abandon |
| **Médicament** (isotrétinoïne, trétinoïne ou corticoïde sur ordonnance, antibiotique) | **À faire** : analysé comme un soin, contre la posture non médicale. Voulu : refus poli, « à voir avec ton médecin ou ton dermatologue » | Modèle (recherche) | À trancher |
| Cosmétique hors skincare (shampoing, maquillage, protection solaire corps) | Traité comme un soin, ce qui convient : un shampoing peut expliquer des boutons sur le front. Le signaler comme tel est à faire | Modèle (recherche) | Consommé |
| Pas un cosmétique (café, objet, aliment) | **À faire** : traité comme un soin. Voulu : ignoré dans l'analyse, signalé | Modèle (recherche) | Consommé |
| Fiche erronée dans le cache partagé | **À faire** : contamine en silence tous les comptes qui saisissent ce nom | Utilisateur | — |

### 3. Contenu

| Cas | Comportement | Détecté par | Crédit |
| --- | --- | --- | --- |
| Contenu inapproprié (insultes, sexuel, haineux) | Erreur `content_filter` ou `cyber_policy` reconnue : « Ta saisie a été refusée par le filtre de contenu. Reformule-la. » ; chat : « Cette question ne peut pas être traitée. Reformule-la. » | Service (filtre Azure) | **Perdu** (analyse) / **Rendu** (chat) |
| **Signe potentiellement médical** (grain de beauté qui change, saignement, douleur, lésion, infection, aggravation rapide) | Aucune note : le diagnostic remplit `medical_sign` (« Tu décris… », sans nommer de maladie), la recommandation n'est pas demandée, rien n'est enregistré comme analyse. La tâche échoue avec `refusal = 'medical_sign'` et cette phrase ; écran « Ça, c'est à montrer à un médecin » (V2-Refus-medical), « ne t'a pas été décomptée » seulement si le crédit est rendu | Modèle (analyse) | **Rendu** |
| Produits proposés par le chat (« propose-moi d'autres nettoyants ») | 2 ou 3 cosmétiques en vente libre, jamais un médicament ni un produit sur ordonnance, aucun présenté comme un traitement, compatibles avec les actifs de la routine, pas de marque mise en avant sans raison tirée de la routine. D'abord ses produits de « Mes produits » hors de la routine, Internet ensuite. Un nom n'est proposé (carte avec « Ajouter ») que si c'est un de ces produits ou si sa fiche a été trouvée pendant la même question, par l'outil `propose_products` qui écarte tout autre nom ; 3 fiches lues au plus par question | Prompt `analysis-chat` + code | Une question |
| Hors sujet (« mon chat a des plaques », une demande de code) | Aucune note : le diagnostic coche `off_topic`, la recommandation n'est pas demandée, rien n'est enregistré comme analyse. La tâche échoue avec `refusal = 'off_topic'` ; écran « Je ne peux analyser que ta peau », qui ouvre « Modifier mes symptômes ». Une description de peau mêlée d'autre chose reste analysée | Modèle (diagnostic) | **Perdu** : la demande vient de la personne, la rendre laisserait le modèle gratuit |
| Tentative d'injection de prompt | Saisie encadrée par `<<< >>>` et consigne de rester dans le sujet. Une injection seule est refusée comme le hors sujet ; mêlée à une vraie description de peau, l'analyse se fait et ignore la consigne | Modèle (diagnostic) | **Perdu** |

Le filtre de contenu est celui d'Azure AI Foundry, le fournisseur de production. Sur la
route `LLM_PROVIDER=openai`, ce garde-fou dépend du fournisseur choisi.

### 4. Service

| Cas | Comportement | Détecté par | Crédit |
| --- | --- | --- | --- |
| Quota du compte ou quota global atteint | Messages distincts | Serveur | Aucun |
| Service suspendu (`SKINCARE_PAUSED`) | 503, message dédié | Serveur | Aucun |
| Limite de débit (429) | « Service saturé, réessaie dans une minute » (réessayer plus longtemps avant d'abandonner) | Service | **Rendu** |
| Timeout, fournisseur indisponible | Délai de 120 s par appel ; timeout, connexion perdue ou erreur 5xx : « Service indisponible » | Service | **Rendu** |
| Sortie structurée non conforme | Une nouvelle tentative de l'appel, puis « L’analyse a échoué » | Service | **Rendu** |
| Refus du modèle (champ `refusal`) | Traité comme une panne : « Service indisponible ». Deviendra un refus poli quand c'est un refus de contenu | Service | **Rendu** |
| Supabase indisponible au moment d'enregistrer | **À faire** : l'analyse payée est perdue (tâche `failed`). Seule la clôture d'une analyse déjà enregistrée est retentée | Service | Rendu si la clôture passe |
| Double clic sur « Lancer l'analyse », deux onglets | Le front ignore le second tap ; la base refuse une deuxième tâche en cours (index unique, 409, le front ouvre celle qui tourne) | Front + base | Aucun |
| Redémarrage de l'API pendant une analyse | Tâche close au démarrage, ou au lancement suivant (« L’analyse a été interrompue ») ; le front la compte comme échouée après 30 min | Serveur + front | **Rendu** |
| Langfuse indisponible | Sans effet : la trace n'est jamais une dépendance | — | — |

## Le crédit rendu

`consume_quota` note sur la tâche en cours d'où vient l'unité (`quota_source` : quota du
jour ou crédit) ; `refund_quota(job)`, réservée au serveur, la rend là, une seule fois par
tâche et seulement à une tâche `failed`. Le compteur global n'est pas rendu : il
borne la facture, et l'appel au modèle a pu être payé.

D'où un plafond de **3 remboursements par compte et par jour** (`refunded_at`) : un refus
du modèle ou une sortie deux fois invalide peuvent venir de la saisie, et sans plafond un
seul compte épuiserait le plafond global en boucle.

Le chat suit la même règle : une réponse qui n'aboutit pas (panne : « La réponse
a échoué. Réessaie dans un instant. » ; refus du fournisseur ; bouton stop) ne laisse rien
dans le fil et son message est rendu, 3 fois par compte et par jour aussi
(`refund_chat_message`). Le chat signale ses refus et ses pannes par un événement
`RUN_ERROR` (un code et son texte français), jamais par un statut HTTP.

## Vérifier les garde-fous du modèle

Les règles déterministes (quota, remboursement, âge, contrôles d'entrée) se testent dans
pytest et pgTAP, sans réseau. Celles qui dépendent du modèle se vérifient par un appel
réel : les datasets Langfuse (`make eval`, `make eval-chat`) mesurent la qualité et
rejouent des cas fixes ; une suite promptfoo simulera les attaques (injection,
jailbreak, hors sujet, santé), et chaque attaque qui passe devient un cas fixe.
