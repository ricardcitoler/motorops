import type { NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import writeExcelFile, { type Cell, type Row } from "write-excel-file/node";
import { PAYMENT_METHODS, quarterOf, sumMoney, sumTaxes, zonedToUtc, type AdvisorExportDto, type TaxBreakdown } from "@motorops/shared";
import { apiGet, ApiError, getMe } from "@/lib/api.server";

const text = (value: string | null | undefined): Cell => (value ? { type: String, value } : null);
const head = (value: string): Cell => ({ type: String, value, fontWeight: "bold" });
const headers = (...values: string[]): Row => values.map(head);
// The amount travels as exact text; only here, inside the Excel file, is it a number.
const money = (value: string, bold = false): Cell => ({ type: Number, value: Number(value), format: "#,##0.00", ...(bold && { fontWeight: "bold" as const }) });
const rate = (value: string): Cell => ({ type: Number, value: Number(value), format: "0.##" });
const day = (value: string): Cell => ({ type: Date, value: new Date(`${value}T00:00:00Z`), format: "dd/mm/yyyy" });
const widths = (...values: number[]) => values.map((width) => ({ width }));

/** The quarter for the accountant in one Excel file: summary, issued, received and payments. Permissions are the API's. */
export async function GET(request: NextRequest) {
  const asked = request.nextUrl.searchParams.get("trimestre") ?? "";
  if (!/^\d{4}-(01|04|07|10)-01$/.test(asked)) return new Response(null, { status: 400 });
  const { from, to, quarter, year } = quarterOf(asked);
  const [me, t, tc, tm] = await Promise.all([getMe(), getTranslations("advisorExport"), getTranslations(), getTranslations("enums.paymentMethod")]);
  const instant = (date: string) => zonedToUtc(`${date}T00:00`, me.organization.timezone);

  let data: AdvisorExportDto;
  try {
    data = await apiGet<AdvisorExportDto>(`/reports/advisor-export?${new URLSearchParams({ from: instant(from), to: instant(to) })}`);
  } catch (error) {
    if (error instanceof ApiError) return new Response(null, { status: error.status });
    throw error;
  }

  const net = tc("export.net");
  const tax = tc("export.tax");
  // One row per invoice and VAT rate: that way each column can be added up and filtered.
  const taxCells = (x: TaxBreakdown) => [money(x.base), rate(x.rate), money(x.tax), money(sumMoney([x.base, x.tax]))];
  const taxHeaders = [net, t("rate"), tax, t("total")];

  const totals = (title: string, invoices: { taxes: TaxBreakdown[] }[]): Row[] => {
    const rows = sumTaxes(invoices.flatMap((i) => i.taxes));
    const base = sumMoney(rows.map((r) => r.base));
    const quota = sumMoney(rows.map((r) => r.tax));
    return [
      headers(title, net, tax, t("total")),
      ...rows.map((r): Row => [rate(r.rate), money(r.base), money(r.tax), money(sumMoney([r.base, r.tax]))]),
      [head(t("total")), money(base, true), money(quota, true), money(sumMoney([base, quota]), true)],
      [],
    ];
  };

  const { issued, received, payments } = data;
  const summary: Row[] = [
    [head(me.organization.name)],
    [text(t("period")), text(t("option", { quarter, year: String(year) }))],
    [],
    ...totals(`${t("issued")} · ${t("rate")}`, issued),
    ...(received ? totals(`${t("received")} · ${t("rate")}`, received) : [[text(t("noPurchases"))], []]),
    ...(data.receivedDrafts ? [[text(t("drafts", { n: data.receivedDrafts }))], []] : []),
    headers(t("payments"), t("amount")),
    ...PAYMENT_METHODS.map((method) => ({ method, rows: payments.filter((p) => p.method === method) }))
      .filter(({ rows }) => rows.length)
      .map(({ method, rows }): Row => [text(tm(method)), money(sumMoney(rows.map((p) => p.amount)))]),
    [head(t("total")), money(sumMoney(payments.map((p) => p.amount)), true)],
  ];

  const file = await writeExcelFile([
    { sheet: t("summary"), data: summary, columns: widths(38, 26, 14, 14) },
    {
      sheet: t("issued"),
      stickyRowsCount: 1,
      columns: widths(16, 12, 34, 14, 16, 14, 16, 12, 12),
      data: [
        headers(tc("invoices.number"), tc("invoices.date"), tc("invoices.customer"), tc("customers.taxId"), t("rectifies"), ...taxHeaders),
        ...issued.flatMap((i) => i.taxes.map((x): Row => [text(i.code), day(i.date), text(i.customerName), text(i.customerTaxId), text(i.rectifies), ...taxCells(x)])),
      ],
    },
    ...(received
      ? [
          {
            sheet: t("received"),
            stickyRowsCount: 1,
            columns: widths(18, 12, 34, 14, 14, 16, 12, 12),
            data: [
              headers(tc("invoices.number"), tc("invoices.date"), tc("purchases.supplier"), tc("customers.taxId"), ...taxHeaders),
              ...received.flatMap((i) => i.taxes.map((x): Row => [text(i.number), day(i.date), text(i.supplierName), text(i.supplierTaxId), ...taxCells(x)])),
            ],
          },
        ]
      : []),
    {
      sheet: t("payments"),
      stickyRowsCount: 1,
      columns: widths(12, 16, 34, 14, 16, 12, 40),
      data: [
        headers(tc("invoices.date"), t("invoice"), tc("invoices.customer"), tc("customers.taxId"), tc("invoices.paymentMethod"), t("amount"), t("remark")),
        ...payments.map((p): Row => [day(p.date), text(p.invoiceCode), text(p.customerName), text(p.customerTaxId), text(tm(p.method)), money(p.amount), text(p.note)]),
      ],
    },
  ]).toBuffer();

  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="gestoria-${year}-T${quarter}.xlsx"; filename*=UTF-8''${encodeURIComponent(`${t("file", { year: String(year), quarter })}.xlsx`)}`,
      "Cache-Control": "no-store",
    },
  });
}
