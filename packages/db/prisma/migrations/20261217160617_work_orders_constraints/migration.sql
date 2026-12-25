-- Restricciones que Prisma no expresa (ver docs/adr/0002 y 0003).

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Citas: fin posterior al inicio y sin solapes entre citas programadas del mismo vehículo.
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_endAt_after_startAt" CHECK ("endAt" > "startAt");
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_vehicle_no_overlap"
  EXCLUDE USING gist ("organizationId" WITH =, "vehicleId" WITH =, tsrange("startAt", "endAt") WITH &&)
  WHERE (status = 'SCHEDULED');

-- OT: número positivo, kilometraje no negativo, cierre solo en estados finales.
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_number_positive" CHECK (number > 0);
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_odometerIn_nonnegative" CHECK ("odometerIn" IS NULL OR "odometerIn" >= 0);
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_closedAt_final" CHECK (("closedAt" IS NOT NULL) = (status IN ('DELIVERED', 'CANCELLED')));
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_holdReason_on_hold" CHECK (("holdReason" IS NOT NULL) = (status = 'ON_HOLD'));

ALTER TABLE "WorkTask" ADD CONSTRAINT "WorkTask_estimatedMinutes_nonnegative" CHECK ("estimatedMinutes" IS NULL OR "estimatedMinutes" >= 0);

-- Asignaciones: un trabajador una sola vez por OT (sin tarea) y una sola vez por tarea.
CREATE UNIQUE INDEX "Assignment_workOrder_employee_key" ON "Assignment" ("organizationId", "workOrderId", "employeeId") WHERE "taskId" IS NULL;
CREATE UNIQUE INDEX "Assignment_task_employee_key" ON "Assignment" ("organizationId", "taskId", "employeeId") WHERE "taskId" IS NOT NULL;
