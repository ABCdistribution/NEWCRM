import { Module } from '@nestjs/common';
import { ClientsController, PeriodicitesController } from './clients.controller';
import { ClientsService } from './clients.service';
import { LogistiqueModule } from '../logistique/logistique.module';

@Module({
  imports: [LogistiqueModule],
  controllers: [ClientsController, PeriodicitesController],
  providers: [ClientsService],
})
export class ClientsModule {}
