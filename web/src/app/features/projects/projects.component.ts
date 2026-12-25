import { Component, inject, OnInit, signal, computed, ViewChild, TemplateRef, effect } from '@angular/core';
import { AsyncPipe, CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { ToastService } from '../../shared/services/toast.service';
import { ApiService } from '../../core/api.service';
import { ProjectCreateModalComponent } from './project-create-modal.component';
import { ProjectDetailModalComponent } from './project-detail-modal.component';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { lucideRefreshCw, lucidePlus, lucideEye, lucideFilter, lucideSave, lucideLayoutDashboard } from '@ng-icons/lucide';
import {
  projectsLoaded, selectProjects, selectProjectsLoaded, type Project
} from '../../state/projects/projects.state';
import { DataTableComponent, ColumnDef, TableState } from '../../shared/ui/data-table/data-table.component';
import { listQueryParams } from '../../shared/ui/data-table/list-query';
import { AdvancedFiltersComponent, FilterField } from '../../shared/ui/data-table/advanced-filters.component';
import { ButtonComponent } from '../../shared/ui/button.component';
import { HierarchySignalStore } from '../../core/hierarchy-signal.store';
import { ViewsService, SavedView } from '../../shared/services/views.service';
import { TableColumnService } from '../../shared/services/table-column.service';
import { PROJECT_STATUSES, projectStatusLabel } from './project-vocabulary';

const STATUS_VARIANT: Record<string, string> = {
  'Planned':     'bg-muted text-foreground',
  'In Progress': 'bg-primary-subtle text-primary-subtle-fg',
  'Done':        'bg-success-subtle text-success-subtle-fg',
  'On Hold':     'bg-warning-subtle text-warning-subtle-fg',
};

@Component({
  selector: 'app-projects',
  standalone: true,
  imports: [CommonModule, NgIconComponent, ProjectCreateModalComponent, ProjectDetailModalComponent, AsyncPipe, DataTableComponent, AdvancedFiltersComponent, ButtonComponent],
  viewProviders: [provideIcons({ lucideRefreshCw, lucidePlus, lucideEye, lucideFilter, lucideSave, lucideLayoutDashboard })],
  templateUrl: './projects.component.html',
})
export class ProjectsComponent implements OnInit {

  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly store = inject(Store);
  private readonly viewsService = inject(ViewsService);
  private readonly columnService = inject(TableColumnService);
  private readonly hierarchyStore = inject(HierarchySignalStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly projects$ = this.store.select(selectProjects);
  readonly loaded$ = this.store.select(selectProjectsLoaded);
  readonly projects = signal<Project[]>([]);
  totalItems = signal(0);
  
  readonly isLoading = signal(false);
  readonly showCreateModal = signal(false);
  readonly selectedProject = signal<Project | null>(null);

  // Table State
  tableState = signal<TableState>({
    page: 1,
    pageSize: 25,
    sortDirection: 'asc'
  });

  tableColumns: ColumnDef[] = this.columnService.buildColumns<Project>({
    name: { label: $localize`Nombre` },
    description: { label: $localize`Descripción`, sortable: false, visible: false },
    status: { label: $localize`Estado`, type: 'custom' },
    ownerId: { label: $localize`Propietario`, type: 'user' },
    spaceId: { label: $localize`Space ID`, sortable: false, visible: false },
    folderId: { label: $localize`Folder ID`, sortable: false, visible: false },
    startDate: { label: $localize`Inicio`, type: 'date' },
    estimatedEndDate: { label: $localize`Fin estimado`, type: 'date' }
  }, [
    { key: 'actions', label: $localize`Acciones`, sortable: false, type: 'custom' }
  ]);

  filterFields = computed<FilterField[]>(() => [
    // Las claves son las del servidor —no se traducen— y el nombre sí. Antes se enseñaba la
    // clave cruda: «Planned», «On Hold».
    { key: 'status', label: $localize`Estado`, type: 'select', options: PROJECT_STATUSES.map(e => ({ label: e.label, value: e.key })) },
    { key: 'startDate', label: $localize`Desde`, type: 'date' },
    { key: 'endDate', label: $localize`Hasta`, type: 'date' }
  ]);

  readonly statusLabel = projectStatusLabel;

  savedViews = signal<SavedView[]>([]);
  activeViewId = signal<string | null>(null);

  @ViewChild('statusTemplate', { static: true }) statusTemplate!: TemplateRef<any>;
  @ViewChild('actionsTemplate', { static: true }) actionsTemplate!: TemplateRef<any>;

  statusStyle(status: string): string {
    return STATUS_VARIANT[status] ?? 'bg-muted text-foreground';
  }

  constructor() {
    // React to global hierarchy selection
    effect(() => {
      const selection = this.hierarchyStore.selectedItem();
      this.tableState.update(s => {
         const newFilters = { ...s.filters };
         delete newFilters['spaceId'];
         delete newFilters['folderId'];
         delete newFilters['id'];
         if (selection) {
           if (selection.type === 'space') newFilters['spaceId'] = selection.id;
           if (selection.type === 'folder') newFilters['folderId'] = selection.id;
           if (selection.type === 'project') newFilters['id'] = selection.id;
         }
         return { ...s, filters: newFilters, page: 1 };
      });
      // setTimeout is used to wait for the view to initialize if this is the first run
      setTimeout(() => this.loadProjects(), 0);
    });
  }

  ngOnInit(): void { 
    this.tableColumns.find(c => c.key === 'status')!.template = this.statusTemplate;
    this.tableColumns.find(c => c.key === 'actions')!.template = this.actionsTemplate;

    this.projects$.subscribe(projects => {
      this.projects.set(projects);
      this.totalItems.set(projects.length);
    });
    this.loadViews();

    this.route.queryParams.subscribe(params => {
      // «Nuevo …» de la paleta de comandos llega con ?create=1: abre el formulario y quita el
      // parámetro para que recargar no lo vuelva a abrir. Quitarlo vuelve a emitir sin él, y
      // esa emisión es la que aplica el filtro y carga la lista.
      if (params['create']) {
        this.openCreateModal();
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { create: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
        return;
      }
      // Desde fuera —una mención en un comentario— se llega a un proyecto con ?project=: se abre su
      // ficha.
      if (params['project']) {
        this.api.get<Project>(`/projects/${params['project']}`, undefined, { silent: true }).subscribe({
          next: project => this.openDetailModal(project),
          error: () => this.toast.error($localize`No se encontró el proyecto`),
        });
      }

      if (params['filter']) {
        this.tableState.update(s => ({ ...s, filters: { ...s.filters, filter: params['filter'] } }));
      } else {
        this.tableState.update(s => {
          const f = { ...s.filters };
          delete f['filter'];
          return { ...s, filters: f };
        });
      }
      this.loadProjects();
    });
  }

  loadViews(): void {
    this.viewsService.getViews('Projects').subscribe({
      next: (views) => {
        this.savedViews.set(views);
        const defaultView = views.find(v => v.isDefault);
        if (defaultView) {
          this.applySavedView(defaultView);
        }
      }
    });
  }

  saveCurrentView(name: string, isDefault = false): void {
    const payload = {
      moduleName: 'Projects',
      viewName: name,
      stateJson: JSON.stringify(this.tableState()),
      isDefault
    };
    this.viewsService.saveView(payload).subscribe({
      next: (view) => {
        this.savedViews.update(views => [...views, view]);
        this.activeViewId.set(view.id);
      }
    });
  }

  applySavedView(view: SavedView): void {
    this.activeViewId.set(view.id);
    try {
      const state = JSON.parse(view.stateJson) as TableState;
      this.tableState.set(state);
      this.loadProjects();
    } catch (e) {
      console.error('Failed to parse saved view state', e);
    }
  }

  onTableStateChange(state: TableState): void {
    this.tableState.set(state);
    this.loadProjects();
  }

  onFiltersChange(filters: Record<string, any>): void {
    this.tableState.update(s => ({ ...s, filters, page: 1 }));
    this.loadProjects();
  }

  loadProjects(): void {
    this.isLoading.set(true);
    const state = this.tableState();
    
    const params: any = listQueryParams(state);

    if (state.filters) {
      if (state.filters['startDate']) params.startDate = state.filters['startDate'];
      if (state.filters['endDate']) params.endDate = state.filters['endDate'];
      if (state.filters['status']) params.status = state.filters['status'];
      if (state.filters['spaceId']) params.spaceId = state.filters['spaceId'];
      if (state.filters['folderId']) params.folderId = state.filters['folderId'];
      if (state.filters['filter']) params.filter = state.filters['filter'];
      if (state.filters['id']) {
        // A single project is selected, we could use GetById, but GetProjects doesn't filter by Id.
        // As a workaround, we fetch normally and frontend will filter it out below.
      }
    }

    this.api.get<{items: Project[], totalCount: number}>('/projects', params).subscribe({
      next: res => {
        let items = res.items || [];
        if (state.filters?.['id']) {
          items = items.filter(p => p.id === state.filters!['id']);
        }
        this.store.dispatch(projectsLoaded({ items }));
        if (res.totalCount !== undefined) {
           this.totalItems.set(res.totalCount);
        }
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  openCreateModal(): void {
    this.showCreateModal.set(true);
  }

  closeCreateModal(): void {
    this.showCreateModal.set(false);
  }

  /** Al tablero de tareas, con el ámbito puesto en este proyecto. */
  openBoard(project: Project): void {
    void this.router.navigate(['/tasks'], { queryParams: { projectId: project.id, view: 'board' } });
  }

  openDetailModal(project: Project): void {
    this.selectedProject.set(project);
  }

  closeDetailModal(): void {
    this.selectedProject.set(null);
  }
}
