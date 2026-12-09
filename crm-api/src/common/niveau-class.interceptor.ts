import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { convertirNiveauxDansReponse } from './niveau-class.util';

/** Filet global : aucune réponse JSON ne laisse sortir les noms internes de l'enum NiveauClass (A_PLUS_PLUS, A_PLUS). */
@Injectable()
export class NiveauClassInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map(convertirNiveauxDansReponse));
  }
}
