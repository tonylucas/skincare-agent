# Structurer le résultat de l'analyse

Chantier : passer d'une réponse en prose à une réponse structurée, pour que l'écran de
résultat des maquettes s'affiche
sans rien deviner. Référence : la page **V2** (écrans « Résultat », « Évaluation d'une
routine », « Refus : signe médical »). Écrit le 25/09/2026.
Suivi d'avancement dans [ROADMAP.md](ROADMAP.md).

## Principe

**Le modèle remplit des champs, le code met en forme.** Tout ce qui peut se déduire (le
libellé « À ajuster » à partir de la note, « Mardi soir » à partir du jour et du moment,
l'icône lune ou soleil, le tri par priorité, le nombre de sources) se calcule dans le
code, jamais dans le prompt. Les valeurs fermées (priorité, vraisemblance, moment, jour)
sont des `Literal` : la sortie structurée refuse tout ce qui n'est pas prévu, l'affichage
n'a pas de cas « autre » à gérer.

## Ce que la maquette affiche, et d'où ça vient

| Élément de la maquette | Aujourd'hui | Cible |
| --- | --- | --- |
| Jauge « 6/10 » | `score` | Inchangé |
| Phrase sous la jauge : ce qui fixe la note | Absent | `score_reason`, 20 mots max (03/12/2026) |
| Pastille « À ajuster » | Couleur seule, sans libellé | Calculé : < 5 « À revoir », 5 à 7 « À ajuster », ≥ 8 « Saine » |
| « Analyse de tes symptômes · 22 sept. · routine V6 » | `kind`, `created_at`, `routine_version` | Inchangé |
| Phrase-titre | `headline` (12 mots max) | Inchangé |
| Résumé de 3 phrases | `summary` | Inchangé, 3 phrases max |
| Carte d'ajustement : priorité (points) | `priority` en texte libre | `Literal["haute", "moyenne", "basse"]` |
| Carte : « Mardi soir », « Tous les soirs », icône | `target` en texte libre, ininterprétable | `days` + `moment`, libellé et icône calculés |
| Carte : action en gras | `change`, souvent long (remplacement compris) | `change` : une phrase à l'impératif, 15 mots max |
| Carte : explication | `reason` | Inchangé, une phrase |
| Causes : libellé court | `causes: list[str]`, des phrases longues | `Cause.label`, 10 mots max |
| Causes : « Probable » / « Possible » | Absent | `Cause.likelihood` |
| Produit : « Nom retrouvé à partir de « serum niaci » » | Perdu : le nom saisi n'est pas gardé | `ProductInfo.entered_name`, rempli par le code |
| Produit : « Ingrédients clés », « Points de vigilance » | `key_ingredients`, `notes` | Inchangé |
| Produit : « Voir les 2 sources » | `sources` | Inchangé |
| Accueil : « dernier verdict, première priorité » | — | Calculé : dernière analyse, premier ajustement trié |

## Schéma cible

```python
Day = Literal["monday", ..., "sunday"]
Priority = Literal["haute", "moyenne", "basse"]

class Cause(BaseModel):
    label: str                       # 10 mots max, cite le produit ou le moment
    likelihood: Literal["probable", "possible"]
    detail: str = ""                 # une phrase : le mécanisme

class Adjustment(BaseModel):
    priority: Priority
    days: list[Day] = []             # vide = toute la semaine
    moment: Literal["morning", "evening", "both"]
    change: str                      # impératif, 15 mots max
    reason: str                      # une phrase
    target: str = ""                 # ancien champ, lu seulement pour les analyses passées

class ProductInfo(BaseModel):
    ...                              # inchangé
    entered_name: str = ""           # le libellé saisi, quand il diffère de name
```

Bornes données au modèle : **5 ajustements et 4 causes au plus**. Au-delà, l'écran ne se
lit plus et les derniers éléments sont du remplissage.

Règles de cohérence ajoutées au prompt, en plus de celle qui existe déjà (un ajustement
« haute » interdit une note au-dessus de 5) :

- chaque cause « probable » a au moins un ajustement qui y répond ;
- le remplacement d'un produit retiré (« une crème aux céramides ») va dans `change` s'il
  tient dans la phrase, sinon dans `reason` ; jamais de marque, comme aujourd'hui.

## Analyses déjà enregistrées

*Depuis le 26/09/2026, les données sont en tables et l'ancien blob a été supprimé : ces
règles de compatibilité et leurs validateurs ont disparu avec lui ([STOCKAGE.md](STOCKAGE.md)).*

Elles doivent continuer à s'afficher, sans migration de données : le store est un blob
JSON par compte.

- `causes` en chaînes : un validateur `mode="before"` les convertit en
  `Cause(label=texte, likelihood="possible")`, comme `_as_items` le fait pour les routines.
- `target` en texte libre : gardé tel quel et affiché à la place du libellé calculé quand
  `days` et `moment` manquent.
- `priority` hors des trois valeurs : ramenée à « moyenne ».

## La revue d'une routine

Écran V2 « Évaluation d'une routine ». La revue (« Évaluer cette routine ») juge une routine contre les causes de l'analyse de départ ; aujourd'hui elle le fait
« cause par cause » dans `summary`, en prose. Structuré :

```python
class CauseReview(BaseModel):
    label: str                       # la cause de départ, reprise telle quelle
    status: Literal["corrigée", "partielle", "intacte"]
    detail: str                      # une phrase : ce que la nouvelle routine change
```

Affichés « Corrigée », « En partie », « Toujours là » : le libellé est calculé, la valeur
reste stable. Le compteur « 1 corrigée sur 3 » se calcule aussi. La revue garde ses
`adjustments` ; les nouveaux problèmes que la routine introduit deviennent des `Cause`,
et une liste vide s'affiche « Cette routine n'ajoute aucun nouveau problème ».

## La comparaison d'un essai

*Depuis le 16/10/2026, la revue ne sert plus qu'à « Comparer » un essai à la
routine actuelle, et sa sortie suit l'écran « Comparaison » (V2F-05).* Le modèle ne rend
plus `cause_reviews` ni `new_causes` : l'écran ne les montre pas. Les champs restent dans
`Analysis`, avec leur valeur par défaut, pour relire les revues déjà enregistrées.

| Élément de l'écran | Champ |
| --- | --- |
| « Mieux sans le gel SVR. » | `headline` : une phrase qui commence par le verdict et nomme le changement |
| « 6 → 7 sur 10 » | `before_score` → `score` |
| Pastille « Mieux », « Pas mieux », « Moins bien » | `verdict`, calculé : `score` comparé à `before_score` |
| « Ce que ça améliore » | `improvements` : 4 au plus, 10 mots au plus chacune |
| « Ce qui reste à changer » | `adjustments`, inchangés |

- **Point de comparaison** (`Account.review_baseline`) : la dernière analyse de la routine
  actuelle, de n'importe quel type (la comparaison d'un essai adopté note la routine qu'il
  est devenu, et garde les symptômes et les causes de son propre point de départ) ; à
  défaut, la dernière analyse des symptômes.
- **`before_score`** est rempli par le code, absent du schéma `Review` que le modèle remplit : la note de ce point de
  départ ; le prompt la donne au modèle et lui demande une note sur la même échelle.
- **`verdict`** est un `computed_field` : le front ne refait pas la règle. Il vaut `None`
  hors d'une revue ou sans `before_score` (revues d'avant le 16/10/2026).
- Stockage : les trois champs vont dans `result` ; la vue `analysis_results` les expose en
  colonnes (migration `trial_comparison`).

## L'explication de la note (03/12/2026)

Une analyse notée 2/10 sans un mot pour dire pourquoi : la note ne se comprenait pas, même
juste. `score_reason` est une phrase de 20 mots au plus, remplie par le modèle dans la
recommandation comme dans la revue, affichée sous la jauge de l'écran de résultat.
Stockée dans `result`, exposée en colonne par la vue `analysis_results` (migration
`analysis_score_reason`) ; les analyses d'avant lisent une chaîne vide et n'affichent
rien.

## Ce que ça touche

- `models.py` : `Cause`, `CauseReview`, `Adjustment`, `entered_name`, validateurs de
  compatibilité.
- `agent.py` : `Diagnosis.causes: list[Cause]`, `entered_name` rempli à partir de
  `renames`, champs de revue.
- `prompts.py` : les trois prompts d'analyse (diagnostic, recommandation, revue) à
  réécrire, **puis à republier sur Langfuse** (sinon la version distante, qui gagne, garde
  l'ancien format et la sortie structurée échoue).
- `app.py` : l'affichage, au plus près de la maquette avec ce que Streamlit permet
  (`st.container(border=True)` pour les cartes, `st.badge` pour les pastilles). L'interface
  mobile du lot 5 lira le même schéma.
- Le chat reçoit l'analyse en contexte : à vérifier qu'il lit encore bien les causes.

## Lien avec les garde-fous

Les garde-fous ([GUARDRAILS.md](GUARDRAILS.md)) passent par le même schéma : `category`
sur la fiche produit, `medical_sign` et `off_topic` sur le diagnostic. Un refus n'est **pas** un résultat : sans note, il ne doit devenir ni la
dernière analyse ni le point de départ d'un essai. Il reste sur la tâche
(`analysis_jobs.refusal`, la phrase dans `error`) ; l'échec rend le crédit d'un signe
médical, pas celui d'un hors sujet. L'âge ne se lit que sur la date de naissance.

## Questions ouvertes

- **Type d'action sur l'ajustement** (`retirer`, `espacer`, `ajouter`, `remplacer`,
  `déplacer`) : donnerait une icône par carte, et plus tard un bouton « appliquer à ma
  routine » en un tap. Pas nécessaire pour la maquette actuelle.
- **Lier un ajustement à la cause qu'il traite** : utile pour la revue, fragile (le modèle
  doit recopier un libellé ou un indice exact). Pas tant que l'écran n'en a pas besoin.

## Ordre de mise en œuvre suggéré

1. ✅ **Schéma, prompts et compatibilité** (25/09/2026) : modèles, agent, trois prompts,
   tests sur une analyse ancienne et une nouvelle. Republiés sur Langfuse (diagnostic v4,
   recommandation v5, revue v2). Vérifié sur Azure : le modèle ne tenait pas les longueurs
   demandées dans le prompt, il les tient une fois écrites dans la `description` des
   champs du schéma (`models.py`). Les prompts demandent aussi le tutoiement, que la
   maquette emploie.
2. **Affichage Streamlit** de l'analyse des symptômes, d'après la maquette.
3. **Affichage de la revue**, d'après l'écran V2.
