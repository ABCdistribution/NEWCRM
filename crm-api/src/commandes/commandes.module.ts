import { Module } from '@nestjs/common';
import { LogistiqueModule } from '../logistique/logistique.module';
import { MailModule } from '../mail/mail.module';
import { CommandesController } from './commandes.controller';
import { CommandesService } from './commandes.service';
import { CommandesApkService } from './commandes-apk.service';
import { CdeExportService } from './cde-export.service';

@Module({
  imports: [MailModule, LogistiqueModule],
  controllers: [CommandesController],
  providers: [CommandesService, CommandesApkService, CdeExportService],
})
export class CommandesModule {}
