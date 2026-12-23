import 'package:flutter/material.dart';

import '../../../core/logic/classes.dart';
import '../../../core/models/models.dart';
import '../../../core/theme/theme.dart';
import '../../../core/ui/ui.dart';

/// Carte d'un client (une carte par client) : même contenu que `LigneClient`.
class CarteClient extends StatelessWidget {
  const CarteClient({super.key, required this.magasin, required this.onTap});

  final Magasin magasin;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => AppCarte(
    onTap: onTap,
    child: _ContenuClient(magasin: magasin),
  );
}

/// Ligne d'un client dans la carte unique de la liste (nom et code du client, ou adresse sans code, pastille de
/// classe). Un appui ouvre la fiche.
class LigneClient extends StatelessWidget {
  const LigneClient({super.key, required this.magasin, required this.onTap});

  final Magasin magasin;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: _ContenuClient(magasin: magasin),
    ),
  );
}

class _ContenuClient extends StatelessWidget {
  const _ContenuClient({required this.magasin});

  final Magasin magasin;

  @override
  Widget build(BuildContext context) {
    final m = magasin;
    return AppLigne(
      alignement: CrossAxisAlignment.center,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (m.code.isEmpty) ...[
                Text(m.nom, style: AppText.titreCarte),
                Padding(
                  padding: const EdgeInsets.only(top: 3),
                  child: Text(m.adresse, style: AppText.sousCarte),
                ),
              ] else
                // Le code du client (AS400) à côté du nom, à la place de l'adresse.
                Row(
                  children: [
                    Flexible(
                      child: Text(
                        m.nom,
                        style: AppText.titreCarte,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(m.code, style: AppText.sousCarte),
                  ],
                ),
            ],
          ),
        ),
        if (!m.actif || classeValide(m.classe).isNotEmpty)
          Pastille(
            [
              if (!m.actif) 'Inactif',
              if (classeValide(m.classe).isNotEmpty) classeValide(m.classe),
            ].join(' · '),
            variante: m.actif ? VariantePastille.client : VariantePastille.gris,
          ),
      ],
    );
  }
}

/// Lien de bascule du promoteur au-dessus de la liste (`.liv-lien`) : « Voir tous les clients du secteur (6) » suivi
/// d'un « › », texte d'accent gras et souligné.
class LienPortee extends StatelessWidget {
  const LienPortee({super.key, required this.libelle, required this.onTap});

  final String libelle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final style = AppText.t(
      14.5,
      w: FontWeight.w700,
      c: context.univers.acc,
      deco: TextDecoration.underline,
    ).copyWith(decorationThickness: 1.5);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(2, 2, 2, 12),
        child: Text(libelle, style: style),
      ),
    );
  }
}
