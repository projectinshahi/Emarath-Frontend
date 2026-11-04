import { apiGetBlob } from "@/lib/api-client";

/** Saves a Blob as a file download in the browser. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoked on the next tick so the click has taken the URL first.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Downloads a CSV export through the API client, as the Leads export does: an expired access
 * token is refreshed, and a refusal throws an `ApiError` rather than navigating the tab to the
 * raw error, which a plain link to the URL did. Named as the server names it,
 * `<name>-YYYYMMDD-HHmmss.csv` (local time here; the browser can't read the server's header).
 */
export async function downloadCsv(
  path: string,
  params: URLSearchParams,
  name: string,
): Promise<void> {
  const blob = await apiGetBlob(path, params);
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  saveBlob(blob, `${name}-${stamp}.csv`);
}
