/**
 * Plate drawn as a European one: blue strip with the "E" and monospaced characters. Without a plate, the VIN or serial
 * number in a neutral tag, so that it does not look like a plate.
 */
export function Plate({ plate, serial, className = "" }: { plate: string | null; serial?: string | null; className?: string }) {
  if (!plate) {
    return (
      <span className={`inline-grid h-7 max-w-full shrink-0 content-center rounded-[4px] bg-muted px-1.5 align-middle font-mono text-sm leading-none font-medium text-foreground ring-1 ring-foreground/25 ${className}`}>
        {serial}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex h-7 shrink-0 items-stretch overflow-hidden rounded-[4px] bg-white align-middle font-mono text-sm leading-none font-medium tracking-wide text-neutral-900 ring-1 ring-neutral-900/25 ${className}`}
    >
      <span aria-hidden className="flex w-3.5 items-end justify-center bg-[#003399] pb-0.5 text-[8px] font-sans text-white">
        E
      </span>
      <span className="flex items-center px-1.5">{plate}</span>
    </span>
  );
}
