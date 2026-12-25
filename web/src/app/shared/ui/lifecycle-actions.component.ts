import { Component, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { lucideArchive, lucideArchiveRestore, lucideTrash2, lucideUndo2 } from '@ng-icons/lucide';
import { firstValueFrom, map } from 'rxjs';

import { ApiService } from '../../core/api.service';
import { errorMessage } from '../utils/error-message';
import { ShareButtonComponent } from './share-button.component';

/** Lo que se puede archivar y mandar a la papelera desde aquí. */
export type LifecycleKind = 'Task' | 'Ticket' | 'Project';

/** Lo que acaba de pasarle al elemento, para que la lista se recargue y la ficha se cierre. */
export type LifecycleChange = 'archived' | 'unarchived' | 'trashed' | 'restored';

const PATHS: Record<LifecycleKind, string> = { Task: '/tasks', Ticket: '/tickets', Project: '/projects' };

/**
 * Archivar, mandar a la papelera, restaurar y compartir una tarea, un ticket o un proyecto.
 *
 * La API existía y estaba probada, y el menú enseñaba «Archivado» y «Papelera», pero ningún
 * botón archivaba, borraba ni compartía: esas listas solo se llenaban desde la API.
 *
 * **Lo que ofrece depende de dónde se abrió la ficha**, que es el filtro de la URL: en la
 * papelera solo se restaura, en el archivo se desarchiva, y en el resto se archiva, se borra o se
 * comparte. Leerlo de la URL evita que cada lista tenga que pasarlo.
 *
 * Mandar a la papelera se confirma en el propio botón, no con un `confirm()` del navegador, como
 * en el resto de la aplicación.
 */
@Component({
  selector: 'app-lifecycle-actions',
  standalone: true,
  imports: [NgIconComponent, ShareButtonComponent],
  viewProviders: [provideIcons({ lucideArchive, lucideArchiveRestore, lucideTrash2, lucideUndo2 })],
  template: `
    <div class="relative flex items-center gap-1.5">
      @switch (context()) {
        @case ('trash') {
          <button type="button" [class]="buttonClass" [disabled]="busy()" (click)="run('restore', 'restored')">
            <ng-icon name="lucideUndo2" size="14" /><span i18n>Restaurar</span>
          </button>
        }
        @case ('archived') {
          <button type="button" [class]="buttonClass" [disabled]="busy()" (click)="run('unarchive', 'unarchived')">
            <ng-icon name="lucideArchiveRestore" size="14" /><span i18n>Desarchivar</span>
          </button>
        }
        @default {
          <app-share-button [kind]="kind()" [entityId]="entityId()" />
          <button type="button" [class]="buttonClass" [disabled]="busy()" (click)="run('archive', 'archived')">
            <ng-icon name="lucideArchive" size="14" /><span i18n>Archivar</span>
          </button>
        }
      }

      @if (context() !== 'trash') {
        @if (confirmingTrash()) {
          <span class="text-xs text-muted-foreground" i18n>¿Enviar a la papelera?</span>
          <button type="button" [class]="dangerClass" [disabled]="busy()" (click)="trash()" i18n>Sí, enviar</button>
          <button type="button" [class]="buttonClass" (click)="confirmingTrash.set(false)" i18n>Cancelar</button>
        } @else {
          <button type="button" [class]="dangerClass" [disabled]="busy()" (click)="confirmingTrash.set(true)">
            <ng-icon name="lucideTrash2" size="14" /><span i18n>Papelera</span>
          </button>
        }
      }
    </div>

    @if (error()) {
      <p class="text-xs text-destructive mt-1" role="alert">{{ error() }}</p>
    }
  `,
})
export class LifecycleActionsComponent {
  readonly kind = input.required<LifecycleKind>();
  readonly entityId = input.required<string>();
  readonly changed = output<LifecycleChange>();

  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);

  /** El filtro de la lista desde la que se abrió la ficha: `trash`, `archived` u otro. */
  readonly context = toSignal(this.route.queryParamMap.pipe(map(p => p.get('filter') ?? '')), { initialValue: '' });

  readonly busy = signal(false);
  readonly error = signal('');
  readonly confirmingTrash = signal(false);
  readonly buttonClass = 'px-3 py-1.5 rounded-lg border border-border text-xs font-medium hover:bg-accent transition-colors flex items-center gap-1.5 disabled:opacity-50';
  readonly dangerClass = 'px-3 py-1.5 rounded-lg border border-destructive/30 text-xs font-medium text-destructive-subtle-fg hover:bg-destructive-subtle transition-colors flex items-center gap-1.5 disabled:opacity-50';

  private get path(): string { return `${PATHS[this.kind()]}/${this.entityId()}`; }

  async run(action: 'archive' | 'unarchive' | 'restore', change: LifecycleChange): Promise<void> {
    await this.attempt(() => firstValueFrom(this.api.post<void>(`${this.path}/${action}`, {}, { silent: true })),
      $localize`No se pudo completar la acción.`);
    if (!this.error()) this.changed.emit(change);
  }

  /** Borrar es mandar a la papelera: `DELETE` ya no borra de verdad, y se puede restaurar. */
  async trash(): Promise<void> {
    await this.attempt(() => firstValueFrom(this.api.delete<void>(this.path, { silent: true })),
      $localize`No se pudo enviar a la papelera.`);
    this.confirmingTrash.set(false);
    if (!this.error()) this.changed.emit('trashed');
  }

  /** Corre una llamada y deja el motivo del fallo a la vista, junto a los botones. */
  private async attempt(call: () => Promise<unknown>, fallback: string): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await call();
    } catch (e) {
      this.error.set(errorMessage(e, fallback));
    } finally {
      this.busy.set(false);
    }
  }
}
