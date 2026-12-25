import { Children } from "react";
import { ExportLink } from "@/components/export-link";
import { cn } from "@/lib/utils";

/** Pieces repeated across pages: a list's toolbar, section title, surface and data sheet. */

/** Search and filters on the left, new record on the right; on a phone they fall on two lines. */
export function ListToolbar({ exportHref, children }: { exportHref?: string; children: React.ReactNode }) {
  const [filters, ...actions] = Children.toArray(children);
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 lg:flex-nowrap">
      {filters}
      {(exportHref || actions.length > 0) && (
        <div className="flex min-w-0 flex-wrap items-start gap-2 lg:shrink-0">
          {exportHref && <ExportLink href={exportHref} />}
          {actions}
        </div>
      )}
    </div>
  );
}

export function SectionTitle({ as: Tag = "h2", count, children }: { as?: "h2" | "h3"; count?: number; children: React.ReactNode }) {
  return (
    <Tag className="text-lg leading-snug font-semibold">
      {children}
      {count ? <span className="ml-2 font-mono text-sm font-normal text-muted-foreground">{count}</span> : null}
    </Tag>
  );
}

/** Section title with its actions on the same line. */
export function SectionHead({ title, count, children }: { title: string; count?: number; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
      <SectionTitle count={count}>{title}</SectionTitle>
      {children}
    </div>
  );
}

/** Block on a surface, with a title and a footnote. */
export function Panel({ title, as, count, note, className, children }: { title: string; as?: "h2" | "h3"; count?: number; note?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("grid min-w-0 content-start gap-4 rounded-xl bg-card p-5 ring-1 ring-border", className)}>
      <SectionTitle as={as} count={count}>{title}</SectionTitle>
      {children}
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </section>
  );
}

/** Data sheet of a record: label and value pairs (`Fact`). */
export function Facts({ className, children }: { className?: string; children: React.ReactNode }) {
  return <dl className={cn("grid max-w-3xl gap-x-8 gap-y-4 rounded-xl bg-card p-5 text-sm ring-1 ring-border sm:grid-cols-2", className)}>{children}</dl>;
}

/** An empty value is painted as "—". */
export function Fact({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 tabular-nums">{children ?? "—"}</dd>
    </div>
  );
}
