import 'package:flutter/material.dart';

import '../models/models.dart';
import '../theme/theme.dart';

/// Pastille « camion » : la dernière commande du magasin est-elle arrivée ? Rien quand on ne sait pas.
class PastilleLivraisonMagasin extends StatelessWidget {
  const PastilleLivraisonMagasin(this.livraison, {super.key});

  final LivraisonMagasin? livraison;

  @override
  Widget build(BuildContext context) {
    final l = livraison;
    if (l == null) return const SizedBox.shrink();
    final (fond, texte) = switch (l.etat) {
      'LIVRE' => (AppColors.pVertFond, AppColors.pVertTexte),
      'PAS_LIVRE' => (AppColors.pJauneFond, AppColors.pJauneTexte),
      _ => (AppColors.pRougeFond, AppColors.pRougeTexte),
    };
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Align(
        alignment: Alignment.centerLeft,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
          decoration: BoxDecoration(
            color: fond,
            borderRadius: BorderRadius.circular(20),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.local_shipping, size: 14, color: texte),
              const SizedBox(width: 5),
              Flexible(
                child: Text(
                  l.libelle,
                  style: AppText.t(11.5, w: FontWeight.w700, c: texte),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
