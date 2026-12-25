import { ArgumentsHost, Catch, ConflictException, type ExceptionFilter } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@motorops/db';

/** Messages of the exclusion constraints (hand-written SQL in the migrations). */
const EXCLUSION_MESSAGES: Record<string, string> = {
  Appointment_vehicle_no_overlap: 'That vehicle already has an appointment at that time',
  Appointment_lift_no_overlap: 'That lift already has another appointment at that time',
  Absence_employee_no_overlap: 'That employee already has days requested or approved on those dates',
  Shift_employee_no_overlap: 'It overlaps another shift of that employee',
  Attendance_employee_no_overlap: 'It overlaps another attendance record of that employee',
  WorkSession_employee_no_overlap: 'It overlaps another session of that employee',
  CourtesyLoan_vehicle_no_overlap: 'That courtesy car is already on loan on those dates',
  FleetContract_machine_no_overlap: 'The machine already has another contract on those dates',
  Assignment_whole_or_tasks: 'That employee is already assigned to this work order: remove their other assignment first',
};

/** Messages of the uniqueness constraints with their own name; the rest, generic. */
const UNIQUE_MESSAGES: Record<string, string> = {
  CatalogModel_organizationId_brand_model_key: 'That model is already in the catalogue',
  BookingSettings_slug_key: 'Another workshop already uses that address: choose another one',
  CustomRole_organizationId_name_key: 'There is already a role with that name',
  JobTemplate_organizationId_lower_name_key: 'There is already a job template with that name',
  JobTemplatePart_organizationId_templateId_productId_key: 'That part is already in the job: change its quantity',
  Inspection_organizationId_workOrderId_key: 'The inspection of this work order has already been started',
  Dashboard_one_home_per_user: 'You have already chosen another home dashboard: try again',
  Lift_organizationId_name_key: 'There is already a lift with that name',
  Organization_whatsappPhoneNumberId_key: 'Another workshop already uses that WhatsApp number',
  Assignment_workOrder_employee_key: 'That employee is already assigned to the whole work order',
  Assignment_task_employee_key: 'That employee is already assigned to that task',
  PurchaseOrderLine_order_product_workOrder_key: 'That part is already in the order: change its quantity',
  DeliveryNote_organizationId_supplierId_reference_key: 'There is already a delivery note from that supplier with that number',
  SupplierInvoice_organizationId_supplierId_number_key: 'There is already an invoice from that supplier with that number',
  SupplierInvoiceLine_organizationId_deliveryNoteId_key: 'That delivery note is already in an invoice',
  Invoice_one_per_intervention: 'That job has already been invoiced',
  MachineInterventionSignature_organizationId_interventionId_key: 'The job sheet is already signed',
  Invoice_one_per_installment: 'That instalment has already been invoiced',
  Customer_organizationId_taxId_key: 'There is already a customer with that tax ID',
  Supplier_organizationId_taxId_key: 'There is already a supplier with that tax ID',
  Supplier_organizationId_lower_name_key: 'There is already a supplier with that name',
  Supplier_organizationId_name_key: 'There is already a supplier with that name',
  Product_organizationId_barcode_key: 'There is already a product with that barcode',
  Product_organizationId_sku_key: 'There is already a product with that SKU',
  Vehicle_organizationId_plate_key: 'There is already a vehicle with that number plate',
  Vehicle_organizationId_vin_key: 'There is already a vehicle with that VIN',
  Vehicle_organizationId_serial_key: 'There is already a machine of that make with that serial number',
  CourtesyVehicle_organizationId_plate_key: 'There is already a courtesy car with that number plate',
  CourtesyVehicle_organizationId_vin_key: 'There is already a courtesy car with that VIN',
  Machine_organizationId_code_key: 'There is already a machine with that fleet number',
  Machine_organizationId_serialNumber_key: 'There is already a machine with that serial number',
  Employee_organizationId_code_key: 'There is already an employee with that code',
  WorkOrderSignature_organizationId_workOrderId_kind_key: 'That signature has already been collected in the work order',
  BillingRecord_organizationId_sequence_key: 'Another issue has taken the VeriFactu record: try again',
  BillingRecord_chain_key: 'Another issue has taken the VeriFactu record: try again',
  MessageTemplate_default_key: 'There is already a default template for that notice, channel and language',
};

/** Uniqueness (P2002), foreign key on delete (P2003), exclusion (23P01) and insufficient stock (CHECK 23514) are a 409, not a 500. */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const answer = toConflict(error) ?? error;
    // In an AI tool there is no response to write: the error goes up and the model reads its message.
    if (host.getType() !== 'http') throw answer;
    super.catch(answer, host);
  }
}

function toConflict(error: Prisma.PrismaClientKnownRequestError): ConflictException | null {
  const cause = (error.meta?.driverAdapterError as { cause?: { originalCode?: string; originalMessage?: string; constraint?: { index?: string } } })?.cause;
  if (error.code === 'P2002') {
    const index = cause?.constraint?.index ?? /"([^"]+)"/.exec(cause?.originalMessage ?? '')?.[1] ?? '';
    return new ConflictException(UNIQUE_MESSAGES[index] ?? 'A record with that data already exists in this workshop');
  }
  // P2003: some row uses it (FK with onDelete: Restrict), so it cannot be deleted.
  if (error.code === 'P2003') {
    return new ConflictException('It cannot be deleted: some records use it. Deactivate it, or delete what depends on it first');
  }
  if (cause?.originalCode === '23P01') {
    const constraint = /"([^"]+)"/.exec(cause.originalMessage ?? '')?.[1] ?? '';
    return new ConflictException(EXCLUSION_MESSAGES[constraint] ?? 'It overlaps another record');
  }
  // StockBalance CHECK: negative available or physical stock.
  if (cause?.originalCode === '23514' && cause.originalMessage?.includes('StockBalance')) {
    return new ConflictException('There is not enough stock available');
  }
  if (cause?.originalCode === '23514' && cause.originalMessage?.includes('PurchaseOrderLine')) {
    return new ConflictException('You cannot receive more than was ordered');
  }
  if (cause?.originalCode === '23514' && cause.originalMessage?.includes('CourtesyLoan')) {
    return new ConflictException('Invalid loan dates, kilometres or fuel');
  }
  return null;
}
