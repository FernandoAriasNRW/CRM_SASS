# Auditoría del proyecto — 3 de septiembre de 2026

Este documento recoge lo que se midió, no lo que se supone. Cada número de aquí
salió de ejecutar algo; los que no se pudieron medir se dicen como tales.

## 1. Lo que está verde

| Suite | Resultado |
|---|---|
| Unitarias backend (xUnit) | 312 pasan, 0 fallan |
| Integración (Testcontainers + MySQL) | 130 pasan |
| Unitarias frontend (Karma) | 136 pasan |
| E2E (Playwright) | 76 pasan |
| Lint frontend | 0 errores, 167 avisos |
| Build de los dos idiomas | correcto, sin cadenas sin traducir |

La compilación de la solución es correcta.

## 2. Defectos encontrados

### 2.1 La cobertura del CI no medía nada — resuelto

`ci.yml` ejecuta las pruebas con la opción de recolección `XPlat Code Coverage` y
después sube `./coverage` como artefacto. Ninguno de los dos proyectos de test
referenciaba `coverlet.collector`, que es quien implementa ese recolector.

El resultado: `dotnet test` escribía por consola

> No se encuentra ningún objeto datacollector con el nombre descriptivo "XPlat Code Coverage"

…y **devolvía código 0**. El CI seguía verde y publicaba un artefacto vacío. La
cobertura llevaba desde su creación sin medirse, y el aviso estaba a la vista de
cualquiera que leyera el log entero.

Es el mismo patrón que ya mordió en la Fase 4 con `dotnet ef --no-build`: una
herramienta que informa del problema por consola pero no lo señala en el código de
salida. **Un paso de CI que no puede fallar no es un paso de CI.**

Resuelto: `coverlet.collector` en ambos proyectos, `coverage.runsettings` para
decidir qué se mide, `scripts/cobertura.sh` para fusionar las dos suites, y un
umbral que **sí** rompe el build. Se comprobó en las dos direcciones: con umbral 60
devuelve 0, con umbral 95 devuelve 1 y escribe un `::error::`.

### 2.2 Dos referencias de proyecto rotas — resuelto

`tests/IntegrationTests/IntegrationTests.csproj` contenía:

```xml
<ProjectReference Include="....srcModulesCustomFieldsCustomFields.Infrastructure..." />
```

Las barras invertidas se habían perdido en algún reemplazo automático. MSBuild lo
degradaba a aviso (MSB9008) y compilaba igual, porque `ApiHost` arrastra esos dos
proyectos de forma transitiva. Es decir: la referencia estaba rota **y era
redundante**. Se eliminaron las dos líneas; el proyecto compila ahora con 0 avisos.

### 2.3 Un `TypeError` que se lanzaba en cada ejecución sin romper nada — resuelto

Al subir a propósito el umbral del frontend para comprobar que el paso podía
ponerse rojo, el log dejó ver esto:

> `TypeError: this.authStore.getTokenExpiresAt is not a function`

`app.component.spec.ts` sustituía `AuthSignalStore` por un objeto literal con dos
miembros. El efecto del constructor de `SessionManagerService` llama a
`getTokenExpiresAt()`, que el doble no tenía, y **Angular se traga los errores que
se lanzan dentro de un `effect`**: salían por consola y las 136 pruebas seguían en
verde.

El doble llevaba además tiempo desviado de la clase real: exponía `user` donde
`AuthSignalStore` expone `userInfo`.

Se arregló usando el store de verdad —sólo depende de `Router`, ya provisto por
`provideRouter([])`— en lugar de completar el doble a mano. Completarlo sería jugar
al ratón y el gato: el siguiente miembro que se añada a la clase volvería a
romperlo en silencio.

No queda ninguna línea con `ERROR` en el log de la suite.

### 2.4 Un árbol de trabajo de git abandonado

`.claude/worktrees/goofy-khorana-d7c41d` sigue registrado, apuntando a la rama
`claude/goofy-khorana-d7c41d` en el commit `d0650fa`. Contiene una copia completa
del repositorio, incluidos duplicados de los `Dockerfile`. Conviene revisar si tiene
algo que rescatar y, si no, retirarlo.

### 2.5 Escritura entre inquilinos — resuelto

Varios `POST` enlazaban el comando **directamente del cuerpo de la petición**, y esos comandos
llevan `TenantId` dentro:

```csharp
group.MapPost("", async (CreateProjectCommand command, IMediator mediator) =>
{
  var result = await mediator.Send(command);   // el cuerpo manda
```

El `PATCH` y el `DELETE` del mismo archivo sí sacaban el inquilino del token. Sólo el alta se
fiaba del cliente. Comprobado mandando un inquilino ajeno:

```
MI TENANT:       8351c5d2-8655-4400-ac95-64a14c29f360
TENANT AJENO:    a7fc1171-9f81-44d1-a759-e5582c9a22e7
RESPUESTA (201): {"tenantId":"a7fc1171-9f81-44d1-a759-e5582c9a22e7", ...}
```

**Cualquier usuario autenticado podía escribir en los datos de otra organización.** Y tenía un
segundo efecto, el que se veía: quien no mandaba el campo creaba la entidad con `Guid.Empty`,
así que el filtro global no volvía a encontrarla. El alta respondía 201 y la entidad era
invisible en el listado inmediatamente después — de ahí que el panel contara siempre cero.

Corregido en Projects (proyectos, espacios y carpetas), WorkItems, Calendar, Notifications,
Communication y Webhook, usando `IUserContext`, que es la abstracción que ya existía y busca el
claim sin distinguir mayúsculas. Los módulos nuevos —CustomFields, Comments, Automations,
Teams, Docs, Reporting— ya lo hacían bien; era deuda de los antiguos.

### 2.6 Escalada de privilegios en «mover una tarea» — resuelto

`PATCH /api/v1/tasks/{id}/move` recibía `actorId` y `actorRole` **por la cadena de consulta**, y
el manejador autoriza con:

```csharp
if (request.ActorRole != "Admin" && task.AssigneeId != request.ActorId)
    return Result<bool>.Failure("No tiene permisos para mover esta tarea");
```

Añadir `&actorRole=Admin` a la URL saltaba la comprobación entera. Los otros nueve endpoints del
mismo archivo ya leían el actor de las reclamaciones; éste se había quedado atrás. También pasaba
en la edición y el borrado de mensajes de Communication, donde bastaba con poner el
identificador de otra persona para editar sus mensajes.

### 2.7 El hash de la contraseña salía por la API — resuelto

`GET /api/v1/auth/users/me` devolvía:

```json
{"id":"…","email":"admin@acme.com","role":"Admin",
 "passwordHash":"$2a$12$SYuz87JtCjqF04J4LcM1l.nYgqTHtIzWcAcyw1BXnpOHZ1fQFZdBi", …}
```

El `UserDto` llevaba el campo dentro. Nadie lo necesitaba: quien verifica la contraseña al
iniciar sesión trabaja con la entidad de dominio del repositorio, y el emisor de tokens no lo
leía nunca. Es bcrypt con coste 12, así que no es catastrófico, pero es un hash de contraseña
viajando al navegador y quedándose en cachés y registros.

Se quitó el campo del DTO en lugar de filtrarlo en el endpoint: **un dato que no sale de ahí no
se puede filtrar por descuido más adelante.**

### 2.8 Arrastrar en el tablero no funcionaba — resuelto

El tablero llama con `POST /tasks/{id}/move` y cuerpo `{ newStatus }`. La API sólo tenía un
`PATCH` que leía `?status=`. Cada arrastre chocaba con un 405, la tarjeta volvía a su columna
por el camino de revertir y salía un aviso.

Ninguna prueba lo cubría: las de extremo a extremo simulan la respuesta de la API, así que
comprobaban que la tarjeta se movía en la pantalla contra un servidor que no existía. Es el
mismo agujero que dejó pasar lo de los comentarios.

### 2.9 El sembrado se tragaba sus errores — resuelto

`SeedAllAsync` atrapa la excepción de cada módulo por separado —correcto, para que el fallo de
uno no impida sembrar los demás— pero terminaba escribiendo «completed successfully» pasara lo
que pasara, y `Program.cs` registraba el fallo global como **aviso**.

La siembra de Projects llevaba fallando en silencio: la aplicación arrancaba sin un solo
proyecto ni tarea. Ahora se acumulan los módulos que fallaron, se lanza al final con la lista, y
el host lo registra como error.

## 3. Cobertura: el punto de partida real

### Lo que se midió primero, y por qué engañaba

Con el recolector ya funcionando, la primera cifra —sólo pruebas unitarias, todo
incluido— fue **18,0 %**. Engaña en dos direcciones a la vez:

- **Hacia abajo:** de las 16.278 líneas del informe, **7.366 eran migraciones de
  Entity Framework**. Código generado por `dotnet ef`, que nadie escribió y que
  ninguna prueba puede ni debe ejecutar. El 45 % del total, todo a cero.
- **Hacia arriba:** faltaban diez módulos enteros. `tests/UnitTests` referencia los
  proyectos uno a uno, así que `Reporting`, `Docs`, `Tags`, `Teams`,
  `Notifications`, `Communication` y casi todo `Automations` y `Comments` fuera del
  dominio **no aparecían en el informe**. Una métrica que omite lo no probado
  siempre miente a favor.

### Cómo se mide ahora

`coverage.runsettings` decide explícitamente qué cuenta: fuera migraciones,
`*.Designer.cs`, `ModelSnapshot`, `Program.cs` y lo marcado como generado por el
compilador.

Y se miden **las dos suites juntas**, fusionadas con ReportGenerator. Ninguna basta
sola: las unitarias cubren el dominio, y las de integración son las únicas que
cargan `Infrastructure` y los endpoints —y las únicas que, al levantar la API
entera vía `ApiHost`, hacen visibles los diez módulos que faltaban, sin tener que
añadir sesenta referencias de proyecto a mano—.

Todo ello en `scripts/cobertura.sh`, que es lo que ejecuta el CI.

### La cifra

```
Cobertura de líneas ................. 70,8 %
  descontando Presentation .......... 63,0 %
Cobertura de ramas .................. 58,3 %
Frontend, líneas (Karma) ............ 47,7 %   (562 / 1.179)

Al empezar la auditoría era 68,8 / 60,4 / 55,3. La subida no viene de escribir pruebas para
subir el número, sino de cubrir los siete módulos que no tenían ninguna.
```

64 ensamblados, 509 clases, 349 archivos.

**El objetivo del 60 % ya estaba cumplido; nadie lo había calculado nunca.** Conviene
decirlo sin adornos: no es mérito de este trabajo, es que la medición faltaba.

### Por qué el 68,8 % está inflado, y en cuánto

La primera lectura de este informe fue que los endpoints de todos los módulos
estaban bien cubiertos. **Era falsa**, y merece explicarse porque el mismo error se
puede repetir.

Reparto por capa:

| Capa | Cubierto | Total | % | Peso |
|---|---:|---:|---:|---:|
| Domain | 2.018 | 3.218 | 62,7 | 29,7 % |
| Application | 1.446 | 2.990 | 48,4 | 27,6 % |
| **Presentation** | **2.358** | **2.396** | **98,4** | **22,1 %** |
| Infrastructure | 1.522 | 2.114 | 72,0 | 19,5 % |

`Presentation` pesa casi una cuarta parte de todo lo medido y sale al 98,4 %. No es
porque las pruebas llamen a los endpoints. Es porque en una API mínima las líneas

```csharp
group.MapGet("/kpi", async (...) => { ... });
```

**se ejecutan al registrar la ruta**, o sea, en cuanto la aplicación arranca. Basta
con que las pruebas de integración levanten el host una vez para que el registro de
rutas de los quince módulos cuente como cubierto, aunque nadie llame nunca a
ninguna.

Descontando esa capa, la cobertura de líneas real es **60,4 %** en lugar de 68,8 %.

Y hay una forma directa de comprobarlo: las rutas que las 97 pruebas de integración
llegan a tocar son sólo estas seis familias.

```
/api/v1/auth/…          /api/v1/projects
/api/v1/tasks/…         /api/v1/comments/…
/api/v1/automations/…   /api/v1/custom-fields/…
```

**Ninguna prueba llama a Reporting, Tags, Teams, Notifications, Communication,
Docs ni Ticketing.** Siete módulos sin una sola prueba de extremo a extremo.

Por eso ahora hay un **segundo umbral sobre la cobertura de ramas**: el registro de
rutas no tiene ramas, así que esa cifra no admite el engaño. Mide si se probaron los
dos lados de cada decisión, y está en 55,3 % — por debajo del 60 %. Ahí está el
trabajo de verdad.

### El reparto por ensamblado

Bien cubierto, donde se aplicó la disciplina de funciones puras en el dominio:

| Ensamblado | % |
|---|---:|
| Comments.Domain | 100 |
| WorkItems.Domain | 96,7 |
| Automations.Domain | 95,2 |
| WorkItems.Application | 93,1 |
| CustomFields.Domain | 88,9 |
| Ticketing.Domain | 84,8 |

Sin cubrir, ordenado por lo que más importa:

| Ensamblado | % | Por qué importa |
|---|---:|---|
| Reporting.Domain | 88,8 | el dashboard de la Fase 5 se apoya aquí; subió en §41 |
| Reporting.Application | **0** | idem |
| Tags.Application | **0** | |
| Teams.Application | **0** | |
| Communication.Application | **0** | |
| Notifications.Application | **0** | es el canal del que depende la exportación asíncrona |
| Docs.Application | 9,3 | el editor es el bloque 5B |
| Identity.Application | 23,6 | autorización: un fallo aquí no se ve hasta producción |
| Identity.Domain | 38,4 | |
| Notifications.Domain | 38,9 | |
| Docs.Domain | 41,2 | |
| Communication.Domain | 43,4 | |
| Calendar.Domain | 46,2 | |
| BuildingBlocks.Infrastructure | 47,7 | lo comparten todos los módulos |

Los seis módulos con `Application` a cero y `Presentation` al 100 % son
exactamente los que ninguna prueba llama. No es que la petición se salte la capa de
aplicación, como sugería la primera lectura de este documento: es que no hay
petición.

## 4. Sobre dos encargos que ya existen

### El módulo de automatizaciones ya está construido

Se entregó en el bloque 4D. `src/Modules/Automations` tiene 908 líneas repartidas en
dominio, aplicación, infraestructura y presentación: el agregado `AutomationRule` con
condiciones y acciones, el `EvaluadorDeCondiciones` como función pura, el
`MotorDeAutomatizaciones`, endpoints con vocabulario, la pantalla de administración y
el `PuenteDeAutomatizaciones` en el host que traduce eventos de `WorkItems` a
disparos. Su dominio está al 94,1 % de cobertura.

No hay que crearlo. Lo que sí tiene sentido es **ampliarlo** hacia lo que hoy ofrece
el mercado, que es un encargo distinto y está en el plan como bloque propio.

### Reporting tampoco parte de cero

`src/Modules/Reporting` ya existía con 1.348 líneas y ocho rutas. Al ejecutarlas por primera vez
aparecieron cuatro cosas:

**Los KPI eran en parte inventados.** `AvgLeadTimeDays: 2.5` y `AvgCycleTimeDays: 1.4` estaban
escritos a mano en el código, porque `WorkTask` no guardaba ninguna marca de tiempo y no había
con qué calcularlos.

**El diagrama de quemado era enteramente ficticio:**

```csharp
int remaining = Math.Max(0, totalTasks - (i / 2));
```

Bajaba una tarea cada dos días pasara lo que pasara, sin mirar nunca cuándo se completó nada, y
rellenaba el total a un mínimo de diez tareas para que la línea quedara bien en proyectos
pequeños. Un gráfico que no depende de los datos es una decoración con aspecto de medida, y es
peor que no tener gráfico: se toman decisiones mirándolo.

Ambos resueltos. Se añadieron `CreatedAtUtc` y `CompletedAtUtc` a `WorkTask` —migración
`AddTimestampsToWorkTask`, aplicada y verificada en MySQL—, con la marca de cierre puesta al
entrar en «Done» y **borrada al salir**: una tarea reabierta no está terminada, y conservar la
fecha del primer cierre mediría un trabajo que luego se deshizo. El tiempo de entrega y el
quemado salen ya de esas fechas.

El **tiempo de ciclo sigue sin poder calcularse** y por eso viaja como `null`: mide desde que el
trabajo empieza de verdad, y eso exige saber cuándo la tarea entró en «En Progreso». Sólo se
guarda el estado actual, no su historial. Un hueco visible es mejor que un número inventado —
quien lee el panel puede desconfiar de lo que no está, pero no de lo que parece medido. Tenerlo
exigiría una tabla de historial de estados; es la decisión pendiente.

**Reporting viola el aislamiento entre módulos.** `Reporting.Infrastructure` referencia
`Projects.Infrastructure`, `WorkItems.Infrastructure` y `Ticketing.Infrastructure`, y consulta
sus `DbContext` directamente. Es la deuda arquitectónica más grande del repositorio y sigue ahí:
tocarla es rehacer el módulo, no un arreglo.

**Los modelos de lectura son código muerto.** `TaskReadModel`, `ProjectReadModel`,
`TicketReadModel` y sus consumidores existen, pero no hay ningún `AddMassTransit` ni
`AddConsumer` en el host: nunca se registran ni se pueblan. Por eso `Reporting.Domain` estaba al
0 %. O se conectan y el repositorio pasa a leer de ellos —que es lo que resolvería también la
violación de aislamiento—, o se borran; mantenerlos como están sólo confunde a quien los lea.

## 5. La deuda de Reporting — resuelta

### El problema

`Reporting.Infrastructure` referenciaba **seis proyectos de otros tres módulos** —Projects,
WorkItems y Ticketing, con sus capas de infraestructura incluidas— para que `DashboardRepository`
consultara sus `DbContext` directamente. Es la regla que sostiene el monolito modular, rota de
lleno: cualquier cambio en el esquema de otro módulo llegaba hasta aquí sin pasar por ningún
contrato.

Y había una segunda parte. El módulo tenía tres modelos de lectura —`ProjectReadModel`,
`TaskReadModel`, `TicketReadModel`— alimentados por consumidores de MassTransit. **Corrijo aquí
lo que dije antes en este mismo documento**: no eran código muerto. Se registran, por
`Assembly.Load` con el nombre en texto desde `BuildingBlocks.Infrastructure`, y las tablas tenían
filas: 6 proyectos y 113 tareas.

Lo que sí eran es inservibles. Los tres consumidores atendían **sólo a eventos de creación** —
ninguno de cambio de estado, actualización ni borrado—, así que una tarea se quedaba en «To Do»
para siempre y un proyecto al 0 % de avance. Y nadie los leía: el repositorio del panel los
ignoraba y consultaba las tablas de los otros módulos. Una proyección que no se actualiza no es
una caché, es una trampa para quien la conecte después creyendo que está al día.

### Lo que se hizo

Las consultas del panel viven ahora en `ApiHost/Reporting/ConsultasDelPanel.cs`. **El host es
donde este proyecto compone lo que cruza módulos** —el mismo sitio y el mismo motivo que
`PuenteDeAutomatizaciones`—. Reporting sigue declarando el contrato `IDashboardRepository`; sólo
cambia quién lo implementa: el módulo dice qué necesita, el host sabe de quién sacarlo.

Los modelos de lectura y sus consumidores se eliminaron, con migración
`QuitarModelosDeLecturaMuertos` que retira las tres tablas, aplicada y verificada.

Se descartó la alternativa de alimentar el panel desde esas proyecciones: habría exigido
consumidores para todos los eventos que cambian el estado, un relleno inicial para lo que ya
existe, y habría metido consistencia eventual justo en las cifras que se acababan de hacer
honestas. Queda anotado como la evolución natural si algún día el panel necesita no consultar
tres módulos en caliente.

### Dos infracciones más, encontradas por la prueba que lo vigila

Al escribir el guardián apareció lo que no se veía a simple vista: **`Tags.Application`
referenciaba `Teams.Domain` y `Projects.Domain`** para que dos manejadores crearan una etiqueta
al nacer un equipo o un proyecto. Esos manejadores están ahora en
`ApiHost/Tags/AutomaticTags.cs`.

`ModuleIsolationTests` recorre los `.csproj` en disco —no los ensamblados cargados, para
ver también los módulos que el proyecto de pruebas no referencia, que es donde nadie mira— y
falla si un módulo referencia a otro o al host. **Hoy: cero infracciones en toda la solución.**

Una regla de arquitectura que sólo vive en la cabeza de quien la escribió se rompe en cuanto
entra alguien nuevo, o en cuanto pasan unos meses.

### De camino

El registro de consumidores buscaba los ensamblados por nombre en texto y se tragaba el fallo
con un `catch { // Ignore if not found }`. Un módulo renombrado dejaba de recibir sus mensajes y
el sistema arrancaba como si nada. Ahora un nombre que no carga revienta el arranque: es un
error de configuración, no una circunstancia.

## 6. Las preferencias de notificación — resueltas

`GET /api/v1/notifications/preferences` devolvía un objeto con valores fijos escritos en el
propio endpoint, y `PUT` era literalmente esto:

```csharp
group.MapPut("/preferences", (object prefs) => Results.Ok(prefs));
```

Devolvía el cuerpo recibido. **No guardaba nada.** La pantalla funcionaba entera —los
interruptores se movían, salía el aviso de «Preferencias guardadas»— y al recargar todo volvía a
su sitio. Prometer y no cumplir es peor que no ofrecerlo.

Ahora hay entidad de dominio, tabla `NotificationPreferences` con índice único por persona y
organización (migración `AddNotificationPreferences`, aplicada y verificada), y los dos endpoints
enrutados por MediatR.

Decisiones que merecen constar:

- **Todo llega activado salvo lo que molesta.** Lo que la persona espera —le asignan algo, la
  mencionan, su exportación terminó— viene encendido, porque no recibirlo se vive como que el
  sistema falla. Lo que informa de actividad ajena —una tarea que completó otro, un ticket que
  tocó otro— viene apagado: encendido hace ruido, y el ruido acaba con la persona ignorando
  *todos* los avisos, incluidos los que importaban.
- **El aviso de exportación terminada llega encendido y se puede apagar**, que era la condición
  explícita del encargo para la Fase 5.
- **Las horas se guardan como `TimeOnly`, no como texto**, y una hora ilegible se rechaza en vez
  de sustituirse por algo razonable. Guardar en silencio unas horas de silencio distintas de las
  que la persona escribió es de los fallos que se descubren semanas después, al no recibir un
  aviso.
- **El tramo de silencio cruza la medianoche.** De 22:00 a 08:00 es el caso normal, y con la
  comparación ingenua —«después del inicio *y* antes del fin»— no silencia nunca nada. El fallo
  sólo se notaría de madrugada. Es una función pura con la hora como argumento, para poder
  probar la medianoche sin esperar a que sean las doce.
- **Un tipo de aviso que nadie declaró pasa.** Si alguien añade un aviso y olvida ponerlo en la
  lista, el fallo es que se recibe de más —molesto y visible— y no que se pierde en silencio,
  que es el fallo que nadie detecta.
- **Leer no crea la fila.** Consultar no es modificar, y escribir en una petición de lectura
  convierte cada apertura de la pantalla en una escritura. Se materializan al guardar.

La prueba que lo cubre no se queda en el código de estado ni en lo que devuelve el `PUT`:
**vuelve a preguntar en otra petición**. Es la lección del `PATCH` que no guardaba, de la Fase 4.

## 7. Docker y CI/CD

### 7.1 La comprobación de salud llevaba 1.590 fallos seguidos

`docker ps` mostraba `crm_saas_api` como **unhealthy** desde hacía horas. El motivo:

```
exec: "curl": executable file not found in $PATH
```

El `healthcheck` del compose invocaba `curl`, y la imagen `mcr.microsoft.com/dotnet/aspnet:9.0`
no lo trae. Tampoco `wget`. **Nunca había pasado ni una sola vez.**

No es cosmético. Con `depends_on: condition: service_healthy` el arranque se queda colgado
para siempre, y en Swarm o ECS es un servicio al que no se le enruta tráfico jamás. Cualquier
plataforma que respete la comprobación consideraba la API caída.

Se resolvió **sin instalar nada**: la propia aplicación acepta `--health-check`, hace la
petición a `/health/live` y sale con 0 o 1. Instalar `curl` con apt era la alternativa obvia y
se descartó por tres motivos: añade una descarga de red a cada construcción —que de hecho
falló al intentarlo, dejando el build roto por algo ajeno al proyecto—, engorda la imagen, y
suma superficie de CVE para pedir una URL. El proceso que sabe responder es el mismo que se
quiere comprobar.

Comprobado en las dos direcciones: contenedor en marcha → `healthy`, salida 0; sin servidor
detrás → salida 1 y `La sonda de salud falló: Connection refused`.

### 7.2 Y la del frontend tampoco habría pasado

Al escribirla apareció el mismo tipo de fallo por otro motivo: nginx escucha en
`0.0.0.0:8080` —sólo IPv4— y dentro del contenedor `localhost` resuelve primero a `::1`. La
comprobación moría con «Connection refused» mientras el sitio se servía perfectamente desde
fuera. Con `127.0.0.1` funciona.

Se detectó porque se ejecutó la imagen y se miró el estado, no porque se leyera el fichero.

### 7.3 La imagen del frontend ignoraba el lockfile

```dockerfile
RUN npm install --legacy-peer-deps
```

`npm install` resuelve el árbol de nuevo en lugar de respetar `package-lock.json`, así que la
imagen podía llevar versiones distintas de las que probó el CI. Y `--legacy-peer-deps` escondía
los conflictos entre pares en vez de mostrarlos. **Una imagen que no se puede reproducir desde
el repositorio no sirve para diagnosticar nada cuando falla en producción.** Ahora es `npm ci`.

### 7.4 No había `.dockerignore`

Ninguno de los dos contextos lo tenía, y ambos Dockerfiles hacen `COPY . .`. Se enviaban al
demonio de Docker el repositorio entero, los `bin/` y `obj/` de sesenta y ocho proyectos,
`web/node_modules` y el historial de git.

Además de lento, es incorrecto en dos sitios concretos: los `obj/` compilados en Windows llevan
rutas absolutas dentro de `*.nuget.g.props`, y el `node_modules` del anfitrión trae los
binarios nativos de Windows de esbuild y rollup, que pisan los de Linux que `npm ci` acaba de
instalar. Los dos fallan con mensajes que no mencionan la causa.

### 7.5 Las dos imágenes corrían como root

Ahora la API usa el usuario `app` (UID 1654) que la imagen base de .NET define desde la
versión 8, y el frontend pasa a `nginxinc/nginx-unprivileged` (UID 101). Verificado con `id`
dentro de los contenedores.

Es lo que permite desplegar en OpenShift y en cualquier clúster con una política que lo exija.
El precio es que nginx escucha en el 8080 en vez del 80 —un proceso sin privilegios no puede
abrir un puerto por debajo de 1024—, así que el compose mapea `4200:8080`.

### 7.6 Las redirecciones llevaban el puerto interno

Al pasar al 8080 salió a la luz algo que ya estaba mal: nginx construye redirecciones
absolutas con el puerto en el que escucha, así que la raíz respondía

```
Location: http://localhost:8080/es/
```

Detrás de un proxy, un balanceador o un ingress —o sea, en cualquier despliegue real— eso manda
al visitante a un puerto que no está publicado. Con `absolute_redirect off` la redirección es
relativa (`/es/`) y el navegador conserva el esquema, el dominio y el puerto por los que llegó.

Con el puerto 80 el fallo estaba igual de presente pero se camuflaba en local.

### 7.7 El CI no construía ninguna imagen

Nada de lo anterior podía salir a la luz: los Dockerfiles sólo se ejercitaban cuando alguien
los usaba a mano.

Hay ahora un trabajo `imagenes` que construye y publica en GHCR, en `linux/amd64` y
`linux/arm64`, con SBOM y atestación de procedencia, caché de capas en Actions, y etiquetado
por commit, rama y versión semántica. En los pull requests construye pero no publica. Y arranca
la imagen del frontend para comprobar que se declara sana y sirve la aplicación de verdad,
porque construir sólo demuestra que compila.

### 7.8 Los despliegues eran teatro

```yaml
- name: Desplegar backend
  run: 'echo "Pendiente: integrar con el proveedor cloud"'
```

Dos trabajos, «Desplegar a staging» y «Desplegar a producción», con ese contenido. **Salían en
verde.** El panel de Actions decía que producción se había actualizado y no era cierto.

Un despliegue que siempre tiene éxito porque no hace nada es peor que no tenerlo: quita las
ganas de mirar. Se quitaron los dos.

Lo que queda en su lugar es lo que hace falta para desplegar en cualquier sitio: imágenes
versionadas y publicadas, un `docker-compose.prod.yml` que las consume sin compilar nada en el
servidor, y `docs/DESPLIEGUE.md` con lo que hay que saber para Kubernetes, OpenShift, Cloud
Run, App Runner y Container Apps. El último paso —qué plataforma, con qué credenciales— es una
decisión que no está tomada, y el sitio donde añadirla está marcado en el workflow.

### Lo que hay que tener presente al desplegar

- **Las migraciones se aplican al arrancar** y, si fallan, la aplicación no sirve nada. Con
  varias réplicas todas lo intentan a la vez; MySQL las serializa, pero la primera migración
  larga convertirá eso en una carrera. Cuando llegue, hay que sacarla a un paso previo.
- **`/health/live` y `/health/ready` no son intercambiables.** Usar «listo» como sonda de
  vida reinicia la aplicación cada vez que la base de datos tose, lo cual no arregla la base y
  sí tira las conexiones que aún funcionaban.
- **Desplegar por digestión, no por etiqueta.** `latest` y los nombres de rama se mueven.

## 9. Fase 5A — el menú de navegación

### 9.1 Tres borrados que no borraban

Al construir la papelera aparecieron tres endpoints que decían haber hecho algo y no lo hacían.
Es la misma familia que la cobertura que no se medía, el sembrador que decía «completado» y el
`PUT /notifications/preferences` que devolvía lo que le mandabas.

| Endpoint | Qué hacía | Qué devolvía |
|---|---|---|
| `DELETE /api/v1/tickets/{id}` | Leía el ticket, comprobaba que existía y **nada más** | 204 |
| `DELETE /api/v1/tasks/{id}` | Cargaba la tarea y la volvía a guardar **sin tocarla** | 204 |
| `DELETE /api/v1/projects/{id}` | Borraba bien, pero guardaba el **TenantId** en `DeletedBy` | 204 |

Los dos primeros dejaban el elemento en la lista al recargar. El tercero borra de verdad, pero
el registro de quién borró un proyecto decía el identificador de la empresa en todas las filas,
que es tanto como no guardarlo.

Los tres están arreglados y los tres tienen prueba de integración que comprueba **que
desaparece de la lista**, no que responda 204: responder 204 ya lo hacían.

### 9.2 Un desajuste de vocabulario en los permisos — resuelto

La tabla `EntityPermissions` guarda hoy 185 filas, todas por rol y de módulo entero, con
`EntityType` en plural: `"Tasks"`, `"Projects"`, `"Docs"`. Los comandos, en cambio, piden
autorización en singular: `EntityType => "Task"`.

**Nunca casan.** Un permiso por rol sobre «Tasks» no llega a consultarse cuando un comando
pregunta por «Task», así que la autorización granular por rol no está haciendo nada; lo que
decide hoy es el atajo de administrador y el permiso por defecto de los miembros.

No se ha cambiado aquí a propósito: unificar el vocabulario altera quién puede hacer qué en toda
la aplicación, y eso merece su propio trabajo con sus propias pruebas, no un arreglo de paso
dentro de otra cosa. La compartición nueva escribe en **singular**, que es el vocabulario que sí
se consulta, para que compartir algo conceda acceso de verdad donde se comprueba.

**Resuelto en septiembre de 2026.** La tabla tiene un solo vocabulario, en singular
(`TiposDePermiso`), y se normaliza al crear cada permiso y al consultarlo, no sólo en la
migración: una pestaña abierta desde antes del cambio sigue mandando «Tasks» y no debe volver a
crear una fila huérfana. La migración `PermisosEnSingular` convierte las filas existentes y, si una
persona o un rol ya tenía las dos, conserva la del singular, que era la única que se aplicaba.

De paso, el servicio no ordenaba: con un permiso sobre una tarea y otro sobre todas las tareas,
MySQL devolvía cualquiera de los dos. Ahora gana el concreto.

**Cambia lo que puede hacer la gente.** Los niveles por rol empiezan a aplicarse tal como están
guardados. Con los sembrados, un miembro sigue igual (edita tareas, proyectos y documentos) y un
invitado pasa de no poder editar tareas a poder hacerlo, que es lo que la pantalla ya decía.

### 9.2 bis Personas y permisos, abiertos a cualquier miembro — resuelto

Encontrado al preparar las pruebas de lo anterior, con un miembro contra la aplicación levantada.
La pantalla de administración tenía guarda; **la API no**. `POST /users` con rol «Admin»
respondía 201 a un miembro, igual que cambiarse el rol con `PUT /users/{id}`, borrar personas o
leer y cambiar `/permissions`. Cualquiera de la organización podía hacerse administrador en dos
peticiones.

Esos endpoints exigen ahora el rol «Admin». El directorio (`/users/tenant`) y el perfil propio
siguen abiertos, porque los usan las menciones y los selectores de responsable.

Salieron dos fallos más al limpiar los datos de la sonda: **no se podía borrar a ningún
administrador** —la cuenta que protege al último no se traducía a SQL— y **se podía quitar el rol
al último administrador**, dejando la organización sin nadie que la gestione.

**El token de invitado se ha quitado.** `POST /auth/guest-token` emitía, a cualquiera y sin
credenciales, un token con rol «Guest» que pasaba todas las comprobaciones de sesión de la API. No
llegó a funcionar —su política de límite de peticiones no existía y respondía 409—, así que se
quitó antes de que alguien arreglara esa política y abriera la API entera.

**En su lugar, la entrada de tickets.** Los clientes de una organización abren tickets desde su
propia web o su backend con `POST /api/v1/ticket-intake` y una **clave de entrada** en la cabecera
`X-Api-Key`:

- La clave **sólo sirve para crear tickets** y **fija la organización**: no hace falta identificador
  público de organización y quien llama no puede elegir dónde cae el ticket. Se guarda su hash, se
  enseña una vez, se puede revocar y la gestiona un administrador (pestaña «Entrada de tickets»).
- **Obligatorio**: asunto, mensaje, nombre, email, teléfono y empresa. **Opcional**: adjuntos
  (hasta 10 imágenes o vídeos de 50 MB), clasificación, etiquetas, equipo, estado y prioridad.
- Acepta JSON y multipart. CORS abierto sólo en ese endpoint, sin credenciales, y límite de
  peticiones por clave.
- La página `/support` se quitó: la sustituyen los ejemplos que da la pantalla de claves, con la
  URL y la clave ya puestas.

Probado desde un navegador en otro origen con una imagen y un vídeo reales, guardados en
Cloudinary. Salió un fallo: un vídeo corrupto hacía responder 500; ahora es un 400 con el nombre del
fichero, y lo ya subido se borra.

De paso, dos cosas de la ficha del ticket: **las etiquetas no se guardaban nunca** (la pantalla las
mandaba y el comando no tenía dónde recibirlas) y **el botón «Adjuntar» no hacía nada**. El botón
«Nuevo ticket» sólo lo veían los administradores por una directiva que no consultaba permisos de
verdad; ahora lo ve todo el mundo, como el de tareas, y decide el servidor.

**Proyectos, tickets y documentos piden autorización**, como ya hacían las tareas. Sus comandos de
escritura implementan `IAuthorizeEntity`, y el inquilino se toma de la sesión, no de la petición.
Los comandos de páginas de Documentos no llevan el documento, así que comprueban el nivel sobre los
documentos en general: compartir un documento concreto con permiso de edición no basta para editar
sus páginas si el rol tiene sólo lectura. La pantalla gana la fila de tickets, y la migración
`PermisosDeTickets` siembra «Edit» para miembros e invitados, que es lo que ya podían hacer.

### 9.3 El sembrador falla al arrancar sobre una base ya sembrada

Levantando la API contra la base de desarrollo con datos, la siembra falla en dos módulos:
`Tags` por clave duplicada (`IX_Tags_TenantId_Name`) y `Projects` por un índice fuera de rango.
La aplicación arranca igual y avisa —eso funciona— pero conviene saber que el sembrador no es
idempotente. No bloquea nada y no se ha tocado en esta fase.

---

## 10. Fase 5D — la exportación de informes

### 10.1 El informe que constaba generado sin haberse generado

`POST /reports/{id}/generate` respondía 200, marcaba el informe como generado y guardaba
`GeneratedFileUrl = "/reports/{id}/{nombre}.pdf"`. **Esa ruta no la servía ningún endpoint y ese
fichero no existía.** En la base de desarrollo había tres informes con URLs así.

Es el mismo patrón que el borrado que no borraba y que la cobertura que no se medía, con un
agravante: aquí ya se había arreglado *una* capa del problema —el DTO no copiaba esos campos, así
que ni siquiera llegaban a la pantalla— y al arreglarla quedó a la vista que lo que llegaba
tampoco era cierto.

Los cuatro campos (`IsGenerated`, `GeneratedFileUrl`, `GeneratedAt`, `ErrorMessage`) se han
quitado del informe, con su migración. Además de mentir, eran **un solo juego de campos para
muchas exportaciones**: el mismo informe se exporta en PDF y en Excel, por dos personas a la vez,
y la segunda pisaba a la primera.

### 10.2 El trabajador de segundo plano exportaba ficheros vacíos

Encontrado **verificando contra la aplicación levantada**, no por las pruebas.

El generador de exportaciones corre sin petición HTTP, así que no hay usuario, así que
`TenantDbContext.CurrentTenantId` vale `Guid.Empty` y el filtro global no casa con ninguna fila.
Resultado:

| | API en pantalla | Fichero exportado |
|---|---|---|
| Proyectos | 5 | **0** |
| Tareas | 15 | **0** |
| Tickets abiertos | 215 | **0** |

El fichero salía bien formado, con su nombre, su tamaño y su aviso de «ya está listo». **Nada
fallaba.**

**Y mis propias pruebas de integración no lo cazaron**, porque comprobaban que el CSV contuviera
la palabra «Proyectos» —el encabezado— y no lo que ponía al lado. Comprobar que un informe tiene
la forma correcta no es comprobar que dice la verdad. Se añadieron dos pruebas que comparan el
fichero **contra los números que devuelve la API**.

El arreglo es `TenantDbContext.ComoInquilino(tenantId)`: declara el inquilino para las consultas
de un trabajo de segundo plano sin apagar los demás filtros. La alternativa,
`IgnoreQueryFilters()`, habría hecho salir en los informes lo archivado y lo borrado, que es peor
porque no se nota.

### 10.3 El sembrador estaba roto sobre una base nueva, por la misma causa

Anotado en §9.3 como «no es idempotente». La causa real es la de 10.2: el sembrador tampoco tiene
petición, así que insertaba tres espacios, los releía a través del filtro, obtenía cero filas y
lanzaba en `existingSpaces[0]`. Con el paso de Projects caído, **las tareas tampoco se creaban**,
porque dependen de que haya proyectos.

Se veía en cualquier ejecución filtrada de las pruebas de integración, que levantan un MySQL
limpio: fallaban las que necesitan tareas. En la ejecución completa pasaban, que es la clase de
intermitencia que se acaba culpando al azar.

Arreglado declarando el inquilino en los diez contextos que el sembrador usa.

---

## 11. Fase 5D — el constructor y la programación

### 11.1 Un `with` de record que dejaba los filtros sin validar

`DefinicionDeInforme` tenía la lista de filtros expuesta así:

```csharp
public IReadOnlyList<FiltroDeInforme> FiltrosAplicados { get; } = Filtros ?? [];
```

Parece correcto y no lo es: **el `with` de los records copia el campo de respaldo del original en
lugar de volver a ejecutar el inicializador**. Una definición modificada con
`with { Filtros = ... }` conservaba la lista vieja —vacía—, así que sus filtros **no se validaban
ni se aplicaban**: el informe salía con todas las filas y sin dar ningún error.

Lo cazó una prueba, no la lectura del código. La forma correcta es una propiedad calculada
(`=> Filtros ?? []`), que no tiene campo que copiar.

### 11.2 Lo que se decidió no admitir, y por qué

Tres decisiones que reducen lo que el producto ofrece, a propósito:

- **El día 31 en una programación mensual se rechaza.** Un informe programado el 31 no se
  generaría en febrero ni en los meses de treinta días: cuatro meses al año fallando en silencio.
  Se admite hasta el 28 y el mensaje explica el motivo.
- **No hay frecuencia «cada hora».** Un informe que llega cada hora se deja de leer el segundo día
  y se convierte en ruido que además esconde los que sí importan.
- **La definición no guarda SQL ni opciones de ECharts.** Lo primero convertiría el constructor en
  una vía de ejecución de consultas arbitrarias; lo segundo ataría los informes que construyan los
  usuarios a la librería de gráficas, y cambiarla algún día invalidaría su trabajo.

### 11.3 La hora de los informes programados es la del servidor

La programación guarda **hora local**, no UTC, porque quien pide un informe «cada lunes a las 8»
lo quiere a las 8 de su mañana y guardar UTC obliga a una conversión que se rompe dos veces al año
con el cambio de hora.

Pero **no hay zona horaria por inquilino**, así que el planificador usa la del servidor. Mientras
todos los clientes estén en el mismo huso no se nota; en cuanto haya uno fuera, sus informes
llegarán con las horas de diferencia que corresponda. Hace falta una zona horaria por inquilino
—o por persona— y convertir en el planificador.

---

## 12. Fase 5C — el panel

### 12.1 El gestor de paneles que no gestionaba nada

Se podían crear paneles, ponerles nombre y marcarlos como públicos, y **pulsar uno no hacía
nada**: `selectDashboard` guardaba la selección en una señal que ninguna plantilla leía, y la
columna `WidgetsJson` no la escribía ni la leía ningún código. La tabla tenía **cero filas**: la
funcionalidad nunca llegó a usarse.

Es el mismo patrón que el borrado que no borraba y el informe que constaba generado. La diferencia
es que aquí no había nada que arreglar: se le ha dado significado a la columna y a la pantalla.

### 12.2 Una serie temporal ordenada por cantidad

El motor de informes ordenaba **siempre** de mayor a menor. Parece razonable —lo grande primero—
y destroza cualquier serie temporal: «tickets abiertos por mes» salía `2026-08, 2026-09, 2026-07`,
y una gráfica de líneas con el eje de tiempo desordenado no dice nada.

**No lo cazó ninguna prueba**: se vio mirando la salida real del panel. Ahora las fechas se ordenan
por fecha y hay una prueba que lo vigila.

### 12.3 Un `Guid` en el sitio equivocado, que compilaba

El endpoint de guardar la disposición pasaba el identificador del panel donde va el de la persona:

```csharp
new GuardarDisposicionCommand(tenantId, id, userId, cuerpo.Widgets)
//                                      ↑ panel   ↑ persona   — el comando espera (tenant, user, panel)
```

Tres `Guid` seguidos compilan en cualquier orden. La comprobación de dueño habría rechazado al
propio dueño de su panel. Los tres comandos con varios `Guid` pasan ahora sus argumentos **con
nombre**.

### 12.4 El coste de ECharts, medido y acotado

El paquete del panel pasa de 62 kB a **789 kB en bruto / 224 kB por la red**, y sólo se descarga al
abrir el panel. Se importa con los módulos justos —tres tipos de gráfica, cuatro componentes, el
renderizador de canvas— y el mapa vive en un solo fichero.

Se le ha dado **presupuesto propio** (aviso a 850 kB, error a 1 MB) en lugar de subir el de todas
las pantallas, para que el resto siga vigilado con el límite estricto. El aviso de `anyScript` a
700 kB sigue saltando para este paquete y para el de Docs, que ya estaba por encima desde antes.

---

## 13. Fase 5B — menciones y esquema

### 13.1 El contrato invisible entre el editor y el servidor

Las menciones se escriben en el editor como `data-mencion-tipo` y `data-mencion-id`, y el servidor
las extrae leyendo esos dos atributos del HTML guardado. **Si los nombres divergieran, las
menciones dejarían de indexarse sin que nada fallara**: los documentos seguirían guardándose, los
enlaces seguirían viéndose, y ninguna tarea volvería a saber quién habla de ella.

Es la misma familia que la cadena `"Ticket"` escrita a mano entre Ticketing e Identity. Se cuida
igual: las constantes están con nombre en un solo fichero del lado del editor, hay pruebas
unitarias que fijan el formato del lado del servidor, y una de integración que **escribe una
mención por la API y comprueba que la tarea la ve desde el otro lado**.

### 13.2 Dos fallos de EF y uno de pruebas

- **Ordenar por una propiedad del objeto proyectado.** `OrderByDescending` después del `Select`
  hacía que EF no supiera traducir la consulta: fallaba al ejecutarse, con un 409 y un mensaje de
  cien líneas. Se ordena antes de proyectar.
- **La forma real de la API no era la que suponía la prueba.** `POST /api/v1/docs` devuelve el
  identificador **como una cadena suelta**, no envuelto en un objeto. Una prueba escrita contra la
  forma que uno espera comprueba una API imaginaria.
- **Pasaba sola y fallaba acompañada.** Varias pruebas de menciones trabajan sobre la misma tarea
  del sembrador, y una exigía ser la única que la mencionaba. Es el patrón que ya mordió con las
  reglas de automatización sin condiciones.

### 13.3 El buscador de menciones filtraba en el cliente — resuelto

Al escribir `#` se pedían las primeras cincuenta tareas, cincuenta tickets y cincuenta proyectos y
se filtraban en el navegador. **Con miles de filas, lo que se busca puede no estar entre esas
cincuenta** y el desplegable saldría vacío para algo que sí existe: funcionaba en instalaciones
pequeñas y se degradaba en silencio en las grandes.

Ahora hay un parámetro `search` en tareas, tickets, proyectos y personas, y filtra la base de
datos. Se detalla en la sección 15.

### 13.4 Condiciones de automatización que no se podían cumplir — resuelto

El vocabulario ofrecía todos los campos para cualquier disparador, pero cada disparo sólo trae
algunos: «se crea una tarea» manda proyecto y responsable, no el título. Medido: una regla «se crea
una tarea» con «el título contiene 8b» anotaba `ConditionsNotMet` aunque el título lo contuviera,
**sin avisar a quien la configuró**. Parecía un resultado legítimo.

Ahora el dominio declara qué campos trae cada disparador (`EventFields.ByTrigger`), y esa tabla es
la fuente única: el vocabulario la sirve como `fieldsByTrigger`, la pantalla sólo ofrece esos
campos y quita —diciéndolo— las condiciones que el nuevo disparador no trae, y `AutomationRule`
rechaza al guardar una condición sobre un campo ajeno. Una prueba compara lo que rellenan el puente
y el vigilante de vencimientos con la tabla, para que no vuelvan a separarse.

Las reglas guardadas antes siguen en la base tal cual —no se borran condiciones de nadie—; la lista
las marca («tiene condiciones que no se cumplirán nunca») y al editarlas no se dejan guardar hasta
arreglarlas.

Después, los tres eventos de tareas (`TaskCreatedEvent`, `TaskStatusChangedEvent`,
`TaskPriorityChangedEvent`) pasaron a llevar cómo queda la tarea —título, estado, prioridad y
responsable—, y los tres disparadores por evento traen ya esos datos además del proyecto. La regla
del caso medido funciona: una prueba de integración crea dos tareas y comprueba que sólo cambia la
que lleva «8b» en el título. Lo único que sigue siendo propio de un disparador es el valor anterior
(`PreviousStatus`, `PreviousPriority`) y los días para vencer.

---

## 14. Lo que queda anotado y sin resolver

- **Los eventos de integración de `BuildingBlocks.Contracts` están declarados y no los usa
  nadie.** Serían la forma natural de que un módulo reaccione a otro sin pasar por el host;
  hoy no existe camino de publicación.
- **Los árboles de trabajo de git** (2.4): sigue `goofy-khorana-d7c41d` y hay otros siete en
  `.claude/worktrees/`. No se tocan sin preguntar: alguno puede tener trabajo sin subir.
- **64 avisos de lint** en el frontend (eran 167; ver §41 y §42). Quedan los tipos `any` (53),
  cinco inyecciones por constructor y cinco nombres de salidas (`close`, `onX`).
- **`html2pdf` supera en 282 kB el presupuesto por fichero.** Es la propia librería y se carga
  solo al exportar un documento a PDF; subir el presupuesto general escondería engordes futuros.
  El resto de presupuestos se cumple desde §30.
- **Etiquetas: un solo sistema desde septiembre de 2026.** Tareas, tickets, proyectos, informes y
  dashboards guardan ids de etiquetas del módulo Tags (`TagIds`), comprobados con el puerto
  `ITagCatalog`, y borrar una etiqueta la suelta de todos (`ITagReferences`). Las claves fijas de la
  pantalla (`TASK_TAGS`, `TICKET_TAGS`) desaparecieron; las de los tickets se convierten al arrancar
  (`LegacyTicketTagsConverter`). La pantalla `/tags` las lista y las crea, edita y borra en un
  cajón; las categorías propias se crean, renombran (sus etiquetas las siguen) y borran si están
  vacías. Proyectos, informes y paneles tienen su selector. Queda: la columna `Tickets.Tags` se
  puede quitar cuando esté vacía en todas las bases. (El filtro «Mi equipo», que buscaba el id del
  usuario dentro de `TagIds`, desapareció con el tablero por equipo de §23.2.)
- **Nada borra del almacenamiento los adjuntos de un ticket** si algún día se vacía la papelera de
  tickets. Hoy no hay forma de vaciarla —ningún ticket se borra de verdad—, así que no ocurre; quien
  añada el vaciado tiene que borrar también sus ficheros. Quitar un adjunto suelto sí lo borra (§25).
- Lo de §22.3 está resuelto:
  - los webhooks, en §23.6;
  - las notificaciones push (quitadas de la pantalla) y el aviso `notification_received`, en §23.7;
  - `DashboardsService.get` y `update`, que nadie llamaba, en §27.

---

## 15. Búsqueda por texto en las APIs

### 15.1 Un solo nombre para lo mismo

`search` en las cuatro listas, y `Buscar`/`TextoBuscado` en el `PaginationRequest` que comparten
tareas, tickets y proyectos. Poner el parámetro en cada módulo por separado habría dado tres
nombres para la misma operación, que es como el frontend acaba llamando `q` en un sitio y `search`
en otro, y alguien probando cuál funciona.

`TextoBuscado` recorta y devuelve nulo si sólo hay espacios: un cuadro de búsqueda que se vacía
mandaría `search=%20`, y sin eso sería un `LIKE '%   %'` —una lista vacía sin motivo aparente.

### 15.2 Las tildes las pone la base de datos

No se normalizan acentos ni mayúsculas en ninguna parte. La colación es `utf8mb4_0900_ai_ci`,
insensible a las dos cosas: comprobado contra los datos reales, `MODULO`, `modulo` y `módulo`
devuelven los mismos 46 tickets. El buscador de menciones tenía su propia función para quitar
tildes y se ha borrado; duplicaba lo que la base ya hace, y dos sitios haciendo lo mismo acaban
discrepando.

Queda una prueba de integración que lo fija. Si algún día cambia la colación, el síntoma sería
«las tildes dejaron de encontrarse» sin nadie sabiendo por qué.

### 15.3 El fallo que enseñó a escribir la prueba

El servicio de menciones pedía las personas a `/auth/users`, que no existe —la lista del inquilino
cuelga de `/users`— y **el `catch` genérico convertía el 404 en una lista vacía**. Las menciones
con `@` no encontraban a nadie nunca, sin un solo error en ninguna parte. Viajó en el commit de la
5B y se descubrió al leer las rutas, no probando.

Dos cambios: el error se registra en la consola en vez de desaparecer, y hay una prueba que fija
**las URL literales** que el servicio pide. Comprobar «se llamó a la API» contra un doble que
responde a cualquier ruta habría dejado pasar el fallo tal cual.

También se vio que devolver siempre `{}` al fallar rompía el desplegable unas líneas más abajo
—`{}.slice` no existe—, así que ahora el valor vacío lo pone quien llama.

### 15.4 Buscar de verdad se comprueba fuera de la primera página

La prueba central elige el último registro de la lista, comprueba que **no** está en la página
pedida y entonces lo busca. Sin esa comprobación previa, la prueba pasaría también con el filtro
en el cliente y no diría nada.

El tamaño de página sale de los datos —uno menos de los que haya— en vez de estar escrito. La
primera versión pedía cinco y suponía que el sembrador crea más: contra la base de desarrollo
pasaba, y contra el contenedor —cinco proyectos justos— fallaba sin que nada estuviera roto.

### 15.5 `/users` devolvía 683 filas para enseñar cinco

Se vio midiendo, no leyendo: la lista de personas no pagina y en la base de desarrollo son 683
filas —con duplicados, del sembrador que no es idempotente—. El desplegable de menciones se las
descargaba todas para quedarse con cinco.

Ahora acepta `pageSize`, **opcional**. No se pone un máximo por defecto a propósito: la pantalla
de administración pide esta misma lista, y recortarla en silencio escondería personas sin que
nadie se enterara. Hay prueba de las dos mitades.

---

## 16. El sembrador, las vistas y el calendario

### 16.1 695 usuarios, y «Mis proyectos» en cero

Dos sitios buscaban al administrador con el filtro de inquilino puesto: el arranque de `Program`
—`if (!identityCtx.User.Any())`— y el propio sembrador. En el arranque no hay petición, así que
`CurrentTenantId` vale `Guid.Empty` y **la comprobación decía «no hay usuarios» teniendo once**.
Cada arranque creaba otro `admin@acme.com` y los diez de demostración: 695 filas con 11 correos
distintos, +12 por arranque.

Y no se quedó en desorden. El inicio de sesión busca por correo y se queda con una fila cualquiera,
así que quien entraba no era el administrador que posee los proyectos: **«Mis proyectos» enseñaba 0
teniendo cinco**, y el desplegable de menciones ofrecía la misma persona cincuenta y siete veces.

Identity es el único contexto que no puede abrir `ComoInquilino` al principio —el inquilino sale
del propio administrador—, así que esas dos búsquedas ignoran los filtros y descartan los borrados
a mano. En cuanto se sabe el inquilino, Identity se comporta como los otros nueve.

### 16.2 El índice es lo que impide que vuelva

Arreglar el código no basta: dos instancias arrancando a la vez volverían a crear el duplicado
entre la lectura y la escritura. El correo pasa a ser único **en la base**, globalmente y no por
inquilino, porque el inicio de sesión busca sólo por correo —no hay dónde escribir el inquilino en
la pantalla de entrada—.

Dos detalles técnicos que costaron un intento cada uno:

- `Email` era `longtext`, y MySQL no lo indexa sin decirle cuántos caracteres mirar. Pasa a
  `varchar(320)`, el máximo de la norma.
- El índice **no puede declararse en el modelo**: `Email` es un tipo complejo y `HasIndex("Email")`
  intenta crear una propiedad sombra con ese nombre. Vive en la migración, en SQL.

La limpieza se queda con el más antiguo de cada correo —los proyectos y las tareas apuntan a ese— y
traslada al superviviente sus vistas, favoritos y permisos antes de borrar. 719 usuarios y 181
vistas quedaron en 11 y 4.

### 16.3 Los mismos duplicados en el calendario

184 eventos con cuatro títulos: cuarenta y seis copias de cada reunión. Misma causa.

La primera versión de la migración que los limpia comparaba también el organizador —dos eventos
homónimos de personas distintas sí son dos eventos— y **no borró ni una fila**: cada copia tenía un
organizador distinto, porque cada arranque creaba también un administrador nuevo. Los dos fallos
eran el mismo, y sólo se vio al medir el resultado en vez de dar por bueno el «Done» de la
migración.

Aquí no se pone índice único: dos reuniones distintas pueden llamarse igual y empezar a la vez en
salas distintas. Se limpia lo que un fallo generó; no se impone una regla que el calendario no
tiene.

### 16.4 Las pestañas de vista que desaparecían

En tickets y en tareas, las vistas de fábrica vivían dentro de un
`@if (savedViews().length === 0)`. Con una vista guardada —y el sembrador crea una— **se iban**. En
tickets eso dejaba sin ninguna forma de ver la lista; en tareas se llevaba además el Gantt y la
carga. Y como nadie llamaba nunca al endpoint de borrar vistas, que existía desde el principio, no
había vuelta atrás.

Las dos pantallas tenían el enredo copiado. Se extrae a `app-view-tabs`, y con él se caen
tres cosas más: el `prompt()` que el navegador bloquea dentro de un marco —crear una vista no hacía
nada y no avisaba—, la aplicación de vistas que sólo entendía «board» y «list» —una vista de Gantt
se abría como tablero— y el desajuste `Tasks`/`WorkItems`, que tenía la vista sembrada guardada y
sin verla nadie.

### 16.5 El calendario hablaba otro idioma

La pantalla pedía `?from=&to=` donde la API lee `startDate` y `endDate`, trataba
`{ items, totalCount }` como si fuera un array, y al crear mandaba `startsAtUtc` donde el comando
espera `startTime`. Los tres fallos caían en el mismo `error: () => {}`: **el calendario salía
vacío siempre** y crear un evento no hacía nada, sin un solo mensaje.

En el servidor, tres más de la misma familia:

- **«Cancelar» era borrar.** `Cancel()` hacía un borrado lógico, así que anular una reunión la
  quitaba del calendario. Ahora son dos cosas: anulado se ve tachado y con motivo, la papelera
  quita de en medio y tiene vuelta.
- **`includeDeleted` no hacía nada.** Sólo se saltaba un `Where` a mano mientras el filtro global
  seguía escondiendo la fila, así que restaurar respondía «Evento no encontrado» teniéndola
  delante: lo que iba a la papelera no salía nunca.
- **El paginado mentía.** `Create(items, totalCount, page, pageSize)` recibía
  `(dtos, page, pageSize, totalCount)`.

### 16.6 Las fechas sin «Z», que corrían todos los eventos

Se descubrió midiendo: se creó una reunión a las 11:00 y la pantalla la enseñaba a las 16:00.

Las fechas se guardan en UTC, pero MySQL las devuelve con `Kind = Unspecified` y el serializador
escribía `"2026-09-17T16:00:00"`, **sin marca de zona**. El navegador lee una fecha sin zona como
local, así que cada evento se corría el desfase horario entero.

Se arregla en el servidor y no en el cliente a propósito: el que sabe que estas fechas son UTC es
quien las guarda, y taparlo en el navegador dejaría el mismo tropiezo puesto para los webhooks, las
exportaciones y cualquier otro consumidor. Al hacerlo apareció que el mapeo a DTO estaba escrito
dos veces y ya había empezado a separarse; ahora hay uno.

Queda dicho lo que esto no arregla: **no hay zona horaria por inquilino**. Cada quien ve la hora de
su ordenador, y los eventos de demostración están sembrados a las 08:00 UTC, que en UTC−5 son las
tres de la madrugada.

---

## 17. La capa visible: dos submenús, iconos que no había y vocabularios cruzados

Seis cosas señaladas mirando la aplicación, no leyendo el código. Cinco resultaron ser defectos y
la sexta no era nuestra.

### 17.1 Iconos declarados y no provistos

`ng-icon` **no falla cuando no encuentra un icono**: deja el hueco y escribe un aviso. Por eso
convivían dos síntomas que parecían de cosas distintas: el paginado enseñaba cuatro cuadros en
blanco donde van «primera / anterior / siguiente / última» —no declaraba ninguno de los cuatro— y
la consola repetía «No icon named lucidePlus» siete veces por carga, del «+» del armazón.

Un cuadro vacío es peor que no tener icono: parece un error de carga y nadie lo pulsa. Queda una
prueba que comprueba que hay `<svg>` dentro de cada botón, no que el botón existe —el botón
existía—.

### 17.2 El error de consola que no era nuestro

`Cannot read properties of undefined (reading 'startTime')`, con la pila entera en `<anonymous>` y
un `reportAllChanges` que no aparece ni en el código ni en las dependencias. Reproducido en un
navegador limpio, sin extensiones: **no sale**. Es de una extensión del navegador, no de la
aplicación.

Lo que sí era nuestro y se ha quitado: la bandera `allowSignalWrites`, que Angular ya ignora y sólo
dejaba un aviso de obsolescencia en cada carga.

### 17.3 Dos submenús, y el que mandaba era el falso

La barra lateral sacaba su propio desplegable al pasar el ratón, y la pantalla enseñaba además el
panel de navegación. Dos listas distintas de lo mismo, a un centímetro una de otra.

El de la barra era el malo:

- «X del Team» mandaba `?filter=team`, **que el servidor no conoce**: devolvía la lista entera.
  Es exactamente el fallo que la Fase 5A vino a eliminar, vivo en otro sitio.
- «Crear / Agregar» iba a `/{módulo}/new`, **que no es ninguna ruta**: la ruta comodín dejaba en
  Home sin decir nada. Igual «Crear Dashboard» y «Añadir o Crear Space», esta última sin ni
  siquiera destino.

Ahora el panel es el único submenú: se asoma al pasar el ratón por la barra, se ancla, y enseña el
módulo que se está señalando —asomarlo sobre Tickets estando en Tareas lleva a los tickets—. Los
módulos sin panel conservan su desplegable, ya sin las entradas que no llevaban a ninguna parte.

### 17.4 El panel se encogía con el contenido

Vivía dentro de cada pantalla, así que su alto era el del contenido: en el Gantt o en la carga de
trabajo —vistas cortas— se quedaba en un palmo, flotando. Al subirlo al armazón ocupa la pantalla
entera siempre, y las vistas pasan a `flex-1 min-h-0` en vez de altos fijos de `650px`.

Es el mismo cambio que arregla el punto anterior: un panel por aplicación, no uno por pantalla.

### 17.5 Barras de desplazamiento sin estilo

No había ninguna regla de `scrollbar` en todo el proyecto, así que salía la del sistema: gruesa,
gris, con su canal. En un cajón lateral de fondo claro se ve como un tablón.

Y en los cajones de detalle salían **dos, anidadas**: el cuerpo del cajón se desplazaba y además lo
hacía cada columna. El cajón admite ahora apagar su propio desplazamiento cuando el contenido ya
gestiona el suyo.

### 17.6 Tres vocabularios para un ticket

El tablero decía `Open / InProgress / Resolved / Closed`, el cajón de detalle
`New / In Progress / Resolved / Closed`, el alta `Low / Medium / High / Urgent`. El servidor dice
otra cosa: existe `PendingInfo`, no existe `New`, y la prioridad más alta se llama `Critical`.

Se veía y no se entendía:

- Al abrir un ticket, **los desplegables de estado y prioridad salían en blanco** —«Open» no estaba
  entre las opciones y «Low» tampoco, porque las claves iban en minúscula— mientras la etiqueta de
  arriba decía «Open» y «Low».
- Un ticket en `PendingInfo` **no caía en ninguna columna del tablero**: ni borrado ni archivado,
  simplemente invisible.
- Crear con prioridad «Urgent» guardaba la prioridad por defecto sin avisar.

Un solo sitio, `vocabulario-de-tickets.ts`, con las claves del servidor y su nombre en castellano.
Las insignias enseñan el nombre y no la clave: antes ponía «Open» junto a un desplegable que decía
«Abierto».

---

## 18. Un solo panel para todos los módulos, y el idioma a medias

### 18.1 El panel llegaba a tres módulos de diez

La entrega anterior movió el panel de navegación al armazón, pero sólo para tareas, tickets y
proyectos. El resto —Inicio, Panel, Documentos, Equipos, Chat, Calendario, Informes— se quedaba con
el desplegable viejo, así que **la barra lateral se comportaba de dos maneras según dónde pusieras
el ratón**.

Ahora el vocabulario cubre todos, y un módulo que se añada al menú **recibe panel sin tocar nada**:
`vocabularioDe` le da su nombre y la entrada «Ver todo», que es lo único que se puede afirmar sin
conocerlo. Inventarle «Mis X» o «X del equipo» sería repetir el fallo que se acaba de quitar.

Para que eso fuera posible, una entrada del panel puede llevar a otra ruta o fijar parámetros que
no son `?filter=`: el de Inicio lleva a las tareas y los tickets de uno, y el de Documentos cambia
de pestaña con `?tab=`.

### 18.2 Documentos era la excepción que sostenía el problema

Su panel tenía además de las pestañas una lista de favoritos y otra de páginas recientes, y por eso
era el único módulo con barra lateral propia: nadie de fuera podía pintar esos datos. El resultado
era el doble submenú, el panel compartido y el suyo justo al lado.

Dos cambios lo resuelven: las pestañas pasan de estado interno a `?tab=` —así las mueve el panel
compartido, y de paso una pestaña se comparte por enlace y responde al botón de atrás—, y un
servicio pequeño (`SeccionesDelPanelService`) deja que un módulo entregue secciones propias al
panel. El módulo empuja lo suyo; el panel sólo sabe pintar secciones.

Se ha caído «Popular Wikis», un recuadro fijo que prometía que ahí aparecerían los wikis más vistos.
No aparecían: no hay nada que los cuente.

### 18.3 Desanclar no escondía nada

El anclaje era **una sola bandera para toda la aplicación**, y hacía tres cosas mal: desanclar no
recogía el panel —seguía visible—, anclar en Tareas anclaba también en Documentos, y al cambiar de
módulo no se consultaba nada.

Ahora hay un anclaje por módulo. Sin anclar, el panel se asoma al pasar el ratón por su icono y se
recoge al salir de la barra. Anclado, se queda y empuja el contenido. **Al cambiar de módulo manda
el anclaje del módulo de la pantalla**, no el del que se estaba asomando: si mandara el señalado,
asomar uno anclado dejaría el panel abierto para siempre.

### 18.4 El idioma: no faltaban traducciones, faltaban marcas

La aplicación se ve mitad en español y mitad en inglés **elijas el idioma que elijas**, y no es que
falten traducciones: hay 565 y las plantillas están marcadas casi al completo. Lo que había era:

- **172 etiquetas escritas en TypeScript sin `$localize`**: las columnas de las tablas —«Title»,
  «Status», «Due Date»—, los nombres de los módulos de la barra —«Home», «Dashboard», «Docs»,
  «Teams» en inglés junto a «Proyectos» y «Tareas» en español— y las pestañas de vista. Esas no se
  traducen nunca: salen igual en las dos versiones.
- **18 cadenas marcadas cuyo texto de origen estaba en inglés.** Como el idioma de origen es `es`,
  esas salen en inglés **en la versión española**: «All Docs», «My Docs», «Shared with me».
- **Claves del servidor enseñadas en crudo**: «To Do», «In Progress». Son datos, no texto, y por eso
  no se traducen; hay que enseñar su nombre. El tablero de tareas ya lo hacía y el cajón de detalle
  no, así que la misma tarea decía dos cosas según dónde se mirara.

Los tres se han corregido, y las claves ahora viven junto a su nombre en
`vocabulario-de-tareas.ts` y `vocabulario-de-tickets.ts`, que es lo que impide que alguien traduzca
una clave por descuido y rompa el guardado.

### 18.5 El cajón de tareas tenía el doble de márgenes

El cuerpo del cajón ponía `p-6` y la columna izquierda añadía `px-8 py-6` encima: el contenido
empezaba a cincuenta y seis píxeles del borde. Además se desplazaban las dos, así que salían dos
barras anidadas. Mismo tratamiento que el de tickets: un solo desplazamiento, separadores finos en
vez de líneas gruesas, y los campos sin recuadro permanente.

### 18.6 El idioma, hasta el final: faltaban 84 traducciones y 121 marcas

La entrega anterior marcó lo que se veía en las pantallas señaladas, y eso **no bastaba**. Al
comparar lo que la aplicación marca contra lo que el fichero inglés traduce salió el número que
explica la mezcla:

| | |
|---|---|
| cadenas que la aplicación marca | 604 |
| con traducción al inglés | 520 |
| **sin traducción al inglés** | **84** |

Una cadena marcada sin traducción **no da error**: Angular usa el texto de origen. Como el idioma de
origen es `es`, esas 84 salían **en español dentro de la versión inglesa**. Marcar sin traducir
mueve el problema, no lo resuelve.

Y quedaban dos patrones que ningún barrido anterior tocaba:

- **Ternarios en plantilla**: `{{ loading() ? 'Ingresando...' : 'Ingresar' }}`. No se pueden marcar
  con `i18n` tal cual —el atributo marca elementos, no expresiones—, así que se convierten en
  `@if`/`@else` con un `<span i18n>` en cada rama. Eran 26.
- **Mensajes en TypeScript**: los avisos y los errores que se enseñan (`error.set('Credenciales
  inválidas')`). Eran 69.

Un aviso sobre el barrido automático: envolvió también los `console.error`, que son para quien
programa y no se traducen; se deshizo. Y en un componente con plantilla en línea metió un
`$localize` —que usa comillas invertidas— **dentro** de la plantilla, que también las usa: la cortó
a media frase y dejó el fichero sin compilar. Por eso el título de ese cajón se calcula ahora en un
método.

También apareció, por el camino, que la aplicación **no compilaba para producción**: un `i18n`
anidado dentro de otro (`NG5002`). `ng serve` no lo ve porque desactiva la traducción, así que el
fallo sólo salía al construir de verdad.

**Cómo se comprueba.** No con un `grep` de palabras españolas en el paquete inglés: ahí conviven
las claves del servidor —«In Progress», «To Do» son datos, no texto— con las traducciones, y el
resultado son falsos positivos. Se comprueba de dos maneras: que no quede ninguna unidad sin
traducir, y que para dieciséis parejas conocidas cada paquete tenga **su** versión y no la otra.

### 18.7 Cómo elegir idioma en el contenedor

No hay nada que ajustar: la imagen compila los dos y `nginx` elige por el `Accept-Language` del
navegador, con el español por defecto. Con el navegador en inglés se entra a `/en/`. Para ver la
otra versión basta con ir a `http://localhost:4200/es/` —la redirección de la raíz es 302, no 301,
precisamente para que no quede fijada—.

---

## 19. El idioma que no se podía elegir, y un perfil que daba error al abrirse

### 19.1 `/es` llevaba al inglés

`location /es/` exige la barra final, así que escribir `/es` caía en el `location /` de más abajo y
se convertía en `/en/es`: la aplicación **inglesa** intentando abrir una ruta llamada «es», que su
enrutador no conoce, y de ahí a la pantalla de inicio. El idioma acababa siendo justo el contrario
del que se pedía.

Se añaden `location = /es` y `= /en` que redirigen con barra.

### 19.2 El idioma lo decidía el navegador y sólo el navegador

`nginx` elegía por `Accept-Language` y no había ninguna otra forma de influir: quien tuviera Chrome
en inglés se quedaba en inglés para siempre, sin nada que tocar dentro de la aplicación.

Ahora la elección de la persona manda sobre la del navegador. Se guarda en una cookie —y no en
`localStorage`— porque **quien decide a qué carpeta enviar la visita es el servidor**, y el servidor
no ve `localStorage`. El selector vive en el perfil y conserva la pantalla al cambiar:
`/en/profile` lleva a `/es/profile`, no al inicio.

### 19.3 Las vistas recientes congelaban el idioma

En la versión inglesa seguían apareciendo «Proyectos» y «Tareas». No era una traducción que
faltara: **`RecentView` guardaba el nombre ya escrito y eso se persiste en el servidor**. Entrabas
una vez a Proyectos en español y esa palabra quedaba grabada en tus preferencias, en el idioma del
día en que se guardó.

Ahora se guarda el identificador del módulo y el nombre se resuelve al pintarlo. Es la misma regla
de siempre: en la base van claves, no texto de pantalla.

### 19.4 El perfil pedía dos rutas que no existen

Al abrirlo salía «El recurso solicitado no existe» encima de un formulario en blanco: pedía
`GET /users/me`, y el usuario actual está en `/auth/users/me`. Cambiar la contraseña llamaba a
`/profile/password`, que tampoco existe.

Y ahí apareció lo importante. **El comando de cambiar contraseña, su handler y su validador
existían desde el principio y ningún endpoint los exponía**; al conectarlo, la primera prueba contra
la API levantada devolvió esto:

    PUT /users/me/password con la contraseña actual equivocada -> 204

El handler recibía `CurrentPassword` y **no la miraba**. Cambiaba la contraseña igual. Nunca estuvo
expuesto —por eso nadie lo sufrió— pero eso es suerte y no diseño: en cuanto la pantalla lo llama,
cualquiera que encuentre una sesión abierta se queda con la cuenta sin conocer la contraseña. Se
verifica con la misma función que el inicio de sesión, porque dos formas de comprobar la misma
contraseña acaban discrepando.

La prueba que queda no es «cambia la contraseña» —la versión rota pasaba esa con nota— sino **«no
la cambia si la anterior no es la buena»**, comprobando además que la de siempre sigue sirviendo.

### 19.5 El tema existía y no se podía encender

Toda la aplicación tiene variantes `dark:` —cientos— y la única forma de verlas era un atajo de la
paleta de comandos que hacía `classList.toggle('dark')` sin guardar nada: al recargar se perdía.
Medio diseño existía y no se podía usar.

Ahora hay tres opciones y «el del sistema» es la de fábrica: quien tiene el ordenador en oscuro
espera que las aplicaciones lo respeten sin decírselo a cada una. Se guarda en `localStorage` y no
en el servidor a propósito — es una preferencia del aparato: el mismo usuario puede querer oscuro
en el portátil de noche y claro en el monitor de la oficina.

### 19.6 Dos iconos iguales en la barra

«Admin» y «Customizar menú» usaban los dos el engranaje, uno encima del otro y con destinos
distintos. Admin pasa a un escudo.

## 20. Las plantillas repetidas, y el ticket que no se dejaba mover

### 20.1 Cuarenta y cinco copias de cada documento sembrado

«Mis plantillas» era una cuadrícula que no acababa: la misma tarjeta, «Plantilla: Especificación de
Producto (PRD)», cuarenta y cinco veces. Debajo estaba el listado de documentos, fuera de la vista.

Es la cuarta aparición del mismo fallo, con la misma causa que los 695 usuarios y los 184 eventos:
sin petición HTTP el inquilino vale `Guid.Empty`, la comprobación «¿ya hay documentos?» respondía
que no, y los tres documentos de demostración se creaban otra vez en cada arranque. La base de
desarrollo llegó a 162 documentos con nueve títulos.

El sembrador dejó de crearlos hace dos entregas —abre `ComoInquilino` antes de mirar— pero lo ya
creado se queda: 132 filas que ninguna pantalla iba a limpiar sola. La migración
`LimpiarDocumentosSembradosDuplicados` conserva la copia más antigua de cada
(inquilino, título, tipo).

**Sólo toca los tres títulos que siembra el sembrador, y sólo en sus tipos.** Un documento creado
*a partir* de una plantilla se llama igual que ella, y borrar por título a secas se llevaría por
delante el trabajo de alguien. Tampoco se añade un índice único, a diferencia del correo de
usuario: dos documentos con el mismo título son perfectamente legítimos.

### 20.2 Cuatro plantillas, y que sean las que se usan

La galería enseñaba las cuatro predefinidas y, debajo, **todas** las del equipo en otra rejilla
aparte. Dos sitios donde mirar antes de elegir, y ninguno de los dos con un límite.

Ahora las dos clases son la misma lista: cuatro tarjetas a la vista y el resto detrás de «Ver más»,
que abre un cajón —como el resto de los módulos— con buscador y agrupadas por procedencia. Dentro
del cajón sí importa de dónde sale cada una: una plantilla del equipo se puede editar y borrar, y
una del sistema no.

Las cuatro que se ven son las más usadas. Eso necesitaba un contador que no existía, y ahí estaba
la decisión: **guardarlo en el navegador habría sido más barato**, pero entonces cada persona vería
un orden distinto y quien entrara nuevo vería cuatro plantillas al azar. La tabla `UsosDePlantilla`
cuenta por inquilino, con una fila por plantilla y unicidad en la base — sin ella, dos personas
creando a la vez desde la misma plantilla harían dos filas y el contador se repartiría entre ambas
sin subir nunca.

La clave es de texto porque las predefinidas **no son filas**: viven en el código, identificadas
por clave. Una sola columna admite las dos y evita tener dos contadores que se cuentan distinto.

El contador sube dentro de la misma transacción que la creación. Contarlo desde el cliente dejaría
la galería ordenada por «veces que alguien pulsó», no por «documentos que salieron de aquí».

Y una entrada nueva en el panel de Documentos, «Mis plantillas», que lista sólo las del equipo.

### 20.3 El ticket que no se dejaba mover

Arrastrar una tarjeta entre columnas soltaba dos avisos: uno rojo con
`No service for type 'MediatR.IRequestHandler\`2[Ticketing.Application.Commands.UpdateTicketCommand...`
y otro diciendo «No se pudo mover el ticket».

`PATCH /tickets/{id}` estaba publicado, el comando existía y **el handler no**. MediatR no tenía a
quién entregarle el comando, así que cada intento acababa en 500. Guardar la ficha de un ticket
tampoco guardaba nada, por lo mismo. Es el patrón de siempre en este proyecto: la pantalla ofrece
algo que el servidor nunca honró.

La actualización es parcial a propósito. Arrastrar manda sólo el estado, y una actualización total
borraría la descripción del ticket cada vez que alguien mueve una tarjeta.

El estado se valida **antes** de tocar nada. Aplicando los campos uno a uno, un estado inválido
dejaría el ticket con el título nuevo y el estado viejo: medio guardado, con la pantalla enseñando
un error como si no se hubiera guardado nada.

Y el endpoint devolvía 404 ante cualquier fallo, así que un título de tres letras se leía como si el
ticket hubiera desaparecido. Ahora el 404 es sólo para el ticket que no existe.

### 20.4 El cajón no decía que era un diálogo

El modal de plantillas al que sustituye sí llevaba `role="dialog"`. Al pasarlo a cajón se habría
perdido: un lector de pantalla leería un grupo cualquiera en vez de «diálogo, Plantillas». Se
arregla en el cajón compartido, así que lo heredan los de todos los módulos.

### 20.5 Lo que quedaba en inglés en Documentos

«Save as Template», «Sort: Updated», «Filters», «Location», «Date updated», los nombres de las
cuatro plantillas predefinidas. Estaban marcadas para traducir pero **escritas en inglés**, y el
idioma de origen del proyecto es el español: se veían en inglés dentro de la versión española y no
había forma de traducirlas al inglés porque ya lo estaban.

El contenido que genera cada plantilla predefinida sigue en inglés dentro del handler. Eso es un
arreglo aparte y más grande: son documentos enteros.

### 20.6 Lo que queda

**Los tickets sembrados están duplicados igual**: 230 en «Abierto» con cinco títulos. El sembrador
ya no los crea, pero la limpieza no se ha hecho — borrar 225 tickets es una decisión de quien es
dueño de los datos, no una consecuencia de arreglar las plantillas.

## 21. La siembra se quedaba con los datos de todas las organizaciones

Once sembradores empezaban con `UPDATE … SET TenantId = <demo> WHERE TenantId != <demo>` (dieciséis
tablas: usuarios, permisos, vistas, equipos, espacios, carpetas, proyectos, tareas, tickets,
etiquetas, documentos, avisos, eventos, conversaciones, mensajes y suscripciones de webhook). La
siembra corre en `InitializeDatabase`, **en cada arranque y en cualquier entorno**, así que cada vez
que la API arrancaba, **todo lo de las demás organizaciones pasaba a la de demostración**: sus
usuarios pasaban a iniciar sesión en ella y sus datos dejaban de ser suyos.

Se vio al preparar el bloque 6 del paso a inglés, leyendo `CalendarSeeder`. En la base de
desarrollo ya había pasado: una organización conservaba sus campos personalizados —su sembrador no
tenía ese `UPDATE`— pero ni un usuario ni una tarea. Ese daño no se puede deshacer: no queda
constancia de a qué organización pertenecía cada fila.

La intención era otra: «adoptar» las filas **sin inquilino** (`Guid.Empty`) que dejó el defecto del
inquilino que llegaba vacío (§2). Ahora lo hace `OrphanRows.AdoptAsync`, una sola vez y con esa
condición, y `SeedingStaysInTenantFlowTests` copia una fila de cada tabla con un inquilino
ajeno, siembra y comprueba que sigue siendo suya (fallaba antes del arreglo), y que una fila sin
inquilino sí se adopta.

**Y nada se siembra solo.** La siembra de demostración corría en cada arranque y en cualquier
entorno, y una base vacía nacía con `admin@acme.com` / `admin123` —una cuenta de administrador con
la contraseña escrita en el repositorio—. Por decisión de Fernando, ahora todo se enciende a mano en
la configuración de cada entorno, apagado por defecto también en pruebas y en producción
(`SeedingSettings`):

| Variable | Qué hace |
|---|---|
| `DemoData__SeedOnStartup` | Sembrar la demostración al arrancar |
| `DemoData__AllowSeedEndpoint` | Exponer `POST /api/v1/admin/seed-database` (sólo Admin) |
| `InitialAdmin__Email`, `InitialAdmin__Password` | Primer administrador si la base no tiene usuarios (contraseña de 12+ caracteres) |

En `docker-compose` salen de `.env` (`DEMO_DATA_SEED_ON_STARTUP`, `INITIAL_ADMIN_EMAIL`…, ver
`.env.example`). Las pruebas de integración encienden las dos primeras explícitamente, porque
trabajan sobre la demostración. `ConfiguredSeedingFlowTests` fija que sin configuración todo
está apagado y que el endpoint no existe.

### 21.1 La limpieza de la base

> **Diciembre de 2026: la versión que se describe aquí borraba datos buenos** y se ha reescrito.
> Daba por copia todo lo que tuviera el mismo nombre o texto, sin comprobar de quién era: con dos
> equipos «Ventas» de verdad dejaba uno. Ahora sólo borra una copia si su dueño no existe en `User`
> —la aplicación nunca borra esa fila—, hay otra igual con dueño real y no cuelga nada de ella.
> Espacios, conversaciones y webhooks repetidos sólo se listan. Además no guarda nada si no se le
> pide con `@aplicar = 1`, aborta con la tabla de usuarios vacía y `CleanupScriptTests` lo ejecuta
> contra el esquema de cada versión. Las cifras de abajo son de la versión anterior.

Lo que dejaron estos defectos y los anteriores (la siembra en cada arranque, los 695
«admin@acme.com» que se borraron sin borrar lo que apuntaba a ellos, y las organizaciones vaciadas)
se limpia con `scripts/db/limpiar-huerfanos-y-duplicados.sql`. No nombra ninguna organización, es
idempotente y va en una transacción; con `ROLLBACK` en vez de `COMMIT` enseña lo que haría.

- **Organizaciones sin ningún usuario:** todo lo suyo se borra. Nadie puede volver a verlo.
- **Copias sembradas:** de cada grupo se queda la copia viva —la que apunta a usuarios que existen
  o de la que cuelga algo—; las demás apuntaban a los administradores fantasma. Los eventos no eran
  iguales (cada siembra los creó con otras fechas), así que se reconocen por el título y un
  organizador que ya no existe, habiendo una copia viva. Los documentos sólo si son idénticos
  (título y todas sus páginas).
- **Lo que apunta a algo que ya no existe** (avisos, miembros, permisos, comentarios, menciones…):
  se borra.
- **Lo que tiene contenido propio y un dueño que ya no existe** (documentos como «Arquitectura del
  Sistema», eventos, proyectos): **no se borra**, pasa al administrador más antiguo de su
  organización. Los enlaces rotos (agente, equipo, proyecto de un evento…) se vacían.

En la base de desarrollo, el 28 de septiembre de 2026, con copia previa (`backups/`, ignorada por
git): equipos 184 → 4, miembros 190 → 10, espacios, conversaciones y suscripciones de webhook 138 →
3, tickets 233 → 8, mensajes 139 → 4, avisos 187 → 3 (184 iban a usuarios que no existen), eventos
38 → 6, documentos 38 → 20, informes 46 → 6, y las exportaciones, paneles y campos personalizados de
las diez organizaciones sin usuarios. Una segunda pasada no cambia nada. La API, arrancada con la
configuración por defecto, no siembra y enseña los datos que quedan.

**No se pudo recuperar** lo que la siembra se llevó de otras organizaciones: no queda constancia de
a cuál pertenecía cada fila, así que se trata como de la demostración.

---

## 22. Contratos entre el frontend y la API

Al pasar los nombres a inglés, `TaskDependenciesDto` mandaba `bloqueadaPor`/`bloqueaA` y la ficha
leía `blockedBy`/`blocks`: la tarea no enseñaba nunca sus dependencias, y ninguna prueba lo vio
porque las e2e simulan la API con `page.route` y Karma usa espías. Ese caso ya estaba arreglado;
esta pasada buscó los demás de forma sistemática, en octubre de 2026.

### 22.1 Cómo se buscó

1. `tools/contract-snapshot` sobre la API compilada: los campos que puede sacar cada DTO.
2. Cada `api.get/post/put/patch/delete` de `web/src/app`, con su tipo, su ruta y su cuerpo,
   cruzado con el OpenAPI de la API levantada (`/openapi/v1.json`): rutas y métodos que no
   existen, cuerpos con campos que no se enlazan y parámetros de consulta con otro nombre.
3. Cada GET pedido a la API levantada y su JSON real comparado, recorriendo los tipos anidados,
   con las propiedades del tipo TypeScript que lo lee. Esto ve también los objetos anónimos
   (`Results.Ok(new { ... })`), que el contrato por reflexión no ve.
4. Lo que la base de desarrollo no tenía (comentarios, checklist, adjuntos…) se cotejó con el DTO
   del handler. Y los mensajes de SignalR, a mano.

### 22.2 Lo que estaba roto y se arregló

- **Las listas no paginaban ni buscaban en el servidor.** Tareas, tickets, proyectos e informes
  mandaban `pageNumber` y `searchTerm`; la API lee `page` y `search`. La segunda página era la
  primera y el buscador no filtraba. Ahora los parámetros salen de un solo sitio,
  `shared/ui/data-table/list-query.ts`, con su prueba.
- **El chat no enviaba.** El texto se esperaba como parámetro de consulta y la interfaz lo manda en
  el cuerpo: todo envío daba 400. Además los mensajes salían con el `Guid` vacío (`FromDomain` no
  copiaba el `Id`, y la lista se sigue por él), la pantalla leía `channelId`/`sentAtUtc` en vez de
  `conversationId`/`sentAt` —el mensaje en tiempo real no casaba nunca con el canal abierto— y el
  canal no traía el `type` que se enseña.
- **Los equipos salían con 0 miembros** en administración: se leía `members`, que la API no manda.
  Ahora se usa `memberCount`.
- **La renovación de sesión al arrancar** leía `expiresAt`; la API manda `accessTokenExpiresAtUtc`
  y la caducidad quedaba en una fecha inválida.
- **El estado de un ticket en tiempo real** iba como número (1 a 5) y el tablero lo traducía con
  una lista que empezaba en 0 y no tenía `PendingInfo`. Ahora va por su nombre, como en `TicketDto`.

`FrontendContractTests` lee el JSON real con los nombres exactos que usa cada componente.

De camino salió otro fallo de paginación, éste de la API: **tareas, tickets y proyectos se
ordenaban sólo por una columna con empates** (la fecha límite, la de creación, la de inicio).
MySQL no garantiza el orden de las filas que empatan, y con un `LIMIT` pequeño cambia de una
consulta a otra: una fila podía salir en dos páginas y otra en ninguna. En local el orden era
estable y no se veía; en el CI la página 2 repitió la fila de la 1. Ahora las tres desempatan por
`Id`, y la prueba recorre todas las páginas y exige que cada fila salga una sola vez.

### 22.3 Lo que el frontend pide y la API no tiene

No son nombres cambiados sino pantallas hechas contra una API que no existe; quedan anotadas:

- **Webhooks** (pestaña de administración): espera `name`, `url`, `secret`, `eventTypes`,
  recuentos de éxito y fallo, `PUT`, `regenerate-secret` y `/webhooks/events`. La API tiene
  `eventName`, `targetUrl`, `isActive`, actualiza con `PATCH` y no tiene lo demás. La pestaña no
  enseña ni crea nada útil.
- **Notificaciones push**: `/notifications/push/vapid-key`, `subscribe`, `unsubscribe` y `test` no
  existen.
- **`GET /dashboards/{id}`** (`getDashboardById`, sin uso) no existe.
- **`notification_received`**: el frontend lo escucha y nadie lo manda.

### 22.4 El tiempo real no conectaba (arreglado)

> Resuelto en octubre de 2026. Lo que sigue es cómo estaba; el arreglo, al final.

Los hubs exigen autenticación, pero la API no lee el token de la cadena de consulta
(`access_token`), que es por donde lo manda SignalR en WebSockets y SSE: la conexión da 401. Así
que el arreglo de 22.2 sobre el estado de los tickets no se ve hasta resolver esto. Y al
resolverlo hay que cerrar antes otra cosa: `JoinTickets`, `JoinBoard` y `JoinChannel` aceptan
cualquier identificador, así que cualquiera podría escuchar los grupos de otra organización.

Al arreglarlo salieron dos fallos más, por debajo del 401: aunque la conexión hubiera entrado,
no habría llegado ningún aviso.

- **Los manejadores que mandan por SignalR no se ejecutaban.** Viven en la capa de presentación
  de cada módulo, junto a su hub, y esos ensamblados no estaban registrados en MediatR.
- **Ticketing y Communication guardaban sin repartir los eventos.** Su UnitOfWork no pedía el
  repartidor y su contrato no ofrecía `SaveChangesAndDispatchAsync`, igual que le pasó a
  WorkItems antes (ver `IWorkItemsUnitOfWork`). Ahora lo ofrecen, y cambiar el estado de un
  ticket o mandar un mensaje reparten el evento.

Lo que se cambió:

- La API lee `access_token` de la cadena de consulta, **sólo en `/hubs`**.
- Los grupos se llaman con el inquilino del token delante (`RealtimeGroups`). `JoinTickets` ya no
  recibe nada. `JoinBoard` y `JoinChannel` reciben el proyecto o el canal, pero el grupo lleva el
  inquilino de quien llama. Quien pide el proyecto de otra organización entra en un grupo al que
  nunca se manda nada.
- El chat exige autenticación; antes era el único hub que no la pedía.

`RealtimeFlowTests` conecta por WebSockets con el token en la URL, como el navegador, y un
usuario de otra organización pide los mismos grupos: el tablero, el canal y los tickets le llegan
al dueño y a él no. Quitando el inquilino del nombre del grupo, la prueba del tablero falla.

Quedaba una cosa: **el tablero de tareas no llamaba a `connectBoard`**. Resuelto en §23. La pantalla mezcla tareas de
varios proyectos y no se suscribe a ninguno, así que el aviso `task_moved` sale y nadie lo
escucha.




### 22.5 Los miembros de un equipo no se podían editar (arreglado)

`PUT /teams/{id}` recibía `memberIds` y lo ignoraba. La API tampoco decía quiénes eran los
miembros, sólo cuántos, así que la pantalla abría la edición sin nadie marcado. El administrador
elegía, guardaba, y el equipo seguía igual.

Arreglarlo tenía una trampa: si la API hubiera empezado a aplicar la lista sin que las pantallas
la precargaran, editar el nombre de un equipo lo habría vaciado. Las dos pantallas mandaban una
lista vacía al editar (`admin-teams` y `team-form`). Ahora `TeamDto` trae `memberIds` y las dos
parten de ellos.

- `Team.SetMembers` da de baja a quien ya no está, añade a quien falta y deja como está a quien
  sigue. Sin `memberIds` en la petición, los miembros no se tocan.
- Al añadir saltó otro fallo: el `Guid` del miembro lo pone el dominio, pero EF lo tenía por
  clave generada. Un miembro nuevo en un equipo ya cargado se tomaba por existente, se mandaba
  un UPDATE que no tocaba ninguna fila y la petición acababa en `DbUpdateConcurrencyException`.
  La clave es ahora `ValueGeneratedNever`, sin cambio de esquema.

- Y en la pantalla, al probarla en el navegador: **pulsar el nombre de una persona no la marcaba**.
  El `(click)` estaba en la etiqueta que envuelve la casilla, y la etiqueta reenvía el clic a la
  casilla, que vuelve a subir: se aplicaba dos veces y se anulaba. Sólo funcionaba acertando
  justo en la casilla. Ahora se escucha el `change` de la casilla.

Lo prueban `TeamMembersFlowTests`, que lee el equipo después de guardar, la prueba de Karma de
`admin-teams` y la e2e `team-members`, que marca y desmarca pulsando los nombres.

## 23. Tareas, proyectos y tableros

Octubre de 2026. Es el primero de cinco bloques pedidos juntos. Los otros cuatro, en este orden,
con un PR cada uno:

2. Documentos adjuntos a una tarea.
3. Menciones en los comentarios: personas, equipos, proyectos, tareas, tickets y documentos.
4. Webhooks: catálogo completo, cada suscripción elige sus eventos (ninguna recibe todo por
   defecto), y entrega en segundo plano con reintentos y registro.
5. Notificaciones a quien crea o lleva una tarea, un ticket o un proyecto. También avisos de chat,
   informes, equipos, usuarios y webhooks. Las preferencias las cambia cada uno, con límites según
   el rol.

### 23.1 Toda tarea pertenece a un proyecto que existe

La tarea tenía `ProjectId`, pero nadie lo comprobaba. Se podía crear una tarea en un proyecto
inventado o de otra organización, y entonces no salía en el tablero de ningún proyecto. Las
pruebas de integración lo hacían en 17 ficheros.

Ahora `CreateTaskCommandHandler` lo comprueba con un puerto nuevo, `IProjectCatalog`, que
implementa Projects. Un proyecto borrado o archivado no cuenta. Las tareas que ya existían no se
tocan.

### 23.2 El tablero por ámbito

El tablero se puede pedir de cuatro formas, y como el ámbito queda en los filtros de la vista,
cada una se puede guardar como vista:

| Ámbito | Petición |
|---|---|
| Toda la organización | `GET /tasks` |
| Mis tareas | `?filter=mine` |
| Un proyecto | `?projectId=` |
| Un equipo | `?teamId=`: las tareas que lleva alguno de sus miembros. Un equipo inexistente es 404 |

Desde la lista de proyectos y desde la ficha de un proyecto se llega a su tablero («Ver
tablero»).

Al hacerlo salieron dos fallos:

- **«De mi equipo» (`filter=team`) no devolvía nunca nada.** Buscaba el id de la persona dentro
  de las etiquetas de la tarea, y lo mismo en proyectos. Ahora son las tareas que lleva gente de
  mis equipos, y en proyectos los que posee gente de mis equipos. La lista la da otro puerto,
  `ITeamDirectory`, que implementa Teams.
- **El selector de proyecto del tablero enseñaba identificadores.** Salía de las tareas cargadas,
  así que un proyecto sin tareas no se podía elegir. Ahora sale de la lista de proyectos.

### 23.3 Tiempo real en cualquier ámbito

El tablero se une a un grupo de SignalR con todas las tareas de la organización
(`RealtimeGroups.Tasks`) y actualiza solo las tarjetas que tiene delante. Un único grupo sirve
para los cuatro ámbitos. No enseña nada de más: cualquiera de la organización puede listar sus
tareas. Al reconectar, la pantalla vuelve a unirse; antes, el tablero de tickets se quedaba fuera
de su grupo tras un corte.

Lo prueban:

- `TaskBoardsFlowTests`: proyecto inexistente, tablero de proyecto y de equipo, y «de mi
  equipo»;
- una prueba nueva en `RealtimeFlowTests`;
- la e2e `board-scopes`, que elige cada ámbito y va al tablero desde un proyecto.

### 23.4 Documentos adjuntos a una tarea (bloque 2)

En la ficha de la tarea había un apartado «Adjuntos» con un botón «Adjuntar archivo, imagen,
video o audio» que no hacía nada. Ahora se adjuntan documentos del módulo de documentos, desde
los dos lados:

- **Desde la tarea**, «Adjuntar documento»: busca entre los documentos de la organización. Cada
  adjunto se abre en su sitio y se puede quitar de la tarea sin borrar el documento.
- **Desde el documento**, la pestaña «Tareas» del panel lateral enseña en qué tareas está y deja
  adjuntarlo a otra buscándola. Cada tarea se abre con `/tasks?task=<id>`, que abre su ficha.

Adjuntar no es mencionar: mencionar una tarea en el texto de un documento es hablar de ella, y
sale en la tarea como «Mencionado en», que ya existía.

Cómo está hecho:

- WorkItems guarda la relación (`AttachedDocument`, tabla `AttachedDocuments`). Un índice único
  impide adjuntar dos veces el mismo documento; volver a adjuntarlo no hace nada.
- El título se pregunta a Docs al enseñarlo, con un puerto nuevo, `IDocumentCatalog`.
- Un documento borrado deja de salir en la tarea. Uno archivado sigue saliendo: archivarlo lo
  aparta de la lista de documentos, no del trabajo al que pertenece.
- Endpoints:
  - `GET`, `POST /tasks/{id}/documents` y `DELETE /tasks/{id}/documents/{documentId}`;
  - `GET /tasks/with-document/{documentId}` para la vuelta.

Lo prueban `AttachedDocumentsFlowTests` (6 pruebas) y la e2e `attached-documents`, una por cada
lado.

Queda fuera, porque no se pidió: adjuntar ficheros sueltos (imágenes, vídeo) a una tarea. El
botón que lo prometía ya no está.

### 23.5 Menciones en los comentarios (bloque 3)

Los comentarios de tareas, tickets y proyectos mencionan ahora personas, equipos, proyectos,
tareas, tickets y documentos.

- **Al escribir:** `@` busca personas y equipos, y `#` busca tareas, tickets, proyectos y
  documentos. Se elige con el ratón o con las flechas e Intro. En el cuadro queda el nombre
  (`@Ana Pérez`), no el identificador.
- **Al guardar,** cada mención va como `@[Nombre](Tipo:id)`. Es un contrato con el servidor, en un
  solo sitio a cada lado: `comment-mentions.ts` y `CommentMentionReader`.
- **Al leer,** cada mención es un enlace a su sitio: la ficha de la tarea, del ticket o del
  proyecto, el documento o el tablero del equipo. Las personas no enlazan, porque no tienen ficha.
- **Al editar,** el comentario vuelve a enseñar los nombres, y al guardar se reescriben sus
  menciones.
- **La vuelta:** «Mencionado en», en tareas, tickets y proyectos, enseña también los comentarios
  que los mencionan, con un extracto (`GET /comments/mentions/{tipo}/{id}`).
- **El aviso:** el comentario emite `CommentMentionsAddedEvent` con las menciones nuevas: al
  crearlo, todas; al editarlo, solo las añadidas, para no volver a avisar por una errata. Lo
  consumirá el bloque 5 para avisar a quien se menciona.
- **El editor de documentos** comparte el buscador, así que también menciona equipos y
  documentos.

Al hacerlo salieron dos fallos:

- **Los enlaces a un documento no lo abrían.** «Mencionado en» y los adjuntos de una tarea
  llevan a `/docs?doc=<id>`, pero nadie leía el parámetro y se quedaba en la lista. Ahora se abre
  el documento, y la página si viene `?page=`. Se añadieron también `?ticket=` y `?project=`,
  que abren su ficha.
- **Editar un comentario con menciones nuevas habría fallado.** El repositorio llamaba a
  `Update`, que toma por existentes las filas nuevas con clave puesta; es lo mismo que pasó con
  los miembros de un equipo. Ahora solo llama a `Update` si el comentario no está seguido.

Lo prueban:

- `CommentMentionsTests` (unitarias del lector y del evento);
- `CommentMentionsFlowTests` (escribir, la vuelta, editar, borrar);
- la prueba de Karma de `comment-mentions`;
- las e2e `comment-mentions` (escribir con `@` y `#`, y la vuelta) y la de `?doc=` en `docs`.

### 23.6 Webhooks (bloque 4)

Los webhooks existían a medias, y lo que había tenía cinco fallos, tres de ellos de seguridad:

- **Mandaban contraseñas.** El contenido era el comando tal cual, y el de crear un usuario lleva
  la contraseña en claro: cualquier suscriptor de «usuario creado» la recibía.
- **Cualquiera con sesión podía crear un webhook** y recibir en su servidor los datos de toda la
  organización. Solo `POST /dispatch` exigía administración, y lo hacía con una política
  `AdminOnly` que no existía, así que daba error siempre. Ese endpoint servía para disparar
  eventos inventados hacia todos los suscriptores, y ya no existe.
- **Se podía apuntar a la red interna** (`localhost`, `10.x`, `169.254.169.254`): el servidor
  habría hecho de puente hacia sus propios servicios (SSRF).
- **Se disparaban aunque la operación fallara.** El comportamiento solo reconocía `Result` y
  `Result<bool>`; cualquier otro `Result<T>` se daba por bueno.
- **La entrega iba dentro de la petición**, sin reintentos ni registro. Un destino lento
  retrasaba crear una tarea, y uno caído no dejaba rastro.

Además, había una suscripción por evento, mientras que la pantalla ya pedía una lista. El
catálogo y los comandos no coincidían: había eventos que nadie emitía y eventos emitidos que no
estaban en el catálogo.

Lo que hay ahora:

- **Una suscripción, varios eventos, ninguno por defecto.** La lista no puede estar vacía ni
  llevar comodines; la pantalla agrupa el catálogo por área y no marca nada de entrada.
- **El catálogo** (`WebhookEventCatalog`) cubre tareas (incluidos los documentos adjuntos),
  tickets, proyectos, usuarios, equipos, informes, documentos y notificaciones, además del
  calendario y el chat, que ya emitían. Los nombres pasan a `task.*`, `user.*` y `chat.*`, y la
  migración traduce las suscripciones que existían. `WebhookEventCatalogTests` comprueba que el
  catálogo y los comandos dicen lo mismo, en las dos direcciones.
- **Entrega en segundo plano** (`WebhookDeliveryWorker`):
  - cada evento deja un envío guardado; el trabajo lo manda y reintenta a los 30 s, 2 min,
    10 min, 1 h y 6 h;
  - cada intento deja su código de respuesta o su error, y la pantalla tiene un registro de
    envíos por suscripción;
  - un envío lleva `X-Webhook-Event`, `X-Webhook-Delivery` (el mismo en los reintentos, y
    también en el cuerpo) y una firma `X-Webhook-Signature: sha256=…`, el HMAC de
    `{timestamp}.{cuerpo}` con el secreto de la suscripción.
- **Sin secretos en el contenido:** el cuerpo lleva la entrada y el resultado (el identificador
  de lo creado), sin ninguna propiedad cuyo nombre hable de contraseñas, secretos, tokens o
  hashes.
- **Solo administración**, en todo el grupo `/webhooks`.
- **Solo `https://` y nunca hacia dentro.** Se comprueba al guardar y otra vez al conectar, con
  la IP ya resuelta; la redirección está apagada. En local se puede abrir con
  `WEBHOOKS_ALLOW_PRIVATE_NETWORKS` y `WEBHOOKS_ALLOW_INSECURE_HTTP`.
- **Endpoints:**
  - `GET /webhooks/events`, `GET`, `POST /webhooks`, y `GET`, `PUT`, `DELETE /webhooks/{id}`;
  - `GET /webhooks/{id}/secret` y `POST /webhooks/{id}/regenerate-secret`;
  - `POST /webhooks/{id}/test` y `GET /webhooks/{id}/deliveries`.
- **El sembrador de la demostración** creaba suscripciones activas contra Slack, Zapier y
  Datadog de verdad. Con la entrega real habría mandado datos fuera; ahora son ejemplos
  desactivados contra `example.com`.

Lo prueban:

- `WebhooksTests` (unitarias: reglas, reintentos, contenido sin secretos y el comportamiento que
  decide si disparar);
- `WebhooksFlowTests` (18 de integración, con un receptor en memoria);
- `WebhookEventCatalogTests`;
- la e2e `webhooks`.

La migración `WebhooksByEvents` se probó de ida y vuelta en una base aparte, con filas en el
formato viejo.

### 23.7 Avisos a quien le interesa (bloque 5a)

Hasta aquí solo avisaban las exportaciones y las automatizaciones. Nadie se enteraba de que le
habían asignado una tarea, de que habían comentado en su ticket o de que lo habían mencionado.
Y al mirar los avisos salieron fallos graves:

- **Cada persona veía los avisos de toda la organización.** `GET /notifications` filtraba por un
  destinatario que mandaba quien llamaba, y era opcional; la pantalla no lo mandaba.
  `unread-count` lo exigía por la URL.
- **Se podía marcar como leído o borrar el aviso de otra persona** sabiendo su identificador:
  ningún manejador comprobaba de quién era. Ahora un aviso ajeno es, para quien pregunta, uno que
  no existe.
- **El aviso en tiempo real no lo mandaba nadie.** La pantalla escuchaba `notification_received`
  desde el principio, y el hub ni siquiera pedía sesión.
- **Las preferencias eran once columnas fijas.** Cada aviso nuevo pedía una migración, y los
  tipos sin columna pasaban siempre sin poderse apagar.

Lo que hay ahora:

- **Un catálogo de avisos** (`NotificationCatalog`): para cada tipo, su área, si viene encendido
  y si es solo de administración. En el 5a:
  - tareas (asignada, cambio de estado, completada, cambios, borrada, comentada, vence pronto);
  - tickets (asignado, cambio de estado, cambios, comentado);
  - proyectos (cambios, borrado, comentado);
  - menciones;
  - exportaciones.
- **Un solo remitente** (`INotificationSender`):
  - quita a quien hizo el cambio y a quien no es de la organización (puerto nuevo
    `IUserDirectory`, que implementa Identity);
  - aplica las preferencias de cada uno, con su rol y sus horas de silencio;
  - guarda el aviso con su tipo y a qué se refiere (`Kind`, `EntityType`, `EntityId`);
  - lo empuja en tiempo real a esa persona.

  Las exportaciones y las automatizaciones pasan también por él.
- **A quién:** `InterestedParties` da quien lo creó y quien lo tiene asignado:
  - en una tarea, su autor y sus responsables;
  - en un ticket, quien lo abrió y su agente;
  - en un proyecto, su dueño.
- **Desde dónde:** `WorkNotifications` escucha los mismos comandos que los webhooks (la
  notificación que publica `WebhookDispatchBehavior` cuando un comando sale bien) y
  `CommentNotifications` escucha los eventos de los comentarios. Comments reparte ya sus
  eventos en proceso.
- **Las menciones avisan una vez:** quien está mencionado no recibe además «han comentado». Una
  mención a un equipo llega a sus miembros, y una a alguien que no es de la organización no se
  manda.
- **Preferencias por tipo:** se guarda solo lo que cada persona cambió respecto al catálogo, en
  JSON. La migración traslada los once interruptores conservando lo que tenía cada uno; se probó
  de ida y vuelta. Quien no administra no ve ni puede encender los avisos de administración.
- **En la pantalla:**
  - la campana enseña los avisos de quien la mira, y pulsar uno lleva a lo que avisa y lo da
    por leído;
  - las preferencias se agrupan por área y cada cambio se guarda al momento;
  - correo y push se quitan de la pantalla: no hay nada que los mande;
  - en el perfil, las preferencias se pintaban como una ventana encima de la página.

Lo prueban:

- `NotificationPreferencesTests` (unitarias);
- `NotificationPreferencesFlowTests` y `WorkNotificationsFlowTests`: asignación, estado,
  comentario, mención, preferencia apagada, ticket, que nadie vea los avisos de otro y el aviso
  en tiempo real;
- la e2e `notifications`.

Los avisos de chat, equipos, cuentas y webhooks van en el 5b (§23.8).

### 23.8 Avisos del chat, los equipos, las cuentas y los webhooks (bloque 5b)

El catálogo suma cuatro áreas. `OrganizationNotifications` (en el host, porque cruza módulos)
reparte los avisos:

- **Chat** (`chat.message`, encendido): avisa a quien ya ha escrito en la conversación, salvo a
  quien manda el mensaje. Los canales no tienen lista de miembros. Quien ha participado es quien
  la sigue, y avisar a toda la organización por cada mensaje sería ruido. El aviso lleva a
  `/chat?channel=<id>`. La pantalla del chat no leía ese parámetro y abría siempre el primer
  canal.
- **Equipos** (`team.member_added` / `team.member_removed`, encendidos): a quien entra o sale.
  `Team.SetMembers` calcula quién entra y quién sale y lo anuncia con `TeamMembersChangedEvent`.
  El alta de un equipo pasa también por `SetMembers`. Quien sale no recibe enlace al equipo.
- **Cuentas** (`user.created` / `user.updated` / `user.deleted`, apagados y solo de
  administración): a quien administra, salvo a quien hizo el cambio. Quien no administra ni los
  ve ni los puede encender.
- **Webhooks** (`webhook.delivery_failed`, encendido, solo de administración): cuando una
  entrega agota sus reintentos, el trabajo de entrega publica `WebhookDeliveryFailedNotification`
  después de guardar. Un fallo al avisar se registra y no frena las entregas.

Al probarlo salió otro defecto: **la etiqueta automática de cada proyecto y cada equipo nuevo no
se creaba nunca.** `AutomaticTags` escuchaba los eventos de alta, pero ni Projects ni Teams
repartían sus eventos en proceso, y ninguna prueba lo miraba. Sus unidades de trabajo reparten
ya, como las de Ticketing, Communication y Comments.

Lo prueban:

- `OrganizationNotificationsFlowTests`:
  - el mensaje llega a quien participa y no a quien escribe;
  - entrar y salir de un equipo;
  - los avisos de cuentas, solo para administración;
  - un webhook que se rinde avisa a quien administra.
- `AutomaticTagsFlowTests`: la etiqueta de un proyecto y de un equipo nuevos. Fallaba antes del
  arreglo.

Con este bloque queda completo el plan de tareas, proyectos, tableros, documentos, menciones,
webhooks y avisos.

---

## 24. Las páginas de documentos no estaban aisladas por organización

`Page` no llevaba `TenantId` y el repositorio la buscaba solo por su identificador, así que el
filtro global de inquilino no la alcanzaba. Sabiendo el identificador de una página de otra
organización, se podía editarla, moverla, anotarla o borrarla. La prueba nueva lo reproduce: un
administrador de otra organización reescribía la página y recibía un 200.

Había dos fallos más en el mismo sitio:

- **El permiso se comprobaba sobre los documentos en general.** Los comandos de página llegan
  solo con el identificador de la página, así que `AuthorizationBehavior` miraba el nivel sobre
  «Document» sin documento concreto. Quien solo podía leer un documento podía reescribir sus
  páginas.
- **Una página nueva podía colgar de una página de otro documento**, y entonces no aparecía en
  ningún árbol.

Lo que hay ahora:

- `Page` es `ITenantEntity`, así que el filtro global la alcanza. `Page.Create` recibe el
  inquilino del documento. La migración `PagesCarryTenant` rellena el de cada página existente
  desde su documento. Se probó de ida y vuelta en una base aparte.
- Editar, mover y borrar una página comprueban el permiso sobre su documento, con la página ya
  cargada (`PagePermissions`). Sin permiso, la respuesta es un 403.
- Crear una página con madre exige que la madre sea del mismo documento.

Lo prueba `DocumentPagesIsolationFlowTests`, con un administrador real de otra organización. Con
un token inventado la autorización lo frena antes, porque su usuario no existe, y la prueba no
vería el fallo. Las tres pruebas fallaban antes del arreglo. `SeedingStaysInTenantFlowTests`
incluye ya la tabla `Pages`.

---

## 25. Cuatro pendientes de §14: tickets, documentos e informes

- **El equipo de un ticket se valida.** `UpdateTicketHandler` pregunta a `ITeamDirectory` si el
  equipo existe en la organización, antes de tocar ningún campo. Antes se guardaba cualquier
  identificador, también uno inventado o el de un equipo de otra organización. `Guid.Empty`
  quita el equipo. Un equipo que no cambia no se vuelve a comprobar, para que un valor viejo no
  bloquee el resto de la edición.
- **Un adjunto de un ticket se puede quitar** con
  `DELETE /tickets/{id}/attachments/{attachmentId}`. Se borra primero la fila y después el
  fichero: si fallara el guardado, el ticket no enseñaría un enlace roto. Lo peor que puede
  pasar es un fichero suelto en el almacenamiento, y eso queda en el registro. En la ficha, cada
  adjunto tiene su botón de quitar, que se confirma en la propia tarjeta.
- **`POST /reports` devuelve el DTO**, el mismo que `GET /reports/{id}`, en vez de la entidad
  con `typeValue`, `formatValue` y `domainEvents`.
- **Un documento borrado no deja menciones visibles. Este pendiente no era un fallo.** «Mencionado
  en» se une con el documento a través del filtro global, que excluye lo borrado. Las filas de
  menciones se conservan a propósito: borrarlas haría que un documento recuperado volviera sin
  sus enlaces. Una prueba lo fija.

Lo prueban:

- `TicketIntakeFlowTests`: quitar un adjunto (también desde otro ticket, que da 404) y el equipo
  validado, sin dejar la edición a medias.
- `ReportContractTests`: el alta tiene la misma forma que la consulta.
- `MentionsFlowTests`: el documento borrado desaparece de «Mencionado en».
- La e2e `ticket-attachments`: quitar solo después de confirmar, y cancelar.

Las tres pruebas de lo que se corrigió fallaban antes del cambio. La de menciones pasaba ya.

---

## 26. Nombres en los informes y listas que hacen caso a la pantalla

- **Los informes enseñan el nombre de cada persona.**
  - Antes, agrupar por responsable, agente o dueño en el constructor escribía el Guid, y el
    informe de actividad por persona también.
  - Ahora se resuelven de una vez con `IUserDirectory` (`PersonNames`), que funciona también en
    las exportaciones en segundo plano.
  - Los grupos se arman con el identificador y se nombran después, así que dos personas que se
    llaman igual no se suman en una fila: se distinguen con el principio de su identificador.
  - Quien ya no está en la organización sale como «(persona que ya no está)».
- **`/reports` hace caso a la pantalla:**
  - **El total estaba mal.** `PagedResult.Create` recibía la página donde va el total, así que
    la lista decía que había un informe en total y no se podía pasar de página.
  - **Filtrar por tipo reventaba.** Comparaba con `Type.Name`, una propiedad calculada que EF no
    traduce a SQL. Ahora se filtra por el número guardado, y un tipo que no existe da una lista
    vacía.
  - **El filtro de la pantalla ofrecía tipos que no existen** («Tasks», «Sales»…). Ahora ofrece
    los siete reales, con su nombre en español.
  - Se aplican además la búsqueda por nombre, el formato y el orden por nombre, tipo o formato.
    Antes se ignoraban.
- **`/projects`** aplica el orden de la tabla y las fechas «Desde» y «Hasta», sobre la fecha de
  inicio. Antes se mandaban y se ignoraban.

Lo prueba `ListParametersAndNamesFlowTests`. Sus cuatro pruebas fallaban antes del cambio.

---

## 27. La vista previa del constructor se pinta con su forma

- **La vista previa del constructor era siempre una tabla**, aunque se eligieran barras, líneas o
  tarta, mientras el panel ya pintaba gráficas con la misma definición.
  - Ahora usa `app-report-chart`, el mismo componente que el panel, así que se ve lo mismo que
    se verá en el recuadro.
  - La forma se toma al pedir el resultado y no del desplegable: cambiarla después no redibuja
    un resultado que se calculó con otra definición.
  - Lo prueba la e2e `report-builder-preview`. La de barras fallaba antes del cambio.
- **Se quita código sin uso:**
  - `doughnut-chart`;
  - `DashboardsService.getDashboardById`, que pedía una ruta que no existe;
  - `DashboardsService.updateDashboard`.
- **Medido al compilar:** el paquete inicial no cambia. El trozo del panel deja de superar su
  presupuesto, porque ECharts pasa a un trozo compartido con el constructor.

---

## 28. Compartir no pedía permiso

**Cualquiera con sesión podía compartir cualquier tarea, ticket o proyecto con quien quisiera.**
`PUT /sharing/{tipo}/{id}/{persona}` no comprobaba nada, así que:

- **una persona sin privilegios se daba a sí misma `Full`** sobre lo que quisiera;
- **quien tenía un elemento restringido (`None`) borraba su propia restricción** con `DELETE`, y
  volvía al acceso por defecto;
- **se podía compartir con identificadores inventados o de otra organización.**

No tenía botón, pero la API estaba publicada. Se arregla antes de ponerle interfaz
(`SharingRules`):

- compartir con `View` o `Edit` exige poder editar el elemento;
- compartir con `Full` exige tener `Full`: nadie da más de lo que tiene, y por tanto nadie se lo
  sube a sí mismo;
- dejar de compartir exige `Full`, porque quitar una fila puede ser quitar una restricción;
- la persona tiene que ser de la organización (`IUserDirectory`);
- quien administra puede siempre, como en el resto de permisos. Sin permiso, la respuesta es un
  403.

Lo prueba `SharingPermissionFlowTests`, con una persona sin privilegios. Las tres pruebas fallaban
antes del arreglo.

---

## 29. Archivar, papelera y compartir desde la ficha

La API existía y estaba probada, y el menú enseñaba «Archivado», «Papelera», «Compartido
conmigo» y «Privado», pero ningún botón archivaba, mandaba a la papelera ni compartía: esas
listas solo se llenaban desde la API.

Ahora las fichas de tarea, ticket y proyecto tienen en su cabecera un mismo componente
(`LifecycleActions`). Lo que ofrece depende del filtro con el que se abrió la lista, que lee de
la URL:

| Lista | Botones |
|---|---|
| cualquiera menos las dos de abajo | Compartir, Archivar, Papelera |
| «Archivado» | Desarchivar, Papelera |
| «Papelera» | Restaurar |

- **Mandar a la papelera se confirma en el propio botón.** El «Eliminar» del proyecto usaba un
  `confirm()` del navegador y ahora es este mismo flujo. `DELETE` ya no borra de verdad: el
  elemento va a la papelera y se puede restaurar.
- **Compartir** abre un panel con quién lo tiene ya, para quitarlo, y para elegir a alguien de la
  organización con nivel Ver, Editar o Total. Si la API lo rechaza por permisos (§28), el motivo
  se enseña junto a los botones.
- Tras archivar, desarchivar, borrar o restaurar, la ficha se cierra y la lista se recarga: el
  elemento ya no pertenece a esa lista.

Lo prueba la e2e `lifecycle-actions`, sobre la ficha de un ticket:

- archivar;
- mandar a la papelera solo después de confirmar;
- compartir y dejar de compartir;
- desde la papelera, solo restaurar.

**Una nota para quien escriba e2e de fichas:** si el simulacro devuelve `{ items: [] }` a
`/comments`, el componente de comentarios falla en cada pasada de detección de cambios y la ficha
deja de redibujarse. Los botones parecen no hacer nada, aunque el fallo está en el simulacro. La
API real devuelve una lista.

---

## 30. El paquete inicial, de 1,53 MB a 773 kB

**El juego entero de iconos de Lucide iba en el paquete inicial: 815 kB de 1,53 MB.** La paleta
de comandos y el cajón de plantillas registraban `import * as lucide`, porque sus elementos traen
el nombre del icono como texto. La paleta vive en el armazón de la aplicación, así que los ~1.500
iconos se descargaban al entrar, aunque solo se usaran unos veinte.

Ahora cada sitio registra un objeto con sus iconos (`NAV_ICONS`, `PALETTE_ICONS`,
`TEMPLATE_ICONS`), y **el tipo del campo `icon` son las claves de ese objeto**: un icono que no
esté registrado no compila, en vez de salir en blanco.

| Medido al compilar | Antes | Después |
|---|---|---|
| Paquete inicial | 1,53 MB (261 kB transferidos) | 773 kB (195 kB transferidos) |
| Trozo del editor de documentos | 710 kB (173 kB transferidos) | 602 kB (148 kB transferidos) |

- **El selector de emojis del editor carga picmo al primer clic**, con `import()`. Eran 108 kB
  para todo el que abría un documento. Antes se le pasaba a picmo el botón como
  `triggerElement`; con el clic ya atendido por el componente, el primer clic lo abriría y
  cerraría a la vez, así que ya no se le pasa.
- **El resaltado de código sigue registrando `common`** de lowlight (172 kB), a propósito: los
  bloques que ya traían un lenguaje fuera de la lista del desplegable se siguen coloreando.
- **Se quita el presupuesto con nombre `dashboard-component`**, que nunca se aplicaba (el de
  `anyScript` cubre cada fichero igualmente), y el `DatePipe` sin uso de la ficha de tarea, que
  avisaba en cada compilación.

Lo prueban tres e2e nuevas:

- cada comando de la paleta pinta su icono;
- cada plantilla del cajón pinta el suyo;
- el selector de emojis se abre al primer clic.

---

## 31. Los recuadros del panel se mueven y se redimensionan

La disposición se guardaba y había endpoint para cambiarla (`PUT /dashboards/{id}/layout`), pero
en pantalla solo se podían quitar recuadros. Y había un fallo debajo: **la fila guardada se
ignoraba.** La rejilla solo recibía el alto (`span N`) y CSS colocaba cada recuadro donde cupiera,
así que mover uno no habría servido de nada.

- **La fila sale de `y`** (`grid-row: y+1 / span alto`).
- **Cada recuadro tiene dos asideros:** uno para moverlo, junto al título, y otro en la esquina
  para cambiarle el tamaño.
  - Con el ratón se arrastra.
  - Con el teclado, las flechas lo mueven o lo redimensionan una celda.
  - Se guarda al soltar, o medio segundo después de la última tecla.
- **Se guarda la disposición entera**, con todos los campos de cada recuadro, porque el PUT la
  sustituye. Si el servidor la rechaza, vuelve a como estaba y se dice por qué.
- **Solo en el panel propio.** El servidor rechaza recolocar el de otra persona, y la pantalla ni
  enseña los asideros.

La lógica de colocar está aparte, en funciones puras (`dashboard-layout.ts`):

- se aplican los límites que valida el servidor;
- el recuadro movido se queda donde se soltó;
- los demás suben todo lo que pueden sin pisar a nadie, así que no quedan huecos ni solapes.

Lo prueban:

- `dashboard-layout.spec.ts`, 7 pruebas unitarias;
- la e2e `dashboard-layout`:
  - la fila guardada se respeta: fallaba antes del cambio;
  - arrastrar empuja al de debajo;
  - redimensionar con el teclado guarda una sola vez;
  - un panel ajeno no se recoloca.

---

## 32. El menú de selección del editor no salía nunca

Los dos pendientes de la Fase 5B que seguían en §14 ya estaban hechos: el asa para arrastrar
bloques (`DragHandle`) y los comentarios en línea (anotaciones con su hilo, API probada en
`InlineCommentsFlowTests`). La nota se había quedado atrás.

Pero al escribir la e2e de los comentarios en línea salió un fallo real: **el menú que aparece al
seleccionar texto no salía nunca**. Ese menú tiene negrita, cursiva, tachado, código, encabezados,
cita, enlace y «Comentar».

- **La causa:** `ngAfterViewInit` metía `BubbleMenu` a mano en `editor.extensionManager.extensions`,
  con el editor ya creado. Eso solo cambia una lista que nadie vuelve a leer: el plugin de
  ProseMirror que vigila la selección no se registraba.
- **La consecuencia:** no había forma de dar formato con el ratón ni de **crear un comentario en
  línea desde la pantalla**, aunque la API funcionara.
- **El origen:** ese registro viene del 23 de julio de 2026 (`d0ff004c`). No he comprobado si llegó
  a funcionar con alguna versión anterior de TipTap.

**El arreglo:** se registra con `editor.registerPlugin(BubbleMenuPlugin({...}))`, que es la forma
de añadir un plugin a un editor ya creado.

Lo prueban dos e2e nuevas en `docs.spec.ts`:

- seleccionar texto y pulsar «Comentar» crea la anotación con la cita y la enseña en el panel:
  **fallaba antes del arreglo**;
- al pasar por encima de un bloque aparece su asa.

---

## 33. Zona horaria por organización

**Los informes programados comparaban con la hora del servidor.** La programación guarda la hora
local («cada lunes a las 8»), pero el planificador usaba la del servidor para todas las
organizaciones. Los informes exportados escribían «UTC» en la fecha de generación, y agrupar por
día o mes ponía un ticket abierto a las 23:30 de Bogotá en el día siguiente.

Lo que hay ahora, tal como se acordó:

- **La zona se guarda por organización**, con su nombre IANA (`America/Bogota`, `Europe/Madrid`),
  en la tabla nueva `OrganizationSettings` de Identity: una fila por organización, con índice
  único. No hay entidad «organización», así que mientras nadie la cambie no hay fila y vale
  **UTC**, que es lo que se usaba en la práctica.
- **Solo nombres IANA.** Los de Windows («Romance Standard Time») se rechazan aunque .NET los
  acepte en Windows, porque la API corre en Linux. Comprobado que la imagen `aspnet:9.0` trae
  `tzdata`.
- **API:**
  - `GET /api/v1/organization/settings`, para cualquiera de la organización;
  - `PUT`, solo para quien administra. Una zona que no existe da 400.
- **Puerto `IOrganizationTimeZone`** en BuildingBlocks, implementado por Identity con el inquilino
  forzado, porque lo usa el planificador, que no tiene petición. Una zona guardada que el sistema
  ya no conozca cae en UTC en vez de tumbar el informe.
- **Lo que la usa:**
  - el planificador compara cada programación con la hora de su organización, y pide la zona una
    vez por organización y vuelta;
  - los informes escriben la hora de generación en esa zona y dicen cuál («Generado el
    14/10/2026 08:00 (America/Bogota)»);
  - las fechas de creación y resolución de los tickets se escriben en esa zona;
  - agrupar por fecha usa también esa zona.
- **El calendario sigue con la hora del navegador** de cada persona.
- **En la pantalla:** pestaña «Organización» en Administración, con el desplegable de zonas que
  conoce el navegador.

Los filtros de fecha del constructor de informes, que seguían comparando en UTC, se resolvieron
después (§35).

Lo prueban:

- `OrganizationSettingsTests`: zonas IANA sí, nombres de Windows o inventados no, y las 13:00 UTC
  son las 8:00 de Bogotá;
- `OrganizationTimeZoneFlowTests`: solo quien administra la cambia y solo a una zona real; el
  informe dice su hora en la zona de la organización;
- la e2e `organization-time-zone`.

---

## 34. Subidas, anotaciones, espacios y carpetas piden permiso

Era la última entrada de seguridad de §14. Al mirarla salió algo más grave de lo que decía la
nota.

**Un fichero subido podía robar la sesión.** `POST /docs/upload` admitía cualquier tipo y tamaño, y
el almacenamiento en disco lo sirve desde el origen de la API (`/storage/…`, con
`ServeUnknownFileTypes`). Ese origen es también el de la cookie de refresco. Un `.html` subido y
abierto ahí podía llamar a `/api/v1/auth/refresh` con la cookie de quien lo abriera y leer su
token. Cualquiera con sesión podía subir la página, mandar el enlace a quien administra y quedarse
con su cuenta.

Se cierra por dos lados (`UploadRules`):

- **Al servir**, que es la defensa principal y vale también para lo ya subido:
  - `Content-Security-Policy: sandbox`: una página abierta ahí no ejecuta scripts y corre en un
    origen opaco, sin las cookies de la API;
  - `X-Content-Type-Options: nosniff`;
  - lo ejecutable (html, svg, xml, js) se sirve como descarga.
  - **Excepción:** los PDF van sin sandbox, porque Chrome bloquea su visor de PDF bajo `sandbox` y
    los adjuntos dejarían de abrirse. El visor no da acceso al origen de la API.
- **Al subir:**
  - se rechazan esos tipos ejecutables;
  - el tope es de 25 MB;
  - hace falta poder editar documentos, cuando antes bastaba con tener sesión;
  - el editor enseña el motivo del rechazo en vez de «no llegó al servidor».

**Anotaciones:**

- crearlas y resolverlas pide poder leer el documento: quien lo ve puede comentarlo;
- borrarlas pide ser quien la creó o poder editar el documento;
- antes las borraba cualquiera de la organización, con el hilo colgado de ellas.

**Espacios y carpetas:**

- crearlos y renombrarlos pide poder editar proyectos, que es lo que ordenan;
- crear una carpeta exige que el espacio sea de la organización: antes aceptaba un identificador
  inventado o de otra organización.

Lo prueban:

- `UploadRulesTests`, unitarias;
- en `FileUploadFlowTests`: no se sube un `.html`, `.svg` ni `.js`; lo servido va con sandbox; una
  página antigua se descarga;
- `EntityAuthorizationFlowTests`, con personas de permisos recortados.

Las nueve pruebas de integración nuevas fallaban antes del cambio.

---

## 35. Los filtros de fecha de los informes, en la zona de la organización

Lo que quedó de §33: **«creado después del 1 de octubre» comparaba con el 1 de octubre en UTC.** En
Bogotá, los tickets abiertos la noche del 30 de septiembre entraban como si fueran de octubre.

- **En los campos que son un instante** (cuándo se creó o se resolvió algo, guardados en UTC), la
  fecha del filtro se lee en la zona de la organización y se pasa a UTC.
- **En los que son una fecha a secas** (cuándo vence, cuándo empieza un proyecto), se compara tal
  cual.
- Si el valor trae su propia zona (`…Z`, `…+02:00`), manda la suya.

Al reescribir la lectura de la fecha salieron dos fallos más:

- **`AdjustToUniversal` interpretaba una fecha sin zona como hora local del servidor.** La misma
  definición filtraba distinto según dónde corriera la API, que es justo lo que el comentario
  decía evitar.
- **El formato español no se usaba nunca.** Se probaba primero la cultura invariante, que lee
  mes/día, así que «01/11/2026» era el 11 de enero. Ahora, si el valor empieza por el año es ISO;
  si no, día/mes.

Lo prueban dos pruebas nuevas de `OrganizationTimeZoneFlowTests`, que fallaban antes del cambio:

- **«creado hoy» es hoy en la zona de la organización.** Se elige una zona cuya fecha de hoy no es
  la de UTC en ese momento, y el ticket recién creado entra solo con la lectura nueva.
- **una fecha española es día/mes.**

**De paso:** `TenantIsolationFlowTests` esperaba encontrar un proyecto recién creado entre los cien
primeros del listado, y empezó a fallar porque la suite ya crea más de cien proyectos el mismo día.
Entre proyectos que empiezan el mismo día, el desempate es el identificador, que es aleatorio,
porque **el proyecto no guarda cuándo se creó**. La prueba busca ahora por el nombre, que es lo que
le importa. Ordenar por fecha de alta se resolvió después (§39).

---

## 36. «Tickets por área»: campos personalizados en tickets y en el constructor

Era el ejemplo pedido para el constructor de informes y no se podía hacer:

- los campos personalizados eran solo de tareas y proyectos;
- el catálogo del constructor no sabía nada de ellos, ni siquiera de los de tareas.

Lo que hay ahora:

- **Los tickets tienen campos personalizados** (`TargetEntityTypes.Ticket`).
  - Se crean en Administración, eligiendo «Tickets».
  - Se rellenan en la ficha del ticket, con el mismo formulario que la de tarea.
- **El catálogo ofrece los campos de la organización** en cada origen —tareas, proyectos y
  tickets—, con la clave `custom:{id}`.
  - Solo sirven **para agrupar**: llegan sin operadores, y la pantalla no los ofrece como filtro,
    porque el motor todavía no filtra por ellos.
  - Los campos calculados no salen, porque no guardan valor.
- **El motor agrupa por su valor.**
  - Cada fila lleva su identificador como grupo provisional y se cambia por el valor del campo,
    pedido de una vez para todas con el puerto nuevo `ICustomFieldReader`, que implementa
    CustomFields.
  - Los que no lo tienen rellenado van a «(sin asignar)».
  - Un campo de persona se enseña por su nombre, y una selección múltiple con comas.
  - La cabecera y el subtítulo usan el nombre real del campo.
  - Un campo que no existe, o que es de otro origen, da 400.
- **La definición acepta `custom:{id}` por su forma** (`ReportCatalog.CustomFieldId`). Que el campo
  exista lo comprueba el motor, que es quien conoce la organización.

**De paso, un hueco de permisos:** rellenar un campo personalizado no comprobaba nada sobre el
elemento, así que quien solo podía ver una tarea le cambiaba sus campos. Ahora pide poder editar
el elemento, con el tipo de la definición.

Lo prueban:

- `TicketsByAreaFlowTests`:
  - agrupar tickets por un campo «Área»;
  - un campo de tareas no agrupa tickets;
  - quien solo lee un ticket no rellena sus campos.

  La primera y la tercera fallaban antes del cambio.
- la e2e `report-builder-preview`: el campo sale para agrupar y no para filtrar.

Filtrar por un campo personalizado («solo los del área Ventas») se añadió después (§37).

---

## 37. Filtrar por un campo personalizado

Lo que quedó de §36: **«solo los tickets del área Ventas».**

- **El catálogo ofrece los campos personalizados también para filtrar**, con estos operadores:
  - «es», «no es» y «contiene»;
  - «está vacío» y «no está vacío».

  Las opciones de un campo de selección van como valores, así que el filtro es un desplegable.
  «Está vacío» admite ahora el tipo texto. Los textos fijos —estado, prioridad— siempre tienen
  valor, y `OperatorsFor` no se lo ofrece.
- **El motor no puede cruzar en SQL con otro módulo.** Pide de una vez todos los valores del campo
  (`ICustomFieldReader.GetAllValuesAsync`), evalúa el operador en memoria y filtra la consulta por
  los identificadores, con un `IN` que EF traduce.
  - «No es» y «está vacío» excluyen en vez de incluir, así que cuentan también los elementos que
    no tienen el campo rellenado.
  - Se compara sin distinguir mayúsculas, como la base de datos.
  - Una selección múltiple «es» una opción si la lleva entre las suyas.

Lo prueban:

- `TicketsByAreaFlowTests.Tickets_can_be_filtered_by_an_area_field`: los cinco operadores y el
  catálogo. Fallaba antes del cambio.
- la e2e `report-builder-preview`: el campo sale para agrupar y para filtrar, con sus opciones.

---

## 38. Las barras apiladas apilan

«Barras apiladas» se ofrecía en el constructor y se pintaba como barras normales: apilar necesita
una segunda dimensión, y el catálogo no la tenía.

- **La definición lleva `stackBy`**: por qué se parte cada barra. Sirve cualquier campo del
  origen, también una persona o un campo personalizado, con estas excepciones:
  - una fecha no: necesitaría su propia granularidad y daría una pila ilegible;
  - el mismo campo por el que se agrupa tampoco;
  - y solo vale con «Barras apiladas».
- **Compatibilidad:** las definiciones guardadas como apiladas antes de existir `stackBy` siguen
  pintándose como barras normales, en vez de dar error.
- **El motor devuelve una tabla ancha:** una fila por grupo y una columna por cada trozo de la
  barra.
  - Los grupos son los mismos y en el mismo orden que sin apilar: apilar solo los parte.
  - Los trozos van de mayor a menor. Pasados ocho, el resto se junta en «Otros» para que la
    barra siga midiendo lo mismo; en una media se recortan.
  - Un trozo sin filas es 0 en un conteo o una suma, y «—» en una media.
  - La serie pasa por lo mismo que el grupo: una persona sale por su nombre y un campo
    personalizado por su valor. Para eso la clave de cada fila sale de una sola función por
    origen (`keyOf`), y no de dos `switch` copiados.
- **La gráfica pinta una serie apilada por columna, con leyenda.** Con una sola columna sigue siendo
  una barra.
- **El constructor** pide «Apilado por» al elegir «Barras apiladas».
- **El panel** usa el mismo motor, así que sus recuadros también apilan.

Lo prueban:

- `StackedBarsFlowTests`: tickets por estado apilados por prioridad, los rechazos y la
  compatibilidad;
- la prueba unitaria de `report-chart`: series apiladas, una sola columna y números en español;
- la e2e `report-builder-preview`: el campo «Apilado por» y lo que se manda.

Las pruebas de apilado fallaban antes del cambio. La de compatibilidad pasaba ya.

---

## 39. El proyecto recién creado sale el primero

Lo que quedó anotado en §35. **El proyecto no guardaba cuándo se creó.** `StartDate` es el día del
alta, pero sin hora, así que entre los proyectos que empiezan el mismo día el listado desempataba
por el identificador, que es aleatorio. El recién creado podía quedar en la segunda página.

- `Project.CreatedAtUtc` guarda el alta con su hora, y sale también en el DTO.
- **Orden por defecto:** fecha de inicio, después la hora de alta del más reciente al más antiguo,
  y por último el identificador, para que el orden sea total.
- **El mismo desempate vale para cualquier orden de la tabla:** dos proyectos con el mismo estado
  salen del más nuevo al más viejo.
- Se puede ordenar por `createdAtUtc`.
- **Migración `ProjectCreatedAt`:** los proyectos que ya existían no guardaron su hora, así que se
  rellenan con su fecha de inicio a las 00:00. Ordena bien entre días distintos; entre los del
  mismo día de antes, desempata el identificador como hasta ahora. Probada de ida y vuelta en una
  base aparte.

Lo prueba `ListParametersAndNamesFlowTests.A_new_project_comes_first_in_the_default_order`, que crea
tres proyectos seguidos y mira que cada uno sale el primero. Fallaba antes del cambio.

---

## 40. Documentos: archivados, papelera, míos y compartidos

La nota decía que Documentos tenía la columna de archivado y no la usaba. Era más que eso: **el
menú lateral de Documentos ofrecía «Mis documentos», «Compartidos conmigo» y «Archivados» sobre
una lista que no filtraba.** Las tres entradas enseñaban todos los documentos. Y la papelera no
tenía salida: borrar marcaba el documento, pero no había forma de verlo ni de recuperarlo.

**Servidor**, con el mismo mecanismo que tareas, tickets y proyectos:

- `GET /docs?filter=` admite `mine`, `shared`, `archived` y `trash`, a través de
  `IViewScopeResolver`.
  - El archivo y la papelera se abren con `IncludeHidden`, que no apaga el aislamiento por
    inquilino.
  - Sin filtro, la lista de siempre: ni archivados ni borrados.
- `POST /docs/{id}/archive`, `/unarchive` y `/restore` (`ChangeDocumentArchiveStateCommand`).
  - Piden poder editar ese documento.
  - Buscan incluyendo lo escondido, porque restaurar exige encontrarlo.
  - Mandar a la papelera sigue siendo `DELETE`.
- `Document.RestoreFromTrash`, que no existía.

**Pantalla:**

- La lista se pide al servidor con el filtro de la pestaña y se vuelve a pedir al cambiar de
  pestaña. Las de actas y plantillas siguen filtrando por tipo en la pantalla.
- El menú lateral gana «Papelera».
- El menú de cada documento depende de la lista:
  - en la normal, «Archivar» y «Enviar a la papelera»;
  - en «Archivados», «Desarchivar»;
  - en «Papelera», «Restaurar».
- La confirmación y el error de borrar estaban en inglés, con `alert()`. Ahora están en español,
  y el error sale como aviso.

Lo prueban:

- `DocumentArchiveFlowTests`: archivar y desarchivar, papelera y restaurar, míos y compartidos
  conmigo, y que quien solo lee no archiva. Las cuatro fallaban antes del cambio.
- la e2e de `docs.spec.ts`, que archiva desde la lista y restaura desde la papelera. Fallaba con la
  pantalla anterior.

---

## 41. Pruebas del dominio de informes y avisos de accesibilidad

**`Reporting.Domain` estaba al 0 %** (§14). Ahora lo prueba `ReportDomainTests`, y pasa al
88,8 % de líneas (83,9 % de ramas). `ExportContent` sigue sin pruebas unitarias; lo cubren las de
integración de la exportación.

Escribir las pruebas sacó dos defectos de `ReportName`:

- **No recortaba los espacios.** «  Ventas  » se guardaba tal cual, y «   ab   » pasaba el mínimo
  de tres caracteres.
- **Los mensajes de error estaban en inglés**, y llegaban así a la pantalla.

Y una suposición equivocada: un panel personal **empieza vacío**, sin recuadros. La prueba lo deja
dicho.

**Los avisos de accesibilidad del lint, de 47 a 0.** El total baja de 141 a 93.

- **Los fondos de los modales de webhooks se anunciaban como botón** y recibían el foco con el
  tabulador, porque llevaban `appClickable`. Ahora no:
  - el fondo cierra con un clic sobre él mismo o con Escape;
  - el panel es un `role="dialog"` con su título.
- **El constructor de informes**, igual. Además, cinco etiquetas no estaban asociadas a su campo:
  un lector de pantalla leía «desplegable» sin decir cuál.
- **Los filtros avanzados** tenían el mismo defecto en todas sus etiquetas. También seguían en
  inglés «Filter by», «All», «Yes» y «Close / Apply».
- **Los fondos del cajón y del menú contextual** son sólo visuales y quedan ocultos a los lectores.
  Los dos cierran ya con Escape.
- **Tres botones disfrazados pasan a `<button>`**:
  - la miga «Documentos»;
  - «Customizar submenú», que además no estaba traducido;
  - las cabeceras de rol de la matriz de permisos.
- **Lo que queda son falsos positivos**, con su excepción explicada:
  - elementos con `appClickable`, que la regla no ve: tarjetas arrastrables y de plantilla;
  - el disparador del popover;
  - la franja horaria del calendario, que tiene el botón «Nuevo evento» como alternativa de
    teclado.

Lo prueba la e2e de `report-builder-preview.spec.ts`: el constructor es un diálogo con nombre, sus
etiquetas nombran el campo, un clic dentro no lo cierra y Escape sí. Fallaba con la pantalla
anterior.

---

## 42. Errores que la pantalla no reflejaba

Los 18 avisos de funciones vacías del lint eran, casi todos, `error: () => {}`. El aviso global de
errores ya decía el porqué de cada fallo; lo que faltaba era que la pantalla no mintiera.

- **Ficha del ticket.** Cambiar el estado, la prioridad, la clasificación o las etiquetas se veía
  hecho al momento. Si el servidor lo rechazaba, la ficha seguía enseñando el valor nuevo. Ahora
  vuelve a lo guardado.
- **La misma ficha emitía cada cambio sobre el ticket tal como se abrió.** Con dos cambios
  seguidos, el último en responder deshacía en el tablero el otro: guardar la clasificación y luego
  el estado dejaba el estado antiguo en la lista. La ficha recuerda ahora lo último guardado, y la
  lista actualiza también la ficha abierta.
- **Panel de inicio.** Si fallaban los indicadores, se quedaban en «—» para siempre, igual que
  mientras cargan. Ahora lo dice encima de la cabecera, y el aviso global no lo repite. Lo mismo con
  el avance de los proyectos.
  - Se seguía pidiendo el desglose de tareas por estado, cuya tarta ya no está en la pantalla. Ya no se pide.
- **Chat.** Un fallo al cargar los canales se leía como «Sin canales», y uno de los mensajes, como
  un canal vacío. Ahora lo dice en su sitio.
- **Notificaciones.** Marcar como leída o borrar: el aviso global ya lo explicaba y la lista sigue
  como estaba, que es lo correcto. Queda dicho en un comentario.
- **Unirse a un canal en tiempo real** fallaba sin rastro, y sin unirse no llegan los mensajes en
  vivo. Ahora queda en la consola.

**De paso:**
- «Estado», «Prioridad» y «Etiquetas» de la ficha del ticket se asocian a su campo y se traducen.
- Quitadas variables, parámetros e imports sin usar, y un `ngOnInit` vacío.

El lint baja de 93 a 64 avisos.

Lo prueban:
- `ticket-failed-save.spec.ts`: estado rechazado, clasificación rechazada, y que un cambio no
  deshace en la lista el anterior. Las tres fallaban con la ficha anterior.
- `dashboard-layout.spec.ts`: los indicadores que fallan lo dicen una sola vez.

---

## 43. Un 403 ya no saca de la pantalla, y las fichas no pierden cambios

**Cualquier 403 llevaba a Inicio** (`error.interceptor.ts`). Bastaba que te negaran un solo campo
para salir de la pantalla en la que estabas, con lo que tuvieras a medias. Además salían dos avisos
de «Acceso denegado», y el primero ni respetaba a la pantalla que se reservaba explicar el fallo.

Ahora:
- un 403 avisa una vez, como cualquier otro fallo;
- no navega a ninguna parte: las pantallas ya las protegen los guardas de ruta.

**La ficha del ticket, cerrada antes de que respondiera un cambio**, perdía ese cambio en el
tablero: la respuesta llegaba a una ficha que ya no existía. Ahora espera a la respuesta para
cerrarse. Pedir cerrar otra vez la cierra al momento, por si el servidor no contesta.

**Ficha de tareas:**
- **Cada fallo salía dos veces.** El aviso propio, con un genérico «Error», y el del interceptor,
  con el motivo. Ahora sus 18 llamadas con aviso propio piden al interceptor que calle, y el aviso
  propio dice qué falló y por qué. `serverMessage` solo leía el motivo si venía como texto, no como
  los `ProblemDetails` que devuelve la API.
- **El estado rechazado se quedaba en el desplegable** como si se hubiera guardado. Ahora se
  deshace.
- **Emitía sobre la tarea tal como se abrió la ficha**, como hacía la de tickets (§42). Un cambio
  podía deshacer en el tablero otro anterior: la lista de comprobación, al cambiar el estado. La
  lista actualiza ahora también la ficha abierta.
- El aviso de estado cambiado decía la clave interna («In Progress») en vez del nombre, y no se
  traducía. La etiqueta «Estado» se asocia a su campo.

Lo prueban:
- `error.interceptor.spec.ts`: un 403 no navega, avisa una vez y calla si la pantalla lo explica.
  Las tres fallaban.
- `ticket-failed-save.spec.ts`:
  - un cambio prohibido te deja en la ficha y se deshace;
  - cerrar con un cambio en vuelo no lo pierde.

  Las dos fallaban.
- `task-failed-save.spec.ts`: un estado rechazado avisa una vez, con el motivo, y se deshace.
  Fallaba.

---

## 44. La API no escribía su registro en ninguna parte

`UseSerilog` sustituye al registro de .NET y lee la sección `Serilog`, que no existía en ningún
fichero versionado. Serilog sin destino no falla: arranca y calla. La sección `Logging` de
`appsettings.json` parecía configurarlo y no la leía nadie. Medido: dos arranques completos, cero
líneas. Un fallo de la siembra o una petición con error 500 no dejaban rastro.

Ahora `appsettings.json` manda el registro a la consola, que es lo que recogen `docker logs` y
Kubernetes. ASP.NET, los comandos SQL y las llamadas HTTP salientes se quedan en `Warning`: en
`Information` escriben URLs completas, y la de SignalR lleva el token de sesión.

En `docker-compose.prod.yml`, el registro de la API rota (5 ficheros de 20 MB), porque Docker no
pone límite por defecto.

Lo prueba `ConfiguredLoggingTests`: un error llega a la consola, y las URLs no.

---

## 45. Un fallo, un aviso, también fuera de la ficha de tareas

Quedaban de §43 unos veinte avisos propios cuya petición no le decía al interceptor que callara.
Mirados uno a uno, salían dos veces en Documentos (páginas, comentarios en línea, subidas, título,
papelera y exportación), los documentos adjuntos a una tarea, las exportaciones de informes, la
edición de un proyecto, los enlaces a una ficha que no existe y al soltar una tarjeta en los
tableros de tareas y de tickets.

Ahora avisa solo la pantalla, que sabe qué se intentaba. Como el del interceptor era el que daba el
motivo del servidor, los avisos propios que no lo decían lo dicen ahora. En los tableros, además, el
estado al que vuelve la tarjeta sale con su nombre y no con la clave interna, y se traduce.

**La ficha de tareas espera a los cambios en vuelo para cerrarse**, como la de tickets (§43): el
estado, la prioridad, los responsables, la lista de comprobación, las subtareas, las dependencias y
la repetición. Pedir cerrar otra vez la cierra al momento.

Lo prueban, y fallaban antes:
- `callers-explain-errors.spec.ts`: cada petición de Documentos, adjuntos y exportaciones se
  reserva contar su fallo.
- `task-failed-save.spec.ts`: cerrar con un cambio en vuelo no lo pierde.

**Dos pruebas intermitentes, que el CI tapaba con los reintentos**, reproducidas retrasando los
temporizadores:
- `comment-mentions.spec.ts` señalaba un fallo de verdad. Al elegir una mención, el cursor se
  colocaba con un `setTimeout`, y quien seguía escribiendo se adelantaba: «mira» quedaba partido en
  «ra … mi». Ahora el texto y el cursor se ponen en el momento.
- `docs.spec.ts`, al comentar un texto: ProseMirror no atiende a la selección durante 50 ms después
  de tomar el foco, y la prueba seleccionaba dentro de ese margen. Ahora lo reintenta.

---

## 46. Los críticos de la auditoría de diciembre de 2026

| Qué pasaba | Causa | Qué lo vigila ahora |
|---|---|---|
| Documentos borraba texto ya guardado: ir a otra página y volver enseñaba el viejo, y la siguiente tecla lo guardaba encima | La lista de páginas en memoria no se enteraba de lo escrito | `docs.spec.ts`, «going to another page and back…» |
| Lo tecleado en el último segundo se perdía al salir | El guardado en espera se cancelaba con la pantalla | `docs.spec.ts`, «leaving right after typing…», y `document-save.service.spec.ts` |
| Una tarea con 3 responsables y 20 puntos tardaba casi un minuto en abrirse | EF une las colecciones de la tarea cada vez que se lee un campo compuesto, y se multiplicaban | `TaskReadCostFlowTests`; `WorkItemsDbContext` parte todas sus consultas |
| La web de producción llamaba a `http://localhost:8080` | Dirección escrita a mano, sin proxy en nginx | El CI y el Dockerfile rechazan un bundle con `localhost` |
| El script de limpieza borraba datos buenos | Ver §21.1 | `CleanupScriptTests` |

### 46.1 Lo que quedaba abierto

| Qué pasaba | Qué se ha hecho | Qué lo vigila ahora |
|---|---|---|
| Dos personas en la misma página: ganaba la última en guardar y borraba lo de la otra | `Pages.Version`: el guardado que llega tarde se rechaza y la pantalla ofrece guardarlo aparte o sustituir | `PageVersionFlowTests`, `document-save.service.spec.ts` y `docs.spec.ts` |
| El compose de producción buscaba las imágenes en `crm-saas-suite` y el CI las publica en `crm_sass` | Corregido el valor por defecto | — |
| La API se caía una vez al crear la base: MySQL se daba por sano con el servidor provisional | La comprobación va por red y no por el socket | — |
| La imagen web tardaba más de 25 minutos en publicarse desde `main`: Angular se compilaba otra vez emulando arm64 | Se compila una sola vez, en la arquitectura de quien construye (`--platform=$BUILDPLATFORM`) | — |
| El script de limpieza borraba enteras las organizaciones sin usuarios | Se conservan salvo con `@borrar_organizaciones = 1` | `CleanupScriptTests` |

Los guardados sin versión se siguen aceptando sin comprobar nada, por las integraciones que ya
existían. La fusión automática de dos textos no está hecha: decide la persona.

---

## 47. Controles que no respondían y datos inventados

De la auditoría de diciembre de 2026 (los críticos van aparte).

| Qué pasaba | Causa | Qué lo vigila ahora |
|---|---|---|
| Entrando directo a Tareas no se podía crear ninguna: la lista de proyectos salía vacía | El formulario leía el store que sólo llena la pantalla Proyectos. Ahora recibe los proyectos que Tareas ya pide, con el del tablero elegido | `dead-controls.spec.ts` |
| «Crear nuevo Space» no hacía nada, y sin espacio no hay proyecto ni tarea | Era un enlace sin acción. Ahora abre `SpaceCreateModalComponent` | `dead-controls.spec.ts`, `space-create-modal.component.spec.ts` |
| Ctrl+K encontraba y no abría; el calendario, igual | Mandaban `?id=`, que ninguna pantalla lee. Usan `mentionLink`, como las menciones y los avisos | `command-palette.service.spec.ts`, `calendar-links.spec.ts`, `dead-controls.spec.ts` |
| «Vence pronto» no se ejecutaba nunca, sin error ni registro | El vigilante no tiene petición: el filtro de inquilino escondía las reglas, y la autorización habría rechazado las acciones. Declara su organización con `BackgroundTenant` | `DueDateWatcherFlowTests`, `BackgroundTenantTests` |
| «Mi Trabajo», en Inicio, enseñaba tres tareas y tres contadores escritos en la plantilla | Nunca se conectó. Ahora pide las de quien mira | `my-work.component.spec.ts`, `dead-controls.spec.ts` |

Al ponerse en marcha el vigilante salieron otros dos fallos, corregidos aquí: miraba también las
tareas archivadas y las de la papelera, y habría anotado cada hora la misma condición no cumplida
(24 filas al día por tarea y regla). Ahora se anota una vez al día.

**Al desplegar**, las reglas «Vence pronto» que ya estén activas empiezan a aplicarse en el primer
arranque, sobre lo que venció hace menos de 30 días o vence en los próximos 30. Conviene repasarlas.
Una regla se aplica **como mucho una vez al día por tarea**: «días para vencer ≤ 2» avisa cada día
hasta que la tarea se termine; para un solo aviso, «= 2».

**Lo que sigue abierto.**
- La tarea recién creada no se ve bien hasta recargar: el alta devuelve la entidad y no el DTO.
- «Administrar tarjetas», en Inicio, sigue sin hacer nada.
- Desde el menú del día del calendario, «tareas», «tickets» y «proyectos» no filtran por la fecha.
- «Completado» no cuenta lo que venció hace más de tres meses, igual que el tablero.

---

## 48. Permisos: escribir lo ajeno, leer lo ajeno y probar contraseñas

**Escribir.** Cualquiera con sesión, también un invitado, podía borrar equipos, automatizaciones,
campos personalizados, y eventos, informes y mensajes de otros: esos comandos no pedían permiso.
Ahora:
- equipos, automatizaciones y campos piden el permiso del rol;
- un evento o un informe lo cambia quien lo organiza o lo creó, o un administrador;
- un mensaje lo borra su autor o un administrador;
- crear, archivar y adjuntar documentos a una tarea piden escritura sobre tareas.

**Leer.** Toda la organización lo leía todo, y el nivel «Sin acceso» se guardaba y no cerraba nada.
Decisión de producto (2026-12-25): **cerrada por defecto**. Quién ve qué está en `GUIA-DE-USO.md` §1.
La regla vive en el **filtro global** de cada módulo (`VisibilityDbContext`), y no en cada consulta,
para que la hereden los listados, las fichas, los paneles, las exportaciones y los comandos:
- quien no ve algo recibe «no existe», no «prohibido»;
- quien administra lo ve todo, y un trabajo de fondo sin usuario también;
- una exportación se genera con los ojos de quien la pidió;
- los ciclos entre tareas y el recuento de subtareas se comprueban como sistema, porque la regla no
  depende de quién mira.

**Dejar de compartir** exige ahora lo mismo que compartir, y no siempre `Full`: quien daba acceso no
podía retirarlo.

**Entrar.** El acceso admitía intentos sin fin. Diez fallos sobre una cuenta, o cien desde una
dirección, en cinco minutos, y contesta 429. La pantalla de acceso traía escritas las credenciales
de demostración, también en producción: ya no.

Lo prueban, y fallaban antes: `OthersContentFlowTests`, `LoginAttemptLimitFlowTests`,
`ClosedReadingFlowTests` y `login.component.spec.ts`.

**Pendiente:**
- El aviso en vivo de que una tarea o un ticket cambia de estado llega a toda la organización. Lleva
  sólo el identificador y el estado.
- Una conversación directa de chat no guarda quién participa, así que no se puede cerrar. Ninguna
  pantalla las crea todavía.
- Los permisos dados a un equipo abren la lectura, pero no la escritura.
- El límite de intentos vive en memoria de cada instancia (`DESPLIEGUE.md`).

---

## 49. La aplicación, entera, en español y en inglés

La versión inglesa existía y se quedaba a medias por dos sitios.

**La web.** Los textos sin marcar no entraban en el catálogo, así que nada avisaba: las matrices de
permisos, los avisos emergentes, la paleta de comandos, las columnas de las tablas, los valores por
defecto. Se han marcado y traducido 262. Algunos estaban al revés, escritos en inglés («Full access»,
«Save as template»), y salían en inglés en la versión española. Las fechas siguen el idioma de la
pantalla.

**La API.** Sus mensajes no tenían versión en inglés: errores, avisos, informes y correos llegaban
en español, y unos treinta errores estaban escritos sólo en inglés. Ahora:

- El código escribe en español y el inglés está en `Localization/messages.en.json` (más de 500
  textos). Se traduce al salir, en `TranslatedErrorsFilter` y `GlobalExceptionHandler`: hay
  endpoints que comparan el mensaje para elegir el código de estado, y traducir antes los rompería.
- La web manda su idioma en `Accept-Language`. Sin esa cabecera, español, como hasta ahora.
- **Un aviso se guarda en español y cada persona lo lee en su idioma**, también los que ya estaban
  guardados y los que llegan en vivo. Lo que escribió una persona no se toca.
- **Una exportación y un informe programado recuerdan el idioma de quien los pidió**
  (`Exports.Language`, `ReportSchedules.Language`, migración `ReportLanguage`), porque se generan
  cuando ya no hay petición. Lo que ya estaba programado sigue en español.

De paso, dos fallos:
- Un error de validación prometía qué campos estaban mal y no lo decía: `errors` se perdía al
  escribir el JSON.
- Las gráficas leían los números con las reglas del español; un «3.5» en inglés habría salido 35.

**Para que no vuelva a pasar**, falla la comprobación correspondiente si:
- a un texto de la API le falta el inglés (`EnglishTextsTests`, que lee el código);
- una plantilla tiene un texto sin marcar (regla de lint `template/i18n`);
- falta una traducción de la web (`i18nMissingTranslation: error` en la compilación).

Lo que no cubren: un texto sin marcar dentro de un `.ts`.

**Queda en un solo idioma:** los estados y prioridades dentro de los informes salen con su clave
interna («In Progress») en los dos, como antes; y los nombres de los informes de partida del panel se
guardan en el idioma de quien lo estrena, porque después son suyos.
