import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { StatutCommandeApk } from '@crm/database';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ModifieDepuisQuery } from '../../common/modifie-depuis';

export class QueryCommandesApkDto extends ModifieDepuisQuery {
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

  @ApiPropertyOptional({ description: 'Filtre sur un magasin' })
  @IsOptional()
  @IsUUID()
  clientId?: string;

  @ApiPropertyOptional({ enum: StatutCommandeApk, description: 'Filtre sur le statut (EN_ATTENTE ou VALIDEE)' })
  @IsOptional()
  @IsEnum(StatutCommandeApk)
  statut?: StatutCommandeApk;

  @ApiPropertyOptional({
    description: 'Recherche sur le magasin (enseigne, ville, code), le nom du promoteur ou l\'identifiant mobile de la commande',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description:
      "mes=1 : uniquement les commandes dont l'utilisateur est propriétaire, quel que soit son rôle (sans mes, un promoteur voit les siennes, un chef de secteur / directeur régional son périmètre, ADMIN · DIRECTION · ADV tout)",
  })
  @IsOptional()
  @IsIn(['1'])
  mes?: '1';

  @ApiPropertyOptional({
    description:
      "tous=1 : un promoteur lit toutes les commandes mobiles (bascule « Mes commandes / Toutes », lecture seule) ; sans effet pour les autres rôles",
  })
  @IsOptional()
  @IsIn(['1'])
  tous?: '1';
}
