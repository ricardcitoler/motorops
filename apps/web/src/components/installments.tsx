import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { can, type ContractDto, type InstallmentDto, type InvoiceSummaryDto, type MeResponse, type Page } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { PaymentBadge } from "@/components/billing";
import { DataTable } from "@/components/data-table";
import { SectionTitle } from "@/components/section";
import { apiGet } from "@/lib/api.server";
import { eur, formatDay } from "@/lib/format";

/** Instalments of a contract: those due to be invoiced and the invoices already made. */
export async function Installments({ contract: c, me }: { contract: ContractDto; me: MeResponse }) {
  if (!can(me, "billing.view") || (c.status !== "ACTIVE" && c.status !== "CLOSED")) return null;
  const [t, due, invoices] = await Promise.all([
    getTranslations("installments"),
    apiGet<InstallmentDto[]>(`/contract-installments?contractId=${c.id}`),
    apiGet<Page<InvoiceSummaryDto>>(`/invoices?fleetContractId=${c.id}&pageSize=100`),
  ]);
  const range = (p: { start: string; end: string }) => (p.start === p.end ? formatDay(p.start) : t("range", { start: formatDay(p.start), end: formatDay(p.end) }));
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <SectionTitle count={due.length}>{t("title")}</SectionTitle>
        <p className="text-sm text-muted-foreground">{c.financeCompany ? t("financed", { name: c.financeCompany }) : t("hint")}</p>
      </div>
      {!c.financeCompany && (
        <DataTable
          label={t("due")}
          rows={due}
          rowKey={(p) => p.start}
          empty={t("none")}
          columns={[
            { header: t("period"), className: "tabular-nums", cell: range },
            { header: t("amount"), kind: "number", cell: (p) => eur.format(Number(p.amount)) },
            {
              header: "",
              kind: "actions",
              show: can(me, "invoices.manage"),
              cell: (p) => (
                <ActionButton method="POST" path="/contract-installments/invoices" body={{ contractId: c.id, start: p.start }} label={t("bill")} icon="file" redirectTo="/facturas/{id}" successText={t("billed")} />
              ),
            },
          ]}
        />
      )}
      {invoices.items.length > 0 && (
        <DataTable
          label={t("invoices")}
          rows={invoices.items}
          rowKey={(i) => i.id}
          columns={[
            {
              header: t("invoice"),
              cell: (i) => (
                <Link href={`/facturas/${i.id}`} className="font-mono underline-offset-4 hover:underline">
                  {i.code}
                </Link>
              ),
            },
            { header: t("period"), className: "tabular-nums", cell: (i) => i.installment && range(i.installment) },
            { header: t("total"), kind: "number", cell: (i) => eur.format(Number(i.total)) },
            { header: t("status"), cell: (i) => <PaymentBadge status={i.paymentStatus} /> },
          ]}
        />
      )}
    </div>
  );
}
