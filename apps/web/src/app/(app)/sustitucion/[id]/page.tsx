import { BackLink } from "@/components/back-link";
import { Suspense } from "react";
import { CourtesyVehicleActions } from "@/components/entity-actions";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import {
  can,
  FUEL_LEVELS,
  type CourtesyLoanDto,
  type CourtesyVehicleDto,
  type Page,
} from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Forbidden } from "@/components/list-page";
import { Plate } from "@/components/plate";
import { CourtesyLoansTable, CourtesyStateBadge, useFuelLabel } from "@/components/courtesy";
import { Fact, Facts, SectionTitle } from "@/components/section";
import { numberFormat } from "@/lib/current-locale";
import { apiGet, ApiError, getMe } from "@/lib/api.server";
import { formatDateTime, toLocalInput } from "@/lib/format";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("courtesyVehicle");

const km = numberFormat();

export default async function CourtesyVehiclePage({ params }: PageProps<"/sustitucion/[id]">) {
  const t = await getTranslations("courtesy");
  return (
    <section className="grid gap-6">
      <BackLink href="/sustitucion">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <CourtesyVehicle params={params} />
      </Suspense>
    </section>
  );
}

async function CourtesyVehicle({ params }: Pick<PageProps<"/sustitucion/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const t = await getTranslations("courtesy");
  const fuelType = await getTranslations("enums.fuelType");
  if (!can(me, "courtesy.view")) return <Forbidden what="courtesy" />;

  let vehicle: CourtesyVehicleDto;
  try {
    vehicle = await apiGet<CourtesyVehicleDto>(`/courtesy-vehicles/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const timeZone = me.organization.timezone;
  const manage = can(me, "courtesy.manage");
  const lend = can(me, "courtesy.lend") && vehicle.state === "AVAILABLE";
  const history = await apiGet<Page<CourtesyLoanDto>>(`/courtesy-loans?${new URLSearchParams({ courtesyVehicleId: vehicle.id, open: "false", pageSize: "50" })}`);
  const loan = vehicle.currentLoan;
  const fuelOptions = FUEL_LEVELS.map((n) => ({ value: String(n), label: t(`fuelLevels.${n}`) }));

  const details: [string, string][] = [
    [t("year"), vehicle.year?.toString() ?? "—"],
    [t("odometer"), `${km.format(vehicle.odometer)} km`],
    [t("fuelType"), vehicle.fuelType ? fuelType(vehicle.fuelType) : "—"],
    [t("vinShort"), vehicle.vin ?? "—"],
  ];

  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <h1 className="text-2xl">
            <Plate plate={vehicle.plate} className="h-9 text-xl [&>span:first-child]:w-5 [&>span:first-child]:text-[10px] [&>span:last-child]:px-3" />
          </h1>
          <p className="text-muted-foreground">
            {vehicle.make} {vehicle.model}
          </p>
        </div>
        <CourtesyStateBadge state={vehicle.state} overdue={loan?.overdue} />
      </div>

      <Facts>
        {details.map(([label, value]) => (
          <Fact key={label} label={label}>{value}</Fact>
        ))}
        {vehicle.notes && (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">{t("notes")}</dt>
            <dd className="whitespace-pre-line">{vehicle.notes}</dd>
          </div>
        )}
      </Facts>

      {loan && <CurrentLoan loan={loan} timeZone={timeZone} canLend={can(me, "courtesy.lend")} />}

      <div className="flex flex-wrap items-start gap-4">
        {lend && (
          <CreateForm
            endpoint="/courtesy-loans"
            schema="createCourtesyLoan"
            extra={{ courtesyVehicleId: vehicle.id }}
            timeZone={timeZone}
            title={t("lend")}
            openLabel={t("lendShort")}
            successText={t("lent")}
            fields={[
              ...(can(me, "workOrders.view")
                ? [
                    {
                      name: "workOrderId",
                      label: t("workOrder"),
                      type: "picker" as const,
                      wide: true,
                      hint: t("workOrderHint"),
                      picker: "workOrder" as const,
                    },
                  ]
                : []),
              {
                name: "customerId",
                label: t("customer"),
                type: "picker",
                wide: true,
                picker: "customer" as const,
              },
              { name: "expectedReturnAt", label: t("expectedReturn"), type: "datetime-local" },
              { name: "startOdometer", label: t("startOdometer"), type: "number", inputMode: "numeric", defaultValue: String(vehicle.odometer) },
              { name: "startFuel", label: t("startFuel"), type: "select", required: true, defaultValue: "100", options: fuelOptions },
              { name: "notes", label: t("loanNotes"), type: "textarea", wide: true, hint: t("loanNotesHint") },
            ]}
          />
        )}
        {manage && <CourtesyVehicleActions item={vehicle} detail />}
      </div>

      <div className="grid gap-4">
        <SectionTitle>{t("history")}</SectionTitle>
        <CourtesyLoansTable loans={history.items} timeZone={timeZone} showVehicle={false} empty={t("noHistory")} />
      </div>
    </>
  );
}

function CurrentLoan({ loan, timeZone, canLend }: { loan: CourtesyLoanDto; timeZone: string; canLend: boolean }) {
  const t = useTranslations("courtesy");
  const fuel = useFuelLabel();
  const fuelOptions = FUEL_LEVELS.map((n) => ({ value: String(n), label: t(`fuelLevels.${n}`) }));
  const rows: [string, React.ReactNode][] = [
    [
      t("customer"),
      <Link key="c" href={`/clientes/${loan.customerId}`} className="underline-offset-4 hover:underline">
        {loan.customerName}
      </Link>,
    ],
    [
      t("workOrder"),
      loan.workOrderId ? (
        <Link key="w" href={`/ordenes/${loan.workOrderId}`} className="font-mono underline-offset-4 hover:underline">
          {loan.workOrderCode}
        </Link>
      ) : (
        "—"
      ),
    ],
    [t("startAt"), formatDateTime(loan.startAt, timeZone)],
    [t("expectedReturn"), loan.expectedReturnAt ? formatDateTime(loan.expectedReturnAt, timeZone) : t("noExpectedReturn")],
    [t("startOdometer"), `${km.format(loan.startOdometer)} km`],
    [t("startFuel"), fuel(loan.startFuel)],
    [t("openedBy"), loan.openedByName],
  ];
  return (
    <section className="grid max-w-3xl gap-4 rounded-xl bg-card p-5 ring-1 ring-border">
      <SectionTitle>{t("currentLoan")}</SectionTitle>
      {loan.overdue && (
        <Alert>
          <TriangleAlert strokeWidth={1.5} aria-hidden />
          <AlertDescription>{t("overdueWarning")}</AlertDescription>
        </Alert>
      )}
      <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <Fact key={label} label={label}>{value}</Fact>
        ))}
        {loan.notes && (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">{t("loanNotes")}</dt>
            <dd className="whitespace-pre-line">{loan.notes}</dd>
          </div>
        )}
      </dl>
      {canLend && (
        <div className="flex flex-wrap items-start gap-4">
          <CreateForm
            endpoint={`/courtesy-loans/${loan.id}/return`}
            schema="returnCourtesyLoan"
            timeZone={timeZone}
            title={t("giveBack")}
            openLabel={t("giveBackShort")}
            successText={t("returned")}
            fields={[
              { name: "endOdometer", label: t("endOdometer"), type: "number", inputMode: "numeric", required: true, hint: t("endOdometerHint", { km: km.format(loan.startOdometer) }) },
              { name: "endFuel", label: t("endFuel"), type: "select", required: true, defaultValue: String(loan.startFuel), options: fuelOptions },
              { name: "returnedAt", label: t("returnedAt"), type: "datetime-local", hint: t("returnedAtHint") },
              { name: "returnNotes", label: t("returnNotes"), type: "textarea", wide: true, hint: t("returnNotesHint") },
            ]}
          />
          <CreateForm
            method="PATCH"
            endpoint={`/courtesy-loans/${loan.id}`}
            schema="updateCourtesyLoan"
            timeZone={timeZone}
            title={t("extend")}
            openLabel={t("extendShort")}
            openVariant="outline"
            successText={t("extended")}
            fields={[
              { name: "expectedReturnAt", label: t("expectedReturn"), type: "datetime-local", defaultValue: loan.expectedReturnAt ? toLocalInput(loan.expectedReturnAt, timeZone) : "" },
              { name: "notes", label: t("loanNotes"), type: "textarea", wide: true, defaultValue: loan.notes ?? "" },
            ]}
          />
        </div>
      )}
    </section>
  );
}
