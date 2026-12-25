-- Una sesión o fichaje que empieza y acaba en el mismo milisegundo es válido (duración 0):
-- la restricción estricta hacía fallar un "empezar y parar" inmediato.
ALTER TABLE "WorkSession" DROP CONSTRAINT "WorkSession_endedAt_after_startedAt";
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_endedAt_after_startedAt" CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt");
ALTER TABLE "Attendance" DROP CONSTRAINT "Attendance_clockOut_after_clockIn";
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_clockOut_after_clockIn" CHECK ("clockOut" IS NULL OR "clockOut" >= "clockIn");
ALTER TABLE "AttendanceBreak" DROP CONSTRAINT "AttendanceBreak_endAt_after_startAt";
ALTER TABLE "AttendanceBreak" ADD CONSTRAINT "AttendanceBreak_endAt_after_startAt" CHECK ("endAt" IS NULL OR "endAt" >= "startAt");
