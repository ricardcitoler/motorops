import Link from "next/link";

/** Choosing one view among a few (day or week, a period…): the chosen one is blue, like everything active. */
export function Segmented({ label, options }: { label: string; options: { href: string; label: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-0.5 rounded-lg bg-card p-1 text-sm ring-1 ring-border">
      {options.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          aria-current={o.active ? "page" : undefined}
          className="rounded-md px-3 py-1.5 transition-colors hover:bg-muted aria-[current=page]:bg-primary aria-[current=page]:font-medium aria-[current=page]:text-primary-foreground"
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}
