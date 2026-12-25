# Modelo de datos (ERD)

**Castellano** · [English](en/erd.md)

Fuente de verdad: `packages/db/prisma/schema.prisma` y las migraciones (las restricciones escritas a mano están en SQL). Todas las entidades de negocio llevan `organizationId` y se relacionan por la clave compuesta `(organizationId, id)`: una fila de un taller no puede apuntar a otra de otro taller.

```mermaid
erDiagram
  Organization ||--o{ Membership : "tiene"
  User ||--o{ Membership : "pertenece"
  Organization ||--o{ CustomRole : "crea"
  CustomRole |o--o{ Membership : "rol propio"
  Organization ||--o| OrganizationLogo : ""
  User ||--o{ AuthSession : "inicia"
  User ||--o{ PasswordReset : ""
  Organization ||--o{ Customer : ""
  Customer ||--o{ Vehicle : "es titular"
  Membership |o--o| Employee : "ficha como"
  Vehicle ||--o{ Appointment : ""
  Lift |o--o{ Appointment : "elevador previsto"
  Organization ||--o| BookingSettings : "citas por internet"
  Organization ||--o{ BookingRequest : "solicitudes sin confirmar"
  Employee |o--o{ Appointment : "mecánico previsto"
  Appointment |o--o| WorkOrder : "se recepciona en"
  Vehicle ||--o{ WorkOrder : ""
  WorkOrder ||--o{ WorkOrderTransition : "historial"
  WorkOrder ||--o{ WorkTask : ""
  WorkOrder ||--o{ Assignment : ""
  Employee ||--o{ Assignment : ""
  Employee ||--o{ Shift : ""
  WorkOrder ||--o{ Attachment : "fotos y PDF"
  Vehicle ||--o{ Attachment : ""
  WorkOrder ||--o| Inspection : "hoja de inspección"
  Inspection ||--o{ InspectionItem : "puntos"
  InspectionItem |o--o{ Attachment : "fotos"
  Organization ||--o{ JobTemplate : "trabajos predefinidos"
  JobTemplate ||--o{ JobTemplateTask : ""
  JobTemplate ||--o{ JobTemplatePart : ""
  Product ||--o{ JobTemplatePart : ""
  Employee ||--o{ Attendance : "ficha"
  Attendance ||--o{ AttendanceBreak : "pausas"
  Employee ||--o{ WorkSession : "imputa"
  WorkOrder ||--o{ WorkSession : ""
  WorkTask |o--o{ WorkSession : ""
  Product ||--|| StockBalance : "saldo"
  Product ||--o{ StockMovement : "inmutable"
  Product ||--o{ Reservation : ""
  WorkOrder ||--o{ Reservation : "recambios"
  StockMovement |o--o{ StockMovement : "devolución de"
  WorkOrder ||--o{ Quote : "versiones"
  WorkOrder ||--o{ Invoice : ""
  Invoice |o--o| Invoice : "rectifica"
  Quote ||--o{ DocumentLine : ""
  Invoice ||--o{ DocumentLine : ""
  Invoice ||--o{ Payment : "cobros"
  Invoice ||--o{ MessageDelivery : "outbox"
  Customer ||--o{ MessageDelivery : "avisos"
  NotificationRule ||--o{ MessageDelivery : ""
  MessageTemplate ||--o{ NotificationRule : "principal / alternativa"
  Customer ||--o{ CustomerChannelConsent : "categoría × canal"
  Customer ||--o{ CustomerRuleOverride : "excepciones"
  NotificationRule ||--o{ CustomerRuleOverride : ""
  Organization ||--o{ InvoiceSeries : "contadores"
  Organization ||--o{ AuditEvent : ""
  User ||--o{ Dashboard : "monta"
  Organization ||--o| AiSettings : "proveedor de IA"
  Membership ||--o{ McpKey : "claves de MCP"
  Membership ||--o{ Chat : "conversa con la IA"
  Chat ||--o{ ChatMessage : "mensajes"
  Membership ||--o{ AssistantChange : "cambios propuestos por la IA"
```

## Restricciones que no expresa Prisma

| Regla | Dónde |
| --- | --- |
| Sin solapes de citas por vehículo, ni de sesiones o fichajes por trabajador | `EXCLUDE USING gist` con `tsrange` (ADR 0002 y 0004) |
| Una sesión activa por trabajador | índice único parcial |
| Saldo de stock nunca negativo; movimientos inmutables | `CHECK` + trigger (ADR 0005) |
| Número de factura único por serie y taller; factura emitida inmutable | índice único + trigger (ADR 0006) |
| Un punto de inspección es de serie o escrito a mano, nunca ambos; nombre de trabajo predefinido único sin mayúsculas | `CHECK` e índice único sobre `lower(name)` (ADR 0041 y 0040) |
| Vehículo o máquina de cliente con matrícula, bastidor o número de serie; número de serie único por marca | `CHECK` e índices únicos parciales (ADR 0050) |
| Una factura por OT y una rectificativa por factura | índices únicos parciales |
| Presupuesto aceptado con evidencia; línea de presupuesto o de factura, nunca ambas | `CHECK` |
