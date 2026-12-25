import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import type { AgendaItem } from './calendar.service';
import { CalendarComponent } from './calendar.component';

describe('CalendarComponent links', () => {
  // Mandaba `?id=`, que ninguna pantalla lee: se llegaba al tablero sin abrir la ficha.
  for (const [type, route, param] of [['Task', '/tasks', 'task'], ['Ticket', '/tickets', 'ticket'], ['Project', '/projects', 'project']]) {
    it(`an item of type ${type} opens its record`, () => {
      TestBed.configureTestingModule({
        imports: [CalendarComponent],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      }).overrideComponent(CalendarComponent, { set: { template: '' } });
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);

      TestBed.createComponent(CalendarComponent).componentInstance.openItem({ type, id: '7' } as AgendaItem);

      expect(navigate).toHaveBeenCalledOnceWith([route], { queryParams: { [param]: '7' } });
    });
  }
});
