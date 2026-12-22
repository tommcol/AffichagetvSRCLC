# Affichage TV Club — consignes de contribution

Application React/TypeScript, Vite, serveur Express local et Cloudflare Worker en production.

- Le point d'entrée du Worker est `worker/index.ts` ; les données partagées passent par `readSharedAppData` et `commitSharedAppData` du coordinateur.
- Aucun club ne doit être codé en dur : utiliser `clubSettings` et le code FFBB configuré.
- Aucune adresse de déploiement, identité de compte Cloudflare, donnée d'adhérent, média personnel ou secret ne doit être ajouté aux fichiers versionnés.
- Conserver les banques de médias et les données dans les stockages propres à l'installation.
- Les secrets d'exécution appartiennent au compte Cloudflare de l'administrateur : `ADMIN_PASSWORD`, `TELEGRAM_BOT_TOKEN`, `GEMINI_API_KEY`. Ne jamais les afficher.
- Utiliser `npm run demo` pour les interactions de test : stockage isolé et appels externes bloqués.
- Vérifier `npm run lint`, `npm run lint:worker`, `npm run build` et `npm test`, puis les interfaces concernées.
- Ne pas déployer, envoyer de messages Telegram, publier sur les réseaux sociaux ou modifier une installation réelle pour un test.
- Réutiliser les utilitaires existants et limiter chaque modification à son objectif.
- Conserver les paramètres de calques et les modes Tous / Séparé. Ne pas réintroduire l'export MP4.

## Reprise et économie de contexte

- Lire ce fichier puis les sections utiles de `docs/CONTEXTE_SRC_COMPACT.md` (instantané historique à vérifier). `README.md` tient lieu de PROJECT.md. Consulter `docs/CONTEXTE_IA.md`, le compte rendu historique et le guide Cloudflare uniquement pour les questions concernées.
- Rechercher par chemin, symbole ou texte avant de lire le code ; limiter les listes, extraits et journaux aux résultats pertinents. Ne pas relire le dépôt entier ni répéter les analyses valides au même commit.
- Charger seulement les skills nécessaires ; préférer Git, la recherche textuelle et les scripts existants aux nouveaux outils. Aucun outil payant ni dépendance redondante sans validation.
- Utiliser des tests ciblés pendant les corrections, puis les vérifications générales prévues ci-dessus selon le risque ; ne jamais réduire la sécurité ou la qualité pour économiser des tokens.
- Après chaque mission significative, actualiser la mémoire de reprise : date, commit, changements, décisions, tests réellement exécutés, problèmes ouverts et prochaine action. Ne pas dupliquer l'historique Git ni présenter un état de production non vérifié comme acquis.
- Répondre en français accessible, sans code sauf demande, avec résultats, limites et décisions utiles. Ne chiffrer les économies de tokens que si elles sont mesurées.
- Préserver les données et fonctionnalités ; aucune suppression irréversible ni dépense sans accord. Respecter les branches et procédures de publication existantes.

Consulter `docs/INSTALLATION_CLOUDFLARE.md` pour installer une nouvelle instance. Le secret `ADMIN_PASSWORD` est obligatoire au déploiement.
