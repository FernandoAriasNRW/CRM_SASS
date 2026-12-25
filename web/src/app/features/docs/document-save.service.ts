import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { ToastService } from '../../shared/services/toast.service';
import { DocsService } from './docs.service';
import { errorMessage } from '../../shared/utils/error-message';

/** Un cambio de página por mandar: el contenido entero, no un diferencial. */
export interface PageChange {
  pageId: string;
  title: string;
  content: string;
}

export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'conflict';

/**
 * El guardado automático del editor de documentos.
 *
 * Estaba dentro de `DocsComponent`, junto al editor, el árbol, la exportación y los comentarios:
 * 1265 líneas donde un cambio en cómo se guarda obligaba a leer cómo se pinta el árbol. Aquí queda
 * sólo lo que decide **cuándo** se manda algo y **qué se cuenta** de ello en la cabecera.
 *
 * Se registra en el componente (`providers`) y no en la raíz: el estado de guardado es de un
 * editor abierto, y compartirlo haría que abrir Documentos en otra ruta heredara el «guardado a
 * las 10:42» de la anterior.
 */
@Injectable()
export class DocumentSaveService implements OnDestroy {
  private readonly docsService = inject(DocsService);
  private readonly toast = inject(ToastService);

  /**
   * En qué punto está el guardado.
   *
   * <b>Antes la cabecera decía «Saved just now» y era una cadena escrita a mano</b>, pintada
   * siempre, sin relación con lo que contestara el servidor. Y el guardado se suscribía sin
   * manejador de error: si la petición fallaba —red, sesión caducada, error del servidor— no
   * ocurría nada. Se podía escribir media hora leyendo «guardado» y perderlo entero al recargar.
   */
  readonly state = signal<SaveState>('idle');

  /** Cuándo se guardó por última vez de verdad, para poder decir la hora en vez de «ahora». */
  readonly savedAt = signal<Date | null>(null);

  /** Lo escrito que aún espera a que se deje de teclear, y su reloj. */
  private waiting: PageChange | null = null;
  private pageTimer: ReturnType<typeof setTimeout> | undefined;

  /** El título del documento se guarda aparte, y con su propio respiro entre teclas. */
  private waitingTitle: { documentId: string; title: string } | null = null;
  private titleTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Lo que se está mandando y lo que va detrás.
   *
   * De una en una: dos guardados de la misma página a la vez pueden llegar cambiados de orden, y
   * se quedaría el texto viejo.
   */
  private sending: PageChange | null = null;
  private readonly queue: PageChange[] = [];

  /**
   * Lo último que no se pudo guardar **de cada página**. Con un solo hueco, guardar bien otra
   * página borraba el fallo de la primera y su texto se perdía sin avisar.
   */
  private readonly failed = new Map<string, PageChange>();

  /**
   * Lo escrito aquí en páginas que otra persona guardó antes. No se manda solo: reintentarlo sería
   * rechazado otra vez, y mandarlo a la fuerza borraría lo suyo. Espera a que la persona decida.
   */
  private readonly conflicts = new Map<string, PageChange>();

  /** El conflicto que hay que enseñar, si lo hay. */
  readonly conflict = signal<PageChange | null>(null);

  /** Sobre qué versión de cada página se está escribiendo: la última leída o guardada desde aquí. */
  private readonly versions = new Map<string, number>();

  private idleWaiters: (() => void)[] = [];

  /**
   * Apunta la versión de una página recién leída. Devuelve si es más nueva que la que se tenía.
   *
   * Con texto propio sin guardar no se apunta: ese texto se escribió sobre la versión anterior, y
   * darlo por escrito sobre la nueva borraría lo que la otra persona guardó, sin avisar.
   */
  trackVersion(pageId: string, version: number | undefined): boolean {
    if (version === undefined || this.unsaved(pageId)) return false;

    const known = this.versions.get(pageId);
    // Una lectura que salió antes que el último guardado llega con la versión vieja.
    if (known !== undefined && version <= known) return false;

    this.versions.set(pageId, version);
    return known !== undefined;
  }

  /**
   * Apunta un cambio de página para mandarlo cuando se deje de escribir.
   *
   * «Pendiente» se pone aquí, no al guardar: entre la última tecla y la petición pasa un segundo
   * entero, y durante ese segundo la cabecera decía «guardado» aunque hubiera cambios sin mandar.
   */
  queuePage(change: PageChange): void {
    if (this.conflicts.has(change.pageId)) {
      this.conflicts.set(change.pageId, change);
      this.showConflict();
      return;
    }

    // Un solo reloj para todas las páginas: si lo que esperaba era de otra, sale ya. Antes el
    // cambio nuevo lo sustituía y no se mandaba nunca.
    if (this.waiting && this.waiting.pageId !== change.pageId) this.flushPage();

    this.state.set('pending');
    this.waiting = change;
    clearTimeout(this.pageTimer);
    this.pageTimer = setTimeout(() => this.flushPage(), 1000);
  }

  queueDocumentTitle(documentId: string, title: string): void {
    if (this.waitingTitle && this.waitingTitle.documentId !== documentId) this.flushTitle();

    this.waitingTitle = { documentId, title };
    clearTimeout(this.titleTimer);
    this.titleTimer = setTimeout(() => this.flushTitle(), 700);
  }

  /** Manda ya lo que estuviera esperando: al cambiar de página, al salir o al soltar el editor. */
  flush(): void {
    this.flushPage();
    this.flushTitle();
  }

  /**
   * Espera a que no quede nada por mandar. Hay que hacerlo antes de volver a pedir las páginas: si
   * la lectura adelanta al guardado, devuelve el texto anterior.
   */
  whenIdle(): Promise<void> {
    this.flush();
    if (!this.sending) return Promise.resolve();
    return new Promise(resolve => this.idleWaiters.push(resolve));
  }

  /** Lo escrito en una página que el servidor todavía no tiene, si lo hay. */
  unsaved(pageId: string): PageChange | null {
    if (this.waiting?.pageId === pageId) return this.waiting;
    return this.queue.filter(change => change.pageId === pageId).at(-1)
      ?? (this.sending?.pageId === pageId ? this.sending : null)
      ?? this.conflicts.get(pageId)
      ?? this.failed.get(pageId)
      ?? null;
  }

  /** Si cerrar la pestaña ahora perdería algo. */
  hasUnsaved(): boolean {
    return !!(this.waiting || this.waitingTitle || this.sending || this.failed.size || this.conflicts.size);
  }

  /** Si hay algo que ya se intentó guardar y no se pudo. */
  hasFailed(): boolean {
    return this.failed.size > 0 || this.conflicts.size > 0;
  }

  /** Reintenta todo lo que no se pudo guardar. */
  retry(): void {
    for (const change of [...this.failed.values()]) {
      // Si después se ha escrito más, lo que va de camino ya lo incluye: mandar lo viejo detrás lo
      // dejaría encima de lo nuevo.
      if (this.unsaved(change.pageId) === change) this.enqueue(change);
    }
  }

  /** Resuelve un conflicto con lo escrito aquí: sustituye la versión que se acaba de leer. */
  overwrite(pageId: string, version: number | undefined): void {
    const change = this.conflicts.get(pageId);
    if (!change) return;

    this.conflicts.delete(pageId);
    this.showConflict();
    if (version !== undefined) this.versions.set(pageId, version);
    this.enqueue(change);
  }

  /**
   * Olvida lo pendiente de una página: porque se ha borrado, o porque lo escrito aquí ya está a
   * salvo en otro sitio.
   */
  discard(pageId: string): void {
    this.dropPending(pageId);
    const forgotten = [this.failed.delete(pageId), this.conflicts.delete(pageId)].some(Boolean);
    this.showConflict();
    if (forgotten && !this.sending) this.state.set(this.restingState('idle'));
  }

  /** Al salir de Documentos: lo del último segundo se manda en vez de tirarse. */
  ngOnDestroy(): void {
    this.flush();
  }

  private flushPage(): void {
    clearTimeout(this.pageTimer);
    const change = this.waiting;
    this.waiting = null;
    if (change) this.enqueue(change);
  }

  private flushTitle(): void {
    clearTimeout(this.titleTimer);
    const change = this.waitingTitle;
    this.waitingTitle = null;
    if (change) this.saveDocumentTitle(change.documentId, change.title);
  }

  private enqueue(change: PageChange): void {
    this.queue.push(change);
    if (!this.sending) this.sendNext();
  }

  /**
   * Manda el contenido al servidor y cuenta lo que pasa.
   *
   * El error no se traga: se enseña en la cabecera, se avisa una vez, y lo que no se pudo guardar
   * queda apartado para reintentarlo. Perder el texto de alguien porque caducó una sesión es el
   * peor fallo que puede tener un editor, y era el que tenía.
   */
  private sendNext(): void {
    const change = this.queue.shift();
    if (!change) {
      this.idleWaiters.forEach(resolve => resolve());
      this.idleWaiters = [];
      return;
    }

    this.sending = change;
    this.state.set('saving');

    const version = this.versions.get(change.pageId);
    this.docsService.updatePage(change.pageId, {
      title: change.title, content: change.content, ...(version !== undefined && { version })
    }).subscribe({
      next: (saved) => {
        if (saved?.version !== undefined) this.versions.set(change.pageId, saved.version);
        this.failed.delete(change.pageId);
        this.savedAt.set(new Date());
        this.finish();
      },
      error: (err) => {
        if (isVersionConflict(err)) {
          // Lo más nuevo que haya de esta página, que puede haberse escrito mientras se mandaba.
          this.conflicts.set(change.pageId, this.unsaved(change.pageId) ?? change);
          this.dropPending(change.pageId);
          this.failed.delete(change.pageId);
          this.showConflict();
          this.finish();
          return;
        }

        // Se guarda lo que falló, no lo que hay ahora en el editor: si alguien cambia de página
        // tras el fallo, el reintento tiene que mandar el texto que no llegó, no el de la página
        // nueva.
        this.failed.set(change.pageId, change);

        this.toast.error(
          $localize`No se pudo guardar`,
          $localize`Los cambios siguen en pantalla. Vuelve a intentarlo desde la cabecera.`);

        console.error('No se pudo guardar la página', err);
        this.finish();
      }
    });
  }

  /** Cierra un envío. «Guardado» sólo se dice cuando no queda nada pendiente ni fallido. */
  private finish(): void {
    this.sending = null;
    this.state.set(this.restingState('saved'));
    this.sendNext();
  }

  /** El estado cuando no se está mandando nada; `clean` es el que toca si no queda nada por resolver. */
  private restingState(clean: SaveState): SaveState {
    if (this.conflicts.size) return 'conflict';
    if (this.failed.size) return 'error';
    return this.waiting ? 'pending' : clean;
  }

  private showConflict(): void {
    this.conflict.set(this.conflicts.values().next().value ?? null);
  }

  /** Quita de la espera y de la cola lo que hubiera de una página. */
  private dropPending(pageId: string): void {
    if (this.waiting?.pageId === pageId) {
      clearTimeout(this.pageTimer);
      this.waiting = null;
    }
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i].pageId === pageId) this.queue.splice(i, 1);
    }
  }

  private saveDocumentTitle(documentId: string, title: string): void {
    const trimmed = title.trim();
    // Un título vacío lo rechaza el servidor. Se deja de mandar en vez de enseñar un error por
    // cada tecla mientras alguien borra el título para escribir otro.
    if (!trimmed) return;

    this.docsService.renameDocument(documentId, { title: trimmed }).subscribe({
      next: () => this.savedAt.set(new Date()),
      error: (err) => {
        this.state.set('error');
        this.toast.error($localize`No se pudo renombrar el documento`, errorMessage(err, ''));
        console.error('No se pudo renombrar el documento', err);
      }
    });
  }
}

/** El 409 lo usan más reglas; el código es lo que dice que otra persona guardó antes. */
function isVersionConflict(err: unknown): boolean {
  return err instanceof HttpErrorResponse && err.status === 409
    && (err.error as { code?: string } | null)?.code === 'page-version-conflict';
}
