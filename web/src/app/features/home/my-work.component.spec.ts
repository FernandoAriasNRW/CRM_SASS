import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { toIsoDate } from '../calendar/calendar.service';
import { MyWorkComponent } from './my-work.component';

/** La fecha de dentro de unos días, como la manda el servidor: sin hora. */
function inDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

const task = (id: string, dueDate: string, projectId = 'p1') => ({ id, title: `Tarea ${id}`, dueDate, projectId });

describe('MyWorkComponent', () => {
  let fixture: ComponentFixture<MyWorkComponent>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MyWorkComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(MyWorkComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const links = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')];

  function answer(status: string, totalCount: number, items: unknown[] = []): void {
    const request = http.expectOne(r => r.url.endsWith('/tasks') && r.params.get('status') === status);
    expect(request.request.params.get('filter')).withContext('sólo las mías').toBe('mine');
    request.flush({ items, totalCount });
  }

  it('shows the real totals and the pending tasks that are due first', () => {
    answer('To Do', 12, [task('a', inDays(1)), task('b', inDays(9), 'p2')]);
    answer('In Progress', 3, [task('c', inDays(-2))]);
    answer('In Review', 1, [task('d', inDays(0))]);
    answer('Done', 40, [task('hecha', inDays(-5))]);
    fixture.detectChanges();

    http.expectOne(r => r.url.endsWith('/projects/p1')).flush({ id: 'p1', name: 'Web corporativa' });
    http.expectOne(r => r.url.endsWith('/projects/p2')).flush(null, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    for (const count of ['12 Por hacer', '3 En progreso', '1 En revisión', '40 Completado'])
      expect(text()).toContain(count);

    expect(links().map(a => a.getAttribute('href'))).toEqual(['c', 'd', 'a', 'b'].map(id => `/tasks?task=${id}`));
    expect(links()[0].textContent).toContain('Atrasado');
    expect(links()[0].textContent).toContain('Proyecto: Web corporativa');
    expect(links()[1].textContent).toContain('Hoy');
    expect(links()[2].textContent).toContain('Mañana');
    // Que un proyecto no se pueda leer no esconde su tarea.
    expect(links()[3].textContent).not.toContain('Proyecto');
  });

  it('says there is nothing pending instead of inventing it', () => {
    for (const status of ['To Do', 'In Progress', 'In Review', 'Done']) answer(status, 0);
    fixture.detectChanges();

    expect(links().length).toBe(0);
    expect(text()).toContain('No tienes tareas pendientes.');
    expect(text()).toContain('0 Por hacer');
  });

  it('a failure is not «nothing pending», and can be retried', () => {
    http.match(r => r.url.endsWith('/tasks'))[0].flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();

    expect(text()).toContain('No se pudieron cargar tus tareas');
    expect(text()).not.toContain('No tienes tareas pendientes.');

    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();
    for (const status of ['To Do', 'In Progress', 'In Review', 'Done']) answer(status, 0);
    fixture.detectChanges();
    expect(text()).toContain('No tienes tareas pendientes.');
  });
});
