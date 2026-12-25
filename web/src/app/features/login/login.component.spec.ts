import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';

import { ApiService } from '../../core/api.service';
import { LoginComponent } from './login.component';

/**
 * La pantalla de acceso traía escritas las credenciales de la cuenta de demostración, también en
 * producción, y llamaba «credenciales inválidas» a cualquier fallo.
 */
describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let api: jasmine.SpyObj<ApiService>;

  beforeEach(() => {
    api = jasmine.createSpyObj<ApiService>('ApiService', ['get', 'post']);
    TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [{ provide: ApiService, useValue: api }],
    });
    fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
  });

  function failWith(status: number): string {
    api.post.and.returnValue(throwError(() => new HttpErrorResponse({ status })));
    fixture.componentInstance.login();
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('[role="alert"]')?.textContent.trim() ?? '';
  }

  it('opens empty and shows no credentials', async () => {
    await fixture.whenStable();
    const inputs = [...fixture.nativeElement.querySelectorAll('input')] as HTMLInputElement[];

    expect(inputs.map(i => i.value)).toEqual(['', '']);
    expect(fixture.nativeElement.innerHTML).not.toContain('admin123');
  });

  it('tells a wrong password from too many attempts and from a server failure', () => {
    const wrongPassword = failWith(401);
    const tooManyAttempts = failWith(429);
    const serverDown = failWith(503);

    expect(wrongPassword).not.toBe('');
    expect(new Set([wrongPassword, tooManyAttempts, serverDown]).size).toBe(3);
    expect(fixture.componentInstance.loading()).toBeFalse();
  });
});
