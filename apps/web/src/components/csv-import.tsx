"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CircleCheck, Download, Upload } from "lucide-react";
import { guessMapping, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, importFields, parseCsv, toCsv, type ImportKind, type ImportMapping, type ImportResultDto } from "@motorops/shared";
import { FormField } from "@/components/form-field";
import { Panel } from "@/components/section";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useApiAction } from "@/hooks/use-api-action";

/** Excel saves CSV as UTF-8 or, by default on Windows, in its old encoding; "Unicode Text" is UTF-16. */
function decode(buffer: ArrayBuffer) {
  const [a, b] = new Uint8Array(buffer);
  if (a === 0xff && b === 0xfe) return new TextDecoder("utf-16le").decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

/** An .xlsx is a zip and an .xls, an OLE document: neither is text. */
const isExcel = (buffer: ArrayBuffer) => ["80,75", "208,207"].includes(new Uint8Array(buffer).slice(0, 2).join());

/** Importing a list: choose the file, review which column is which, check and import. Nothing is saved until the last step. */
export function CsvImport({ kind, listHref }: { kind: ImportKind; listHref: string }) {
  const t = useTranslations("import");
  const { run, pending } = useApiAction();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [result, setResult] = useState<ImportResultDto | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const fields = importFields(kind);
  const label = (name: string) => t(`fields.${kind === "machines" && (name === "vin" || name === "odometer") ? `${name}Machine` : name}` as never);
  const headers = rows[0] ?? [];
  const missing = fields.filter((f) => f.required && mapping[f.name] === undefined);
  const example = (column: number | undefined) => (column === undefined ? "" : (rows.slice(1).find((r) => r[column])?.[column] ?? ""));

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setRows([]);
    setResult(null);
    setProblem(null);
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) return setProblem(t("tooBig"));
    const buffer = await file.arrayBuffer();
    if (isExcel(buffer)) return setProblem(t("isExcel"));
    const content = decode(buffer);
    const parsed = parseCsv(content);
    if (parsed.slice(1).every((r) => r.every((c) => !c))) return setProblem(t("noRows"));
    if (parsed.length - 1 > IMPORT_MAX_ROWS) return setProblem(t("tooMany", { n: IMPORT_MAX_ROWS }));
    setText(content);
    setRows(parsed);
    setMapping(guessMapping(kind, parsed[0]));
  }

  async function send(confirm: boolean) {
    const body = new FormData();
    body.set("mapping", JSON.stringify(mapping));
    body.set("confirm", String(confirm));
    body.set("file", new Blob([text], { type: "text/csv" }), "import.csv");
    const res = await run("POST", `/imports/${kind}`, body, { refresh: confirm });
    if (res.ok) setResult(res.data as unknown as ImportResultDto);
  }

  function template() {
    const url = URL.createObjectURL(new Blob([toCsv([fields.map((f) => label(f.name))])], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${t(`kinds.${kind}`)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (result?.done) {
    return (
      <Panel title={t("doneTitle")}>
        <p className="flex items-center gap-2">
          <CircleCheck className="size-5 shrink-0 text-positive" strokeWidth={1.75} aria-hidden />
          {t("doneText", { n: result.created })}
        </p>
        <Summary result={result} label={label} />
        <div className="flex flex-wrap gap-2">
          <Link href={listHref} className={buttonVariants()}>
            {t("seeList")}
          </Link>
          <Button
            variant="outline"
            onClick={() => {
              setRows([]);
              setResult(null);
            }}
          >
            {t("another")}
          </Button>
        </div>
      </Panel>
    );
  }

  return (
    <div className="grid max-w-4xl gap-6">
      <Panel title={t("fileTitle")} note={t("fileNote")}>
        <FormField name="file" label={t("file")} hint={t("fileHint", { n: IMPORT_MAX_ROWS })} error={problem ?? undefined}>
          <Input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" onChange={onFile} />
        </FormField>
        <Button variant="outline" className="justify-self-start" onClick={template}>
          <Download strokeWidth={1.5} aria-hidden />
          {t("template")}
        </Button>
      </Panel>

      {rows.length > 0 && (
        <Panel title={t("columnsTitle")}>
          <p className="text-sm text-muted-foreground">{t("columnsHint")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) => (
              <FormField key={f.name} name={f.name} label={label(f.name)} required={f.required} hint={example(mapping[f.name]) ? t("example", { value: example(mapping[f.name]).slice(0, 60) }) : undefined}>
                <NativeSelect
                  className="w-full"
                  value={mapping[f.name] ?? ""}
                  onChange={(e) => {
                    const next = { ...mapping };
                    if (e.target.value === "") delete next[f.name];
                    else next[f.name] = Number(e.target.value);
                    setMapping(next);
                    setResult(null);
                  }}
                >
                  <NativeSelectOption value="">{t("notInFile")}</NativeSelectOption>
                  {headers.map((h, i) => (
                    <NativeSelectOption key={i} value={i}>
                      {h || t("columnN", { n: i + 1 })}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </FormField>
            ))}
          </div>
          {missing.length > 0 && (
            <Alert variant="destructive">
              <AlertDescription>{t("missing", { fields: missing.map((f) => label(f.name)).join(", ") })}</AlertDescription>
            </Alert>
          )}
          {!result && (
            <Button className="justify-self-start" disabled={pending || missing.length > 0} onClick={() => send(false)}>
              {pending ? t("checking") : t("check")}
            </Button>
          )}
        </Panel>
      )}

      {result && (
        <Panel title={t("resultTitle")}>
          <p>{t("willCreate", { n: result.created })}</p>
          <Summary result={result} label={label} />
          <Button className="justify-self-start" disabled={pending || result.created === 0} onClick={() => send(true)}>
            <Upload strokeWidth={1.5} aria-hidden />
            {pending ? t("importing") : t("import", { n: result.created })}
          </Button>
        </Panel>
      )}
    </div>
  );
}

/** What is not imported and why, row by row. */
function Summary({ result, label }: { result: ImportResultDto; label: (name: string) => string }) {
  const t = useTranslations("import");
  return (
    <>
      {result.existing > 0 && <p className="text-sm text-muted-foreground">{t("existing", { n: result.existing })}</p>}
      {result.failed > 0 && (
        <>
          <p className="text-sm">{t("failed", { n: result.failed })}</p>
          <Table aria-label={t("failedTable")}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("row")}</TableHead>
                <TableHead>{t("problem")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.issues.map((i) => (
                <TableRow key={i.row}>
                  <TableCell className="tabular-nums">{i.row}</TableCell>
                  <TableCell className="whitespace-normal">{t(`issues.${i.code}`, { field: label(i.field), value: i.value || "—" })}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {result.failed > result.issues.length && <p className="text-sm text-muted-foreground">{t("moreFailed", { n: result.failed - result.issues.length })}</p>}
        </>
      )}
    </>
  );
}
