import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { HierarchySignalStore } from '../../core/hierarchy-signal.store';
import { SpaceCreateModalComponent } from './space-create-modal.component';

describe('SpaceCreateModalComponent', () => {
  let http: HttpTestingController;
  let closed: jasmine.Spy;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SpaceCreateModalComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    closed = jasmine.createSpy('closed');
  });

  afterEach(() => http.verify());

  function create(name: string): SpaceCreateModalComponent {
    const component = TestBed.createComponent(SpaceCreateModalComponent).componentInstance;
    component.closed.subscribe(closed);
    component.name = name;
    component.submit();
    return component;
  }

  it('creates the space, reloads the list and closes', () => {
    create('  Clientes ');

    const request = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/spaces'));
    expect(request.request.body).toEqual({ name: 'Clientes', description: '', color: '#8b5cf6' });
    request.flush({ id: 's1' });

    http.expectOne(r => r.method === 'GET' && r.url.endsWith('/spaces')).flush([{ id: 's1', name: 'Clientes' }]);
    expect(TestBed.inject(HierarchySignalStore).spaces().map(s => s.name)).toEqual(['Clientes']);
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('asks for a name before calling the server', () => {
    expect(create('   ').error()).not.toBe('');
    http.expectNone(() => true);
  });

  it('stays open with the reason when the server refuses', () => {
    const component = create('Clientes');
    http.expectOne(r => r.method === 'POST').flush({ detail: 'No tienes permisos' }, { status: 403, statusText: 'Forbidden' });

    expect(component.error()).toBe('No tienes permisos');
    expect(component.loading()).toBeFalse();
    expect(closed).not.toHaveBeenCalled();
  });
});
