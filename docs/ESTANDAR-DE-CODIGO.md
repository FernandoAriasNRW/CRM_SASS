# Estándar de código: nombres en inglés y principios SOLID

Decidido el 17 de septiembre de 2026:

- **Todo identificador pasa a inglés**: clases, records, interfaces, métodos, propiedades,
  variables, constantes, ficheros y carpetas, nombres de pruebas, **rutas de la API, campos del
  JSON, tablas y columnas**.
- **Los comentarios, la documentación XML y `docs/` siguen en español.** Los textos de la interfaz
  también: el español es el idioma de origen del i18n y eso no cambia. **Cada texto lleva además su
  versión en inglés, en el mismo cambio** (desde el 25 de diciembre de 2026): los de la web en
  `messages.en.xlf`, los de la API en `Localization/messages.en.json`.
- **Un PR por bloque**, con el CI en verde, empezando cuando el #27 esté mergeado.

Este documento es la referencia de los PRs. Si un nombre no está en el glosario, se añade aquí
**antes** de usarlo: el riesgo de un cambio así no es traducir mal, es traducir lo mismo de dos
maneras en dos módulos.

---

## 1. Qué hay que cambiar

Medido con un inventario automático sobre el código propio (sin migraciones), el 17-09-2026:

| | |
|---|---|
| Ficheros analizados (`.cs`, `.ts`, `.html`) | 815 |
| Ficheros con identificadores en español | **226** como mínimo¹ |
| Ficheros cuyo propio nombre está en español | 54 |
| Palabras españolas distintas en identificadores | ~450 |
| Rutas de la API en español | 22 |
| Tablas en español | 9 |

¹ El inventario reconoce palabras de una lista; las que no están en ella se escapan. El número
real está entre 226 y ~300.

**Rutas en español** (hay que cambiarlas en el servidor y en el frontend a la vez):
`/comparticion`, `/me/favoritos`, `/exportaciones`, `/programaciones`, `/docs/plantillas/usos`,
`/docs/pages/{id}/anotaciones`, `/docs/anotaciones/{id}/resolver`, `/docs/pages/{id}/mover`,
`/calendar/agenda/{dia}`, `/papelera`, `/{id}/restaurar`, `/archivar`, `/desarchivar` (las de
tickets, tareas y proyectos ya están en inglés; quedan las de Calendar y Docs),
~~`/tickets/claves-de-entrada`, `/entrada/tickets`, `/tickets/{id}/adjuntos`~~ (bloque 3).

**Tablas en español**: `Favoritos`, `Exportaciones`, `ContenidosDeExportacion`, `Programaciones`,
`UsosDePlantilla`, `AnotacionesEnDocumentos`, `MencionesEnDocumentos`. ~~`ClavesDeEntrada`,
`AdjuntosDeTicket`~~ (bloque 3). Además hay **columnas** en español en tablas con nombre inglés
(~~`Tickets.Origen`, `Tickets.SolicitanteNombre`~~ (bloque 3), `…ArchivadoEnUtc`,
`…BorradoEnUtc`, etc.).

---

## 2. Convenciones

### Backend (.NET)

| Qué | Convención | Ejemplo |
|---|---|---|
| Tipos, métodos, propiedades, constantes | `PascalCase` | `IntakeKey`, `GetUsageAsync` |
| Parámetros y variables locales | `camelCase` | `tenantId`, `attachment` |
| Campos privados | `_camelCase` | `_storage` |
| Interfaces | prefijo `I` | `IIntakeKeyRepository` |
| Métodos asíncronos | sufijo `Async` | `FindActiveByHashAsync` |
| Comandos / consultas / handlers | `VerbNounCommand`, `GetNounQuery`, `…Handler` | `CreateExternalTicketCommand` |
| DTO | sufijo `Dto` | `IntakeKeyDto` |
| Pruebas | `Method_Scenario_Expected` o frase en inglés con `_` | `Revoked_key_is_rejected` |
| Un tipo público por fichero | nombre del fichero = nombre del tipo | `IntakeKey.cs` |
| Carpetas | inglés, plural cuando agrupan | `Intake/`, `Exports/` |
| Rutas | `kebab-case`, sustantivos en plural | `/api/v1/tickets/intake-keys` |
| JSON | `camelCase` (lo hace el serializador) | `requesterName` |
| Tablas | `PascalCase`, plural | `IntakeKeys`, `TicketAttachments` |

### Frontend (Angular)

| Qué | Convención | Ejemplo |
|---|---|---|
| Clases, interfaces, tipos | `PascalCase` | `TicketAttachment` |
| Variables, métodos, señales | `camelCase` | `saveState`, `uploadAttachments()` |
| Constantes de módulo | `UPPER_SNAKE_CASE` | `REQUIRED_FIELDS` |
| Ficheros | `kebab-case` con tipo | `intake-keys.component.ts` |
| Selectores | prefijo `app-`, inglés | `app-intake-keys` |
| `data-testid` | inglés `kebab-case` | `created-key` |

Los **IDs de i18n no dependen de los identificadores**, dependen del texto; renombrar no rompe las
traducciones. Sí cambian las líneas del catálogo, así que **cada PR re-extrae al final**.

---

## 3. Glosario

Un concepto, un nombre. Ordenado por área.

### Transversal

| Español | Inglés |
|---|---|
| inquilino, organización | `Tenant` |
| usuario, persona | `User` |
| miembro | `Member` |
| invitado | `Guest` |
| administrador | `Admin` |
| permiso, nivel | `Permission`, `Level` |
| tipo de entidad | `EntityType` |
| alcance de vista | `ViewScope` |
| visibilidad de entidades | `EntityVisibility` |
| favorito(s) | `Favorite(s)` |
| compartir, compartición | `Share`, `Sharing` |
| archivar / desarchivar | `Archive` / `Unarchive` |
| papelera, enviar a la papelera | `Trash`, `MoveToTrash` |
| restaurar | `Restore` |
| archivado en, borrado en | `ArchivedAtUtc`, `DeletedAtUtc` |
| acción de archivo | `ArchiveAction` |
| cambiar archivo/papelera (comando) | `Change<Entidad>ArchiveStateCommand` |
| botones de archivar, papelera y compartir de una ficha | `LifecycleActions` (`LifecycleChange`) |
| vista guardada | `SavedView` |
| vocabulario | `Vocabulary` (o `…Options` si es una lista de opciones) |
| etiqueta (de texto visible) | `Label` |
| etiqueta (tag) | `Tag` |
| categoría de etiqueta (predefinida / personalizada) | `TagCategory` / `CustomTagCategory` |
| nombre visible de una categoría | `Label` |
| etiqueta predefinida, su clave | `BuiltInTag`, `BuiltInKey` |
| aprovisionar (las predefinidas) | `Provision` |
| predefinida ya entregada a una organización | `ProvisionedBuiltInTag` |
| gestionar una etiqueta (editar y borrar), puede gestionar | `Manage`, `CanManage` |
| autor, creado por | `CreatedBy` |
| soporte (categoría de etiquetas) | `Support` |
| catálogo de etiquetas (puerto: qué etiquetas existen) | `ITagCatalog` |
| referencias a una etiqueta (puerto: soltarla al borrar) | `ITagReferences` |
| etiquetas antiguas de los tickets (claves de pantalla) | legacy tags (`LegacyTicketTagsConverter`) |
| campos retirados (de la entrada externa) | `RetiredIntakeFields` |
| campo de etiquetas (componente) | `TagField` (`app-tag-field`) |
| tipo de etiqueta: predefinida / automática / propia | `TagKind`: `builtIn` / `automatic` / `custom` |
| cajón de una etiqueta | `TagDrawer` (`app-tag-drawer`) |
| cajón de categorías | `TagCategoriesDrawer` (`app-tag-categories-drawer`) |
| chips de etiquetas (sólo verlas) | `TagChips` (`app-tag-chips`) |
| cajón para asignar etiquetas | `TagAssignDrawer` (`app-tag-assign-drawer`) |
| hito, negocio, seguridad (categorías) | `Milestone`, `Business`, `Security` |
| tipo de trabajo, fase de desarrollo (categorías) | `WorkType`, `DevelopmentPhase` |
| almacenamiento, almacén en disco | `Storage`, `DiskStorage` |
| fichero, adjunto | `File`, `Attachment` |
| documento adjunto (a una tarea) | `AttachedDocument` |
| suscripción de webhook, envío, catálogo de eventos | `WebhookSubscription`, `WebhookDelivery`, `WebhookEventCatalog` |
| aviso (notificación), tipo de aviso, catálogo de avisos | `Notification`, `Kind`, `NotificationCatalog` |
| remitente de avisos, empujón en tiempo real | `NotificationSender`, `NotificationPush` |
| interesados (quien creó y quien lleva algo) | `InterestedParties` |
| directorio de personas (puerto: quién es de la organización y si administra) | `IUserDirectory` |
| configuración de la organización | `OrganizationSettings` |
| zona horaria (de la organización, nombre IANA) | `TimeZone` (puerto `IOrganizationTimeZone`) |
| secreto de firma, firma | `Secret`, `Signature` |
| reintento, pendiente, entregado, fallido | `Retry`, `Pending`, `Succeeded`, `Failed` |
| catálogo de documentos, de proyectos (puertos: qué existe) | `IDocumentCatalog`, `IProjectCatalog` |
| directorio de equipos (puerto: quién está en cada uno) | `ITeamDirectory` |
| ámbito del tablero | `scope` |
| subir | `Upload` |
| mención, mencionado en | `Mention`, `MentionedIn` |
| mención en un comentario, tipos mencionables | `CommentMention`, `MentionTypes` |
| borrador (lo que se escribe antes de guardar) | `Draft` (`DraftMention`, `toDraft`, `toStored`) |
| comentario, hilo | `Comment`, `Thread` |
| entidad comentable | `CommentableEntity` |
| idioma, los dos idiomas de la aplicación | `Language`, `Languages` |
| textos de la API y su versión en inglés | `Texts` (`messages.en.json`) |
| traducir (un texto, al salir de la API) | `Translate` (`TranslatedErrorsFilter`, `TranslatedTextConverter`) |
| tema (claro, oscuro, del sistema) | `Theme` |
| sin aviso (la llamada explica su propio error) | `silent` |
| sembrador | `Seeder` |
| mensaje de error | `ErrorMessage` |
| guardar, guardado, estado de guardado | `Save`, `Saved`, `SaveState` |
| cargando | `loading` |
| crear / editar / borrar / quitar | `Create` / `Edit` / `Delete` / `Remove` |
| nuevo / nueva | `New` |
| fecha, hora, día, hoy | `Date`, `Time`, `Day`, `Today` |
| sin fecha | `NoDate` |
| título, descripción, texto, nombre | `Title`, `Description`, `Text`, `Name` |
| valor, opción, opciones | `Value`, `Option`, `Options` |
| estado, prioridad | `Status`, `Priority` |
| responsable, asignado | `Owner`, `Assignee` |
| panel lateral | `SidePanel` |
| cajón | `Drawer` |
| menú contextual | `ContextMenu` |
| pestaña | `Tab` |
| barra de vistas | `ViewBar` |
| panel de navegación | `NavigationPanel` |
| paleta de comandos | `CommandPalette` |
| ámbito (using) | `Scope` |
| ver también (borrados/archivados) | `IncludeHidden` |
| como inquilino | `AsTenant` |
| organización de un trabajo de segundo plano | `BackgroundTenant` |
| visibilidad (qué ve cada persona dentro de su organización), quien mira | `Visibility`, `IVisibilityScope` |
| lo ve todo (administradores), como el sistema, actuar como otra persona | `SeesEverything`, `AsSystem`, `ActAs` |
| permisos que abren o cierran la lectura; compartido, sin acceso | `VisibilityGrants`; `Shared`, `Denied` |
| dueño (quien creó o responde de algo, y puede cambiarlo) | `Owner`, `EnsureOwnerOrManagerAsync` |
| intento de acceso, límite de intentos | `LoginAttempt`, `LoginLimit` |
| página, buscar (parámetros de consulta de una lista) | `page`, `search` (`listQueryParams`; nunca `pageNumber`/`searchTerm`) |
| canal / conversación (chat), mensaje | `Conversation` en la API (`conversationId`), `/channels` en la ruta; `Message` |

### Tareas, proyectos, calendario

| Español | Inglés |
|---|---|
| tarea, subtarea | `Task`, `Subtask` |
| proyecto, espacio, carpeta | `Project`, `Space`, `Folder` |
| dependencia, arista | `Dependency`, `Edge` |
| recurrencia, ocurrencia | `Recurrence`, `Occurrence` |
| patrón de recurrencia | `RecurrencePattern` |
| calendario de recurrencia | `RecurrenceCalendar` |
| generador de tareas recurrentes | `RecurringTaskGenerator` |
| frecuencia, intervalo | `Frequency`, `Interval` |
| diaria, semanal, mensual | `Daily`, `Weekly`, `Monthly` (también el valor guardado) |
| próxima ocurrencia, fecha de fin | `NextOccurrence`, `EndDate` |
| día de la serie | `SeriesDay` |
| toca generar, agotado | `IsDue`, `IsExhausted` |
| punto de checklist: texto, hecho, posición | `ChecklistItem`: `Text`, `IsDone`, `Position` |
| progreso de checklist | `ChecklistProgress` |
| reglas (de un agregado) | `Rules` (`DetailRules`, `NestingRules`, `AssigneeRules`) |
| es responsable | `IsAssignee` |
| actualizar detalles | `UpdateDetails` |
| cerraría un ciclo | `WouldCloseCycle` |
| largo máximo | `MaxLength` |
| por defecto | `Default` |
| carga de trabajo | `Workload` |
| retraso | `Delay` |
| evento, anular, anulado | `Event`, `Cancel`, `Cancelled` (`IsCancelled`, `CancelledAtUtc`, `CancelledBy`) |
| motivo de cancelación | `CancellationReason` |
| reactivar (deshacer la anulación) | `Reactivate` |
| enlazar, enlaces (de un evento) | `Link`, `Links` |
| enviar a la papelera (un evento), eventos en la papelera | `MoveToTrash`, `Trashed` (`GetTrashedEventsQuery`) |
| agenda del día, cosa del día | `DailyAgenda` (`DailyAgendaDto`), `AgendaItem` |
| tareas que vencen, tickets del día, proyectos que terminan | `TasksDue`, `TicketsOpened`, `ProjectsEnding` |
| día desplegado, franja (de una hora), día del mes (en la rejilla) | `ExpandedDay`, `HourSlot`, `MonthDay` |
| cajón del evento, momento propuesto | `EventDrawer`, `proposedTime` |
| menú del botón derecho sobre un día, un evento, una hora | `onDayContextMenu`, `onEventContextMenu`, `onHourContextMenu` (salidas: `itemContextMenu`, `hourContextMenu`) |
| aviso (notificación), tipos de aviso | `Notification`, `NotificationTypes` |
| preferencias de aviso, por defecto | `NotificationPreferences`, `CreateDefault` |
| dejar pasar un aviso, quiere recibirlo, en horas de silencio | `ShouldDeliver`, `IsEnabled`, `IsQuietAt` |
| exportación lista (aviso) | `ExportReady` |
| semana, mes | `Week`, `Month` |
| fecha límite, sin fecha límite, fecha de inicio | `DueDate`, `WithoutDueDate`, `StartDate` |
| Gantt: barra, hito, rango, eje, marca del eje | `Bar`, `Milestone`, `Range`, `Axis`, `AxisTick` |
| flecha de dependencia, incumplida | `Arrow`, `IsViolated` |
| bloqueante, bloqueada, bloqueada por, bloquea a | `Blocker`, `IsBlocked`, `BlockedBy`, `Blocks` |
| candidata (a bloquear, a responsable) | `Candidate` (`BlockerCandidates`, `AssigneeCandidates`) |
| fila, celda (de la carga) | `WorkloadRow`, `WorkloadCell` |
| laborable, fin de semana, el lunes de | `IsWorkday`, `IsWeekend`, `MondayOf` |
| tanda (de tarjetas en una columna) | `Batch` (`BATCH_SIZE`) |
| vistas de fábrica | `BUILT_IN_VIEWS` |

### Tickets

| Español | Inglés |
|---|---|
| entrada de tickets | `TicketIntake` |
| clave de entrada | `IntakeKey` |
| en claro (clave) | `PlainText` |
| inicio (de la clave) | `Prefix` → la constante actual `Prefijo` pasa a `KeyPrefix` |
| revocar, revocada | `Revoke`, `RevokedAtUtc` |
| último uso | `LastUsedAtUtc` |
| solicitante (nombre, email, teléfono, empresa) | `Requester` (`RequesterName`, `RequesterEmail`, `RequesterPhone`, `RequesterCompany`) |
| solicitud externa | `ExternalTicketRequest` |
| origen (aplicación / externo) | `Source` (`App` / `External`) |
| clasificación | `Classification` |
| etiquetas (claves) | `Tags` |
| adjunto de ticket | `TicketAttachment` |
| reglas de adjuntos | `AttachmentRules` |
| fichero recibido | `IncomingFile` |
| marcar usada (clave) | `MarkUsed` |
| tamaño (de un fichero) | `Size` |
| lista de etiquetas (derivada) | `TagList` |
| cuerpo HTTP del ticket externo | `ExternalTicketBody` (el contrato; `ExternalTicketRequest` es el del dominio) |
| guardado de adjuntos | `AttachmentStorage` |
| motivo de rechazo | `RejectionReason` |
| errores de la entrada | `IntakeErrors` |

### Documentos

| Español | Inglés |
|---|---|
| plantilla, plantillas predefinidas | `Template`, `BuiltInTemplates` |
| uso de plantilla | `TemplateUsage` |
| anotación (comentario en línea) | `Annotation` |
| texto citado | `QuotedText` |
| resolver / reabrir | `Resolve` / `Reopen` |
| árbol de páginas | `PageTree` |
| versión de una página, conflicto de edición | `Version`, `Conflict` (código `page-version-conflict`) |
| mover página, renombrar | `MovePage`, `Rename` |
| es descendiente | `IsDescendantOf` |
| aviso (bloque), tono | `Callout`, `Tone` |
| tonos de aviso: nota, ojo, peligro, bien | `note`, `warning`, `danger`, `success` (valores guardados) |
| desplegable | `Toggle` (bloque; clase `toggle`) |
| columnas / columna, cuántas | `Columns` / `Column`, `count` |
| bloque de código | `CodeBlock` |
| comandos del editor | `EditorCommands` |
| pedir URL | `PromptUrl` |
| subir fichero | `UploadFile` |
| exportar | `Export` |
| anotación en un documento (entidad), sus fechas | `DocumentAnnotation`, `CreatedAtUtc`, `ResolvedAtUtc` |
| mención en un documento, tipo mencionado, entidad mencionada | `DocumentMention`, `MentionedType`, `MentionedEntityId` |
| tipos mencionables, persona | `MentionableTypes`, `Person` |
| lector de menciones, actualizador de menciones | `MentionReader`, `MentionUpdater` |
| veces (que se usó), último uso | `Count`, `LastUsedAtUtc` |
| casillas (lista marcable) | `Checklist` |
| autor, responde a, editado en | `AuthorId`, `ReplyToId`, `EditedAtUtc` |
| tipos comentables | `CommentableEntityTypes` |
| entidad comentada (en un comentario) | `EntityType` + `EntityId` |
| esquema (índice) del documento, entrada | `DocumentOutline`, `OutlineEntry` |
| marca de comentario (en el editor), texto comentado | `CommentMark` (`setComment`, `unsetComment`), clase `commented` |
| mención (nodo del editor), candidato, buscador | `Mention`, `MentionCandidate`, `MentionSearch` |
| atributos de la mención: tipo, entidad, etiqueta | `type`, `entityId`, `label` (HTML: `data-mention-type`, `data-mention-id`) |
| nombre en pantalla de cada tipo mencionable | `MENTION_TYPE_LABELS` |
| mencionado en | `MentionedIn` |
| clase de URL (imagen, vídeo, adjunto, enlace) | `UrlKind` |
| estado de guardado: quieto, pendiente, guardando | `SaveState`: `idle`, `pending`, `saving` |
| plantilla disponible, destacadas, del equipo | `AvailableTemplate`, `featuredTemplates`, `isCustom` |
| meter dentro / sacar fuera (en el árbol) | `indent` / `outdent` |

### Informes y panel

| Español | Inglés |
|---|---|
| informe, motor de informes | `Report`, `ReportEngine` |
| constructor de informes | `ReportBuilder` |
| definición | `Definition` |
| origen de datos | `DataSource` |
| dimensión, medida, agrupar | `Dimension`, `Measure`, `GroupBy` |
| exportación, contenido de exportación | `Export`, `ExportContent` |
| programación | `Schedule` |
| panel, recuadro, disposición | `Dashboard`, `Widget`, `Layout` |
| gráfica | `Chart` |
| forma de pintar un informe (barras, líneas, tarta, tabla, número) | `Visualization` |
| catálogo de informes, campo disponible, medida disponible | `ReportCatalog`, `AvailableField`, `AvailableMeasure` |
| definición de informe, filtro de informe, tabla de informe | `ReportDefinition`, `ReportFilter`, `ReportTable` |
| escritor de informe (CSV, Excel, PDF) | `IReportWriter`, `CsvWriter`, `ExcelWriter`, `PdfWriter` |
| vista previa | `Preview` |
| estado de exportación: pendiente, generando, lista, fallida | `ExportStatus`: `Pending`, `Generating`, `Ready`, `Failed` |
| solicitada, comenzada, terminada, intentos, tamaño | `RequestedAtUtc`, `StartedAtUtc`, `FinishedAtUtc`, `Attempts`, `SizeBytes` |
| programación de informe, frecuencia: diaria, semanal, mensual | `ReportSchedule`, `ScheduleFrequency`: `Daily`, `Weekly`, `Monthly` |
| destinatario, último día generado, toca ahora | `RecipientId`, `LastGeneratedDay`, `IsDue` |
| panel de inicio, recuadro sugerido, colocar | `StarterDashboard`, `SuggestedWidget`, `Place` |
| generador de exportaciones, planificador de informes, datos del informe | `ExportGenerator`, `ReportScheduler`, `ReportData` |
| consultas del panel, aviso de exportación lista / fallida | `DashboardQueries`, `ExportReadyNotifier` / `ExportFailedNotifier` |
| constructor de informes, gráfica de informe, datos de un recuadro | `ReportBuilder`, `ReportChart`, `WidgetData` |
| agrupación, forma, máximo de grupos; ancho y alto de un recuadro | `GroupBy`, `Visualization`, `MaxGroups`; `Width`, `Height` |

### Campos personalizados y automatizaciones

| Español | Inglés |
|---|---|
| campo personalizado, definición | `CustomField`, `Definition` |
| campo personalizado en un informe (clave) | `custom:{id}` (`ReportCatalog.CustomFieldKey`) |
| apilado por (segunda dimensión de las barras apiladas) | `StackBy` |
| lector de campos personalizados (puerto) | `ICustomFieldReader` |
| tipo de campo | `FieldType` |
| se calcula, calculado | `IsComputed`, `Computed` |
| fórmula, analizador de fórmula | `Formula`, `FormulaParser` |
| detector de ciclos | `CycleDetector` |
| automatización, regla | `Automation`, `Rule` |
| condición, acción, ejecución | `Condition`, `Action`, `Execution` |
| disparador | `Trigger` |
| operador | `Operator` |
| entidad destino, obligatorio, opciones, posición | `TargetEntity`, `IsRequired`, `Options`, `Position` |
| calculadora de campos, evaluador de fórmula, validador de valor | `FieldCalculator`, `FormulaEvaluator`, `ValueValidator` |
| tipos de campo: texto, número, fecha, selección, selección múltiple, usuario | `Text`, `Number`, `Date`, `Select`, `MultiSelect`, `User` |
| motor de automatizaciones, ejecutor de acciones, evaluador de condiciones | `AutomationEngine`, `ActionExecutor`, `ConditionEvaluator` |
| disparo (un evento que llega al motor), vigilante de vencimientos | `AutomationTriggerEvent`, `DueDateWatcher` |
| campos que trae cada disparador, los de un disparador, lo trae | `EventFields.ByTrigger` (en JSON `fieldsByTrigger`), `ForTrigger`, `IsCarriedBy` |
| datos de un disparo | `TriggerData` |
| resultado de una ejecución: aplicada, no cumplió las condiciones, fallida | `ExecutionOutcomes`: `Applied`, `ConditionsNotMet`, `Failed` |

---

## 4. SOLID: qué se aplica y dónde

No es una reescritura. En cada PR se renombra el bloque y, **en el mismo bloque**, se corrigen las
violaciones de esta lista que le tocan. Lo que no está en la lista no se toca por el nombre de un
principio: un cambio sin un fallo o un coste concreto detrás es riesgo sin retorno.

### S — Responsabilidad única

| Dónde | Problema | Qué se hace |
|---|---|---|
| `ApiHost/Services/DataSeederService.cs` (760 líneas) | Siembra los doce módulos en un método | Un sembrador por módulo detrás de `IModuleSeeder`; el servicio sólo los ordena |
| `ApiHost/Program.cs` (661 líneas) | Configuración, CORS, límites, migraciones y rutas en un fichero | Extensiones `AddRateLimiting`, `AddCorsPolicies`, `ApplyMigrationsAsync`… |
| `ApiHost/Reporting/MotorDeInformes.cs` (673 líneas) | Un origen de datos por módulo dentro de la misma clase | Un `IReportDataSource` por origen |
| Ficheros `*Cqrs.cs` con 10–20 tipos | Comandos, handlers, DTO y repositorios juntos | Un tipo por fichero, en carpetas `Commands/`, `Queries/`, `Dtos/` |
| `docs.component.ts` (1265 líneas) | Editor, guardado, árbol, exportación y comentarios | Servicios `DocumentSaveService`, `DocumentExportService`; el componente orquesta |

### O — Abierto/cerrado

| Dónde | Problema | Qué se hace |
|---|---|---|
| `CloudinaryStorageService` | `if` imagen / vídeo / otro | Estrategia por tipo de recurso |
| `EntityPermissionService.EvaluateLevel` | Niveles como cadenas en un `switch` | `PermissionLevel` como enumeración con `Satisfies(required)` |
| Endpoints de archivo y papelera | Tabla de rutas repetida en tres módulos | Extensión común `MapArchiveEndpoints<TCommand>` |

### L — Sustitución de Liskov

Sin violaciones medidas. Se vigila en las estrategias nuevas de la O.

### I — Segregación de interfaces

Sin violaciones medidas: las lecturas de pantalla ya van por interfaces `I…Queries` separadas de
los repositorios (28). Se mantiene así en los tipos nuevos.

### D — Inversión de dependencias

| Dónde | Problema | Qué se hace |
|---|---|---|
| **13 ficheros de endpoints leen los claims a mano** (≈100 veces `FindFirstValue("tenantId")`) | Cada endpoint decide cómo se obtiene el inquilino; ya hubo un fallo por eso (2.5) | Todos usan `IUserContext` |
| **27 usos de `DateTime.UtcNow`** en dominio y aplicación | El tiempo no se puede fijar en pruebas | `TimeProvider` inyectado ✅ (11a y 11b) |

---

## 5. Orden de los PRs

Cada uno: renombrar el bloque de punta a punta (dominio → aplicación → infraestructura con
migración → presentación → frontend que lo consume → pruebas), aplicar sus puntos de la sección 4,
suites completas en verde, catálogo i18n re-extraído al final.

| # | Bloque | Por qué en este orden |
|---|---|---|
| 1 ✅ | **BuildingBlocks + Host** (`IAlcanceDeVista`, `TenantDbContext.ComoInquilino`, `AlmacenamientoEnDisco`, `IUserContext` en todos los endpoints, `TimeProvider`) | Lo usan todos los módulos; renombrarlo después obligaría a tocarlos dos veces |
| 2 ✅ | **Identity** (favoritos, compartición, permisos) | Rutas `/comparticion` y `/me/favoritos`, tabla `Favoritos` |
| 3 ✅ | **Ticketing** (entrada, claves, adjuntos) | Lo más reciente; rutas públicas `/entrada/tickets` |
| 4a ✅ | **WorkItems + Projects** (backend) | Archivo/papelera compartidos. Teams ya estaba en inglés |
| 4b ✅ | **Frontend de tareas y proyectos** | Gantt, carga de trabajo y la ficha: 329 identificadores, diff aparte para poder revisarlo |
| 5a ✅ | **Docs + Comments** (backend) | Plantillas, anotaciones, árbol y menciones; tablas y rutas |
| 5b ✅ | **Frontend de documentos y comentarios** | Editor y extensiones: más de 200 identificadores, diff aparte |
| 5c ✅ | **Valores guardados de los tipos de entidad** («Tarea» → «Task»…) | Viven en tablas de cinco módulos y dentro del HTML de las páginas: cambio propio con su migración de datos |
| 6a ✅ | **Calendar + Notifications + Communication** (backend) | Anular, enlazar y papelera; preferencias de aviso; agenda del día |
| 6b ✅ | **Frontend del calendario** | 155 identificadores, casi todos del calendario: diff aparte |
| 7a ✅ | **Reporting** (módulo: dominio, aplicación, infraestructura, presentación) | 299 identificadores, tablas y rutas |
| 7b ✅ | **Reporting en el Host** (motor, generador de exportaciones, planificador, panel) | 158 identificadores |
| 7c ✅ | **Frontend de informes y paneles** | 135 identificadores y cuatro ficheros |
| 7d ✅ | **El JSON guardado de informes y paneles** (claves de la definición y del recuadro, y valores del catálogo) | Como el 5c: datos guardados, con su migración |
| 8a ✅ | **CustomFields** (módulo, columnas, tipos de campo guardados y el contrato en el frontend) | 236 identificadores; migración con renombrado y datos |
| 8b ✅ | **Automations + Webhook + Tags** (backend, con las reglas guardadas) | 380 identificadores; migración con renombrado y datos |
| 8c ✅ | **Frontend de campos personalizados y automatizaciones** | 130 identificadores |
| 9a ✅ | **Frontend transversal: `core/` y utilidades de `shared/`** (errores, avisos, idioma, tema) | Lo que usa toda la aplicación |
| 9b ✅ | **Componentes de `shared/ui`** (panel de navegación, menú contextual…) | 180 identificadores y seis ficheros |
| 9c ✅ | **Lo que quede en pantallas y e2e** | 124 identificadores; el frontend queda sin código en español |
| 10a ✅ | **Nombres de las pruebas unitarias** (C#) | ~350 pruebas, sus clases, ficheros y variables |
| 10b ✅ | **Nombres de las pruebas de integración** (C#) | ~360 pruebas, sus clases, ficheros y variables |
| 10c ✅ | **Títulos de las pruebas del frontend y de las e2e** | 345 títulos y 9 ficheros e2e |
| Final ✅ | **Pasada final** sobre lo que quedaba en producción | Unos 20 nombres; destapó un contrato roto |
| 11a ✅ | **`TimeProvider` fuera del dominio** (aplicación, infraestructura, Host) y la hora de los eventos | 22 usos; los eventos guardaban mal su hora |
| 11b ✅ | **El reloj en las entidades de dominio** (reciben `nowUtc`) | 63 miembros y todos sus llamadores; una prueba impide que vuelva |

### Migraciones de renombrado

- Siempre `RenameTable` / `RenameColumn` / `RenameIndex`, **nunca** borrar y crear: los datos se
  quedan. Se escriben a mano si EF propone `DropTable` + `CreateTable`.
- Cada migración se prueba contra la base de desarrollo con datos antes de subirla.

### Compatibilidad hacia fuera

- La API cambia de rutas y de campos. No hay integradores externos todavía (la entrada de tickets
  no está desplegada), así que **no se mantienen alias** de las rutas viejas.
- La entrada de tickets ya cambió de ruta (bloque 3) sin dejar alias, porque nadie la había
  integrado todavía. Quien la integre desde ahora usa `/api/v1/ticket-intake`, y esa ruta ya no se
  cambia sin alias.

---

## 6. Cómo se hace cada bloque (aprendido en el bloque 1)

**Renombrar con Roslyn, no con buscar y reemplazar.** Hay una herramienta que abre la solución y usa
`Renamer.RenameSymbolAsync`, como el IDE: cambia la declaración y todas sus referencias, y no toca
textos ni comentarios. Se le pasa un mapa `fichero → nombre viejo → nombre nuevo`.

**El renombrado se propaga, y hay que medirlo.** Renombrar un método de una interfaz renombra
también el de cualquier clase que lo implemente, aunque venga de otra interfaz de otro módulo. En el
bloque 1 eso cambió una propiedad de una entidad de Docs, que es una columna: la aplicación
compilaba y las menciones daban 500. Después de cada renombrado:

1. `dotnet ef migrations has-pending-model-changes` en **todos** los contextos. Si alguno tiene
   cambios, es una columna renombrada sin migración.
2. Comparar las propiedades públicas de los tipos de `main` y de la rama (lo que sale en el JSON).
   Cada campo renombrado se busca en el frontend por su nombre viejo.
3. Las suites completas.

**Cada nombre se renombra en el bloque del módulo dueño, en todo el repositorio a la vez.** Muchos
ficheros del Host pertenecen a otro módulo (las exportaciones a Reporting, los avisos de
automatización a Automations, la agenda a Calendar) y van con él.

**Los valores guardados no son nombres.** Renombrar `EntityTypes.Task` no cambia su valor: está
escrito dentro del HTML de los documentos y en las tablas de favoritos, comentarios y menciones, y
cambiarlo exige migrar ese contenido. Por eso fue un bloque aparte, el 5c.

### Hecho en el bloque 1

- BuildingBlocks y Host genérico en inglés; columnas `ArchivedAtUtc` y `DeletedAtUtc`.
- `IUserContext` en todos los endpoints (≈130 lecturas de claims a mano).
- `Program.cs` dividido en `Startup/`; el sembrador, en un `IModuleSeeder` por módulo.
- `TimeProvider` registrado y usado en el outbox; los usos en entidades de dominio van con su módulo.
- Borrado: el segundo sistema de webhooks de `BuildingBlocks.Infrastructure/Webhooks`, que nadie
  registraba y enviaba a la URL literal `"URL_DESTINO"`, y `DbSeeder.cs`, comentado entero.

### Hecho en el bloque 2

- Favoritos, compartición y permisos en inglés; tabla `Favoritos` → `Favorites` con migración de
  renombrado escrita a mano, porque EF proponía borrarla y crearla.
- Rutas `/comparticion` → `/sharing` y `/users/me/favoritos` → `/me/favorites`; campos `marcado` →
  `isFavorite` y `nivel` → `level`.
- Un solo vocabulario de tipos de entidad y un solo traductor a permisos.

### Hecho en el bloque 3

- Ticketing entero: dominio, aplicación, infraestructura, endpoints, frontend y pruebas.
  `ClaveDeEntrada` → `IntakeKey`, `AdjuntoDeTicket` → `TicketAttachment`, `SolicitudExterna` →
  `ExternalTicketRequest`, `Solicitante*` → `Requester*`, `Origen` → `Source`.
- Rutas: `/entrada/tickets` → `/ticket-intake`, `/tickets/claves-de-entrada` →
  `/tickets/intake-keys`, `/tickets/{id}/adjuntos` → `/tickets/{id}/attachments`, y
  `archivar`/`desarchivar`/`restaurar` → `archive`/`unarchive`/`restore`.
- Tablas `ClavesDeEntrada` → `IntakeKeys` y `AdjuntosDeTicket` → `TicketAttachments`, con sus
  columnas y sus índices. **La migración se escribió a mano**: EF proponía `DropTable` +
  `CreateTable` para las dos y `DropColumn` para `Origen`, que habría borrado 1 clave, 2 adjuntos y
  el origen de 232 tickets de la base de desarrollo.
- **Un valor guardado también cambió**: `Origen` valía «Aplicacion»/«Externo» y `Source` vale
  «App»/«External». Va con un `UPDATE` en la propia migración; sin él, un ticket externo dejaría de
  reconocerse como tal y la ficha no enseñaría al solicitante. Ver la nota de «los valores
  guardados no son nombres» de más arriba: aquí sí se podía migrar, porque el valor sólo vive en
  esa columna.
- `EntradaDeTicketsCqrs.cs` (21 tipos en un fichero) dividido en `Intake/`, un tipo por fichero;
  `ArchivoYPapeleraCqrs.cs`, en `Archiving/`.
- Dos funciones del vocabulario del frontend pasaron a exponerse tal cual en los componentes: un
  método con el mismo nombre que la función importada (`statusBadge`) se llamaba a sí mismo.
- **Pendiente y a propósito: el reloj.** Las entidades de Ticketing siguen llamando a
  `DateTime.UtcNow` (`Ticket.Create`, `Archive`, `MoveToTrash`) y los handlers de la entrada se lo
  pasan a mano. El bloque 2 dejó igual `Favorite.Mark`. Convertirlo módulo a módulo deja el
  repositorio con dos formas de dar la hora a la vez, que es justo lo que el estándar quiere
  evitar, así que va en **un cambio propio para todos los módulos** —con `TimeProvider` inyectado
  y las entidades recibiendo `nowUtc`— después del bloque 8. Anotado también en el bloque 10.
### Hecho en el bloque 4a (backend de tareas y proyectos)

- Recurrencia entera en inglés: `PatronDeRecurrencia` → `RecurrencePattern`,
  `CalendarioDeRecurrencia` → `RecurrenceCalendar`, `GeneradorDeTareasRecurrentes` →
  `RecurringTaskGenerator`, y el detector de ciclos `DetectorDeCiclos` → `CycleDetector` con su
  `Arista` → `Edge`.
- Checklist: `Texto`/`Hecho`/`Posicion` → `Text`/`IsDone`/`Position`, columnas incluidas.
- Rutas `archivar`/`desarchivar`/`restaurar` → `archive`/`unarchive`/`restore` en tareas y
  proyectos, y `CambiarArchivoDeTareaCommand` → `ChangeTaskArchiveStateCommand`.
- **La migración volvió a necesitar reescritura, y esta vez por un cruce.** EF emparejó
  `Recurrence_Intervalo → Recurrence_SeriesDay` y `Recurrence_DiaDeLaSerie → Recurrence_Interval`:
  las dos columnas son `int`, así que las cruzó. Aplicada tal cual, una tarea que se repite cada 2
  meses el día 31 habría pasado a repetirse cada 31 meses el día 2. Se comprobó poniendo una serie
  con intervalo 2 y día 31 en la base de desarrollo antes de migrar, y leyéndola después.
  **Lección: en una migración de renombrado hay que leer cada pareja, no sólo comprobar que no hay
  `DropColumn`.**
- Los valores guardados de la frecuencia también cambiaron («Diaria» → «Daily»), con su `UPDATE`
  en la migración: sin él el generador no reconocería las series existentes y dejaría de crear sus
  tareas.
- Del frontend, en este bloque va sólo el contrato: los campos de la recurrencia y de la
  checklist y las claves de frecuencia. **Dos fallos que compilaban**: el PATCH de la checklist
  seguía mandando `hecho` (el servidor lo habría ignorado sin error) y el estado local escribía un
  campo que ya no existía, así que marcar un punto habría dejado de pintarse.

- Lo que sigue en español dentro de estas pantallas es de otros bloques: la barra de vistas
  (`BarraDeVistasComponent`, `VistaIntegrada` y sus campos `clave`/`etiqueta`/`icono`),
  `mensajeDeError`, `urlDeFichero`, los comentarios y las menciones. Van con el bloque 9.

### Hecho en el bloque 4b (frontend de tareas y proyectos)

- Gantt (`gantt.ts` y su componente), carga de trabajo (`carga*` → `workload*`, selector
  `app-carga` → `app-workload`), la ficha, el listado y el tablero, y los vocabularios
  (`vocabulario-de-tareas.ts` → `task-vocabulary.ts`, `vocabulario-de-proyectos.ts` →
  `project-vocabulary.ts`). Las pruebas unitarias de Gantt y carga van con sus nombres de
  variables; los textos de `it(...)` se quedan para el bloque 10.
- Se hizo con `tools/scripts/rename-frontend.py`, que no existía. **Tuvo tres fallos, y dos no los
  veía el compilador:**
  - Trataba los atributos planos (`subtitle="..."`, `placeholder`, `aria-label`, el `message` de un
    estado vacío) como expresiones y **tradujo 18 textos de la interfaz**: «Crea una nueva task en
    tu project», «Sin tasks». Tampoco respetaba las cadenas dentro de un enlace
    (`[subtitle]="'Detalles del proyecto'"`). Compilaba y las pruebas pasaban.
  - Saltaba las cabeceras `@if (x > 0)` y los enlaces `[style.width.%]`: la carga leía
    `celda.horas` en dos sitios y `celda.hours` en el tercero.
  - Por trabajar por tokens, renombró campos de tipos compartidos que son del bloque 9
    (`VistaIntegrada.clave`, `CellEdit.valor`, `OpcionesDeLlamada.sinAviso`). Éste sí lo vio el build.
  Los tres están corregidos en el script, y sus límites, en `tools/README.md`. **Lección: en el
  frontend hay que comparar con `main` los atributos y las cadenas de las plantillas**, porque
  un texto de la interfaz cambiado no lo detecta ni el build ni las pruebas.
- Los inputs y outputs de Gantt y carga (`[tareas]`, `[dependencias]`, `(abrir)`) cambiaron a
  mano en `tasks.component.html`: el script sólo toca valores, no nombres de atributo.
- **Se queda en español a propósito: el valor `'carga'`** del modo de vista. Se guarda en el
  `stateJson` de las vistas guardadas (`viewType`), así que cambiarlo exige migrar esas filas; va
  con el bloque 9, junto con la barra de vistas.

### Hecho en el bloque 5a (backend de Docs y Comments)

- Docs: `AnotacionEnDocumento` → `DocumentAnnotation`, `MencionEnDocumento` → `DocumentMention`,
  `UsoDePlantilla` → `TemplateUsage`, `PlantillasPredefinidas` → `BuiltInTemplates`,
  `LectorDeMenciones` → `MentionReader`, y los comandos (`MoverPagina` → `MovePage`,
  `RenombrarDocumento` → `RenameDocument`, `CrearAnotacion` → `CreateAnnotation`…). Carpetas y
  espacios de nombres `Menciones`/`Anotaciones`/`Plantillas` → `Mentions`/`Annotations`/`Templates`.
- Comments: `Texto`/`AutorId`/`CreadoUtc`/`EditadoUtc`/`RespondeAId`/`EntidadDestino` →
  `Text`/`AuthorId`/`CreatedAtUtc`/`EditedAtUtc`/`ReplyToId`/`EntityType`, y `Reglas` → `Rules`.
- Un tipo por fichero en `CommentsCqrs.cs`, `CommentsInfrastructure.cs`, `AnotacionesCqrs.cs`,
  `MencionesCqrs.cs` y los ficheros de menciones y plantillas.
- Rutas: `/docs/plantillas/usos` → `/docs/templates/usage`, `/pages/{id}/mover` → `/move`,
  `/anotaciones` → `/annotations` (con `/resolver` → `/resolve`), `/docs/menciones` →
  `/docs/mentions`, y en Comments `{entidad}` → `{entityType}`.
- Tablas `AnotacionesEnDocumentos`, `MencionesEnDocumentos` y `UsosDePlantilla` →
  `DocumentAnnotations`, `DocumentMentions` y `TemplateUsages`, con columnas e índices, y las
  seis columnas de `Comments`. **La migración de Docs se reescribió a mano**: EF volvía a proponer
  `DropTable` + `CreateTable` para las tres tablas, que habría borrado menciones, anclajes de
  comentarios y contadores. Se comprobó contra la base de desarrollo con una anotación resuelta y
  una respuesta editada sembradas antes de migrar: cada valor quedó en su columna.
- **Un fallo que compilaba:** Roslyn renombró el parámetro de las lambdas de los endpoints
  (`entidad` → `entityType`, `tipo` → `type`) pero no la plantilla de la ruta (`{entidad}`,
  `{tipo}`), que es una cadena. La API arrancaba y los comentarios y las menciones habrían dado
  400. **Lección: tras renombrar un parámetro de un endpoint, revisar su plantilla de ruta.**
- **Un vocabulario duplicado:** `CommentableEntityTypes` repetía «Tarea», «Ticket» y «Proyecto»
  a mano; ahora sale de `EntityTypes`.
- **Un defecto de producto:** mover una página a otro padre no renumeraba el grupo de origen,
  aunque un comentario del manejador decía que sí. Quedaban huecos en el orden y el siguiente
  «ponla en la posición 1» caía donde no se veía. Arreglado, con su prueba de integración.
- Del frontend va sólo el contrato: los campos de comentarios, anotaciones y usos de plantilla,
  el `language` de crear desde plantilla, y las rutas. Los identificadores, en el 5b.
- **Se quedan a propósito para el 5c** los valores guardados: «Tarea», «Proyecto», «Documento»,
  «Persona» y «Anotacion» en `DocumentMentions.MentionedType`, `Comments.EntityType`, favoritos,
  compartición y campos personalizados, y los atributos del HTML de las páginas
  (`data-mencion-tipo`, `data-tipo="aviso"`, `data-tono`), que obligan a reescribir contenido.

### Hecho en el bloque 5b (frontend de documentos y comentarios)

- Documentos, árbol de páginas, anotaciones, plantillas, extensiones del editor, comentarios y
  «mencionado en»: 372 identificadores, 20 ficheros y 9 selectores (`app-arbol-de-paginas` →
  `app-page-tree`, `app-comentarios` → `app-comments`, `app-mencionado-en` → `app-mentioned-in`…).
  También los valores internos que no se guardan: el estado de guardado, el panel lateral, la
  clase de URL y las claves de los comandos del menú `/`. Los alias de búsqueda de esos comandos
  siguen en español: es lo que teclea el usuario.
- **Dividido `docs.component.ts`** (punto S de la sección 4): el guardado automático pasa a
  `DocumentSaveService` y la exportación a `DocumentExportService`, los dos registrados en el
  componente. Fuera también ~90 líneas muertas de la barra lateral que Documentos tenía antes del
  panel compartido (`deletePage(event, …)`, `togglePin`, `togglePrivate`, `setSidebarTab`…). El
  guardado tiene ahora pruebas propias: el «pendiente» inmediato, el reintento de lo que falló y
  el título vacío que no se manda.
- **Se quedan para el 5c**, con el contenido guardado: las claves de atributo de los nodos
  (`tipo`, `entidadId`, `etiqueta`, `tono`, `anotacionId`, `cantidad`), que se declaran como
  identificador pero se leen como cadena (`attributes['tono']`) —renombrar sólo lo primero habría
  guardado las páginas sin tono y sin identificador, sin ningún error—, y sus valores y los `name`
  de los nodos.
- **El script de renombrado tuvo cinco huecos más**, corregidos: no entraba en las plantillas en
  línea de los componentes, ni en `@else if`, ni en las expresiones ICU (`{palabras(), plural…}`),
  ni en las variables `let-`; y dentro de `${…}` cambiaba también las cadenas, lo que convirtió el
  nombre del fichero exportado, «documento.pdf», en «document.pdf».
- **Dos cosas que no ve el compilador**: una salida (`output`) renombrada en el hijo y no en el
  padre no da error —Angular la toma por un evento del DOM y simplemente nunca llega—, así que los
  nombres de entradas y salidas se cambiaron a mano en cada padre; y una salida traducida a
  `close` o `cancel` choca con eventos nativos, así que siguen la convención `closed`/`cancelled`.

### Hecho en el bloque 5c (valores guardados)

- **Tipos de entidad:** `EntityTypes` pasa de «Tarea», «Proyecto», «Documento» a «Task», «Project»,
  «Document» («Ticket» ya lo era), y con él `MentionableTypes.Person` («Persona» → «Person») y
  `CommentableEntityTypes.Annotation` («Anotacion» → «Annotation»). `TipoDeEntidad` de campos
  personalizados deja de escribirlos a mano y los toma de `EntityTypes`. Como el vocabulario de
  permisos ya estaba en inglés, `PermissionTypes.FromEntityType` queda como la identidad (se
  mantiene como único punto de paso). La agenda del día devuelve también «Event», «Task»,
  «Ticket» y «Project».
- **Cuatro migraciones de datos** `StoredValuesToEnglish` (Identity, Comments, Docs y
  CustomFields), sin cambio de esquema: `Favorites.EntityType`, `Comments.EntityType`,
  `DocumentMentions.MentionedType` y `CustomFieldDefinitions.EntidadDestino` (la columna se
  renombra en el bloque 8).
- **El HTML de las páginas** se reescribe con `REGEXP_REPLACE` **sólo dentro de las etiquetas**
  (`(<[^>]*)atributo` → `$1nuevo`), así que el texto que alguien haya escrito tal cual en una página
  no se toca: `data-mencion-tipo`/`-id` → `data-mention-type`/`-id` (con su valor),
  `data-tipo="aviso"` → `data-type="callout"`, `data-tono` → `data-tone` con los tonos
  `nota`/`ojo`/`peligro`/`bien` → `note`/`warning`/`danger`/`success`,
  `data-tipo="columnas"`/`"columna"` → `data-type="columns"`/`"column"`, `data-cantidad` →
  `data-count`, `data-anotacion` → `data-annotation`, y las clases `aviso`, `columnas`, `columna`,
  `comentado`, `desplegable` y `mencion` → `callout`, `columns`, `column`, `commented`, `toggle` y
  `mention`. En el editor, los nombres de los nodos y las claves de sus atributos pasan igual
  (`tipo`/`entidadId`/`etiqueta` → `type`/`entityId`/`label`, `tono` → `tone`, `cantidad` →
  `count`, `anotacionId` → `annotationId`), y las plantillas predefinidas del servidor escriben ya
  los nombres nuevos.
- **Comprobado contra la base de desarrollo** con una página sembrada que llevaba cada caso (los
  cinco tipos de mención, los cuatro tonos, tres columnas, un desplegable, un comentario y el texto
  `data-tono="bien"` escrito en un párrafo): cada valor quedó en su sitio y el párrafo intacto. La
  bajada deja las páginas byte a byte como estaban (mismo MD5). **Un fallo propio que salió así:**
  la bajada iba primero en orden inverso, y el genérico `data-tone="` → `data-tono="` se habría
  adelantado a los tonos concretos, dejando `data-tono="success"`. Va en el mismo orden que la
  subida.
- **Dos pruebas nuevas que fijan el contrato con los datos:** `stored-markup.spec.ts` abre en el
  editor el HTML **tal como lo deja la migración** y comprueba que reconoce cada bloque y lo vuelve
  a escribir igual; `BuiltInTemplatesTests` comprueba que las plantillas del servidor sólo
  usan tonos que el editor conoce.
- **Un texto de la interfaz que se habría colado:** el cajón de eventos del calendario enseñaba el
  tipo del enlace tal cual (`{{ e.tipo }} ·`), así que habría pasado de «Tarea ·» a «Task ·». Ahora
  usa `MENTION_TYPE_LABELS`, con el nombre traducible de cada tipo.
- **Sin alias:** no se sigue leyendo el formato viejo. La migración deja la base sin él, y una
  pestaña abierta desde antes del despliegue que guarde después escribiría el formato viejo; se
  acepta, igual que en el resto de cambios de contrato de este plan.

### Hecho en el bloque 6a (backend de Calendar, Notifications y Communication)

- **Un choque de nombres que había que deshacer primero.** El glosario dice «anular» → `Cancel`,
  pero `CancelEventCommand` y `CalendarCancelledEvent` ya existían y **mandaban a la papelera**.
  En una primera pasada pasaron a `MoveEventToTrashCommand` y `CalendarEventTrashedEvent`; en la
  segunda, `AnularEventoCommand` → `CancelEventCommand`, `ReactivarEventoCommand` →
  `ReactivateEventCommand`, `EnlazarEventoCommand` → `LinkEventCommand`, `EventoCanceladoEvent` →
  `CalendarEventCancelledEvent` y `GetEventosEnPapeleraQuery` → `GetTrashedEventsQuery`.
- **Un aviso de webhook que decía lo contrario.** La papelera publicaba `calendar.event.cancelled`
  y la anulación `calendar.event.anulado`, que ni estaba en `WebhookEventNames`. Ahora la anulación
  es `calendar.event.cancelled`, la papelera `calendar.event.trashed` y el enlace
  `calendar.event.linked`, los tres en el catálogo. No hay suscriptores de eventos de calendario
  (ver §5, compatibilidad).
- Entidad: `CanceladoEnUtc`/`CanceladoPor`/`MotivoDeCancelacion`/`EstaCancelado` →
  `CancelledAtUtc`/`CancelledBy`/`CancellationReason`/`IsCancelled`, y `Cancelar`/`Reactivar`/
  `Enlazar` → `Cancel`/`Reactivate`/`Link`. Columnas `cancelled_at_utc`, `cancelled_by` y
  `cancellation_reason` (la tabla sigue en snake_case entera).
- Rutas: `/anular`, `/reactivar`, `/enlaces`, `/papelera`, `/restaurar` → `/cancel`,
  `/reactivate`, `/links`, `/trash`, `/restore`; el cuerpo de anular manda `reason`.
- Notifications: `PreferenciasDeNotificacion` → `NotificationPreferences`, `TiposDeAviso` →
  `NotificationTypes`, el repositorio, la consulta, el comando y el DTO; `DejaPasar`/
  `QuiereRecibir`/`EnSilencio` → `ShouldDeliver`/`IsEnabled`/`IsQuietAt`. La columna
  `ExportacionLista` → `ExportReady`, que ya era el campo de la API. `PreferenciasCqrs.cs` y la
  entidad, divididos en un tipo por fichero.
- Host: la agenda del día (`AgendaDelDia`, `AgendaDeUnDia`, `CosaDelDia`) → `DailyAgenda`,
  `DailyAgendaDto`, `AgendaItem`, con sus campos JSON (`tasksDue`, `ticketsOpened`,
  `projectsEnding`, `time`, `endTime`, `isCancelled`…) y la ruta `/agenda/{day}`.
- Las migraciones de Calendar y Notifications las propuso bien EF (`RenameColumn`, parejas de tipos
  distintos) y se comprobaron contra la base de desarrollo con un evento anulado con motivo y una
  preferencia apagada sembrados antes de migrar.
- Antes de renombrar tipos de evento de dominio se comprobó que el outbox no tuviera mensajes
  pendientes: un mensaje sin procesar con el nombre viejo no se podría leer.
- **La herramienta de Roslyn renombra todas las declaraciones del nombre en el fichero, no la
  primera.** Dos parámetros `PorQuien` en dos registros del mismo fichero no pueden recibir nombres
  distintos en la misma pasada: se unificaron en `UserId`.
- Del frontend va sólo el contrato (campos de la agenda y del evento, rutas y `reason`). Los
  identificadores, en el 6b.

### Hecho en el bloque 6b (frontend del calendario)

- 155 identificadores en 8 ficheros; `CalendarioService` → `CalendarService`,
  `DiaDesplegadoComponent` → `ExpandedDayComponent` (`app-expanded-day`), `EventoDrawerComponent`
  → `EventDrawerComponent` (`app-event-drawer`), `EventoDelCalendario` → `CalendarEvent`,
  `CosaDelDia` → `AgendaItem`, `AgendaDeUnDia` → `DailyAgenda`, con sus ficheros.
- **Dos nombres que significaban dos cosas.** `evento` era a la vez un evento del calendario y el
  `MouseEvent` de los menús (`{ evento: MouseEvent; … }`): los segundos se separaron a mano como
  `mouseEvent` antes del mapa por tokens, que los habría llamado `calendarEvent`. Y `menuEnEvento`
  y `menuEnHora` eran salidas del hijo y métodos del padre; como una salida no puede empezar por
  `on`, el hijo emite `itemContextMenu`/`hourContextMenu` y el padre los atiende con
  `onItemContextMenu`/`onHourContextMenu`.
- Las entradas y salidas se cambiaron a mano en el padre, y se comprobó con un script que cada
  `(salida)` que escucha existe en el hijo (una que no existe no da error).
- Las claves de las opciones del menú, que sólo se comparan en el componente, también
  (`'anular'` → `'cancel'`, `'papelera-dia'` → `'trash-day'`…).
- **Se queda para el bloque 9** lo del menú contextual compartido: `OpcionDelMenu` y sus campos
  (`clave`, `etiqueta`, `icono`, `separadorAntes`, `destructiva`), sus entradas y salidas y
  `abrirEn`.
- Textos: comparadas con `main` las cadenas y los atributos planos de cada fichero; ninguno cambió.

### Hecho en el bloque 7a (módulo Reporting)

- 299 identificadores del módulo con un **mapa generado**: un diccionario único español → inglés
  cruzado con los nombres de cada fichero, menos los protegidos. Lo que el detector de español no
  ve (`ADto`, `ASerializar`, `Reencolar`, `TamanoBytes`, `PanelDto`) se buscó a ojo en las
  declaraciones y se hizo en una segunda pasada.
- Tipos: `CatalogoDeInformes` → `ReportCatalog`, `DefinicionDeInforme` → `ReportDefinition`,
  `Exportacion` → `Export`, `ProgramacionDeInforme` → `ReportSchedule`, `DisposicionDelPanel` →
  `DashboardLayout`, `PanelDeInicio` → `StarterDashboard`, los escritores y los repositorios.
  Espacios de nombres `Definicion`/`Definiciones`/`Exportaciones`/`Paneles`/`Programaciones` →
  `Definitions`/`Exports`/`Dashboards`/`Schedules`, y un tipo por fichero en los `*Cqrs.cs`.
- Tablas `Exportaciones`, `ContenidosDeExportacion` y `Programaciones` → `Exports`,
  `ExportContents` y `ReportSchedules`, con sus columnas e índices, y `Reports.DefinicionJson` →
  `DefinitionJson`. **La migración se reescribió a mano**: EF proponía borrar y crear las tres
  tablas. Probada contra la base de desarrollo con una exportación, su contenido y una programación
  sembrados antes, con un valor distinto en cada columna.
- Rutas: `/exportaciones` → `/exports`, `/programaciones` → `/schedules`, `/catalogo`,
  `/vista-previa`, `/definicion`, `/exportar`, `/descargar`, `/mio`, `/datos`, `/disposicion` →
  `/catalog`, `/preview`, `/definition`, `/export`, `/download`, `/mine`, `/data`, `/layout`.
- **Valores que viajan en la API**, no en la base: los estados de exportación (`Pendiente`… →
  `Pending`…), las frecuencias (`Semanal` → `Weekly`) y los tipos de campo del catálogo (`Fecha` →
  `Date`). En la base son números o no se guardan.
- **Se queda para la 7d** lo que se serializa en `DefinitionJson` y `WidgetsJson`: las propiedades
  de `ReportDefinition` (`Origen`, `Agrupacion`, `Medida`, `Forma`, `Filtros`, `Granularidad`,
  `MaximoDeGrupos`), de `ReportFilter` (`Campo`, `Operador`, `Valor`) y de `Widget` (`Ancho`,
  `Alto`, `Forma`, `Titulo`), y los valores del catálogo (`"Tareas"`, `"conteo"`, `"barras"`…).
  Renombrar los tipos no rompe nada —su nombre no viaja en el JSON—, pero sus propiedades sí.
- Del frontend va sólo el contrato: catálogo, vista previa, exportaciones y datos del panel.
- **Dos choques de variables locales** que el diccionario provocó (`mio`/`mios` → `mine`,
  `nuevo`/`creados` → `created`) los señaló el compilador y se resolvieron a mano.

### Hecho en el bloque 7b (Reporting en el Host)

- 158 identificadores en los seis ficheros de `ApiHost/Reporting`, con el mismo mapa generado que en
  la 7a: `MotorDeInformes` → `ReportEngine`, `DatosDelInforme` → `ReportData`,
  `GeneradorDeExportaciones` → `ExportGenerator`, `PlanificadorDeInformes` → `ReportScheduler`,
  `ConsultasDelPanel` → `DashboardQueries` y los avisos de exportación (`ExportReadyNotifier`,
  `ExportFailedNotifier`), con sus ficheros; un tipo por fichero (`RecipientEmails` y los avisos,
  separados).
- **Sin cambios de contrato ni de base de datos**: es código interno del Host. El diff de contratos
  contra `main` sale vacío.
- Se quedan en español, a propósito, los textos de las cabeceras de columna de los informes
  («Estado», «Prioridad», «Horas estimadas»…), que son lo que lee quien abre el fichero, y las
  referencias a las propiedades de `ReportDefinition` y `ReportFilter` que se serializan (7d).

### Hecho en el bloque 7c (frontend de informes y paneles)

- 135 identificadores con `rename-frontend.py` en el constructor, el servicio de exportaciones, la
  pantalla de informes, el panel y la gráfica: `ConstructorDeInformesComponent` →
  `ReportBuilderComponent` (`app-report-builder`), `ExportacionesService` → `ExportsService`,
  `GraficaDeInformeComponent` → `ReportChartComponent` (`app-report-chart`), `DatosDeWidget` →
  `WidgetData`, `Exportacion` → `Export`, `EstadoDeExportacion` → `ExportStatus`. Los ficheros
  pasan a `report-builder.component.ts`, `exports.service.ts`, `report-chart.component.ts` y
  `echarts-modules.ts`.
- Entradas y salidas renombradas a mano en las plantillas padre: `[reportTitle]`, `(closed)`,
  `(saved)`, `[data]`.
- **Se quedan en español, a propósito, las propiedades que viajan a la API y se guardan en JSON**:
  `origen`, `agrupacion`, `medida`, `forma`, `filtros`, `granularidad`, `maximoDeGrupos` de la
  definición; `campo`, `operador`, `valor` del filtro; `forma` de los datos del recuadro y
  `ancho`/`alto` de la colocación; y los valores del catálogo (`'barras'`, `'mes'`, `'conteo'`,
  `'es'`…). Comparten nombre con miembros del componente, así que esos miembros se renombraron a
  mano antes de pasar la herramienta (`dataSource`, `groupBy`, `measure`, `visualization`,
  `granularity`, `filters`), para que el mapa no tocara las propiedades. Van en la 7d.
- Quedan para el bloque 9 las utilidades compartidas que usan estos ficheros: `mensajeDeError`,
  `descargarFichero` y la opción `sinAviso` de `ApiService`.
- Sin cambios de contrato: los textos y los identificadores del catálogo i18n son los mismos que
  en `main`.

### Hecho en el bloque 7d (el JSON guardado de informes y paneles)

- **Claves del JSON**, renombradas con Roslyn en los registros que se serializan:
  `ReportDefinition` (`dataSource`, `groupBy`, `measure`, `visualization`, `filters`, `granularity`,
  `maxGroups`), `ReportFilter` (`field`, `operator`, `value`) y `Widget` (`width`, `height`,
  `visualization`, `title`); también `WidgetDataDto` y la petición de añadir un recuadro.
- **Claves del catálogo**, en `snake_case` como ya lo eran las medidas: orígenes `Tasks`,
  `Tickets`, `Projects`; campos `status`, `priority`, `assignee`, `project`, `due_date`,
  `created_at`, `estimated_hours`, `agent`, `resolved_at`, `owner`, `start_date`; medidas `count`,
  `sum_estimated_hours`, `avg_estimated_hours`, `avg_days_to_resolve`; granularidades `day`,
  `week`, `month`, `year`; formas `table`, `bar`, `stacked_bar`, `line`, `pie`; operadores `is`,
  `is_not`, `contains`, `greater_than`, `less_than`, `empty`, `not_empty`. Los nombres que ve el
  usuario («Estado», «Barras»…) siguen en español.
- **Migración `StoredJsonToEnglish`** sobre `Reports.DefinitionJson` y `Dashboards.WidgetsJson`:
  primero las claves y después los valores, y **cada valor sólo detrás de su clave**
  (`"groupBy":"estado"`), así que el texto libre de un filtro no cambia aunque coincida con una
  clave del catálogo; tampoco se toca una clave con la comilla escapada, que es texto. Probada en
  una copia de la base de desarrollo: ida, vuelta idéntica a la copia de seguridad, y una fila con
  filtros, mayúsculas distintas y comillas escapadas.
- **Lo que las pruebas cazaron:** el motor reconocía las medias porque su clave empezaba por
  `media`; con las claves nuevas una media sin datos salía «0» en vez de «—». Ahora mira el
  prefijo `avg_`.

### Hecho en el bloque 8a (CustomFields)

- 236 identificadores con Roslyn y un mapa generado: `AnalizadorDeFormula` → `FormulaParser`,
  `EvaluadorDeFormula` → `FormulaEvaluator`, `CalculadoraDeCampos` → `FieldCalculator`,
  `DetectorDeCiclosDeFormula` → `FormulaCycleDetector`, `ValidadorDeValor` → `ValueValidator`,
  `TipoDeCampo` → `FieldType`, `TipoDeEntidad` → `TargetEntityTypes`, `ValidarFormula` →
  `FormulaValidator`; el espacio de nombres `Servicios` → `Services` y sus ficheros.
- **Columnas e índices** renombrados (`Nombre`, `Tipo`, `EntidadDestino`, `Obligatorio`, `Opciones`,
  `Posicion`, `Valor` → `Name`, `Type`, `TargetEntity`, `IsRequired`, `Options`, `Position`,
  `Value`), y **los tipos guardados** en la misma migración (`Texto` → `Text`, `Numero` → `Number`,
  `SeleccionMultiple` → `MultiSelect`…; `Formula` no cambia). Probada ida y vuelta.
- **Contrato**: el JSON de definiciones y valores sale en inglés, y la consulta pasa de
  `?entidad=` a `?entity=`. El frontend se ajustó en el mismo cambio —interfaces, plantillas y
  pruebas—; sus demás nombres van en la 8c.
- **Lo que cazaron las pruebas:** Roslyn renombró el parámetro `entidad` de un endpoint pero no
  la plantilla de la ruta (`/values/{entidad}/…`), que es una cadena. La ruta dejó de enlazar y el
  diff de contratos no lo vio. Queda en la skill como comprobación aparte.
- Los nombres de las funciones de las fórmulas (`SI`, `REDONDEAR`…) siguen en español: los escribe
  el usuario.

### Hecho en el bloque 8b (Automations, Webhook y Tags)

- 380 identificadores con Roslyn: `MotorDeAutomatizaciones` → `AutomationEngine`,
  `EvaluadorDeCondiciones` → `ConditionEvaluator`, `EjecucionDeAutomatizacion` →
  `AutomationExecution`, el vocabulario (`TriggerTypes`, `EventFields`, `ConditionOperators`,
  `ActionTypes`) y, en el Host, `PuenteDeAutomatizaciones` → `AutomationsBridge`,
  `VigilanteDeVencimientos` → `DueDateWatcher`, `AvisoDeAutomatizacion` → `AutomationNotifier`.
  Webhook y Tags sólo tenían un nombre suelto.
- **Rutas:** `/automations/vocabulario` → `/vocabulary`, `/{id}/ejecuciones` → `/executions`, y la
  consulta `?cuantas=` → `?count=`. Revisadas a mano (la lección de la 8a).
- **Migración `RenameAutomationsToEnglish`:** columnas e índices de las cuatro tablas, y el
  vocabulario guardado (`TareaCreada` → `TaskCreated`, `Estado` → `Status`, `Igual` → `EqualTo`,
  `CambiarPrioridad` → `ChangePriority`, `Aplicada` → `Applied`…). **No se toca lo que escribe el
  usuario** (el valor de una condición, a quién se asigna); sólo el destinatario especial de
  «Notificar» (`Responsable` → `Assignee`). Probada ida y vuelta con reglas de ejemplo.
- **La pantalla enseñaba los códigos tal cual.** Mientras fueron palabras en castellano se leían
  bien; en inglés no. Ahora el frontend tiene una etiqueta por código (`automationLabel`), y si el
  servidor manda uno que no conoce, lo enseña tal cual en vez de dejar la opción en blanco.
- Visto de paso, sin cambiar: el vocabulario ofrece todos los campos para cualquier disparador,
  pero «se crea una tarea» sólo manda proyecto y responsable, así que una condición sobre el título
  nunca se cumple. Queda como tarea aparte. *Resuelto después: `EventFields.ByTrigger`, y los eventos de
  tareas traen ya título, estado, prioridad y responsable; ver `AUDITORIA.md` §13.4.*

### Hecho en el bloque 8c (frontend de campos personalizados y automatizaciones)

- 130 identificadores con `rename-frontend.py` en los dos servicios, las dos pantallas de
  administración y el formulario de campos: `ReglaDeAutomatizacion` → `AutomationRule`,
  `VocabularioDeAutomatizacion` → `AutomationVocabulary`, `TIPOS_DE_CAMPO` → `FIELD_TYPES`,
  `cargarDefiniciones` → `loadDefinitions`, `guardarValor` → `saveValue`…
- La entrada del formulario de campos pasa de `entidad` a `entity`, y la ficha de tarea con ella.
- **Sin cambios en la interfaz:** los atributos estáticos y los identificadores del catálogo i18n
  son los mismos que en `main`.
- Lo que cazaron las pruebas: los métodos de `createSpyObj` y la entrada de `setInput` van en
  cadenas y la herramienta no los ve. Queda en la skill.
- Siguen para el bloque 9 las utilidades compartidas: `mensajeDeError` y la opción `sinAviso`.

### Hecho en el bloque 9a (`core/` y utilidades de `shared/`)

- Los nombres que usa toda la aplicación, con un mapa global: `mensajeDeError` → `errorMessage`,
  la opción `sinAviso` → `silent` (y `SIN_AVISO_AUTOMATICO` → `SKIP_GLOBAL_ERROR_TOAST`),
  `descargarFichero` → `downloadFile`, `IdiomaService` → `LanguageService`, `TemaService` →
  `ThemeService`, `idiomaActual` → `currentLanguage`. Lo interno de esos ficheros, con un mapa
  aparte. Ficheros: `language.service.ts`, `language.ts`, `theme.service.ts`, `error-message.ts`.
- **No cambian los valores guardados en el navegador**: el tema sigue guardándose como `'claro'`,
  `'oscuro'` o `'sistema'` bajo `crm.tema`, y la cookie del idioma igual. Cambiarlos haría que
  cada persona perdiera su preferencia la próxima vez que entrara.
- Mismos textos y mismos mensajes i18n que en `main`.

### Hecho en el bloque 9b (componentes de `shared/ui`)

- Tres componentes compartidos con su API: `MenuContextualComponent` → `ContextMenuComponent`
  (`app-context-menu`, opciones `MenuOption` con `key`, `label`, `icon`, `destructive`,
  `disabled`…), `BarraDeVistasComponent` → `ViewTabsComponent` (`app-view-tabs`) y
  `PanelDeNavegacionComponent` → `NavigationPanelComponent` (`app-navigation-panel`), con
  `PanelSectionsService` y el vocabulario del menú (`menu-vocabulary.ts`). Además, la paleta de
  comandos, la tabla de datos, los comentarios y el componente raíz.
- Entradas y salidas renombradas a mano en los padres (calendario, tareas, tickets, raíz), y
  comprobadas con un script: cada `[entrada]` y `(salida)` que usa un padre existe en el hijo.
- **La vista de carga de trabajo pasa de `'carga'` a `'workload'`.** Las vistas guardadas lo
  recuerdan en su `StateJson`, así que va con la migración `WorkloadViewTypeToEnglish` (Identity),
  que sólo cambia el valor detrás de `"viewType"`. Probada ida y vuelta.
- **Lo que cazaron las e2e:** la herramienta renombró las referencias de plantilla (`#campo`) pero
  no los `viewChild('campo')` que las buscan; la paleta de comandos dejaba de recibir lo que se
  tecleaba. Queda en la skill.
- Siguen en español, para la 9c, el parámetro de URL `?nuevo=1` y los `id` de HTML del
  personalizador del menú.

### Hecho en el bloque 9c (restos en pantallas y e2e)

- 124 identificadores que el detector marcaba **como código** —no como texto—, separados con el
  propio analizador de `rename-frontend.py`: las constantes y funciones auxiliares de las e2e
  (`SESION` → `SESSION`, `entrar` → `signIn`…), el perfil (`SECCIONES`, `elegirTema`,
  `cambiarIdioma`…), el sistema de diseño y algunos sueltos.
- La paleta de comandos pasa `?nuevo=1` a `?create=1`. **Ninguna pantalla lo leía**: «Nueva tarea»
  sólo llevaba a la lista. Queda como tarea aparte. *Resuelto después: las tres pantallas
  abren su formulario y quitan el parámetro de la URL; lo cubre `e2e/command-palette.spec.ts`.*
- Las e2e no las compila `ng build`, así que además de ejecutarlas se comprueban sus tipos con
  `tsc`.
- Lo que el detector sigue marcando son abreviaturas (`el`, `seg`, `canvasEl`) y nombres propios
  de los datos de prueba. Los nombres de las pruebas y de sus ficheros van en el bloque 10.

### Hecho en el bloque 10a (nombres de las pruebas unitarias)

- Las pruebas son frases, así que **cada nombre se tradujo entero**, no palabra a palabra:
  `Una_regla_sin_acciones_se_rechaza` → `A_rule_without_actions_is_rejected`. Con Roslyn, igual que el
  código de producción, junto con las clases de prueba, sus auxiliares y las variables locales.
- Ficheros renombrados para coincidir con sus clases (`ValueValidatorTests.cs`,
  `ReportBuilderTests.cs`, `CycleDetectorTests.cs`…).
- Los `#region` siguen en español: son encabezados de sección, como los comentarios.

### Hecho en el bloque 10b (nombres de las pruebas de integración)

- Igual que la 10a: cada nombre traducido entero, con Roslyn, y los ficheros renombrados como su
  clase (`ReportBuilderFlowTests.cs`, `SeedingStaysInTenantFlowTests.cs`…). Los nombres de los
  elementos de tupla (`(HttpClient Cliente, Guid Yo)`) los renombra a mano, porque Roslyn no.
- **Lo que cazaron las pruebas:** en una prueba, `quitarFechaInicio` no era una variable sino el
  campo del JSON con el que la API quita la fecha de inicio de una tarea. Seguía en español en
  `PatchTaskCommand` —se escapó en la 4a—; pasa a `ClearStartDate`. El frontend no lo usaba.
- Quedan variables locales en español en algunos manejadores de producción (WorkItems, entre
  otros), que el detector marca y que los bloques anteriores no recogieron. No son contrato; van
  en una pasada final.

### Hecho en el bloque 10c (títulos de las pruebas del frontend y de las e2e)

- Los 345 títulos de `it`, `describe` y `test` traducidos como frases, sustituidos sólo en la
  posición del título (no en el resto de cadenas de la prueba). Los `describe` que nombraban una
  función o una clase con su nombre viejo (`diaDesde`, `CalendarioService`…) llevan ahora el actual
  (`dayFrom`, `CalendarService`…).
- Los ficheros e2e en español pasan a inglés (`custom-fields.spec.ts`, `board-pagination.spec.ts`…).
- Lo que el detector sigue marcando son una abreviatura (`el`) y un nombre propio de los datos de
  prueba.

### Hecho en la pasada final

- Lo que los bloques no recogieron en producción: variables locales de WorkItems, `filtro` en
  `ViewScopeResolver`, los nombres de tupla de dos endpoints y la clase `EtiquetasAutomaticas` del
  Host, que pasa a `AutomaticTags`.
- **`TaskDependenciesDto` seguía con `BloqueadaPor` / `BloqueaA`**, mientras que el frontend leía
  `blockedBy` / `blocks` desde la 4b. La sección de dependencias de la ficha de tarea salía
  siempre vacía con la API real, y ninguna prueba lo veía: las e2e simulan la API y la de
  integración leía los nombres viejos. Ahora la API manda `blockedBy` / `blocks`.
- Lo que el detector sigue marcando en producción son las cabeceras de columna de los informes
  (texto que lee el usuario) y nombres de `#region`. **El paso de nombres a inglés queda
  terminado**; sólo falta el bloque 11, que no es de nombres.

### Hecho en el bloque 11a (`TimeProvider` fuera del dominio)

- Los 22 usos de `DateTime.UtcNow` / `DateTime.Now` de aplicación, infraestructura y Host leen
  ahora `TimeProvider` inyectado: generador y planificador de informes (que sigue usando la hora
  **local**, con `GetLocalNow()`), sembradores, vigilante de vencimientos, motor de
  automatizaciones, JWT, entrada de tickets, webhooks y consultas con fechas límite. Los auxiliares
  estáticos reciben la hora como parámetro.
- **La hora de los eventos de dominio no se guardaba.** `OccurredOnUtc` se fijaba al construir el
  evento y, al leerlo del outbox, la propiedad sin `set` se volvía a inicializar con la hora de
  lectura. Ahora el `UnitOfWork` la sella con el reloj inyectado al recoger los eventos (copia con
  `with` desde el tipo base) y sobrevive al JSON. Prueba: `DomainEventClockTests`.
- Visto de paso, sin cambiar: con `SaveChangesAndDispatchAsync` cada evento se escribe **dos veces**
  en el outbox (el `UnitOfWork` y el `DomainEventDispatcher`). Queda como tarea aparte.

### Hecho en el bloque 11b (el reloj en las entidades de dominio)

- Los 63 miembros de entidades y objetos de valor que leían `DateTime.UtcNow` reciben ahora
  `DateTime nowUtc` **como primer parámetro**: `Ticket.Create`, `WorkTask.Move`, `Export.Start`,
  `Document.Archive`… Primero y no al final, para no chocar con los parámetros opcionales y para
  que todas las llamadas se arreglen igual. `RefreshToken.IsExpired` / `IsValid` pasan de
  propiedades a métodos con la hora.
- Los llamadores se arreglaron guiándose por los errores de compilación: los manejadores, con
  `TimeProvider` inyectado; el propio dominio, pasando `nowUtc` hacia arriba; las pruebas, con la
  hora del sistema. Se comprobó que ninguna firma deja otra fecha justo detrás de `nowUtc`, que es
  el caso en que una llamada antigua podría seguir compilando con los argumentos corridos.
- **`ClockUsageTests`** recorre `src/` y falla si aparece `DateTime.UtcNow`, `Now` o `Today` fuera
  de comentarios y migraciones. Hoy no queda ninguno.

---

## 7. La skill y las herramientas

Este documento es la referencia; lo que hay que **hacer y comprobar** en cada cambio está en la
skill del proyecto, `.claude/skills/estandar-de-codigo/SKILL.md`, que se comparte en el repositorio
a propósito (el resto de `.claude/` está ignorado). `CLAUDE.md` apunta a las dos cosas.

Las herramientas viven en `tools/` y están documentadas en `tools/README.md`:

| Herramienta | Para qué |
|---|---|
| `tools/rename-symbols` | Renombrar con Roslyn: declaración y todas las referencias, sin tocar textos ni comentarios |
| `tools/contract-snapshot` | Ver qué campos del JSON cambian entre `main` y la rama |
| `tools/scripts/split-types.py` | Un tipo público por fichero, conservando sus comentarios |
| `tools/scripts/spanish-identifiers.py` | Qué identificadores siguen en español |
| `tools/scripts/rename-frontend.py` | Renombrar en TypeScript y plantillas sin tocar comentarios ni textos |

**Nada de esto entra en el CI ni en la aplicación**: `tools/` no forma parte de `CrmSaaS.sln`.

