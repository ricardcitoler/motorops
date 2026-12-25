import { useTranslations } from "next-intl";
import { ImportPage } from "@/components/import-page";
import { Segmented } from "@/components/segmented";

/** Customers' vehicles and machines share a list, but their files have different columns. */
export function ImportVehicles({ kind }: { kind: "vehicles" | "machines" }) {
  const t = useTranslations("import");
  return (
    <ImportPage kind={kind} listHref="/vehiculos">
      <div className="flex">
        <Segmented
          label={t("what")}
          options={[
            { href: "/vehiculos/importar", label: t("kinds.vehicles"), active: kind === "vehicles" },
            { href: "/vehiculos/importar/maquinas", label: t("kinds.machines"), active: kind === "machines" },
          ]}
        />
      </div>
    </ImportPage>
  );
}
