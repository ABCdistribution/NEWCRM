import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { FORMAT_ID_DEMANDE } from './kilometrage.service';

/** Valide l'identifiant externe d'une demande (format strict, pas forcément un UUID). */
@Injectable()
export class ParseIdDemandePipe implements PipeTransform<string, string> {
  transform(valeur: string): string {
    if (typeof valeur !== 'string' || !FORMAT_ID_DEMANDE.test(valeur)) {
      throw new BadRequestException('Identifiant de demande invalide.');
    }
    return valeur;
  }
}
