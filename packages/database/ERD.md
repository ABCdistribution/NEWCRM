```mermaid
erDiagram

        Role {
            COMMERCIAL COMMERCIAL
CHEF_SECTEUR CHEF_SECTEUR
ADMIN ADMIN
DIRECTEUR_REGIONAL DIRECTEUR_REGIONAL
DIRECTION DIRECTION
ADV ADV
MARKETING MARKETING
        }
    


        ImportSource {
            MINOS MINOS
AS400 AS400
        }
    


        ImportStatus {
            PENDING PENDING
PROCESSING PROCESSING
SUCCESS SUCCESS
FAILED FAILED
        }
    


        NiveauClass {
            A_PLUS_PLUS A++
A_PLUS A+
A A
B B
C C
D D
E E
F F
G G
        }
    


        TypeVisite {
            COMMERCIALE COMMERCIALE
PEM PEM
        }
    


        StatutPropositionPem {
            PROPOSEE PROPOSEE
ACCEPTEE ACCEPTEE
REALISEE REALISEE
ANNULEE ANNULEE
        }
    


        TypeDn {
            ABC ABC
CONCURRENCE CONCURRENCE
        }
    


        TypeQuestion {
            CASE_A_COCHER CASE_A_COCHER
TEXTE TEXTE
NOMBRE NOMBRE
NOTE_1_5 NOTE_1_5
CHOIX_MULTIPLE CHOIX_MULTIPLE
        }
    


        PipelineEtape {
            NOUVEAU NOUVEAU
CONTACTE CONTACTE
PROPOSITION PROPOSITION
VISITE VISITE
NEGOCIATION NEGOCIATION
GAGNE GAGNE
PERDU PERDU
        }
    


        SourceProspect {
            SALON SALON
RECOMMANDATION RECOMMANDATION
TERRAIN TERRAIN
WEB WEB
        }
    


        MotifPerteProspect {
            PRIX PRIX
CONCURRENCE CONCURRENCE
PAS_DE_BESOIN PAS_DE_BESOIN
SANS_REPONSE SANS_REPONSE
AUTRE AUTRE
        }
    


        ResultatAppel {
            REPONDU REPONDU
SANS_REPONSE SANS_REPONSE
MESSAGERIE MESSAGERIE
RAPPEL_PREVU RAPPEL_PREVU
        }
    


        TypeOpportunite {
            REFERENCEMENT REFERENCEMENT
OP OP
MISE_EN_AVANT MISE_EN_AVANT
        }
    


        StatutLivraison {
            EN_PREPARATION EN_PREPARATION
EXPEDIEE EXPEDIEE
LIVREE_PARTIELLE LIVREE_PARTIELLE
LIVREE LIVREE
        }
    


        StatutOpportunite {
            OUVERTE OUVERTE
GAGNEE GAGNEE
PERDUE PERDUE
ANNULEE ANNULEE
        }
    


        StatutCommandeApk {
            EN_ATTENTE EN_ATTENTE
VALIDEE VALIDEE
        }
    
  "users" {
    String id "🗝️"
    String username 
    String email "❓"
    String displayName 
    Role role 
    Boolean isActive 
    String idRepr "❓"
    String poste "❓"
    Bytes photo "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "regions" {
    String id "🗝️"
    String code 
    String nom 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "secteurs" {
    String id "🗝️"
    String code 
    String nom 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "clients" {
    String id "🗝️"
    String codeAs400 
    String enseigne 
    String raisonSociale 
    String adresse1 "❓"
    String adresse2 "❓"
    String adresse3 "❓"
    String codePostal "❓"
    String codePostal2 "❓"
    String ville "❓"
    String pays "❓"
    String langue "❓"
    String devise "❓"
    String siret "❓"
    String formeEntreprise "❓"
    String eanClient "❓"
    String tel1 "❓"
    String tel2 "❓"
    String contact1 "❓"
    String contact2 "❓"
    String contact3 "❓"
    String email "❓"
    String idCommercial1 "❓"
    String idCommercial2 "❓"
    Float latitude "❓"
    Float longitude "❓"
    Boolean actif 
    NiveauClass niveauClass "❓"
    Boolean suiviPem 
    String statutCommande "❓"
    String statutLivre "❓"
    String statutFacture "❓"
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "centrales" {
    String id "🗝️"
    String code 
    String nom 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "periodicites" {
    String id "🗝️"
    Int code "❓"
    String libelle 
    Boolean actif 
    }
  

  "client_contacts" {
    String id "🗝️"
    String prenom "❓"
    String nom 
    String poste "❓"
    String typePoste "❓"
    String fixe "❓"
    String portable "❓"
    String mail "❓"
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "client_notes" {
    String id "🗝️"
    String remarque 
    String idApk "❓"
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "client_periodicites" {
    String id "🗝️"
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "marques" {
    String id "🗝️"
    String code 
    String nom 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "gammes" {
    String id "🗝️"
    String code 
    String nom 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "familles" {
    String id "🗝️"
    String code 
    String nom 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "articles" {
    String id "🗝️"
    String codeAs400 
    String libelle 
    String gencode "❓"
    String idIta "❓"
    String typeArticle "❓"
    String sousFamille "❓"
    String familleAcd "❓"
    String sousFamilleAcd "❓"
    String famillePlan "❓"
    String codeTva "❓"
    Int pcb "❓"
    String statut "❓"
    String sousStatut "❓"
    Boolean retourAutorise 
    String details "❓"
    String avantages "❓"
    Int stock 
    Boolean actif 
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "tarifs" {
    String id "🗝️"
    String codeTarif "❓"
    Decimal montant 
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "article_switchs" {
    String id "🗝️"
    Int seuil "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "promos" {
    String id "🗝️"
    String libelle "❓"
    DateTime dateDebut "❓"
    DateTime dateFin "❓"
    Boolean actif 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "pem_articles" {
    String id "🗝️"
    Boolean actif 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "strat_pems" {
    String id "🗝️"
    String nom 
    Boolean actif 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "strat_pem_lignes" {
    String id "🗝️"
    Int ordre "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "visites" {
    String id "🗝️"
    String idApk "❓"
    String motif "❓"
    String pmcEtat "❓"
    String pmcCommentaire "❓"
    Int dnAbc "❓"
    Int dnConcurrence "❓"
    Int dnGondoleHaute "❓"
    Int dnGondoleBasse "❓"
    Boolean pem 
    DateTime queueDate "❓"
    String alerteRaison "❓"
    String alerteObs "❓"
    String idCommandeApk "❓"
    Boolean commandeEnRayon "❓"
    TypeVisite typeVisite 
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "raisons_absence_commande" {
    String id "🗝️"
    String libelle 
    Int ordre 
    Boolean actif 
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "produits_indispensables" {
    String id "🗝️"
    Int ordre 
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "visite_indispensables" {
    String id "🗝️"
    Boolean present 
    DateTime createdAt 
    }
  

  "visite_pem_articles" {
    String id "🗝️"
    Boolean present 
    Boolean misEnAvant 
    DateTime createdAt 
    }
  

  "frequences_pem_classes" {
    String id "🗝️"
    NiveauClass niveauClass 
    Int semaines 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "propositions_pem" {
    String id "🗝️"
    DateTime dateProposee 
    StatutPropositionPem statut 
    Int nbReports 
    Boolean obligatoire 
    String motifDernierReport "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "visite_dns" {
    String id "🗝️"
    TypeDn type 
    String marque "❓"
    String gamme "❓"
    Decimal metrage "❓"
    DateTime createdAt 
    }
  

  "visite_kits" {
    String id "🗝️"
    String code 
    Int nbReferences 
    DateTime createdAt 
    }
  

  "visite_colis" {
    String id "🗝️"
    String code 
    DateTime createdAt 
    }
  

  "visite_photos" {
    String id "🗝️"
    String fichier 
    Int taille "❓"
    String idVisiteApk "❓"
    String appName "❓"
    String mime "❓"
    Bytes donnees "❓"
    String idApk "❓"
    String etape "❓"
    DateTime createdAt 
    }
  

  "visite_steps" {
    String id "🗝️"
    String etape "❓"
    DateTime horodatage "❓"
    DateTime createdAt 
    }
  

  "questions_visite" {
    String id "🗝️"
    String libelle 
    TypeQuestion type 
    Int ordre 
    Boolean obligatoire 
    Boolean actif 
    String options 
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "visite_reponses" {
    String id "🗝️"
    String valeur 
    DateTime createdAt 
    }
  

  "visite_promos" {
    String id "🗝️"
    Boolean presente "❓"
    DateTime createdAt 
    }
  

  "plannings" {
    String id "🗝️"
    DateTime datePassage 
    Boolean fait 
    String raison "❓"
    String note "❓"
    String idApk "❓"
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "plannifications" {
    String id "🗝️"
    String jours 
    Int recurrence 
    DateTime dateDebut 
    DateTime dateFin "❓"
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "tournee_etapes" {
    String id "🗝️"
    DateTime datePassage 
    Boolean fait 
    String note "❓"
    Boolean adm 
    String libelle "❓"
    String adresse "❓"
    Boolean visiteSimple 
    Boolean accompagnement 
    Boolean rdv 
    Boolean appel 
    Boolean remplacement 
    Boolean soireeEtape 
    String soireeLieu "❓"
    String soireeAdresse "❓"
    String idApk "❓"
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "planning_semaines" {
    String id "🗝️"
    DateTime semaine 
    DateTime prevuAt "❓"
    DateTime valideAt "❓"
    Int nbEtapesPrevues "❓"
    Json previsionEtapes "❓"
    Boolean valideAuto 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "tournees" {
    String id "🗝️"
    String jours "❓"
    String semaines "❓"
    Int semaineDebut "❓"
    Int annee "❓"
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "commandes" {
    String id "🗝️"
    String numero 
    String raisonSocialeCmd "❓"
    String idRepr "❓"
    String typeCmd "❓"
    String idCommandeApk "❓"
    DateTime dateCommande "❓"
    DateTime dateAnnulation "❓"
    Decimal montantTotal 
    StatutLivraison statutLivraison 
    DateTime dateExpedition "❓"
    DateTime dateLivraison "❓"
    String transporteur "❓"
    String noSuivi "❓"
    String commentaireLivraison "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "commande_lignes" {
    String id "🗝️"
    String noLigne 
    String libelleArticle "❓"
    Decimal quantite 
    Decimal montant 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "commandes_apk" {
    String id "🗝️"
    String idCommandeApk 
    String commentaire "❓"
    DateTime dateCommande 
    StatutCommandeApk statut 
    String emailValidation "❓"
    DateTime emailEnvoyeLe "❓"
    DateTime valideeLe "❓"
    DateTime exporteeMinosLe "❓"
    Int numeroMinos "❓"
    String exportMinosErreur "❓"
    DateTime nePasLivrerAvant "❓"
    String motifNePasLivrerAvant "❓"
    DateTime dateLivraisonSouhaitee "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "commande_apk_lignes" {
    String id "🗝️"
    Int ordre 
    Int quantite 
    Decimal prixIndicatif "❓"
    }
  

  "prospects" {
    String id "🗝️"
    String raisonSociale 
    String enseigne 
    String adresse1 "❓"
    String codePostal "❓"
    String ville "❓"
    String telephone "❓"
    String email "❓"
    Float latitude "❓"
    Float longitude "❓"
    PipelineEtape statut 
    Int probabilite 
    Decimal potentielCaAnnuel "❓"
    SourceProspect source "❓"
    MotifPerteProspect motifPerte "❓"
    NiveauClass niveauClass "❓"
    String idApk "❓"
    Int dnConcurrence "❓"
    DateTime dnConcurrenceLe "❓"
    DateTime lastActivityAt 
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "prospect_appels" {
    String id "🗝️"
    DateTime dateAppel 
    Int dureeSec "❓"
    ResultatAppel resultat 
    String commentaire "❓"
    String idApk "❓"
    DateTime createdAt 
    DateTime deletedAt "❓"
    }
  

  "prospect_emails" {
    String id "🗝️"
    DateTime dateEmail 
    String destinataire "❓"
    String sujet "❓"
    String commentaire "❓"
    String idApk "❓"
    DateTime createdAt 
    DateTime deletedAt "❓"
    }
  

  "prospect_etapes" {
    String id "🗝️"
    PipelineEtape de "❓"
    PipelineEtape vers 
    String commentaire "❓"
    DateTime createdAt 
    }
  

  "prospect_pieces_jointes" {
    String id "🗝️"
    String nom 
    String mime 
    Int taille 
    Bytes donnees 
    String idApk "❓"
    DateTime createdAt 
    DateTime deletedAt "❓"
    }
  

  "client_appels" {
    String id "🗝️"
    DateTime dateAppel 
    Int dureeSec "❓"
    ResultatAppel resultat 
    String commentaire "❓"
    String idApk "❓"
    DateTime createdAt 
    DateTime deletedAt "❓"
    }
  

  "client_emails" {
    String id "🗝️"
    DateTime dateEmail 
    String destinataire "❓"
    String sujet "❓"
    String commentaire "❓"
    String idApk "❓"
    DateTime createdAt 
    DateTime deletedAt "❓"
    }
  

  "opportunites" {
    String id "🗝️"
    TypeOpportunite type 
    String libelle "❓"
    Decimal valeurEstimee "❓"
    StatutOpportunite statut 
    DateTime dateDebut "❓"
    DateTime dateFin "❓"
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "minos_import_logs" {
    String id "🗝️"
    String fileName 
    ImportSource source 
    ImportStatus status 
    String jobId "❓"
    Int rowsTotal 
    Int rowsOk 
    Int rowsFailed 
    Int fileSizeBytes "❓"
    String errorMessage "❓"
    DateTime startedAt "❓"
    DateTime finishedAt "❓"
    DateTime createdAt 
    }
  

  "objectifs" {
    String id "🗝️"
    Int annee 
    Decimal cibleCa 
    Decimal ciblesMois 
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "notifications" {
    String id "🗝️"
    String type 
    String titre 
    String message 
    String lien "❓"
    DateTime luAt "❓"
    DateTime createdAt 
    }
  

  "news" {
    String id "🗝️"
    String titre 
    String contenu 
    String imageUrl "❓"
    Boolean publiee 
    DateTime publieeAt "❓"
    String auteurNom "❓"
    DateTime createdAt 
    DateTime updatedAt 
    DateTime deletedAt "❓"
    }
  

  "news_fichiers" {
    String id "🗝️"
    String nom 
    String mime 
    Int taille 
    Bytes donnees 
    DateTime createdAt 
    }
  

  "suivi_logistique" {
    String ol "🗝️"
    String flow 
    String commercialType "❓"
    String commandeInitiale "❓"
    String numeroErp "❓"
    String codeClient "❓"
    String referenceClient "❓"
    String statut "❓"
    String groupeStatut 
    String transporteur "❓"
    DateTime dateExpedition "❓"
    DateTime dateLivraisonPrevue "❓"
    DateTime dateRendezVous "❓"
    DateTime dateLivraison "❓"
    Float nbColis "❓"
    Float nbPalettes "❓"
    Float poids "❓"
    Int colisLivres "❓"
    Int colisTotal "❓"
    Int retardJoursOuvres "❓"
    DateTime horsPerimetreAt "❓"
    String synchroId "❓"
    DateTime liaisonTenteeAt "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "synchro_logistique" {
    String id "🗝️"
    String checkpoint "❓"
    DateTime derniereSynchroOkAt "❓"
    DateTime dernierSnapshotAt "❓"
    String fluxLus "❓"
    DateTime derniereTentativeAt "❓"
    DateTime publishedAt "❓"
    Boolean stale 
    String derniereErreur "❓"
    DateTime derniereErreurAt "❓"
    Int erreursConsecutives 
    DateTime prochaineTentativeApres "❓"
    DateTime verrouJusqua "❓"
    DateTime updatedAt 
    }
  

  "appareils_mobiles" {
    String id "🗝️"
    String idAppareil 
    String modele "❓"
    String systeme "❓"
    String versionApp 
    Int buildApp "❓"
    DateTime dernierContactAt 
    DateTime derniereSynchroAt "❓"
    Int visitesEnAttente 
    Int commandesEnAttente 
    String derniereErreur "❓"
    DateTime createdAt 
    DateTime updatedAt 
    }
  

  "journal_mobile" {
    String id "🗝️"
    String idAppareil 
    String versionApp 
    String idApk 
    String niveau 
    String type 
    String message 
    Json contexte "❓"
    DateTime survenuLe 
    DateTime recuLe 
    }
  

  "sync_ancien_crm_lignes" {
    String table_name 
    String row_id 
    String source_modif "❓"
    DateTime row_updated_at 
    Boolean protege 
    DateTime synchronise_le 
    }
  

  "sync_ancien_crm_curseurs" {
    String domaine "🗝️"
    String curseur 
    String derniere_modif_source "❓"
    DateTime mis_a_jour_le 
    }
  

  "bordereaux_rappel" {
    String id "🗝️"
    String numero 
    String codeMagasin 
    DateTime dateRetour 
    String photoNom "❓"
    DateTime createdAt 
    }
  

  "bordereaux_rappel_lignes" {
    String id "🗝️"
    Int ordre 
    String codeProduit 
    String ean "❓"
    String numLot "❓"
    Int quantite 
    String action "❓"
    }
  

  "client_imperatifs" {
    Int joursAutorises 
    Boolean avantOuverture "❓"
    Boolean chaussuresSecurite "❓"
    Boolean carteIdentite "❓"
    Boolean attestation "❓"
    String livraison "❓"
    Boolean flasher "❓"
    Boolean edi "❓"
    String majPar "❓"
    DateTime updatedAt 
    }
  
    "users" |o--|| "Role" : "enum:role"
    "users" }o--|o secteurs : "secteur"
    "users" }o--|o regions : "region"
    "users" |o--|o users : "directeur"
    "users" o{--}o "clients" : ""
    "secteurs" }o--|o regions : "region"
    "secteurs" }o--|o users : "manager"
    "clients" |o--|o "NiveauClass" : "enum:niveauClass"
    "clients" }o--|o secteurs : "secteur"
    "clients" }o--|o centrales : "centrale"
    "clients" }o--|o users : "creePar"
    "centrales" |o--|o centrales : "parent"
    "client_contacts" }o--|o clients : "client"
    "client_contacts" }o--|o prospects : "prospect"
    "client_contacts" }o--|o users : "creePar"
    "client_notes" }o--|o clients : "client"
    "client_notes" }o--|o prospects : "prospect"
    "client_notes" }o--|o users : "auteur"
    "client_periodicites" }o--|| clients : "client"
    "client_periodicites" }o--|| periodicites : "periodicite"
    "client_periodicites" }o--|o users : "affectePar"
    "gammes" }o--|o marques : "marque"
    "familles" }o--|o gammes : "gamme"
    "articles" }o--|o marques : "marque"
    "articles" }o--|o gammes : "gamme"
    "articles" }o--|o familles : "famille"
    "articles" o{--}o "opportunites" : ""
    "tarifs" }o--|| articles : "article"
    "article_switchs" }o--|| articles : "article"
    "article_switchs" }o--|| articles : "cible"
    "article_switchs" }o--|o users : "creePar"
    "promos" }o--|| articles : "article"
    "pem_articles" }o--|| articles : "article"
    "strat_pem_lignes" }o--|| strat_pems : "stratPem"
    "strat_pem_lignes" }o--|o articles : "article"
    "visites" }o--|| users : "promoteur"
    "visites" }o--|o clients : "client"
    "visites" }o--|o prospects : "prospect"
    "visites" }o--|o raisons_absence_commande : "raisonAbsenceCommande"
    "visites" |o--|o visites : "visiteLiee"
    "visites" |o--|| "TypeVisite" : "enum:typeVisite"
    "produits_indispensables" }o--|| centrales : "centrale"
    "produits_indispensables" }o--|| articles : "article"
    "visite_indispensables" }o--|| visites : "visite"
    "visite_indispensables" }o--|| articles : "article"
    "visite_pem_articles" }o--|| visites : "visite"
    "visite_pem_articles" }o--|| articles : "article"
    "frequences_pem_classes" |o--|| "NiveauClass" : "enum:niveauClass"
    "propositions_pem" }o--|| clients : "client"
    "propositions_pem" }o--|| users : "promoteur"
    "propositions_pem" |o--|| "StatutPropositionPem" : "enum:statut"
    "propositions_pem" }o--|o plannings : "planning"
    "propositions_pem" |o--|o visites : "visite"
    "visite_dns" }o--|| visites : "visite"
    "visite_dns" |o--|| "TypeDn" : "enum:type"
    "visite_kits" }o--|| visites : "visite"
    "visite_colis" }o--|| visites : "visite"
    "visite_photos" }o--|| visites : "visite"
    "visite_steps" }o--|| visites : "visite"
    "questions_visite" |o--|| "TypeQuestion" : "enum:type"
    "questions_visite" }o--|o users : "creePar"
    "visite_reponses" }o--|| visites : "visite"
    "visite_reponses" }o--|| questions_visite : "question"
    "visite_promos" }o--|| visites : "visite"
    "visite_promos" }o--|o articles : "article"
    "visite_promos" }o--|o promos : "promo"
    "plannings" }o--|| users : "promoteur"
    "plannings" }o--|| clients : "client"
    "plannings" }o--|o plannifications : "plannification"
    "plannifications" }o--|| users : "promoteur"
    "plannifications" }o--|| clients : "client"
    "tournee_etapes" }o--|| users : "user"
    "tournee_etapes" }o--|o clients : "client"
    "tournee_etapes" }o--|o prospects : "prospect"
    "planning_semaines" }o--|| users : "user"
    "tournees" }o--|| users : "promoteur"
    "tournees" }o--|| clients : "client"
    "commandes" }o--|o clients : "client"
    "commandes" |o--|| "StatutLivraison" : "enum:statutLivraison"
    "commande_lignes" }o--|| commandes : "commande"
    "commande_lignes" }o--|o articles : "article"
    "commandes_apk" }o--|| users : "promoteur"
    "commandes_apk" }o--|| clients : "client"
    "commandes_apk" |o--|| "StatutCommandeApk" : "enum:statut"
    "commande_apk_lignes" }o--|| commandes_apk : "commandeApk"
    "commande_apk_lignes" }o--|| articles : "article"
    "prospects" }o--|o secteurs : "secteur"
    "prospects" }o--|o users : "assignedTo"
    "prospects" }o--|o users : "createdBy"
    "prospects" |o--|| "PipelineEtape" : "enum:statut"
    "prospects" |o--|o "SourceProspect" : "enum:source"
    "prospects" |o--|o "MotifPerteProspect" : "enum:motifPerte"
    "prospects" |o--|o "NiveauClass" : "enum:niveauClass"
    "prospects" |o--|o clients : "client"
    "prospects" }o--|o users : "dnConcurrencePar"
    "prospect_appels" }o--|| prospects : "prospect"
    "prospect_appels" }o--|o users : "auteur"
    "prospect_appels" |o--|| "ResultatAppel" : "enum:resultat"
    "prospect_emails" }o--|| prospects : "prospect"
    "prospect_emails" }o--|o users : "auteur"
    "prospect_etapes" }o--|| prospects : "prospect"
    "prospect_etapes" }o--|o users : "auteur"
    "prospect_etapes" |o--|o "PipelineEtape" : "enum:de"
    "prospect_etapes" |o--|| "PipelineEtape" : "enum:vers"
    "prospect_pieces_jointes" }o--|| prospects : "prospect"
    "prospect_pieces_jointes" }o--|o users : "auteur"
    "client_appels" }o--|| clients : "client"
    "client_appels" }o--|o users : "auteur"
    "client_appels" |o--|| "ResultatAppel" : "enum:resultat"
    "client_emails" }o--|| clients : "client"
    "client_emails" }o--|o users : "auteur"
    "opportunites" |o--|| "TypeOpportunite" : "enum:type"
    "opportunites" }o--|o prospects : "prospect"
    "opportunites" }o--|o clients : "client"
    "opportunites" |o--|| "StatutOpportunite" : "enum:statut"
    "opportunites" }o--|o users : "assignedTo"
    "minos_import_logs" |o--|| "ImportSource" : "enum:source"
    "minos_import_logs" |o--|| "ImportStatus" : "enum:status"
    "objectifs" }o--|| clients : "client"
    "objectifs" }o--|o users : "creePar"
    "notifications" }o--|| users : "user"
    "notifications" }o--|o users : "emetteur"
    "notifications" }o--|o clients : "client"
    "news" }o--|| users : "auteur"
    "news_fichiers" |o--|| news : "news"
    "suivi_logistique" }o--|o commandes : "commande"
    "suivi_logistique" }o--|o clients : "client"
    "appareils_mobiles" }o--|| users : "user"
    "journal_mobile" }o--|| users : "user"
    "bordereaux_rappel" }o--|o users : "promoteur"
    "bordereaux_rappel" }o--|o clients : "client"
    "bordereaux_rappel_lignes" }o--|| bordereaux_rappel : "bordereau"
    "bordereaux_rappel_lignes" }o--|o articles : "article"
    "client_imperatifs" |o--|| clients : "client"
```
