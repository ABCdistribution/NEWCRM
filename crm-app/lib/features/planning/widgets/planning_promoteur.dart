import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/logic/logic.dart';
import '../../../core/models/models.dart';
import '../../../core/nav/nav.dart';
import '../../../core/state/state.dart';
import '../../../core/theme/theme.dart';
import '../../../core/ui/ui.dart';
import '../../accueil/widgets/carte_etape_accueil.dart';
import '../logic/logique_planning.dart';
import '../state/planning_state.dart';

/// « Mon planning » du promoteur : sa semaine composée par son encadrement, en lecture seule.
///
/// Tuiles de la semaine (visites faites sur prévues, clients), sélecteur de jours, avancement des visites du jour, puis
/// la tournée du jour numérotée dans l'ordre horaire, chaque étape reliée à la suivante. Une carte ouvre la fiche du
/// client ; elle propose l'itinéraire et, le jour même, le démarrage de la visite. Aucune ligne ne s'ajoute depuis ici.
class PlanningPromoteur extends ConsumerWidget {
  const PlanningPromoteur({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profil = ref.watch(profilActifProvider);
    final etat = ref.watch(crmProvider);
    final jour = ref.watch(jourPlanningProvider);
    final u = context.univers;

    // Connecté : le planning du CRM sur quelques semaines, semaine par semaine. Démonstration : le planning composé
    // pour ce promoteur (semaine courante).
    final reel = DemoTemps.reel;
    final decalage = reel ? ref.watch(semainePlanningProvider) : 0;
    final lignesPlan = reel ? etat.planningFenetre : etat.planDe(profil.nom);
    final lignes = lignesDuJour(lignesPlan, jour, sem: decalage);
    final info = semaineInfo(decalage);
    final semaineCourante = decalage == 0;
    final jourEnCours = semaineCourante && DemoTemps.indexJourOuvre == jour;
    final resume = resumeSemaine(lignesPlan, sem: decalage);
    final jourProgression = progressionVisites(lignes);

    void changerSemaine(int delta) => reel
        ? ref.read(semainePlanningProvider.notifier).decaler(delta)
        : AppToast.show(
            context,
            'Navigation entre semaines : non détaillée dans la démo.',
          );

    final entete = AppEntete.libre(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    'Mon planning',
                    style: AppText.t(21, w: FontWeight.w800, c: u.enteteTitre),
                  ),
                ),
                const SizedBox(width: 8),
                RondB(
                  '‹',
                  onTap: () => changerSemaine(-1),
                  semantique: 'Semaine précédente',
                ),
                const SizedBox(width: 8),
                RondB(
                  '›',
                  onTap: () => changerSemaine(1),
                  semantique: 'Semaine suivante',
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Text(
              reel
                  ? 'Semaine ${info.num} · ${DemoTemps.libellePeriodeSemaine(DateTime(DemoTemps.lundi.year, DemoTemps.lundi.month, DemoTemps.lundi.day + 7 * decalage))}'
                  : 'Semaine ${DemoTemps.semaineCourante} · ${DemoTemps.semaineLibelle}',
              style: AppText.t(12.5, c: u.enteteSous),
            ),
          ),
          if (resume.visites.total > 0)
            TuilesRangee([
              Tuile(
                libelle: 'Visites de la semaine',
                valeur: '${resume.visites.faites}',
                complement: '/ ${resume.visites.total}',
                tailleComplement: 13,
                poidsComplement: FontWeight.w600,
                opaciteComplement: 0.7,
                flex: 3,
                child: BarreProgression(
                  valeur: resume.visites.ratio,
                  couleur: u.acc,
                  margeHaut: 6,
                ),
              ),
              Tuile(
                libelle: 'Clients à voir',
                valeur: '${resume.clients}',
                flex: 2,
              ),
            ]),
          SelecteurJours(
            selectionPleine: true,
            jours: [
              for (var i = 0; i < 5; i++)
                JourItem(
                  libelle: joursCourts[i],
                  numero: info.dates[i],
                  compte:
                      '${lignesDuJour(lignesPlan, i, sem: decalage).length} RDV',
                  aujourdhui: semaineCourante && DemoTemps.indexJourOuvre == i,
                ),
            ],
            index: jour,
            onChanged: ref.read(jourPlanningProvider.notifier).choisir,
          ),
        ],
      ),
    );

    return PageUnivers(
      entete: entete,
      enfants: [
        if (lignes.isEmpty)
          const Vide('Aucune ligne ce jour.')
        else ...[
          if (jourProgression.total > 0)
            _CarteProgression(progression: jourProgression),
          for (var i = 0; i < lignes.length; i++)
            _EtapeNumerotee(
              numero: i + 1,
              dernier: i == lignes.length - 1,
              ligne: lignes[i],
              jourEnCours: jourEnCours,
              prospect: lignes[i].cible == CiblePlanning.prospect
                  ? etat.prospectParId(lignes[i].ref ?? '')
                  : null,
            ),
        ],
      ],
    );
  }
}

/// Avancement des visites du jour : « 2 / 4 visites » et une barre.
class _CarteProgression extends StatelessWidget {
  const _CarteProgression({required this.progression});

  final ProgressionVisites progression;

  @override
  Widget build(BuildContext context) {
    final u = context.univers;
    return AppCarte(
      margeBas: 14,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            progression.libelle,
            style: AppText.t(15, w: FontWeight.w800, c: u.encre),
          ),
          BarreProgression(
            valeur: progression.ratio,
            couleur: u.acc,
            margeHaut: 8,
          ),
        ],
      ),
    );
  }
}

/// Une étape de la tournée : pastille numérotée reliée à la suivante par un trait, carte blanche à droite.
class _EtapeNumerotee extends ConsumerWidget {
  const _EtapeNumerotee({
    required this.numero,
    required this.dernier,
    required this.ligne,
    required this.jourEnCours,
    required this.prospect,
  });

  final int numero;
  final bool dernier;
  final EtapePlanning ligne;
  final bool jourEnCours;
  final Prospect? prospect;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final u = context.univers;
    final e = ligne;
    final style = styleEtapePlanning(e, prospect: prospect);
    final detail = detailLigne(e, lectureSeule: true);
    final avecFiche = e.cible == CiblePlanning.client && e.ref != null;
    final uriCarte = e.fait ? null : uriItineraire(adresseEtape(ref, e));
    final demarrer = peutDemarrerVisite(e, jourEnCours: jourEnCours);
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 30,
            child: Column(
              children: [
                Container(
                  width: 30,
                  height: 30,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: e.fait ? AppColors.ok : u.acc,
                    shape: BoxShape.circle,
                  ),
                  child: Text(
                    '$numero',
                    style: AppText.t(14, w: FontWeight.w800, c: Colors.white),
                  ),
                ),
                if (!dernier)
                  Expanded(
                    child: Container(
                      width: 2,
                      margin: const EdgeInsets.symmetric(vertical: 4),
                      color: u.acc.withValues(alpha: 0.25),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: AppCarte(
              margeBas: 12,
              onTap: avecFiche
                  ? () => AppRoutes.ficheMagasin(context, e.ref!)
                  : null,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          e.heure.isEmpty ? '—' : e.heure,
                          style: AppText.t(17, w: FontWeight.w800, c: u.encre),
                        ),
                      ),
                      Pastille(
                        style.libelle,
                        fond: Color(style.fond),
                        texte: Color(style.texte),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  NomMagasin(
                    e.titre,
                    classe: ref.watch(
                      crmProvider.select((s) => s.classeEtape(e)),
                    ),
                  ),
                  if (detail.isNotEmpty) ...[
                    const SizedBox(height: 3),
                    Text(detail, style: AppText.sousCarte),
                  ],
                  PastilleLivraisonMagasin(e.livraison),
                  if (uriCarte != null || demarrer)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Row(
                        children: [
                          if (uriCarte != null)
                            Expanded(
                              child: AppBouton(
                                'Itinéraire',
                                petit: true,
                                variante: VarianteBouton.clair,
                                onPressed: () => lancerExterne(
                                  context,
                                  ref.read(lanceurExterneProvider),
                                  uriCarte,
                                ),
                              ),
                            ),
                          if (uriCarte != null && demarrer)
                            const SizedBox(width: 8),
                          if (demarrer)
                            Expanded(
                              child: AppBouton(
                                'Démarrer la visite',
                                petit: true,
                                variante: VarianteBouton.plein,
                                onPressed: () => AppRoutes.demarrerVisite(
                                  context,
                                  e.ref!,
                                  planningId: e.id,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
