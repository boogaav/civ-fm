import { createHash } from "node:crypto";
// Stable IDs: a name-based UUID (v5 layout) of a key that survives renames and date moves.
export function stableId(key) {
  const h = createHash("sha1").update("civ.fm:" + key).digest("hex");
  return [h.slice(0, 8), h.slice(8, 12), "5" + h.slice(13, 16), "8" + h.slice(17, 20), h.slice(20, 32)].join("-");
}
