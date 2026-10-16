import type { StoredAnalysis } from "@/api/types";

// The "Tester avec une routine d'exemple" result: written by hand, never sent to the API.
// The morning lacks a sunscreen on purpose, so the demo has something to catch.
export const DEMO_ANALYSIS: StoredAnalysis = {
  id: "demo",
  kind: "symptoms",
  routine_version: 1,
  symptoms:
    "Pores dilatés, quelques boutons sur le menton, des marques résiduelles qui mettent longtemps à partir.",
  profile:
    "Peau mixte à tendance acnéique, légèrement sensible, pores dilatés et marques résiduelles.",
  routine_text: [
    "Matin : CeraVe Gel Moussant Nettoyant, The Ordinary Acide Glycolique 7 % Tonique Exfoliant, Paula’s Choice Skin Perfecting 2 % BHA Lotion Exfoliante, The Ordinary Niacinamide 10 % + Zinc 1 %.",
    "Soir : La Roche-Posay Effaclar Gel Purifiant, CeraVe Crème Hydratante Visage, Geek & Gorgeous A-Game 10, La Roche-Posay Effaclar Duo+M.",
  ].join("\n"),
  score: 4,
  level: "À revoir",
  verdict: null,
  headline: "De bons actifs, mais trop d’exfoliants et aucune protection solaire.",
  summary:
    "Ta routine cible bien les boutons et les pores. Mais AHA, BHA et rétinal tous les jours, sans écran solaire le matin, irritent une peau sensible et foncent les marques au lieu de les estomper.",
  adjustments: [
    {
      priority: "haute",
      moment: "morning",
      days: [],
      when: "Tous les matins",
      change: "Termine par une crème solaire SPF 50, même par temps couvert.",
      reason:
        "AHA, BHA et rétinal rendent la peau sensible au soleil : sans protection, les marques résiduelles foncent.",
    },
    {
      priority: "haute",
      moment: "morning",
      days: [],
      when: "Tous les matins",
      change: "Retire l’acide glycolique et le BHA du matin.",
      reason:
        "Deux acides chaque matin plus un rétinal le soir, c’est trop pour une peau qui rougit facilement.",
    },
    {
      priority: "moyenne",
      moment: "evening",
      days: ["tuesday", "friday"],
      when: "Mardi et vendredi soir",
      change: "Passe le BHA ces soirs-là, à la place du rétinal.",
      reason:
        "Le BHA désencombre les pores sans se cumuler au rétinal, qui garde les cinq autres soirs.",
    },
    {
      priority: "basse",
      moment: "evening",
      days: [],
      when: "Tous les soirs",
      change: "Applique la crème CeraVe après le rétinal, pas avant.",
      reason:
        "Posée avant, elle amortit le rétinal ; garde cet ordre seulement les premières semaines s’il pique.",
    },
  ],
  causes: [
    {
      label: "AHA et BHA le matin, rétinal le soir",
      likelihood: "probable",
      detail:
        "Trois exfoliants chaque jour affinent la barrière cutanée : la peau réagit par des rougeurs et des boutons.",
    },
    {
      label: "Aucune protection solaire le matin",
      likelihood: "probable",
      detail:
        "Les UV entretiennent la pigmentation des anciens boutons, encore plus sur une peau exfoliée.",
    },
    {
      label: "Niacinamide en double avec Effaclar Duo+M",
      likelihood: "possible",
      detail:
        "Le sérum à 10 % s’ajoute à celle de la crème : une dose qui peut picoter sur peau sensible.",
    },
  ],
  products: [
    {
      name: "CeraVe Gel Moussant Nettoyant",
      category: "soin",
      key_ingredients: ["Céramides", "Niacinamide", "Acide hyaluronique"],
      notes: "Nettoyant doux pour peau mixte à grasse, sans savon. Bien adapté au matin.",
    },
    {
      name: "The Ordinary Acide Glycolique 7 % Tonique Exfoliant",
      category: "soin",
      key_ingredients: ["Acide glycolique 7 %", "Aloe vera"],
      notes: "AHA qui lisse le grain de peau et estompe les marques. Photosensibilisant, plutôt le soir.",
    },
    {
      name: "Paula’s Choice Skin Perfecting 2 % BHA Lotion Exfoliante",
      category: "soin",
      key_ingredients: ["Acide salicylique 2 %", "Thé vert"],
      notes: "BHA qui pénètre dans les pores : efficace sur les points noirs, à doser sur peau sensible.",
    },
    {
      name: "The Ordinary Niacinamide 10 % + Zinc 1 %",
      category: "soin",
      key_ingredients: ["Niacinamide 10 %", "Zinc PCA 1 %"],
      notes: "Régule le sébum et resserre l’aspect des pores. Concentré : peut picoter au début.",
    },
    {
      name: "La Roche-Posay Effaclar Gel Purifiant",
      category: "soin",
      key_ingredients: ["Zinc PCA", "Eau thermale"],
      notes: "Nettoyant moussant pour peau grasse à imperfections. Doux, ne décape pas.",
    },
    {
      name: "CeraVe Crème Hydratante Visage",
      category: "soin",
      key_ingredients: ["Céramides", "Acide hyaluronique", "Niacinamide"],
      notes: "Hydratante légère qui répare la barrière cutanée. Non comédogène.",
    },
    {
      name: "Geek & Gorgeous A-Game 10",
      category: "soin",
      key_ingredients: ["Rétinal 0,1 %"],
      notes: "Rétinoïde plus rapide que le rétinol, sur les boutons comme sur les marques. Le soir seulement.",
    },
    {
      name: "La Roche-Posay Effaclar Duo+M",
      category: "soin",
      key_ingredients: ["Niacinamide", "Acide salicylique", "LHA", "Zinc PCA"],
      notes: "Soin anti-imperfections qui exfolie aussi : s’ajoute au rétinal du même soir.",
    },
  ],
};
