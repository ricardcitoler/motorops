import { getTranslations } from "next-intl/server";
import type { BookingRequestDto } from "@motorops/shared";
import { CreateForm } from "@/components/create-form";
import { DataTable } from "@/components/data-table";
import { Plate } from "@/components/plate";
import { SectionTitle } from "@/components/section";
import { apiGet } from "@/lib/api.server";
import { bookingFields } from "@/lib/entity-fields";
import { formatDateTime, formatTime } from "@/lib/format";

/** Appointments requested online awaiting the front desk; with none, it takes no space. */
export async function BookingRequests({ timeZone }: { timeZone: string }) {
  const [requests, t, agenda] = await Promise.all([apiGet<BookingRequestDto[]>("/booking-requests"), getTranslations("bookingRequests"), getTranslations("agenda")]);
  if (!requests.length) return null;
  return (
    <div className="grid gap-3">
      <SectionTitle count={requests.length}>{t("title")}</SectionTitle>
      <p className="max-w-2xl text-sm text-muted-foreground">{t("hint")}</p>
      <DataTable
        rows={requests}
        rowKey={(r) => r.id}
        label={t("title")}
        columns={[
          {
            header: agenda("time"),
            className: "tabular-nums",
            cell: (r) => (
              <>
                {formatDateTime(r.startAt, timeZone)}–{formatTime(r.endAt, timeZone)}
                {!r.freeLift && <span className="block text-signal">{t("noLift")}</span>}
              </>
            ),
          },
          {
            header: agenda("customer"),
            className: "whitespace-normal",
            cell: (r) => (
              <>
                <span className="font-medium">{r.name}</span>
                <span className="block">
                  <a href={`tel:${r.phone.replace(/[^+\d]/g, "")}`} className="underline-offset-4 hover:underline">
                    {r.phone}
                  </a>
                </span>
                <a href={`mailto:${encodeURIComponent(r.email)}`} className="text-muted-foreground underline-offset-4 hover:underline">
                  {r.email}
                </a>
              </>
            ),
          },
          {
            header: agenda("vehicle"),
            className: "whitespace-normal",
            cell: (r) => (
              <>
                <span className="flex items-center gap-2">
                  <Plate plate={r.plate} />
                  <span className="text-muted-foreground">{r.vehicle?.label ?? `${r.make} ${r.model}`}</span>
                </span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {r.vehicle?.customerName ? t("ownedBy", { name: r.vehicle.customerName }) : r.vehicle ? t("noOwner") : t("newVehicle")}
                </span>
              </>
            ),
          },
          { header: agenda("reason"), className: "whitespace-normal", cell: (r) => <span className="whitespace-pre-line">{r.reason}</span> },
          {
            header: agenda("actions"),
            kind: "actions",
            cell: (r) => (
              <div className="flex justify-end gap-2">
                <CreateForm
                  endpoint={`/booking-requests/${r.id}/confirm`}
                  schema="confirmBooking"
                  timeZone={timeZone}
                  title={t("confirmTitle", { name: r.name })}
                  openLabel={t("confirm")}
                  icon={false}
                  successText={t("confirmed")}
                  fields={bookingFields(agenda, t, timeZone, r)}
                />
                <CreateForm
                  endpoint={`/booking-requests/${r.id}/reject`}
                  schema="rejectBooking"
                  title={t("rejectTitle", { name: r.name })}
                  openLabel={t("reject")}
                  openVariant="outline"
                  icon={false}
                  successText={t("rejected")}
                  fields={[{ name: "note", label: t("note"), type: "textarea", hint: t("noteHint", { email: r.email }) }]}
                />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
