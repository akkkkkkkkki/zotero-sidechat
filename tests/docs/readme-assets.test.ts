import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("README assets", () => {
  it("ships every locally referenced preview", () => {
    const readme = readFileSync("README.md", "utf8");
    const images = [...readme.matchAll(/!\[[^\]]*\]\((docs\/assets\/[^)]+)\)/gu)];
    expect(images.length).toBeGreaterThan(0);
    for (const match of images) expect(existsSync(match[1] ?? "")).toBe(true);
  });
});
