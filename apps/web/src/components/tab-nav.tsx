import Link from "next/link";

/** Tabs as links (the tab goes in the URL): the active one carries the signal accent. */
export function TabNav({ label, tabs }: { label: string; tabs: { href: string; label: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.active ? "page" : undefined}
          className="-mb-px shrink-0 border-b-3 border-transparent px-3 pt-1 pb-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground hover:border-border aria-[current=page]:border-primary aria-[current=page]:text-primary"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
