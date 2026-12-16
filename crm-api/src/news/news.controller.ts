import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@crm/database';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { FICHIER_TAILLE_MAX, NewsService } from './news.service';
import { CreateNewsDto } from './dto/create-news.dto';
import { UpdateNewsDto } from './dto/update-news.dto';
import { ListNewsQuery } from './dto/list-news.query';
import { lireModifieDepuis } from '../common/modifie-depuis';

/** Tous les rôles : les news sont lisibles par tout utilisateur connecté. */
const TOUS_LES_ROLES = [
  Role.COMMERCIAL,
  Role.CHEF_SECTEUR,
  Role.DIRECTEUR_REGIONAL,
  Role.DIRECTION,
  Role.ADV,
  Role.MARKETING,
  Role.ADMIN,
];

/**
 * News du siège.
 *
 * Périmètre : les news sont GLOBALES (pas de filtrage utilisateur / secteur / région).
 * La restriction de lecture qui joue ici est la visibilité des brouillons : seuls MARKETING et ADMIN
 * les voient (liste et détail) ; les autres rôles ne reçoivent que les news publiées.
 * Écriture (créer, modifier, publier, supprimer) : MARKETING et ADMIN uniquement, vérifié côté serveur.
 */
@ApiTags('news')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('news')
export class NewsController {
  constructor(private readonly news: NewsService) {}

  @Get()
  @Roles(...TOUS_LES_ROLES)
  @ApiOperation({ summary: 'Liste paginée des news (brouillons visibles seulement par MARKETING / ADMIN)' })
  list(@Query() q: ListNewsQuery, @CurrentUser() user: { role: string }) {
    return this.news.list(user.role, q.page, q.pageSize, lireModifieDepuis(q.modifieDepuis));
  }

  @Get(':id')
  @Roles(...TOUS_LES_ROLES)
  @ApiOperation({ summary: 'Détail d’une news (404 pour un brouillon si non administrateur)' })
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: { role: string }) {
    return this.news.get(id, user.role);
  }

  @Post()
  @Roles(Role.ADMIN, Role.MARKETING)
  @ApiOperation({ summary: 'Créer une news (auteur = utilisateur connecté)' })
  create(@Body() dto: CreateNewsDto, @CurrentUser() user: { id: string }) {
    return this.news.create(dto, user.id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.MARKETING)
  @ApiOperation({ summary: 'Modifier / publier / dépublier une news' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNewsDto) {
    return this.news.update(id, dto);
  }

  @Post(':id/fichier')
  @Roles(Role.ADMIN, Role.MARKETING)
  @UseInterceptors(FileInterceptor('fichier', { limits: { fileSize: FICHIER_TAILLE_MAX, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Attacher (ou remplacer) le fichier d’une news : image JPEG / PNG / WebP / GIF ou PDF (multipart, champ « fichier », 10 Mo max)',
  })
  addFichier(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() fichier: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
  ) {
    if (!fichier) throw new BadRequestException('Aucun fichier reçu (champ « fichier »).');
    return this.news.setFichier(id, fichier);
  }

  @Delete(':id/fichier')
  @Roles(Role.ADMIN, Role.MARKETING)
  @ApiOperation({ summary: 'Retirer le fichier d’une news' })
  removeFichier(@Param('id', ParseUUIDPipe) id: string) {
    return this.news.retirerFichier(id);
  }

  @Get(':id/fichier')
  @Roles(...TOUS_LES_ROLES)
  @ApiOperation({ summary: 'Télécharger le fichier d’une news (404 si absent, news supprimée ou brouillon non visible)' })
  async getFichier(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: { role: string },
    @Res() res: Response,
  ) {
    const f = await this.news.getFichier(id, user.role);
    // Encodage RFC 5987 : encodeURIComponent laisse passer ' ( ) * qu'il faut aussi échapper.
    const nomEncode = encodeURIComponent(f.nom).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${nomEncode}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-cache');
    if (f.mime === 'application/pdf') res.setHeader('Content-Security-Policy', 'sandbox');
    res.send(Buffer.from(f.donnees));
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.MARKETING)
  @ApiOperation({ summary: 'Supprimer une news (suppression logique)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.news.remove(id);
  }
}
