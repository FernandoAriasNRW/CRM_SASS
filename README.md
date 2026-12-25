# CRM SaaS Suite

Plataforma de **gestión de trabajo** (work management) para equipos: espacios, proyectos,
tareas en tablero, tickets de soporte, documentos colaborativos, calendario y chat.
Posicionamiento de producto: competir con ClickUp y Monday.com.

Backend en .NET 9 (monolito modular con Clean Architecture por bounded context),
frontend en Angular 21.

> **Cómo se usa el producto:** [`docs/GUIA-DE-USO.md`](docs/GUIA-DE-USO.md) — escrita para quien
> trabaja con la herramienta, no para quien la programa. Incluye un apartado de lo que todavía no
> hace, que es tan parte de la guía como el resto.
>
> Estado actual del proyecto y plan de trabajo: [`docs/ESTADO-Y-ROADMAP.md`](docs/ESTADO-Y-ROADMAP.md)
> · Auditoría y defectos encontrados: [`docs/AUDITORIA.md`](docs/AUDITORIA.md)
> · Despliegue: [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md)

---

## Requisitos

| Herramienta | Versión |
|---|---|
| .NET SDK | 9.0 |
| Node.js | 20 o superior |
| npm | **11 o superior** (ver nota abajo) |
| MySQL | 8.0 |
| Docker | opcional, para `docker compose` y para los tests de integración |

El gestor de paquetes del frontend es **npm**. No usar pnpm ni yarn: el lockfile
de referencia es `web/package-lock.json`.

> **npm 11 o superior es un requisito, no una recomendación.** Las versiones
> anteriores podan las dependencias opcionales a la plataforma en la que se ejecutan
> ([npm/cli#4828](https://github.com/npm/cli/issues/4828)): un `npm install` desde
> Windows con npm 10 deja fuera del lockfile los binarios de Linux de rollup y
> esbuild, y el CI deja de poder construir. El fallo aparece lejos de su causa, al
> arrancar el servidor de los E2E.
>
> Node 20 trae npm 10. Actualiza con `npm i -g npm@11`. Si el lockfile ya se hubiera
> podado, se regenera completo con:
>
> ```bash
> cd web && npx npm@11 install --package-lock-only
> ```
>
> El CI comprueba esto antes de instalar y falla con un mensaje explícito.

---

## Puesta en marcha

### Opción A — Docker (todo el stack)

```bash
cp .env.example .env
```

Editar `.env` con credenciales propias y levantar:

```bash
docker compose up --build
```

- API: `http://localhost:8080`
- Web: `http://localhost:4200`

### Opción B — Local

**1. Base de datos**

MySQL 8.0 escuchando en `localhost:3306`.

**2. Configuración del backend**

Las credenciales **no se versionan**. Configurarlas en `appsettings.Development.json`
(ignorado por git) o en user-secrets:

```bash
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Server=localhost;Port=3306;Database=CrmDb;Uid=<usuario>;Pwd=<password>;" --project src/Host/ApiHost
```

```bash
dotnet user-secrets set "Jwt:Key" "$(openssl rand -base64 48)" --project src/Host/ApiHost
```

La aplicación **no arranca** si falta `Jwt:Key`, si tiene menos de 32 caracteres,
o si falta la cadena de conexión. Es intencional: es preferible fallar al arrancar
que servir tokens que cualquiera puede falsificar.

**3. Backend**

```bash
dotnet run --project src/Host/ApiHost/ApiHost.csproj
```

- API: `http://localhost:5239`
- Documentación (Scalar, sólo en Development): `http://localhost:5239/scalar/v1`
- Health: `/health/live` y `/health/ready`

**4. Frontend**

```bash
cd web && npm install && npm start
```

App: `http://localhost:4200`

**5. Datos de demostración**

Autenticarse como Admin y llamar a `POST /api/v1/admin/seed-database`.
El endpoint exige rol Admin y **no existe en producción**.

---

## Desarrollo

### Backend

```bash
dotnet build CrmSaaS.sln
```

```bash
dotnet test CrmSaaS.sln
```

### Frontend

```bash
cd web && npm run lint
```

```bash
cd web && npm run build
```

La línea base de lint es **0 errores**. Quedan ~178 avisos de deuda heredada
(`any`, funciones vacías) que se reducen por fases; están documentados en
`web/eslint.config.js`.

### Idiomas

La aplicación se traduce en **tiempo de compilación** con `@angular/localize`.
Español es el idioma de origen; inglés se traduce desde `src/locale/messages.en.xlf`.

`ng build` produce **una copia completa por idioma**:

```
dist/web/browser/
├── es/    ← idioma por defecto
└── en/
```

Esa es la contrapartida de traducir al compilar: no se descarga ningún catálogo en el
navegador y ningún texto puede faltar en ejecución, pero cada idioma es un artefacto y
cambiar de idioma recarga la página. Como el token de acceso vive en memoria por
seguridad, cambiar de idioma obliga a iniciar sesión de nuevo.

En desarrollo `npm start` sirve el idioma de origen (español) sin prefijo de ruta.

#### Al añadir o cambiar textos

```bash
cd web && npm run i18n:extract
```

Eso actualiza `src/locale/messages.xlf`. Después hay que **traducir las cadenas nuevas**
en `src/locale/messages.en.xlf`, que las marca con `state="needs-translation"`.

El CI comprueba las dos cosas: que el catálogo esté al día con el código y que no quede
ninguna cadena sin traducir. Sin esas comprobaciones, un texto nuevo aparecería en
español dentro de la versión inglesa y nadie lo notaría hasta que lo viera un usuario.

Para compilar un solo idioma mientras se desarrolla: `npm run build:es` o `npm run build:en`.

#### Cómo se elige el idioma

nginx redirige `/` al idioma que pide el navegador en `Accept-Language`, con español por
defecto. La redirección es **302 y no 301** a propósito: un permanente se cachea para
siempre y dejaría clavado en `/en/` a quien entrara una vez con el navegador en inglés.

Desde la aplicación se cambia con la paleta de comandos (`Ctrl/Cmd + K` → «Cambiar
idioma»), que conserva la ruta actual.

---

## Estructura

```
src/
  BuildingBlocks/       Primitivas compartidas: dominio, outbox, seguridad, behaviors de MediatR
  Host/ApiHost/         Composición de la aplicación, pipeline HTTP, hubs de SignalR
  Modules/              13 módulos, cada uno con Domain / Application / Infrastructure / Presentation
tests/
  UnitTests/            Tests de dominio y handlers (xUnit + NSubstitute + FluentAssertions)
  IntegrationTests/     Tests de API con WebApplicationFactory
web/                    Frontend Angular 21 (standalone components, Tailwind, Spartan-ng, NgRx + Signals)
docs/                   Estado del proyecto, roadmap y ADRs
```

### Módulos

`Identity` · `Projects` · `WorkItems` · `Ticketing` · `Notifications` · `Calendar`
`Communication` · `Docs` · `Reporting` · `Tags` · `Teams` · `Webhook`

Cada módulo tiene su propio `DbContext`. La comunicación entre módulos es por
integration events despachados con el patrón Outbox, nunca por referencia directa
entre dominios.

---

## Arquitectura

- **Monolito modular.** Separación física por bounded context, preparada para
  extraer servicios si la carga lo justifica. No se empieza por microservicios.
- **CQRS con MediatR.** Pipeline: `ValidationBehavior` → `WebhookDispatchBehavior`
  → `AuthorizationBehavior` → handler.
- **Outbox.** Los eventos de integración se persisten en la misma transacción que
  el cambio de estado y los despacha `OutboxDispatcherWorker`.
- **Multi-tenant.** Todas las entidades llevan `TenantId`.
- **Tiempo real.** SignalR en `/hubs/notifications`, `/hubs/board`, `/hubs/tickets`.

Las decisiones y sus alternativas descartadas están en `docs/adr/`.

---

## Endpoints principales

| Método | Ruta |
|---|---|
| POST | `/api/v1/auth/login` |
| POST | `/api/v1/auth/refresh` |
| GET | `/api/v1/auth/users/me` |
| GET · POST | `/api/v1/projects` |
| GET · POST | `/api/v1/tasks` |
| PATCH | `/api/v1/tasks/{id}/move` |
| POST | `/api/public/v1/tickets` (público, con rate limit) |
| GET | `/api/v1/tickets` |
| PATCH | `/api/v1/tickets/{id}/assign` |
| GET | `/api/v1/notifications` |

La referencia completa está en Scalar, en el entorno de desarrollo.

---

## Seguridad

- Access token de 15 minutos, refresh token de 7 días. Se distinguen por el claim
  `token_type` y el middleware rechaza un refresh token usado como credencial de acceso.
- Rate limiting global, y políticas estrictas en login y en el alta pública de tickets.
- Límite de intentos fallidos de acceso, por cuenta y por dirección.
- RBAC (`Admin` / `Member` / `Guest`) y ABAC para el cambio de estado de tareas.
- Lectura cerrada por defecto dentro de la organización: cada persona ve lo suyo, lo asignado y lo
  compartido, y quien administra lo ve todo. La regla vive en el filtro global de cada módulo.
- Errores en formato RFC 7807; en producción nunca se expone el detalle interno.
