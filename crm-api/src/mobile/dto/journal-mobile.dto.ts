import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { NIVEAUX_JOURNAL } from '../journal.utils';

export class EvenementJournalDto {
  @ApiProperty({ description: "Identifiant d'événement généré par l'appli (UUID) : idempotence" })
  @IsUUID()
  idApk!: string;

  @ApiProperty({ enum: NIVEAUX_JOURNAL })
  @IsIn(NIVEAUX_JOURNAL)
  niveau!: (typeof NIVEAUX_JOURNAL)[number];

  @ApiProperty({ example: 'synchro', description: '40 caractères max' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 40)
  type!: string;

  @ApiProperty({ description: 'Tronqué à 1000 caractères' })
  @IsString()
  @MaxLength(20000)
  message!: string;

  @ApiPropertyOptional({ description: 'Objet libre, assaini (clés sensibles retirées) et limité à 4 Ko' })
  @IsOptional()
  @IsObject()
  contexte?: Record<string, unknown>;

  @ApiProperty({ description: 'Heure du téléphone (ISO 8601)' })
  @IsDateString()
  survenuLe!: string;
}

export class JournalMobileDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/, { message: 'idAppareil invalide (8 à 64 caractères : lettres, chiffres, _ et -)' })
  idAppareil!: string;

  @ApiProperty({ example: '1.4.2' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 32)
  versionApp!: string;

  @ApiProperty({ type: [EvenementJournalDto], description: '1 à 100 événements' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => EvenementJournalDto)
  evenements!: EvenementJournalDto[];
}
