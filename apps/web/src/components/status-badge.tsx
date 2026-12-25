import { useTranslations } from "next-intl";
import type { WorkOrderStatus } from "@motorops/shared";
import { DotBadge, type Tone } from "@/components/dot-badge";

/** Grey before starting, blue in the workshop, orange if waiting for someone, green ready for delivery and dimmed on closing. */
export const STATUS_TONE: Record<WorkOrderStatus, Tone> = {
  DRAFT: "idle",
  DIAGNOSIS: "busy",
  PENDING_APPROVAL: "wait",
  APPROVED: "idle",
  IN_PROGRESS: "busy",
  ON_HOLD: "wait",
  QUALITY_CHECK: "busy",
  COMPLETED: "done",
  DELIVERED: "off",
  CANCELLED: "off",
};

export function StatusBadge({ status }: { status: WorkOrderStatus }) {
  const t = useTranslations("enums.workOrderStatus");
  return (
    <DotBadge tone={STATUS_TONE[status]} className={status === "CANCELLED" ? "line-through" : undefined}>
      {t(status)}
    </DotBadge>
  );
}
