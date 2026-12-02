import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/logic/dates.dart';
import '../../core/state/state.dart';
import '../../core/sync/catalogue_provider.dart';
import '../../core/theme/theme.dart';
import '../../core/ui/ui.dart';
import 'data/visites_data.dart';
import 'state/actions_visite.dart';

/// Ouvre la feuille « Kits du rayon ». Maquette : modale `kits` l.1352-1358 et `KITS` l.354-359.
/// Appelée par `AppRoutes.kitsDuRayon(context, visiteId)`.
Future<void> ouvrirKitsDuRayon(BuildContext context, String visiteId) =>
    showAppSheet<void>(context, builder: (_) => KitsSheet(visiteId: visiteId));

/// Minuscules, sans accents, espaces réduits : pour comparer la recherche au nom, à la marque et à la référence.
String _simplifier(String s) {
  const de = 'àâäáãçéèêëíìîïñóòôöõúùûüýÿœ';
  const vers = 'aaaaaceeeeiiiinooooouuuuyyo';
  final b = StringBuffer();
  for (final c in s.toLowerCase().split('')) {
    final i = de.indexOf(c);
    b.write(i < 0 ? c : vers[i]);
  }
  return b.toString().replaceAll(RegExp(r'\s+'), ' ').trim();
}

/// Les kits dont le nom, la marque ou la référence contient chaque mot de la recherche.
List<Kit> kitsFiltres(List<Kit> kits, String recherche) {
  final mots = _simplifier(recherche).split(' ').where((m) => m.isNotEmpty);
  if (mots.isEmpty) return kits;
  return [
    for (final k in kits)
      if (mots.every(
        (m) => _simplifier('${k.nom} ${k.marque} ${k.code}').contains(m),
      ))
        k,
  ];
}

/// Feuille « Kits du rayon » : recherche, cases à cocher des kits constatés en rayon ; « Tout décocher » et
/// « Valider (N) » restent visibles en bas pendant que la liste défile.
class KitsSheet extends ConsumerStatefulWidget {
  const KitsSheet({super.key, required this.visiteId});

  /// Visite en cours.
  final String visiteId;

  @override
  ConsumerState<KitsSheet> createState() => _KitsSheetState();
}

class _KitsSheetState extends ConsumerState<KitsSheet> {
  String _recherche = '';

  @override
  Widget build(BuildContext context) {
    final choisis =
        ref.watch(visiteParIdProvider(widget.visiteId))?.kits ??
        const <String>[];
    final actions = ActionsVisite(
      ref.read(crmProvider.notifier),
      widget.visiteId,
    );
    // Le catalogue peut se charger pendant que la feuille est ouverte.
    if (DemoTemps.reel) ref.watch(catalogueProvider);
    final tous = kitsProposes();
    final kits = kitsFiltres(tous, _recherche);
    return FeuilleBase(
      titre: 'Kits du rayon',
      entete: ChampRecherche(
        hint: 'Rechercher un kit…',
        onChanged: (q) => setState(() => _recherche = q),
      ),
      pied: Rangee(
        margeHaut: 10,
        children: [
          AppBouton('Tout décocher', petit: true, onPressed: actions.viderKits),
          AppBouton(
            'Valider (${choisis.length})',
            petit: true,
            variante: VarianteBouton.plein,
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      ),
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Text(
            'Cochez les kits constatés en rayon pour la distribution numérique.',
            style: AppText.t(13, c: AppColors.muted),
          ),
        ),
        if (tous.isEmpty)
          const Vide('Aucun kit')
        else if (kits.isEmpty)
          const Vide('Aucun kit trouvé'),
        for (final k in kits)
          GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => actions.basculerKit(k.code),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 12),
              decoration: const BoxDecoration(
                border: Border(bottom: BorderSide(color: AppColors.ligne)),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text.rich(
                      TextSpan(
                        children: [
                          TextSpan(
                            text: k.nom,
                            style: AppText.t(14.5, w: FontWeight.w700),
                          ),
                          TextSpan(
                            text:
                                '\n${k.marque.isEmpty ? '' : '${k.marque} · '}Réf. ${k.code}',
                            style: AppText.t(12.5, c: AppColors.muted),
                          ),
                        ],
                      ),
                      style: AppText.t(15),
                      strutStyle: const StrutStyle(
                        fontFamily: AppText.famille,
                        fontSize: 15,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  CaseCoche(cochee: choisis.contains(k.code)),
                ],
              ),
            ),
          ),
      ],
    );
  }
}
