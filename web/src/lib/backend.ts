import { config } from "../config";

/** Sends the drawing ahead of the bid. Returns false when no backend is configured. */
export async function uploadDrawing(bytes: Uint8Array): Promise<boolean> {
  if (!config.backend) return false;
  const res = await fetch(`${config.backend}/api/drawings`, {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body: bytes as BodyInit,
  });
  if (!res.ok) throw new Error(`Backend refused the drawing (${res.status}).`);
  return true;
}
