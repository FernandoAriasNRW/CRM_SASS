import { Injectable, inject } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { LanguageService } from '../../core/language.service';
import { HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface DocumentDto {
  id: string;
  title: string;
  description: string;
  type: number; // 1: List, 2: Wiki, 3: MeetingNote, 4: Template
  ownerId: string;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface CreateDocumentRequest {
  title: string;
  description: string;
  type: number;
  teamId?: string | null;
  projectId?: string | null;
  initialContent?: string | null;
}

export interface PageDto {
  id: string;
  documentId: string;
  parentPageId?: string;
  title: string;
  content: string;
  order: number;
  /** Sobre qué versión se escribe. Se devuelve al guardar, para no borrar lo que guardó otra persona. */
  version?: number;
  subPages?: PageDto[];
}

export interface CreatePageRequest {
  parentPageId?: string;
  title: string;
}

export interface UpdatePageRequest {
  title: string;
  content: string;
  version?: number;
}

/** Lo que contesta un guardado: la versión que hay que mandar en el siguiente. */
export interface PageSaveDto {
  version: number;
}

/** Una anotación: dónde está pegado un comentario en línea. El hilo se pide a `/comments`. */
export interface AnnotationDto {
  id: string;
  documentId: string;
  pageId: string;
  quotedText: string;
  createdBy: string;
  createdAtUtc: string;
  resolvedAtUtc: string | null;
}

export interface RenameDocumentRequest {
  title: string;
  description?: string | null;
}

export interface MovePageRequest {
  parentPageId?: string | null;
  order: number;
}

export interface SaveAsTemplateRequest {
  customTitle?: string;
  description?: string;
}

export interface CreateFromTemplateRequest {
  templateKey?: string;
  templateDocumentId?: string;
  customTitle?: string;
  /**
   * El idioma del contenido de las plantillas del sistema. Lo pone el servicio, no quien llama:
   * el servidor no puede saber en qué idioma está la aplicación —el del navegador no es el que
   * se eligió—, y cada paquete compilado sí lo sabe con certeza.
   */
  language?: string;
}

/** Cuánto se ha usado una plantilla en este inquilino. Ver `plantillas.ts`. */
export interface TemplateUsageDto {
  key: string;
  count: number;
  lastUsedAtUtc: string;
}

export interface ImportDocumentRequest {
  title: string;
  content: string;
  type?: number;
}

/**
 * Para las peticiones cuyo fallo cuenta quien las llama: sin esto, el interceptor avisaba también, y
 * cada fallo salía dos veces.
 */
const SILENT = { silent: true } as const;

@Injectable({
  providedIn: 'root'
})
export class DocsService {
  private api = inject(ApiService);
  private language = inject(LanguageService);
  private endpoint = '/docs';

  /**
   * Los documentos de la lista. `filter` es el del menú lateral —`mine`, `shared`, `archived`,
   * `trash`— y lo aplica el servidor: antes no se mandaba y esas entradas enseñaban todos.
   */
  getDocuments(filter: string | null = null): Observable<DocumentDto[]> {
    return this.api.get<DocumentDto[]>(this.endpoint, filter ? { filter } : undefined);
  }

  /** Archivar, desarchivar o sacar de la papelera. Mandar a la papelera es borrar. */
  changeArchiveState(id: string, action: 'archive' | 'unarchive' | 'restore'): Observable<void> {
    return this.api.post<void>(`${this.endpoint}/${id}/${action}`, {}, SILENT);
  }

  createDocument(req: CreateDocumentRequest): Observable<string> {
    return this.api.post<string>(this.endpoint, req).pipe(map(cleanId));
  }

  getPages(documentId: string): Observable<PageDto[]> {
    return this.api.get<PageDto[]>(`${this.endpoint}/${documentId}/pages`);
  }

  createPage(documentId: string, req: CreatePageRequest): Observable<string> {
    return this.api.post<string>(`${this.endpoint}/${documentId}/pages`, req, SILENT);
  }

  updatePage(pageId: string, req: UpdatePageRequest): Observable<PageSaveDto | null> {
    return this.api.put<PageSaveDto | null>(`${this.endpoint}/pages/${pageId}`, req, SILENT);
  }

  renameDocument(documentId: string, req: RenameDocumentRequest): Observable<void> {
    return this.api.put<void>(`${this.endpoint}/${documentId}`, req, SILENT);
  }

  movePage(pageId: string, req: MovePageRequest): Observable<void> {
    return this.api.put<void>(`${this.endpoint}/pages/${pageId}/move`, req, SILENT);
  }

  /**
   * Descarga el HTML del documento, con la sesión puesta.
   *
   * Antes se abría la URL en una pestaña nueva, y una pestaña nueva no lleva la cabecera de
   * sesión: el endpoint la exige, así que el botón devolvía 401 siempre. `descargarFichero` ya
   * hacía esto bien para los informes; aquí sólo se reutiliza.
   */
  exportHtml(documentId: string): Observable<HttpResponse<Blob>> {
    return this.api.downloadFile(`${this.endpoint}/${documentId}/export`, SILENT);
  }

  deleteDocument(documentId: string): Observable<void> {
    return this.api.delete<void>(`${this.endpoint}/${documentId}`, SILENT);
  }

  deletePage(documentId: string, pageId: string): Observable<void> {
    return this.api.delete<void>(`${this.endpoint}/pages/${pageId}`, SILENT);
  }

  saveAsTemplate(documentId: string, req: SaveAsTemplateRequest): Observable<string> {
    return this.api.post<string>(`${this.endpoint}/${documentId}/save-as-template`, req);
  }

  createFromTemplate(req: CreateFromTemplateRequest): Observable<string> {
    return this.api.post<string>(
      `${this.endpoint}/from-template`, { ...req, language: this.language.actual }).pipe(map(cleanId));
  }

  /**
   * Sube un fichero y devuelve su dirección.
   *
   * `POST /docs/upload` existía desde el principio con su handler y su servicio de almacenamiento,
   * y **no lo llamaba nadie**: este método no existía.
   */
  uploadFile(file: File): Observable<{ url: string }> {
    const body = new FormData();
    body.append('file', file, file.name);

    return this.api.post<{ url: string }>(`${this.endpoint}/upload`, body, SILENT).pipe(
      // La dirección se completa aquí, donde entra el dato, y no en cada sitio que la use: lo que
      // se guarda dentro del documento tiene que poder abrirse desde cualquier parte.
      map(response => ({ url: this.api.fileUrl(response.url) })));
  }

  getPageAnnotations(pageId: string): Observable<AnnotationDto[]> {
    return this.api.get<AnnotationDto[]>(`${this.endpoint}/pages/${pageId}/annotations`);
  }

  createAnnotation(pageId: string, quotedText: string): Observable<string> {
    return this.api.post<string>(`${this.endpoint}/pages/${pageId}/annotations`, { quotedText: quotedText }, SILENT)
      .pipe(map(cleanId));
  }

  resolveAnnotation(anotacionId: string, isResolved: boolean): Observable<void> {
    return this.api.put<void>(`${this.endpoint}/annotations/${anotacionId}/resolve`, { isResolved: isResolved }, SILENT);
  }

  deleteAnnotation(anotacionId: string): Observable<void> {
    return this.api.delete<void>(`${this.endpoint}/annotations/${anotacionId}`, SILENT);
  }

  getTemplateUsages(): Observable<TemplateUsageDto[]> {
    return this.api.get<TemplateUsageDto[]>(`${this.endpoint}/templates/usage`);
  }

  importDocument(req: ImportDocumentRequest): Observable<string> {
    return this.api.post<string>(`${this.endpoint}/import`, req).pipe(map(cleanId));
  }
}

/**
 * Normaliza el identificador que devuelve la API al crear un documento.
 *
 * Llega como cadena entrecomillada —`"abc-123"` con las comillas dentro del valor— y a
 * veces envuelto en un objeto. Cada punto de creación repetía la misma limpieza; ahora se
 * hace una vez, donde entra el dato, y quien lo consume recibe un id ya utilizable.
 *
 * Lo correcto sería que la API devolviera JSON bien formado. Mientras no lo haga, este es
 * el único sitio que hay que cambiar.
 */
function cleanId(value: unknown): string {
  if (typeof value === 'string') {
    return value.replace(/["']/g, '');
  }
  const obj = value as { value?: string; id?: string } | null;
  return obj?.value ?? obj?.id ?? String(value);
}
