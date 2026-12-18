import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/session.dart';
import '../../core/data/activite_serveur.dart';
import '../../core/data/data.dart';
import '../../core/logic/logic.dart';
import '../../core/models/models.dart';
import '../../core/nav/nav.dart';
import '../../core/state/state.dart';
import '../../core/theme/theme.dart';
import '../../core/ui/ui.dart';
import 'accueil_logique.dart';
import 'widgets/bloc_envoi.dart';
import 'widgets/bloc_livraisons.dart';
import 'widgets/bloc_releves_km.dart';
import 'widgets/bloc_visites_pem.dart';
import 'widgets/carte_clients_a_visiter.dart';
import 'widgets/carte_planning_accueil.dart';

/// Accueil du promoteur : assistant du jour. Tuiles « Visites » (faites / prévues) et « CA » (objectif du mois),
/// actions « Nouvelle visite » et « Nouvelle commande », recherche d'un client, carte « Mon planning » de la semaine,
/// « Mes clients à visiter », puis brouillons de visite, tournée du jour, visites PEM et suivi des livraisons.
class AccueilPromoteur extends ConsumerWidget {
  const AccueilPromoteur({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final etat = ref.watch(crmProvider);
    // Connecté : activité du mois donnée par le CRM (sans objectif, la barre reste vide). Démonstration : maquette.
    final connecte = ref.watch(sessionProvider) != null;
    final perf = performanceServeur();
    final moi = connecte ? null : promoteurParNom(etat.nomProfil)!;
    final ca = connecte ? (perf?.ca ?? 0) : moi!.real;
    final cible = connecte ? (perf?.cible ?? 0) : moi!.cible;
    final pct = cible > 0 ? (ca / cible * 100).round() : 0;
    final lignes = lignesTournee(etat);
    final realisees = lignes
        .where((l) => l.etat == EtatTournee.realisee)
        .length;
    // Connecté : planning du CRM sur plusieurs semaines. Démonstration : planning composé pour ce promoteur.
    final planning = connecte
        ? etat.planningFenetre
        : etat.planDe(etat.nomProfil);
    final faites = connecte ? (perf?.visites ?? 0) : realisees;
    final prevues = connecte ? visitesPrevuesDuMois(planning) : lignes.length;
    final brouillons = etat.visites
        .where((v) => v.etat == EtatVisite.brouillon)
        .toList();
    return PageUnivers(
      entete: AppEntete.libre(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const BandeauBonjour(),
            TuilesRangee([
              Tuile(
                libelle: 'Visites',
                valeur: '$faites',
                complement: prevues > 0 ? '/ $prevues prévues' : null,
                tailleComplement: 13,
                poidsComplement: FontWeight.w600,
                opaciteComplement: 0.7,
              ),
              Tuile(
                libelle: 'CA',
                valeur: eur(ca),
                complement: '/ ${eur(cible)}',
                tailleValeur: 19,
                tailleComplement: 13,
                poidsComplement: FontWeight.w600,
                opaciteComplement: 0.7,
                child: Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: BarreObjectif(
                          real: ca,
                          cible: cible,
                          margeHaut: 0,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Pastille(
                        '$pct %',
                        variante: VariantePastille.bleu,
                        petite: true,
                      ),
                    ],
                  ),
                ),
              ),
            ]),
          ],
        ),
      ),
      enfants: [
        const BlocEnvoi(),
        const BlocRelevesKm(),
        Rangee(
          children: [
            AppBouton(
              'Nouvelle visite',
              variante: VarianteBouton.plein,
              icone: AppIcons.plus,
              onPressed: () => AppRoutes.nouvelleVisite(context),
            ),
            AppBouton(
              'Nouvelle commande',
              variante: VarianteBouton.tonal,
              icone: AppIcons.panier,
              onPressed: () => AppRoutes.priseCommande(context),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (brouillons.isNotEmpty) ...[
          const TitreLigne('Brouillons', taille: 16),
          for (final v in brouillons)
            AppCarte(
              onTap: () => AppRoutes.visite(context, v.id),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  NomMagasin(
                    etat.magasinParId(v.magasinId)?.nom ??
                        (v.nomClient.isEmpty ? v.magasinId : v.nomClient),
                    classe: etat.classeMagasin(v.magasinId).isNotEmpty
                        ? etat.classeMagasin(v.magasinId)
                        : classeValide(v.classeClient),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    'Visite en cours · brouillon sur ce téléphone',
                    style: AppText.sousCarte,
                  ),
                ],
              ),
            ),
        ],
        _BarreRechercheClient(
          onTap: () => AppRoutes.allerOnglet(context, OngletApp.clients),
        ),
        CartePlanningAccueil(rdv: rdvParJour(planning)),
        CarteClientsAVisiter(clients: clientsAVisiter(etat)),
        if (!connecte || lignes.isNotEmpty)
          const TitreLigne('Ma tournée du jour', taille: 18),
        for (final l in lignes) _CarteTournee(ligne: l),
        const BlocVisitesPem(),
        BlocLivraisons(livraisons: livraisonsEnCours(etat)),
      ],
    );
  }
}

/// Fausse barre de recherche : un appui ouvre l'onglet Clients, où la recherche se fait.
class _BarreRechercheClient extends StatelessWidget {
  const _BarreRechercheClient({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final u = context.univers;
    return Semantics(
      button: true,
      label: 'Rechercher un client',
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Container(
          height: 42,
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.symmetric(horizontal: 14),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(14),
            boxShadow: u.ombreDouce,
          ),
          child: Row(
            children: [
              const AppIcon(AppIcons.loupe, size: 18, color: AppColors.muted),
              const SizedBox(width: 10),
              Text(
                'Rechercher un client',
                style: AppText.t(14, c: AppColors.muted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Aspect d'une étape de la tournée selon son état (maquette : `PUCE`) : pastille, libellé, glyphe, fond du rond.
({String libelle, VariantePastille variante, String glyphe, Color fond}) _puce(
  EtatTournee e,
) => switch (e) {
  EtatTournee.realisee => (
    libelle: 'Réalisée',
    variante: VariantePastille.vert,
    glyphe: '✅',
    fond: const Color(0xFFDDF5E6),
  ),
  EtatTournee.enCours => (
    libelle: 'En cours',
    variante: VariantePastille.bleu,
    glyphe: '▶',
    fond: const Color(0xFFDFE8FF),
  ),
  EtatTournee.aFaire => (
    libelle: 'À faire',
    variante: VariantePastille.gris,
    glyphe: '🕒',
    fond: const Color(0xFFEDEFF3),
  ),
};

/// Carte d'une visite de « Ma tournée du jour » : un appui ouvre (ou démarre) la visite chez le client ; le bouton
/// « Démarrer la visite » est proposé sur la première visite à faire, « Reprendre la visite » sur celle en cours.
class _CarteTournee extends StatelessWidget {
  const _CarteTournee({required this.ligne});

  final LigneTournee ligne;

  @override
  Widget build(BuildContext context) {
    final puce = _puce(ligne.etat);
    final enCours = ligne.etat == EtatTournee.enCours;
    void ouvrir() => AppRoutes.demarrerVisite(
      context,
      ligne.magasin.id,
      planningId: ligne.visite.id,
    );
    return AppCarte(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: ouvrir,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: AppLigne(
                alignement: CrossAxisAlignment.center,
                children: [
                  Rond(
                    taille: 46,
                    rayon: 14,
                    fond: puce.fond,
                    child: Text(
                      puce.glyphe,
                      style: AppText.t(16, c: AppColors.muted),
                    ),
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        NomMagasin(
                          ligne.magasin.nom,
                          classe: ligne.magasin.classe,
                          style: AppText.t(15, w: FontWeight.w800),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          [
                            if (ligne.visite.heure.isNotEmpty)
                              ligne.visite.heure,
                            ligne.visite.type,
                          ].join(' · '),
                          style: AppText.sousCarte,
                        ),
                      ],
                    ),
                  ),
                  Pastille(puce.libelle, variante: puce.variante),
                ],
              ),
            ),
          ),
          if (enCours || ligne.demarrer)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              child: AppBouton(
                enCours ? 'Reprendre la visite' : 'Démarrer la visite',
                petit: true,
                variante: VarianteBouton.plein,
                onPressed: ouvrir,
              ),
            ),
        ],
      ),
    );
  }
}
