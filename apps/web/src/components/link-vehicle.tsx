"use client";

import { vehicleTag } from "@motorops/shared";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link2, Search } from "lucide-react";
import type { Page, VehicleDto } from "@motorops/shared";
import { Plate } from "@/components/plate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiAction } from "@/hooks/use-api-action";
import { useConfirm } from "@/components/confirm-dialog";
import { SideModal } from "@/components/side-modal";

/**
 * Transfers to this customer a vehicle that is already in the workshop (created earlier, or with a new owner).
 * It searches by plate, make or model and asks for confirmation because the vehicle stops belonging to the previous owner.
 */
export function LinkVehicle({ customerId, customerName }: { customerId: string; customerName: string }) {
  const t = useTranslations("vehicles");
  const { run, pending } = useApiAction();
  const { confirm, dialog } = useConfirm();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<VehicleDto[] | null>(null);

  const text = q.trim();
  useEffect(() => {
    if (text.length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/vehicles?pageSize=6&q=${encodeURIComponent(text)}`, { signal: abort.signal });
        if (res.ok) setFound(((await res.json()) as Page<VehicleDto>).items.filter((v) => v.customerId !== customerId));
      } catch {
        // Cancelled by typing on: there is nothing to show.
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [text, customerId]);

  async function link(vehicle: VehicleDto) {
    const text = vehicle.customerName
      ? t("linkConfirm", { plate: vehicleTag(vehicle), from: vehicle.customerName, to: customerName })
      : t("linkFreeConfirm", { plate: vehicleTag(vehicle), to: customerName });
    const ok = await confirm(text, { confirmLabel: t("link") });
    if (!ok) return;
    const res = await run("PATCH", `/vehicles/${vehicle.id}`, { customerId }, { success: t("linked", { plate: vehicleTag(vehicle) }) });
    if (res.ok) {
      setOpen(false);
      setQ("");
      setFound(null);
    }
  }

  return (
    <div>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Link2 strokeWidth={1.5} aria-hidden />
        {t("linkExisting")}
      </Button>
      <SideModal open={open} title={t("linkExisting")} onClose={() => setOpen(false)}>
      {dialog}
      <div className="grid gap-4">
      <label className="grid gap-1 text-sm">
        {t("linkSearch")}
        <span className="relative">
          <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchPlaceholder")} className="pl-8" />
        </span>
      </label>
      {text.length < 2 ? (
        <p className="text-sm text-muted-foreground">{t("linkHint")}</p>
      ) : found?.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noMatch")}</p>
      ) : (
        <ul className="grid gap-1">
          {found?.map((v) => (
            <li key={v.id} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
              <Plate plate={v.plate} serial={v.vin} />
              <span className="min-w-0 flex-1 truncate">
                {v.make} {v.model} <span className="text-muted-foreground">· {v.customerName ?? t("noCustomerShort")}</span>
              </span>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => link(v)}>
                {t("link")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t("cancel")}
        </Button>
      </div>
      </div>
      </SideModal>
    </div>
  );
}
