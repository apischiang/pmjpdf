"use client";

import { parseSpreadsheetLink } from "@/lib/sheets";
import { useMemo, useState } from "react";

type PreviewData = {
  headers: string[];
  rows: string[][];
  source: { spreadsheetId: string; gid: string; range: string | null };
};

type SheetOption = { gid: string; name: string };

function buildApiUrl(path: string, params: Record<string, string | number | null | undefined>) {
  const url = new URL(path, window.location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function formatInches(value: number) {
  const v = Number.isFinite(value) ? value : 0;
  return `${v}"`;
}

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

export default function HomeClient() {
  const [linkInput, setLinkInput] = useState("");
  const parsed = useMemo(() => parseSpreadsheetLink(linkInput), [linkInput]);

  const [gid, setGid] = useState("");
  const [range, setRange] = useState("B4:M54");

  const [sheetOptions, setSheetOptions] = useState<SheetOption[]>([]);
  const [isLoadingSheets, setIsLoadingSheets] = useState(false);
  const [sheetsError, setSheetsError] = useState<string | null>(null);

  const [marginTop, setMarginTop] = useState(0.4);
  const [marginRight, setMarginRight] = useState(0.4);
  const [marginBottom, setMarginBottom] = useState(0.4);
  const [marginLeft, setMarginLeft] = useState(0.4);

  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"embed" | "data">("embed");

  const spreadsheetId = parsed.spreadsheetId ?? "";
  const effectiveGid = gid || parsed.gid || "";

  const selectedSheetName = useMemo(() => {
    const match = sheetOptions.find((s) => s.gid === effectiveGid);
    return match?.name ?? "";
  }, [sheetOptions, effectiveGid]);

  const previewUrl = useMemo(() => {
    if (!spreadsheetId || !effectiveGid) return "";
    return buildApiUrl("/api/preview", {
      spreadsheetId,
      gid: effectiveGid,
      range,
    });
  }, [spreadsheetId, effectiveGid, range]);

  const exportUrl = useMemo(() => {
    if (!spreadsheetId || !effectiveGid) return "";
    return buildApiUrl("/api/export", {
      spreadsheetId,
      gid: effectiveGid,
      range,
      marginTop,
      marginRight,
      marginBottom,
      marginLeft,
      sheetName: selectedSheetName,
    });
  }, [
    spreadsheetId,
    effectiveGid,
    range,
    marginTop,
    marginRight,
    marginBottom,
    marginLeft,
    selectedSheetName,
  ]);

  const embedUrl = useMemo(() => {
    if (!spreadsheetId || !effectiveGid) return "";
    const url = new URL(
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/preview/sheet`,
    );
    url.searchParams.set("gid", effectiveGid);
    return url.toString();
  }, [spreadsheetId, effectiveGid]);

  const embedPubhtmlUrl = useMemo(() => {
    if (!spreadsheetId || !effectiveGid) return "";
    const url = new URL(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/pubhtml`);
    url.searchParams.set("gid", effectiveGid);
    url.searchParams.set("single", "true");
    url.searchParams.set("widget", "true");
    url.searchParams.set("headers", "false");
    return url.toString();
  }, [spreadsheetId, effectiveGid]);

  async function loadSheets() {
    if (!spreadsheetId) return;
    setIsLoadingSheets(true);
    setSheetsError(null);
    try {
      const url = buildApiUrl("/api/sheets", { spreadsheetId });
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setSheetOptions([]);
        setSheetsError(data?.error ?? "Gagal memuat daftar sheet");
        return;
      }
      const sheets = Array.isArray(data?.sheets) ? (data.sheets as SheetOption[]) : [];
      setSheetOptions(sheets);
      if (!gid && !parsed.gid && sheets[0]?.gid) {
        setGid(sheets[0].gid);
      }
    } catch (e) {
      setSheetOptions([]);
      setSheetsError(String(e));
    } finally {
      setIsLoadingSheets(false);
    }
  }

  async function runPreview() {
    if (!previewUrl) return;
    setIsPreviewing(true);
    setPreviewError(null);
    setPreview(null);
    try {
      const res = await fetch(previewUrl, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setPreviewError(data?.error ?? "Gagal preview");
        return;
      }
      setPreview(data);
    } catch (e) {
      setPreviewError(String(e));
    } finally {
      setIsPreviewing(false);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
  }

  async function downloadPdf() {
    if (!exportUrl) return;
    setIsDownloading(true);
    setDownloadError(null);
    try {
      const ua = navigator.userAgent;
      const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR/i.test(ua);
      if (isSafari) {
        const a = document.createElement("a");
        a.href = exportUrl;
        a.rel = "noopener";
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }

      const res = await fetch(exportUrl, { cache: "no-store" });
      if (!res.ok) {
        let errorText = "Gagal mengunduh PDF";
        try {
          const data = await res.json();
          if (typeof data?.error === "string") errorText = data.error;
        } catch {
          const t = await res.text();
          if (t) errorText = t.slice(0, 200);
        }
        setDownloadError(errorText);
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;

      const base = safeFilename(selectedSheetName || `gid${effectiveGid}` || "sheet");
      a.download = `${base || "sheet"}.pdf`;

      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-[radial-gradient(1200px_circle_at_20%_10%,rgba(12,74,110,0.10),transparent_55%),radial-gradient(900px_circle_at_90%_40%,rgba(124,58,237,0.10),transparent_50%),linear-gradient(to_bottom,#fafafa,#ffffff)] dark:bg-[radial-gradient(1200px_circle_at_20%_10%,rgba(56,189,248,0.10),transparent_55%),radial-gradient(900px_circle_at_90%_40%,rgba(167,139,250,0.10),transparent_50%),linear-gradient(to_bottom,#050505,#0a0a0a)]">
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 py-10 sm:px-8 sm:py-14">
        <header className="flex flex-col gap-4">
          <div className="inline-flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-black/90 text-white shadow-[0_10px_30px_rgba(0,0,0,0.12)] dark:bg-white/90 dark:text-black">
              <div className="grid h-full w-full place-items-center text-sm font-semibold tracking-tight">
                PDF
              </div>
            </div>
            <div className="flex flex-col">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                Link → PDF (Google Sheets)
              </h1>
              <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                Paste link spreadsheet, pilih gid + range, atur margin 0.4{"\""}, lalu download PDF.
              </p>
            </div>
          </div>
        </header>

        <div className="mt-10 grid gap-6 lg:grid-cols-[420px_1fr]">
          <section className="rounded-3xl border border-black/10 bg-white/70 p-5 shadow-[0_20px_70px_rgba(0,0,0,0.06)] backdrop-blur-xl dark:border-white/10 dark:bg-black/40 sm:p-6">
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium uppercase tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
                  Link Spreadsheet
                </label>
                <input
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=0"
                  className="h-12 w-full rounded-2xl border border-black/10 bg-white px-4 text-sm text-zinc-900 shadow-sm outline-none ring-0 placeholder:text-zinc-400 focus:border-zinc-900/40 dark:border-white/10 dark:bg-black/40 dark:text-zinc-50 dark:placeholder:text-zinc-500"
                />
                <div className="grid gap-2 rounded-2xl bg-zinc-50 px-4 py-3 text-xs text-zinc-700 dark:bg-white/5 dark:text-zinc-300">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-zinc-500 dark:text-zinc-400">spreadsheetId</span>
                    <span className="font-mono">{spreadsheetId || "-"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-zinc-500 dark:text-zinc-400">gid (dari link)</span>
                    <span className="font-mono">{parsed.gid || "-"}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-medium uppercase tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
                    Sheet
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={effectiveGid}
                      onChange={(e) => setGid(e.target.value)}
                      disabled={!sheetOptions.length}
                      className="h-12 w-full min-w-0 rounded-2xl border border-black/10 bg-white px-4 text-sm text-zinc-900 shadow-sm outline-none focus:border-zinc-900/40 disabled:opacity-60 dark:border-white/10 dark:bg-black/40 dark:text-zinc-50"
                    >
                      {sheetOptions.length ? (
                        sheetOptions.map((s) => (
                          <option key={s.gid} value={s.gid}>
                            {s.name} (gid {s.gid})
                          </option>
                        ))
                      ) : (
                        <option value="">{parsed.gid ? `gid ${parsed.gid}` : "Muat daftar sheet"}</option>
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={loadSheets}
                      disabled={!spreadsheetId || isLoadingSheets}
                      className="shrink-0 rounded-2xl border border-black/10 bg-white px-3 text-xs font-medium text-zinc-900 shadow-sm hover:bg-zinc-50 disabled:opacity-60 dark:border-white/10 dark:bg-black/30 dark:text-zinc-50 dark:hover:bg-white/5"
                    >
                      {isLoadingSheets ? "Memuat…" : "Muat"}
                    </button>
                  </div>
                  {sheetsError && (
                    <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-900 dark:text-red-200">
                      {sheetsError}
                    </div>
                  )}
                  {!sheetOptions.length && (
                    <div className="text-[11px] leading-5 text-zinc-500 dark:text-zinc-400">
                      Alternatif: isi manual gid lewat link (contoh: #gid=0).
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-medium uppercase tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
                    Range (A1)
                  </label>
                  <input
                    value={range}
                    onChange={(e) => setRange(e.target.value)}
                    placeholder="B4:M54"
                    className="h-12 w-full rounded-2xl border border-black/10 bg-white px-4 text-sm text-zinc-900 shadow-sm outline-none focus:border-zinc-900/40 dark:border-white/10 dark:bg-black/40 dark:text-zinc-50"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium uppercase tracking-[0.14em] text-zinc-600 dark:text-zinc-400">
                    Margin (inci)
                  </label>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {formatInches(marginTop)} / {formatInches(marginRight)} / {formatInches(marginBottom)} /{" "}
                    {formatInches(marginLeft)}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-2">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">Top</span>
                    <input
                      type="number"
                      step="0.05"
                      value={marginTop}
                      onChange={(e) => setMarginTop(Number(e.target.value))}
                      className="h-12 w-full rounded-2xl border border-black/10 bg-white px-4 text-sm text-zinc-900 shadow-sm outline-none focus:border-zinc-900/40 dark:border-white/10 dark:bg-black/40 dark:text-zinc-50"
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">Right</span>
                    <input
                      type="number"
                      step="0.05"
                      value={marginRight}
                      onChange={(e) => setMarginRight(Number(e.target.value))}
                      className="h-12 w-full rounded-2xl border border-black/10 bg-white px-4 text-sm text-zinc-900 shadow-sm outline-none focus:border-zinc-900/40 dark:border-white/10 dark:bg-black/40 dark:text-zinc-50"
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">Bottom</span>
                    <input
                      type="number"
                      step="0.05"
                      value={marginBottom}
                      onChange={(e) => setMarginBottom(Number(e.target.value))}
                      className="h-12 w-full rounded-2xl border border-black/10 bg-white px-4 text-sm text-zinc-900 shadow-sm outline-none focus:border-zinc-900/40 dark:border-white/10 dark:bg-black/40 dark:text-zinc-50"
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">Left</span>
                    <input
                      type="number"
                      step="0.05"
                      value={marginLeft}
                      onChange={(e) => setMarginLeft(Number(e.target.value))}
                      className="h-12 w-full rounded-2xl border border-black/10 bg-white px-4 text-sm text-zinc-900 shadow-sm outline-none focus:border-zinc-900/40 dark:border-white/10 dark:bg-black/40 dark:text-zinc-50"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={runPreview}
                  disabled={!previewUrl || isPreviewing}
                  className="inline-flex h-12 items-center justify-center rounded-2xl bg-zinc-900 px-4 text-sm font-medium text-white shadow-sm transition disabled:cursor-not-allowed disabled:bg-zinc-400 dark:bg-white dark:text-black dark:disabled:bg-white/30"
                >
                  {isPreviewing ? "Memuat…" : "Preview"}
                </button>
                <button
                  type="button"
                  onClick={downloadPdf}
                  disabled={!exportUrl || isDownloading}
                  className="inline-flex h-12 items-center justify-center rounded-2xl border border-black/10 bg-white px-4 text-sm font-medium text-zinc-900 shadow-sm transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-black/30 dark:text-zinc-50 dark:hover:bg-white/5"
                >
                  {isDownloading ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-900/30 border-t-zinc-900 dark:border-white/25 dark:border-t-white" />
                      Mengunduh…
                    </span>
                  ) : (
                    "Download PDF"
                  )}
                </button>
              </div>
              {downloadError && (
                <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-900 dark:text-red-200">
                  {downloadError}
                </div>
              )}

              <div className="grid gap-3 rounded-2xl bg-zinc-50 px-4 py-4 text-xs text-zinc-700 dark:bg-white/5 dark:text-zinc-300">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-zinc-500 dark:text-zinc-400">URL PDF</span>
                  <button
                    type="button"
                    onClick={() => exportUrl && copy(exportUrl)}
                    disabled={!exportUrl}
                    className="rounded-lg bg-black/5 px-2 py-1 text-xs font-medium text-zinc-800 hover:bg-black/10 disabled:opacity-50 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15"
                  >
                    Salin
                  </button>
                </div>
                <div className="break-all font-mono text-[11px] leading-5">{exportUrl || "-"}</div>
              </div>

              <div className="text-xs leading-6 text-zinc-500 dark:text-zinc-400">
                Spreadsheet harus publik (Anyone with the link). Jika tidak, Google akan mengembalikan halaman login, bukan PDF.
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-black/10 bg-white/70 p-5 shadow-[0_20px_70px_rgba(0,0,0,0.06)] backdrop-blur-xl dark:border-white/10 dark:bg-black/40 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-col">
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  Preview Spreadsheet
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Mode embed menampilkan tampilan Google Sheets langsung.
                </p>
              </div>
              <div className="inline-flex rounded-2xl border border-black/10 bg-white p-1 dark:border-white/10 dark:bg-black/30">
                <button
                  type="button"
                  onClick={() => setPreviewMode("embed")}
                  className={`rounded-xl px-3 py-2 text-xs font-medium transition ${
                    previewMode === "embed"
                      ? "bg-zinc-900 text-white dark:bg-white dark:text-black"
                      : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/10"
                  }`}
                >
                  Embed Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("data")}
                  className={`rounded-xl px-3 py-2 text-xs font-medium transition ${
                    previewMode === "data"
                      ? "bg-zinc-900 text-white dark:bg-white dark:text-black"
                      : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/10"
                  }`}
                >
                  Data Table
                </button>
              </div>
            </div>

            <div className="mt-5">
              {previewMode === "embed" && (
                <div className="space-y-3">
                  {!embedUrl ? (
                    <div className="rounded-2xl border border-dashed border-black/10 bg-white/40 px-5 py-10 text-sm text-zinc-600 dark:border-white/10 dark:bg-black/20 dark:text-zinc-400">
                      Isi link spreadsheet dan gid untuk menampilkan embed.
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-2xl border border-black/10 bg-white/60 dark:border-white/10 dark:bg-black/20">
                      <iframe
                        src={embedUrl}
                        key={embedUrl}
                        title="Google Sheets Embed Preview"
                        className="h-[620px] w-full"
                        loading="lazy"
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-zinc-50 px-4 py-3 text-xs text-zinc-700 dark:bg-white/5 dark:text-zinc-300">
                    <div className="font-mono break-all">{embedUrl || "-"}</div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => embedUrl && copy(embedUrl)}
                        disabled={!embedUrl}
                        className="rounded-lg bg-black/5 px-2 py-1 text-xs font-medium text-zinc-800 hover:bg-black/10 disabled:opacity-50 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15"
                      >
                        Salin URL Embed
                      </button>
                      <button
                        type="button"
                        onClick={() => embedUrl && window.open(embedUrl, "_blank", "noopener,noreferrer")}
                        disabled={!embedUrl}
                        className="rounded-lg bg-black/5 px-2 py-1 text-xs font-medium text-zinc-800 hover:bg-black/10 disabled:opacity-50 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15"
                      >
                        Buka Tab Baru
                      </button>
                    </div>
                  </div>
                  <div className="rounded-2xl bg-zinc-50 px-4 py-3 text-xs leading-6 text-zinc-600 dark:bg-white/5 dark:text-zinc-300">
                    Jika iframe kosong, biasanya akses sheet belum publik. Coba set link sharing ke{" "}
                    <span className="font-medium">Anyone with the link</span>. Opsi alternatif (jika perlu):
                    <button
                      type="button"
                      onClick={() => embedPubhtmlUrl && window.open(embedPubhtmlUrl, "_blank", "noopener,noreferrer")}
                      disabled={!embedPubhtmlUrl}
                      className="ml-2 rounded-lg bg-black/5 px-2 py-1 text-xs font-medium text-zinc-800 hover:bg-black/10 disabled:opacity-50 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15"
                    >
                      Buka mode pubhtml
                    </button>
                  </div>
                </div>
              )}

              {previewMode === "data" && !preview && !previewError && (
                <div className="rounded-2xl border border-dashed border-black/10 bg-white/40 px-5 py-10 text-sm text-zinc-600 dark:border-white/10 dark:bg-black/20 dark:text-zinc-400">
                  Klik Preview untuk melihat data.
                </div>
              )}

              {previewMode === "data" && previewError && (
                <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-4 text-sm text-red-900 dark:text-red-200">
                  {previewError}
                </div>
              )}

              {previewMode === "data" && preview && (
                <div className="overflow-hidden rounded-2xl border border-black/10 bg-white/60 dark:border-white/10 dark:bg-black/20">
                  <div className="overflow-auto">
                    <table className="min-w-full border-separate border-spacing-0 text-left text-sm">
                      <thead className="sticky top-0 bg-white/90 backdrop-blur dark:bg-black/60">
                        <tr>
                          {preview.headers.map((h, idx) => (
                            <th
                              key={`${h}-${idx}`}
                              className="whitespace-nowrap border-b border-black/10 px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-600 dark:border-white/10 dark:text-zinc-400"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {preview.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="odd:bg-black/[0.015] dark:odd:bg-white/[0.03]">
                            {row.map((cell, cIdx) => (
                              <td
                                key={`${rIdx}-${cIdx}`}
                                className="whitespace-nowrap border-b border-black/5 px-4 py-3 text-zinc-900 dark:border-white/5 dark:text-zinc-100"
                              >
                                {cell || <span className="text-zinc-400 dark:text-zinc-500">—</span>}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/10 bg-white/70 px-4 py-3 text-xs text-zinc-600 dark:border-white/10 dark:bg-black/30 dark:text-zinc-400">
                    <div className="font-mono">
                      gid={preview.source.gid}
                      {preview.source.range ? ` • range=${preview.source.range}` : ""}
                    </div>
                    <div>{preview.rows.length} baris</div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
