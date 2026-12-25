import { WorkshopLogo } from "@/components/workshop-logo";

/** Header of the customer's pages (without a session): the workshop's logo and contact details. */
export function WorkshopHeader({ workshop, logoSrc }: { workshop: { name: string; address: string | null; email: string | null }; logoSrc: string | null }) {
  return (
    <header className="grid gap-1">
      {logoSrc && (
        <div className="mb-2 flex h-14">
          <WorkshopLogo src={logoSrc} name={workshop.name} />
        </div>
      )}
      <p className="font-medium">{workshop.name}</p>
      {workshop.address && <p className="text-sm text-muted-foreground">{workshop.address}</p>}
      {workshop.email && (
        <a href={`mailto:${workshop.email}`} className="w-fit text-sm underline underline-offset-4">
          {workshop.email}
        </a>
      )}
    </header>
  );
}
