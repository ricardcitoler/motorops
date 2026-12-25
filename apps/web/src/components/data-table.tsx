import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/empty-state";
import { SortHeader } from "@/components/url-filters";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface Column<T> {
  header: ReactNode;
  /** Cell content; null, undefined, false or "" are painted as "—" (nothing, if it is the actions cell). */
  cell: (row: T) => ReactNode;
  /** "number": right-aligned with tabular figures (amounts, quantities). "actions": buttons on the right, without a visible title and always in view even if the table scrolls (not on a phone: it would cover half a row). */
  kind?: "number" | "actions";
  /** Cell classes; they can depend on the row (e.g. highlighting a low balance). */
  className?: string | ((row: T) => string | undefined);
  /** false hides the column (permissions, modes). */
  show?: boolean;
  /** Name of the column in the API: pressing the header sorts by it. */
  sort?: string;
}

/**
 * Column-based table on the `ui/table` primitives: you declare what to show and not how to paint each row.
 * It is a Server Component, so `cell` can return links, badges or action buttons.
 *
 * If there is no width (a phone, a tablet with the menu beside it), a table with more than three columns is painted as cards (`.table-cards`
 * in globals.css): nothing is left off the screen, and the titles that can be sorted by stay on top.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  empty,
  footer,
  label,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  /** Text if there are no rows (instead of an empty table). */
  empty?: ReactNode;
  /** Extra rows at the foot (totals). They receive the visible columns to align cells. */
  footer?: ReactNode;
  /** Accessible name of the table when the page has several. */
  label?: string;
}) {
  const t = useTranslations("common");
  if (rows.length === 0 && empty !== undefined) return typeof empty === "string" ? <EmptyState>{empty}</EmptyState> : empty;
  const visible = columns.filter((c) => c.show !== false);
  const align = (c: Column<T>) => (c.kind === "number" ? "text-right tabular-nums" : c.kind === "actions" ? "text-right" : undefined);
  return (
    // The `role`s are the ones these tags already have: some browsers drop them when painting them as cards.
    <Table role="table" aria-label={label} className={visible.length > 3 ? "table-cards" : undefined}>
      <TableHeader role="rowgroup">
        <TableRow role="row">
          {visible.map((c, i) => (
            <TableHead key={i} role="columnheader" data-sortable={c.sort ? "" : undefined} className={cn(align(c), c.kind === "actions" && "bg-muted md:sticky md:right-0")}>
              {c.kind === "actions" ? (
                <span className="sr-only">{c.header || t("actions")}</span>
              ) : c.sort ? (
                <SortHeader field={c.sort} align={c.kind === "number" ? "right" : undefined}>
                  {c.header}
                </SortHeader>
              ) : (
                c.header
              )}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody role="rowgroup">
        {rows.map((row) => (
          <TableRow key={rowKey(row)} role="row">
            {visible.map((c, i) => {
              const value = c.cell(row);
              const blank = value === null || value === undefined || value === "" || value === false;
              return (
                // The name of the actions cell does not repeat the row's (each button carries it).
                <TableCell
                  key={i}
                  role="cell"
                  aria-label={c.kind === "actions" ? t("actions") : undefined}
                  data-kind={c.kind}
                  data-label={c.kind !== "actions" && typeof c.header === "string" ? c.header : undefined}
                  data-blank={blank ? "" : undefined}
                  className={cn(align(c), c.kind === "actions" && "bg-card md:sticky md:right-0", typeof c.className === "function" ? c.className(row) : c.className)}
                >
                  {blank ? (c.kind === "actions" ? null : "—") : value}
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
      {footer && <TableFooter>{footer}</TableFooter>}
    </Table>
  );
}
