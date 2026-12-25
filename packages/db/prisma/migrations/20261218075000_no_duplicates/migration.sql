-- Un recambio una sola vez por pedido de compra.
CREATE UNIQUE INDEX "PurchaseOrderLine_organizationId_purchaseOrderId_productId_key" ON "PurchaseOrderLine"("organizationId", "purchaseOrderId", "productId");

-- Asignaciones: quien está asignado a toda la OT no se asigna además a una tarea suelta, ni al revés.
-- (Ya era única la asignación a toda la OT y la de cada tarea.) Antes, se quitan las asignaciones a tareas
-- que ya cubría una asignación a toda la OT.
DELETE FROM "Assignment" t
USING "Assignment" w
WHERE t."taskId" IS NOT NULL AND w."taskId" IS NULL
  AND t."organizationId" = w."organizationId" AND t."workOrderId" = w."workOrderId" AND t."employeeId" = w."employeeId";
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_whole_or_tasks"
  EXCLUDE USING gist ("organizationId" WITH =, "workOrderId" WITH =, "employeeId" WITH =, (("taskId" IS NULL)::int) WITH <>);

-- Mismo NIF, mismo cliente o proveedor; mismo código de barras, mismo producto (sin distinguir mayúsculas).
CREATE UNIQUE INDEX "Customer_organizationId_taxId_key" ON "Customer" ("organizationId", upper("taxId")) WHERE "taxId" IS NOT NULL;
CREATE UNIQUE INDEX "Supplier_organizationId_taxId_key" ON "Supplier" ("organizationId", upper("taxId")) WHERE "taxId" IS NOT NULL;
CREATE UNIQUE INDEX "Supplier_organizationId_lower_name_key" ON "Supplier" ("organizationId", lower("name"));
CREATE UNIQUE INDEX "Product_organizationId_barcode_key" ON "Product" ("organizationId", "barcode") WHERE "barcode" IS NOT NULL;
