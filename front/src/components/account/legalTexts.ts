// Ported from the Streamlit app (main:src/skincare/app.py, PRIVACY and LEGAL), updated for
// the Expo front. Legal wording: Tony validates any change.
export type LegalParagraph = { label: string; body: string };

export const CONTACT = "hello@tony-lucas.com";

export const PRIVACY: LegalParagraph[] = [
  { label: "Responsable du traitement", body: `Tony Lucas, particulier. Contact : ${CONTACT}.` },
  {
    label: "Ce qui est stocké",
    body:
      "ton adresse e-mail (pour la connexion), ta date de naissance, ta routine, tes symptômes, le texte " +
      "libre de ton profil, les analyses et les conversations. Rien d’autre : ne mets ni nom, ni adresse, " +
      "ni coordonnées dans les champs libres.",
  },
  {
    label: "Pourquoi, et sur quelle base",
    body:
      "pour produire les analyses et répondre à tes questions, rien d’autre — ni publicité, ni revente, " +
      "ni profilage. Tes symptômes et ton profil peuvent relever des données de santé : ils ne sont " +
      "traités qu’avec ton consentement explicite, donné à l’inscription (RGPD, art. 9.2.a). Le reste sert " +
      "à faire fonctionner le compte que tu as ouvert (art. 6.1.b). Ta date de naissance ne sert qu’à " +
      "réserver l’analyse et le chat aux personnes de 18 ans et plus ; déclarée une fois, elle ne se " +
      "modifie plus.",
  },
  {
    label: "Qui y a accès",
    body:
      "toi seule ou toi seul. Les données sont cloisonnées par utilisateur : par la base de données, et " +
      "par le serveur pour les conversations du chat.",
  },
  {
    label: "Combien de temps",
    body: "tant que ton compte existe. Sa suppression efface tout, immédiatement et définitivement.",
  },
  {
    label: "Sous-traitants",
    body:
      "Supabase (base de données, hébergée à Dublin), Fly.io (serveur de l’application, à Paris), " +
      "Microsoft Azure AI Foundry (le modèle qui rédige les analyses, ressource en Suède, traitement " +
      "limité à la zone de données de l’UE), Langfuse (observation technique des appels au modèle, " +
      "hébergé dans l’UE), Sentry (suivi des erreurs techniques du serveur, hébergé dans l’UE, sans " +
      "aucun de tes textes). Supabase, Fly.io et Sentry sont des sociétés établies hors de l’Union européenne, mais " +
      "tes données sont hébergées et traitées dans l’Union. Ce que tu écris — symptômes, profil, " +
      "questions — est masqué avant d’arriver chez Langfuse ; le texte que le modèle rédige à partir de " +
      "ces informations, lui, y est envoyé, car c’est ce qui permet de vérifier la qualité des analyses.",
  },
  {
    label: "Recherche produits",
    body:
      "les noms de produits que tu saisis et les fiches trouvées en ligne sont mutualisés entre tous les " +
      "comptes, pour ne chercher chaque produit qu’une fois. Ces lignes ne sont rattachées à aucun " +
      "compte — elles ne sont donc pas effacées par la suppression du tien. N’écris rien d’autre qu’un " +
      "nom de produit dans ces champs.",
  },
  {
    label: "Tes droits",
    body:
      "accès et portabilité (« Exporter mes données » dans « Compte »), rectification (tout se " +
      "modifie dans l’app, sauf la date de naissance : écris-nous pour la corriger), effacement et " +
      "retrait du consentement (« Supprimer mon compte »). Pour toute " +
      `autre demande : ${CONTACT}. Tu peux aussi adresser une réclamation à la CNIL (cnil.fr).`,
  },
  {
    label: "Stockage sur ton appareil",
    body:
      "ta session, pour que tu n’aies pas à te reconnecter à chaque ouverture, et ton choix d’apparence (clair " +
      "ou sombre). Ils sont gardés dans le navigateur ou sur l’appareil, strictement nécessaires au " +
      "service et ne servent à aucun suivi, c’est pourquoi aucun bandeau ne te les demande.",
  },
];

export const LEGAL: LegalParagraph[] = [
  { label: "Éditeur et directeur de la publication", body: `Tony Lucas, particulier. Contact : ${CONTACT}.` },
  {
    label: "Hébergement de l’application",
    body:
      "Fly.io, Inc., 2261 Market Street #4990, San Francisco, CA 94114, États-Unis — legal@fly.io. " +
      "Serveur situé à Paris.",
  },
  {
    label: "Hébergement des données",
    body:
      "Supabase Pte. Ltd., 65 Chulia Street #38-02/03, OCBC Centre, Singapour 049513 — legal@supabase.io. " +
      "Données situées à Dublin (Irlande).",
  },
  {
    label: "Nature du service",
    body:
      "un outil gratuit, sans publicité, qui propose des pistes cosmétiques. Ce n’est pas un dispositif " +
      "médical et il ne remplace pas l’avis d’un dermatologue.",
  },
];
