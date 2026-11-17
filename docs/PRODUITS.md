# Une fiche par produit

Plan et règles de la résolution des noms de produits : comment un nom saisi retrouve la
fiche déjà connue, sans appel au modèle, et sans jamais confondre deux produits. Écrit le
27/09/2026. Suivi dans [ROADMAP.md](ROADMAP.md).

## Le problème

`products` est le cache partagé de ce que l'agent a trouvé en ligne : une fiche par produit
(`normalized`, `name`, `info`), relue par les analyses et par le chat (outil `product_sheet`). Une
recherche coûte ; une fiche en double coûte deux fois, et deux fiches du même produit
finissent par se contredire.

Deux sources de doublons dans la table actuelle :

1. **Notre propre code** : après une recherche, `agent.py` écrivait **deux fiches**, une
   sous le nom tapé (« gel nettoyant assainissant avène cicalfate+ ») et une sous le nom
   trouvé (« Cicalfate+ Gel nettoyant assainissant Eau Thermale Avène »).
2. **Les noms plus ou moins complets** d'un même produit : « ampoule skin1004 tone
   brightening » et « ampoule brightening capsule centella madagascar skin1004 tone ».

Et un piège : « ampoule skin1004 poremizing » est **un autre produit** de la même gamme. Un
score de ressemblance seul fusionnerait les trois ; la règle doit savoir dire non. Une
fausse fusion est pire qu'un doublon : elle donne à quelqu'un la fiche d'un autre produit,
et l'analyse part de là.

## Les règles

**Une fiche par produit, sous son nom trouvé.** Le nom tapé devient un alias
(`product_aliases`) qui pointe vers elle. `products.name` est le nom propre que la
recherche a renvoyé.

**Jamais de fiche `ambigu` ni `introuvable`.** Une fiche partagée doit nommer un seul
produit : une supposition ou une fiche vide lue par tous les comptes serait pire qu'une
recherche de plus. L'analyse se met en pause et demande le nom complet (TAC-181).

**Résolution d'un nom, sans modèle** (`product_cache.resolve`), dans l'ordre :

1. la clé normalisée exacte (`normalize` : minuscules, sans accents ni ponctuation, mots
   triés) dans `products`, puis dans `product_aliases` ;
2. sinon, les fiches dont le nom est **le même produit** au sens de `same_product`
   ci-dessous : une seule, c'est elle ; plusieurs qui sont toutes le même produit entre
   elles (un doublon ancien), la plus courte ; plusieurs différentes, aucune.
3. aucune : l'agent cherche en ligne.

**`same_product(a, b)`**, sur les mots (`comparable_words` : sans accents, décimales gardées
« 0,2 » = « 0.2 », « SPF 50 » = « spf50 », mots vides retirés) :

- **Inclusion** : chaque mot du nom le plus court se retrouve dans le plus long. Un mot de
  5 lettres ou plus accepte une faute de frappe (RapidFuzz, `fuzz.ratio` ≥ 85 :
  « sebiaclaer » = « sebiaclear ») ; un nombre ou un mot court, jamais.
- **Assez de sens** : au moins deux mots, dont un qui n'est pas générique (« gel
  nettoyant doux » ne désigne aucun produit en particulier).
- **Rien de distinctif en plus** : les mots que seul le nom long contient ne portent ni
  chiffre (SPF 30 ou 50, 0,2 % ou 1 %, B5) ni variante connue (teinté, riche, légère,
  nuit, yeux, corps…). « Effaclar Mat » n'est pas « Effaclar Mat Teinté ».
- **Symétrie** : à nombre de mots égal, l'inclusion se vérifie dans les deux sens. Sinon
  deux mots d'un nom pouvaient tomber sur le même mot de l'autre (« aclear » et « eiacle »
  dans « eiaclear ») et la réponse dépendait de l'ordre des arguments. Les propriétés
  (symétrie, insensibilité à la casse, aux accents et à l'ordre des mots) sont vérifiées
  sur des noms générés par Hypothesis (`tests/test_product_cache_properties.py`).

**Contrôle à l'écriture** : avant d'enregistrer une fiche trouvée, son nom trouvé passe
par la même résolution. Si la fiche existe déjà, rien n'est inséré : un alias de plus, et
l'analyse reprend la fiche existante. C'est le filet le plus sûr, parce que le nom trouvé
est propre.

**Quand** : à la saisie (`PUT /routine`, `POST /products`), chaque nom est résolu et relié
à sa fiche ; à l'analyse, un produit résolu n'est pas recherché de nouveau.

**Lien avec Mes produits** : `user_products.product_key` pointe vers
`products(normalized)`, nul tant que le produit n'est pas reconnu. La page d'un produit lit
sa fiche par cette clé.

## Choix

- **RapidFuzz** pour la tolérance aux fautes de frappe, mot à mot : rapide, sans
  dépendance lourde. Le reste est de la logique d'ensembles, testée.
- **Pas de modèle** pour arbitrer : l'ancien `_arbitrate` disparaît. Un cas douteux ne
  fusionne pas ; il coûte une recherche, puis le contrôle à l'écriture le rattrape.
- **Pas de marque en champ à part** pour l'instant : l'inclusion suffit sur les cas réels,
  et un champ de plus changerait le schéma que le modèle remplit.
- **Écartés** : `pg_trgm` (utile au-delà de quelques dizaines de milliers de fiches, la
  table tient en mémoire), `dedupe` / Splink / recordlinkage (rapprochement probabiliste,
  il leur faut des exemples annotés ou du volume), Open Beauty Facts (le code-barres serait
  l'identifiant idéal, piste pour un scan dans l'app).
- **Pas de migration des doublons existants** : ils restent. Un nom qui en retrouve
  plusieurs, tous le même produit, prend le plus court.

## Tests

`tests/test_product_cache.py` part des lignes réelles de la table : les trois ampoules
SKIN1004, les deux Cicalfate, les deux CeraVe, Beauty of Joseon avec et sans SPF, les
concentrations de rétinol, un nom générique, une faute de frappe, et la recherche qui
retrouve une fiche existante sans en créer une deuxième.

## Limites connues

- Les listes de mots génériques et distinctifs sont écrites à la main : un mot manquant
  peut laisser passer une variante. Les compléter quand un cas réel le montre.
- `product_names()` lit toute la table, plafonnée à 1 000 lignes par PostgREST : passer la
  comparaison côté serveur quand elle approche.
