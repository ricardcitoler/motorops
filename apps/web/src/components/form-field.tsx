import { cloneElement, useId, type ReactElement } from "react";
import { CircleAlert } from "lucide-react";
import { useLocale } from "next-intl";
import { messageTranslator, VALIDATION_MESSAGES_ES } from "@motorops/shared";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const toSpanish = messageTranslator(VALIDATION_MESSAGES_ES);
/** The messages of the shared schemas are in English; Catalan users read them in Spanish, like the API's errors. */
export const useSchemaMessage = () => (useLocale() === "en" ? (message: string) => message : toSpanish);

/**
 * Label, control, help and error of a field. It gives the control its id, aria-describedby and aria-invalid,
 * so passing it the input is enough: `<FormField name="email" label="Email" error={...}><Input {...register("email")} /></FormField>`.
 */
export function FormField({
  name,
  label,
  hint,
  error,
  required,
  className,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  /** Marks the label with an asterisk (via CSS: it does not change the field's name). */
  required?: boolean;
  className?: string;
  children: ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>;
}) {
  const text = useSchemaMessage();
  // Its own id and not just the name: Next keeps previous pages mounted (hidden) and their fields have the same names.
  const id = `${name}${useId()}`;
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("grid content-start gap-2", className)}>
      <Label htmlFor={id} className={required ? "after:-ml-1 after:text-destructive after:content-['*'/'']" : undefined}>
        {label}
      </Label>
      {cloneElement(children, { id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm font-medium text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={2} aria-hidden />
          {text(error)}
        </p>
      )}
    </div>
  );
}
