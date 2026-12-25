"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from "lucide-react";
import { debounce, defaultRateLimit, parseAsFloat, parseAsInteger, parseAsString, parseAsStringLiteral, useQueryState, useQueryStates } from "nuqs";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

/** Filtering goes back to the first page. `shallow: false` makes the Server Component read again. */
const pageReset = { page: parseAsInteger.withOptions({ shallow: false }) };

/** Search while typing (with a 300 ms wait); Enter launches it at once. */
export function SearchBox({ label, placeholder, className = "w-full max-w-sm sm:w-80" }: { label: string; placeholder: string; className?: string }) {
  const [{ q }, set] = useQueryStates({ q: parseAsString.withDefault("").withOptions({ shallow: false }), ...pageReset });
  return (
    <form
      role="search"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        void set({ q: new FormData(e.currentTarget).get("q") as string, page: null }, { limitUrlUpdates: defaultRateLimit });
      }}
    >
      <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} aria-hidden />
      <Input
        name="q"
        className="pl-9"
        value={q}
        onChange={(e) => void set({ q: e.target.value, page: null }, { limitUrlUpdates: e.target.value ? debounce(300) : defaultRateLimit })}
        placeholder={placeholder}
        aria-label={label}
      />
      </div>
    </form>
  );
}

/** Drop-down that filters by a URL parameter when changed. The server validates the value. */
export function QuerySelect({
  param,
  label,
  defaultValue,
  options,
}: {
  param: string;
  label: string;
  defaultValue: string;
  options: { value: string; label: string }[];
}) {
  const [value, setValue] = useQueryState(param, parseAsString.withDefault(defaultValue).withOptions({ shallow: false }));
  const [, setPage] = useQueryState("page", pageReset.page);
  return (
    <NativeSelect
      aria-label={label}
      value={value}
      onChange={(e) => {
        void setValue(e.target.value === defaultValue ? null : e.target.value);
        void setPage(null);
      }}
    >
      {options.map((o) => (
        <NativeSelectOption key={o.value} value={o.value}>
          {o.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/** A single number in the URL (load, height…), with its unit in the label. */
export function QueryNumber({ param, label, step = "1", placeholder }: { param: string; label: string; step?: string; placeholder?: string }) {
  const [value, setValue] = useQueryState(param, parseAsFloat.withOptions({ shallow: false }));
  const [, setPage] = useQueryState("page", pageReset.page);
  return (
    <Field label={label}>
      <Input
        type="number"
        min={0}
        step={step}
        inputMode="decimal"
        placeholder={placeholder}
        defaultValue={value ?? ""}
        onChange={(e) => {
          void setValue(e.target.value === "" ? null : Number(e.target.value), { limitUrlUpdates: debounce(400) });
          void setPage(null);
        }}
        className="w-28"
      />
    </Field>
  );
}

const sortParsers = {
  orden: parseAsString.withOptions({ shallow: false }),
  dir: parseAsStringLiteral(["asc", "desc"] as const).withDefault("asc").withOptions({ shallow: false }),
  ...pageReset,
};

/** Column header that sorts when pressed; the second press reverses the direction. */
export function SortHeader({ field, align, children }: { field: string; align?: "right"; children: ReactNode }) {
  const t = useTranslations("filters");
  const [{ orden, dir }, set] = useQueryStates(sortParsers);
  const active = orden === field;
  // Three states: ascending, descending and unsorted (the screen's own order).
  const next = !active ? "asc" : dir === "asc" ? "desc" : null;
  const Icon = !active ? ChevronsUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={() => void set({ orden: next && field, dir: next, page: null })}
      className={cn(
        "group inline-flex items-center gap-1 transition-colors hover:text-foreground",
        active && "text-foreground",
        align === "right" && "flex-row-reverse",
      )}
    >
      {children}
      <span className="sr-only">{t(next === "asc" ? "sortAsc" : next === "desc" ? "sortDesc" : "sortNone")}</span>
      <Icon className={cn("size-3.5 shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-muted-foreground")} strokeWidth={1.5} aria-hidden />
    </button>
  );
}

/** Date range: a single day in "from" or in "to" also filters. */
export function DateRangeFilter() {
  const t = useTranslations("filters");
  const [{ desde, hasta }, set] = useQueryStates({
    desde: parseAsString.withOptions({ shallow: false }),
    hasta: parseAsString.withOptions({ shallow: false }),
    ...pageReset,
  });
  return (
    <div className="flex items-end gap-2">
      <Field label={t("from")}>
        <Input type="date" value={desde ?? ""} max={hasta ?? undefined} onChange={(e) => void set({ desde: e.target.value || null, page: null })} className="w-[9.5rem]" />
      </Field>
      <Field label={t("to")}>
        <Input type="date" value={hasta ?? ""} min={desde ?? undefined} onChange={(e) => void set({ hasta: e.target.value || null, page: null })} className="w-[9.5rem]" />
      </Field>
    </div>
  );
}

const OPERATORS = ["gte", "lte", "eq", "between"] as const;
type Operator = (typeof OPERATORS)[number];

/** Amount filter: ≥, ≤, = or a range. "=" writes the same value at both ends. */
export function AmountFilter({ label }: { label: string }) {
  const t = useTranslations("filters");
  const [{ min, max }, set] = useQueryStates({
    min: parseAsFloat.withOptions({ shallow: false }),
    max: parseAsFloat.withOptions({ shallow: false }),
    ...pageReset,
  });
  // The chosen comparison lives here: with both ends empty the URL would not say which it is.
  const [operator, setOperator] = useState<Operator>(min !== null && max !== null ? (min === max ? "eq" : "between") : max !== null ? "lte" : "gte");
  const from = operator === "lte" ? max : min;
  const number = (raw: string) => (raw === "" ? null : Number(raw));
  const write = (op: Operator, a: number | null, b: number | null) =>
    void set({ min: op === "lte" ? null : a, max: op === "gte" ? null : op === "eq" ? a : b, page: null }, { limitUrlUpdates: debounce(400) });
  return (
    <div className="flex items-end gap-2">
      <Field label={label}>
        <NativeSelect
          aria-label={t("operator")}
          value={operator}
          onChange={(e) => {
            const op = e.target.value as Operator;
            setOperator(op);
            write(op, from, max);
          }}
          className="w-28"
        >
          {OPERATORS.map((o) => (
            <NativeSelectOption key={o} value={o}>
              {t(`operators.${o}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Input
        type="number"
        min={0}
        step="0.01"
        inputMode="decimal"
        aria-label={label}
        defaultValue={from ?? ""}
        onChange={(e) => write(operator, number(e.target.value), max)}
        className="w-28"
      />
      {operator === "between" && (
        <Input
          type="number"
          min={0}
          step="0.01"
          inputMode="decimal"
          aria-label={t("toAmount")}
          defaultValue={max ?? ""}
          onChange={(e) => write("between", min, number(e.target.value))}
          className="w-28"
        />
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-xs text-muted-foreground">
      {label}
      {children}
    </label>
  );
}
