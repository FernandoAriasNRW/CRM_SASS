import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { lucideShare2, lucideX } from '@ng-icons/lucide';
import { firstValueFrom } from 'rxjs';

import { ApiService } from '../../core/api.service';
import { AuthSignalStore } from '../../core/auth-signal.store';
import { UsersService } from '../../core/users.service';
import { errorMessage } from '../utils/error-message';

/** Lo que se puede compartir con una persona concreta. */
export type ShareableKind = 'Task' | 'Ticket' | 'Project' | 'Document';

/**
 * El botón de compartir y su panel: con quién está compartido un elemento, y a quién más dárselo.
 *
 * Dentro de la organización cada uno ve lo suyo y lo que le comparten, así que este botón es la
 * manera de que otra persona llegue a algo. Por eso está aparte de archivar y borrar: los
 * documentos tienen esas acciones en su lista y también necesitan compartirse.
 */
@Component({
  selector: 'app-share-button',
  standalone: true,
  imports: [FormsModule, NgIconComponent],
  viewProviders: [provideIcons({ lucideShare2, lucideX })],
  template: `
    <button type="button" [class]="buttonClass" [disabled]="busy()" (click)="toggleSharing()"
            [attr.aria-expanded]="sharing()">
      <ng-icon name="lucideShare2" size="14" /><span i18n>Compartir</span>
    </button>

    @if (sharing()) {
      <div class="absolute right-0 top-full mt-2 w-80 z-20 rounded-lg border border-border bg-card shadow-xl p-3 space-y-3"
           role="dialog" i18n-aria-label aria-label="Compartir" data-testid="share-panel">
        <div class="flex items-center justify-between">
          <p class="text-sm font-medium" i18n>Compartir con</p>
          <button type="button" class="p-1 rounded hover:bg-accent text-muted-foreground" (click)="sharing.set(false)"
                  i18n-aria-label aria-label="Cerrar">
            <ng-icon name="lucideX" size="14" />
          </button>
        </div>

        @if (sharedWith().length === 0) {
          <p class="text-xs text-muted-foreground" i18n>Todavía no está compartido con nadie.</p>
        } @else {
          <ul class="space-y-1">
            @for (id of sharedWith(); track id) {
              <li class="flex items-center justify-between text-sm">
                <span>{{ nameOf(id) }}</span>
                <button type="button" class="text-xs text-destructive hover:underline" [disabled]="busy()"
                        (click)="unshare(id)" [attr.aria-label]="unshareLabel(id)" i18n>Quitar</button>
              </li>
            }
          </ul>
        }

        <div class="flex items-center gap-2">
          <select class="flex-1 min-w-0 border border-border rounded-md px-2 py-1.5 text-sm bg-background"
                  [(ngModel)]="shareWith" name="shareWith" i18n-aria-label aria-label="Persona">
            <option value="" disabled i18n>Elige a alguien</option>
            @for (u of candidates(); track u.id) {
              <option [value]="u.id">{{ u.name }}</option>
            }
          </select>
          <select class="border border-border rounded-md px-2 py-1.5 text-sm bg-background"
                  [(ngModel)]="shareLevel" name="shareLevel" i18n-aria-label aria-label="Nivel">
            <option value="View" i18n>Ver</option>
            <option value="Edit" i18n>Editar</option>
            <option value="Full" i18n>Total</option>
          </select>
        </div>
        <button type="button" class="w-full rounded-md bg-primary text-primary-foreground text-sm py-1.5 disabled:opacity-50"
                [disabled]="busy() || !shareWith" (click)="share()" i18n>Compartir</button>

        @if (error()) {
          <p class="text-xs text-destructive" role="alert">{{ error() }}</p>
        }
      </div>
    }
  `,
})
export class ShareButtonComponent {
  readonly kind = input.required<ShareableKind>();
  readonly entityId = input.required<string>();

  private readonly api = inject(ApiService);
  private readonly users = inject(UsersService);
  private readonly auth = inject(AuthSignalStore);

  readonly busy = signal(false);
  readonly error = signal('');
  readonly sharing = signal(false);
  readonly sharedWith = signal<string[]>([]);

  shareWith = '';
  shareLevel: 'View' | 'Edit' | 'Full' = 'View';

  /** Con quién se puede compartir todavía: ni conmigo ni con quien ya lo tiene. */
  readonly candidates = computed(() => {
    const me = this.auth.userInfo()?.id;
    const already = new Set(this.sharedWith());
    return this.users.users().filter(u => u.id !== me && !already.has(u.id));
  });

  readonly buttonClass = 'px-3 py-1.5 rounded-lg border border-border text-xs font-medium hover:bg-accent transition-colors flex items-center gap-1.5 disabled:opacity-50';

  private get sharingPath(): string { return `/sharing/${this.kind()}/${this.entityId()}`; }

  nameOf(id: string): string {
    return this.users.getUser(id)?.name ?? $localize`Persona que ya no está`;
  }

  unshareLabel(id: string): string {
    return $localize`Dejar de compartir con ${this.nameOf(id)}:name:`;
  }

  async toggleSharing(): Promise<void> {
    if (this.sharing()) { this.sharing.set(false); return; }
    this.sharing.set(true);
    if (this.users.users().length === 0) await firstValueFrom(this.users.loadTenantUsers());
    await this.loadShares();
  }

  async share(): Promise<void> {
    const withUser = this.shareWith;
    await this.attempt(() => firstValueFrom(this.api.put<void>(
      `${this.sharingPath}/${withUser}`, { level: this.shareLevel }, { silent: true })),
      $localize`No se pudo compartir.`);
    if (!this.error()) {
      this.shareWith = '';
      await this.loadShares();
    }
  }

  async unshare(id: string): Promise<void> {
    await this.attempt(() => firstValueFrom(this.api.delete<void>(`${this.sharingPath}/${id}`, { silent: true })),
      $localize`No se pudo dejar de compartir.`);
    if (!this.error()) await this.loadShares();
  }

  private async loadShares(): Promise<void> {
    await this.attempt(async () => this.sharedWith.set(await firstValueFrom(this.api.get<string[]>(this.sharingPath))),
      $localize`No se pudo saber con quién está compartido.`);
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
