import { Module } from '@nestjs/common';
import { ClientHttpDeliveryFlow } from './deliveryflow.client';
import { LogistiqueDepot } from './logistique.depot';
import { LogistiqueDepotPrisma } from './logistique.depot.prisma';
import { ConfigLogistique, LOGISTIQUE_CONFIG, lireConfigLogistique } from './logistique.config';
import { LogistiqueClientsController, LogistiqueController } from './logistique.controller';
import { LogistiquePlanificationService } from './logistique-planification.service';
import { LogistiqueService } from './logistique.service';
import { LogistiqueSyncService } from './logistique-sync.service';
import { DELIVERYFLOW_CLIENT } from './logistique.types';

/**
 * Suivi logistique des commandes depuis l'API DeliveryFlow (lecture seule, désactivé par défaut : voir
 * LOGISTIQUE_API_ACTIVE / LOGISTIQUE_API_URL / LOGISTIQUE_API_TOKEN / LOGISTIQUE_FLUX).
 */
@Module({
  controllers: [LogistiqueClientsController, LogistiqueController],
  providers: [
    { provide: LOGISTIQUE_CONFIG, useFactory: () => lireConfigLogistique() },
    {
      provide: DELIVERYFLOW_CLIENT,
      inject: [LOGISTIQUE_CONFIG],
      useFactory: (config: ConfigLogistique) =>
        config.actif && config.baseUrl && config.token ? new ClientHttpDeliveryFlow(config.baseUrl, config.token) : null,
    },
    { provide: LogistiqueDepot, useClass: LogistiqueDepotPrisma },
    LogistiqueSyncService,
    LogistiquePlanificationService,
    LogistiqueService,
  ],
  // Lecture des livraisons pour les routes commandes (résumé par commande, détail par OL).
  exports: [LogistiqueService],
})
export class LogistiqueModule {}
