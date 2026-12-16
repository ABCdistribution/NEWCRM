# Fiche de test — appli mobile ABC (APK)

Merci de tester l'appli avant son déploiement. Il suffit de suivre les tests dans l'ordre, de cocher ce qui est conforme et de noter ce qui ne l'est pas (voir « Signaler un problème » en bas).

- **Durée** : environ 45 minutes. Faites le test avec **vos propres identifiants** et vos **vrais clients**.
- **Qui fait quoi** : les sections marquées **[Promoteur]** ou **[Chef de secteur / Directeur]** ne concernent que ce profil. Les autres concernent tout le monde.
- **Important** : les commandes et les visites que vous validez sont **réellement envoyées** au CRM. Pour les tests de commande et de visite, utilisez un client de test indiqué par votre responsable, ou prévenez-le avant.

Légende : ☐ à faire · ☑ conforme · ✗ anomalie (à noter)

---

## 1. Installation et connexion

☐ **1.1** Installer l'APK sur le téléphone (autoriser l'installation depuis cette source si Android le demande). L'appli s'ouvre.
☐ **1.2** Se connecter avec ses identifiants Windows habituels (ceux de l'ordinateur). La page d'accueil s'affiche avec **votre nom**.
☐ **1.3** Saisir un mauvais mot de passe : un message d'erreur clair apparaît, et on peut réessayer.
☐ **1.4** Fermer complètement l'appli puis la rouvrir : vous êtes toujours connecté.
☐ **1.5** L'appli demande l'accès à l'**appareil photo** et à la **localisation** si besoin : accepter. Aucun message d'erreur au lancement.

## 2. Navigation et aspect général

☐ **2.1** La barre du bas affiche vos onglets. Promoteur : Accueil, Commandes, Clients, Planning (+ « Plus » : produits, news). Chef de secteur / Directeur : Accueil, Clients, Prospects, Planning (+ « Plus » : visites, commandes du secteur, produits, news, rapports, équipe).
☐ **2.2** Passer d'un onglet à l'autre : l'écran change avec une animation fluide, sans à-coup ni écran blanc.
☐ **2.3** Ouvrir une fiche (client, commande…) puis revenir en arrière avec la flèche ou le geste Android : l'écran glisse, le retour ramène bien à l'écran précédent.
☐ **2.4** L'appli reste fluide quand on fait défiler de longues listes (clients, produits).
☐ **2.5** La cloche de l'accueil ouvre les alertes ; le nombre affiché correspond à ce que vous voyez.

## 3. Planning

☐ **3.1** L'onglet Planning affiche la **semaine en cours** avec ses 5 jours. Le **jour d'aujourd'hui** est reconnaissable à sa couleur.
☐ **3.2** Toucher un autre jour : ses étapes s'affichent, avec le bon nombre de RDV indiqué sous le jour.
☐ **3.3** Les flèches ‹ › changent de semaine ; revenir à la semaine en cours remet le jour d'aujourd'hui en couleur.
☐ **3.4** Un jour sans étape affiche « Aucune étape ce jour ».
☐ **3.5** **[Chef de secteur / Directeur]** Ajouter une étape (bouton « + ») : renseigner client, date et heure, enregistrer. L'étape apparaît dans le bon jour.
☐ **3.6** Toucher une étape de client ouvre la fiche du client concerné.

## 4. Clients

☐ **4.1** L'onglet Clients affiche vos clients, avec le **nom** et le **code client** sur la même ligne, et la **lettre de classe** (A, B, C…) sans le mot « Classe ».
☐ **4.2** Le filtre **« Mes clients »** montre uniquement les clients qui vous sont attribués. **« Tous les clients »** montre tous les clients actifs (la liste se charge par paquets : « Afficher plus de clients »).
☐ **4.3** La recherche trouve un client par son **nom**, son **code** ou son **adresse** (essayez avec et sans accents).
☐ **4.4** Ouvrir la fiche d'un de **vos** clients : adresse, contacts, historique, CA… s'affichent. Le bloc **objectif** (CA du mois / objectif mensuel, avec le pourcentage et la barre) est présent quand un objectif existe pour ce client.
☐ **4.5** Ouvrir la fiche d'un client qui **n'est pas à vous** (depuis « Tous les clients ») : la fiche s'ouvre en consultation, sans possibilité de saisir une note ni de lancer une visite.
☐ **4.6** Sur la fiche d'un de vos clients, ajouter une **note** : elle apparaît dans la fiche.
☐ **4.7** Appeler ou écrire au contact depuis la fiche ouvre bien le téléphone ou la messagerie.

## 5. Commandes

☐ **5.1** **[Promoteur]** L'onglet Commandes liste vos commandes avec leur **état** : « En préparation », « Expédiée » ou « Livrée ». Ouvrir une commande affiche son détail et le suivi de livraison.
☐ **5.2** Lancer une **nouvelle commande** : l'écran de choix du client permet de rechercher par **nom, code ou adresse**.
☐ **5.3** Ajouter des produits : par la liste du catalogue, et en **scannant un code-barres** (autoriser l'appareil photo si besoin). Le produit scanné est bien reconnu.
☐ **5.4** Modifier une quantité, retirer un produit : le panier se met à jour (quantités et total).
☐ **5.5** Valider la commande : un message de confirmation apparaît. Elle figure ensuite dans la liste.
☐ **5.6** Vérifier avec votre responsable (ou dans le CRM web) que la commande validée y est bien arrivée, **une seule fois**.

## 6. Visite chez un client

Lancez la visite depuis la fiche d'un client (ou une étape du planning). Le parcours suit ces étapes, dans l'ordre :

☐ **6.1** **Photo d'arrivée** : l'appareil photo s'ouvre, la photo prise s'affiche. L'étape est obligatoire (on ne peut pas passer sans).
☐ **6.2** **Photo du rayon** : idem.
☐ **6.3** Question « **Y a-t-il une commande à mettre en rayon ?** » : en répondant Oui, on peut scanner les colis ; en répondant Non, on passe à la suite.
☐ **6.4** Écran **distribution numérique** : sélectionner les kits du rayon, puis marquer chaque produit « Présent » ou « Absent » (le bouton « Tout présent » marque tout d'un coup).
☐ **6.5** Question « **Une commande est-elle liée à cette visite ?** » : Oui ouvre la prise de commande ; Non demande de choisir la **raison de l'absence de commande**.
☐ **6.6** **Questionnaire de fin de visite** : les questions obligatoires (marquées d'une étoile *) bloquent la suite tant qu'elles sont vides.
☐ **6.7** **Pointage OP**, puis **photo du rayon de fin de visite**.
☐ **6.8** Valider la visite : confirmation, puis la visite apparaît dans le compte rendu avec le **nom du client** et sa classe.
☐ **6.9** **Interruption** : en pleine visite, quitter l'appli (bouton Accueil du téléphone) puis la rouvrir : la visite et les photos déjà prises sont retrouvées.
☐ **6.10** Les photos prises sont lisibles et nettes dans le compte rendu.

## 7. Prospects  **[Chef de secteur / Directeur]**

☐ **7.1** L'onglet Prospects liste les prospects avec leur étape.
☐ **7.2** Créer un **nouveau prospect** (nom, adresse, contact…) : il apparaît dans la liste.
☐ **7.3** Ouvrir la fiche, **changer l'étape** et ajouter une **note** : les changements sont conservés.
☐ **7.4** Programmer une **visite** ou un **rendez-vous** pour ce prospect : il apparaît au planning.
☐ **7.5** **Passer en client** un prospect de test (avec l'accord de votre responsable).

## 8. Produits, news et rapports

☐ **8.1** « Les produits » : la recherche et les filtres fonctionnent ; la fiche d'un produit affiche son image, son prix et son code.
☐ **8.2** Scanner un code-barres depuis le catalogue ouvre la fiche du bon produit.
☐ **8.3** Les produits en rappel sont signalés.
☐ **8.4** « News » : les actualités s'affichent et s'ouvrent en détail.
☐ **8.5** **[Chef de secteur / Directeur]** « Mes rapports » : la liste des semaines s'affiche et le détail d'une semaine s'ouvre. « Équipe » : on voit les promoteurs de son périmètre, leur planning et leurs visites.

## 9. Réseau : hors ligne et envoi

☐ **9.1** Activer le **mode avion**. Les écrans déjà consultés (clients, produits) restent lisibles.
☐ **9.2** Toujours hors ligne, saisir une **note** ou valider une **commande de test** : l'appli l'accepte et indique qu'elle sera envoyée plus tard (aucune perte de saisie).
☐ **9.3** Désactiver le mode avion : les éléments en attente sont **envoyés automatiquement**, sans doublon. Vérifier dans le CRM web (ou avec votre responsable) qu'ils sont arrivés une seule fois.
☐ **9.4** Coupure en plein envoi (réseau très faible) : l'appli ne plante pas et réessaie.

## 10. Compte, profil et déconnexion

☐ **10.1** Le menu du profil affiche votre nom et votre rôle.
☐ **10.2** Se **déconnecter** puis se reconnecter : retour à l'écran de connexion, puis retour à vos données.
☐ **10.3** Se connecter avec un compte d'un autre rôle (si vous en avez un) : la barre du bas et les écrans correspondent à ce rôle, et **aucune donnée d'un autre secteur** n'apparaît.

## 11. Ressenti général

☐ **11.1** L'appli démarre en moins de quelques secondes.
☐ **11.2** Aucun texte coupé, ni débordement, ni couleur illisible sur votre téléphone.
☐ **11.3** Aucune fermeture inattendue pendant tout le test.
☐ **11.4** La batterie et le téléphone ne chauffent pas anormalement.

---

## Signaler un problème

Pour chaque anomalie, envoyez à votre responsable (ou par mail) :

1. **Le numéro du test** (par exemple « 6.2 »).
2. **Ce que vous avez fait** et **ce que vous avez vu** à la place du résultat attendu.
3. Une **capture d'écran** (boutons volume bas + marche/arrêt).
4. **Votre téléphone** (marque, modèle) et la **version d'Android**.
5. L'**heure approximative**, pour que l'équipe puisse retrouver l'événement.

Une anomalie **bloquante** (impossible de se connecter, de valider une commande ou une visite, fermeture de l'appli) est à signaler immédiatement.

| N° | Anomalie constatée | Bloquante ? |
|----|--------------------|-------------|
|    |                    |             |
|    |                    |             |
|    |                    |             |
