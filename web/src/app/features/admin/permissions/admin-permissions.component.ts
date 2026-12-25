import { Component, inject, OnInit, signal } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/api.service';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  lucideShieldCheck, lucideLock, lucideCheck, lucideX,
  lucideFolderKanban, lucideCheckSquare, lucideFileText,
  lucideWebhook, lucideUsers, lucideBarChart3, lucideSettings, lucideLoader2
} from '@ng-icons/lucide';
import { GranularPermissionsModalComponent } from './granular-permissions-modal.component';

export interface RoleMatrixRow {
  key: string;
  name: string;
  description: string;
  icon: string;
  adminLevel: 'Full';
  memberLevel: 'Full' | 'Edit' | 'View' | 'None';
  guestLevel: 'Full' | 'Edit' | 'View' | 'None';
}

@Component({
  selector: 'app-admin-permissions',
  standalone: true,
  imports: [FormsModule, NgIconComponent, GranularPermissionsModalComponent],
  viewProviders: [
    provideIcons({
      lucideShieldCheck, lucideLock, lucideCheck, lucideX,
      lucideFolderKanban, lucideCheckSquare, lucideFileText,
      lucideWebhook, lucideUsers, lucideBarChart3, lucideSettings, lucideLoader2
    })
  ],
  templateUrl: './admin-permissions.component.html',
})
export class AdminPermissionsComponent implements OnInit {
  private readonly api = inject(ApiService);

  loading = signal(false);
  saving = signal(false);
  successMsg = signal('');
  errorMsg = signal('');

  showRoleModal = signal(false);
  selectedRoleForModal = signal<'Member' | 'Guest' | null>(null);

  // Las claves van en singular porque es lo que preguntan los comandos al autorizar. En plural
  // —como estaban— la fila se guardaba y no la consultaba nadie: cambiar un nivel aquí no
  // cambiaba lo que la persona podía hacer.
  matrix = signal<RoleMatrixRow[]>([
    {
      key: 'Project',
      name: $localize`Proyectos & Espacios`,
      description: $localize`Crear, editar, eliminar y configurar proyectos del workspace`,
      icon: 'lucideFolderKanban',
      adminLevel: 'Full',
      memberLevel: 'Full',
      guestLevel: 'View'
    },
    {
      key: 'Task',
      name: $localize`Tareas & Elementos`,
      description: $localize`Creación, edición de estado, asignaciones y comentarios`,
      icon: 'lucideCheckSquare',
      adminLevel: 'Full',
      memberLevel: 'Full',
      guestLevel: 'Edit'
    },
    {
      key: 'Ticket',
      name: $localize`Tickets & Soporte`,
      description: $localize`Abrir, asignar, cambiar de estado y cerrar tickets`,
      icon: 'lucideCheckSquare',
      adminLevel: 'Full',
      memberLevel: 'Edit',
      guestLevel: 'Edit'
    },
    {
      key: 'Document',
      name: $localize`Documentación & Wikis`,
      description: $localize`Creación, edición y compartido de documentos TippTap`,
      icon: 'lucideFileText',
      adminLevel: 'Full',
      memberLevel: 'Full',
      guestLevel: 'View'
    },
    {
      key: 'Webhook',
      name: $localize`Webhooks & Integraciones API`,
      description: $localize`Configuración de webhooks, llaves HMAC y eventos de integración`,
      icon: 'lucideWebhook',
      adminLevel: 'Full',
      memberLevel: 'View',
      guestLevel: 'None'
    },
    {
      key: 'Team',
      name: $localize`Gestión de Equipos & Miembros`,
      description: $localize`Creación de equipos y asignación de usuarios`,
      icon: 'lucideUsers',
      adminLevel: 'Full',
      memberLevel: 'View',
      guestLevel: 'None'
    },
    {
      key: 'Report',
      name: $localize`Reportes & Analíticas`,
      description: $localize`Acceso a tableros de métricas y exportaciones`,
      icon: 'lucideBarChart3',
      adminLevel: 'Full',
      memberLevel: 'View',
      guestLevel: 'None'
    },
    {
      key: 'Settings',
      name: $localize`Configuración Global del Workspace`,
      description: $localize`Ajustes del tenant, seguridad y facturación`,
      icon: 'lucideSettings',
      adminLevel: 'Full',
      memberLevel: 'None',
      guestLevel: 'None'
    }
  ]);

  ngOnInit(): void {
    this.loadRolePermissions();
  }

  loadRolePermissions(): void {
    this.loading.set(true);
    this.api.get<any[]>('/permissions?targetType=Role').subscribe({
      next: (data) => {
        if (data && data.length > 0) {
          this.matrix.update(rows => rows.map(r => {
            const memberPerm = data.find(d => d.roleName === 'Member' && d.entityType === r.key);
            const guestPerm = data.find(d => d.roleName === 'Guest' && d.entityType === r.key);
            return {
              ...r,
              memberLevel: memberPerm ? memberPerm.permissionLevel : r.memberLevel,
              guestLevel: guestPerm ? guestPerm.permissionLevel : r.guestLevel
            };
          }));
        }
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  updateLevel(resourceKey: string, role: 'Member' | 'Guest', level: 'Full' | 'Edit' | 'View' | 'None'): void {
    this.matrix.update(rows => rows.map(r => {
      if (r.key === resourceKey) {
        return {
          ...r,
          [role === 'Member' ? 'memberLevel' : 'guestLevel']: level
        };
      }
      return r;
    }));
  }

  saveMatrix(): void {
    this.saving.set(true);
    this.successMsg.set('');
    this.errorMsg.set('');

    const memberPayload = {
      targetType: 'Role',
      roleName: 'Member',
      permissions: this.matrix().map(r => ({
        entityType: r.key,
        entityId: '00000000-0000-0000-0000-000000000000',
        permissionLevel: r.memberLevel
      }))
    };

    const guestPayload = {
      targetType: 'Role',
      roleName: 'Guest',
      permissions: this.matrix().map(r => ({
        entityType: r.key,
        entityId: '00000000-0000-0000-0000-000000000000',
        permissionLevel: r.guestLevel
      }))
    };

    this.api.post('/permissions', memberPayload).subscribe({
      next: () => {
        this.api.post('/permissions', guestPayload).subscribe({
          next: () => {
            this.saving.set(false);
            this.successMsg.set($localize`Matriz de permisos de roles actualizada correctamente`);
          },
          error: (err) => {
            this.saving.set(false);
            this.errorMsg.set(err?.error || $localize`Error al guardar permisos de invitados`);
          }
        });
      },
      error: (err) => {
        this.saving.set(false);
        this.errorMsg.set(err?.error || $localize`Error al guardar permisos de miembros`);
      }
    });
  }

  openRoleModal(role: 'Member' | 'Guest'): void {
    this.selectedRoleForModal.set(role);
    this.showRoleModal.set(true);
  }

  closeRoleModal(): void {
    this.showRoleModal.set(false);
    this.selectedRoleForModal.set(null);
  }
}
