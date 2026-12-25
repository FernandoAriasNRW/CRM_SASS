import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { ButtonComponent } from '../../shared/ui/button.component';
import { InputComponent } from '../../shared/ui/input.component';
import { LabelComponent } from '../../shared/ui/label.component';
import { DrawerComponent } from '../../shared/ui/drawer.component';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  status: string;
  /** Uno de los valores de PRIORIDADES. El backend responde siempre con uno válido. */
  priority: string;
  estimatedHours: number;
  dueDate: string;
  /**
   * Cuándo empieza el trabajo, o nulo si no se ha dicho. El servidor no la deduce: una tarea
   * sin inicio se pinta en el Gantt como un hito en su vencimiento, no como una barra inventada.
   */
  startDate?: string | null;
  projectId: string;
  assigneeId: string;
  /** Tarea de la que ésta es subtarea, si lo es. */
  parentTaskId?: string | null;
  /** Progreso agregado que calcula el servidor; no se guarda en la tarea. */
  subtaskCount?: number;
  completedSubtaskCount?: number;
  /** Cuántas tareas bloquean a ésta y a cuántas bloquea ella. También los cuenta el servidor. */
  blockedByCount?: number;
  blocksCount?: number;
  /** Todas las personas responsables, la principal primero. `assigneeId` es la principal. */
  assignees?: string[];
  /** Progreso de la checklist; los puntos se piden aparte. */
  checklistTotal?: number;
  checklistDone?: number;
  /** Patrón de repetición, si la tarea es la plantilla de una serie. */
  recurrence?: Recurrence | null;
  /** Las etiquetas: ids del módulo de etiquetas (`GET /tags`). */
  tagIds?: string[];
}

/** Cada cuánto se repite una tarea. Las frecuencias las define el backend. */
export interface Recurrence {
  frequency: string;
  interval: number;
  nextOccurrence: string;
  endDate?: string | null;
}

/** Las claves son las que acepta el servidor (`RecurrencePattern.Frequencies`). */
export const FREQUENCIES = [
  { key: 'Daily', label: $localize`Cada día` },
  { key: 'Weekly', label: $localize`Cada semana` },
  { key: 'Monthly', label: $localize`Cada mes` },
] as const;

/** Un punto de la checklist. Llega ordenado por posición desde la API. */
export interface ChecklistItem {
  id: string;
  text: string;
  isDone: boolean;
  position: number;
}

/** Una tarea vista desde el panel de dependencias. */
export interface TaskDependencyRef {
  id: string;
  title: string;
  status: string;
  priority: string;
}

export interface TaskDependencies {
  blockedBy: TaskDependencyRef[];
  blocks: TaskDependencyRef[];
}

/**
 * Prioridades, en el orden de negocio que fija el backend (TaskPriority).
 *
 * Las claves son exactamente los valores que acepta la API: mandar 'urgent' en minúscula
 * la rechazaría, así que no se transforman en ningún punto.
 */
export const PRIORITIES = [
  { key: 'Urgent', label: $localize`Urgente`, icon: 'lucideAlertCircle', color: 'text-destructive' },
  // `text-warning` es el ámbar sólido (#f59f0a): sobre blanco da 2,13:1, menos de la mitad del
  // 4,5:1 que exige la WCAG, y aquí se pinta a 10 px. El tono «subtle-fg» es el que el sistema de
  // diseño reserva para texto sobre fondo claro, y va acompañado del icono, así que el color no es
  // lo único que distingue la prioridad. Lo detectó axe en el tablero.
  { key: 'High',   label: $localize`Alta`,    icon: 'lucideArrowUp',     color: 'text-warning-subtle-fg' },
  { key: 'Normal', label: $localize`Normal`,  icon: 'lucideMinus',       color: 'text-primary' },
  { key: 'Low',    label: $localize`Baja`,    icon: 'lucideArrowDown',   color: 'text-muted-foreground' },
] as const;

export const DEFAULT_PRIORITY = 'Normal';

@Component({
  selector: 'app-task-create-modal',
  standalone: true,
  imports: [FormsModule, ButtonComponent, InputComponent, LabelComponent, DrawerComponent],
  templateUrl: './task-create-modal.component.html',
})
export class TaskCreateModalComponent implements OnInit {
  /**
   * Los proyectos entre los que elegir. Los pasa la pantalla de Tareas, que ya los pide.
   *
   * Salían del store de NgRx, que sólo llena la pantalla de Proyectos: entrando directo a Tareas
   * la lista estaba vacía y, como el proyecto es obligatorio, no se podía crear ninguna tarea.
   */
  readonly projects = input.required<readonly { id: string; name: string }[]>();

  /** El proyecto cuyo tablero se está viendo, si es uno: sale ya elegido. */
  readonly initialProjectId = input('');

  readonly created = output<TaskItem>();
  readonly closed = output<void>();

  title = '';
  description = '';
  projectId = '';
  assigneeId = '';
  priority: string = DEFAULT_PRIORITY;
  estimatedHours = 1;
  dueDate = '';
  loading = signal(false);
  error = signal('');

  readonly priorities = PRIORITIES;

  private readonly api = inject(ApiService);

  ngOnInit(): void {
    this.projectId = this.initialProjectId();
  }

  submit(): void {
    if (!this.title.trim() || !this.projectId || !this.dueDate) {
      this.error.set($localize`Título, proyecto y fecha son requeridos`);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.api.post<TaskItem>('/tasks', {
      title: this.title,
      description: this.description,
      projectId: this.projectId,
      assigneeId: this.assigneeId || '00000000-0000-0000-0000-000000000000',
      priority: this.priority,
      estimatedHours: this.estimatedHours,
      dueDate: this.dueDate,
    }).subscribe({
      next: item => {
        this.created.emit(item);
        this.closed.emit();
      },
      error: () => {
        this.error.set($localize`Error al crear la tarea`);
        this.loading.set(false);
      },
    });
  }

  close(): void { this.closed.emit(); }
}
