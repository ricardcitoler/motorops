import { Inbox } from "lucide-react";

/** What is seen instead of an empty list: a recognisable gap, not a loose sentence that looks like an error. */
export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-input/60 bg-card px-5 py-8 text-center text-muted-foreground">
      <Inbox className="size-7" strokeWidth={1.5} aria-hidden />
      <p>{children}</p>
    </div>
  );
}
