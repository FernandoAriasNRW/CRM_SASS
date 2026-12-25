import { HttpErrorResponse } from '@angular/common/http';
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
    docs.updatePage.and.returnValue(of(null));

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

    docs.updatePage.and.returnValue(of(null));
    service.retry();

    expect(docs.updatePage).toHaveBeenCalledWith('p1', { title: 'Acta', content: 'lo que falló' });
    expect(service.state()).toBe('saved');
  }));

  it('sends the other page at once instead of dropping it', fakeAsync(() => {
    docs.updatePage.and.returnValue(of(null));

    service.queuePage(change('primera'));
    service.queuePage({ pageId: 'p2', title: 'Otra', content: 'segunda' });

    expect(docs.updatePage).toHaveBeenCalledOnceWith('p1', { title: 'Acta', content: 'primera' });
    tick(1000);
    expect(docs.updatePage).toHaveBeenCalledWith('p2', { title: 'Otra', content: 'segunda' });
  }));

  it('sends what was waiting when the editor is destroyed', () => {
    docs.updatePage.and.returnValue(of(null));
    docs.renameDocument.and.returnValue(of(void 0));

    service.queuePage(change('lo del último segundo'));
    service.queueDocumentTitle('d1', 'Plan');
    TestBed.resetTestingModule();

    expect(docs.updatePage).toHaveBeenCalledOnceWith('p1', { title: 'Acta', content: 'lo del último segundo' });
    expect(docs.renameDocument).toHaveBeenCalledOnceWith('d1', { title: 'Plan' });
  });

  it('sends one save at a time, in order, and only then is idle', async () => {
    const first = new Subject<null>();
    docs.updatePage.and.returnValues(first, of(null));

    service.queuePage(change('a'));
    service.flush();
    service.queuePage(change('ab'));
    const idle = service.whenIdle();

    expect(docs.updatePage).toHaveBeenCalledTimes(1);
    expect(service.unsaved('p1')?.content).toBe('ab');

    first.next(null);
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

    docs.updatePage.and.returnValue(of(null));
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

    docs.updatePage.and.returnValue(of(null));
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

  describe('when someone else saved the page first', () => {
    const rejected = () => throwError(() =>
      new HttpErrorResponse({ status: 409, error: { code: 'page-version-conflict' } }));

    beforeEach(() => service.trackVersion('p1', 3));

    it('sends the version it was written on, and then the one the server returns', () => {
      docs.updatePage.and.returnValue(of({ version: 4 }));

      service.queuePage(change('a'));
      service.flush();
      service.queuePage(change('ab'));
      service.flush();

      expect(docs.updatePage.calls.allArgs().map(([, body]) => body.version)).toEqual([3, 4]);
    });

    it('keeps the text and stops sending until the person decides', fakeAsync(() => {
      docs.updatePage.and.returnValue(rejected());
      service.queuePage(change('lo mío'));
      service.flush();

      expect(service.state()).toBe('conflict');
      expect(service.conflict()?.content).toBe('lo mío');
      expect(service.hasFailed()).toBeTrue();

      service.queuePage(change('lo mío y más'));
      tick(1000);
      service.retry();

      expect(docs.updatePage).toHaveBeenCalledTimes(1);
      expect(service.conflict()?.content).toBe('lo mío y más');
    }));

    it('keeps what was typed while the rejected save was on its way', () => {
      const first = new Subject<null>();
      docs.updatePage.and.returnValue(first);
      service.queuePage(change('a'));
      service.flush();
      service.queuePage(change('ab'));

      first.error(new HttpErrorResponse({ status: 409, error: { code: 'page-version-conflict' } }));

      expect(service.conflict()?.content).toBe('ab');
      expect(docs.updatePage).toHaveBeenCalledTimes(1);
    });

    it('a new reading does not pass unsaved text off as written on the new version', () => {
      docs.updatePage.and.returnValue(throwError(() => new Error('sin red')));
      service.queuePage(change('lo mío'));
      service.flush();

      expect(service.trackVersion('p1', 4)).toBeFalse();
      docs.updatePage.and.returnValue(of({ version: 5 }));
      service.retry();

      expect(docs.updatePage.calls.mostRecent().args[1].version).toBe(3);
    });

    it('replacing sends mine over the version just read', () => {
      docs.updatePage.and.returnValue(rejected());
      service.queuePage(change('lo mío'));
      service.flush();

      docs.updatePage.and.returnValue(of({ version: 5 }));
      service.overwrite('p1', 4);

      expect(docs.updatePage.calls.mostRecent().args).toEqual(['p1', { title: 'Acta', content: 'lo mío', version: 4 }]);
      expect(service.conflict()).toBeNull();
      expect(service.state()).toBe('saved');
    });

    it('any other 409 is an ordinary failure', () => {
      docs.updatePage.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: 'otra regla' })));
      service.queuePage(change('a'));
      service.flush();

      expect(service.state()).toBe('error');
      expect(service.conflict()).toBeNull();
    });
  });
});
