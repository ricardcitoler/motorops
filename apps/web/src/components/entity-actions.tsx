import { vehicleTag } from "@motorops/shared";
import { useTranslations } from "next-intl";
import type { CatalogModelDto, CourtesyVehicleDto, CustomerDto, DeliveryNoteSummaryDto, EmployeeDto, JobTemplateSummaryDto, MachineDto, ProductDto, PurchaseOrderSummaryDto, SupplierDto, SupplierInvoiceSummaryDto, VehicleDto, WorkOrderSummaryDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm, type Field } from "@/components/create-form";
import { courtesyVehicleFields, customerFields, deliveryNoteEditFields, employeeFields, jobTemplateFields, productFields, purchaseOrderFields, supplierInvoiceFields, vehicleFields, workOrderFields } from "@/lib/entity-fields";
import { supplierFields } from "@/lib/supplier-fields";

/**
 * Edit, retire and delete for each entity. Used by the record page (`detail`, which goes back to the list on delete)
 * and by each list row's menu (`RowMenu`): same actions and same forms in both places.
 */
type Props<T> = { item: T; detail?: boolean };

export function CustomerActions({ item: c, detail }: Props<CustomerDto>) {
  const t = useTranslations("customers");
  return (
    <>
      <CreateForm method="PATCH" endpoint={`/customers/${c.id}`} schema="updateCustomer" title={t("edit")} openLabel={t("editShort")} openVariant="outline" successText={t("updated")} fields={customerFields(t, c)} />
      <ActionButton
        method="DELETE"
        path={`/customers/${c.id}`}
        label={t("delete")}
        danger
        confirmText={t("deleteConfirm", { name: c.name })}
        redirectTo={detail ? "/clientes" : undefined}
        successText={t("deleted")}
      />
    </>
  );
}

export function VehicleActions({ item: v, detail }: Props<VehicleDto>) {
  const t = useTranslations("vehicles");
  return (
    <>
      <CreateForm method="PATCH" endpoint={`/vehicles/${v.id}`} schema="updateVehicle" extra={{ kind: v.kind }} title={t("edit")} openLabel={t("editShort")} openVariant="outline" successText={t("updated")} fields={vehicleFields(t, v)} />
      <ActionButton
        method="DELETE"
        path={`/vehicles/${v.id}`}
        label={v.kind === "MACHINE" ? t("deleteMachine") : t("delete")}
        danger
        confirmText={t("deleteConfirm", { plate: vehicleTag(v) })}
        redirectTo={detail ? "/vehiculos" : undefined}
        successText={t("deleted")}
      />
    </>
  );
}

export function EmployeeActions({ item: e }: Props<EmployeeDto>) {
  const t = useTranslations("employees");
  return (
    <>
      <CreateForm method="PATCH" endpoint={`/employees/${e.id}`} schema="updateEmployee" title={t("edit", { name: e.name })} openLabel={t("editShort")} openVariant="outline" successText={t("saved")} fields={employeeFields(t, e)} />
      {e.active ? (
        <ActionButton method="PATCH" path={`/employees/${e.id}`} body={{ active: false }} label={t("deactivate")} danger confirmText={t("deactivateConfirm", { name: e.name })} />
      ) : (
        <ActionButton method="PATCH" path={`/employees/${e.id}`} body={{ active: true }} label={t("reactivate")} icon="restore" variant="ghost" />
      )}
      <ActionButton method="DELETE" path={`/employees/${e.id}`} label={t("delete")} danger confirmText={t("deleteConfirm", { name: e.name })} successText={t("deleted")} />
    </>
  );
}

export function ProductActions({ item: p, detail }: Props<ProductDto>) {
  const t = useTranslations("inventory");
  return (
    <>
      <CreateForm method="PATCH" endpoint={`/products/${p.id}`} schema="updateProduct" title={t("edit")} openLabel={t("editShort")} openVariant="outline" successText={t("updated")} fields={productFields(t, p)} />
      {p.active ? (
        <ActionButton method="PATCH" path={`/products/${p.id}`} body={{ active: false }} label={t("deactivate")} danger confirmText={t("deactivateConfirm", { sku: p.sku })} />
      ) : (
        <ActionButton method="PATCH" path={`/products/${p.id}`} body={{ active: true }} label={t("reactivate")} icon="restore" />
      )}
      <ActionButton
        method="DELETE"
        path={`/products/${p.id}`}
        label={t("delete")}
        danger
        confirmText={t("deleteConfirm", { sku: p.sku })}
        redirectTo={detail ? "/inventario" : undefined}
        successText={t("deleted")}
      />
    </>
  );
}

export function JobTemplateActions({ item: j, detail }: Props<JobTemplateSummaryDto>) {
  const t = useTranslations("jobTemplates");
  return (
    <>
      <CreateForm method="PATCH" endpoint={`/job-templates/${j.id}`} schema="updateJobTemplate" title={t("edit")} openLabel={t("editShort")} openVariant="outline" successText={t("updated")} fields={jobTemplateFields(t, j)} />
      <ActionButton
        method="DELETE"
        path={`/job-templates/${j.id}`}
        label={t("delete")}
        danger
        confirmText={t("deleteConfirm", { name: j.name })}
        redirectTo={detail ? "/trabajos-predefinidos" : undefined}
        successText={t("deleted")}
      />
    </>
  );
}

export function SupplierActions({ item: s, detail }: Props<SupplierDto>) {
  const t = useTranslations("suppliers");
  const tf = useTranslations("supplierFields");
  return (
    <>
      <CreateForm method="PATCH" endpoint={`/suppliers/${s.id}`} schema="updateSupplier" title={t("edit")} openLabel={t("editShort")} openVariant="outline" successText={t("updated")} fields={supplierFields(tf, s)} />
      <ActionButton
        method="PATCH"
        path={`/suppliers/${s.id}`}
        body={{ active: !s.active }}
        label={s.active ? t("deactivate") : t("reactivate")}
        danger={s.active}
        icon={s.active ? undefined : "restore"}
        confirmText={s.active ? t("deactivateConfirm", { name: s.name }) : undefined}
      />
      <ActionButton
        method="DELETE"
        path={`/suppliers/${s.id}`}
        label={t("delete")}
        danger
        confirmText={t("deleteConfirm", { name: s.name })}
        redirectTo={detail ? "/proveedores" : undefined}
        successText={t("deleted")}
      />
    </>
  );
}

export function CourtesyVehicleActions({ item: v, detail }: Props<CourtesyVehicleDto>) {
  const t = useTranslations("courtesy");
  const fuel = useTranslations("enums.fuelType");
  const status = useTranslations("enums.courtesyStatus");
  return (
    <>
      <CreateForm
        method="PATCH"
        endpoint={`/courtesy-vehicles/${v.id}`}
        schema="updateCourtesyVehicle"
        title={t("edit")}
        openLabel={t("editShort")}
        openVariant="outline"
        successText={t("updated")}
        fields={courtesyVehicleFields(t, fuel as (v: string) => string, status as (v: string) => string, v)}
      />
      <ActionButton
        method="DELETE"
        path={`/courtesy-vehicles/${v.id}`}
        label={t("delete")}
        danger
        confirmText={t("deleteConfirm", { plate: v.plate })}
        redirectTo={detail ? "/sustitucion" : undefined}
        successText={t("deleted")}
      />
    </>
  );
}

/** The fields come ready-made (`machineFields`): their enum translations are loaded on the page. */
export function MachineActions({ item: m, fields, detail }: Props<MachineDto> & { fields: Field[] }) {
  const t = useTranslations("fleet");
  const status = (value: "AVAILABLE" | "MAINTENANCE" | "RETIRED", label: string, extra: { danger?: boolean; confirmText?: string } = {}) => (
    <ActionButton method="PATCH" path={`/fleet/machines/${m.id}`} body={{ status: value }} label={label} successText={t("statusChanged")} {...extra} />
  );
  return (
    <>
      <CreateForm method="PATCH" endpoint={`/fleet/machines/${m.id}`} schema="updateMachine" title={t("edit")} openLabel={t("editShort")} openVariant="outline" successText={t("updated")} fields={fields} />
      {(m.status === "REVIEW" || m.status === "MAINTENANCE" || m.status === "RETIRED") && status("AVAILABLE", t(m.status === "REVIEW" ? "reviewed" : "toAvailable"))}
      {(m.status === "AVAILABLE" || m.status === "REVIEW") && status("MAINTENANCE", t("toMaintenance"))}
      {(m.status === "AVAILABLE" || m.status === "REVIEW" || m.status === "MAINTENANCE") && status("RETIRED", t("retire"), { danger: true, confirmText: t("retireConfirm", { code: m.code }) })}
      <ActionButton
        method="DELETE"
        path={`/fleet/machines/${m.id}`}
        label={t("delete")}
        danger
        confirmText={t("deleteConfirm", { code: m.code })}
        redirectTo={detail ? "/flota" : undefined}
        successText={t("deleted")}
      />
    </>
  );
}

export function WorkOrderEdit({ item: w, timeZone }: Props<WorkOrderSummaryDto> & { timeZone: string }) {
  const t = useTranslations("workOrders");
  const priority = useTranslations("enums.priority");
  return (
    <CreateForm
      method="PATCH"
      endpoint={`/work-orders/${w.id}`}
      schema="updateWorkOrder"
      title={t("edit", { code: w.code })}
      openLabel={t("editShort")}
      openVariant="outline"
      successText={t("updated")}
      timeZone={timeZone}
      fields={workOrderFields(t, priority as (v: string) => string, timeZone, w)}
    />
  );
}

export function DeliveryNoteActions({ item: n }: Props<DeliveryNoteSummaryDto>) {
  const t = useTranslations("deliveryNotes");
  return (
    <CreateForm
      method="PATCH"
      endpoint={`/delivery-notes/${n.id}`}
      schema="updateDeliveryNote"
      title={t("edit", { code: n.code })}
      openLabel={t("editShort")}
      openVariant="outline"
      successText={t("updated")}
      fields={deliveryNoteEditFields(t, n)}
    />
  );
}

/** Draft: edit and delete. Registered and without payments: back to draft. */
export function SupplierInvoiceActions({ item: i, detail }: Props<SupplierInvoiceSummaryDto>) {
  const t = useTranslations("supplierInvoices");
  const path = `/supplier-invoices/${i.id}`;
  if (i.status === "POSTED") {
    return Number(i.paid) === 0 ? (
      <ActionButton method="POST" path={`${path}/reopen`} label={t("reopen")} icon="restore" confirmText={t("reopenConfirm", { number: i.number })} successText={t("reopened")} />
    ) : null;
  }
  return (
    <>
      <CreateForm
        method="PATCH"
        endpoint={path}
        schema="updateSupplierInvoice"
        title={t("edit", { number: i.number })}
        openLabel={t("editShort")}
        openVariant="outline"
        successText={t("updated")}
        fields={supplierInvoiceFields(t, i.issueDate, i)}
      />
      <ActionButton
        method="DELETE"
        path={path}
        label={t("delete")}
        danger
        confirmText={t("deleteConfirm", { number: i.number })}
        redirectTo={detail ? "/compras/facturas" : undefined}
        successText={t("deleted")}
      />
    </>
  );
}

export function PurchaseOrderActions({ item: o, timeZone }: Props<PurchaseOrderSummaryDto> & { timeZone: string }) {
  const t = useTranslations("purchases");
  return (
    <>
      {o.status === "DRAFT" && (
        <CreateForm
          method="PATCH"
          endpoint={`/purchase-orders/${o.id}`}
          schema="updatePurchaseOrder"
          timeZone={timeZone}
          title={t("edit", { code: o.code })}
          openLabel={t("editShort")}
          openVariant="outline"
          successText={t("updated")}
          fields={purchaseOrderFields(t, timeZone, o)}
        />
      )}
      {(o.status === "DRAFT" || o.status === "SENT") && (
        <ActionButton method="POST" path={`/purchase-orders/${o.id}/cancel`} label={t("cancelOrder")} danger confirmText={t("cancelConfirm", { code: o.code })} />
      )}
    </>
  );
}

/** The fields come ready-made (`catalogFields`), as with machines. */
export function CatalogModelActions({ item: m, fields, detail }: Props<CatalogModelDto> & { fields: Field[] }) {
  const t = useTranslations("catalog");
  return (
    <>
      <CreateForm method="PATCH" endpoint={`/catalog/models/${m.id}`} schema="updateCatalogModel" title={t("edit")} openLabel={t("editShort")} openVariant="outline" successText={t("updated")} fields={fields} />
      <ActionButton
        method="DELETE"
        path={`/catalog/models/${m.id}`}
        label={t("delete")}
        danger
        confirmText={t("deleteConfirm", { name: `${m.brand} ${m.model}` })}
        redirectTo={detail ? "/catalogo" : undefined}
        successText={t("deleted")}
      />
    </>
  );
}
