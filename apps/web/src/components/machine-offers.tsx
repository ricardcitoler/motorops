import Link from "next/link";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { MachineOfferStatus, MachineOfferSummaryDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { DotBadge, type Tone } from "@/components/dot-badge";
import { RowMenu } from "@/components/row-menu";
import { buttonVariants } from "@/components/ui/button";
import { addDays, formatDay } from "@/lib/format";

const TONES: Record<MachineOfferStatus, Tone> = { DRAFT: "idle", SENT: "wait", EXPIRED: "error", ACCEPTED: "done", REJECTED: "off" };

export function OfferStatusBadge({ status }: { status: MachineOfferStatus }) {
  const t = useTranslations("enums.machineOfferStatus");
  return <DotBadge tone={TONES[status]}>{t(status)}</DotBadge>;
}

const isOpen = (o: { status: MachineOfferStatus }) => o.status === "DRAFT" || o.status === "SENT" || o.status === "EXPIRED";

/** Record a call or visit and when to call again. */
export async function OfferContactForm({ offer: o, today, primary }: { offer: MachineOfferSummaryDto; today: string; primary?: boolean }) {
  const t = await getTranslations("offers");
  return (
    <CreateForm
      endpoint={`/machine-offers/${o.id}/contacts`}
      schema="machineOfferContact"
      title={t("contactTitle", { customer: o.customerName })}
      openLabel={t("contactNew")}
      openVariant={primary ? "default" : "outline"}
      successText={t("contactSaved")}
      fields={[
        { name: "text", label: t("contactText"), type: "textarea", required: true, wide: true },
        { name: "nextContactOn", label: t("nextContact"), hint: t("nextContactHint"), type: "date", defaultValue: addDays(today, 7) },
      ]}
    />
  );
}

/** Copy and, as a draft, delete: they work the same in the row and on the page. */
export async function OfferActions({ offer: o, detail }: { offer: MachineOfferSummaryDto; detail?: boolean }) {
  const t = await getTranslations("offers");
  return (
    <>
      <ActionButton method="POST" path={`/machine-offers/${o.id}/duplicate`} label={t("duplicate")} redirectTo="/ofertas/{id}" successText={t("duplicated")} />
      {o.status === "DRAFT" && (
        <ActionButton method="DELETE" path={`/machine-offers/${o.id}`} label={t("delete")} danger confirmText={t("deleteConfirm", { code: o.code })} redirectTo={detail ? "/ofertas" : undefined} successText={t("deleted")} />
      )}
    </>
  );
}

/** Offers with their actions: the list and the customer's page (`showCustomer` = false). */
export async function OffersTable({ offers, manage, today, empty, showCustomer = true }: { offers: MachineOfferSummaryDto[]; manage: boolean; today: string; empty: string; showCustomer?: boolean }) {
  const t = await getTranslations("offers");
  // Sorting only in the list: the customer's page does not read the order from the URL.
  const sortable = (field: string) => (showCustomer ? field : undefined);
  return (
    <DataTable
      rows={offers}
      rowKey={(o) => o.id}
      empty={empty}
      columns={[
        {
          header: t("offer"),
          sort: sortable("code"),
          cell: (o) => (
            <Link href={`/ofertas/${o.id}`} className="font-mono underline-offset-4 hover:underline">
              {o.code}
            </Link>
          ),
        },
        {
          header: t("customer"),
          sort: sortable("customer"),
          show: showCustomer,
          cell: (o) => (
            <Link href={`/clientes/${o.customerId}`} className="underline-offset-4 hover:underline">
              {o.customerName}
            </Link>
          ),
        },
        { header: t("machines"), className: "whitespace-normal", cell: (o) => o.machines.join(", ") },
        { header: t("status"), cell: (o) => <OfferStatusBadge status={o.status} /> },
        { header: t("validUntil"), sort: sortable("validUntil"), className: "tabular-nums", cell: (o) => formatDay(o.validUntil) },
        {
          header: t("nextContact"),
          sort: sortable("nextContactOn"),
          className: "tabular-nums",
          cell: (o) => o.nextContactOn && <span className={o.nextContactOn <= today ? "font-medium text-signal" : undefined}>{o.nextContactOn === today ? t("todayShort") : formatDay(o.nextContactOn)}</span>,
        },
        { header: t("createdByShort"), cell: (o) => o.createdByName },
        {
          header: "",
          kind: "actions",
          cell: (o) => (
            <RowMenu label={o.code}>
              {manage && isOpen(o) && <OfferContactForm offer={o} today={today} />}
              <a href={`/api/v1/machine-offers/${o.id}/pdf`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
                {t("viewPdf")}
              </a>
              {manage && <OfferActions offer={o} />}
            </RowMenu>
          ),
        },
      ]}
    />
  );
}
