import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { NiveauClassInterceptor } from './common/niveau-class.interceptor';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ClientsModule } from './clients/clients.module';
import { ArticlesModule } from './articles/articles.module';
import { CommandesModule } from './commandes/commandes.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { AdminModule } from './admin/admin.module';
import { PerformancesModule } from './performances/performances.module';
import { ObjectifsModule } from './objectifs/objectifs.module';
import { PlanningsModule } from './plannings/plannings.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SecteursModule } from './secteurs/secteurs.module';
import { VisitesModule } from './visites/visites.module';
import { RappelsModule } from './rappels/rappels.module';
import { QuestionnaireModule } from './questionnaire/questionnaire.module';
import { RaisonsAbsenceModule } from './raisons-absence/raisons-absence.module';
import { ProduitsIndispensablesModule } from './produits-indispensables/produits-indispensables.module';
import { CentralesModule } from './centrales/centrales.module';
import { PemModule } from './pem/pem.module';
import { PromosModule } from './promos/promos.module';
import { ImportModule } from './import/import.module';
import { ProspectionModule } from './prospection/prospection.module';
import { HealthModule } from './health/health.module';
import { NewsModule } from './news/news.module';
import { SearchModule } from './search/search.module';
import { LogistiqueModule } from './logistique/logistique.module';
import { KilometrageModule } from './kilometrage/kilometrage.module';
import { MobileModule } from './mobile/mobile.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('REDIS_HOST') ?? 'localhost',
          port: Number(config.get<string>('REDIS_PORT') ?? 6379),
        },
      }),
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    ClientsModule,
    ArticlesModule,
    CommandesModule,
    DashboardModule,
    AdminModule,
    PerformancesModule,
    ObjectifsModule,
    PlanningsModule,
    NotificationsModule,
    SecteursModule,
    VisitesModule,
    RappelsModule,
    QuestionnaireModule,
    RaisonsAbsenceModule,
    ProduitsIndispensablesModule,
    CentralesModule,
    PemModule,
    PromosModule,
    ProspectionModule,
    ImportModule,
    NewsModule,
    SearchModule,
    LogistiqueModule,
    KilometrageModule,
    MobileModule,
    HealthModule,
  ],
  providers: [{ provide: APP_INTERCEPTOR, useClass: NiveauClassInterceptor }],
})
export class AppModule {}
