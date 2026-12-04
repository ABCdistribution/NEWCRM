import 'package:flutter/material.dart';

import '../../core/nav/nav.dart';
import '../../core/models/models.dart';
import '../../core/ui/ui.dart';

/// Ouvre le choix du type de visite d'un prospect. Appelée par `AppRoutes.visiteProspect(context, prospectId)`.
Future<void> ouvrirVisiteProspect(BuildContext context, String prospectId) =>
    showAppDialog<void>(
      context,
      builder: (_) =>
          _VisiteProspectDialog(fiche: context, prospectId: prospectId),
    );

/// Choix « Visite » (planifiée au planning du prospect) ou « Visite commerciale » (pas encore disponible : message).
class _VisiteProspectDialog extends StatelessWidget {
  const _VisiteProspectDialog({required this.fiche, required this.prospectId});

  /// Contexte de la fiche : il survit à la fermeture du dialogue (écran ou message qui suit).
  final BuildContext fiche;
  final String prospectId;

  @override
  Widget build(BuildContext context) {
    return DialogueBase(
      titre: 'Visite',
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: AppBouton(
            'Visite',
            variante: VarianteBouton.plein,
            onPressed: () {
              Navigator.of(context).pop();
              AppRoutes.formulaireRdv(
                fiche,
                cible: CiblePlanning.prospect,
                ref: prospectId,
                depuisFiche: true,
              );
            },
          ),
        ),
        AppBouton(
          'Visite commerciale',
          variante: VarianteBouton.tonal,
          onPressed: () {
            Navigator.of(context).pop();
            AppToast.show(fiche, 'Fonction en développement');
          },
        ),
      ],
    );
  }
}
