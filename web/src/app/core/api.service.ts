import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { AuthSignalStore } from './auth-signal.store';
import { skipGlobalErrorToast } from './http-context';

/**
 * Opciones de una llamada suelta.
 *
 * `sinAviso` sirve para las peticiones cuyo error va a explicar quien las hace —junto al campo,
 * o con el nombre de lo que se revirtió—. Sin ella, el interceptor levanta además su propio
 * aviso y el mismo fallo se cuenta dos veces.
 */
export interface CallOptions {
  silent?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  /**
   * Relativa, para que la API sea siempre la del dominio desde el que se sirve la web.
   *
   * Aquí había `http://localhost:8080` escrito a mano, también en la versión de producción: desde
   * cualquier equipo que no fuera el servidor no se podía ni iniciar sesión. Quien reenvía `/api`
   * es nginx (`nginx.conf`) en la imagen y `proxy.conf.json` en desarrollo.
   */
  private readonly baseUrl = '/api/v1';

  constructor(
    private readonly http: HttpClient,
    private readonly authStore: AuthSignalStore
  ) {}

  /**
   * Sets the access token in the auth store.
   * Refresh token is handled via httpOnly cookie (not here).
   */
  setAccessToken(accessToken: string, expiresAt: Date): void {
    this.authStore.setAccessToken(accessToken, expiresAt);
  }

  /**
   * Gets the access token from the auth store.
   */
  private getAccessToken(): string | null {
    return this.authStore.getAccessToken();
  }

  /** Lo que se añade a una petición que se encarga de contar su propio error. */
  private context(options?: CallOptions) {
    return options?.silent ? { context: skipGlobalErrorToast() } : {};
  }

  get<T>(path: string, params?: Record<string, string | number | boolean | Date | null | undefined>, options?: CallOptions): Observable<T> {
    const httpParams: Record<string, any> = {};
    if (params) {
      Object.keys(params).forEach(key => {
        const val = params[key];
        if (val !== null && val !== undefined && val !== '') {
          httpParams[key] = val instanceof Date ? val.toISOString() : val;
        }
      });
    }

    return this.http.get<T>(`${this.baseUrl}${path}`, {
      params: httpParams,
      withCredentials: true, // Important: sends cookies automatically
      ...this.context(options)
    });
  }

  /**
   * Descarga un fichero, con su nombre.
   *
   * Existe porque `get` pide y devuelve JSON, y un `.xlsx` que pase por ahí llega convertido en
   * un objeto vacío sin dar ningún error. Se observa la respuesta entera —y no sólo el cuerpo—
   * para poder leer el nombre del fichero de la cabecera `Content-Disposition`: sin él, el
   * navegador guarda el fichero con el identificador de la exportación por nombre.
   */
  downloadFile(path: string, options?: CallOptions): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.baseUrl}${path}`, {
      responseType: 'blob',
      observe: 'response',
      withCredentials: true,
      ...this.context(options)
    });
  }

  /**
   * La dirección completa de un fichero guardado por el servidor.
   *
   * Lo que devuelve la subida es una ruta relativa —`/storage/…`—. Se guarda completa porque
   * acaba dentro del contenido de un documento, que también se exporta a un fichero suelto: ahí
   * una ruta relativa no apuntaría a ningún sitio.
   *
   * Una dirección absoluta se devuelve tal cual: cuando el almacenamiento es Cloudinary, lo que
   * llega ya es una URL completa a otro dominio.
   */
  /**
   * La dirección completa de un endpoint, para enseñársela a quien integra desde fuera: los
   * ejemplos de la entrada de tickets tienen que llevar la URL real, no una ruta relativa que en
   * la web del cliente apuntaría a su propio dominio.
   */
  apiUrl(path: string): string {
    return `${location.origin}${this.baseUrl}${path}`;
  }

  fileUrl(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;

    return `${location.origin}${path.startsWith('/') ? '' : '/'}${path}`;
  }

  post<T>(path: string, payload: unknown, options?: CallOptions): Observable<T> {
    return this.http.post<T>(`${this.baseUrl}${path}`, payload, {
      withCredentials: true, // Important: sends cookies automatically
      ...this.context(options)
    });
  }

  put<T>(path: string, payload: unknown, options?: CallOptions): Observable<T> {
    return this.http.put<T>(`${this.baseUrl}${path}`, payload, {
      withCredentials: true, // Important: sends cookies automatically
      ...this.context(options)
    });
  }

  patch<T>(path: string, payload: unknown, options?: CallOptions): Observable<T> {
    return this.http.patch<T>(`${this.baseUrl}${path}`, payload, {
      withCredentials: true, // Important: sends cookies automatically
      ...this.context(options)
    });
  }

  delete<T>(path: string, options?: CallOptions): Observable<T> {
    return this.http.delete<T>(`${this.baseUrl}${path}`, {
      withCredentials: true, // Important: sends cookies automatically
      ...this.context(options)
    });
  }
}
