import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const imageAssetPattern = /^image-[a-f0-9]{64}$/;
const imageTypes = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" } as const;
function openAssets() {
  const path = process.env.VVE_DATABASE_PATH ?? join(process.cwd(), "data", "vve.sqlite");
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS chat_images (id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, bytes BLOB NOT NULL) STRICT");
  return db;
}
/** Called only after the screenshot's format and local reading were checked. */
export function storeChatImage(name: string, bytes: Buffer) {
  const extension = ("." + name.toLowerCase().split(".").at(-1)) as keyof typeof imageTypes;
  const mimeType = imageTypes[extension];
  if (!mimeType) throw new Error("Unsupported image type.");
  const assetId = "image-" + createHash("sha256").update(bytes).digest("hex");
  const db = openAssets();
  try { db.prepare("INSERT INTO chat_images VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING").run(assetId, name, mimeType, bytes); }
  finally { db.close(); }
  return { assetId, mimeType, bytes: bytes.length };
}
export function chatImageResponse(id: string) {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (!imageAssetPattern.test(id)) return Response.json({ error: "Image not found." }, { status: 404, headers });
  const db = openAssets();
  try {
    const row = db.prepare("SELECT name,mime,bytes FROM chat_images WHERE id=?").get(id) as { name: string; mime: string; bytes: Uint8Array } | undefined;
    if (!row || !Object.values(imageTypes).includes(row.mime as typeof imageTypes[keyof typeof imageTypes])) return Response.json({ error: "Image not found." }, { status: 404, headers });
    return new Response(new Uint8Array(row.bytes), { headers: { ...headers, "Content-Type": row.mime, "Content-Disposition": "inline; filename*=UTF-8''" + encodeURIComponent(row.name) } });
  } finally { db.close(); }
}
