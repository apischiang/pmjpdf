import { buildGvizJsonUrl, isValidA1Range, isValidGid } from "@/lib/sheets";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type GvizCell = { v?: unknown; f?: string } | null;
type GvizRow = { c?: GvizCell[] };
type GvizCol = { label?: string; id?: string };
type GvizTable = { cols?: GvizCol[]; rows?: GvizRow[] };
type GvizResponse = { table?: GvizTable };

function parseGvizJson(text: string): unknown {
  const prefix = "google.visualization.Query.setResponse(";
  const start = text.indexOf(prefix);
  if (start === -1) throw new Error("GViz response tidak valid");

  const afterPrefix = text.slice(start + prefix.length);
  const end = afterPrefix.lastIndexOf(");");
  if (end === -1) throw new Error("GViz response tidak valid");

  const jsonText = afterPrefix.slice(0, end);
  return JSON.parse(jsonText);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toCellValue(cell: GvizCell): string {
  if (!cell) return "";
  if (typeof cell.f === "string") return cell.f;
  if (cell.v === null || cell.v === undefined) return "";
  return String(cell.v);
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const spreadsheetId = searchParams.get("spreadsheetId")?.trim() ?? "";
  const gid = searchParams.get("gid")?.trim() ?? "";
  const range = searchParams.get("range")?.trim() ?? "";

  if (!spreadsheetId) {
    return Response.json(
      { error: "spreadsheetId wajib diisi" },
      { status: 400 },
    );
  }
  if (!gid || !isValidGid(gid)) {
    return Response.json({ error: "gid tidak valid" }, { status: 400 });
  }
  if (range && !isValidA1Range(range)) {
    return Response.json({ error: "range A1 tidak valid" }, { status: 400 });
  }

  const gvizUrl = buildGvizJsonUrl({ spreadsheetId, gid, range: range || undefined });
  const res = await fetch(gvizUrl, {
    cache: "no-store",
    redirect: "follow",
    headers: { "user-agent": "linktopdf/1.0" },
  });

  const text = await res.text();
  if (!res.ok) {
    return Response.json(
      { error: "Gagal mengambil data sheet", detail: text.slice(0, 300) },
      { status: 502 },
    );
  }

  let parsed: unknown;
  try {
    parsed = parseGvizJson(text);
  } catch (e) {
    return Response.json(
      { error: "Gagal parsing data sheet", detail: String(e) },
      { status: 502 },
    );
  }

  const response: GvizResponse = isRecord(parsed) ? (parsed as GvizResponse) : {};
  const table = response.table;
  const cols: GvizCol[] = Array.isArray(table?.cols) ? table.cols : [];
  const rows: GvizRow[] = Array.isArray(table?.rows) ? table.rows : [];

  const headers: string[] = cols.map((c: GvizCol, idx: number) => {
    const label = typeof c.label === "string" ? c.label.trim() : "";
    if (label) return label;
    const id = typeof c.id === "string" ? c.id.trim() : "";
    if (id) return id;
    return `Col ${idx + 1}`;
  });

  const values: string[][] = rows.map((r: GvizRow) => {
    const cells: GvizCell[] = Array.isArray(r.c) ? r.c : [];
    return headers.map((_, idx) => toCellValue(cells[idx]));
  });

  return Response.json(
    {
      headers,
      rows: values,
      source: { spreadsheetId, gid, range: range || null },
    },
    {
      headers: { "cache-control": "no-store" },
    },
  );
}
