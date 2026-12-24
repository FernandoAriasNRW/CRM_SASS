import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { DocsService } from '../features/docs/docs.service';
import { ExportsService } from '../features/reports/exports.service';
import { AttachedDocumentsService } from '../features/tasks/attached-documents.service';
import { ToastService } from '../shared/services/toast.service';
import { AuthSignalStore } from './auth-signal.store';
import { SKIP_GLOBAL_ERROR_TOAST } from './http-context';

/**
 * Las peticiones cuyo fallo cuenta la pantalla que las hace.
 *
 * Si una no se lo dice al interceptor, el mismo fallo sale en dos avisos. Pasaba en Documentos, en
 * los adjuntos de una tarea y en las exportaciones, y no se ve leyendo la pantalla: su aviso está
 * bien, el que sobra lo levanta otro.
 */
describe('requests whose caller explains the failure', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthSignalStore, useValue: { getAccessToken: () => null } },
        { provide: ToastService, useValue: jasmine.createSpyObj('ToastService', ['error', 'info']) },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function expectSilent(call: () => Observable<unknown>): void {
    call().subscribe({ error: () => undefined });
    const request = http.expectOne(() => true);
    expect(request.request.context.get(SKIP_GLOBAL_ERROR_TOAST))
      .withContext(`${request.request.method} ${request.request.url}`)
      .toBeTrue();
    request.error(new ProgressEvent('error'));
  }

  const docs: Record<string, (s: DocsService) => Observable<unknown>> = {
    'archive or restore': s => s.changeArchiveState('d1', 'archive'),
    'create page': s => s.createPage('d1', { title: 'Acta' }),
    'save page': s => s.updatePage('p1', { title: 'Acta', content: '' }),
    'rename document': s => s.renameDocument('d1', { title: 'Acta' }),
    'move page': s => s.movePage('p1', { order: 1 }),
    'export': s => s.exportHtml('d1'),
    'trash document': s => s.deleteDocument('d1'),
    'trash page': s => s.deletePage('d1', 'p1'),
    'upload file': s => s.uploadFile(new File([''], 'acta.png')),
    'create annotation': s => s.createAnnotation('p1', 'texto'),
    'resolve annotation': s => s.resolveAnnotation('a1', true),
    'delete annotation': s => s.deleteAnnotation('a1'),
  };

  for (const [name, call] of Object.entries(docs)) {
    it(`documents: ${name}`, () => expectSilent(() => call(TestBed.inject(DocsService))));
  }

  it('task attachments: attach', () => expectSilent(() => TestBed.inject(AttachedDocumentsService).attach('t1', 'd1')));
  it('task attachments: detach', () => expectSilent(() => TestBed.inject(AttachedDocumentsService).detach('t1', 'd1')));

  it('report export', async () => {
    const done = TestBed.inject(ExportsService).requestExport('r1', 'Pdf');
    const request = http.expectOne(() => true);
    expect(request.request.context.get(SKIP_GLOBAL_ERROR_TOAST)).toBeTrue();
    request.error(new ProgressEvent('error'));
    await done;
    expect(TestBed.inject(ToastService).error).toHaveBeenCalledTimes(1);
  });
});
