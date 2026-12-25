import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { languageInterceptor } from './language.interceptor';

describe('languageInterceptor', () => {
  let base: HTMLBaseElement;
  let original: string | null;

  beforeEach(() => {
    base = document.querySelector('base')!;
    original = base.getAttribute('href');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([languageInterceptor])), provideHttpClientTesting()],
    });
  });

  afterEach(() => base.setAttribute('href', original ?? '/'));

  function languageSentFrom(href: string): string | null {
    base.setAttribute('href', href);
    TestBed.inject(HttpClient).get('/api/x').subscribe();
    const request = TestBed.inject(HttpTestingController).expectOne('/api/x');
    request.flush({});
    return request.request.headers.get('Accept-Language');
  }

  it('manda el idioma de la pantalla y no el del navegador', () => {
    expect(languageSentFrom('/en/')).toBe('en');
    expect(languageSentFrom('/es/')).toBe('es');
    expect(languageSentFrom('/')).toBe('es');
  });
});
