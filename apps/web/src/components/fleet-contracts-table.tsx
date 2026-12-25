import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CONTRACT_TRANSITIONS, type ContractDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { RowMenu } from "@/components/row-menu";
import { DataTable } from "@/components/data-table";
import { ContractStatusBadge } from "@/components/fleet";
import { editContractFields, fleetEnums } from "@/lib/fleet-fields";
import { eur, formatDay } from "@/lib/format";

/**
 * Fleet contracts with their actions (activate, edit, close, cancel) according to `CONTRACT_TRANSITIONS`.
 * Used by the contract list and by the machine's (`showMachine` = false) and customer's (`showCustomer` = false) pages.
 */
export async function FleetContractsTable({
  contracts,
  manage,
  today,
  empty,
  showMachine = true,
  showCustomer = true,
}: {
  contracts: ContractDto[];
  /** For the customer picker when editing a draft; null if the role does not manage contracts. */
  manage: boolean;
  /** Today in the workshop's time zone: flags the overdue active ones. */
  today: string;
  empty: string;
  showMachine?: boolean;
  showCustomer?: boolean;
}) {
  // Sorting only in the list: the machine's and customer's pages do not read the order from the URL.
  const sortable = (field: string) => (showMachine && showCustomer ? field : undefined);
  const [t, tf, te, e] = await Promise.all([getTranslations("fleetContracts"), getTranslations("fleetFields"), getTranslations("enums"), fleetEnums()]);
  /** What has no column of its own: finance company, deposit, purchase option, maintenance, hours and notes. */
  const extras = (c: ContractDto) =>
    [
      c.financeCompany && t("finance", { name: c.financeCompany }),
      c.deposit && t("deposit", { amount: eur.format(Number(c.deposit)) }),
      c.residualValue && t("residual", { amount: eur.format(Number(c.residualValue)) }),
      c.includesMaintenance && t("maintenance"),
      c.hourMeterStart !== null && c.hourMeterEnd !== null && t("hours", { n: c.hourMeterEnd - c.hourMeterStart }),
      c.notes,
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <DataTable
      rows={contracts}
      rowKey={(c) => c.id}
      empty={empty}
      columns={[
        {
          header: t("contract"),
          sort: sortable("code"),
          cell: (c) => (
            <Link href={`/flota/contratos/${c.id}`} className="font-mono underline-offset-4 hover:underline">
              {c.code}
            </Link>
          ),
        },
        {
          header: t("machine"),
          sort: sortable("machine"),
          show: showMachine,
          cell: (c) => (
            <Link href={`/flota/${c.machineId}`} className="underline-offset-4 hover:underline">
              <span className="font-mono">{c.machineCode}</span> <span className="text-muted-foreground">{c.machineLabel}</span>
            </Link>
          ),
        },
        {
          header: t("customer"),
          sort: sortable("customer"),
          show: showCustomer,
          cell: (c) => (
            <Link href={`/clientes/${c.customerId}`} className="underline-offset-4 hover:underline">
              {c.customerName}
            </Link>
          ),
        },
        {
          header: t("type"),
          cell: (c) => (
            <span>
              {te(`contractType.${c.type}`)}
              {extras(c) && <span className="block max-w-56 text-xs whitespace-normal text-muted-foreground">{extras(c)}</span>}
            </span>
          ),
        },
        { header: t("status"), cell: (c) => <ContractStatusBadge status={c.status} /> },
        {
          header: t("period"),
          sort: sortable("startDate"),
          className: "tabular-nums",
          cell: (c) => (
            <span>
              {c.endDate ? t("range", { start: formatDay(c.startDate), end: formatDay(c.endDate) }) : c.type === "SALE" ? formatDay(c.startDate) : t("from", { date: formatDay(c.startDate) })}
              {c.status === "ACTIVE" && c.endDate && c.endDate < today && <span className="ml-1 text-signal">· {t("overdue")}</span>}
            </span>
          ),
        },
        {
          header: t("amount"),
          sort: sortable("amount"),
          kind: "number",
          cell: (c) => (
            <span>
              {eur.format(Number(c.amount))} <span className="text-muted-foreground">{te(`billingPeriod.${c.billingPeriod}`)}</span>
              {c.billingPeriod !== "ONE_OFF" && c.expectedTotal && (
                <span className="block text-xs whitespace-nowrap text-muted-foreground">
                  {t("expectedTotal")}: {eur.format(Number(c.expectedTotal))}
                </span>
              )}
            </span>
          ),
        },
        {
          header: "",
          kind: "actions",
          show: manage,
          cell: (c) => {
            const can = CONTRACT_TRANSITIONS[c.status];
            const editable = c.status === "DRAFT" || (c.status === "ACTIVE" && c.type !== "SALE");
            return (
              <div className="flex justify-end gap-2">
                {can.includes("activate") && (
                  <ActionButton method="POST" path={`/fleet/contracts/${c.id}/activate`} label={t("activate")} variant="default" confirmText={t("activateConfirm", { code: c.code })} successText={t("activated")} />
                )}
                {(can.length > 0 || editable) && <RowMenu label={c.code}>
                {editable && (
                  <CreateForm
                    method="PATCH"
                    endpoint={`/fleet/contracts/${c.id}`}
                    schema="updateContract"
                    title={t("editTitle", { code: c.code })}
                    openLabel={t("edit")}
                    openVariant="outline"
                    successText={t("updated")}
                    fields={editContractFields(tf, e, c)}
                  />
                )}
                {can.includes("close") && (
                  <CreateForm
                    endpoint={`/fleet/contracts/${c.id}/close`}
                    icon={false}
                    schema="closeContract"
                    title={t("closeTitle", { code: c.code })}
                    openLabel={t("close")}
                    openVariant="outline"
                    successText={c.type === "SALE" ? t("closed") : t("closedReview")}
                    fields={
                      c.type === "SALE"
                        ? []
                        : [
                            { name: "endDate", label: t("closeEndDate"), hint: t("closeEndDateHint"), type: "date" },
                            { name: "hourMeterEnd", label: t("hourMeterEnd"), hint: t("hourMeterEndHint"), inputMode: "numeric" },
                          ]
                    }
                  />
                )}
                {can.includes("cancel") && (
                  <CreateForm
                    endpoint={`/fleet/contracts/${c.id}/cancel`}
                    icon={false}
                    schema="cancelContract"
                    title={t("cancelTitle", { code: c.code })}
                    openLabel={t("cancel")}
                    openVariant="outline"
                    successText={t("cancelled")}
                    fields={[{ name: "reason", label: t("reason"), type: "textarea", required: true, wide: true }]}
                  />
                )}
                </RowMenu>}
              </div>
            );
          },
        },
      ]}
    />
  );
}
