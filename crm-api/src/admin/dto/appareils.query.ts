import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const STATUTS_APPAREIL = ['enRetard', 'versionObsolete', 'enErreur'] as const;

export class AppareilsQuery {
  @ApiPropertyOptional({ enum: STATUTS_APPAREIL })
  @IsOptional()
  @IsIn(STATUTS_APPAREIL)
  statut?: (typeof STATUTS_APPAREIL)[number];

  @ApiPropertyOptional({ description: "Nom ou identifiant de l'utilisateur, modèle" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
