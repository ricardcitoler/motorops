"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronsUpDown, Loader2, X } from "lucide-react";
import { barcodeVariants } from "@motorops/shared";
import { ScanButton } from "@/components/barcode-scanner";
import { apiGet } from "@/lib/api.client";
import { eur, formatMinutes } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Row {
  id: string;
  [key: string]: unknown;
}

interface Picker {
  endpoint: string;
  /** What is seen once chosen and on the first line of each result. */
  title: (row: Row) => string;
  /** The record's data: shown under the title, both in the list and in the selection. */
  detail: (row: Row) => string;
  /** Fixed filters of the list (e.g. only active employees). */
  query?: string;
  /** It can be chosen by reading its barcode (`barcode`) with the camera. */
  scan?: boolean;
}

const s = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const join = (...parts: unknown[]) => parts.map(s).filter(Boolean).join(" · ");

/**
 * What can be searched with the picker. It goes by name because a Server Component cannot pass functions;
 * when adding a new relation, add its list here.
 */
export const PICKERS = {
  customer: {
    endpoint: "/customers",
    title: (c) => s(c.name),
    detail: (c) => join(c.taxId, c.phone, c.email),
  },
  vehicle: {
    endpoint: "/vehicles",
    title: (v) => `${s(v.plate ?? v.vin)} · ${s(v.make)} ${s(v.model)}`,
    detail: (v) => join(v.customerName, v.year, v.plate && v.vin),
  },
  product: {
    endpoint: "/products",
    query: "active=true",
    scan: true,
    title: (p) => `${s(p.sku)} · ${s(p.name)}`,
    detail: (p) => join(p.available !== undefined && `${s(p.available)} ${s(p.unit)}`, p.brand, p.model, p.supplierName),
  },
  employee: {
    endpoint: "/employees",
    query: "active=true",
    title: (e) => s(e.name),
    detail: (e) => join(e.code, e.specialty),
  },
  /** For the calendar: only code and name, which the front desk can see. */
  agendaEmployee: {
    endpoint: "/agenda-employees",
    query: "active=true",
    title: (e) => s(e.name),
    detail: (e) => s(e.code),
  },
  lift: {
    endpoint: "/lifts",
    query: "active=true",
    title: (l) => s(l.name),
    detail: () => "",
  },
  supplier: {
    endpoint: "/suppliers",
    title: (p) => s(p.name),
    detail: (p) => join(p.taxId, p.phone, p.email),
  },
  workOrder: {
    endpoint: "/work-orders",
    title: (w) => `${s(w.code)} · ${s(w.plate ?? w.serial)}`,
    detail: (w) => join(w.customerName, w.title),
  },
  jobTemplate: {
    endpoint: "/job-templates",
    title: (j) => s(j.name),
    detail: (j) => join(!!j.minutes && formatMinutes(Number(j.minutes)), eur.format(Number(j.price)), j.description),
  },
  machine: {
    endpoint: "/fleet/machines",
    title: (m) => `${s(m.code)} · ${s(m.make)} ${s(m.model)}`,
    detail: (m) => join(m.serialNumber, m.hourMeter && `${s(m.hourMeter)} h`),
  },
  catalogModel: {
    endpoint: "/catalog/models",
    title: (m) => `${s(m.brand)} ${s(m.model)}`,
    detail: (m) => join(m.series, `${s(m.capacityKg)} kg`),
  },
  courtesyVehicle: {
    endpoint: "/courtesy-vehicles",
    title: (c) => `${s(c.plate)} · ${s(c.make)} ${s(c.model)}`,
    detail: () => "",
  },
} satisfies Record<string, Picker>;

export type PickerName = keyof typeof PICKERS;

const PAGE_SIZE = 20;

/**
 * Picker for a record of another table: searches while typing, loads more results when scrolling down the list and, on choosing,
 * shows the record's data instead of asking for it again. It keeps the id in a hidden input, which is what gets sent.
 */
export function EntityPicker({
  name,
  picker,
  value,
  label,
  required,
  onChange,
  ...aria
}: {
  name: string;
  picker: PickerName;
  /** Chosen id (empty if there is none). */
  value: string;
  /** What was already chosen when opening the form, so as not to search for it. */
  label?: string;
  required?: boolean;
  onChange: (id: string, label: string) => void;
  id?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const config = PICKERS[picker] as Picker;
  const t = useTranslations("picker");
  const ts = useTranslations("scanner");
  const te = useTranslations("errors");
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState<{ title: string; detail: string } | null>(label ? { title: label, detail: "" } : null);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(
    async (q: string, next: number) => {
      setLoading(true);
      const params = new URLSearchParams({ page: String(next), pageSize: String(PAGE_SIZE) });
      if (q.trim()) params.set("q", q.trim());
      const data = await apiGet<{ items: Row[]; total: number }>(`${config.endpoint}?${params}${config.query ? `&${config.query}` : ""}`);
      const items = data?.items ?? [];
      setRows((prev) => (next === 1 ? items : [...prev, ...items]));
      setMore(next * PAGE_SIZE < (data?.total ?? 0));
      setPage(next);
      setLoading(false);
    },
    [config.endpoint, config.query],
  );

  // Searches while typing, with a pause so as not to launch a request per key.
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => void load(term, 1), term ? 250 : 0);
    return () => clearTimeout(id);
  }, [open, term, load]);

  // A click outside closes the list.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function choose(row: Row) {
    const title = config.title(row);
    setChosen({ title, detail: config.detail(row) });
    onChange(row.id, title);
    setOpen(false);
    setTerm("");
  }

  async function chooseByCode(code: string) {
    for (const barcode of barcodeVariants(code)) {
      const data = await apiGet<{ items: Row[] }>(`${config.endpoint}?${new URLSearchParams({ q: barcode })}${config.query ? `&${config.query}` : ""}`);
      if (!data) return te("unavailable");
      const row = data.items.find((r) => r.barcode === barcode);
      if (row) return choose(row);
    }
    return ts("notFound", { code });
  }

  function clear() {
    setChosen(null);
    onChange("", "");
  }

  return (
    <div ref={box} className="relative grid gap-2">
      <input type="hidden" name={name} value={value} />
      {chosen && !open ? (
        <div className="flex items-start justify-between gap-2 rounded-md border px-3 py-2 text-sm">
          <span className="grid gap-0.5">
            <span>{chosen.title}</span>
            {chosen.detail && <span className="text-xs text-muted-foreground">{chosen.detail}</span>}
          </span>
          <span className="flex shrink-0 gap-1">
            <Button type="button" variant="ghost" onClick={() => setOpen(true)} className="h-7 px-2 text-xs">
              {t("change")}
            </Button>
            {!required && (
              <Button type="button" variant="ghost" aria-label={t("clear")} onClick={clear} className="h-7 px-2">
                <X className="size-3.5" strokeWidth={1.5} aria-hidden />
              </Button>
            )}
          </span>
        </div>
      ) : (
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Input
              {...aria}
              type="text"
              role="combobox"
              aria-expanded={open}
              autoComplete="off"
              placeholder={t("placeholder")}
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
            />
            <ChevronsUpDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          </div>
          {config.scan && <ScanButton onCode={chooseByCode} />}
        </div>
      )}
      {open && (
        <ul
          className="absolute top-full right-0 left-0 z-10 mt-1 max-h-64 overflow-y-auto rounded-md border bg-popover py-1 shadow-lg"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (more && !loading && el.scrollTop + el.clientHeight >= el.scrollHeight - 24) void load(term, page + 1);
          }}
        >
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => choose(row)}
                className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none"
              >
                {value === row.id ? <Check className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden /> : <span className="size-4 shrink-0" />}
                <span className="grid gap-0.5">
                  <span>{config.title(row)}</span>
                  {config.detail(row) && <span className="text-xs text-muted-foreground">{config.detail(row)}</span>}
                </span>
              </button>
            </li>
          ))}
          {loading && (
            <li className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" strokeWidth={1.5} aria-hidden />
              {t("loading")}
            </li>
          )}
          {!loading && rows.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">{t("empty")}</li>}
        </ul>
      )}
    </div>
  );
}
