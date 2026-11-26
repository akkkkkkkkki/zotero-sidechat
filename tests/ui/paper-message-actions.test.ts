/* @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { createPaperMessageActions } from "../../src/ui/paper-message-actions.js";

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

it("shows a check for two seconds after the latest successful copy, without a permanent label", async () => {
  vi.useFakeTimers();
  const copyText = vi.fn().mockResolvedValue(undefined);
  const bar = createPaperMessageActions(document, "original content", undefined, copyText);
  document.body.append(bar);
  const button = bar.querySelector("button");
  if (!button) throw new Error("Missing copy button");
  const originalIcon = button.innerHTML;
  button.click();
  await Promise.resolve();
  expect(copyText).toHaveBeenCalledWith("original content");
  expect(button.getAttribute("aria-label")).toBe("已复制");
  expect(button.innerHTML).not.toBe(originalIcon);
  expect(bar.textContent).toBe("");
  await vi.advanceTimersByTimeAsync(1000);
  button.click();
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(1999);
  expect(button.getAttribute("aria-label")).toBe("已复制");
  await vi.advanceTimersByTimeAsync(1);
  expect(button.getAttribute("aria-label")).toBe("复制");
  expect(button.innerHTML).toBe(originalIcon);
  expect(bar.textContent).toBe("");
});
