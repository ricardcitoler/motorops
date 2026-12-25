-- CreateEnum
CREATE TYPE "AttendanceSource" AS ENUM ('APP', 'MANUAL');

-- CreateEnum
CREATE TYPE "SessionClosingReason" AS ENUM ('PAUSE', 'TASK_DONE', 'WORK_ORDER_ON_HOLD', 'APPROVAL_REQUIRED', 'CLOCK_OUT', 'BREAK', 'CORRECTION');

-- CreateTable
CREATE TABLE "Shift" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "plannedBreakMinutes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "clockIn" TIMESTAMP(3) NOT NULL,
    "clockOut" TIMESTAMP(3),
    "source" "AttendanceSource" NOT NULL DEFAULT 'APP',
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceBreak" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "attendanceId" UUID NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3),

    CONSTRAINT "AttendanceBreak_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkSession" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "workOrderId" UUID NOT NULL,
    "taskId" UUID,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "costRateSnapshot" DECIMAL(10,2) NOT NULL,
    "closingReason" "SessionClosingReason",
    "startedByUserId" UUID NOT NULL,
    "endedByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" UUID NOT NULL,
    "reason" TEXT,
    "before" JSONB,
    "after" JSONB,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Shift_organizationId_startAt_idx" ON "Shift"("organizationId", "startAt");

-- CreateIndex
CREATE INDEX "Shift_organizationId_employeeId_startAt_idx" ON "Shift"("organizationId", "employeeId", "startAt");

-- CreateIndex
CREATE INDEX "Attendance_organizationId_employeeId_clockIn_idx" ON "Attendance"("organizationId", "employeeId", "clockIn");

-- CreateIndex
CREATE INDEX "Attendance_organizationId_clockIn_idx" ON "Attendance"("organizationId", "clockIn");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_organizationId_id_key" ON "Attendance"("organizationId", "id");

-- CreateIndex
CREATE INDEX "AttendanceBreak_organizationId_attendanceId_idx" ON "AttendanceBreak"("organizationId", "attendanceId");

-- CreateIndex
CREATE INDEX "WorkSession_organizationId_employeeId_startedAt_idx" ON "WorkSession"("organizationId", "employeeId", "startedAt");

-- CreateIndex
CREATE INDEX "WorkSession_organizationId_workOrderId_idx" ON "WorkSession"("organizationId", "workOrderId");

-- CreateIndex
CREATE INDEX "WorkSession_organizationId_startedAt_idx" ON "WorkSession"("organizationId", "startedAt");

-- CreateIndex
CREATE INDEX "AuditEvent_organizationId_resourceType_resourceId_idx" ON "AuditEvent"("organizationId", "resourceType", "resourceId");

-- CreateIndex
CREATE INDEX "AuditEvent_organizationId_at_idx" ON "AuditEvent"("organizationId", "at");

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "Employee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "Employee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceBreak" ADD CONSTRAINT "AttendanceBreak_organizationId_attendanceId_fkey" FOREIGN KEY ("organizationId", "attendanceId") REFERENCES "Attendance"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "Employee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_organizationId_workOrderId_fkey" FOREIGN KEY ("organizationId", "workOrderId") REFERENCES "WorkOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_organizationId_workOrderId_taskId_fkey" FOREIGN KEY ("organizationId", "workOrderId", "taskId") REFERENCES "WorkTask"("organizationId", "workOrderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_startedByUserId_fkey" FOREIGN KEY ("startedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_endedByUserId_fkey" FOREIGN KEY ("endedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Restricciones a mano (ver docs/adr/0004). Prisma guarda DateTime como timestamp sin zona: tsrange.
-- 'infinity' representa "sigue abierto" para que un intervalo abierto también cuente en los solapes.

ALTER TABLE "Shift" ADD CONSTRAINT "Shift_endAt_after_startAt" CHECK ("endAt" > "startAt");
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_plannedBreakMinutes_nonnegative" CHECK ("plannedBreakMinutes" >= 0);
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_employee_no_overlap"
  EXCLUDE USING gist ("organizationId" WITH =, "employeeId" WITH =, tsrange("startAt", "endAt") WITH &&);

ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_clockOut_after_clockIn" CHECK ("clockOut" IS NULL OR "clockOut" > "clockIn");
CREATE UNIQUE INDEX "Attendance_one_open_per_employee" ON "Attendance" ("organizationId", "employeeId") WHERE "clockOut" IS NULL;
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_employee_no_overlap"
  EXCLUDE USING gist ("organizationId" WITH =, "employeeId" WITH =, tsrange("clockIn", COALESCE("clockOut", 'infinity'::timestamp)) WITH &&);

ALTER TABLE "AttendanceBreak" ADD CONSTRAINT "AttendanceBreak_endAt_after_startAt" CHECK ("endAt" IS NULL OR "endAt" > "startAt");
CREATE UNIQUE INDEX "AttendanceBreak_one_open_per_attendance" ON "AttendanceBreak" ("organizationId", "attendanceId") WHERE "endAt" IS NULL;

ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_endedAt_after_startedAt" CHECK ("endedAt" IS NULL OR "endedAt" > "startedAt");
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_closed_has_reason" CHECK (("endedAt" IS NULL) = ("closingReason" IS NULL));
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_costRateSnapshot_nonnegative" CHECK ("costRateSnapshot" >= 0);
CREATE UNIQUE INDEX "WorkSession_one_active_per_employee" ON "WorkSession" ("organizationId", "employeeId") WHERE "endedAt" IS NULL;
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_employee_no_overlap"
  EXCLUDE USING gist ("organizationId" WITH =, "employeeId" WITH =, tsrange("startedAt", COALESCE("endedAt", 'infinity'::timestamp)) WITH &&);
