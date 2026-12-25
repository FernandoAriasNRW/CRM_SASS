import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ApiService } from '../../core/api.service';
import { AuthSignalStore } from '../../core/auth-signal.store';
import { UsersService } from '../../core/users.service';
import { ShareButtonComponent } from './share-button.component';

/** Con la lectura cerrada, compartir es como otra persona llega a un documento. */
describe('ShareButtonComponent', () => {
  let fixture: ComponentFixture<ShareButtonComponent>;
  let api: jasmine.SpyObj<ApiService>;

  beforeEach(() => {
    api = jasmine.createSpyObj<ApiService>('ApiService', ['get', 'put', 'delete']);
    api.get.and.returnValue(of(['ana']) as any);
    api.put.and.returnValue(of(undefined) as any);
    const people = [{ id: 'me', name: 'Yo' }, { id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }];

    TestBed.configureTestingModule({
      imports: [ShareButtonComponent],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: AuthSignalStore, useValue: { userInfo: signal({ id: 'me' }) } },
        { provide: UsersService, useValue: { users: signal(people), getUser: (id: string) => people.find(p => p.id === id) } },
      ],
    });
    fixture = TestBed.createComponent(ShareButtonComponent);
    fixture.componentRef.setInput('kind', 'Document');
    fixture.componentRef.setInput('entityId', 'd1');
  });

  it('shares a document with someone who does not have it yet', async () => {
    const component = fixture.componentInstance;
    await component.toggleSharing();

    expect(component.candidates().map(u => u.id)).toEqual(['luis']);

    component.shareWith = 'luis';
    await component.share();

    expect(api.put.calls.mostRecent().args.slice(0, 2)).toEqual(['/sharing/Document/d1/luis', { level: 'View' }]);
  });
});
