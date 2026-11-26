import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  readRepositoryConfig,
  repositoryUrls,
  unconfiguredUpdateUrl
} from "../../scripts/repository-config.mjs";

const manifest = JSON.parse(readFileSync("addon/manifest.json", "utf8"));

describe("addon manifest", () => {
  it("localizes the native section header through its label attribute", () => {
    for (const locale of ["en-US", "zh-CN"]) {
      const fluent = readFileSync(`addon/locale/${locale}/zotero-ai-paper-chats.ftl`, "utf8");
      expect(fluent).toMatch(/zotero-ai-paper-chat-header =\s*\n\s+\.label =/u);
      expect(fluent).toContain(".tooltiptext =");
    }
  });

  it("uses a Zotero-compatible email-style extension id", () => {
    expect(manifest.applications.zotero.id).toBe("zotero-ai-explain@vishnutskumar.github.io");
    expect(manifest.applications.zotero.id).toMatch(/^[^@\s]+@[^@\s]+\.[^@\s]+$/u);
  });

  it("declares the Zotero-required update manifest URL", () => {
    const repository = readRepositoryConfig();
    expect(manifest.applications.zotero.update_url).toBe(
      repository ? repositoryUrls(repository).updateUrl : unconfiguredUpdateUrl
    );
  });

  it("does not declare a Gecko fallback that can override Zotero compatibility", () => {
    expect(manifest).not.toHaveProperty("browser_specific_settings");
  });

  it("declares the tested Zotero compatibility range", () => {
    expect(manifest.applications.zotero).toMatchObject({
      strict_min_version: "8.0",
      strict_max_version: "10.99.99"
    });
  });
});
