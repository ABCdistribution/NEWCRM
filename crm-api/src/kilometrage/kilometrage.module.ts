import { Module } from '@nestjs/common';
import { KilometrageController } from './kilometrage.controller';
import { KilometrageService } from './kilometrage.service';

/**
 * Relais des relevés kilométriques de la flotte (système externe). Désactivé sans KILOMETRAGE_API_URL et CRM_API_KEY :
 * aucune requête, liste vide, envoi en 503.
 */
@Module({
  controllers: [KilometrageController],
  providers: [KilometrageService],
})
export class KilometrageModule {}
