import { RowMenu } from "@/components/row-menu";
import { useTranslations } from "next-intl";
import { can, formatDuration, type MeResponse, type WorkOrderDto } from "@motorops/shared";
import { ActionButton, TaskStatusSelect } from "@/components/actions";
import { CreateForm } from "@/components/create-form";
import { DotBadge } from "@/components/dot-badge";
import { formatMinutes } from "@/lib/format";
import { DataTable } from "@/components/data-table";
import { SectionHead } from "@/components/section";

export function Tasks({ wo, me, manage, locked }: { wo: WorkOrderDto; me: MeResponse; manage: boolean; locked: boolean }) {
  const canWork = can(me, "workOrders.work") && !locked;
  const tr = useTranslations("workOrder");
  const times = useTranslations("times");
  const taskStatus = useTranslations("enums.taskStatus");
  return (
    <div className="grid gap-3">
      <SectionHead title={tr("tasks")} count={wo.tasks.length}>
        <div className="flex flex-wrap gap-2">
          {can(me, "time.correct") && wo.status !== "CANCELLED" && (
            <CreateForm
              endpoint="/work-sessions"
              schema="addSession"
              extra={{ workOrderId: wo.id }}
              timeZone={me.organization.timezone}
              title={times("newSession")}
              openLabel={times("addSession")}
              openVariant="outline"
              successText={times("sessionAdded")}
              fields={[
                { name: "employeeId", label: times("employee"), type: "picker", picker: "employee", required: true },
                { name: "taskId", label: tr("task"), type: "select", options: [{ value: "", label: tr("wholeWorkOrder") }, ...wo.tasks.map((t) => ({ value: t.id, label: t.description }))] },
                { name: "startedAt", label: times("start"), type: "datetime-local", required: true },
                { name: "endedAt", label: times("end"), type: "datetime-local", required: true },
                { name: "reason", label: times("reason"), required: true, hint: times("reasonHint") },
              ]}
            />
          )}
          {manage && !locked && <NewTask workOrderId={wo.id} />}
        </div>
      </SectionHead>
      <DataTable
        rows={wo.tasks}
        rowKey={(t) => t.id}
        empty={tr("noTasks")}
        columns={[
          {
            header: tr("task"),
            className: "min-w-36 whitespace-normal",
            cell: (t) => {
              const names = wo.assignments.filter((a) => a.taskId === t.id).map((a) => a.employeeName);
              return (
                <>
                  {t.description}
                  {names.length > 0 && <span className="block text-xs text-muted-foreground">{tr("assignedTo")}: {names.join(", ")}</span>}
                </>
              );
            },
          },
          {
            header: tr("status"),
            cell: (t) => (canWork ? <TaskStatusSelect workOrderId={wo.id} taskId={t.id} status={t.status} label={t.description} /> : taskStatus(t.status)),
          },
          {
            header: tr("billing"),
            cell: (t) =>
              !t.billable ? (
                <span className="text-muted-foreground">{tr("notBillable")}</span>
              ) : t.approvedAt ? (
                <DotBadge tone="done">{tr("approved")}</DotBadge>
              ) : (
                <DotBadge tone="wait">{tr("notApproved")}</DotBadge>
              ),
          },
          {
            header: tr("workedShort"),
            className: "tabular-nums",
            cell: (t) => (
              <>
                {t.workedSeconds ? formatDuration(t.workedSeconds * 1000) : "—"}
                {t.estimatedMinutes ? <span className="block text-xs text-muted-foreground">{tr("ofEstimated", { time: formatMinutes(t.estimatedMinutes) })}</span> : null}
              </>
            ),
          },
          {
            header: tr("actions"),
            kind: "actions",
            show: manage && !locked,
            cell: (t) => (
              <RowMenu label={t.description}>
              <CreateForm
                method="PATCH"
                endpoint={`/work-orders/${wo.id}/tasks/${t.id}`}
                schema="updateTask"
                title={tr("editTask")}
                openLabel={tr("edit")}
                openVariant="outline"
                successText={tr("taskUpdated")}
                fields={[
                  { name: "description", label: tr("description"), required: true, wide: true, defaultValue: t.description },
                  { name: "estimatedMinutes", label: tr("estimatedMinutes"), type: "number", inputMode: "numeric", defaultValue: t.estimatedMinutes?.toString() ?? "" },
                  {
                    name: "billable",
                    label: tr("billing"),
                    type: "select",
                    defaultValue: String(t.billable),
                    hint: tr("billingEditHint"),
                    options: [
                      { value: "true", label: tr("billable") },
                      { value: "false", label: tr("notBillable") },
                    ],
                  },
                ]}
              />
              <ActionButton
                method="DELETE"
                path={`/work-orders/${wo.id}/tasks/${t.id}`}
                label={tr("deleteTask")}
                danger
                confirmText={tr("deleteTaskConfirm", { task: t.description })}
                successText={tr("taskDeleted")}
              />
              </RowMenu>
            ),
          },
        ]}
      />
    </div>
  );
}

function NewTask({ workOrderId }: { workOrderId: string }) {
  const tr = useTranslations("workOrder");
  return (
    <CreateForm
      endpoint={`/work-orders/${workOrderId}/tasks`} schema="createTask"
      title={tr("newTask")}
      openLabel={tr("addTask")}
      openVariant="outline"
      successText={tr("taskAdded")}
      fields={[
        { name: "description", label: tr("description"), required: true, wide: true },
        { name: "estimatedMinutes", label: tr("estimatedMinutes"), type: "number", inputMode: "numeric" },
        {
          name: "billable",
          label: tr("billing"),
          type: "select",
          defaultValue: "true",
          hint: tr("billableHint"),
          options: [
            { value: "true", label: tr("billable") },
            { value: "false", label: tr("notBillableExample") },
          ],
        },
      ]}
    />
  );
}
