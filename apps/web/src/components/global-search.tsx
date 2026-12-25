"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { SEARCH_KINDS, type SearchHitDto, type SearchKind, type SearchResultsDto } from "@motorops/shared";

/** Where each result leads. Employees have no page of their own: their filtered list is opened. */
const HREF: Record<SearchKind, (hit: SearchHitDto) => string> = {
  workOrder: (h) => `/ordenes/${h.id}`,
  quote: (h) => `/presupuestos/${h.id}`,
  customer: (h) => `/clientes/${h.id}`,
  vehicle: (h) => `/vehiculos/${h.id}`,
  courtesyVehicle: (h) => `/sustitucion/${h.id}`,
  invoice: (h) => `/facturas/${h.id}`,
  product: (h) => `/inventario/${h.id}`,
  machine: (h) => `/flota/${h.id}`,
  fleetContract: (h) => `/flota/contratos/${h.id}`,
  catalogModel: (h) => `/catalogo/${h.id}`,
  machineOffer: (h) => `/ofertas/${h.id}`,
  employee: (h) => `/trabajadores?q=${encodeURIComponent(h.title)}`,
  supplier: (h) => `/proveedores/${h.id}`,
};

/**
 * The workshop's general search: opened with the sidebar button or with Ctrl/⌘+K,
 * it searches while typing in everything the role can see and is browsed with the arrow keys.
 */
export function GlobalSearch() {
  const t = useTranslations("search");
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  // Results keep the text that requested them: that way the old response is not painted over the new one.
  const [result, setResult] = useState<SearchResultsDto | null>(null);
  const [cursor, setCursor] = useState(0);
  const text = q.trim();
  const hits = result?.q === text ? result.hits : null;

  function open() {
    setQ("");
    setResult(null);
    setCursor(0);
    dialog.current?.showModal();
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else open();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // One search per typing pause; typing on cancels the previous one.
  useEffect(() => {
    if (text.length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/search?q=${encodeURIComponent(text)}`, { signal: abort.signal });
        setResult(res.ok ? ((await res.json()) as SearchResultsDto) : { q: text, hits: [] });
        setCursor(0);
      } catch {
        // Cancelled by typing on or closing: there is nothing to show.
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [text]);

  // Grouped by type, in the contract's order, keeping the order within each group.
  const groups = SEARCH_KINDS.map((kind) => ({ kind, items: (hits ?? []).filter((h) => h.kind === kind) })).filter((g) => g.items.length > 0);
  const flat = groups.flatMap((g) => g.items);

  function go(hit: SearchHitDto) {
    dialog.current?.close();
    router.push(HREF[hit.kind](hit));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (flat.length) setCursor((c) => (c + (e.key === "ArrowDown" ? 1 : flat.length - 1)) % flat.length);
    } else if (e.key === "Enter" && flat[cursor]) {
      e.preventDefault();
      go(flat[cursor]);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="flex h-10 w-full shrink-0 items-center gap-2.5 rounded-lg px-3 text-sm text-muted-foreground ring-1 ring-input transition-colors hover:bg-muted hover:text-foreground"
      >
        <Search className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
        {t("open")}
        <kbd className="ml-auto font-mono text-xs text-muted-foreground">Ctrl K</kbd>
      </button>

      <dialog
        ref={dialog}
        aria-label={t("open")}
        onClose={() => setQ("")}
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="mx-auto mt-[12vh] mb-auto w-[min(34rem,calc(100vw-2rem))] rounded-xl bg-popover p-0 text-popover-foreground shadow-xl ring-1 ring-border backdrop:bg-black/40"
      >
        <div className="grid gap-0" onKeyDown={onKeyDown}>
          <div className="flex items-center gap-2.5 border-b px-4">
            <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label={t("open")}
              placeholder={t("placeholder")}
              className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="max-h-[60vh] overflow-y-auto p-2">
            {text.length < 2 ? (
              <p className="px-2 py-3 text-sm text-muted-foreground">{t("hint")}</p>
            ) : hits === null ? (
              <p className="px-2 py-3 text-sm text-muted-foreground">{t("loading")}</p>
            ) : flat.length === 0 ? (
              <p className="px-2 py-3 text-sm text-muted-foreground">{t("empty", { q: text })}</p>
            ) : (
              groups.map((group) => (
                <div key={group.kind} className="grid gap-0.5 pb-2">
                  <p className="px-2 pt-2 pb-1 text-xs text-muted-foreground">{t(`kinds.${group.kind}`)}</p>
                  {group.items.map((hit) => (
                    <button
                      key={`${hit.kind}-${hit.id}`}
                      type="button"
                      onClick={() => go(hit)}
                      onMouseEnter={() => setCursor(flat.indexOf(hit))}
                      aria-current={flat[cursor] === hit ? "true" : undefined}
                      className="flex items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors aria-[current=true]:bg-muted"
                    >
                      <span className="font-medium">{hit.title}</span>
                      {hit.subtitle && <span className="truncate text-xs text-muted-foreground">{hit.subtitle}</span>}
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
