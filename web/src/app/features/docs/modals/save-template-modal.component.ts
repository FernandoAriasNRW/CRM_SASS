import { Component, inject, input, output, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideLayoutTemplate, lucideX } from '@ng-icons/lucide';
import { DocsService, type DocumentDto } from '../docs.service';

/**
 * Convierte un documento en plantilla reutilizable.
 *
 * Se lleva su propia llamada al servicio en lugar de emitir los datos al padre. Es lo que
 * hace que extraerlo sirva de algo: si sólo moviera el HTML, el componente de documentos
 * seguiría cargando con la lógica y sólo habría cambiado de sitio el desorden.
 */
@Component({
  selector: 'app-save-template-modal',
  standalone: true,
  imports: [FormsModule, NgIcon],
  viewProviders: [provideIcons({ lucideLayoutTemplate, lucideX })],
  template: `
    <div class="fixed inset-0 z-50 bg-foreground/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-guardar-plantilla"
           (keydown.escape)="closed.emit()"
           class="bg-card border border-border rounded-2xl shadow-2xl max-w-md w-full p-6">

        <div class="flex items-center justify-between mb-4">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-primary-subtle text-primary-subtle-fg flex items-center justify-center">
              <ng-icon name="lucideLayoutTemplate" class="w-4 h-4" aria-hidden="true" />
            </div>
            <h3 id="titulo-guardar-plantilla" class="text-base font-bold text-foreground" i18n>Guardar como plantilla</h3>
          </div>
          <button type="button" (click)="closed.emit()"
                  i18n-aria-label aria-label="Cerrar"
                  class="text-muted-foreground hover:text-foreground">
            <ng-icon name="lucideX" class="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <p class="text-xs text-muted-foreground mb-4" i18n>
          Convierte este documento en una plantilla que se puede reutilizar en la organización.
        </p>

        <div class="space-y-3">
          <div>
            <label for="plantilla-titulo" class="block text-xs font-medium text-muted-foreground mb-1" i18n>Título de la plantilla</label>
            <input id="plantilla-titulo" type="text" [(ngModel)]="title"
                   class="w-full px-3 py-2 text-sm bg-muted border border-border rounded-lg
                          focus:outline-none focus:ring-2 focus:ring-ring" />
          </div>

          <div>
            <label for="plantilla-descripcion" class="block text-xs font-medium text-muted-foreground mb-1" i18n>Descripción</label>
            <textarea id="plantilla-descripcion" rows="2" [(ngModel)]="description"
                      i18n-placeholder placeholder="Explica en pocas palabras para qué sirve esta plantilla…"
                      class="w-full px-3 py-2 text-sm bg-muted border border-border rounded-lg
                             focus:outline-none focus:ring-2 focus:ring-ring"></textarea>
          </div>
        </div>

        @if (error()) {
          <p role="alert" class="mt-3 text-xs text-destructive">{{ error() }}</p>
        }

        <div class="flex items-center justify-end gap-2 mt-6">
          <button type="button" (click)="closed.emit()"
                  class="px-4 py-2 text-xs font-medium text-muted-foreground hover:bg-muted rounded-lg
                         focus:outline-none focus:ring-2 focus:ring-ring" i18n>
            Cancelar
          </button>
          <button type="button" (click)="save()" [disabled]="saving()"
                  class="px-4 py-2 text-xs font-medium text-primary-foreground bg-primary rounded-lg shadow-sm
                         hover:bg-primary/90 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-ring">
            @if (saving()) { <ng-container i18n>Guardando…</ng-container> }
            @else { <ng-container i18n>Guardar plantilla</ng-container> }
          </button>
        </div>
      </div>
    </div>
  `,
})
export class SaveTemplateModalComponent {
  private readonly docsService = inject(DocsService);

  /** Documento de origen. El modal sólo se muestra cuando hay uno. */
  readonly document = input.required<DocumentDto>();

  readonly closed = output<void>();
  /** Se emite tras guardar, para que el padre recargue el listado. */
  readonly saved = output<void>();

  protected title = '';
  protected description = '';
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  constructor() {
    // Los campos se rellenan a partir del documento en cuanto llega, no en el padre:
    // así el modal es utilizable desde cualquier sitio sin preparar nada antes.
    effect(() => {
      const doc = this.document();
      this.title = $localize`Plantilla de ${doc.title}:documento:`;
      this.description = doc.description ?? '';
      this.error.set('');
    });
  }

  protected save(): void {
    if (!this.title.trim()) {
      this.error.set($localize`El título es obligatorio`);
      return;
    }

    this.saving.set(true);
    this.docsService
      .saveAsTemplate(this.document().id, {
        customTitle: this.title,
        description: this.description,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saved.emit();
        },
        // El error se muestra dentro del modal en lugar de un `alert`, que bloquea la
        // página y no dice en qué campo está el problema.
        error: () => {
          this.saving.set(false);
          this.error.set($localize`No se pudo guardar la plantilla. Inténtalo de nuevo.`);
        },
      });
  }
}
