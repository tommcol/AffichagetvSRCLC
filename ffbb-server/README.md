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
 
### Résultat Render (28 décembre 2026)
- Build réussi sur la branche de test : patch appliqué à la révision upstream exacte, deux tests du serveur OK au build, /health/ready prêt.
- Requête réelle de calendrier : 27 poules contrôlées ; Score'n'co renvoie des données pour 26, SportsRegions et l'archive aucune. Meilisearch répond au contrôle de santé mais la requête rencontres n'a renvoyé aucune ligne exploitable.
- 77 rencontres, 77 identifiants distincts et 77 clés de rencontre distinctes (aucun doublon détecté sur ce contrôle), 12 heures inconnues, un score. Le cas de deux rencontres absentes reste non résolu (6/8), ce qui confirme une limite des sources disponibles et non simplement une poule oubliée.
- Tests ciblés TypeScript : relais existant + phases vérifiées/diagnostics OK sous Node 24 ; syntaxe du module Worker vérifiée. Le lint complet, build frontend et CI restent à valider avant déploiement.
- Service temporaire suspendu ; aucune modification de la production, aucune dépense engagée. Ne pas fusionner automatiquement : envisager l'import du calendrier officiel publié par un canal autorisé pour les matchs manquants.

## Contrôle du service principal du 29 décembre 2026

Révision amont e307904. Sauvegarde KV vérifiée avant modification. Le relais du dépôt répond sur /health. Avec Directus actif, /health/ready indiquait waf_blocked et le calendrier complet comme le filtre U18 renvoyaient zéro match. Le passage effectif des requêtes Directus par le relais reste à vérifier. Directus désactivé à nouveau, paramètres du relais conservés. Après redéploiement, Meilisearch OK et 77 rencontres dont six U18 M1 (journées 1, 3, 5, 6, 8, 10). Les deux rencontres U18 recherchées restent absentes. Aucune écriture du calendrier. Vérifier la feuille de poule officielle et la prise en charge du relais sur une instance isolée avant toute réactivation. Disque Render éphémère, ne pas compter sur SQLite pour les sauvegardes.
