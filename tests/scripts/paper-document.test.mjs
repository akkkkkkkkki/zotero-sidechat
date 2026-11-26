import { it, expect, vi } from "vitest";
import { paperDocument } from "../../scripts/llm-proxy/backends/paper-document.mjs";
it("exposes bounded page reading and always disposes renderers", async () => {
  const pdf = {
    pages: 4,
    toolPages: vi.fn(async () => [{ type: "inputText", text: "Page" }]),
    dispose: vi.fn(async () => {})
  };
  const open = vi.fn(async () => pdf);
  expect(await paperDocument({ path: "/paper.pdf", action: "info" }, undefined, open)).toEqual({
    pages: 4
  });
  expect(pdf.dispose).toHaveBeenCalledOnce();
  await paperDocument({ path: "/paper.pdf", action: "pages", pages: [2] }, undefined, open);
  expect(pdf.toolPages).toHaveBeenCalledWith({ pages: [2] });
  await expect(
    paperDocument({ path: "../../secret", action: "file" }, undefined, open)
  ).rejects.toThrow("路径");
});
