import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role, User } from '@crm/database';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MobileService } from './mobile.service';
import { EtatMobileDto } from './dto/etat-mobile.dto';
import { JournalMobileDto } from './dto/journal-mobile.dto';
import { JournalMobileService } from './journal.service';

/**
 * Remontée d'état de l'application mobile (supervision).
 * Périmètre : écriture strictement limitée à l'utilisateur du JWT (aucun userId accepté dans le corps).
 */
@ApiTags('mobile')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(
  Role.COMMERCIAL,
  Role.CHEF_SECTEUR,
  Role.DIRECTEUR_REGIONAL,
  Role.DIRECTION,
  Role.ADV,
  Role.MARKETING,
  Role.ADMIN,
)
@Controller('mobile')
export class MobileController {
  constructor(
    private readonly mobile: MobileService,
    private readonly journal: JournalMobileService,
  ) {}

  @Post('etat')
  @HttpCode(200)
  @ApiOperation({ summary: "L'appli remonte l'état du téléphone ; répond la version minimale exigée (ou null)" })
  etat(@Body() dto: EtatMobileDto, @CurrentUser() me: User) {
    return this.mobile.enregistrerEtat(me.id, dto);
  }

  @Post('journal')
  @HttpCode(200)
  @ApiOperation({ summary: "L'appli envoie son journal de suivi (1 à 100 événements, idempotent par idApk, 1000 par heure et par utilisateur)" })
  envoyerJournal(@Body() dto: JournalMobileDto, @CurrentUser() me: User) {
    return this.journal.enregistrer(me.id, dto);
  }
}
