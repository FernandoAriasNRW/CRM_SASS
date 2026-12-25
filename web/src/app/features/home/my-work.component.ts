import { Component, DestroyRef, LOCALE_ID, OnInit, inject, signal } from '@angular/core';
import { formatDate } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { lucideCheckSquare } from '@ng-icons/lucide';
import { catchError, forkJoin, map, of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { CardComponent, CardContentComponent } from '../../shared/ui/card.component';
import { dateOfDay, dayFrom, todayAsDay } from '../tasks/gantt';
import type { TaskItem } from '../tasks/task-create-modal.component';
import { TASK_STATUSES, type TaskStatusOption } from '../tasks/task-vocabulary';

/** Cuántas tareas caben en Inicio. El resto está en Tareas. */
const MAX_TASKS = 5;

const DONE = 'Done';

interface StatusCount extends TaskStatusOption {
  total: number;
}

/**
 * «Mi Trabajo» en Inicio: cuántas tareas llevo en cada estado y las que antes vencen.
 *
 * Aquí había tres tareas y tres contadores escritos en la plantilla, los mismos para todo el
 * mundo. Usa el mismo filtro que «Mis tareas», así que las cifras coinciden con las de esa vista.
 */
@Component({
  selector: 'app-my-work',
  standalone: true,
  imports: [RouterLink, NgIconComponent, BadgeComponent, CardComponent, CardContentComponent],
  viewProviders: [provideIcons({ lucideCheckSquare })],
  templateUrl: './my-work.component.html',
})
export class MyWorkComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly locale = inject(LOCALE_ID);

  readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  readonly counts = signal<StatusCount[]>([]);
  readonly tasks = signal<TaskItem[]>([]);
  readonly projectNames = signal<Record<string, string>>({});

  ngOnInit(): void {
    this.load();
  }

  /**
   * Una petición por estado: el total de cada una es exacto aunque sólo se traigan cinco filas.
   * Contar sobre una lista descargada daría de menos en cuanto pasara de una página.
   */
  load(): void {
    this.state.set('loading');

    forkJoin(TASK_STATUSES.map(status =>
      this.api.get<{ items: TaskItem[]; totalCount: number }>('/tasks', {
        filter: 'mine', status: status.key, page: 1,
        pageSize: status.key === DONE ? 1 : MAX_TASKS,
        sortColumn: 'dueDate', sortDirection: 'asc',
      }, { silent: true }).pipe(map(res => ({ status, res }))),
    )).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: results => {
        this.counts.set(results.map(({ status, res }) => ({ ...status, total: res.totalCount })));

        // Las cinco primeras de cada estado contienen seguro las cinco primeras de todos.
        const pending = results
          .filter(({ status }) => status.key !== DONE)
          .flatMap(({ res }) => res.items)
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
          .slice(0, MAX_TASKS);

        this.tasks.set(pending);
        this.state.set('ready');
        this.loadProjectNames(pending);
      },
      error: () => this.state.set('error'),
    });
  }

  isOverdue(task: TaskItem): boolean {
    const day = dayFrom(task.dueDate);
    return day !== null && day < todayAsDay();
  }

  dueLabel(task: TaskItem): string {
    const day = dayFrom(task.dueDate);
    if (day === null) return '';

    const daysLeft = day - todayAsDay();
    if (daysLeft < 0) return $localize`Atrasado`;
    if (daysLeft === 0) return $localize`Hoy`;
    if (daysLeft === 1) return $localize`Mañana`;

    // `dateOfDay` está en UTC: pintarla en la zona del navegador daría el día anterior en América.
    return formatDate(dateOfDay(day), 'mediumDate', this.locale, 'UTC');
  }

  /** El nombre es un añadido: si un proyecto no se puede leer, su tarea sale sin él. */
  private loadProjectNames(tasks: TaskItem[]): void {
    const ids = [...new Set(tasks.map(t => t.projectId))];
    if (ids.length === 0) return;

    forkJoin(ids.map(id =>
      this.api.get<{ id: string; name: string }>(`/projects/${id}`, undefined, { silent: true })
        .pipe(catchError(() => of(null))),
    )).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(projects =>
      this.projectNames.set(Object.fromEntries(
        projects.filter(p => p !== null).map(p => [p.id, p.name]))));
  }
}
