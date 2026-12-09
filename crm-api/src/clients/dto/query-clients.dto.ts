import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { ModifieDepuisQuery } from '../../common/modifie-depuis';

export class QueryClientsDto extends ModifieDepuisQuery {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Recherche sur enseigne / raison sociale / codeAs400 / ville / code postal (tous les mots doivent se retrouver)' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: "Filtrer sur le portefeuille d'un code représentant (idCommercial1/2) — ignoré pour un COMMERCIAL (toujours scopé sur son propre code)",
  })
  @IsOptional()
  @IsString()
  repr?: string;

  @ApiPropertyOptional({
    description: 'enrich=1 : ajoute CA mois, Δ N-1, dernière visite, périodicité, CS, alertes, état par magasin',
  })
  @IsOptional()
  @IsString()
  enrich?: string;

  @ApiPropertyOptional({ description: "tous=1 : un commercial voit TOUS les magasins (décochage du filtre « Mes magasins »)" })
  @IsOptional()
  @IsString()
  tous?: string;

  @ApiPropertyOptional({
    description: 'actif=true : magasins actifs uniquement ; actif=false : magasins inactifs uniquement ; absent : tous',
    enum: ['true', 'false'],
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  actif?: 'true' | 'false';

  @ApiPropertyOptional({
    description: "mes=1 : uniquement les clients de MON périmètre (promoteur = ses clients, chef de secteur = ceux de ses promoteurs, directeur régional = sa région) ; sans effet pour les rôles sans périmètre (siège, direction, admin)",
  })
  @IsOptional()
  @IsIn(['1'])
  mes?: '1';

  @ApiPropertyOptional({ description: "Niveau (classe) du client : A++, A+, A à G (insensible à la casse), ou « aucun » pour les clients sans niveau", example: 'D' })
  @IsOptional()
  @Matches(/^([A-Ga-g]|A\+\+|A\+|a\+\+|a\+|aucun)$/, { message: 'niveau doit valoir A++, A+, A à G ou « aucun »' })
  niveau?: string;

  @ApiPropertyOptional({ description: 'avecAdresse=1 : uniquement les vrais points de vente (CP renseigné — exclut les pseudo-clients PLV)' })
  @IsOptional()
  @IsString()
  avecAdresse?: string;
}
