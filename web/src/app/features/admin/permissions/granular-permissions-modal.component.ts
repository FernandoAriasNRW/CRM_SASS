import { Component, inject, OnInit, computed, signal, input, output } from '@angular/core';

import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/api.service';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  lucideX, lucideShieldCheck, lucideCheck, lucideLock,
  lucideFolderKanban, lucideCheckSquare, lucideFileText,
  lucideWebhook, lucideUsers, lucideBarChart3, lucideSettings, lucideLoader2, lucideTag
} from '@ng-icons/lucide';

export interface ResourcePermissionItem {
  key: string;
  name: string;
  description: string;
  icon: string;
  level: 'Full' | 'Edit' | 'View' | 'None';
}

export interface GranularPermissionDto {
  id?: string;
  targetType: string;
  userId?: string | null;
  teamId?: string | null;
  roleName?: string | null;
  entityType: string;
  entityId: string;
  permissionLevel: string;
}

/**
 * Etiquetas, sólo al dar permisos a una persona concreta. Con «Full» puede editar y borrar
 * cualquier etiqueta, no sólo las que creó; con «Edit», que es lo que tiene un miembro, crea
 * etiquetas y gestiona las suyas. No se ofrece por rol ni por equipo: se pidió que el permiso lo
 * diera un administrador a alguien en particular (ver `TagAccess` en el backend).
 */
const TAG_RESOURCE: ResourcePermissionItem = {
  key: 'Tag',
  name: $localize`Etiquetas`,
  description: $localize`Con acceso total edita y borra cualquier etiqueta, no sólo las que creó`,
  icon: 'lucideTag',
  level: 'Edit'
};

@Component({
  selector: 'app-granular-permissions-modal',
  standalone: true,
  imports: [FormsModule, NgIconComponent],
  viewProviders: [
    provideIcons({
      lucideX, lucideShieldCheck, lucideCheck, lucideLock,
      lucideFolderKanban, lucideCheckSquare, lucideFileText,
      lucideWebhook, lucideUsers, lucideBarChart3, lucideSettings, lucideLoader2, lucideTag
    })
  ],
  templateUrl: './granular-permissions-modal.component.html',
})
export class GranularPermissionsModalComponent implements OnInit {
  private readonly api = inject(ApiService);

  targetType = input.required<'User' | 'Team' | 'Role'>();
  targetId = input<string | null>(null);
  targetName = input.required<string>();
  roleName = input<string | null>(null);

  closeModal = output<void>();
  saved = output<void>();

  loading = signal(false);
  saving = signal(false);
  error = signal('');

  /** Una frase entera por tipo: en español cambia el artículo y no se puede componer. */
  readonly subtitle = computed(() => {
    switch (this.targetType()) {
      case 'User': return $localize`Define los niveles de acceso a recursos para esta persona`;
      case 'Team': return $localize`Define los niveles de acceso a recursos para este equipo`;
      case 'Role': return $localize`Define los niveles de acceso a recursos para este rol`;
    }
  });

  readonly targetLabel = computed(() => {
    switch (this.targetType()) {
      case 'User': return $localize`Persona`;
      case 'Team': return $localize`Equipo`;
      case 'Role': return $localize`Rol`;
    }
  });
  successMsg = signal('');

  // Las claves van en singular porque es lo que preguntan los comandos al autorizar. En plural
  // —como estaban— la fila se guardaba y no la consultaba nadie: cambiar un nivel aquí no
  // cambiaba lo que la persona podía hacer.
  resources = signal<ResourcePermissionItem[]>([
    {
      key: 'Project',
      name: $localize`Proyectos & Espacios`,
      description: $localize`Crear, editar, borrar y administrar proyectos y espacios del workspace`,
      icon: 'lucideFolderKanban',
      level: 'Edit'
    },
    {
      key: 'Task',
      name: $localize`Tareas & Elementos`,
      description: $localize`Gestión de tareas, asignaciones, estados y tableros`,
      icon: 'lucideCheckSquare',
      level: 'Edit'
    },
    {
      key: 'Ticket',
      name: $localize`Tickets & Soporte`,
      description: $localize`Abrir, asignar, cambiar de estado y cerrar tickets`,
      icon: 'lucideCheckSquare',
      level: 'Edit'
    },
    {
      key: 'Document',
      name: $localize`Documentación & Wikis`,
      description: $localize`Crear, editar, compartir y eliminar documentos y plantillas`,
      icon: 'lucideFileText',
      level: 'Edit'
    },
    {
      key: 'Webhook',
      name: $localize`Webhooks & Integraciones`,
      description: $localize`Configurar suscripciones de webhook, secretos HMAC y eventos globales`,
      icon: 'lucideWebhook',
      level: 'View'
    },
    {
      key: 'Team',
      name: $localize`Equipos & Miembros`,
      description: $localize`Gestión de grupos de trabajo y asignación de usuarios`,
      icon: 'lucideUsers',
      level: 'View'
    },
    {
      key: 'Report',
      name: $localize`Reportes & Analíticas`,
      description: $localize`Visualización de tableros de rendimiento, exportación y métricas`,
      icon: 'lucideBarChart3',
      level: 'View'
    },
    {
      key: 'Settings',
      name: $localize`Configuración del Workspace`,
      description: $localize`Administración global de tenant, facturación y preferencias`,
      icon: 'lucideSettings',
      level: 'None'
    }
  ]);

  ngOnInit(): void {
    if (this.targetType() === 'User') {
      this.resources.update(list => [...list, TAG_RESOURCE]);
    }
    this.loadPermissions();
  }

  loadPermissions(): void {
    this.loading.set(true);
    let params = `targetType=${this.targetType()}`;
    if (this.targetId()) params += `&targetId=${this.targetId()}`;
    if (this.roleName()) params += `&roleName=${this.roleName()}`;

    this.api.get<GranularPermissionDto[]>(`/permissions?${params}`).subscribe({
      next: (existing) => {
        if (existing && existing.length > 0) {
          const map = new Map(existing.map(p => [p.entityType, p.permissionLevel as any]));
          this.resources.update(list => list.map(r => ({
            ...r,
            level: map.get(r.key) || r.level
          })));
        }
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      }
    });
  }

  setPermissionLevel(resourceKey: string, level: 'Full' | 'Edit' | 'View' | 'None'): void {
    this.resources.update(list =>
      list.map(r => r.key === resourceKey ? { ...r, level } : r)
    );
  }

  savePermissions(): void {
    this.saving.set(true);
    this.error.set('');
    this.successMsg.set('');

    const payload = {
      targetType: this.targetType(),
      userId: this.targetType() === 'User' ? this.targetId() : null,
      teamId: this.targetType() === 'Team' ? this.targetId() : null,
      roleName: this.targetType() === 'Role' ? this.roleName() || this.targetName() : null,
      permissions: this.resources().map(r => ({
        entityType: r.key,
        entityId: '00000000-0000-0000-0000-000000000000',
        permissionLevel: r.level
      }))
    };

    this.api.post('/permissions', payload).subscribe({
      next: () => {
        this.saving.set(false);
        this.successMsg.set($localize`Permisos granulares actualizados correctamente`);
        setTimeout(() => {
          this.saved.emit();
          this.closeModal.emit();
        }, 800);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error || $localize`Error al guardar permisos`);
      }
    });
  }

  onClose(): void {
    this.closeModal.emit();
  }
}
