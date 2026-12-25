import { countsHours, vehicleTag } from "@motorops/shared";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { DotBadge } from "@/components/dot-badge";
import type { VehicleDto } from "@motorops/shared";
import { VehicleActions } from "@/components/entity-actions";
import { RowMenu } from "@/components/row-menu";
import { Plate } from "@/components/plate";
import { DataTable } from "@/components/data-table";
import { numberFormat } from "@/lib/current-locale";

const km = numberFormat();

/** `sortable` only in the vehicle list: inside a record page there are no sorting parameters in the URL. */
export function VehiclesTable({ vehicles, showCustomer, sortable = false, manage = false }: { vehicles: VehicleDto[]; showCustomer: boolean; sortable?: boolean; manage?: boolean }) {
  const sort = (field: string) => (sortable ? field : undefined);
  const t = useTranslations("fields");
  return (
    <DataTable
      rows={vehicles}
      rowKey={(v) => v.id}
      columns={[
        {
          header: t("tag"),
          sort: sort("plate"),
          cell: (v) => (
            <Link href={`/vehiculos/${v.id}`} className="rounded-[4px] transition-opacity hover:opacity-80">
              <Plate plate={v.plate} serial={v.vin} />
            </Link>
          ),
        },
        { header: t("vehicle"), sort: sort("model"), cell: (v) => `${v.make} ${v.model}` },
        { header: t("year"), sort: sort("year"), cell: (v) => v.year },
        { header: t("counter"), kind: "number", cell: (v) => v.odometer !== null && `${km.format(v.odometer)} ${countsHours(v.kind) ? "h" : "km"}` },
        { header: t("vin"), className: "font-mono text-xs", cell: (v) => v.plate && v.vin },
        {
          header: t("customer"),
          sort: sort("customer"),
          show: showCustomer,
          cell: (v) =>
            v.customerId ? (
              <Link href={`/clientes/${v.customerId}`} className="underline-offset-4 hover:underline">
                {v.customerName}
              </Link>
            ) : (
              <DotBadge tone="wait">{t("noCustomer")}</DotBadge>
            ),
        },
        {
          header: "",
          kind: "actions",
          show: manage,
          cell: (v) => (
            <RowMenu label={vehicleTag(v)}>
              <VehicleActions item={v} />
            </RowMenu>
          ),
        },
      ]}
    />
  );
}
