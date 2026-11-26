/* @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import {
  connectionDiagnostics,
  type ConnectionService
} from "../../src/ui/connection-diagnostics.js";
import type { ProxySettingsState, ProxySettingsFormValues } from "../../src/ui/settings-view.js";
const cleanup: (() => void)[] = [];
afterEach(() => {
  cleanup.splice(0).forEach((fn) => {
    fn();
  });
  document.body.replaceChildren();
});
function fixture(external = false) {
  let state: ProxySettingsState = {
    nodeBinaryPath: "node",
    serverScriptPath: "server.mjs",
    port: 11400,
    running: true,
    externallyManaged: external
  };
  const order: string[] = [];
  const service = {
    snapshot: () => state,
    stop: vi.fn(() => {
      order.push("stop");
      state = { ...state, running: false };
      return Promise.resolve();
    }),
    start: vi.fn(() => {
      order.push("start");
      state = { ...state, running: true };
      return Promise.resolve({ pid: 1 });
    }),
    applyValues: vi.fn((values: ProxySettingsFormValues) => {
      order.push("apply");
      state = { ...state, ...values };
      return state;
    }),
    redetectNode: () => ({ ...state, nodeBinaryPath: "detected-node" }),
    setAutoStart: (enabled: boolean) => {
      state = { ...state, autoStart: enabled };
      return state;
    }
  } satisfies ConnectionService;
  const view = connectionDiagnostics(document, service);
  cleanup.push(() => {
    view.dispose();
  });
  document.body.append(view.root);
  const click = (action: string) => {
    view.root.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.click();
  };
  return {
    view,
    service,
    order,
    click,
    set: (next: Partial<ProxySettingsState>) => {
      state = { ...state, ...next };
      document.dispatchEvent(new Event("sidechat-proxy-state"));
    }
  };
}
it("validates configuration before stopping, then restarts with the edited port", async () => {
  const f = fixture();
  const port = f.view.root.querySelector<HTMLInputElement>('[name="diagnosticsPort"]');
  if (!port) throw new Error("Missing port input");
  port.value = "0";
  f.click("diagnostics-start");
  await vi.waitFor(() => {
    expect(f.view.root.textContent).toContain("端口请填写");
  });
  expect(f.service.stop).not.toHaveBeenCalled();
  port.value = "11401";
  f.click("diagnostics-start");
  await vi.waitFor(() => {
    expect(f.order).toEqual(["stop", "apply", "start"]);
  });
  expect(f.service.applyValues).toHaveBeenCalledWith({
    nodeBinaryPath: "node",
    serverScriptPath: "server.mjs",
    port: 11401
  });
  expect(f.view.root.textContent).toContain("本机服务运行中 · 端口 11401");
  f.set({ running: false, lastError: "spawn failed" });
  expect(f.view.root.textContent).toContain("本机服务未运行");
  expect(f.view.root.querySelector("pre")?.textContent).toBe("spawn failed");
  f.view.dispose();
  f.set({ running: true });
  expect(f.view.root.textContent).toContain("本机服务未运行");
});
it("does not stop externally managed services", () => {
  const f = fixture(true);
  f.click("diagnostics-start");
  f.click("diagnostics-stop");
  expect(f.service.stop).not.toHaveBeenCalled();
  expect(f.service.start).not.toHaveBeenCalled();
  expect(f.view.root.textContent).toContain("由其他服务占用");
});
it("shows a failed restart and permits another attempt", async () => {
  const f = fixture();
  vi.mocked(f.service.start).mockRejectedValueOnce(new Error("启动失败"));
  f.click("diagnostics-start");
  await vi.waitFor(() => {
    expect(f.view.root.textContent).toContain("启动失败");
  });
  expect(
    f.view.root.querySelector<HTMLButtonElement>('[data-action="diagnostics-start"]')?.disabled
  ).toBe(false);
  f.click("diagnostics-start");
  await vi.waitFor(() => {
    expect(f.service.start).toHaveBeenCalledTimes(2);
  });
});
