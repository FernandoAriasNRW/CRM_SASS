-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- Limpieza de datos huérfanos y duplicados
--
-- Lo que dejaron tres defectos ya arreglados (docs/AUDITORIA.md §21):
--   · la siembra que corría en cada arranque y duplicaba lo sembrado;
--   · los 695 «admin@acme.com» que se borraron sin borrar lo que apuntaba a ellos;
--   · la siembra que se llevaba a la demostración los datos de otras organizaciones, que dejó
--     organizaciones con datos y sin usuarios.
--
-- **La primera versión borraba datos buenos.** Agrupaba por nombre o por texto y dejaba una fila
-- de cada grupo: de dos equipos «Ventas» con gente de verdad quedaba uno, y de dos tickets «No
-- puedo entrar» de clientes distintos podía desaparecer el abierto. Tener el mismo texto no
-- demuestra ser una copia.
--
-- La prueba que se exige ahora es otra: la aplicación **nunca borra la fila de un usuario** (lo
-- marca como borrado), así que un dueño que no existe en `User` sólo puede ser uno de aquellos
-- administradores fantasma. Una copia se borra si su dueño es un fantasma, hay otra igual con un
-- dueño real **y** no cuelga nada de ella. Lo que no lleva dueño —espacios, conversaciones,
-- webhooks— no se puede demostrar, así que sólo se enseña para mirarlo a mano.
--
-- No nombra ninguna organización y es idempotente. Pide el esquema al día: con una migración sin
-- aplicar falla en la primera tabla que no encuentre y no cambia nada.
--
-- Uso. Abre y cierra su propia transacción: **sin pedirlo, no guarda nada**.
--   1. Copia:     mysqldump --single-transaction BASE > copia.sql
--   2. Mirar:     mysql --table BASE < limpiar-huerfanos-y-duplicados.sql
--   3. Aplicar:   mysql --table --init-command="SET @aplicar = 1" BASE < limpiar-huerfanos-y-duplicados.sql
-- Las organizaciones sin ningún usuario se enseñan pero se conservan. Para borrarlas también, en los
-- pasos 2 y 3:   --init-command="SET @borrar_organizaciones = 1"   (junto a `@aplicar = 1` en el 3).
-- No usar `--force`: seguiría adelante después de un error.
-- ═══════════════════════════════════════════════════════════════════════════════════════════

-- La huella de un documento concatena todas sus páginas; con el límite por defecto (1024) se
-- cortaría y dos documentos distintos podrían parecer iguales.
SET SESSION group_concat_max_len = 1073741824;

START TRANSACTION;

-- Sin usuarios, todo parecería huérfano y se borraría la base entera. MySQL no deja lanzar un error
-- propio fuera de un procedimiento, así que se consulta una tabla que no existe y su nombre es el
-- mensaje.
SET @comprobacion = IF((SELECT COUNT(*) FROM `User`) = 0,
  'SELECT * FROM `ABORTADO: la tabla User está vacía`', 'DO 0');
PREPARE comprobacion FROM @comprobacion;
EXECUTE comprobacion;
DEALLOCATE PREPARE comprobacion;

-- ── A. Organizaciones sin ningún usuario ─────────────────────────────────────────────────
-- Nadie puede iniciar sesión en ellas, pero dentro puede haber trabajo de verdad que alguien quiera
-- recuperar. **Sólo se enseñan**; para borrarlas hay que pedirlo aparte. Las tablas hijas
-- sin inquilino (páginas, miembros, responsables…) caen por sus claves ajenas en cascada.

CREATE TEMPORARY TABLE org_viva AS SELECT DISTINCT TenantId FROM `User`;

SET @borrar_organizaciones = COALESCE(@borrar_organizaciones, 0);

-- Cuáles son y cuánto trabajo tienen dentro.
SELECT TenantId AS `Organización sin usuarios`, IF(@borrar_organizaciones = 1, 'se borra entera', 'se conserva') AS `Qué se hace`, SUM(Proyectos) AS Proyectos, SUM(Tareas) AS Tareas,
       SUM(Tickets) AS Tickets, SUM(Documentos) AS Documentos
FROM (SELECT TenantId, 1 AS Proyectos, 0 AS Tareas, 0 AS Tickets, 0 AS Documentos FROM Projects
      UNION ALL SELECT TenantId, 0, 1, 0, 0 FROM Tasks
      UNION ALL SELECT TenantId, 0, 0, 1, 0 FROM Tickets
      UNION ALL SELECT TenantId, 0, 0, 0, 1 FROM Documents) x
WHERE TenantId NOT IN (SELECT TenantId FROM org_viva)
GROUP BY TenantId;

DELETE FROM AttachedDocuments       WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM WebhookDeliveries       WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM CustomTagCategories     WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM ProvisionedBuiltInTags  WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM OrganizationSettings    WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM AutomationExecutions    WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM AutomationRules         WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Comments                WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM ExportContents WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Exports           WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM ReportSchedules          WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Dashboards              WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Reports                 WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM CustomFieldValues       WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM CustomFieldDefinitions  WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM DocumentAnnotations     WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM DocumentMentions        WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM TemplateUsages          WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Documents               WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM EntityPermissions       WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Favorites               WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM SavedViews              WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM NotificationPreferences WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Notifications           WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Messages                WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Conversations           WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM TaskDependencies        WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Tasks                   WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Projects                WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Folders                 WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Spaces                  WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM TicketAttachments       WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Tickets                 WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM IntakeKeys              WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Tags                    WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM Teams                   WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM calendar_events         WHERE @borrar_organizaciones = 1 AND tenant_id NOT IN (SELECT TenantId FROM org_viva);
DELETE FROM WebhookSubscriptions   WHERE @borrar_organizaciones = 1 AND TenantId NOT IN (SELECT TenantId FROM org_viva);

-- ── B. Copias de lo sembrado ──────────────────────────────────────────────────────────────
-- Primero se apuntan y se enseñan; se borran al final de la sección. Va antes que la C porque la
-- prueba de que un equipo es una copia son sus miembros fantasma, y la C los quita.

CREATE TEMPORARY TABLE copia (Tipo VARCHAR(20) NOT NULL, Id CHAR(36) CHARACTER SET ascii NOT NULL, Nombre TEXT, PRIMARY KEY (Tipo, Id));

-- Equipos: todos sus miembros son fantasmas (y tiene alguno: uno vacío puede ser recién creado),
-- hay otro con el mismo nombre y gente real, y nada lo usa.
CREATE TEMPORARY TABLE equipo_vivo AS
SELECT DISTINCT t.TenantId, t.Name FROM Teams t
JOIN TeamMembers m ON m.TeamId = t.Id JOIN `User` u ON u.Id = m.UserId;
INSERT INTO copia
SELECT 'Team', t.Id, t.Name FROM Teams t
WHERE EXISTS (SELECT 1 FROM TeamMembers m WHERE m.TeamId = t.Id)
  AND NOT EXISTS (SELECT 1 FROM TeamMembers m JOIN `User` u ON u.Id = m.UserId WHERE m.TeamId = t.Id)
  AND (t.TenantId, t.Name) IN (SELECT TenantId, Name FROM equipo_vivo)
  AND NOT EXISTS (SELECT 1 FROM Tickets x WHERE x.TeamId = t.Id)
  AND NOT EXISTS (SELECT 1 FROM Documents x WHERE x.TeamId = t.Id)
  AND NOT EXISTS (SELECT 1 FROM DocumentPermissions x WHERE x.TeamId = t.Id)
  AND NOT EXISTS (SELECT 1 FROM EntityPermissions x WHERE x.TeamId = t.Id);

-- Tickets: agente fantasma, y otro con el mismo título, descripción, cliente y solicitante sin
-- él. Los que entraron por una clave no los creó la siembra.
CREATE TEMPORARY TABLE ticket_vivo AS
SELECT DISTINCT TenantId, Title, Description, CustomerId, RequesterEmail FROM Tickets
WHERE AssignedAgentId IS NULL OR AssignedAgentId IN (SELECT Id FROM `User`);
INSERT INTO copia
SELECT 'Ticket', t.Id, t.Title FROM Tickets t
WHERE t.AssignedAgentId IS NOT NULL AND t.AssignedAgentId NOT IN (SELECT Id FROM `User`)
  AND t.IntakeKeyId IS NULL
  AND EXISTS (SELECT 1 FROM ticket_vivo v
              WHERE v.TenantId = t.TenantId AND v.Title = t.Title AND v.Description = t.Description
                AND v.CustomerId <=> t.CustomerId AND v.RequesterEmail <=> t.RequesterEmail)
  AND NOT EXISTS (SELECT 1 FROM TicketAttachments x WHERE x.TicketId = t.Id)
  AND NOT EXISTS (SELECT 1 FROM Comments x WHERE x.EntityType = 'Ticket' AND x.EntityId = t.Id)
  AND NOT EXISTS (SELECT 1 FROM CustomFieldValues x WHERE x.EntityId = t.Id)
  AND NOT EXISTS (SELECT 1 FROM calendar_events x WHERE x.ticket_id = t.Id);

-- Eventos: cada siembra los creaba con fechas distintas, así que basta el título. Con organizador
-- fantasma, otro igual con organizador real, y sin enlazar a nada.
CREATE TEMPORARY TABLE evento_vivo AS
SELECT DISTINCT tenant_id, title FROM calendar_events WHERE organizer_id IN (SELECT Id FROM `User`);
INSERT INTO copia
SELECT 'Event', e.id, e.title FROM calendar_events e
WHERE e.organizer_id NOT IN (SELECT Id FROM `User`)
  AND (e.tenant_id, e.title) IN (SELECT tenant_id, title FROM evento_vivo)
  AND e.project_id IS NULL AND e.task_id IS NULL AND e.ticket_id IS NULL;

-- Documentos: dueño fantasma, y otro con el mismo título y las mismas páginas de un dueño real.
CREATE TEMPORARY TABLE documento AS
SELECT d.Id, d.TenantId, d.Title, d.OwnerId IN (SELECT Id FROM `User`) AS vivo,
       SHA2(COALESCE((SELECT GROUP_CONCAT(p.Title, '\n', p.Content ORDER BY p.`Order`, p.Id SEPARATOR '\n--\n')
                      FROM Pages p WHERE p.DocumentId = d.Id), ''), 256) AS huella
FROM Documents d;
CREATE TEMPORARY TABLE documento_vivo AS SELECT DISTINCT TenantId, Title, huella FROM documento WHERE vivo;
INSERT INTO copia
SELECT 'Document', d.Id, d.Title FROM documento d
JOIN documento_vivo v ON v.TenantId = d.TenantId AND v.Title = d.Title AND v.huella = d.huella
WHERE NOT d.vivo
  AND NOT EXISTS (SELECT 1 FROM AttachedDocuments x WHERE x.DocumentId = d.Id)
  AND NOT EXISTS (SELECT 1 FROM DocumentAnnotations x WHERE x.DocumentId = d.Id)
  AND NOT EXISTS (SELECT 1 FROM Comments x WHERE x.EntityType = 'Document' AND x.EntityId = d.Id);

-- Mensajes de remitentes fantasma, sólo si la misma conversación tiene el mismo texto de alguien real.
CREATE TEMPORARY TABLE mensaje_vivo AS
SELECT DISTINCT TenantId, ConversationId, Content FROM Messages WHERE SenderId IN (SELECT Id FROM `User`);
INSERT INTO copia
SELECT 'Message', m.Id, LEFT(m.Content, 80) FROM Messages m
WHERE m.SenderId NOT IN (SELECT Id FROM `User`)
  AND EXISTS (SELECT 1 FROM mensaje_vivo v
              WHERE v.TenantId = m.TenantId AND v.ConversationId = m.ConversationId AND v.Content = m.Content);

SELECT Tipo AS `Se borra por ser copia`, Id, Nombre FROM copia ORDER BY Tipo, Nombre, Id;

-- Lo repetido que no lleva dueño. **No se toca**: puede ser legítimo.
SELECT 'Space' AS `Repetido, a revisar a mano`, TenantId, Name AS Nombre, COUNT(*) AS Veces
FROM Spaces GROUP BY TenantId, Name HAVING COUNT(*) > 1
UNION ALL
SELECT 'Conversation', TenantId, Name, COUNT(*) FROM Conversations GROUP BY TenantId, Name HAVING COUNT(*) > 1
UNION ALL
SELECT 'Webhook', TenantId, TargetUrl, COUNT(*) FROM WebhookSubscriptions GROUP BY TenantId, TargetUrl HAVING COUNT(*) > 1;

DELETE FROM DocumentMentions  WHERE DocumentId IN (SELECT Id FROM copia WHERE Tipo = 'Document');
DELETE FROM Favorites         WHERE EntityId IN (SELECT Id FROM copia);
DELETE FROM EntityPermissions WHERE EntityId IN (SELECT Id FROM copia);
DELETE FROM Teams             WHERE Id IN (SELECT Id FROM copia WHERE Tipo = 'Team');
DELETE FROM Tickets           WHERE Id IN (SELECT Id FROM copia WHERE Tipo = 'Ticket');
DELETE FROM calendar_events   WHERE id IN (SELECT Id FROM copia WHERE Tipo = 'Event');
DELETE FROM Documents         WHERE Id IN (SELECT Id FROM copia WHERE Tipo = 'Document');
DELETE FROM Messages          WHERE Id IN (SELECT Id FROM copia WHERE Tipo = 'Message');

-- ── C. Lo que apunta a algo que ya no existe ─────────────────────────────────────────────
-- Sin aquello de lo que cuelga, nadie lo vuelve a ver.

DELETE FROM Notifications           WHERE RecipientUserId NOT IN (SELECT Id FROM `User`);
DELETE FROM TeamMembers             WHERE UserId NOT IN (SELECT Id FROM `User`);
DELETE FROM TaskAssignees           WHERE UserId NOT IN (SELECT Id FROM `User`);
DELETE FROM DocumentPermissions     WHERE UserId IS NOT NULL AND UserId NOT IN (SELECT Id FROM `User`);
DELETE FROM DocumentPermissions     WHERE TeamId IS NOT NULL AND TeamId NOT IN (SELECT Id FROM Teams);
DELETE FROM EntityPermissions       WHERE UserId IS NOT NULL AND UserId NOT IN (SELECT Id FROM `User`);
DELETE FROM EntityPermissions       WHERE TeamId IS NOT NULL AND TeamId NOT IN (SELECT Id FROM Teams);
DELETE FROM SavedViews              WHERE UserId NOT IN (SELECT Id FROM `User`);
DELETE FROM NotificationPreferences WHERE UserId NOT IN (SELECT Id FROM `User`);
DELETE FROM Favorites               WHERE UserId NOT IN (SELECT Id FROM `User`);
DELETE FROM Messages                WHERE ConversationId NOT IN (SELECT Id FROM Conversations);
DELETE FROM DocumentMentions        WHERE PageId NOT IN (SELECT Id FROM Pages);
DELETE FROM DocumentAnnotations     WHERE PageId NOT IN (SELECT Id FROM Pages);
DELETE FROM CustomFieldValues       WHERE DefinitionId NOT IN (SELECT Id FROM CustomFieldDefinitions);
DELETE FROM AttachedDocuments       WHERE DocumentId NOT IN (SELECT Id FROM Documents) OR TaskId NOT IN (SELECT Id FROM Tasks);
DELETE FROM TaskDependencies        WHERE TaskId NOT IN (SELECT Id FROM Tasks) OR DependsOnTaskId NOT IN (SELECT Id FROM Tasks);
DELETE FROM WebhookDeliveries       WHERE SubscriptionId NOT IN (SELECT Id FROM WebhookSubscriptions);
DELETE FROM Comments WHERE EntityType = 'Task'       AND EntityId NOT IN (SELECT Id FROM Tasks);
DELETE FROM Comments WHERE EntityType = 'Project'    AND EntityId NOT IN (SELECT Id FROM Projects);
DELETE FROM Comments WHERE EntityType = 'Ticket'     AND EntityId NOT IN (SELECT Id FROM Tickets);
DELETE FROM Comments WHERE EntityType = 'Annotation' AND EntityId NOT IN (SELECT Id FROM DocumentAnnotations);
DELETE FROM TemplateUsages WHERE `Key` REGEXP '^[0-9a-f]{8}-[0-9a-f]{4}-' AND `Key` NOT IN (SELECT Id FROM Documents);
DELETE FROM ExportContents WHERE ExportId NOT IN (SELECT Id FROM Exports);
DELETE FROM Exports           WHERE ReportId NOT IN (SELECT Id FROM Reports);
DELETE FROM ReportSchedules          WHERE ReportId NOT IN (SELECT Id FROM Reports);

-- ── D. Lo que tiene contenido propio y un dueño que ya no existe: se reasigna ─────────────
-- Borrarlo perdería el único ejemplar («Arquitectura del Sistema», un acta…). Pasa al
-- administrador más antiguo de su organización. Los enlaces rotos se vacían.

CREATE TEMPORARY TABLE admin_de AS
SELECT TenantId, Id AS AdminId
FROM (SELECT TenantId, Id, ROW_NUMBER() OVER (PARTITION BY TenantId ORDER BY CreatedAtUtc, Id) AS orden
      FROM `User` WHERE RoleId = 1 AND IsDeleted = 0) x
WHERE orden = 1;

UPDATE Documents d JOIN admin_de a ON a.TenantId = d.TenantId
   SET d.OwnerId = a.AdminId WHERE d.OwnerId NOT IN (SELECT Id FROM `User`);
UPDATE calendar_events e JOIN admin_de a ON a.TenantId = e.tenant_id
   SET e.organizer_id = a.AdminId WHERE e.organizer_id NOT IN (SELECT Id FROM `User`);
UPDATE Projects p JOIN admin_de a ON a.TenantId = p.TenantId
   SET p.OwnerId = a.AdminId WHERE p.OwnerId NOT IN (SELECT Id FROM `User`);

UPDATE Tickets SET AssignedAgentId = NULL WHERE AssignedAgentId IS NOT NULL AND AssignedAgentId NOT IN (SELECT Id FROM `User`);
UPDATE Tickets SET TeamId = NULL          WHERE TeamId IS NOT NULL AND TeamId NOT IN (SELECT Id FROM Teams);
UPDATE Documents SET TeamId = NULL        WHERE TeamId IS NOT NULL AND TeamId NOT IN (SELECT Id FROM Teams);
UPDATE calendar_events SET project_id = NULL WHERE project_id IS NOT NULL AND project_id NOT IN (SELECT Id FROM Projects);
UPDATE calendar_events SET task_id = NULL    WHERE task_id IS NOT NULL AND task_id NOT IN (SELECT Id FROM Tasks);
UPDATE calendar_events SET ticket_id = NULL  WHERE ticket_id IS NOT NULL AND ticket_id NOT IN (SELECT Id FROM Tickets);

-- ── Cierre ───────────────────────────────────────────────────────────────────────────────
-- El ROLLBACK de después de un COMMIT no hace nada; sin COMMIT, deja la base como estaba.

SET @cierre = IF(COALESCE(@aplicar, 0) = 1, 'COMMIT', 'DO 0');
PREPARE cierre FROM @cierre;
EXECUTE cierre;
DEALLOCATE PREPARE cierre;
ROLLBACK;

SELECT IF(COALESCE(@aplicar, 0) = 1, 'Cambios guardados.', 'Sólo se ha mirado: no se ha cambiado nada.') AS Resultado;
