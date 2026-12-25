import Link from "next/link";
import { ListFilter, X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** One-click filter in a list's toolbar; when on, it is blue and has a cross to remove it. */
export function FilterLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  const Icon = active ? X : ListFilter;
  return (
    <Link href={href} className={buttonVariants({ variant: "outline", className: active ? "border-primary bg-info-soft text-info hover:bg-info-soft" : undefined })}>
      <Icon strokeWidth={1.75} aria-hidden />
      {children}
    </Link>
  );
}
