import { Controller, Get, Param, ParseUUIDPipe, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role, User } from '@crm/database';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RappelsService } from './rappels.service';

@ApiTags('rappels')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.DIRECTION, Role.DIRECTEUR_REGIONAL, Role.CHEF_SECTEUR, Role.COMMERCIAL, Role.ADV, Role.MARKETING)
@Controller('rappels/bordereaux')
export class RappelsController {
  constructor(private readonly rappels: RappelsService) {}

  @Get()
  @ApiOperation({ summary: "Bordereaux de retour des rappels produits du périmètre de l'appelant" })
  lister(@CurrentUser() me: User) {
    return this.rappels.lister(me);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Détail d’un bordereau avec ses lignes produits' })
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() me: User) {
    return this.rappels.detail(me, id);
  }

  @Get(':id/photo')
  @ApiOperation({ summary: 'Photo du bordereau' })
  async photo(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() me: User, @Res() res: Response) {
    const p = await this.rappels.photo(me, id);
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(p.nom)}"`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(p.donnees);
  }
}
