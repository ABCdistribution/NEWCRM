import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/logic/logic.dart';
import '../../../core/models/models.dart';
import '../../../core/nav/nav.dart';
import '../../../core/state/state.dart';
import '../../../core/theme/theme.dart';
import '../../../core/ui/ui.dart';

/// Ouvre la feuille « Nouvelle visite » : le promoteur choisit un client de son portefeuille, puis la visite démarre
/// chez lui. Appelée par `AppRoutes.nouvelleVisite(context)`.
Future<void> ouvrirChoixClientVisite(BuildContext context) async {
  final id = await showAppSheet<String>(
    context,
    builder: (_) => const ChoixClientVisiteSheet(),
  );
  if (id != null && context.mounted) {
    await AppRoutes.demarrerVisite(context, id);
  }
}

/// Clients actifs du portefeuille dont le nom, le code ou l'adresse correspond à la recherche, par ordre alphabétique.
List<Magasin> clientsPourVisite(List<Magasin> magasins, String recherche) {
  final l = [
    for (final m in magasins)
      if (m.actif && magasinCorrespond(m, recherche)) m,
  ];
  l.sort((a, b) => a.nom.compareTo(b.nom));
  return l;
}

/// Feuille « Nouvelle visite » : recherche par nom, code ou adresse et liste des clients du portefeuille ; un appui sur
/// un client ferme la feuille en rendant son identifiant.
class ChoixClientVisiteSheet extends ConsumerStatefulWidget {
  const ChoixClientVisiteSheet({super.key});

  @override
  ConsumerState<ChoixClientVisiteSheet> createState() =>
      _ChoixClientVisiteSheetState();
}

class _ChoixClientVisiteSheetState
    extends ConsumerState<ChoixClientVisiteSheet> {
  String _recherche = '';

  @override
  Widget build(BuildContext context) {
    final clients = clientsPourVisite(ref.watch(magasinsProvider), _recherche);
    return FeuilleBase(
      titre: 'Nouvelle visite',
      entete: ChampRecherche(
        hint: 'Nom, code ou adresse…',
        onChanged: (q) => setState(() => _recherche = q),
      ),
      children: [
        if (clients.isEmpty)
          const Vide('Aucun client trouvé')
        else
          ListePaginee<Magasin>(
            elements: clients,
            constructeur: (m) => GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => Navigator.of(context).pop(m.id),
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 11),
                decoration: const BoxDecoration(
                  border: Border(bottom: BorderSide(color: AppColors.ligne)),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          NomMagasin(m.nom, classe: m.classe),
                          if (m.adresse.isNotEmpty) ...[
                            const SizedBox(height: 3),
                            Text(m.adresse, style: AppText.sousCarte),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '›',
                      style: AppText.corps.copyWith(color: AppColors.muted),
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }
}
