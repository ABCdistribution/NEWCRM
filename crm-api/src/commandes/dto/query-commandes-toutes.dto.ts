import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const FILTRES_LIVRAISON = ['EN_COURS', 'LIVREE', 'EN_RETARD', 'ANOMALIE'] as const;
export type FiltreLivraison = (typeof FILTRES_LIVRAISON)[number];

/** Paramètres de `GET /commandes/toutes` : liste unifiée CRM (commandes mobiles) + EDI (commandes ERP). */
export class QueryCommandesToutesDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page doit être un entier' })
  @Min(1, { message: 'page doit être au moins 1' })
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit doit être un entier' })
  @Min(1, { message: 'limit doit être au moins 1' })
  @Max(100, { message: 'limit ne peut pas dépasser 100' })
  limit?: number = 20;

  @ApiPropertyOptional({
    description:
      "Recherche : n° de commande (Minos, ERP, ou identifiant mobile), enseigne, code client, ville (CRM), raison sociale (EDI), nom du promoteur (CRM)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'search ne peut pas dépasser 100 caractères' })
  search?: string;

  @ApiPropertyOptional({
    enum: ['CRM', 'EDI'],
    description: 'Source : CRM = commande saisie dans le nouveau CRM (mobile), EDI = commande ERP. Absent = les deux.',
  })
  @IsOptional()
  @IsIn(['CRM', 'EDI'], { message: "origine doit valoir 'CRM' ou 'EDI'" })
  origine?: 'CRM' | 'EDI';

  @ApiPropertyOptional({
    enum: FILTRES_LIVRAISON,
    description:
      'Suivi de livraison (DeliveryFlow), commandes CRM comme EDI. Les commandes sans suivi et les commandes annulées sont écartées.',
  })
  @IsOptional()
  @IsIn(FILTRES_LIVRAISON, { message: 'livraison : filtre de livraison inconnu' })
  livraison?: FiltreLivraison;

  @ApiPropertyOptional({ description: 'mes=1 : uniquement les commandes de MON périmètre (comme GET /commandes)' })
  @IsOptional()
  @IsIn(['1'], { message: "mes doit valoir '1'" })
  mes?: '1';

  @ApiPropertyOptional({ description: "tous=1 : un promoteur lève la restriction à ses propres commandes (comme GET /commandes)" })
  @IsOptional()
  @IsIn(['1'], { message: "tous doit valoir '1'" })
  tous?: '1';
}
