import { Module } from '@nestjs/common';
import { LogistiqueModule } from '../logistique/logistique.module';
import { MailModule } from '../mail/mail.module';
import { CommandesController } from './commandes.controller';
import { CommandesService } from './commandes.service';
import { CommandesApkService } from './commandes-apk.service';
import { CommandesToutesService } from './commandes-toutes.service';
import { CdeExportService } from './cde-export.service';
import { CommandeRappelService } from './commande-rappel.service';

@Module({
  imports: [MailModule, LogistiqueModule],
  controllers: [CommandesController],
  providers: [CommandesService, CommandesApkService, CommandesToutesService, CdeExportService, CommandeRappelService],
})
export class CommandesModule {}
