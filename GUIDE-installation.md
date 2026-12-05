# Studio : guide d'installation (gratuit, sans Netlify)

L'app gère : **planning des réservations** (numéro R-xxxx, téléphone, salle, heures, prix automatique, payé / à payer, encaissé du jour), **locations sono** (payé, rendu) et **Vola** (argent).

- **Réservations** : une salle déjà prise sur un créneau ne peut plus être réservée. L'app propose la prochaine heure libre. Petite salle et grande salle sont séparées. Un créneau qui commence à l'heure où l'autre finit est permis.
- **Vola** : 7 cartes cliquables, chacune avec son détail : Vola miditra (toutes les entrées payées), Vola mivoaka (toutes les dépenses), Vola androany, Vola niditra / nivoaka tamin'ity volana ity, Totale vola androany et Totale vola tamin'ity volana ity. Le vola compte seulement ce qui est marqué « Payé ». Les dépenses se saisissent à la main avec le bouton +.
- **Export** : un menu pour choisir le type de vola, puis Excel (CSV) ou PDF / imprimer. Les dates « Du / Au » servent pour Vola miditra et Vola mivoaka.

Les fichiers de l'app doivent être hébergés quelque part pour que le lien s'ouvre sur tous les téléphones et que l'installation fonctionne. L'hébergeur ne garde aucune donnée : elles sont sur l'appareil (mode local) ou dans ta base Firebase (mode partagé).

## Étape A : mettre l'app en ligne avec GitHub Pages (gratuit)

Les écrans de GitHub changent parfois : si un libellé diffère, envoie une capture d'écran.

1. Crée un compte sur **github.com**.
2. Bouton **New** (nouveau dépôt). Nom : `studio`. Choisis **Public** (les pages gratuites demandent un dépôt public). Coche « Add a README », puis **Create repository**.
3. Dans le dépôt : **Add file** puis **Upload files**. Glisse **le contenu** du dossier `studio-app` (les 7 fichiers : `index.html`, `app.js`, `config.js`, `sw.js`, `manifest.json`, `icon.svg`, `firestore.rules`), pas le dossier lui-même, puis **Commit changes**. `index.html` doit être à la racine du dépôt.
4. **Settings** puis **Pages** : Source « Deploy from a branch », branche `main`, dossier `/ (root)`, **Save**.
5. Attends 1 à 2 minutes. L'adresse est `https://TON-PSEUDO.github.io/studio/`. Ouvre-la : l'app marche en mode **Local · cet appareil**.
6. Installer : Android (Chrome) menu ⋮ puis « Installer l'application » ; iPhone (Safari) Partager puis « Sur l'écran d'accueil ».

Le dépôt étant public, tout le monde peut lire les fichiers, dont `config.js`. Ce n'est pas un problème : la clé Firebase n'est pas un mot de passe. C'est **les règles de sécurité** (étape B) qui protègent tes données. Ne mets jamais de données de clients dans le dépôt.

Alternatives sans Netlify : Cloudflare Pages ou Firebase Hosting (ce dernier demande d'installer l'outil Firebase sur ordinateur).

## Étape B : partager avec ton équipe (10 personnes max)

À faire une seule fois, sur ordinateur, avec un compte Google (pas de carte bancaire) :

1. **console.firebase.google.com** puis « Ajouter un projet » (désactive Google Analytics).
2. **Authentication** puis « Commencer » puis fournisseur **E-mail/Mot de passe** puis activer.
3. Onglet **Users** puis « Ajouter un utilisateur » : un e-mail + mot de passe par personne (toi + 9 max).
4. **Firestore Database** puis « Créer une base de données » (mode production, région `eur3` ou la plus proche).
5. Onglet **Règles** : colle le contenu de `firestore.rules` en mettant **les e-mails exacts de ton équipe**, puis « Publier ».
6. Roue dentée (Paramètres du projet) puis « Vos applications » puis icône Web `</>` : copie `apiKey`, `authDomain`, `projectId`, `appId`.
7. Dans GitHub, ouvre `config.js` (icône crayon), décommente les 4 lignes, colle tes valeurs, puis **Commit changes**.
8. Si la connexion affiche une erreur de « domaine non autorisé » : dans Firebase, Authentication puis Paramètres puis **Domaines autorisés**, ajoute `TON-PSEUDO.github.io`.
9. Après 1 à 2 minutes, ouvre le lien : l'écran de connexion apparaît. Envoie le lien et les identifiants à l'équipe.

## Limites gratuites

- Firestore gratuit : 20 000 écritures et 50 000 lectures par jour (chiffres à revérifier sur la page des tarifs Firebase). Une journée chargée fait environ 50 écritures.
- En mode partagé, l'app charge seulement les **6 derniers mois**. Les données plus anciennes ne sont pas supprimées : le bouton **« Charger l'historique complet »** (onglet Vola, ou Planning sur un vieux jour) les récupère à la demande, une fois.
- Surveille l'onglet **Usage** dans la console Firebase.
- Hors ligne : l'app s'ouvre et enregistre, puis synchronise au retour d'internet.
- Les réservations saisies en mode local ne passent pas dans Firebase : elles restent sur l'appareil.

## Tests à faire une fois en ligne

1. Connexion avec ton e-mail.
2. Ajouter une réservation.
3. Ouvrir sur un 2e téléphone : la réservation apparaît.
4. Couper internet, ajouter une réservation, rallumer : elle se synchronise.
5. Un e-mail non listé dans les règles ne voit rien.
6. Onglet Vola : ajoute une dépense, marque une réservation « Payé », les totaux se mettent à jour.

Si une étape échoue, envoie-moi une capture d'écran de l'erreur.
