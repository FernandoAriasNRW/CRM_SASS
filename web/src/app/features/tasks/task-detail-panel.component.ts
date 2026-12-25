import { Component, inject, input, output, signal, OnInit, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, type Observable } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { ToastService } from '../../shared/services/toast.service';
import { BadgeComponent, type BadgeVariant } from '../../shared/ui/badge.component';
import { AvatarComponent } from '../../shared/ui/avatar.component';
import { SkeletonComponent } from '../../shared/ui/skeleton.component';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  lucideX, lucideCheck, lucideCalendar, lucideClock, lucideUser,
  lucideTag, lucideFlag, lucideMessageSquare,
  lucideSmile, lucideSend, lucideChevronDown, lucideAlertCircle,
  lucideArrowUp, lucideMinus, lucideArrowDown, lucideLoader2,
  lucideBan, lucideArrowRight, lucideRepeat
} from '@ng-icons/lucide';
import { DrawerComponent } from '../../shared/ui/drawer.component';
import {
  PRIORITIES, DEFAULT_PRIORITY,
  FREQUENCIES,
  type TaskItem, type TaskDependencies, type TaskDependencyRef, type ChecklistItem, type Recurrence,
} from './task-create-modal.component';
import { TagFieldComponent } from '../../shared/ui/tag-field.component';
import { UsersService, type TenantUser } from '../../core/users.service';
import { CustomFieldsFormComponent } from '../../shared/ui/custom-fields-form.component';
import { CommentsComponent } from '../../shared/ui/comments.component';
import { MentionedInComponent } from '../../shared/ui/mentioned-in.component';
import { AttachedDocumentsComponent } from './attached-documents.component';
import { TASK_STATUSES, taskStatusBadge, taskStatusLabel } from './task-vocabulary';

/** Los dos estados entre los que alterna el check de una subtarea. Los define el backend. */
const COMPLETED_STATUS = 'Done';
const INITIAL_STATUS = 'To Do';

import { LifecycleActionsComponent, type LifecycleChange } from '../../shared/ui/lifecycle-actions.component';
import { errorMessage } from '../../shared/utils/error-message';

/**
 * Para las peticiones que cuentan su propio fallo: sin esto, el interceptor avisaba también, y
 * cada fallo salía dos veces.
 */
const SILENT = { silent: true } as const;

@Component({
  selector: 'app-task-detail-panel',
  standalone: true,
  imports: [LifecycleActionsComponent, AttachedDocumentsComponent, MentionedInComponent, FormsModule, BadgeComponent, AvatarComponent, NgIconComponent, SkeletonComponent, DrawerComponent, CustomFieldsFormComponent, CommentsComponent, TagFieldComponent],
  viewProviders: [provideIcons({
    lucideX, lucideCheck, lucideCalendar, lucideClock, lucideUser,
    lucideTag, lucideFlag, lucideMessageSquare,
    lucideSmile, lucideSend, lucideChevronDown, lucideAlertCircle,
    lucideArrowUp, lucideMinus, lucideArrowDown, lucideLoader2,
    lucideBan, lucideArrowRight, lucideRepeat
  })],
  templateUrl: './task-detail-panel.component.html',
})
export class TaskDetailPanelComponent implements OnInit {
  readonly task = input.required<TaskItem>();
  readonly closed = output<void>();
  readonly updated = output<TaskItem>();
  /** Archivada, a la papelera o restaurada: la lista se recarga y la ficha se cierra. */
  readonly lifecycleChanged = output<LifecycleChange>();

  /**
   * Los cambios mandados que aún no han respondido, y si se pidió cerrar mientras tanto. Cerrar
   * destruye la ficha, y lo que emite después se pierde: el cambio quedaba guardado y el tablero no
   * lo reflejaba hasta recargar.
   */
  private pendingSaves = 0;
  private closeRequested = false;

  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly users = inject(UsersService);

  /**
   * Responsables de la tarea. El orden que llega de la API no significa nada, así que quién es
   * el principal se sabe comparando con `principal`, no por la posición.
   */
  /** Los ids de las etiquetas de la tarea. */
  readonly tagIds = signal<string[]>([]);
  assignees = signal<string[]>([]);
  principal = signal('');
  chosenUser = '';

  // Estado editable local
  title = '';
  description = '';
  status = '';
  priority: string = DEFAULT_PRIORITY;
  dueDate = '';
  estimatedHours = 0;
  saving = signal(false);
  subtasks = signal<TaskItem[]>([]);
  loadingSubtasks = signal(false);
  creatingSubtask = signal(false);
  newSubtaskTitle = '';
  readonly frequencies = FREQUENCIES;
  recurrence = signal<Recurrence | null>(null);
  chosenFrequency = '';
  chosenInterval = 1;
  checklist = signal<ChecklistItem[]>([]);
  loadingChecklist = signal(false);
  newChecklistItemText = '';
  dependencies = signal<TaskDependencies>({ blockedBy: [], blocks: [] });
  loadingDependencies = signal(false);
  blockerCandidates = signal<TaskItem[]>([]);
  chosenBlocker = '';
  activeTab = signal<'comments' | 'activity'>('comments');

  readonly priorities = PRIORITIES;
  readonly statuses = TASK_STATUSES;

  readonly currentPriority = computed(() =>
    PRIORITIES.find(p => p.key === this.priority) ?? PRIORITIES[2]
  );

  statusBadge(s: string): BadgeVariant { return taskStatusBadge(s); }

  readonly statusLabel = taskStatusLabel;

  ngOnInit(): void {
    const t = this.task();
    this.title = t.title;
    this.description = t.description ?? '';
    this.status = t.status;
    this.priority = t.priority ?? DEFAULT_PRIORITY;
    this.dueDate = t.dueDate ?? '';
    this.estimatedHours = t.estimatedHours ?? 0;
    this.tagIds.set(t.tagIds ?? []);
    this.assignees.set(t.assignees ?? (t.assigneeId ? [t.assigneeId] : []));
    this.principal.set(t.assigneeId ?? '');
    if (!this.isSubtask()) this.loadSubtasks();
    this.loadDependencies();
    this.loadChecklist();
    this.recurrence.set(t.recurrence ?? null);
    this.chosenFrequency = t.recurrence?.frequency ?? '';
    this.chosenInterval = t.recurrence?.interval ?? 1;
    if (!this.users.users().length) this.users.loadTenantUsers().subscribe();
  }

  /**
   * Pone o cambia la repetición.
   *
   * No se manda fecha de arranque: el servidor toma la fecha límite de la tarea, que es la que
   * el usuario ya eligió. Preguntarla otra vez sería preguntar dos veces lo mismo.
   */
  saveRecurrence(): void {
    if (!this.chosenFrequency) return;

    const interval = Math.max(1, Math.floor(this.chosenInterval || 1));

    this.track(this.api.put(`/tasks/${this.task().id}/recurrence`, {
      frequency: this.chosenFrequency,
      interval: interval,
    }, SILENT)).subscribe({
      next: () => {
        // Se relee para mostrar la próxima ocurrencia que calculó el servidor, en lugar de
        // adivinarla aquí y arriesgarse a pintar una fecha distinta de la guardada.
        this.reloadRecurrence();
        this.toast.success($localize`Repetición guardada`, this.recurrenceText(this.chosenFrequency, interval));
      },
      error: response => this.toast.error(
        $localize`No se pudo guardar la repetición`, this.serverMessage(response)),
    });
  }

  clearRecurrence(): void {
    this.track(this.api.delete(`/tasks/${this.task().id}/recurrence`, SILENT)).subscribe({
      next: () => {
        this.recurrence.set(null);
        this.chosenFrequency = '';
        this.chosenInterval = 1;
        this.updated.emit({ ...this.task(), recurrence: null });
      },
      error: response => this.toast.error($localize`No se pudo quitar la repetición`, this.serverMessage(response)),
    });
  }

  private reloadRecurrence(): void {
    this.track(this.api.get<TaskItem>(`/tasks/${this.task().id}`)).subscribe({
      next: task => {
        this.recurrence.set(task.recurrence ?? null);
        this.updated.emit({ ...this.task(), recurrence: task.recurrence ?? null });
      },
    });
  }

  recurrenceText(frequency: string, interval: number): string {
    const label = FREQUENCIES.find(f => f.key === frequency)?.label ?? frequency;
    return interval > 1 ? `${label} × ${interval}` : label;
  }

  readonly doneItems = computed(() => this.checklist().filter(p => p.isDone).length);

  loadChecklist(): void {
    this.loadingChecklist.set(true);
    this.api.get<ChecklistItem[]>(`/tasks/${this.task().id}/checklist`, undefined, SILENT).subscribe({
      next: items => {
        this.checklist.set(items ?? []);
        this.loadingChecklist.set(false);
      },
      error: response => {
        this.loadingChecklist.set(false);
        this.toast.error($localize`No se pudo cargar la checklist`, this.serverMessage(response));
      },
    });
  }

  addChecklistItem(): void {
    const text = this.newChecklistItemText.trim();
    if (!text) return;

    this.track(this.api.post<ChecklistItem>(`/tasks/${this.task().id}/checklist`, { text }, SILENT)).subscribe({
      next: item => {
        this.checklist.update(current => [...current, item]);
        this.newChecklistItemText = '';
        this.toastChecklist();
      },
      error: response => this.toast.error(
        $localize`No se pudo añadir el punto`, this.serverMessage(response)),
    });
  }

  /**
   * Marca o desmarca un punto. Se pinta antes de que responda el servidor y se revierte si lo
   * rechaza, igual que en subtareas, prioridad y tableros.
   */
  toggleChecklistItem(item: ChecklistItem): void {
    const updated = !item.isDone;
    this.checklist.update(current => current.map(p => p.id === item.id ? { ...p, isDone: updated } : p));
    this.toastChecklist();

    this.track(this.api.patch(`/tasks/${this.task().id}/checklist/${item.id}`, { isDone: updated }, SILENT)).subscribe({
      error: response => {
        this.checklist.update(current => current.map(p => p.id === item.id ? { ...p, isDone: !updated } : p));
        this.toastChecklist();
        this.toast.error($localize`No se pudo actualizar el punto`, this.serverMessage(response));
      },
    });
  }

  removeChecklistItem(item: ChecklistItem): void {
    this.track(this.api.delete(`/tasks/${this.task().id}/checklist/${item.id}`, SILENT)).subscribe({
      next: () => {
        this.checklist.update(current => current.filter(p => p.id !== item.id));
        this.toastChecklist();
      },
      error: response => this.toast.error($localize`No se pudo quitar el punto`, this.serverMessage(response)),
    });
  }

  private toastChecklist(): void {
    this.updated.emit({
      ...this.task(),
      checklistTotal: this.checklist().length,
      checklistDone: this.doneItems(),
    });
  }

  /** Nombre de una persona, o su identificador recortado si aún no está cargada. */
  nameOf(userId: string): string {
    return this.users.getUser(userId)?.name ?? `${userId.slice(0, 8)}…`;
  }

  avatarOf(userId: string): string {
    return this.users.getUser(userId)?.avatarUrl ?? '';
  }

  esPrincipal(userId: string): boolean { return userId === this.principal(); }

  /** Quien todavía no es responsable. Sólo esas personas se pueden añadir. */
  readonly assigneeCandidates = computed<TenantUser[]>(() => {
    const alreadyThere = new Set(this.assignees());
    return this.users.users().filter(u => !alreadyThere.has(u.id));
  });

  addAssignee(): void {
    const who = this.chosenUser;
    if (!who) return;

    this.track(this.api.post(`/tasks/${this.task().id}/assignees`, { userId: who }, SILENT)).subscribe({
      next: () => {
        this.assignees.update(current => [...current, who]);
        this.chosenUser = '';
        this.toastAssignees();
      },
      error: response => this.toast.error(
        $localize`No se pudo añadir el responsable`, this.serverMessage(response)),
    });
  }

  /**
   * Quita a una persona de los responsables.
   *
   * Si era la principal, el servidor promueve a la siguiente. Se recarga la tarea en lugar de
   * adivinar a quién promovió: inventarlo aquí sería arriesgarse a pintar un principal que no
   * es el que quedó guardado.
   */
  removeAssignee(userId: string): void {
    this.track(this.api.delete(`/tasks/${this.task().id}/assignees/${userId}`, SILENT)).subscribe({
      next: () => {
        this.assignees.update(current => current.filter(u => u !== userId));

        // Si se quitó al principal, el servidor promovió a otro. Se relee en lugar de adivinar
        // a quién: inventarlo aquí sería pintar un principal que no es el que quedó guardado.
        if (userId === this.principal()) this.reloadAssignees();

        this.toastAssignees();
      },
      error: response => this.toast.error(
        $localize`No se pudo quitar el responsable`, this.serverMessage(response)),
    });
  }

  /** Vuelve a leer la tarea para saber a quién promovió el servidor. */
  private reloadAssignees(): void {
    this.track(this.api.get<TaskItem>(`/tasks/${this.task().id}`)).subscribe({
      next: task => {
        this.assignees.set(task.assignees ?? []);
        this.principal.set(task.assigneeId ?? '');
        this.toastAssignees();
      },
    });
  }

  private toastAssignees(): void {
    this.updated.emit({
      ...this.task(),
      assignees: this.assignees(),
      assigneeId: this.principal(),
    });
  }

  loadDependencies(): void {
    this.loadingDependencies.set(true);
    this.api.get<TaskDependencies>(`/tasks/${this.task().id}/dependencies`, undefined, SILENT).subscribe({
      next: data => {
        this.dependencies.set({
          blockedBy: data.blockedBy ?? [],
          blocks: data.blocks ?? [],
        });
        this.loadingDependencies.set(false);
      },
      error: response => {
        this.loadingDependencies.set(false);
        this.toast.error($localize`No se pudieron cargar las dependencias`, this.serverMessage(response));
      },
    });
  }

  /**
   * Carga las candidatas a bloquear: las tareas del mismo proyecto, que es la única
   * combinación que el servidor acepta. Se piden al abrir el selector y no antes, porque en la
   * mayoría de las visitas al panel nadie toca las dependencias.
   */
  loadCandidates(): void {
    if (this.blockerCandidates().length) return;

    this.api.get<{ items: TaskItem[] }>('/tasks', { projectId: this.task().projectId, pageSize: 200, includeSubtasks: true }, SILENT)
      .subscribe({
        next: page => {
          const alreadyBlocking = new Set(this.dependencies().blockedBy.map(t => t.id));
          this.blockerCandidates.set(
            (page.items ?? []).filter(t => t.id !== this.task().id && !alreadyBlocking.has(t.id))
          );
        },
        error: response => this.toast.error($localize`No se pudieron cargar las tareas del proyecto`, this.serverMessage(response)),
      });
  }

  addBlocker(): void {
    const chosen = this.chosenBlocker;
    if (!chosen) return;

    this.track(this.api.post(`/tasks/${this.task().id}/dependencies`, { dependsOnTaskId: chosen }, SILENT)).subscribe({
      next: () => {
        this.chosenBlocker = '';
        this.blockerCandidates.set([]);
        this.loadDependencies();
        this.toastBlockers(1);
      },
      error: response => {
        // El servidor explica por qué: ciclo, ya existe, otro proyecto. Se muestra su mensaje
        // en lugar de uno genérico, porque cada caso se corrige de forma distinta.
        this.toast.error($localize`No se pudo añadir la dependencia`, this.serverMessage(response));
      },
    });
  }

  removeBlocker(blocker: TaskDependencyRef): void {
    this.track(this.api.delete(`/tasks/${this.task().id}/dependencies/${blocker.id}`, SILENT)).subscribe({
      next: () => {
        this.dependencies.update(d => ({ ...d, blockedBy: d.blockedBy.filter(t => t.id !== blocker.id) }));
        this.blockerCandidates.set([]);
        this.toastBlockers(-1);
      },
      error: response => this.toast.error($localize`No se pudo quitar la dependencia`, this.serverMessage(response)),
    });
  }

  /** El motivo que da el servidor; antes sólo se leía si venía como texto, no como ProblemDetails. */
  private serverMessage(response: unknown): string {
    return errorMessage(response, $localize`Inténtalo de nuevo`);
  }

  /** Mantiene al día el distintivo de bloqueada de la tarjeta sin recargar la lista. */
  private toastBlockers(delta: number): void {
    this.updated.emit({
      ...this.task(),
      blockedByCount: Math.max(0, (this.task().blockedByCount ?? 0) + delta),
    });
  }

  /** Si esta tarea cuelga de otra. El anidamiento admite un solo nivel. */
  isSubtask(): boolean { return !!this.task().parentTaskId; }

  readonly completedSubtasks = computed(
    () => this.subtasks().filter(s => this.isCompleted(s)).length
  );

  isCompleted(sub: TaskItem): boolean { return sub.status === COMPLETED_STATUS; }

  loadSubtasks(): void {
    this.loadingSubtasks.set(true);
    this.api.get<{ items: TaskItem[] }>(`/tasks/${this.task().id}/subtasks`, undefined, SILENT).subscribe({
      next: page => {
        this.subtasks.set(page.items ?? []);
        this.loadingSubtasks.set(false);
      },
      error: response => {
        this.loadingSubtasks.set(false);
        this.toast.error($localize`No se pudieron cargar las subtareas`, this.serverMessage(response));
      },
    });
  }

  createSubtask(): void {
    const title = this.newSubtaskTitle.trim();
    if (!title || this.creatingSubtask()) return;

    const parent = this.task();
    this.creatingSubtask.set(true);

    // Hereda proyecto y responsable del padre: el servidor exige que la subtarea sea del mismo
    // proyecto, y pedirlo otra vez en un alta rápida sobra.
    this.track(this.api.post<TaskItem>('/tasks', {
      title: title,
      description: '',
      projectId: parent.projectId,
      assigneeId: parent.assigneeId,
      estimatedHours: 1,
      dueDate: parent.dueDate,
      parentTaskId: parent.id,
    }, SILENT)).subscribe({
      next: created => {
        this.subtasks.update(current => [...current, created]);
        this.newSubtaskTitle = '';
        this.creatingSubtask.set(false);
        this.toastProgress();
      },
      error: response => {
        this.creatingSubtask.set(false);
        this.toast.error($localize`No se pudo crear la subtarea`, this.serverMessage(response));
      },
    });
  }

  /**
   * Marca o desmarca una subtarea como completada.
   *
   * Se pinta el cambio antes de que responda el servidor, y se revierte si lo rechaza: es la
   * misma decisión que en los tableros y en la prioridad.
   */
  toggleSubtask(sub: TaskItem): void {
    const previous = sub.status;
    const updated = this.isCompleted(sub) ? INITIAL_STATUS : COMPLETED_STATUS;

    this.subtasks.update(current => current.map(s => s.id === sub.id ? { ...s, status: updated } : s));

    this.track(this.api.patch(`/tasks/${sub.id}`, { status: updated }, SILENT)).subscribe({
      next: () => this.toastProgress(),
      error: response => {
        this.subtasks.update(current => current.map(s => s.id === sub.id ? { ...s, status: previous } : s));
        this.toast.error($localize`No se pudo actualizar la subtarea`, this.serverMessage(response));
      },
    });
  }

  /** Refresca el progreso que muestra la tarjeta del tablero sin recargar la lista entera. */
  private toastProgress(): void {
    this.updated.emit({
      ...this.task(),
      subtaskCount: this.subtasks().length,
      completedSubtaskCount: this.completedSubtasks(),
    });
  }


  saveField(field: string, value: unknown): void {
    this.saving.set(true);
    const payload: Record<string, unknown> = {};
    payload[field] = value;
    this.track(this.api.patch(`/tasks/${this.task().id}`, payload, SILENT)).subscribe({
      next: () => {
        this.saving.set(false);
        this.updated.emit({ ...this.task(), title: this.title, description: this.description, status: this.status, priority: this.priority, dueDate: this.dueDate, estimatedHours: this.estimatedHours, tagIds: this.tagIds() });
        if (field === 'title') {
          this.toast.success($localize`Guardado`, $localize`Título actualizado`);
        }
      },
      error: response => {
        this.saving.set(false);
        this.toast.error($localize`No se pudo guardar el cambio`, this.serverMessage(response));
      },
    });
  }

  /**
   * Guarda las etiquetas como ids del módulo de etiquetas. Antes se mandaban claves fijas en un
   * campo `tags` que el servidor no tenía, así que ninguna etiqueta de tarea llegó a guardarse.
   */
  changeTags(ids: string[]): void {
    this.tagIds.set(ids);
    this.saveField('tagIds', ids);
  }

  /**
   * Cambia la prioridad y la guarda.
   *
   * Si el servidor la rechaza, se revierte a la anterior. Es la misma decisión que en los
   * tableros: dejar en pantalla un valor que no se guardó es peor que no aceptar el cambio,
   * porque el usuario se va creyendo que la tarea quedó priorizada.
   */
  changePriority(newPriority: string): void {
    const previous = this.priority;
    if (newPriority === previous) return;

    this.priority = newPriority;
    this.saving.set(true);

    this.track(this.api.patch(`/tasks/${this.task().id}`, { priority: newPriority }, SILENT)).subscribe({
      next: () => {
        this.saving.set(false);
        this.updated.emit({ ...this.task(), priority: newPriority });
        this.toast.success($localize`Prioridad actualizada`, this.currentPriority().label);
      },
      error: response => {
        this.priority = previous;
        this.saving.set(false);
        this.toast.error($localize`No se pudo cambiar la prioridad`, this.serverMessage(response));
      },
    });
  }

  changeStatus(newStatus: string): void {
    this.status = newStatus;
    this.track(this.api.post(`/tasks/${this.task().id}/move`, { newStatus }, SILENT)).subscribe({
      next: () => {
        this.updated.emit({ ...this.task(), status: newStatus });
        this.toast.success($localize`Estado actualizado`, $localize`La tarea ahora está en ${this.statusLabel(newStatus)}:status:`);
      },
      error: response => {
        // El estado rechazado se quedaba en el desplegable como si se hubiera guardado.
        this.status = this.task().status;
        this.toast.error($localize`No se pudo cambiar el estado`, this.serverMessage(response));
      },
    });
  }

  /** Cuenta la petición como en vuelo y, si se pidió cerrar, cierra cuando responde la última. */
  private track<T>(request: Observable<T>): Observable<T> {
    this.pendingSaves++;
    return request.pipe(finalize(() => {
      this.pendingSaves--;
      if (this.closeRequested && this.pendingSaves === 0) this.closed.emit();
    }));
  }

  /**
   * Con un cambio en vuelo, la ficha espera a su respuesta para cerrarse. Pedirlo otra vez la
   * cierra al momento, por si el servidor no contesta.
   */
  close(): void {
    if (this.pendingSaves > 0 && !this.closeRequested) {
      this.closeRequested = true;
      return;
    }
    this.closed.emit();
  }
}
