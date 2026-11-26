import { isOfficialDeepSeek } from "./paper-input-support.js";
import type { PaperSettings } from "../preferences/paper-settings.js";

/** Internal tool support is separate from text/image/file input support.
 * Official DeepSeek tool contract: https://api-docs.deepseek.com/guides/tool_calls/
 * Keep model-specific exceptions here, not in UI capability tests.
 */
export function supportsPageRequests(settings: PaperSettings): boolean {
  if (settings.provider === "codex") return true;
  if (
    isOfficialDeepSeek(settings) &&
    ["deepseek-flash", "deepseek-v4-pro"].includes(settings.model)
  )
    return true;
  return settings.capabilities.tools === "yes";
}
