# ADMAS AI

Assistant IA complet : frontend (HTML/CSS/JS, responsive Android + ordinateur, thème clair/sombre, FR/EN) et backend Node.js/Express qui appelle l'API Claude d'Anthropic en streaming. La clé API reste uniquement sur le serveur.

## Lancer en local
1. Installer Node.js 18 ou plus récent.
2. Créer une clé sur https://console.anthropic.com (section API keys).
3. Dans le dossier du projet :
```
npm install
cp .env.example .env     # puis éditer .env et coller la clé dans ANTHROPIC_API_KEY
npm start
```
4. Ouvrir http://localhost:3000 (sur Android, utiliser l'adresse IP du PC ou la version déployée).

Si la clé manque ou si le service IA est indisponible, l'application affiche un message d'erreur clair (aucune réponse simulée).

## Déployer (Render, Railway, Fly.io, VPS…)
- Commande de build : `npm install` — commande de démarrage : `npm start`.
- Variables d'environnement : `ANTHROPIC_API_KEY` (obligatoire), `ANTHROPIC_MODEL`, `RATE_LIMIT_PER_MIN`, `MAX_TOKENS`.
- Le site doit être servi en HTTPS : le micro et la reconnaissance vocale l'exigent.
- Sur Android, Chrome → menu → « Ajouter à l'écran d'accueil ».

## Fonctionnalités
- Conversations : nouvelle, historique, renommer, supprimer (avec confirmation), copier, modifier un message, régénérer, arrêter, réponses en streaming, défilement automatique.
- Fichiers : images (PNG, JPEG, GIF, WebP), PDF et fichiers texte/code, 10 Mo max chacun, analysés directement par l'IA.
- Voix : dictée, conversation vocale en boucle, lecture à voix haute (Chrome ou Edge recommandés pour la reconnaissance vocale).
- 8 espaces : écriture, scolaire, programmation, traducteur, résumeur, idées, recherche, analyse de documents.
- Paramètres : thème, langue, prénom, lecture vocale automatique.
- Sécurité : clé côté serveur uniquement, validation des entrées, limite de requêtes par IP et par minute, en-têtes de sécurité.

## Limites connues
- L'historique est stocké dans le navigateur (localStorage). Il n'y a pas encore de comptes ni de base de données : pour un usage multi-appareils, ajouter une authentification et une base (PostgreSQL, par exemple) côté serveur.
- Les images et PDF ne sont pas conservés après rechargement de la page (seuls leurs noms le sont).
- Les fichiers Word (.docx) ne sont pas pris en charge : exporter en PDF.
- L'IA n'a pas d'accès web : l'espace « recherche » répond à partir de ses connaissances.
- Pas de limite par utilisateur (seulement par IP) ; la limite est en mémoire, donc à remplacer par Redis si vous avez plusieurs serveurs.
