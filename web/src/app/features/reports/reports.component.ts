import { Component, inject, OnInit, signal, computed, ViewChild, TemplateRef } from '@angular/core';

import { ApiService } from '../../core/api.service';
import { BadgeComponent, type BadgeVariant } from '../../shared/ui/badge.component';
import { ButtonComponent } from '../../shared/ui/button.component';
import { ReportCreateModalComponent } from './report-create-modal.component';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { lucideRefreshCw, lucidePlus, lucideDownload, lucideFileText, lucideFilter, lucideSave, lucideTag } from '@ng-icons/lucide';
import { DataTableComponent, ColumnDef, TableState } from '../../shared/ui/data-table/data-table.component';
import { listQueryParams } from '../../shared/ui/data-table/list-query';
import { AdvancedFiltersComponent, FilterField } from '../../shared/ui/data-table/advanced-filters.component';
import { ViewsService, SavedView } from '../../shared/services/views.service';
import { TableColumnService } from '../../shared/services/table-column.service';
import { ExportsService } from './exports.service';
import { ReportBuilderComponent } from './report-builder.component';
import { TagChipsComponent } from '../../shared/ui/tag-chips.component';
import { TagAssignDrawerComponent } from '../../shared/ui/tag-assign-drawer.component';

interface ReportDto {
  id: string;
  name: string;
  type: string;
  format: string;
  parameters: string;
  /** Las etiquetas: ids del módulo de etiquetas. */
  tagIds?: string[];
}

/** Los tipos de informe: la clave que guarda el servidor y cómo se lee. */
const REPORT_TYPES: { label: string; value: string }[] = [
  { label: $localize`Resumen de tareas`, value: 'TaskSummary' },
  { label: $localize`Progreso de Proyectos`, value: 'ProjectProgress' },
  { label: $localize`Actividad por persona`, value: 'UserActivity' },
  { label: $localize`Análisis de tickets`, value: 'TicketAnalytics' },
  { label: $localize`Distribución de Tareas`, value: 'TaskBreakdown' },
  { label: $localize`Resumen de KPIs`, value: 'KpiSummary' },
  { label: $localize`Personalizado`, value: 'Custom' },
];

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [ReportBuilderComponent, BadgeComponent, ButtonComponent, NgIconComponent, ReportCreateModalComponent, DataTableComponent, AdvancedFiltersComponent, TagChipsComponent, TagAssignDrawerComponent],
  viewProviders: [provideIcons({ lucideRefreshCw, lucidePlus, lucideDownload, lucideFileText, lucideFilter, lucideSave, lucideTag })],
  templateUrl: './reports.component.html',
})
export class ReportsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly viewsService = inject(ViewsService);
  private readonly columnService = inject(TableColumnService);
  readonly exports = inject(ExportsService);

  /**
   * Los formatos que se ofrecen. Salen del servidor —`ReportFormat`— y aquí se escriben una vez.
   *
   * Es la misma lección que dejó el desplegable de tipos de informe: ofrecía dos que el enum del
   * servidor no conocía y pedirlos daba 400. `ReportContractTests` vigila esa unión.
   */
  readonly formats = ['Pdf', 'Excel', 'Csv'] as const;

  /** El informe que se está construyendo, o nulo si el constructor está cerrado. */
  readonly reportInBuilder = signal<ReportDto | null>(null);

  readonly reports = signal<ReportDto[]>([]);
  readonly loading = signal(false);
  readonly showCreateModal = signal(false);
  totalItems = signal(0);

  // Table State
  tableState = signal<TableState>({
    page: 1,
    pageSize: 25,
    sortDirection: 'asc'
  });

  tableColumns: ColumnDef[] = this.columnService.buildColumns<ReportDto>({
    name: { label: $localize`Nombre` },
    type: { label: $localize`Tipo`, options: REPORT_TYPES },
    format: { label: $localize`Formato`, type: 'custom' },
    parameters: { label: $localize`Parámetros`, sortable: false },
    tagIds: { label: $localize`Etiquetas`, type: 'custom', sortable: false }
  }, [
    { key: 'actions', label: $localize`Acciones`, sortable: false, type: 'custom' }
  ]);

  filterFields = computed<FilterField[]>(() => [
    // Los valores (REPORT_TYPES) son los nombres que guarda el servidor. Antes ofrecía «Tasks», «Tickets»,
    // «Sales» y «Activity», que no son tipos de informe: filtrar por cualquiera dejaba la lista vacía.
    { key: 'type', label: $localize`Tipo`, type: 'select', options: REPORT_TYPES },
    { key: 'format', label: $localize`Formato`, type: 'select', options: [
      { label: 'PDF', value: 'Pdf' },
      { label: 'Excel', value: 'Excel' },
      { label: 'CSV', value: 'Csv' },
    ] },
  ]);

  savedViews = signal<SavedView[]>([]);
  activeViewId = signal<string | null>(null);

  @ViewChild('formatTemplate', { static: true }) formatTemplate!: TemplateRef<any>;
  @ViewChild('actionsTemplate', { static: true }) actionsTemplate!: TemplateRef<any>;
  @ViewChild('tagsTemplate', { static: true }) tagsTemplate!: TemplateRef<unknown>;

  ngOnInit(): void {
    this.tableColumns.find(c => c.key === 'format')!.template = this.formatTemplate;
    this.tableColumns.find(c => c.key === 'actions')!.template = this.actionsTemplate;
    this.tableColumns.find(c => c.key === 'tagIds')!.template = this.tagsTemplate;
    this.loadViews();
    this.load();
  }

  loadViews(): void {
    this.viewsService.getViews('Reports').subscribe({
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
      moduleName: 'Reports',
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
      this.load();
    } catch (e) {
      console.error('Failed to parse saved view state', e);
    }
  }

  onTableStateChange(state: TableState): void {
    this.tableState.set(state);
    this.load();
  }

  onFiltersChange(filters: Record<string, any>): void {
    this.tableState.update(s => ({ ...s, filters, page: 1 }));
    this.load();
  }

  load(): void {
    this.loading.set(true);
    const state = this.tableState();
    
    const params: any = listQueryParams(state);

    if (state.filters) {
      if (state.filters['type']) params.type = state.filters['type'];
      if (state.filters['format']) params.format = state.filters['format'];
    }
    
    this.api.get<{items: ReportDto[], totalCount: number}>('/reports', params).subscribe({
      next: res => {
        this.reports.set(res.items || []);
        if (res.totalCount !== undefined) {
          this.totalItems.set(res.totalCount);
        } else {
          this.totalItems.set((res.items || []).length);
        }
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  openCreateModal(): void { this.showCreateModal.set(true); }
  closeCreateModal(): void { this.showCreateModal.set(false); }
  onReportCreated(): void { this.load(); }

  /**
   * Pide la exportación y la descarga cuando esté.
   *
   * Antes esto llamaba a `/generate` y avisaba con un `alert` de que el informe estaba
   * «generado». No lo estaba: el servidor guardaba una URL construida a mano que no apuntaba a
   * ningún fichero y que ningún endpoint servía. No había nada que descargar y la pantalla no
   * ofrecía descargarlo, así que el engaño no llegaba a notarse.
   */
  requestExport(id: string, format: string): void {
    // Sin `await` a propósito: quien pulsa recupera el control enseguida y el servicio se
    // encarga de esperar y avisar. Es la primera condición del plan de exportación.
    void this.exports.requestExport(id, format);
  }

  openBuilder(report: ReportDto): void { this.reportInBuilder.set(report); }

  /** El informe cuyas etiquetas se están eligiendo, o `null`. */
  readonly reportTagging = signal<ReportDto | null>(null);

  /** Cómo se guardan las etiquetas de un informe: su propio endpoint, el informe no tiene edición general. */
  readonly saveReportTags = (tagIds: string[]) =>
    this.api.put<void>(`/reports/${this.reportTagging()!.id}/tags`, { tagIds }, { silent: true });
  closeBuilder(): void { this.reportInBuilder.set(null); }

  /** Si este informe tiene una exportación en marcha, para desactivar el botón. */
  isExporting(id: string): boolean {
    const status = this.exports.inProgress()[id];
    return status === 'Pending' || status === 'Generating';
  }

  getFormatBadge(format: string): BadgeVariant {
    switch (format) {
      case 'PDF': return 'destructive';
      case 'Excel': return 'success';
      case 'CSV': return 'outline';
      default: return 'default';
    }
  }
}
