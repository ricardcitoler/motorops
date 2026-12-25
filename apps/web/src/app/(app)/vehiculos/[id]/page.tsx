import { BackLink } from "@/components/back-link";
import { Suspense } from "react";
import { numberFormat } from "@/lib/current-locale";
import { formatDay } from "@/lib/format";
import { VehicleActions } from "@/components/entity-actions";
import { appointmentFields, workOrderFields } from "@/lib/entity-fields";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, type Page, type VehicleDto, type WorkOrderSummaryDto } from "@motorops/shared";
import { Attachments } from "@/components/attachments";
import { CreateForm } from "@/components/create-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { TriangleAlert } from "lucide-react";
import { Forbidden } from "@/components/list-page";
import { WorkOrdersTable } from "@/components/work-orders";
import { apiGet, ApiError, getMe } from "@/lib/api.server";
import { MachineReviews } from "@/components/machine-reviews";
import { Plate } from "@/components/plate";
import { Fact, Facts, SectionTitle } from "@/components/section";
import { pageTitle } from "@/i18n/metadata";

export const generateMetadata = pageTitle("vehicle");

const km = numberFormat();

export default async function VehiclePage({ params }: PageProps<"/vehiculos/[id]">) {
  const t = await getTranslations("vehicles");
  return (
    <section className="grid gap-6">
      <BackLink href="/vehiculos">{t("title")}</BackLink>
      <Suspense fallback={<p className="text-muted-foreground">{t("loadingOne")}</p>}>
        <Vehicle params={params} />
      </Suspense>
    </section>
  );
}

async function Vehicle({ params }: Pick<PageProps<"/vehiculos/[id]">, "params">) {
  const { id } = await params;
  const me = await getMe();
  const t = await getTranslations("vehicles");
  if (!can(me, "vehicles.view")) return <Forbidden what="vehicleRecords" />;
  const [priority, tw, ta] = await Promise.all([getTranslations("enums.priority"), getTranslations("workOrders"), getTranslations("agenda")]);

  let vehicle: VehicleDto;
  try {
    vehicle = await apiGet<VehicleDto>(`/vehicles/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const history = can(me, "workOrders.view")
    ? await apiGet<Page<WorkOrderSummaryDto>>(`/work-orders?${new URLSearchParams({ vehicleId: id, pageSize: "50" })}`)
    : null;
  const timeZone = me.organization.timezone;

  const machine = vehicle.kind === "MACHINE";
  const details: [string, string][] = [
    [t("customer"), vehicle.customerName ?? "—"],
    [t("year"), vehicle.year?.toString() ?? "—"],
    [machine ? t("hours") : t("odometer"), vehicle.odometer === null ? "—" : km.format(vehicle.odometer)],
    [machine ? t("serial") : t("vinShort"), vehicle.vin ?? "—"],
    ...(machine ? [] : [[t("itvDueDate"), vehicle.itvDueDate ? formatDay(vehicle.itvDueDate) : "—"] as [string, string]]),
    [t("nextServiceDate"), vehicle.nextServiceDate ? formatDay(vehicle.nextServiceDate) : "—"],
  ];

  return (
    <>
      <div>
        <h1 className="text-2xl">
          <Plate plate={vehicle.plate} serial={vehicle.vin} className="h-9 text-xl [&>span:first-child]:w-5 [&>span:first-child]:text-[10px] [&>span:last-child]:px-3" />
        </h1>
        <p className="text-muted-foreground">
          {vehicle.make} {vehicle.model}
        </p>
      </div>
      {!vehicle.customerId && (
        <Alert className="max-w-xl">
          <TriangleAlert strokeWidth={1.5} aria-hidden />
          <AlertDescription>{machine ? t("noCustomerWarningMachine") : t("noCustomerWarning")}</AlertDescription>
        </Alert>
      )}
      <Facts>
        {details.map(([label, value]) => (
          <Fact key={label} label={label}>
              {label === t("customer") && can(me, "customers.view") ? (
                <Link href={`/clientes/${vehicle.customerId}`} className="underline-offset-4 hover:underline">
                  {value}
                </Link>
              ) : (
                value
              )}
            </Fact>
        ))}
      </Facts>

      <div className="flex flex-wrap items-start gap-4">
        {can(me, "vehicles.manage") && <VehicleActions item={vehicle} detail />}
        {vehicle.customerId && can(me, "workOrders.create") && (
          <CreateForm
            endpoint="/work-orders" schema="createWorkOrder"
            extra={{ vehicleId: vehicle.id }}
            title={t("openWorkOrder")}
            openLabel={t("openWorkOrderShort")}
            successText={t("workOrderOpened")}
            redirectTo="/ordenes/{id}"
            timeZone={me.organization.timezone}
            fields={workOrderFields(tw, priority as (v: string) => string, me.organization.timezone, undefined, false, vehicle.kind)}
          />
        )}
        {vehicle.customerId && can(me, "appointments.manage") && (
          <CreateForm
            endpoint="/appointments" schema="createAppointment"
            extra={{ vehicleId: vehicle.id }}
            timeZone={timeZone}
            title={t("newAppointment")}
            openLabel={t("bookAppointment")}
            openVariant="outline"
            successText={t("appointmentCreated")}
            fields={appointmentFields(ta, timeZone, undefined, false)}
          />
        )}
      </div>

      <Attachments owner={{ vehicleId: vehicle.id }} />

      {machine && can(me, "fleet.view") && <MachineReviews target={{ vehicleId: vehicle.id }} service={can(me, "fleet.service")} />}

      {history && (
        <div className="grid gap-4">
          <SectionTitle>{t("history")}</SectionTitle>
          {history.items.length === 0 ? (
            <p className="text-muted-foreground">{machine ? t("noHistoryMachine") : t("noHistory")}</p>
          ) : (
            <WorkOrdersTable items={history.items} timeZone={timeZone} showVehicle={false} />
          )}
        </div>
      )}
    </>
  );
}
