"use client";

import { useTranslations } from "next-intl";
import type { ContractStatus, MachineStatus } from "@motorops/shared";
import { DotBadge, type Tone } from "@/components/dot-badge";

const MACHINE_TONE: Record<MachineStatus, Tone> = { AVAILABLE: "done", ON_CONTRACT: "busy", REVIEW: "wait", MAINTENANCE: "wait", SOLD: "off", RETIRED: "off" };
const CONTRACT_TONE: Record<ContractStatus, Tone> = { DRAFT: "idle", ACTIVE: "busy", CLOSED: "done", CANCELLED: "off" };

export function MachineStatusBadge({ status }: { status: MachineStatus }) {
  const t = useTranslations("enums.machineStatus");
  return <DotBadge tone={MACHINE_TONE[status]}>{t(status)}</DotBadge>;
}

export function ContractStatusBadge({ status }: { status: ContractStatus }) {
  const t = useTranslations("enums.contractStatus");
  return <DotBadge tone={CONTRACT_TONE[status]}>{t(status)}</DotBadge>;
}
