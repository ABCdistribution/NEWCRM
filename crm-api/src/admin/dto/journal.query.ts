import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

export class JournalQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: 'Liste séparée par des virgules : INFO,AVERTISSEMENT,ERREUR,PLANTAGE' })
  @IsOptional()
  @IsString()
  @Matches(/^(INFO|AVERTISSEMENT|ERREUR|PLANTAGE)(,(INFO|AVERTISSEMENT|ERREUR|PLANTAGE))*$/, { message: 'niveau invalide' })
  niveau?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  type?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  idAppareil?: string;

  @ApiPropertyOptional({ description: 'ISO 8601, sur recuLe' })
  @IsOptional()
  @IsDateString()
  depuis?: string;

  @ApiPropertyOptional({ description: 'ISO 8601, sur recuLe' })
  @IsOptional()
  @IsDateString()
  jusqua?: string;

  @ApiPropertyOptional({ description: 'Recherche dans le message' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 50, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
