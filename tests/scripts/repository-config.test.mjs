import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  configureRepository,
  readRepositoryConfig,
  repositoryUrls
} from "../../scripts/repository-config.mjs";

describe("repository configuration", () => {
  it("rejects invalid or upstream release destinations", () => {
    for (const value of [
      undefined,
      "../repo",
      "user/repo/extra",
      "https://github.com/a/b",
      "vishnutskumar/zotero-ai-explain"
    ]) {
      expect(() => repositoryUrls(value)).toThrow();
    }
  });
  it("binds all release metadata to the owner's repository, retaining the upgrade identity", () => {
    const directory = mkdtempSync(join(tmpdir(), "paper-repository-"));
    try {
      mkdirSync(join(directory, "addon"));
      writeFileSync(
        join(directory, "repository.config.json"),
        JSON.stringify({ repository: null })
      );
      writeFileSync(
        join(directory, "addon/manifest.json"),
        JSON.stringify({ applications: { zotero: { id: "existing-id" } } })
      );
      writeFileSync(join(directory, "package.json"), JSON.stringify({ version: "0.5.0" }));
      expect(readRepositoryConfig(join(directory, "repository.config.json"))).toBeNull();
      configureRepository("example-owner/paper-chat", directory);
      const manifest = JSON.parse(readFileSync(join(directory, "addon/manifest.json"), "utf8"));
      expect(manifest.applications.zotero.id).toBe("existing-id");
      expect(manifest.applications.zotero.update_url).toBe(
        "https://github.com/example-owner/paper-chat/releases/latest/download/updates.json"
      );
      expect(readRepositoryConfig(join(directory, "repository.config.json"))).toBe(
        "example-owner/paper-chat"
      );
      const pkg = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
      expect(pkg.repository.url).toBe("https://github.com/example-owner/paper-chat.git");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
