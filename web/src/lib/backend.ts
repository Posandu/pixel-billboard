import { config } from "../config";

/**
 * Hand the drawing's bytes to the backend before bidding, so it can store them on Walrus
 * once the bid is paid. Returns false when no backend is configured (drawing won't be stored).
 */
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
