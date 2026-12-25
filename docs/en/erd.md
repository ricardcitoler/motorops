# Data model (ERD)

[Castellano](../erd.md) · **English**

Source of truth: `packages/db/prisma/schema.prisma` and the migrations (the hand-written constraints are in SQL). Every business entity carries `organizationId` and relates through the composite key `(organizationId, id)`: a row of one workshop cannot point to a row of another.

```mermaid
erDiagram
  Organization ||--o{ Membership : "has"
  User ||--o{ Membership : "belongs"
  Organization ||--o{ CustomRole : "creates"
  CustomRole |o--o{ Membership : "custom role"
  Organization ||--o| OrganizationLogo : ""
  User ||--o{ AuthSession : "starts"
  User ||--o{ PasswordReset : ""
  Organization ||--o{ Customer : ""
  Customer ||--o{ Vehicle : "owns"
  Membership |o--o| Employee : "clocks in as"
  Vehicle ||--o{ Appointment : ""
  Lift |o--o{ Appointment : "planned lift"
  Organization ||--o| BookingSettings : "online booking"
  Organization ||--o{ BookingRequest : "unconfirmed requests"
  Employee |o--o{ Appointment : "planned mechanic"
  Appointment |o--o| WorkOrder : "is received in"
  Vehicle ||--o{ WorkOrder : ""
  WorkOrder ||--o{ WorkOrderTransition : "history"
  WorkOrder ||--o{ WorkTask : ""
  WorkOrder ||--o{ Assignment : ""
  Employee ||--o{ Assignment : ""
  Employee ||--o{ Shift : ""
  WorkOrder ||--o{ Attachment : "photos and PDF"
  Vehicle ||--o{ Attachment : ""
  WorkOrder ||--o| Inspection : "inspection sheet"
  Inspection ||--o{ InspectionItem : "points"
  InspectionItem |o--o{ Attachment : "photos"
  Organization ||--o{ JobTemplate : "job templates"
  JobTemplate ||--o{ JobTemplateTask : ""
  JobTemplate ||--o{ JobTemplatePart : ""
  Product ||--o{ JobTemplatePart : ""
  Employee ||--o{ Attendance : "clocks in"
  Attendance ||--o{ AttendanceBreak : "breaks"
  Employee ||--o{ WorkSession : "books"
  WorkOrder ||--o{ WorkSession : ""
  WorkTask |o--o{ WorkSession : ""
  Product ||--|| StockBalance : "balance"
  Product ||--o{ StockMovement : "immutable"
  Product ||--o{ Reservation : ""
  WorkOrder ||--o{ Reservation : "parts"
  StockMovement |o--o{ StockMovement : "return of"
  WorkOrder ||--o{ Quote : "versions"
  WorkOrder ||--o{ Invoice : ""
  Invoice |o--o| Invoice : "corrects"
  Quote ||--o{ DocumentLine : ""
  Invoice ||--o{ DocumentLine : ""
  Invoice ||--o{ Payment : "payments"
  Invoice ||--o{ MessageDelivery : "outbox"
  Customer ||--o{ MessageDelivery : "notices"
  NotificationRule ||--o{ MessageDelivery : ""
  MessageTemplate ||--o{ NotificationRule : "primary / fallback"
  Customer ||--o{ CustomerChannelConsent : "category × channel"
  Customer ||--o{ CustomerRuleOverride : "exceptions"
  NotificationRule ||--o{ CustomerRuleOverride : ""
  Organization ||--o{ InvoiceSeries : "counters"
  Organization ||--o{ AuditEvent : ""
  User ||--o{ Dashboard : "builds"
  Organization ||--o| AiSettings : "AI provider"
  Membership ||--o{ McpKey : "MCP keys"
  Membership ||--o{ Chat : "talks to the AI"
  Chat ||--o{ ChatMessage : "messages"
  Membership ||--o{ AssistantChange : "changes proposed by the AI"
```

## Constraints Prisma cannot express

| Rule | Where |
| --- | --- |
| No overlapping appointments per vehicle, nor sessions or attendance per employee | `EXCLUDE USING gist` with `tsrange` (ADR 0002 and 0004) |
| One active session per employee | partial unique index |
| Stock balance never negative; immutable movements | `CHECK` + trigger (ADR 0005) |
| Invoice number unique per series and workshop; issued invoice immutable | unique index + trigger (ADR 0006) |
| An inspection point is either built in or written by hand, never both; job template name unique regardless of case | `CHECK` and unique index on `lower(name)` (ADR 0041 and 0040) |
| Customer vehicle or machine with a plate, VIN or serial number; serial number unique per make | `CHECK` and partial unique indexes (ADR 0050) |
| One invoice per work order and one corrective invoice per invoice | partial unique indexes |
| Accepted quote with evidence; a line belongs to a quote or to an invoice, never both | `CHECK` |
