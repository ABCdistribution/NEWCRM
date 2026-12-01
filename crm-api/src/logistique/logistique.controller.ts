import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role, User } from '@crm/database';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ROLES_COMMANDES_VISITES } from '../common/roles.constants';
import { QueryLivraisonsDto } from './dto/query-livraisons.dto';
import { LogistiqueService } from './logistique.service';

/** Suivi logistique d'un magasin : mêmes rôles que les commandes (marketing exclu), périmètre vérifié par le service. */
@ApiTags('logistique')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...ROLES_COMMANDES_VISITES)
@Controller('clients')
export class LogistiqueClientsController {
  constructor(private readonly logistique: LogistiqueService) {}

  @Get(':id/livraisons')
  @ApiOperation({
    summary:
      'Livraisons DeliveryFlow du magasin (lecture seule) — 404 si le magasin est hors du périmètre de l\'appelant',
  })
  livraisons(@Param('id', ParseUUIDPipe) id: string, @Query() query: QueryLivraisonsDto, @CurrentUser() me: User) {
    return this.logistique.livraisonsDuClient(id, me, query.limit ?? 50);
  }
}

@ApiTags('logistique')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('logistique')
export class LogistiqueController {
  constructor(private readonly logistique: LogistiqueService) {}

  @Get('etat')
  @ApiOperation({ summary: 'État de la synchronisation DeliveryFlow : fraîcheur, dernière erreur, compteurs (ADMIN)' })
  etat() {
    return this.logistique.etat();
  }
}
