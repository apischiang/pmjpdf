export type ParsedSpreadsheetLink = {
  spreadsheetId: string | null;
  gid: string | null;
};

export type PdfMarginsInches = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export function parseSpreadsheetLink(input: string): ParsedSpreadsheetLink {
  const trimmed = input.trim();
  if (!trimmed) return { spreadsheetId: null, gid: null };

  const directIdMatch = trimmed.match(/^[a-zA-Z0-9-_]{20,}$/);
  if (directIdMatch) return { spreadsheetId: trimmed, gid: null };

  try {
    const url = new URL(trimmed);
    const idMatch = url.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    const spreadsheetId = idMatch?.[1] ?? null;

    const gidFromSearch = url.searchParams.get("gid");
    const gidFromHash = (() => {
      const hash = url.hash?.startsWith("#") ? url.hash.slice(1) : url.hash;
      if (!hash) return null;
      const params = new URLSearchParams(hash);
      return params.get("gid");
    })();

    return { spreadsheetId, gid: gidFromSearch ?? gidFromHash };
  } catch {
    return { spreadsheetId: null, gid: null };
  }
}

export function isValidGid(gid: string): boolean {
  return /^[0-9]+$/.test(gid);
}

export function isValidA1Range(range: string): boolean {
  return /^[A-Za-z]{1,3}[0-9]{1,7}:[A-Za-z]{1,3}[0-9]{1,7}$/.test(range);
}

export function clampNumber(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function buildGvizJsonUrl(input: {
  spreadsheetId: string;
  gid: string;
  range?: string;
}): string {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(input.spreadsheetId)}/gviz/tq`;
  const url = new URL(base);
  url.searchParams.set("tqx", "out:json");
  url.searchParams.set("gid", input.gid);
  if (input.range) url.searchParams.set("range", input.range);
  return url.toString();
}

export function buildSheetsExportPdfUrl(input: {
  spreadsheetId: string;
  gid: string;
  range?: string;
  marginsInches: PdfMarginsInches;
  portrait?: boolean;
  paperSize?: "A4" | "letter" | "legal";
  scale?: 1 | 2 | 3 | 4;
  gridlines?: boolean;
}): string {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(input.spreadsheetId)}/export`;
  const url = new URL(base);

  url.searchParams.set("format", "pdf");
  url.searchParams.set("gid", input.gid);
  if (input.range) url.searchParams.set("range", input.range);

  url.searchParams.set("top_margin", String(input.marginsInches.top));
  url.searchParams.set("right_margin", String(input.marginsInches.right));
  url.searchParams.set("bottom_margin", String(input.marginsInches.bottom));
  url.searchParams.set("left_margin", String(input.marginsInches.left));

  url.searchParams.set("portrait", String(input.portrait ?? true));
  url.searchParams.set("size", input.paperSize ?? "A4");
  if (input.scale) url.searchParams.set("scale", String(input.scale));

  url.searchParams.set("fitw", "true");
  url.searchParams.set("sheetnames", "false");
  url.searchParams.set("printtitle", "false");
  url.searchParams.set("pagenumbers", "false");
  url.searchParams.set("gridlines", String(input.gridlines ?? false));
  url.searchParams.set("fzr", "false");

  return url.toString();
}

