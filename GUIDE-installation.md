# Studio : guide d'installation (gratuit, sans Netlify)

L'app gère : **planning des réservations** (numéro R-xxxx, téléphone, salle, heures, prix automatique, payé / à payer, encaissé du jour), **locations sono** (payé, rendu) et **Vola** (argent).

- **Réservations** : une salle déjà prise sur un créneau ne peut plus être réservée. L'app propose la prochaine heure libre. Petite salle et grande salle sont séparées. Un créneau qui commence à l'heure où l'autre finit est permis.
- **Vola miditra sy mivoaka** (3e onglet) : en haut, tu choisis un **jour** et un **mois** (par défaut aujourd'hui et le mois en cours, bouton « Revenir à aujourd'hui »). Les 6 cartes se calculent sur ce choix, et chacune s'ouvre sur son détail : Vola miditra (entrées du jour), Vola mivoaka (dépenses du jour), Vola niditra et Vola nivoaka (entrées et dépenses du mois), Totale vola du jour et Totale vola du mois (entrées − dépenses). Choisir un jour change aussi le mois. Le vola compte seulement ce qui est marqué « Payé ». Les dépenses se saisissent à la main avec le bouton +.
- **Export** : dans Vola, bloc Exporter, choisis le type de vola, puis Excel (CSV) ou PDF / imprimer. L'export suit le jour ou le mois choisi en haut. Pour une autre période (plusieurs jours), remplis Du / Au. Pense à exporter chaque mois : en mode partagé, l'app n'affiche que les 6 derniers mois.
- **Heure libre** : quand un créneau est pris, l'app indique le début de la prochaine heure libre pour chaque salle, par exemple « Petite salle : 13h30 · Grande salle : 13h00 ».
- **Sono** : « Matériel loué » reste libre. Tu choisis **Sans batterie** (rien n'est affecté) ou **Avec batterie** : la petite salle est alors bloquée de l'heure de début à l'heure de fin de la location, dans les deux sens (on ne peut pas réserver la salle sur ce créneau, ni louer la sono avec batterie sur un créneau où la salle est déjà prise). La grande salle n'est pas touchée. La location se saisit avec une date et une heure de début, une date et une heure de fin. Une réservation qui commence exactement à la fin de la location est permise.
- **Tarif par défaut** : bouton ⚙ en haut à droite. En mode partagé, il faut retaper **son mot de passe**, et seuls les **administrateurs** (liste dans les règles Firestore) peuvent valider : même un collègue qui trafique l'app est refusé par Firebase. Le nouveau tarif ne s'applique qu'aux **nouvelles** réservations ; les anciennes gardent leur prix. L'écran montre qui a changé le tarif et quand. Il faut avoir publié les nouvelles règles (étape B.5), sinon le changement est refusé. En mode local, le réglage n'est pas protégé.
- **Sans internet** : un bandeau rouge « Aucune connexion internet » s'affiche sur l'écran de connexion et dans l'app (l'app teste la connexion toutes les 15 secondes). En mode partagé, une réservation enregistrée sans internet reste sur l'appareil et part au retour d'internet. La connexion et le changement de tarif demandent internet. Pour pouvoir ouvrir l'app sans internet, il faut l'avoir ouverte au moins une fois avec internet depuis la dernière mise à jour.

Les fichiers de l'app doivent être hébergés quelque part pour que le lien s'ouvre sur tous les téléphones et que l'installation fonctionne. L'hébergeur ne garde aucune donnée : elles sont sur l'appareil (mode local) ou dans ta base Firebase (mode partagé).

## Étape A : mettre l'app en ligne avec GitHub Pages (gratuit)

Les écrans de GitHub changent parfois : si un libellé diffère, envoie une capture d'écran.

1. Crée un compte sur **github.com**.
2. Bouton **New** (nouveau dépôt). Nom : `studio`. Choisis **Public** (les pages gratuites demandent un dépôt public). Coche « Add a README », puis **Create repository**.
3. Dans le dépôt : **Add file** puis **Upload files**. Glisse **le contenu** du dossier `studio-app` (les 6 fichiers : `index.html`, `app.js`, `config.js`, `sw.js`, `manifest.json`, `icon.svg`), pas le dossier lui-même, puis **Commit changes**. `index.html` doit être à la racine du dépôt. **Ne mets pas `firestore.rules` sur GitHub** : ce fichier contient les e-mails de l'équipe et le dépôt est public. Il sert seulement à copier-coller dans la console Firebase.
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
5. Onglet **Règles** : colle le contenu de `firestore.rules`. Remplace les exemples par **les e-mails exacts de ton équipe** (première liste) et par **les administrateurs** (deuxième liste : seuls eux pourront changer le tarif), puis « Publier ». Après une mise à jour de l'app qui change les règles, republie-les de la même façon, en gardant tes vrais e-mails.
6. Roue dentée (Paramètres du projet) puis « Vos applications » puis icône Web `</>` : copie `apiKey`, `authDomain`, `projectId`, `appId`.
7. Dans GitHub, ouvre `config.js` (icône crayon), décommente les 4 lignes, colle tes valeurs, puis **Commit changes**.
8. Si la connexion affiche une erreur de « domaine non autorisé » : dans Firebase, Authentication puis Paramètres puis **Domaines autorisés**, ajoute `TON-PSEUDO.github.io`.
9. Après 1 à 2 minutes, ouvre le lien : l'écran de connexion apparaît. Envoie le lien et les identifiants à l'équipe.

## Limites gratuites (Firestore, plan Spark)

Chiffres de la documentation Firebase (page « Usage and limits ») :
- **Lectures : 50 000 par jour. Écritures : 20 000 par jour. Suppressions : 20 000 par jour.** Ces quotas **se remettent à zéro chaque jour** (vers minuit, heure du Pacifique, soit environ 11 h à Madagascar et 12 h à Maurice). Ils ne s'accumulent pas : il n'y a pas de « fin » au bout de 3 ans.
- **Stockage : 1 Go au total** (pas par jour). Une réservation pèse environ 0,3 Ko : 1 Go représente des millions de lignes, donc plusieurs décennies de studio.
- Si un quota du jour est atteint, l'app arrête de lire ou d'écrire jusqu'à la remise à zéro du lendemain. Rien n'est perdu.
- Le seul chiffre à surveiller est celui des **lectures** : à chaque ouverture à froid, l'app relit les réservations des 6 derniers mois. Plus il y a de réservations dans ces 6 mois et d'appareils qui ouvrent l'app, plus ça compte. Cela ne grandit pas avec les années, puisque la fenêtre reste de 6 mois. Surveille l'onglet **Usage** de Firebase.
- En mode partagé, les données de plus de 6 mois restent dans Firebase mais ne s'affichent plus : exporte chaque mois (Vola puis Exporter) pour les garder.
- Hors ligne : l'app s'ouvre et enregistre, puis synchronise au retour d'internet.
- Les réservations saisies en mode local ne passent pas dans Firebase : elles restent sur l'appareil.

## Sécurité

- **GitHub** : le dépôt est public, donc tout le monde peut **lire** les fichiers, mais personne ne peut les **modifier** sans y être invité ou sans ton mot de passe. N'ajoute personne dans « Collaborators », et active la double authentification (GitHub, Settings, Password and authentication).
- **Tes données ne sont pas dans GitHub** : elles sont dans Firebase. La config de `config.js` est publique par conception ; ce sont les **règles Firestore** (liste d'e-mails) qui protègent les données. Vérifie que l'onglet Rules contient les **vrais e-mails** de l'équipe et non les exemples.
- Crée **tous** les comptes de l'équipe dans Firebase (Authentication, Users), et désactive l'inscription libre si Firebase te le propose dans Authentication, Settings (libellé à vérifier sur ton écran), pour qu'un inconnu ne puisse pas s'inscrire avec un e-mail de la liste.
- Ne partage jamais les mots de passe par un canal public. Change un mot de passe dans Users si quelqu'un quitte l'équipe, ou supprime son compte et retire son e-mail des règles.

## Transférer le projet au client

À faire dans cet ordre. Ne supprime rien chez toi avant que le client ait confirmé que tout marche.

1. **Firebase d'abord** : le client crée un compte Google. Dans ton projet, Paramètres du projet puis **Users and permissions** : ajoute son e-mail en **Owner**. Une fois qu'il se connecte et voit le projet, tu peux te retirer de la liste.
2. **GitHub** : le client crée un compte GitHub. Dans le dépôt, Settings, tout en bas (**Danger Zone**), **Transfer ownership**, saisis son nom d'utilisateur. Il accepte l'invitation reçue par e-mail. Le dépôt quitte alors ton compte, donc rien à supprimer ensuite.
3. **Le lien change** : il devient `https://NOM-CLIENT.github.io/Studio/`. Le client vérifie dans le dépôt, Settings puis Pages, que la source est bien « Deploy from a branch », `main`, `/ (root)`.
4. **Firebase, domaine autorisé** : Authentication, Settings, **Authorized domains**, ajoute `NOM-CLIENT.github.io`.
5. **Les téléphones** : chaque personne ouvre le nouveau lien et réinstalle l'app sur l'écran d'accueil (l'ancienne icône ne marchera plus).
6. Fais un test complet (connexion, une réservation, un export), puis retire ton accès Firebase.

## Tests à faire une fois en ligne

1. Connexion avec ton e-mail.
2. Ajouter une réservation.
3. Ouvrir sur un 2e téléphone : la réservation apparaît.
4. Couper internet, ajouter une réservation, rallumer : elle se synchronise.
5. Un e-mail non listé dans les règles ne voit rien.
6. Onglet Vola : ajoute une dépense, marque une réservation « Payé », les totaux se mettent à jour.

Si une étape échoue, envoie-moi une capture d'écran de l'erreur.

## Se déconnecter d'un appareil
Par défaut, chaque appareil reste connecté (connexion automatique). Pour changer de compte ou retirer l'accès d'un téléphone : ouvre ⚙ → « Se déconnecter ». Le compte connecté s'affiche juste au-dessus du bouton.

## Si « Enregistrer » affiche « Refusé »
Le compte n'est pas dans la liste d'e-mails des règles Firestore. Ouvre Firebase → Firestore → Règles et vérifie que les e-mails sont exactement ceux des comptes créés.
