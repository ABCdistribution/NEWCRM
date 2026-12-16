import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/logic/logic.dart';
import '../../../core/nav/nav.dart';
import '../../../core/state/state.dart';
import '../../../core/theme/theme.dart';
import '../../../core/ui/ui.dart';
import '../../planning/state/planning_state.dart';

/// Carte « Mon planning » de l'accueil du promoteur : les cinq jours de la semaine courante avec leur numéro et le
/// nombre de rendez-vous ; le jour d'aujourd'hui est rempli à la couleur de l'univers. Un appui sur un jour ouvre
/// l'onglet Planning sur ce jour.
///
/// `rdv` : nombre de lignes de chaque jour, lundi à vendredi (voir `rdvParJour`).
class CartePlanningAccueil extends ConsumerWidget {
  const CartePlanningAccueil({super.key, required this.rdv});

  final List<int> rdv;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final info = semaineInfo(0);
    final aujourdhui = DemoTemps.indexJourOuvre;
    void ouvrir(int jour) {
      ref.read(jourPlanningProvider.notifier).choisir(jour);
      ref.read(semainePlanningProvider.notifier).aujourdhui();
      AppRoutes.allerOnglet(context, OngletApp.planning);
    }

    return AppCarte(
      padding: const EdgeInsets.fromLTRB(12, 13, 12, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TitreLigne(
            'Mon planning',
            taille: 16,
            lien: 'Voir tout →',
            onLien: () => AppRoutes.allerOnglet(context, OngletApp.planning),
          ),
          Row(
            children: [
              for (var i = 0; i < 5; i++) ...[
                if (i > 0) const SizedBox(width: 6),
                Expanded(
                  child: _JourAccueil(
                    libelle: joursCourts[i],
                    numero: info.dates[i],
                    nb: i < rdv.length ? rdv[i] : 0,
                    aujourdhui: aujourdhui == i,
                    onTap: () => ouvrir(i),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

/// Un jour de la carte : « Lun », 14, « 2 RDV ».
class _JourAccueil extends StatelessWidget {
  const _JourAccueil({
    required this.libelle,
    required this.numero,
    required this.nb,
    required this.aujourdhui,
    required this.onTap,
  });

  final String libelle;
  final int numero;
  final int nb;
  final bool aujourdhui;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final u = context.univers;
    final texte = '$nb RDV';
    return Semantics(
      button: true,
      label: '$libelle $numero, $texte',
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 9),
          decoration: BoxDecoration(
            color: aujourdhui ? u.acc : AppColors.pGrisFond,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Column(
            children: [
              Text(
                libelle,
                style: AppText.t(
                  12,
                  w: FontWeight.w600,
                  c: aujourdhui ? Colors.white : AppColors.muted,
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 1),
                child: Text(
                  '$numero',
                  style: AppText.t(
                    18,
                    w: FontWeight.w700,
                    c: aujourdhui ? Colors.white : AppColors.texte,
                  ),
                ),
              ),
              Text(
                texte,
                style: AppText.t(
                  11,
                  c: aujourdhui
                      ? Colors.white.withValues(alpha: 0.85)
                      : AppColors.muted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
