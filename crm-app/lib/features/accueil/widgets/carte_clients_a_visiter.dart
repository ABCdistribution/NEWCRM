import 'package:flutter/material.dart';

import '../../../core/logic/logic.dart';
import '../../../core/nav/nav.dart';
import '../../../core/theme/theme.dart';
import '../../../core/ui/ui.dart';
import '../accueil_logique.dart';

/// Carte « Mes clients à visiter » de l'accueil du promoteur : les clients du portefeuille à revoir en priorité
/// (voir `clientsAVisiter`), avec la date de leur dernière visite. Un appui ouvre la fiche du client ; le lien mène à
/// l'onglet Clients. Rien n'est affiché quand il n'y a aucun client à proposer.
class CarteClientsAVisiter extends StatelessWidget {
  const CarteClientsAVisiter({super.key, required this.clients});

  final List<ClientAVisiter> clients;

  @override
  Widget build(BuildContext context) {
    if (clients.isEmpty) return const SizedBox.shrink();
    final u = context.univers;
    return AppCarte(
      padding: const EdgeInsets.fromLTRB(14, 13, 14, 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TitreLigne(
            'Mes clients à visiter',
            taille: 16,
            lien: 'Voir la liste →',
            onLien: () => AppRoutes.allerOnglet(context, OngletApp.clients),
          ),
          for (var i = 0; i < clients.length; i++)
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () =>
                  AppRoutes.ficheMagasin(context, clients[i].magasin.id),
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 10),
                decoration: BoxDecoration(
                  border: i == 0
                      ? null
                      : const Border(top: BorderSide(color: AppColors.ligne)),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 36,
                      height: 36,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: AppColors.pBleuFond,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: AppIcon(AppIcons.magasin, size: 20, color: u.acc),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          NomMagasin(
                            clients[i].magasin.nom,
                            classe: clients[i].magasin.classe,
                            uneLigne: true,
                          ),
                          if (clients[i].jours != null) ...[
                            const SizedBox(height: 2),
                            Text(
                              'Dernière visite : ${libelleIlYA(clients[i].jours!)}',
                              style: AppText.sousCarte,
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    const Pastille(
                      'À planifier',
                      variante: VariantePastille.bleu,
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
