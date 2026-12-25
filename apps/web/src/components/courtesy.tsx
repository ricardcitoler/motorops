import Link from "next/link";
import { useTranslations } from "next-intl";
import type { CourtesyLoanDto, CourtesyState, CourtesyVehicleDto } from "@motorops/shared";
import { CourtesyVehicleActions } from "@/components/entity-actions";
import { RowMenu } from "@/components/row-menu";
import { DataTable } from "@/components/data-table";
import { DotBadge, type Tone } from "@/components/dot-badge";
import { Plate } from "@/components/plate";
import { numberFormat } from "@/lib/current-locale";
import { formatDateTime } from "@/lib/format";

const km = numberFormat();

/** On loan is painted in graphite (in use); a delay, in orange: it is waiting for someone to return it. */
const STATE_TONES: Record<CourtesyState, Tone> = { AVAILABLE: "done", ON_LOAN: "busy", MAINTENANCE: "idle", RETIRED: "off" };

export function CourtesyStateBadge({ state, overdue = false }: { state: CourtesyState; overdue?: boolean }) {
  const t = useTranslations("enums.courtesyState");
  const c = useTranslations("courtesy");
  return overdue ? <DotBadge tone="wait">{c("overdue")}</DotBadge> : <DotBadge tone={STATE_TONES[state]}>{t(state)}</DotBadge>;
}

/** Fuel or battery level: the web app's have a name (¼, ½…), the rest in %. */
export function useFuelLabel() {
  const t = useTranslations("courtesy.fuelLevels");
  return (n: number | null) => {
    if (n === null) return null;
    const key = String(n);
    return key === "0" || key === "25" || key === "50" || key === "75" || key === "100" ? t(key) : `${n} %`;
  };
}

/** Box with a figure that filters the list when pressed. */
export function CourtesyStat({ label, value, detail, href, active }: { label: string; value: number; detail?: string; href: string; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className="grid content-between gap-3 rounded-xl bg-card p-4 ring-1 ring-border transition-colors hover:bg-muted/40 aria-[current=true]:ring-2 aria-[current=true]:ring-signal"
    >
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="grid gap-1">
        <p className="text-[28px] leading-none font-medium tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground">{detail ?? "\u00a0"}</p>
      </div>
    </Link>
  );
}

export function CourtesyVehiclesTable({ vehicles, timeZone, showCustomerLinks, manage }: { vehicles: CourtesyVehicleDto[]; timeZone: string; showCustomerLinks: boolean; manage: boolean }) {
  const t = useTranslations("courtesy");
  const fuel = useTranslations("enums.fuelType");
  return (
    <DataTable
      rows={vehicles}
      rowKey={(v) => v.id}
      columns={[
        {
          header: t("plate"),
          sort: "plate",
          cell: (v) => (
            <Link href={`/sustitucion/${v.id}`} className="rounded-[4px] transition-opacity hover:opacity-80">
              <Plate plate={v.plate} />
            </Link>
          ),
        },
        { header: t("vehicle"), sort: "model", cell: (v) => `${v.make} ${v.model}` },
        { header: t("state"), cell: (v) => <CourtesyStateBadge state={v.state} overdue={v.currentLoan?.overdue} /> },
        {
          header: t("heldBy"),
          cell: (v) =>
            v.currentLoan &&
            (showCustomerLinks ? (
              <Link href={`/clientes/${v.currentLoan.customerId}`} className="underline-offset-4 hover:underline">
                {v.currentLoan.customerName}
              </Link>
            ) : (
              v.currentLoan.customerName
            )),
        },
        {
          header: t("workOrder"),
          className: "font-mono text-xs",
          cell: (v) =>
            v.currentLoan?.workOrderId && (
              <Link href={`/ordenes/${v.currentLoan.workOrderId}`} className="underline-offset-4 hover:underline">
                {v.currentLoan.workOrderCode}
              </Link>
            ),
        },
        {
          header: t("expectedReturn"),
          className: (v) => (v.currentLoan?.overdue ? "font-medium text-signal" : undefined),
          cell: (v) => v.currentLoan?.expectedReturnAt && formatDateTime(v.currentLoan.expectedReturnAt, timeZone),
        },
        { header: t("odometer"), kind: "number", sort: "odometer", cell: (v) => km.format(v.odometer) },
        { header: t("fuelType"), cell: (v) => v.fuelType && fuel(v.fuelType) },
        {
          header: "",
          kind: "actions",
          show: manage,
          cell: (v) => (
            <RowMenu label={v.plate}>
              <CourtesyVehicleActions item={v} />
            </RowMenu>
          ),
        },
      ]}
    />
  );
}

/** Loan history: on the car's page (`showVehicle` false) or on that of a customer or work order. */
export function CourtesyLoansTable({ loans, timeZone, showVehicle, empty }: { loans: CourtesyLoanDto[]; timeZone: string; showVehicle: boolean; empty?: string }) {
  const t = useTranslations("courtesy");
  const fuel = useFuelLabel();
  return (
    <DataTable
      rows={loans}
      rowKey={(l) => l.id}
      empty={empty}
      columns={[
        {
          header: t("plate"),
          show: showVehicle,
          cell: (l) => (
            <Link href={`/sustitucion/${l.courtesyVehicleId}`} className="rounded-[4px] transition-opacity hover:opacity-80">
              <Plate plate={l.plate} />
            </Link>
          ),
        },
        {
          header: t("customer"),
          cell: (l) => (
            <Link href={`/clientes/${l.customerId}`} className="underline-offset-4 hover:underline">
              {l.customerName}
            </Link>
          ),
        },
        {
          header: t("workOrder"),
          className: "font-mono text-xs",
          cell: (l) =>
            l.workOrderId && (
              <Link href={`/ordenes/${l.workOrderId}`} className="underline-offset-4 hover:underline">
                {l.workOrderCode}
              </Link>
            ),
        },
        { header: t("startAt"), cell: (l) => formatDateTime(l.startAt, timeZone) },
        {
          header: t("returnedAt"),
          cell: (l) => (l.returnedAt ? formatDateTime(l.returnedAt, timeZone) : <CourtesyStateBadge state="ON_LOAN" overdue={l.overdue} />),
        },
        { header: t("distance"), kind: "number", cell: (l) => l.endOdometer !== null && `${km.format(l.endOdometer - l.startOdometer)} km` },
        { header: t("fuelOutBack"), cell: (l) => `${fuel(l.startFuel)} → ${fuel(l.endFuel) ?? "…"}` },
        { header: t("returnNotes"), className: "max-w-64 whitespace-normal text-muted-foreground", cell: (l) => l.returnNotes },
      ]}
    />
  );
}
