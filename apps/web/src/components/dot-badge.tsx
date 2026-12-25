import { CircleAlert, CircleCheck, CircleDashed, CircleMinus, CirclePlay, Hourglass } from "lucide-react";
import { cn } from "@/lib/utils";

/** Status with colour, icon and text: never colour alone. Orange (wait), what is waiting for someone; blue, under way; green, settled; red, a problem. */
const TONES = {
  idle: { icon: CircleDashed, className: "bg-muted text-foreground/80 ring-foreground/15" },
  wait: { icon: Hourglass, className: "bg-signal-soft text-signal ring-signal/35" },
  busy: { icon: CirclePlay, className: "bg-info-soft text-info ring-info/30" },
  done: { icon: CircleCheck, className: "bg-positive-soft text-positive ring-positive/30" },
  error: { icon: CircleAlert, className: "bg-destructive/10 text-destructive ring-destructive/30" },
  off: { icon: CircleMinus, className: "bg-transparent text-muted-foreground ring-border" },
} as const;
export type Tone = keyof typeof TONES;

export function DotBadge({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  const { icon: Icon, className: color } = TONES[tone];
  return (
    <span data-slot="badge" className={cn("inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap ring-1 ring-inset", color, className)}>
      <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={2} />
      {children}
    </span>
  );
}
