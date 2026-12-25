import { Component, OnInit, TemplateRef, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CdkDragDrop, DragDropModule, moveItemInArray, transferArrayItem } from '@angular/cdk/drag-drop';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { RealtimeService } from '../../core/realtime.service';
import { BadgeComponent, type BadgeVariant } from '../../shared/ui/badge.component';
import { ButtonComponent } from '../../shared/ui/button.component';
import { TicketCreateModalComponent, type Ticket } from './ticket-create-modal.component';
import { TicketDetailPanelComponent } from './ticket-detail-panel.component';
import { TICKET_STATUSES, statusBadge, priorityLabel, statusLabel } from './ticket-vocabulary';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  lucideRefreshCw, lucidePlus, lucideList,
  lucideLayoutDashboard, lucideFilter, lucideUser, lucideSave
} from '@ng-icons/lucide';
import { DataTableComponent, ColumnDef, TableState } from '../../shared/ui/data-table/data-table.component';
import { listQueryParams } from '../../shared/ui/data-table/list-query';
import { FilterField } from '../../shared/ui/data-table/advanced-filters.component';
import { ViewsService, SavedView } from '../../shared/services/views.service';
import { TableColumnService } from '../../shared/services/table-column.service';
import { ClickableDirective } from '../../shared/directives/clickable.directive';
import { ToastService } from '../../shared/services/toast.service';
import { EmptyInlineComponent } from '../../shared/ui/empty-state.component';
import { ViewTabsComponent, type BuiltInView } from '../../shared/ui/view-tabs/view-tabs.component';
import { errorMessage } from '../../shared/utils/error-message';

interface Column {
  key: string;
  label: string;
  badge: BadgeVariant;
  /** Lo que se pinta y sobre lo que opera el arrastre. */
  tickets: Ticket[];
  /** El resto, aún sin pintar. Se revela por tandas con «mostrar más». */
  pending: Ticket[];
}

/** Tarjetas por columna antes de pedir más. Ver el mismo razonamiento en tasks. */
const BATCH_SIZE = 25;

/**
 * Las columnas del tablero, sacadas del vocabulario compartido.
 *
 * Estaban escritas aquí a mano y **faltaba `PendingInfo`**: un ticket esperando información no
 * caía en ninguna columna, así que desaparecía del tablero sin estar borrado ni archivado. Ahora
 * salen de la misma lista que usan el cajón de detalle y el alta.
 */
const COLUMN_DEFS: Omit<Column, 'tickets' | 'pending'>[] = TICKET_STATUSES.map(s => ({
  key: s.key,
  label: s.label,
  badge: s.badge
}));



@Component({
  selector: 'app-tickets',
  standalone: true,
  imports: [ClickableDirective, 
    CommonModule, FormsModule, BadgeComponent, ButtonComponent,
    NgIconComponent, DragDropModule, TicketCreateModalComponent, TicketDetailPanelComponent,
    DataTableComponent, EmptyInlineComponent, ViewTabsComponent
  ],
  viewProviders: [provideIcons({
    lucideRefreshCw, lucidePlus, lucideList,
    lucideLayoutDashboard, lucideFilter, lucideUser, lucideSave
  })],
  templateUrl: './tickets.component.html',
})
export class TicketsComponent implements OnInit {

  private readonly toast = inject(ToastService);
  private readonly api = inject(ApiService);
  private readonly realtime = inject(RealtimeService);
  private readonly viewsService = inject(ViewsService);
  private readonly columnService = inject(TableColumnService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly showModal = signal(false);
  readonly selectedTicket = signal<Ticket | null>(null);
  readonly viewMode = signal<'board' | 'list'>('board');

  /**
   * Las formas de ver que este módulo sabe pintar.
   *
   * Se declaran aquí y no dentro de la barra porque cada módulo tiene las suyas: tareas añade
   * Gantt y carga de trabajo, y una barra que las supiese todas ofrecería en tickets pestañas que
   * no llevan a ninguna parte.
   */
  readonly BUILT_IN_VIEWS: BuiltInView[] = [
    { key: 'board', label: $localize`Tablero`, icon: 'lucideLayoutDashboard' },
    { key: 'list',  label: $localize`Lista`,   icon: 'lucideList' }
  ];
  readonly isLoading = signal(false);

  // Table State
  tableState = signal<TableState>({
    page: 1,
    pageSize: 25,
    sortDirection: 'asc'
  });

  // DataTable columns definition
  tableColumns: ColumnDef[] = this.columnService.buildColumns<Ticket>({
    title: { label: $localize`Título` },
    description: { label: $localize`Descripción`, visible: false },
    status: { label: $localize`Estado`, type: 'custom' },
    priority: { label: $localize`Prioridad`, type: 'custom' },
    assignedAgentId: { label: $localize`Agente`, type: 'user' },
    createdAt: { label: $localize`Creado`, type: 'date' }
  });

  // Advanced Filters definition
  filterFields = computed<FilterField[]>(() => [
    { key: 'priority', label: $localize`Prioridad`, type: 'select', options: this.priorities().map(p => ({ label: this.priorityLabel(p), value: p })) },
    { key: 'status', label: $localize`Estado`, type: 'select', options: this.statuses.map(s => ({ label: this.statusLabel(s), value: s })) },
    { key: 'startDate', label: $localize`Desde`, type: 'date' },
    { key: 'endDate', label: $localize`Hasta`, type: 'date' }
  ]);

  // Saved Views
  savedViews = signal<SavedView[]>([]);
  activeViewId = signal<string | null>(null);

  // Data
  readonly allTickets = signal<Ticket[]>([]);
  totalItems = signal(0);
  
  cols: Column[] = COLUMN_DEFS.map(c => ({ ...c, tickets: [] as Ticket[], pending: [] as Ticket[] }));
  readonly columnIds = COLUMN_DEFS.map(c => c.key);

  readonly priorities = computed(() =>
    [...new Set(this.allTickets().map(t => t.priority).filter(Boolean))]
  );

  readonly statuses = ['Open', 'InProgress', 'Resolved', 'Closed'];

  // Sin envolverlas en métodos del mismo nombre, que se llamarían a sí mismos.
  readonly statusBadge = statusBadge;
  readonly statusLabel = statusLabel;
  readonly priorityLabel = priorityLabel;

  @ViewChild('statusTemplate', { static: true }) statusTemplate!: TemplateRef<any>;
  @ViewChild('priorityTemplate', { static: true }) priorityTemplate!: TemplateRef<any>;

  ngOnInit(): void {
    this.tableColumns.find(c => c.key === 'status')!.template = this.statusTemplate;
    this.tableColumns.find(c => c.key === 'priority')!.template = this.priorityTemplate;
    this.loadViews();

    this.route.queryParams.subscribe(params => {
      // «Nuevo …» de la paleta de comandos llega con ?create=1: abre el formulario y quita el
      // parámetro para que recargar no lo vuelva a abrir. Quitarlo vuelve a emitir sin él, y
      // esa emisión es la que aplica el filtro y carga la lista.
      if (params['create']) {
        this.showModal.set(true);
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { create: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
        return;
      }
      // Desde fuera —una mención en un comentario— se llega a un ticket con ?ticket=: se abre su
      // ficha encima del tablero.
      if (params['ticket']) {
        this.api.get<Ticket>(`/tickets/${params['ticket']}`, undefined, { silent: true }).subscribe({
          next: ticket => this.openDetail(ticket),
          error: () => this.toast.error($localize`No se encontró el ticket`),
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
      this.loadTickets();
    });

    this.realtime.connectTickets();

    // El estado llega por su nombre, el mismo que trae la lista.
    this.realtime.ticketMoved$.subscribe(({ ticketId, status }) => {
      this.allTickets.update(tickets => tickets.map(t => t.id === ticketId ? { ...t, status } : t));
      this.distributeTicketsToColumns();
    });
  }

  loadViews(): void {
    this.viewsService.getViews('Tickets').subscribe({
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
    const currentState = { ...this.tableState(), viewType: this.viewMode() };
    const payload = {
      moduleName: 'Tickets',
      viewName: name,
      stateJson: JSON.stringify(currentState),
      isDefault
    };
    this.viewsService.saveView(payload).subscribe({
      next: (view) => {
        this.savedViews.update(views => [...views, view]);
        this.activeViewId.set(view.id);
      }
    });
  }

  /**
   * Cambia a una vista de fábrica, y deja de estar en una guardada.
   *
   * Limpiar `activeViewId` importa: si no, la pestaña guardada seguiría marcada mientras se está
   * viendo otra cosa, que es enseñar dos verdades a la vez.
   */
  viewAs(mode: string): void {
    this.viewMode.set(mode as 'board' | 'list');
    this.activeViewId.set(null);
  }

  createView({ name, type }: { name: string; type: string }): void {
    this.viewMode.set(type as 'board' | 'list');

    const state = { ...this.tableState(), viewType: type };

    this.viewsService.saveView({
      moduleName: 'Tickets',
      viewName: name,
      stateJson: JSON.stringify(state),
      isDefault: false
    }).subscribe({
      next: (view) => {
        this.savedViews.update(views => [...views, view]);
        this.activeViewId.set(view.id);
        this.tableState.set(state as TableState);
      }
    });
  }

  /**
   * Borra una vista guardada.
   *
   * La API tenía el endpoint desde el principio y **no lo llamaba nadie**: se podían crear vistas
   * y no quitarlas. Si además la que estaba puesta era la borrada, se vuelve al tablero; dejar
   * marcada una pestaña que ya no existe deja la pantalla enseñando algo sin nombre.
   */
  deleteView(view: SavedView): void {
    this.viewsService.deleteView(view.id).subscribe({
      next: () => {
        this.savedViews.update(views => views.filter(v => v.id !== view.id));

        if (this.activeViewId() === view.id) {
          this.activeViewId.set(null);
          this.viewMode.set('board');
          this.loadTickets();
        }
      }
    });
  }

  applySavedView(view: SavedView): void {
    this.activeViewId.set(view.id);
    try {
      const state = JSON.parse(view.stateJson) as TableState;
      this.tableState.set(state);
      if (state.viewType === 'board' || state.viewType === 'list') {
        this.viewMode.set(state.viewType);
      }
      this.loadTickets();
    } catch (e) {
      console.error('Failed to parse saved view state', e);
    }
  }

  onTableStateChange(state: TableState): void {
    this.tableState.set(state);
    this.loadTickets();
  }

  onFiltersChange(filters: Record<string, any>): void {
    this.tableState.update(s => ({ ...s, filters, page: 1 }));
    this.loadTickets();
  }

  loadTickets(): void {
    this.isLoading.set(true);
    const state = this.tableState();
    
    const params: any = {
      ...listQueryParams(state),
      pageSize: this.viewMode() === 'board' ? 1000 : state.pageSize, // Get all for board view
    };

    if (state.filters) {
      if (state.filters['startDate']) params.startDate = state.filters['startDate'];
      if (state.filters['endDate']) params.endDate = state.filters['endDate'];
      if (state.filters['priority']) params.priority = state.filters['priority'];
      if (state.filters['status']) params.status = state.filters['status'];
      if (state.filters['filter']) params.filter = state.filters['filter'];
    }

    this.api.get<{items: Ticket[], totalCount: number}>('/tickets', params).subscribe({
      next: res => {
        let tickets = res.items || [];
        
        // Filter out "Resolved" or "Closed" tickets older than 3 months for Board view (or always)
        const threeMonthsAgo = new Date();
        threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
        
        tickets = tickets.filter(t => {
          if (t.status === 'Resolved' || t.status === 'Closed') {
            const dateStr = t.createdAt; // Usando createdAt porque los tickets no tienen dueDate
            if (dateStr && new Date(dateStr) < threeMonthsAgo) {
              return false;
            }
          }
          return true;
        });

        this.totalItems.set(res.totalCount || 0);
        this.allTickets.set(tickets);
        this.distributeTicketsToColumns();
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  /**
   * Reparte los tickets por columna dejando fuera lo que excede la primera tanda.
   *
   * El corte se hace aquí y no en la plantilla: `cdkDropListData` y los índices del
   * arrastre tienen que referirse al mismo array que se pinta.
   */
  private distributeTicketsToColumns() {
    const tickets = this.allTickets();
    this.cols = COLUMN_DEFS.map(c => {
      const matching = tickets.filter(t => t.status === c.key);
      const alreadyVisible = this.cols.find(x => x.key === c.key)?.tickets.length ?? 0;
      const cutoff = Math.max(BATCH_SIZE, alreadyVisible);
      return { ...c, tickets: matching.slice(0, cutoff), pending: matching.slice(cutoff) };
    });
  }

  /** Revela la siguiente tanda de una columna. */
  showMore(col: Column): void {
    col.tickets = [...col.tickets, ...col.pending.slice(0, BATCH_SIZE)];
    col.pending = col.pending.slice(BATCH_SIZE);
  }

  /** Total real de la columna, contando lo que aún no se pinta. */
  columnTotal(col: Column): number {
    return col.tickets.length + col.pending.length;
  }

  openDetail(ticket: Ticket): void {
    this.selectedTicket.set(ticket);
  }

  onTicketUpdated(updated: Ticket): void {
    this.allTickets.update(tickets => tickets.map(t => t.id === updated.id ? updated : t));
    // La ficha abierta también: si no, seguía con el ticket tal como se abrió.
    if (this.selectedTicket()?.id === updated.id) this.selectedTicket.set(updated);
    this.distributeTicketsToColumns();
  }

  onTicketCreated(ticket: Ticket): void {
    this.allTickets.update(tickets => [ticket, ...tickets]);
    this.distributeTicketsToColumns();
  }

  /**
   * Mueve el ticket al soltarlo.
   *
   * La tarjeta se mueve en pantalla antes de que conteste el servidor, porque esperar la
   * respuesta se percibe como que el tablero va lento. Eso obliga a poder deshacerlo: si
   * el servidor rechaza el cambio —permisos, red, un ticket que otro ya modificó— la
   * tarjeta vuelve a su columna y se avisa.
   *
   * Sin la reversión la interfaz miente: la tarjeta se queda donde se soltó y salta a su
   * sitio en la siguiente recarga, sin explicación.
   */
  drop(event: CdkDragDrop<Ticket[]>, targetKey: string): void {
    if (event.previousContainer === event.container) {
      moveItemInArray(event.container.data, event.previousIndex, event.currentIndex);
      return;
    }

    const ticket = event.previousContainer.data[event.previousIndex];
    const previousStatus = ticket.status;

    transferArrayItem(
      event.previousContainer.data,
      event.container.data,
      event.previousIndex,
      event.currentIndex
    );
    this.allTickets.update(tickets =>
      tickets.map(t => t.id === ticket.id ? { ...t, status: targetKey } : t)
    );

    this.api.patch(`/tickets/${ticket.id}`, { status: targetKey }, { silent: true }).subscribe({
      error: response => {
        // Entre los mismos arrays que usa cdkDropList, no sólo en la señal, o el tablero
        // quedaría descuadrado respecto a lo que se ve.
        transferArrayItem(
          event.container.data,
          event.previousContainer.data,
          event.container.data.findIndex(t => t.id === ticket.id),
          event.previousIndex
        );
        this.allTickets.update(tickets =>
          tickets.map(t => t.id === ticket.id ? { ...t, status: previousStatus } : t)
        );

        this.toast.error($localize`No se pudo mover el ticket`,
          this.whyItStayed(ticket.title, previousStatus, response));
      },
    });
  }

  /** Dónde se ha quedado el ticket y, si el servidor lo dice, por qué. */
  private whyItStayed(title: string, status: string, response: unknown): string {
    const stays = $localize`«${title}:title:» sigue en ${statusLabel(status)}:status:.`;
    return `${stays} ${errorMessage(response, '')}`.trim();
  }
}
