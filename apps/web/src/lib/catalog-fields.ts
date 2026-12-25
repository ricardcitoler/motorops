import { CATALOG_ENVIRONMENTS, CATALOG_NOTE_KINDS, CATALOG_TYPES, POWER_SOURCES, type CatalogModelDto, type CatalogNoteDto } from "@motorops/shared";
import type { Messages } from "next-intl";
import type { Field } from "@/components/create-form";
import { numberFormat } from "@/lib/current-locale";

type T = (key: keyof Messages["catalog"], values?: Record<string, string>) => string;
type Enum = (value: string) => string;

/** Creating and editing a catalogue sheet; dimensions in mm, as they come on the manufacturers' sheets. */
export function catalogFields(t: T, e: Enum, today: string, m?: CatalogModelDto): Field[] {
  const number = (name: "capacityKg" | "loadCenterMm" | "maxLiftMm" | "loweredMastMm" | "widthMm" | "turningRadiusMm" | "aisleMm" | "weightKg", extra: Partial<Field> = {}): Field => ({
    name,
    label: t(name),
    inputMode: "numeric",
    defaultValue: m?.[name]?.toString() ?? "",
    ...extra,
  });
  return [
    { name: "brand", label: t("brand"), required: true, defaultValue: m?.brand },
    { name: "model", label: t("model"), required: true, defaultValue: m?.model },
    { name: "series", label: t("series"), hint: t("seriesHint"), defaultValue: m?.series ?? "" },
    { name: "type", label: t("type"), type: "select", required: true, defaultValue: m?.type, options: CATALOG_TYPES.map((v) => ({ value: v, label: e(`catalogType.${v}`) })) },
    { name: "power", label: t("power"), type: "select", defaultValue: m?.power ?? "", options: [{ value: "", label: t("unset") }, ...POWER_SOURCES.map((v) => ({ value: v, label: e(`powerSource.${v}`) }))] },
    { name: "environment", label: t("environment"), type: "select", defaultValue: m?.environment ?? "", options: [{ value: "", label: t("unset") }, ...CATALOG_ENVIRONMENTS.map((v) => ({ value: v, label: e(`catalogEnvironment.${v}`) }))] },
    number("capacityKg", { required: true }),
    number("maxLiftMm", { hint: t("maxLiftHint") }),
    { name: "residualLoads", label: t("residualLoads"), hint: t("residualLoadsHint"), type: "textarea", wide: true, defaultValue: m?.residualLoads ?? "" },
    number("aisleMm"),
    number("widthMm"),
    number("loweredMastMm"),
    number("turningRadiusMm"),
    number("loadCenterMm"),
    number("weightKg"),
    { name: "specs", label: t("specs"), hint: t("specsHint"), type: "textarea", wide: true, defaultValue: m?.specs ?? "" },
    { name: "sourceName", label: t("sourceName"), hint: t("sourceNameHint"), required: true, wide: true, defaultValue: m?.sourceName },
    { name: "sourceUrl", label: t("sourceUrl"), wide: true, defaultValue: m?.sourceUrl ?? "" },
    { name: "checkedOn", label: t("checkedOn"), type: "date", required: true, defaultValue: m?.checkedOn ?? today },
  ];
}

export const catalogNoteFields = (t: T, e: Enum, series: string | null, n?: CatalogNoteDto): Field[] => [
  { name: "kind", label: t("noteKind"), type: "select", required: true, defaultValue: n?.kind ?? "RECOMMEND", options: CATALOG_NOTE_KINDS.map((k) => ({ value: k, label: e(`catalogNoteKind.${k}`) })) },
  { name: "text", label: t("noteText"), hint: t("noteTextHint"), type: "textarea", required: true, wide: true, defaultValue: n?.text },
  ...(series
    ? [{ name: "wholeSeries", label: t("noteScope"), type: "select" as const, required: true, defaultValue: String(n?.wholeSeries ?? false), options: [{ value: "false", label: t("scopeModel") }, { value: "true", label: t("scopeSeries", { series }) }] }]
    : []),
];

const kiloFormat = numberFormat({ useGrouping: "always" });
const metreFormat = numberFormat({ maximumFractionDigits: 2 });
/** Kilos with a thousands separator and millimetres in metres. */
export const kilos = (kg: number) => kiloFormat.format(kg);
export const metres = (mm: number) => metreFormat.format(mm / 1000);
