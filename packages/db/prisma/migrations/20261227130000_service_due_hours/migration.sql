-- A qué horas de uso toca un mantenimiento planificado (docs/adr/0053). Hasta ahora se apuntaba en «próximo», que es el de después de este.
ALTER TABLE "MachineIntervention" ADD COLUMN "dueHours" INTEGER;
UPDATE "MachineIntervention" SET "dueHours" = "nextDueHours", "nextDueHours" = NULL
WHERE kind = 'MAINTENANCE' AND status IN ('PLANNED', 'IN_PROGRESS');
