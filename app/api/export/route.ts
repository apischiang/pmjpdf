import {
  buildSheetsExportPdfUrl,
  clampNumber,
  isValidA1Range,
  isValidGid,
} from "@/lib/sheets";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const spreadsheetId = searchParams.get("spreadsheetId")?.trim() ?? "";
  const gid = searchParams.get("gid")?.trim() ?? "";
  const range = searchParams.get("range")?.trim() ?? "";
  const sheetName = searchParams.get("sheetName")?.trim() ?? "";

  const marginTop = Number(searchParams.get("marginTop") ?? "0.4");
  const marginRight = Number(searchParams.get("marginRight") ?? "0.4");
  const marginBottom = Number(searchParams.get("marginBottom") ?? "0.4");
  const marginLeft = Number(searchParams.get("marginLeft") ?? "0.4");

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

  const pdfUrl = buildSheetsExportPdfUrl({
    spreadsheetId,
    gid,
    range: range || undefined,
    marginsInches: {
      top: clampNumber(marginTop, 0, 2),
      right: clampNumber(marginRight, 0, 2),
      bottom: clampNumber(marginBottom, 0, 2),
      left: clampNumber(marginLeft, 0, 2),
    },
    portrait: true,
    paperSize: "A4",
    gridlines: false,
  });

  const upstream = await fetch(pdfUrl, {
    cache: "no-store",
    redirect: "follow",
    headers: { "user-agent": "linktopdf/1.0" },
  });

  const contentType = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok) {
    const text = await upstream.text();
    return Response.json(
      { error: "Gagal membuat PDF", detail: text.slice(0, 300) },
      { status: 502 },
    );
  }

  if (!contentType.includes("application/pdf")) {
    const text = await upstream.text();
    return Response.json(
      {
        error:
          "Bukan PDF. Pastikan spreadsheet bisa diakses publik (Anyone with the link) dan gid/range benar.",
        detail: text.slice(0, 300),
      },
      { status: 400 },
    );
  }

  const filenameBase = safeFilename(
    sheetName || ["sheet", spreadsheetId.slice(0, 10), `gid${gid}`, range || "all"].join("_"),
  );

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "cache-control": "no-store",
      "content-disposition": `attachment; filename="${filenameBase}.pdf"`,
    },
  });
}
