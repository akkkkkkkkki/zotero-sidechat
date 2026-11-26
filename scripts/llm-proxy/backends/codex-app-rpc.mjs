import { spawn } from "node:child_process";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { stagePaperModelCatalog } from "./paper-model-catalog.mjs";

export async function connectPaperCodex(command, signal, onNotification, onRequest, options = {}) {
  const persistent = Boolean(options.directory);
  const directory = options.directory ?? (await mkdtemp(join(tmpdir(), "zotero-paper-codex-")));
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const cleanup = () =>
    persistent
      ? rm(join(directory, "auth.json"), { force: true })
      : rm(directory, { recursive: true, force: true });
  let child, lines;
  const pending = new Map();
  let nextId = 1,
    closed = false;
  const fail = (error) => {
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  };
  let instructions = "";
  try {
    await copyFile(join(homedir(), ".codex/auth.json"), join(directory, "auth.json"));
    await chmod(join(directory, "auth.json"), 0o600);
    try {
      instructions = await readFile(join(homedir(), "Zotero/ai-explain/AGENTS.md"), "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    const argv = [
      "app-server",
      "-c",
      "mcp_servers={}",
      "-c",
      'web_search="disabled"',
      "-c",
      "features.shell_tool=false",
      "-c",
      'model_provider="zotero_ai_https"',
      "-c",
      'model_providers.zotero_ai_https.name="OpenAI"',
      "-c",
      'model_providers.zotero_ai_https.wire_api="responses"',
      "-c",
      "model_providers.zotero_ai_https.requires_openai_auth=true",
      "-c",
      "model_providers.zotero_ai_https.supports_websockets=false"
    ];
    const modelCatalog = await stagePaperModelCatalog(directory);
    if (modelCatalog) argv.push("-c", `model_catalog_json=${JSON.stringify(modelCatalog)}`);
    child = spawn(command, argv, {
      cwd: directory,
      env: { ...process.env, HOME: directory, CODEX_HOME: directory },
      stdio: ["pipe", "pipe", "pipe"]
    });
    const send = (message) => {
      if (!closed) child.stdin.write(JSON.stringify(message) + "\n");
    };
    child.stdin.on("error", fail);
    child.on("error", (error) => {
      closed = true;
      fail(error);
    });
    child.on("exit", () => {
      closed = true;
      fail(new Error("Codex 连接已关闭。"));
      onNotification?.({ method: "connection/closed" });
    });
    child.stderr.resume();
    lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      if (message.id !== undefined && !message.method) {
        const entry = pending.get(message.id);
        if (!entry) return;
        pending.delete(message.id);
        if (message.error) entry.reject(new Error(message.error.message));
        else entry.resolve(message.result);
      } else if (message.id !== undefined) {
        Promise.resolve()
          .then(() => onRequest?.(message))
          .then((result) => send({ id: message.id, result: result ?? {} }))
          .catch((error) =>
            send({ id: message.id, error: { code: -32603, message: error.message } })
          );
      } else onNotification?.(message);
    });
    const request = (method, params) => {
      if (closed || signal?.aborted) return Promise.reject(new Error("请求已停止。"));
      return new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        send({ id, method, params });
      });
    };
    const abort = () => {
      fail(new Error("请求已停止。"));
      child.kill("SIGTERM");
    };
    signal?.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(abort, 600_000);
    const dispose = async () => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      lines.close();
      if (!closed) {
        const exited = new Promise((resolve) => child.once("exit", resolve));
        child.kill("SIGTERM");
        const force = setTimeout(() => child.kill("SIGKILL"), 2000);
        await exited;
        clearTimeout(force);
      }
      fail(new Error("Codex 连接已结束。"));
      await cleanup();
    };
    try {
      await request("initialize", {
        clientInfo: { name: "zotero_paper_chat", version: "0.4.1" },
        capabilities: { experimentalApi: true }
      });
      send({ method: "initialized", params: {} });
      return { request, dispose, instructions, directory };
    } catch (error) {
      await dispose();
      throw error;
    }
  } catch (error) {
    if (child && !closed) child.kill("SIGKILL");
    await cleanup();
    throw error;
  }
}
