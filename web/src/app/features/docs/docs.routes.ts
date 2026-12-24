import { Routes } from '@angular/router';
import type { DocsComponent } from './docs.component';

export default [
  {
    path: '',
    loadComponent: () => import('./docs.component').then(m => m.DocsComponent),
    canDeactivate: [(component: DocsComponent) => component.canLeave()]
  }
] as Routes;
