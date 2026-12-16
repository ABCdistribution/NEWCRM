import { Controller, Get, Param, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@crm/database';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminService } from './admin.service';
import { ApkService } from './apk.service';
import { AppareilsService } from './appareils.service';
import { AppareilsQuery } from './dto/appareils.query';

/** Console d'administration (ABC Pilot) — lecture seule, réservée aux ADMIN. */
@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly apk: ApkService,
    private readonly appareils: AppareilsService,
  ) {}

  @Get('apercu')
  @ApiOperation({ summary: "Indicateurs de la vue d'ensemble : santé, comptes, cohérence de l'organisation, derniers imports" })
  apercu() {
    return this.admin.apercu();
  }

  @Get('organisation')
  @ApiOperation({ summary: 'Hiérarchie Région → Directeur → Chef de secteur → Promoteur et incohérences détectées' })
  organisation() {
    return this.admin.organisation();
  }

  @Get('appareils')
  @ApiOperation({ summary: 'Supervision des téléphones : liste, indicateurs et filtres (enRetard, versionObsolete, enErreur)' })
  listerAppareils(@Query() query: AppareilsQuery) {
    return this.appareils.lister(query);
  }

  @Get('apk')
  @ApiOperation({ summary: "Informations sur l'APK de crm-app déposé sur le serveur (disponible:false si absent)" })
  apkInfo() {
    return this.apk.info();
  }

  @Get('apk/telecharger')
  @ApiOperation({ summary: "Télécharge l'APK de crm-app (404 s'il est absent)" })
  async apkTelecharger() {
    const { flux, taille, nom } = await this.apk.ouvrir();
    return new StreamableFile(flux, {
      type: 'application/vnd.android.package-archive',
      disposition: `attachment; filename="${nom}"`,
      length: taille,
    });
  }

  @Get('apk/versions')
  @ApiOperation({ summary: "Versions de l'APK de crm-app conservées sur le serveur (5 dernières, la plus récente d'abord)" })
  apkVersions() {
    return this.apk.versions();
  }

  @Get('apk/telecharger/:nom')
  @ApiOperation({ summary: "Télécharge une version précise de l'APK (nom issu de apk/versions ; 404 sinon)" })
  async apkTelechargerVersion(@Param('nom') nomDemande: string) {
    const { flux, taille, nom } = await this.apk.ouvrirVersion(nomDemande);
    return new StreamableFile(flux, {
      type: 'application/vnd.android.package-archive',
      disposition: `attachment; filename="${nom}"`,
      length: taille,
    });
  }
}
