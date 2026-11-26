import { describe, expect, it } from "vitest";
import { buildCodexConversationPrompt } from "../../scripts/llm-proxy/backends/codex.mjs";

describe("Codex restored paper-chat context", () => {
  const messages = [
    { role: "system", content: "Paper A full text, page 2: unique fact 197." },
    { role: "user", content: "First question with passage one." },
    { role: "assistant", content: "Earlier explanation mentions 197." },
    { role: "user", content: "Now compare this to passage two." }
  ];
  it("reconstructs article context and both sides of history when the proxy has restarted", () => {
    const prompt = buildCodexConversationPrompt(messages);
    expect(prompt).toContain(messages[0]?.content);
    expect(prompt).toContain(messages[1]?.content);
    expect(prompt).toContain(messages[2]?.content);
    expect(prompt).toContain(messages[3]?.content);
  });
  it("only sends the new question when Codex is resuming its existing thread", () => {
    expect(buildCodexConversationPrompt(messages, true)).toBe(messages[3]?.content);
  });
});
