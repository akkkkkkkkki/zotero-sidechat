import { readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/** Share model metadata, not the desktop config, sessions or cache identity.
 * Codex scopes its cache by client/provider identity. Copying models_cache.json
 * into our isolated custom-provider HOME is therefore not enough; use its
 * documented model_catalog_json input with a fresh metadata-only snapshot.
 */
export async function stagePaperModelCatalog(
  directory,
  cachePath = join(homedir(), ".codex", "models_cache.json")
) {
  let catalog;
  try {
    const info = await stat(cachePath);
    if (!info.isFile() || info.size > 16 * 1024 * 1024) return null;
    catalog = JSON.parse(await readFile(cachePath, "utf8"));
  } catch (error) {
    // A missing cache or an interrupted cache write must not break existing
    // installations; let Codex use its own catalog in that case.
    if (error.code === "ENOENT" || error instanceof SyntaxError) return null;
    throw error;
  }
  if (
    !Array.isArray(catalog?.models) ||
    !catalog.models.length ||
    !catalog.models.every(
      (m) =>
        m &&
        typeof m.slug === "string" &&
        typeof m.display_name === "string" &&
        typeof m.default_reasoning_level === "string" &&
        Array.isArray(m.supported_reasoning_levels) &&
        m.supported_reasoning_levels.every((e) => typeof e?.effort === "string")
    )
  )
    return null;
  const path = join(directory, "paper-model-catalog.json");
  await writeFile(path, JSON.stringify({ models: catalog.models }), { mode: 0o600 });
  return path;
}
