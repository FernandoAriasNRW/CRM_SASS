import { test, expect, type Page } from '@playwright/test';
import { DEFAULT_USER, createSession, submitLogin } from './support/auth';

/**
 * Controles que estaban en pantalla y no hacían nada, o enseñaban datos inventados: crear una tarea
 * sin pasar antes por Proyectos, «Crear nuevo Space», abrir lo que encuentra Ctrl+K y «Mi Trabajo».
 */

const SESSION = createSession({ ...DEFAULT_USER, name: 'Lucía Prado' });
const PROJECT = { id: 'p-web', name: 'Web corporativa', status: 'Active', description: '', ownerId: SESSION.user.id, spaceId: 's1' };
const TASK = {
  id: '00000000-0000-0000-0000-000000000101', title: 'Preparar la propuesta', description: '',
  status: 'To Do', priority: 'Normal', projectId: PROJECT.id, assigneeId: SESSION.user.id, assignees: [],
  estimatedHours: 1, dueDate: '2020-01-15', tagIds: [],
};

const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** Entra con la API simulada y devuelve lo que se ha mandado crear. */
async function signIn(page: Page): Promise<{ path: string; body: Record<string, unknown> }[]> {
  const created: { path: string; body: Record<string, unknown> }[] = [];
  const spaces: unknown[] = [];

  await page.route(/\/api\/v1\//, route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');

    if (path === '/auth/login') return route.fulfill(json(SESSION));
    if (request.method() === 'POST' && ['/tasks', '/spaces'].includes(path)) {
      const body = request.postDataJSON() as Record<string, unknown>;
      created.push({ path, body });
      if (path === '/spaces') spaces.push({ id: 's-nuevo', ...body });
      return route.fulfill(json({ ...TASK, ...body, id: 'nuevo' }, 201));
    }
    if (path === '/spaces') return route.fulfill(json(spaces));
    if (path === '/auth/users/me') return route.fulfill(json(SESSION.user));
    if (path === '/users/tenant') return route.fulfill(json([SESSION.user]));
    if (path === '/projects') return route.fulfill(json({ items: [PROJECT], totalCount: 1 }));
    if (path === `/projects/${PROJECT.id}`) return route.fulfill(json(PROJECT));
    if (path === `/tasks/${TASK.id}`) return route.fulfill(json(TASK));
    if (path === '/tasks') {
      const status = url.searchParams.get('status');
      const matches = !status || status === TASK.status;
      return route.fulfill(json({ items: matches ? [TASK] : [], totalCount: matches ? 1 : 0 }));
    }
    if (/^\/(views|teams|tags|custom-fields|comments)|^\/tasks\/.+\//.test(path)) return route.fulfill(json([]));
    return route.fulfill(json({ items: [], totalCount: 0 }));
  });

  await submitLogin(page);
  return created;
}

async function choose(page: Page, text: string, option: RegExp) {
  await page.keyboard.press('Control+k');
  await page.keyboard.type(text);
  await page.getByRole('option', { name: option }).click();
}

test('a task can be created without going through Projects first', async ({ page }) => {
  const created = await signIn(page);
  await choose(page, 'nueva tarea', /Nueva tarea/);

  const form = page.getByRole('dialog', { name: 'Nueva Tarea' });
  await form.getByLabel('Título *').fill('Llamar al cliente');
  await form.getByLabel('Proyecto *').selectOption({ label: PROJECT.name });
  await form.getByLabel('Fecha límite *').fill('2030-01-15');
  await form.getByRole('button', { name: 'Crear tarea' }).click();

  await expect(form).toBeHidden();
  expect(created).toEqual([{ path: '/tasks', body: expect.objectContaining({ title: 'Llamar al cliente', projectId: PROJECT.id }) }]);
});

test('on the board of a project, the new task starts with that project', async ({ page }) => {
  await signIn(page);
  await choose(page, 'tareas', /^Tareas/);
  await page.getByLabel('Tablero de un proyecto').selectOption({ label: PROJECT.name });

  await page.getByRole('button', { name: 'Nueva tarea' }).click();

  await expect(page.getByRole('dialog', { name: 'Nueva Tarea' }).getByLabel('Proyecto *')).toHaveValue(PROJECT.id);
});

test('«Crear nuevo Space» creates it and it shows in the menu', async ({ page }) => {
  const created = await signIn(page);
  const logo = page.locator('aside').getByText('L', { exact: true }).first();

  await logo.hover();
  await page.getByRole('button', { name: 'Crear nuevo Space' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo Space' });
  await form.getByLabel('Nombre *').fill('Clientes');
  await form.getByRole('button', { name: 'Crear Space' }).click();

  await expect(form).toBeHidden();
  expect(created).toEqual([{ path: '/spaces', body: expect.objectContaining({ name: 'Clientes' }) }]);
  await logo.hover();
  await expect(page.locator('aside').getByText('Clientes', { exact: true })).toBeVisible();
});

test('Ctrl+K opens the task it finds, also the second time', async ({ page }) => {
  await signIn(page);
  const record = page.getByRole('dialog').filter({ hasText: TASK.title });

  for (let i = 0; i < 2; i++) {
    await choose(page, 'propuesta', new RegExp(TASK.title));
    await expect(record).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(record).toBeHidden();
  }
});

test('Home shows my real tasks and takes me to them', async ({ page }) => {
  await signIn(page);
  const work = page.getByRole('region', { name: 'Mi Trabajo' });

  await expect(work.getByTestId('my-work-To Do')).toHaveText('1 Por hacer');
  await expect(work.getByTestId('my-work-Done')).toHaveText('0 Completado');
  await expect(work.getByRole('link')).toHaveCount(1);
  await expect(work.getByText('Proyecto: Web corporativa')).toBeVisible();
  await expect(work.getByText('Atrasado')).toBeVisible();

  await work.getByRole('link').click();
  await expect(page.getByRole('dialog').filter({ hasText: TASK.title })).toBeVisible();
});
