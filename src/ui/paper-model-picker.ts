import type { PaperModel } from "../providers/provider-types.js";

/** Native select plus an ordinary text field; no dependency on chrome-window datalist support. */
export function paperModelPicker(doc: Document, value: string, changed: () => void) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K) =>
    doc.createElementNS("http://www.w3.org/1999/xhtml", tag) as HTMLElementTagNameMap[K];
  const root = el("div"),
    controls = el("div"),
    select = el("select"),
    manual = el("label"),
    caption = el("span"),
    input = el("input");
  root.className = "ps-model-controls";
  controls.className = "ps-model-select-line";
  manual.className = "ps-model-manual";
  caption.textContent = "模型 ID";
  select.name = "paperModelChoice";
  select.setAttribute("aria-label", "默认模型");
  input.name = "paperModel";
  input.type = "text";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.placeholder = "填写服务商提供的完整模型 ID";
  input.value = value;
  manual.append(caption, input);
  controls.append(select);
  root.append(controls, manual);
  let models: Pick<PaperModel, "id" | "name">[] = [],
    manualMode = false;
  const option = (id: string, title: string) => {
    const node = el("option");
    node.value = id;
    node.textContent = title;
    select.append(node);
    return node;
  };
  const paint = () => {
    select.replaceChildren();
    option("", models.length ? "请选择模型" : "尚未获取列表").disabled = true;
    const available = new Map(models.filter((m) => m.id).map((m) => [m.id, m.name]));
    if (input.value && !available.has(input.value))
      option(`model:${input.value}`, `${input.value}（当前填写）`);
    for (const [id, name] of available) option(`model:${id}`, name.trim() || id);
    option("manual", "手动输入模型 ID…");
    select.value = manualMode ? "manual" : input.value ? `model:${input.value}` : "";
    manual.hidden = !manualMode;
  };
  const selectModel = () => {
    manualMode = select.value === "manual";
    manual.hidden = !manualMode;
    if (manualMode) input.focus();
    else if (select.value.startsWith("model:")) {
      const next = select.value.slice("model:".length);
      if (input.value !== next) {
        input.value = next;
        changed();
      }
    }
  };
  select.addEventListener("input", selectModel);
  select.addEventListener("change", selectModel);
  input.addEventListener("input", changed);
  paint();
  return {
    root,
    controls,
    select,
    input,
    setModels(next: Pick<PaperModel, "id" | "name">[], selectDefault = false) {
      models = next;
      const first = next.find((m) => m.id.trim());
      if (selectDefault && !input.value.trim() && first) {
        input.value = first.id;
        manualMode = false;
        changed();
      }
      paint();
    },
    reset(nextValue: string) {
      models = [];
      manualMode = false;
      input.value = nextValue;
      paint();
    }
  };
}
