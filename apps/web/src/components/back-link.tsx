import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** Back to the list a record hangs from: at the top, large enough to press comfortably. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="-mb-3 -ml-2 inline-flex min-h-10 w-fit items-center gap-2 rounded-lg px-2 text-sm font-medium text-link transition-colors hover:bg-muted">
      <ArrowLeft className="size-4 shrink-0" strokeWidth={2} aria-hidden />
      {children}
    </Link>
  );
}
