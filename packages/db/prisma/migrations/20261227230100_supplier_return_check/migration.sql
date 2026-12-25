-- Aparte de la migración anterior: un valor nuevo de un enum no se puede usar en la transacción que lo crea.
-- Una devolución al proveedor sale del almacén, con su albarán y la entrada que devuelve.
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_supplier_return_check"
  CHECK ("type" <> 'SUPPLIER_RETURN' OR ("onHandDelta" < 0 AND "referenceId" IS NOT NULL AND "deliveryNoteId" IS NOT NULL));
