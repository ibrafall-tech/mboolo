/**
 * Indique, pour la session en cours, que l'accueil de bienvenue est terminé.
 * Évite une course entre la navigation et la mise à jour des requêtes réactives.
 */
let done = false;
export const markOnboarded = (v = true) => {
  done = v;
};
export const isOnboardedThisSession = () => done;
