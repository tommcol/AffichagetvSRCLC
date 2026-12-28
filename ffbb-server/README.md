# Serveur FFBB — candidat de test
Le Dockerfile de ce dossier est destiné à un **service Render séparé**, gratuit, sans connexion à une installation réelle. Il récupère la révision upstream auditée e307904590acf19f1dd521209b1c84ee8cc84b7e et applique un correctif vérifié ; la compilation s'arrête si le patch ne s'applique plus ou si le test ciblé échoue.

## Comportement candidat
- Directus reste désactivé : accès refusé depuis Render. Pas de contournement.
- Meilisearch, SportsRegions, Score'n'co (club et chaque poule connue) et archive SQLite sont consultés indépendamment. Inclure les engagements absents de la fenêtre Meilisearch.
- Conserver les identifiants communautaires en tant que tels. Compléter une heure inconnue, un score absent, et préférer un identifiant officiel vérifié. Pas de fusion entre équipes, dates ou orientations différentes.
- Diagnostics `source_checks` et `poules_checked` dans la réponse /matches. « data » signifie données exploitables renvoyées (éventuellement mises en cache), pas disponibilité réseau vérifiée. « empty_or_unavailable » ne permet pas de trancher.
- Cache des calendriers externes de 4 min ; délais de protection et limites amont maintenus.
- SQLite archive les données SportsRegions ; le disque Render gratuit reste éphémère. L'installation Cloudflare doit conserver ses données et ne jamais utiliser une réponse partielle pour supprimer des rencontres.

## Validation
Tests de régression hors ligne : deux scénarios passent sur le correctif (et échouent sur l'upstream). Jeu fictif : poule enregistrée mais sans résultat Meilisearch, aller/retour, horaire inconnu, identifiant officiel conservé, score de secours, refus du match étranger au club, panne isolée d'une source. Le test compilera aussi pendant la construction Docker.
 
À COMPLÉTER AVANT PRODUCTION : construire et déployer la branche en service de test Render, contrôler /health/ready puis /matches sur le club configuré, comparer avec le calendrier public, identifier les doublons potentiels et les sources vides. Ne pas modifier le service de production ni ses données avant validation. Aucun code, identifiant, URL d'installation ou secret privé n'est nécessaire dans ce dépôt.
