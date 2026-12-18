import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role, User } from '@crm/database';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ReleveKilometrageDto } from './dto/releve-kilometrage.dto';
import { KilometrageService } from './kilometrage.service';
import { ParseIdDemandePipe } from './parse-id-demande.pipe';

/**
 * Relevés kilométriques des véhicules du promoteur connecté. Périmètre : l'utilisateur lui-même (son login vient
 * toujours du compte en base, jamais du client).
 */
@ApiTags('kilometrage')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.COMMERCIAL, Role.CHEF_SECTEUR, Role.DIRECTEUR_REGIONAL)
@Controller('kilometrage')
export class KilometrageController {
  constructor(private readonly kilometrage: KilometrageService) {}

  @Get('demandes')
  @ApiOperation({ summary: 'Relevés kilométriques à faire (un par véhicule) ; liste vide si désactivé ou sans campagne' })
  demandes(@CurrentUser() me: User) {
    return this.kilometrage.demandes(me);
  }

  @Post('demandes/:id/releve')
  @ApiOperation({ summary: 'Enregistre le kilométrage d\'un véhicule (503 si la fonctionnalité est désactivée)' })
  releve(@Param('id', ParseIdDemandePipe) id: string, @Body() dto: ReleveKilometrageDto, @CurrentUser() me: User) {
    return this.kilometrage.releve(id, dto.km, me);
  }
}
