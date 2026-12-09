import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';

/** État remonté par l'appli mobile. L'utilisateur vient toujours du JWT, jamais du corps. */
export class EtatMobileDto {
  @ApiProperty({ description: "Identifiant d'installation stable (8 à 64 caractères)" })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/, { message: 'idAppareil invalide (8 à 64 caractères : lettres, chiffres, _ et -)' })
  idAppareil!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  modele?: string;

  @ApiPropertyOptional({ example: 'Android 14' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  systeme?: string;

  @ApiProperty({ example: '1.4.2' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 32)
  @Matches(/^\d+(\.\d+){0,3}([+-][\w.]+)?$/, { message: 'versionApp invalide (attendu x.y.z)' })
  versionApp!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  buildApp?: number;

  @ApiPropertyOptional({ description: 'Dernière synchronisation réussie (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  derniereSynchroAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  visitesEnAttente?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  commandesEnAttente?: number;

  @ApiPropertyOptional({ description: 'Tronquée à 500 caractères côté serveur' })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  derniereErreur?: string;
}
