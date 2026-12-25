import { useTranslations } from "next-intl";
import { type WorkOrderDto } from "@motorops/shared";
import { ActionButton } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { SectionHead } from "@/components/section";

export function Assignments({ wo, manage }: { wo: WorkOrderDto; manage: boolean }) {
  const tr = useTranslations("workOrder");
  const taskName = (taskId: string | null) => (taskId ? (wo.tasks.find((t) => t.id === taskId)?.description ?? "—") : tr("wholeWorkOrder"));
  return (
    <div className="grid gap-3">
      <SectionHead title={tr("team")}>
        {manage && (
          <CreateForm
            endpoint={`/work-orders/${wo.id}/assignments`} schema="createAssignment"
            title={tr("assignEmployee")}
            openLabel={tr("assign")}
            openVariant="outline"
            successText={tr("assigned")}
            fields={[
              {
                name: "employeeId",
                label: tr("employee"),
                type: "picker",
                required: true,
                picker: "employee" as const,
              },
              {
                name: "taskId",
                label: tr("task"),
                type: "select",
                options: [{ value: "", label: tr("wholeWorkOrder") }, ...wo.tasks.map((t) => ({ value: t.id, label: t.description }))],
              },
            ]}
          />
        )}
      </SectionHead>
      {wo.assignments.length === 0 ? (
        <p className="text-muted-foreground">{tr("noAssignments")}</p>
      ) : (
        <ul className="grid gap-2 text-sm">
          {wo.assignments.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-card py-2 pr-2 pl-3 ring-1 ring-border">
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {a.employeeName} <span className="font-normal text-muted-foreground">{a.employeeCode}</span>
                </span>
                <span className="block truncate text-muted-foreground">{taskName(a.taskId)}</span>
              </span>
              {manage && (
                <ActionButton
                  method="DELETE"
                  path={`/work-orders/${wo.id}/assignments/${a.id}`}
                  label={tr("remove")}
                  danger
                  confirmText={tr("removeAssignmentConfirm", { name: a.employeeName })}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
