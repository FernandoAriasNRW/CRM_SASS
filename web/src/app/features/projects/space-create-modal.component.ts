import { Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HierarchySignalStore } from '../../core/hierarchy-signal.store';
import { ButtonComponent } from '../../shared/ui/button.component';
import { DrawerComponent } from '../../shared/ui/drawer.component';
import { InputComponent } from '../../shared/ui/input.component';
import { LabelComponent } from '../../shared/ui/label.component';
import { ToastService } from '../../shared/services/toast.service';
import { errorMessage } from '../../shared/utils/error-message';
import { HierarchyService } from './hierarchy.service';

/** El mismo morado que lleva el primer espacio de la demostración. */
const DEFAULT_COLOR = '#8b5cf6';

/**
 * Alta de un espacio.
 *
 * Todo proyecto exige uno, y toda tarea un proyecto: sin este formulario una organización sin
 * datos no podía empezar desde la web.
 */
@Component({
  selector: 'app-space-create-modal',
  standalone: true,
  imports: [FormsModule, ButtonComponent, InputComponent, LabelComponent, DrawerComponent],
  templateUrl: './space-create-modal.component.html',
})
export class SpaceCreateModalComponent {
  private readonly hierarchy = inject(HierarchyService);
  private readonly hierarchyStore = inject(HierarchySignalStore);
  private readonly toast = inject(ToastService);

  readonly closed = output<void>();

  name = '';
  description = '';
  color = DEFAULT_COLOR;
  readonly loading = signal(false);
  readonly error = signal('');

  submit(): void {
    if (this.loading()) return;

    const name = this.name.trim();
    if (!name) {
      this.error.set($localize`El nombre es obligatorio`);
      return;
    }

    this.loading.set(true);
    this.error.set('');
    this.hierarchy.createSpace({ name, description: this.description.trim(), color: this.color }).subscribe({
      next: () => {
        // Se vuelve a pedir la lista en vez de añadir el nuevo: tras iniciar sesión puede no
        // haberse cargado todavía, y añadirlo a una lista vacía diría que es el único.
        this.hierarchyStore.loadHierarchy();
        this.toast.success($localize`Space creado: ${name}:name:`);
        this.closed.emit();
      },
      error: (response: unknown) => {
        this.error.set(errorMessage(response, $localize`Error al crear el space`));
        this.loading.set(false);
      },
    });
  }

  close(): void {
    this.closed.emit();
  }
}
