import 'package:flutter/material.dart';

import '../models/models.dart';
import 'cartes.dart';

/// Couleur de la pastille de livraison : la logistique par groupe, sinon vert (livrée), bleu (expédiée) ou jaune
/// (en préparation).
VariantePastille variantePastilleLivraison(Commande c) {
  final l = c.logistique;
  if (l == null) {
    return switch (c.statut) {
      StatutLivraison.livree => VariantePastille.vert,
      StatutLivraison.expediee => VariantePastille.bleu,
      StatutLivraison.enPreparation => VariantePastille.jaune,
    };
  }
  return switch (l.groupe) {
    'DELIVERED' => VariantePastille.vert,
    'LATE' || 'ANOMALY' || 'DISPUTE' => VariantePastille.rouge,
    'RETURNED' => VariantePastille.jaune,
    'CANCELLED' || 'NOT_SHIPPED' => VariantePastille.gris,
    _ => VariantePastille.bleu,
  };
}

/// Pastille du statut de livraison d'une commande (libellé de la logistique quand elle le connaît).
class PastilleLivraison extends StatelessWidget {
  const PastilleLivraison(this.commande, {super.key});

  final Commande commande;

  @override
  Widget build(BuildContext context) => Pastille(
    commande.libelleStatut,
    variante: variantePastilleLivraison(commande),
  );
}
