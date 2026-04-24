import type { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SheetOption = { gid: string; name: string };

function decodeGoogleEscapes(input: string): string {
  return input
    .replaceAll("\\/", "/")
    .replaceAll("\\u003d", "=")
    .replaceAll("\\u0026", "&")
    .replaceAll("\\u0027", "'")
    .replaceAll("\\u003c", "<")
    .replaceAll("\\u003e", ">")
    .replaceAll("\\u0022", '"');
}

function extractGidFromUrl(url: string): string | null {
  const match = /[?#&]gid=([0-9]+)/.exec(url);
  return match?.[1] ?? null;
}

function parseSheetsFromPreviewHtml(html: string): SheetOption[] {
  const out: SheetOption[] = [];
  const re =
    /items\.push\(\{[\s\S]*?name:\s*"([^"]+)"[\s\S]*?(?:gid:\s*"([0-9]+)"|pageUrl:\s*"([^"]+)")[\s\S]*?\}\);/g;

  for (const match of html.matchAll(re)) {
    const name = decodeGoogleEscapes(match[1]).trim();
    const gidFromField = match[2] ? decodeGoogleEscapes(match[2]).trim() : "";
    const pageUrl = match[3] ? decodeGoogleEscapes(match[3]) : "";
    const gid = gidFromField || extractGidFromUrl(pageUrl);
    if (!gid || !name) continue;
    out.push({ gid, name });
  }

  const seen = new Set<string>();
  return out.filter((s) => {
    if (seen.has(s.gid)) return false;
    seen.add(s.gid);
    return true;
  });
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const spreadsheetId = searchParams.get("spreadsheetId")?.trim() ?? "";

  if (!spreadsheetId) {
    return Response.json(
      { error: "spreadsheetId wajib diisi" },
      { status: 400 },
    );
  }

  const previewUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/preview`;
  const res = await fetch(previewUrl, {
    cache: "no-store",
    redirect: "follow",
    headers: { "user-agent": "linktopdf/1.0" },
  });

  const text = await res.text();
  if (!res.ok) {
    return Response.json(
      { error: "Gagal mengambil daftar sheet", detail: text.slice(0, 300) },
      { status: 502 },
    );
  }

  const sheets = parseSheetsFromPreviewHtml(text);
  if (!sheets.length) {
    return Response.json(
      {
        error:
          "Tidak menemukan daftar sheet. Pastikan spreadsheet publik (Anyone with the link).",
      },
      { status: 400 },
    );
  }

  return Response.json(
    { sheets },
    {
      headers: { "cache-control": "no-store" },
    },
  );
}
