import type { NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import { dateInZone, toCsv, type Page } from "@motorops/shared";
import { apiGet, ApiError, getMe } from "@/lib/api.server";
import { EXPORTS, type ExportContext, type ExportList } from "@/lib/exports";

// ponytail: row cap per file (100 requests to the API); if reached, the file says so and dates are used to filter.
const MAX_ROWS = 10_000;

/** List as CSV for Excel, with the screen's filters. Permissions and validation are the API's. */
export async function GET(request: NextRequest, { params }: RouteContext<"/exportar/[list]">) {
  const { list } = await params;
  if (!Object.hasOwn(EXPORTS, list)) return new Response(null, { status: 404 });
  const { endpoint, title, columns } = EXPORTS[list as ExportList];
  const [me, t] = await Promise.all([getMe(), getTranslations()]);
  const context: ExportContext = { t: t as unknown as ExportContext["t"], timeZone: me.organization.timezone };
  const query = new URLSearchParams(request.nextUrl.search);

  const rows: never[] = [];
  let truncated = false;
  try {
    if (list === "attendance") {
      rows.push(...(await apiGet<never[]>(`${endpoint}?${query}`)));
      truncated = rows.length >= 1000; // The API's cap on time lists.
    } else {
      query.set("pageSize", "100");
      for (let page = 1; ; page++) {
        query.set("page", String(page));
        const data = await apiGet<Page<never>>(`${endpoint}?${query}`);
        rows.push(...data.items);
        if (rows.length >= data.total || !data.items.length) break;
        if (rows.length >= MAX_ROWS) {
          truncated = true;
          break;
        }
      }
    }
  } catch (error) {
    if (error instanceof ApiError) return new Response(null, { status: error.status });
    throw error;
  }

  const csv = toCsv([
    columns.map(([header]) => context.t(header as never)),
    ...rows.map((row) => columns.map(([, value]) => value(row, context))),
    ...(truncated ? [[t("export.truncated", { n: rows.length })]] : []),
  ]);
  const name = `${t(`titles.${title}` as never)} ${dateInZone(new Date(), context.timeZone)}.csv`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${list}.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
