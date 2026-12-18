import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

/** Plafond de sécurité d'un compteur kilométrique (évite les saisies aberrantes). */
export const KM_MAX = 2_000_000;

export class ReleveKilometrageDto {
  @ApiProperty({ minimum: 0, maximum: KM_MAX, description: 'Kilométrage relevé au compteur (entier)' })
  @IsInt({ message: 'Le kilométrage doit être un nombre entier.' })
  @Min(0, { message: 'Le kilométrage ne peut pas être négatif.' })
  @Max(KM_MAX, { message: 'Le kilométrage saisi est trop élevé.' })
  km!: number;
}
