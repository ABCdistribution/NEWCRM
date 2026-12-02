import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/envoi/corps_activite.dart';
import '../../core/envoi/envoi_provider.dart';
import '../../core/theme/theme.dart';
import '../../core/ui/ui.dart';

/// Ouvre le dialogue « DN concurrence » d'un prospect. Appelée par `AppRoutes.dnProspect(context, prospectId, dn)`.
Future<void> ouvrirDnProspect(
  BuildContext context,
  String prospectId, {
  int? dnActuelle,
}) => showAppDialog<void>(
  context,
  builder: (_) =>
      DnProspectDialog(prospectId: prospectId, dnActuelle: dnActuelle),
);

/// Dialogue « DN concurrence » : le nombre de références concurrentes vues chez le prospect (on ne connaît pas ses kits).
/// Connecté, la valeur part au CRM par la file d'envoi (`POST /prospects/:id/dn`, rejouée hors connexion) et la fiche
/// est relue une fois partie. Un champ vide ou non numérique n'est pas enregistré.
class DnProspectDialog extends ConsumerStatefulWidget {
  const DnProspectDialog({
    super.key,
    required this.prospectId,
    this.dnActuelle,
  });

  /// Prospect concerné.
  final String prospectId;

  /// Valeur déjà enregistrée, proposée à la modification.
  final int? dnActuelle;

  @override
  ConsumerState<DnProspectDialog> createState() => _DnProspectDialogState();
}

class _DnProspectDialogState extends ConsumerState<DnProspectDialog> {
  late final TextEditingController _valeur = TextEditingController(
    text: widget.dnActuelle?.toString() ?? '',
  );
  bool _enCours = false;

  @override
  void dispose() {
    _valeur.dispose();
    super.dispose();
  }

  Future<void> _enregistrer() async {
    final dn = int.tryParse(_valeur.text.trim());
    if (dn == null || _enCours) return;
    _enCours = true;
    final ok = await ref
        .read(envoiProvider.notifier)
        .enfilerActivite(requeteDnProspect(widget.prospectId, dn));
    if (!mounted) return;
    AppToast.show(
      context,
      ok
          ? 'DN concurrence enregistrée. Envoi dès que le réseau le permet.'
          : 'DN concurrence non enregistrée : connexion au CRM absente.',
    );
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final cadre = OutlineInputBorder(
      borderRadius: BorderRadius.circular(12),
      borderSide: const BorderSide(color: AppColors.bordureChamp),
    );
    return DialogueBase(
      titre: 'DN concurrence',
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: TextField(
            controller: _valeur,
            autofocus: true,
            keyboardType: TextInputType.number,
            inputFormatters: [
              FilteringTextInputFormatter.digitsOnly,
              LengthLimitingTextInputFormatter(5),
            ],
            style: AppText.champ,
            decoration: InputDecoration(
              hintText: 'Nombre de références',
              hintStyle: AppText.t(14, c: AppColors.muted),
              filled: true,
              fillColor: Colors.white,
              isDense: true,
              contentPadding: const EdgeInsets.symmetric(
                horizontal: 12,
                vertical: 11,
              ),
              border: cadre,
              enabledBorder: cadre,
              focusedBorder: cadre.copyWith(
                borderSide: BorderSide(color: context.univers.acc),
              ),
            ),
            onSubmitted: (_) => unawaited(_enregistrer()),
          ),
        ),
        Rangee(
          children: [
            AppBouton(
              'Annuler',
              petit: true,
              onPressed: () => Navigator.of(context).pop(),
            ),
            AppBouton(
              'Enregistrer',
              petit: true,
              variante: VarianteBouton.plein,
              onPressed: () => unawaited(_enregistrer()),
            ),
          ],
        ),
      ],
    );
  }
}
