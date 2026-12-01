import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigLogistique, LOGISTIQUE_CONFIG } from './logistique.config';
import { LogistiqueSyncService } from './logistique-sync.service';

/**
 * Planification de la synchro DeliveryFlow : même mécanisme que le job PEM et `RapportsService` (minuteur interne
 * `setInterval`, sans dépendance supplémentaire) : un passage 2 minutes après le démarrage, puis toutes les 10 minutes.
 * Rien n'est planifié tant que LOGISTIQUE_API_ACTIVE n'est pas « true ». Les passages ne se chevauchent pas
 * (voir `LogistiqueSyncService`).
 */
@Injectable()
export class LogistiquePlanificationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LogistiquePlanificationService.name);
  private minuteur?: NodeJS.Timeout;
  private demarrage?: NodeJS.Timeout;

  constructor(
    private readonly sync: LogistiqueSyncService,
    @Inject(LOGISTIQUE_CONFIG) private readonly config: ConfigLogistique,
  ) {}

  onModuleInit() {
    if (!this.config.actif) {
      this.logger.log(`Synchro logistique DeliveryFlow désactivée (${this.config.raison ?? 'non configurée'}).`);
      return;
    }
    this.logger.log(`Synchro logistique DeliveryFlow activée (flux : ${this.config.flux.join(', ')}) : un passage toutes les 10 minutes.`);
    this.demarrage = setTimeout(() => void this.lancer(), 120_000);
    this.demarrage.unref();
    this.minuteur = setInterval(() => void this.lancer(), 10 * 60_000);
    this.minuteur.unref();
  }

  onModuleDestroy() {
    if (this.demarrage) clearTimeout(this.demarrage);
    if (this.minuteur) clearInterval(this.minuteur);
  }

  private async lancer(): Promise<void> {
    try {
      await this.sync.synchroniser();
    } catch (e) {
      this.logger.error(`Synchro logistique : passage interrompu (${e instanceof Error ? e.name : 'inconnue'}).`);
    }
  }
}
