import { describe, it, expect, afterEach } from "vitest";
import { mkdtemp, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stagePaperModelCatalog } from "../../scripts/llm-proxy/backends/paper-model-catalog.mjs";
const roots = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
const model = (slug) => ({
  slug,
  display_name: slug,
  default_reasoning_level: "high",
  supported_reasoning_levels: [{ effort: "low" }, { effort: "high" }, { effort: "ultra" }],
  visibility: "list",
  input_modalities: ["text", "image"],
  context_window: 272000
});
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "paper-catalog-test-"));
  roots.push(root);
  const directory = join(root, "isolation");
  await mkdir(directory);
  return { directory, cache: join(root, "models_cache.json") };
}
describe("desktop model catalog in isolated paper chats", () => {
  it("carries new model capabilities without copying account metadata or changing the source cache", async () => {
    const f = await fixture();
    const source = JSON.stringify({
      identity: { account_id: "private-account" },
      etag: "private-tag",
      models: [model("gpt-6-astra"), model("gpt-6-sol")]
    });
    await writeFile(f.cache, source);
    const path = await stagePaperModelCatalog(f.directory, f.cache);
    const snapshot = JSON.parse(await readFile(path, "utf8"));
    expect(Object.keys(snapshot)).toEqual(["models"]);
    expect(snapshot.models.map((m) => m.slug)).toEqual(["gpt-6-astra", "gpt-6-sol"]);
    expect(snapshot.models[0].supported_reasoning_levels.at(-1).effort).toBe("ultra");
    expect(snapshot.models[0].input_modalities).toContain("image");
    expect(await readFile(f.cache, "utf8")).toBe(source);
  });
  it("refreshes the snapshot when the desktop adds another model", async () => {
    const f = await fixture();
    await writeFile(f.cache, JSON.stringify({ models: [model("gpt-6-sol")] }));
    const path = await stagePaperModelCatalog(f.directory, f.cache);
    await writeFile(
      f.cache,
      JSON.stringify({ models: [model("gpt-6-sol"), model("gpt-6-astra")] })
    );
    await stagePaperModelCatalog(f.directory, f.cache);
    expect(JSON.parse(await readFile(path, "utf8")).models).toHaveLength(2);
  });
  it("keeps the CLI fallback for missing, incomplete or invalid model caches", async () => {
    const f = await fixture();
    expect(await stagePaperModelCatalog(f.directory, f.cache)).toBeNull();
    for (const content of [
      "{",
      "{}",
      '{"models":[]}',
      '{"models":[{"slug":"missing capabilities"}]}'
    ]) {
      await writeFile(f.cache, content);
      expect(await stagePaperModelCatalog(f.directory, f.cache)).toBeNull();
    }
  });
});
