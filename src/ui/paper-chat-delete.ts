/** A modal keeps destructive confirmation separate from the conversation toolbar. */
export function confirmPaperChatRemoval(
  root: HTMLElement,
  title: string,
  remove: () => Promise<void>,
  onClose: () => void
): () => void {
  const doc = root.ownerDocument;
  const element = <K extends keyof HTMLElementTagNameMap>(name: K): HTMLElementTagNameMap[K] =>
    doc.createElementNS("http://www.w3.org/1999/xhtml", name) as HTMLElementTagNameMap[K];
  const dialog = element("dialog");
  dialog.className = "zotero-ai-paper-chat-delete";
  dialog.setAttribute("aria-label", "删除对话");
  const heading = element("h3");
  heading.textContent = "删除这条对话？";
  const name = element("p");
  name.textContent = title;
  const description = element("p");
  description.textContent =
    "将移除这条对话的本地消息、草稿和引用，无法撤销。文献和 Zotero 笔记会保留；此操作不删除模型服务中的会话记录。";
  const error = element("p");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const footer = element("div");
  const cancel = element("button");
  cancel.type = "button";
  cancel.textContent = "取消";
  cancel.dataset.action = "cancel-delete-paper-chat";
  const confirm = element("button");
  confirm.type = "button";
  confirm.textContent = "删除";
  confirm.dataset.action = "confirm-delete-paper-chat";
  let busy = false;
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    dialog.close();
    dialog.remove();
    onClose();
  };
  cancel.addEventListener("click", close);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (!busy) close();
  });
  confirm.addEventListener("click", () => {
    if (busy) return;
    busy = true;
    cancel.disabled = confirm.disabled = true;
    confirm.textContent = "删除中…";
    error.hidden = true;
    void remove()
      .then(close)
      .catch((reason: unknown) => {
        if (closed) return;
        busy = false;
        cancel.disabled = confirm.disabled = false;
        confirm.textContent = "删除";
        error.textContent = `删除失败：${reason instanceof Error ? reason.message : String(reason)}`;
        error.hidden = false;
      });
  });
  footer.append(cancel, confirm);
  dialog.append(heading, name, description, error, footer);
  root.append(dialog);
  dialog.showModal();
  cancel.focus();
  return close;
}
