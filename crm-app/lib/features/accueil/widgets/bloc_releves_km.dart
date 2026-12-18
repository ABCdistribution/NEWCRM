import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/erreur_api.dart';
import '../../../core/data/releves_km.dart';
import '../../../core/sync/releves_km_provider.dart';
import '../../../core/theme/theme.dart';
import '../../../core/ui/ui.dart';
import '../../visites/logic/visites_logique.dart';

/// Bandeau « Relevé kilométrique à faire » de l'accueil du promoteur : un appui ouvre la feuille de saisie, un champ par
/// véhicule. Rien n'est affiché sans demande (pas de campagne, démonstration, hors connexion).
class BlocRelevesKm extends ConsumerWidget {
  const BlocRelevesKm({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final demandes = ref.watch(relevesKmProvider).asData?.value ?? const [];
    if (demandes.isEmpty) return const SizedBox.shrink();
    final u = context.univers;
    final n = demandes.length;
    return AppCarte(
      onTap: () => showAppSheet<void>(
        context,
        builder: (_) => const _FeuilleRelevesKm(),
      ),
      child: Row(
        children: [
          const Text('🚗', style: TextStyle(fontSize: 24)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Relevé kilométrique à faire',
                  style: AppText.t(14.5, w: FontWeight.w700),
                ),
                const SizedBox(height: 2),
                Text(
                  n > 1
                      ? '$n véhicules : indiquez le compteur de chacun'
                      : 'Indiquez le compteur de ${demandes.first.immatriculation}',
                  style: AppText.sousCarte,
                ),
              ],
            ),
          ),
          Text(
            '›',
            style: AppText.t(22, w: FontWeight.w700, c: u.acc),
          ),
        ],
      ),
    );
  }
}

class _FeuilleRelevesKm extends ConsumerWidget {
  const _FeuilleRelevesKm();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final demandes = ref.watch(relevesKmProvider).asData?.value ?? const [];
    return FeuilleBase(
      titre: 'Relevé kilométrique',
      children: [
        if (demandes.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: Text(
              'Tous vos relevés sont faits. Merci !',
              style: AppText.sousCarte,
            ),
          ),
        for (final d in demandes) _LigneReleve(key: ValueKey(d.id), demande: d),
      ],
    );
  }
}

/// Un véhicule : plaque, modèle, dernier kilométrage connu, champ et bouton « Envoyer ».
class _LigneReleve extends ConsumerStatefulWidget {
  const _LigneReleve({super.key, required this.demande});

  final DemandeReleveKm demande;

  @override
  ConsumerState<_LigneReleve> createState() => _LigneReleveState();
}

class _LigneReleveState extends ConsumerState<_LigneReleve> {
  final TextEditingController _saisie = TextEditingController();
  bool _envoi = false;

  @override
  void dispose() {
    _saisie.dispose();
    super.dispose();
  }

  Future<void> _envoyer() async {
    final d = widget.demande;
    final km = lireEntierKm(_saisie.text);
    if (km == null || km <= 0) {
      AppToast.show(context, 'Indiquez le kilométrage du compteur.');
      return;
    }
    final actuel = d.kilometrageActuel;
    if (actuel != null && km < actuel) {
      AppToast.show(
        context,
        'Le kilométrage ne peut pas être inférieur au dernier relevé (${milliersEspaces(actuel)} km).',
      );
      return;
    }
    setState(() => _envoi = true);
    try {
      await envoyerReleveKm(ref, d.id, km);
      if (!mounted) return;
      AppToast.show(
        context,
        'Relevé enregistré : ${milliersEspaces(km)} km (${d.immatriculation}).',
      );
    } on ErreurApi catch (e) {
      if (!mounted) return;
      setState(() => _envoi = false);
      AppToast.show(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = widget.demande;
    final actuel = d.kilometrageActuel;
    final limite = d.limiteLisible;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            d.libelle == null
                ? d.immatriculation
                : '${d.immatriculation} · ${d.libelle}',
            style: AppText.t(15, w: FontWeight.w700),
          ),
          if (limite.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text('À faire avant le $limite', style: AppText.sousCarte),
            ),
          const SizedBox(height: 8),
          ChampTexte(
            label: 'Kilométrage (km)',
            controller: _saisie,
            hint: actuel == null
                ? null
                : 'Dernier relevé : ${milliersEspaces(actuel)} km',
            clavier: TextInputType.number,
          ),
          AppBouton(
            _envoi ? 'Envoi…' : 'Envoyer le relevé',
            variante: VarianteBouton.plein,
            onPressed: _envoi ? null : _envoyer,
          ),
        ],
      ),
    );
  }
}
