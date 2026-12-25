import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, NavigationEnd } from '@angular/router';
import { filter, map } from 'rxjs/operators';
import { AuthSignalStore } from './core/auth-signal.store';
import { RealtimeService } from './core/realtime.service';
import { NotificationsComponent } from './features/notifications/notifications.component';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { ApiService } from './core/api.service';
import { SessionManagerService } from './core/session-manager.service';
import { ToastContainerComponent } from './shared/ui/toast-container.component';
import { ToastService } from './shared/services/toast.service';
import { UserAvatarComponent } from './shared/ui/user-avatar.component';
import { SidebarCustomizerComponent } from './shared/ui/sidebar-customizer.component';
import { SubmenuCustomizerComponent } from './shared/ui/submenu-customizer.component';
import { NavigationPanelComponent } from './shared/ui/navigation-panel/navigation-panel.component';
import {
  lucideLayoutDashboard, lucideFolderKanban, lucideCheckSquare,
  lucideTicket, lucideLogOut, lucideMenu, lucideX,
  lucideMessageSquare, lucideCalendar, lucideBarChart2, lucideUser, lucideSettings,
  lucideWebhook, lucideChevronDown, lucideChevronRight, lucideFileText,
  lucideUsers, lucideHome, lucideMoreHorizontal, lucideChartBar, lucidePlus, lucideShieldCheck, lucideTag
} from '@ng-icons/lucide';
import { HierarchySignalStore } from './core/hierarchy-signal.store';
import { NavigationSignalStore } from './core/navigation-signal.store';
import { SpaceCreateModalComponent } from './features/projects/space-create-modal.component';
import { UpperCasePipe } from '@angular/common';
import { CommandPaletteComponent } from './shared/ui/command-palette/command-palette.component';
import { CommandPaletteService } from './shared/ui/command-palette/command-palette.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    NgIconComponent,
    NotificationsComponent,
    ToastContainerComponent,
    UserAvatarComponent,
    SidebarCustomizerComponent,
    SubmenuCustomizerComponent,
    UpperCasePipe,
    CommandPaletteComponent, NavigationPanelComponent, SpaceCreateModalComponent
  ],
  viewProviders: [provideIcons({
    lucideLayoutDashboard, lucideFolderKanban, lucideCheckSquare,
    lucideTicket, lucideLogOut, lucideMenu, lucideX,
    lucideMessageSquare, lucideCalendar, lucideBarChart2, lucideUser, lucideSettings, lucideWebhook,
    lucideChevronDown, lucideChevronRight, lucideFileText, lucideUsers, lucideHome, lucideMoreHorizontal, lucideChartBar,
    lucideShieldCheck, lucideTag,
    // `lucidePlus` lo usa el «+» de añadir al submenú. Faltaba, y `ng-icon` no falla cuando no
    // encuentra un icono: sólo escribe un aviso en la consola y deja el hueco. Era el ruido que
    // salía siete veces en cada carga.
    lucidePlus
  })],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  protected readonly palette = inject(CommandPaletteService);

  /**
   * Atajo global del paletón. Se escucha en el documento y no en un elemento concreto
   * para que funcione desde cualquier vista y con el foco donde sea.
   *
   * Se atiende Ctrl+K además de Cmd+K: en Windows y Linux no hay tecla Cmd, y limitarlo
   * a macOS dejaría el atajo inservible para la mayoría. El preventDefault evita que el
   * navegador se quede con la pulsación, que en Chrome enfoca la barra de direcciones.
   */
  @HostListener('document:keydown', ['$event'])
  protected onGlobalKeydown(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.palette.toggle();
    }
  }

  readonly authStore = inject(AuthSignalStore);
  private readonly router = inject(Router);
  private readonly realtime = inject(RealtimeService);
  private readonly api = inject(ApiService);
  private readonly sessionManager = inject(SessionManagerService);
  private readonly toast = inject(ToastService);
  readonly hierarchyStore = inject(HierarchySignalStore);
  readonly navStore = inject(NavigationSignalStore);

  /**
   * La URL actual, cruda.
   *
   * Hace falta aparte de `currentRouteName`, que devuelve la etiqueta traducida —«Tareas»— y no
   * sirve para saber de qué módulo se trata.
   */
  readonly currentRouteUrl = toSignal(
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map((e: any) => (e.urlAfterRedirects || e.url || '') as string)
    ),
    { initialValue: this.router.url }
  );

  readonly currentRouteName = toSignal(
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map((e: any) => {
        const fullUrl = e.urlAfterRedirects || e.url || '';
        const cleanPath = fullUrl.split('?')[0];
        const seg = cleanPath.split('/')[1] || '';
        if (seg.toLowerCase() === 'admin') return $localize`Administración`;
        const item = this.navStore.allItems().find(i => i.route === `/${seg}`);
        if (item) return item.label;
        if (!seg || seg.toLowerCase() === 'home') return $localize`Inicio`;
        return seg.charAt(0).toUpperCase() + seg.slice(1);
      })
    ),
    { initialValue: $localize`Inicio` }
  );

  // ── El panel de navegación del módulo ──────────────────────────────────────

  /**
   * Qué módulo se está señalando en la barra lateral, o nulo si ninguno.
   *
   * Se separa de la ruta para que asomar el panel de Tickets estando en Tareas enseñe el de
   * Tickets. Al salir del ratón se vuelve a la ruta actual, que es lo que se espera ver.
   */
  private readonly moduloSenalado = signal<string | null>(null);

  /** Si el ratón está encima del panel. Sin esto, al ir hacia él se cerraría por el camino. */
  protected readonly raton = signal(false);

  /**
   * Qué paneles están anclados, <b>uno por módulo</b>.
   *
   * Antes era una sola bandera para todos, y eso hacía dos cosas mal: anclar en Tareas anclaba
   * también en Documentos —donde a lo mejor estorba— y desanclar en uno lo desanclaba en todos.
   * Cada módulo se usa de una manera; el de Documentos se quiere fijo y el de Tickets al vuelo.
   *
   * Arranca anclado para el módulo en el que se entra: un panel que empieza escondido en una
   * pantalla nueva es un panel que nadie descubre.
   */
  private readonly pinnedIds = signal<Record<string, boolean>>({});

  /** El módulo de la ruta actual. Todos los del menú tienen panel. */
  protected readonly routeModule = computed(() => {
    const url = (this.currentRouteUrl() ?? '').split('?')[0];
    const segment = url.split('/')[1] ?? '';

    // La raíz es Inicio, que en el menú se llama `home` y no tiene segmento.
    if (!segment) return 'home';

    return this.navStore.allItems().some(i => i.id === segment) ? segment : null;
  });

  /**
   * El módulo cuyo panel se pinta: el señalado con el ratón, y si no, el de la pantalla.
   *
   * Se prefiere el señalado porque es una intención explícita —alguien acaba de llevar el ratón
   * ahí— mientras que la ruta es sólo dónde se está.
   */
  protected readonly panelModule = computed(
    () => this.moduloSenalado() ?? this.routeModule());

  /** La entrada del menú del panel que se está enseñando, para su nombre y su ruta. */
  protected readonly panelItem = computed(() => {
    const moduleKey = this.panelModule();
    return moduleKey ? this.navStore.allItems().find(i => i.id === moduleKey) ?? null : null;
  });

  /** Si el panel del módulo que se está enseñando está anclado. */
  protected readonly panelPinned = computed(() => {
    const moduleKey = this.panelModule();
    return moduleKey ? this.pinnedIds()[moduleKey] ?? true : false;
  });

  /**
   * Si el panel se ve ahora mismo.
   *
   * <b>El anclaje que manda es el del módulo de la pantalla, no el del que se está asomando.</b>
   * Es lo que hace que al cambiar de módulo el panel se quede o se recoja según cómo esté ese: si
   * mandara el señalado, asomar uno anclado dejaría el panel abierto para siempre.
   *
   * Sin anclar, se ve mientras el ratón esté en la barra o en el propio panel. Lo segundo hace
   * falta o el panel se cerraría al mover el ratón hacia él.
   */
  protected readonly panelVisible = computed(() => {
    const fromRoute = this.routeModule();
    const pinnedHere = fromRoute ? this.pinnedIds()[fromRoute] ?? true : false;

    return pinnedHere || this.moduloSenalado() !== null || this.raton();
  });

  /**
   * El panel empuja el contenido sólo cuando está anclado <b>en la pantalla actual</b>.
   *
   * Asomándose por encima no empuja: si lo hiciera, la página entera se movería cada vez que el
   * ratón roza la barra lateral.
   */
  protected readonly panelPushes = computed(() => {
    const fromRoute = this.routeModule();
    return !!fromRoute && (this.pinnedIds()[fromRoute] ?? true);
  });

  protected onModuleEnter(id: string): void {
    this.moduloSenalado.set(id);
  }

  /** Al salir de la barra lateral, el panel vuelve a ser el de la pantalla en la que se está. */
  protected onBarLeave(): void {
    this.moduloSenalado.set(null);
  }

  protected togglePinned(pinned: boolean): void {
    const moduleKey = this.panelModule();
    if (!moduleKey) return;

    this.pinnedIds.update(current => ({ ...current, [moduleKey]: pinned }));
  }

  // Drawer state for sidebar customizer
  isCustomizerOpen = false;
  activeSubmenuCustomizer: string | null = null;

  /** Si está abierto el alta de un espacio, que se pide desde el menú del logotipo. */
  protected readonly isSpaceFormOpen = signal(false);

  openCustomizer(): void {
    this.isCustomizerOpen = true;
  }

  closeCustomizer(): void {
    this.isCustomizerOpen = false;
  }

  openSubmenuCustomizer(menuId: string): void {
    this.activeSubmenuCustomizer = menuId;
  }

  closeSubmenuCustomizer(): void {
    this.activeSubmenuCustomizer = null;
  }

  ngOnInit(): void {
    if (this.authStore.isAuthenticated()) {
      this.realtime.connect();
      this.realtime.connectChat();
      this.hierarchyStore.loadHierarchy();
      this.navStore.loadPreferences();

      // Fetch user info if not loaded
      if (!this.authStore.userInfo()) {
        this.api.get<{ id: string; name: string; email: string; tenantId: string; role: string }>('/auth/users/me')
          .subscribe({
            next: (user) => this.authStore.setUserInfo(user),
            // Sin aviso a propósito: si la sesión caducó, el interceptor ya lleva al login, y si
            // no, la cabecera se queda sin nombre hasta la siguiente carga, sin bloquear nada.
            error: () => undefined
          });
      }
    }
  }

  logout(): void {
    // Call backend logout - it will clear the refresh token cookie
    // No need to pass refresh token in body - it's sent via cookie automatically
    this.api.post('/auth/logout', {}).subscribe({
      next: () => {
        this.realtime.disconnect();
        this.authStore.logout();
      },
      error: () => {
        this.realtime.disconnect();
        this.authStore.logout();
      }
    });
  }

  navigateToProfile(): void {
    this.router.navigate(['/profile']);
  }

  navigateToAdminUsers(): void {
    this.router.navigate(['/admin/users']);
  }
}
