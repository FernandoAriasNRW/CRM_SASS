import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { ToastService } from '../../shared/services/toast.service';
import { DocsService } from './docs.service';
import { DocumentSaveService } from './document-save.service';

/**
 * El guardado automático, ya fuera del componente del editor.
 *
 * Lo que se fija aquí es lo que costó caro cuando estaba mal: que la cabecera no diga «guardado»
 * mientras hay cambios sin mandar, que un fallo no se trague, y que el reintento mande **lo que
 * falló** y no lo que haya en pantalla después.
 */
describe('DocumentSaveService', () => {
  let service: DocumentSaveService;
  let docs: jasmine.SpyObj<DocsService>;
  let toast: jasmine.SpyObj<ToastService>;

  const change = (content: string) => ({ pageId: 'p1', title: 'Acta', content });

  beforeEach(() => {
    docs = jasmine.createSpyObj<DocsService>('DocsService', ['updatePage', 'renameDocument']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['error']);

    TestBed.configureTestingModule({
      providers: [
        DocumentSaveService,
        { provide: DocsService, useValue: docs },
        { provide: ToastService, useValue: toast }
      ]
    });

    service = TestBed.inject(DocumentSaveService);
  });

  it('marks pending at once and only sends after typing stops', fakeAsync(() => {
    docs.updatePage.and.returnValue(of(void 0));

    service.queuePage(change('a'));
    service.queuePage(change('ab'));

    expect(service.state()).toBe('pending');
    expect(docs.updatePage).not.toHaveBeenCalled();

    tick(1000);

    expect(docs.updatePage).toHaveBeenCalledOnceWith('p1', { title: 'Acta', content: 'ab' });
    expect(service.state()).toBe('saved');
    expect(service.savedAt()).not.toBeNull();
  }));

  it('a failure is reported and the retry sends what did not arrive', fakeAsync(() => {
    docs.updatePage.and.returnValue(throwError(() => new Error('sesión caducada')));

    service.queuePage(change('lo que falló'));
    tick(1000);

    expect(service.state()).toBe('error');
    expect(toast.error).toHaveBeenCalledTimes(1);

    docs.updatePage.and.returnValue(of(void 0));
    service.retry();

    expect(docs.updatePage).toHaveBeenCalledWith('p1', { title: 'Acta', content: 'lo que falló' });
    expect(service.state()).toBe('saved');
  }));

  it('sends the other page at once instead of dropping it', fakeAsync(() => {
    docs.updatePage.and.returnValue(of(void 0));

    service.queuePage(change('primera'));
    service.queuePage({ pageId: 'p2', title: 'Otra', content: 'segunda' });

    expect(docs.updatePage).toHaveBeenCalledOnceWith('p1', { title: 'Acta', content: 'primera' });
    tick(1000);
    expect(docs.updatePage).toHaveBeenCalledWith('p2', { title: 'Otra', content: 'segunda' });
  }));

  it('sends what was waiting when the editor is destroyed', () => {
    docs.updatePage.and.returnValue(of(void 0));
    docs.renameDocument.and.returnValue(of(void 0));

    service.queuePage(change('lo del último segundo'));
    service.queueDocumentTitle('d1', 'Plan');
    TestBed.resetTestingModule();

    expect(docs.updatePage).toHaveBeenCalledOnceWith('p1', { title: 'Acta', content: 'lo del último segundo' });
    expect(docs.renameDocument).toHaveBeenCalledOnceWith('d1', { title: 'Plan' });
  });

  it('sends one save at a time, in order, and only then is idle', async () => {
    const first = new Subject<void>();
    docs.updatePage.and.returnValues(first, of(void 0));

    service.queuePage(change('a'));
    service.flush();
    service.queuePage(change('ab'));
    const idle = service.whenIdle();

    expect(docs.updatePage).toHaveBeenCalledTimes(1);
    expect(service.unsaved('p1')?.content).toBe('ab');

    first.next();
    first.complete();
    await idle;

    expect(docs.updatePage.calls.allArgs().map(([, body]) => body.content)).toEqual(['a', 'ab']);
    expect(service.state()).toBe('saved');
    expect(service.hasUnsaved()).toBeFalse();
  });

  it('saving another page does not forget the one that failed', () => {
    docs.updatePage.and.returnValue(throwError(() => new Error('sin red')));
    service.queuePage(change('lo que falló'));
    service.flush();

    docs.updatePage.and.returnValue(of(void 0));
    service.queuePage({ pageId: 'p2', title: 'Otra', content: 'bien' });
    service.flush();

    expect(service.state()).toBe('error');
    expect(service.unsaved('p1')?.content).toBe('lo que falló');

    service.retry();
    expect(service.state()).toBe('saved');
    expect(service.hasFailed()).toBeFalse();
  });

  it('a retry does not put old text over newer text', () => {
    docs.updatePage.and.returnValue(throwError(() => new Error('sin red')));
    service.queuePage(change('viejo'));
    service.flush();

    docs.updatePage.and.returnValue(of(void 0));
    docs.updatePage.calls.reset();
    service.queuePage(change('viejo y nuevo'));
    service.retry();
    service.flush();

    expect(docs.updatePage).toHaveBeenCalledOnceWith('p1', { title: 'Acta', content: 'viejo y nuevo' });
  });

  it('does not send an empty document title', fakeAsync(() => {
    service.queueDocumentTitle('d1', '   ');
    tick(700);

    expect(docs.renameDocument).not.toHaveBeenCalled();
  }));

  it('sends the trimmed title after the pause', fakeAsync(() => {
    docs.renameDocument.and.returnValue(of(void 0));

    service.queueDocumentTitle('d1', '  Plan  ');
    tick(700);

    expect(docs.renameDocument).toHaveBeenCalledOnceWith('d1', { title: 'Plan' });
  }));
});
