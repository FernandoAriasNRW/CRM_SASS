import { HttpInterceptorFn } from '@angular/common/http';
import { currentLanguage } from '../language';

/**
 * Dice a la API en qué idioma está la pantalla, para que sus errores, avisos e informes lleguen en
 * el mismo.
 *
 * El navegador ya manda `Accept-Language`, pero con el idioma del sistema: quien usa la aplicación
 * en inglés en un ordenador en español leería los errores en español.
 */
export const languageInterceptor: HttpInterceptorFn = (req, next) =>
  next(req.clone({ setHeaders: { 'Accept-Language': currentLanguage() } }));
