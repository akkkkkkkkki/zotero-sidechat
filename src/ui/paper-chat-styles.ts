import { MARKDOWN_TABLE_CSS } from "./markdown-table.js";

export const PAPER_CHAT_CSS = `
  .zotero-ai-paper-chat-model-conflict { margin:4px 10px 8px; padding:10px 12px; border:1px solid var(--border-primary,#ddd); border-radius:8px; font-size:12px; }
  .zotero-ai-paper-chat-model-conflict p { margin:0 0 8px; line-height:1.5; }
  .zotero-ai-paper-chat-model-conflict > div { display:flex; gap:8px; flex-wrap:wrap; }
  .zotero-ai-paper-chat-model-conflict button { padding:4px 9px; cursor:pointer; }

.zotero-ai-paper-chat-images { display:flex; flex-wrap:wrap; gap:8px; margin:4px 0 8px; }
.zotero-ai-paper-chat-image { position:relative; max-width:100%; }
.zotero-ai-paper-chat-image img { display:block; width:88px; height:72px; object-fit:contain; background:#fff; border:1px solid #ddd; border-radius:8px; }
.zotero-ai-paper-chat-message .zotero-ai-paper-chat-image img { width:auto; height:auto; max-width:100%; max-height:220px; }
.zotero-ai-paper-chat .zotero-ai-paper-chat-image button { position:absolute; right:-5px; top:-5px; padding:0; min-height:20px; width:20px; height:20px; border-radius:50%; background:var(--background-primary,#fff); color:var(--text-primary,#333); line-height:1; font-size:16px; }

  .zotero-ai-paper-chat-image-label {
    position:absolute; left:3px; bottom:3px; padding:1px 4px; border-radius:4px;
    background:var(--pc-input); color:var(--pc-text); border:1px solid var(--pc-border);
    font-size:10px; line-height:14px; white-space:nowrap; pointer-events:none;
  }
  .zotero-ai-paper-chat-image[draggable=true] { cursor:grab; }
  .zotero-ai-paper-chat-image.is-dragging { opacity:.45; }
  .zotero-ai-paper-chat-image.is-drop-target { outline:2px solid var(--pc-text); outline-offset:-2px; border-radius:9px; }
  .zotero-ai-paper-chat-image:focus-visible { outline:2px solid var(--pc-text); outline-offset:-2px; border-radius:9px; }
  .zotero-ai-paper-chat-composer[data-compact-cards=true] .zotero-ai-paper-chat-image-label { left:1px; bottom:1px; padding:0 2px; font-size:9px; line-height:12px; }
  ${MARKDOWN_TABLE_CSS}
  .zotero-ai-paper-chat {
    --pc-text:var(--fill-primary,CanvasText);
    --pc-muted:var(--fill-secondary,GrayText);
    --pc-input:var(--material-background,Canvas);
    --pc-accent:var(--pc-text);
    --pc-border:color-mix(in srgb,var(--pc-text) 14%,transparent);
    --pc-soft:color-mix(in srgb,var(--pc-text) 6%,var(--pc-input));
    display:flex; flex-direction:column; gap:10px; min-width:0; width:100%; max-width:760px; margin-inline:auto;
    height:min(var(--pc-manual-height,var(--pc-available-height,max(240px,calc(100vh - 230px)))),var(--pc-available-height,max(240px,calc(100vh - 230px)))); overflow:hidden;
    color:var(--pc-text); font:inherit; line-height:1.6;
  }
  .zotero-ai-paper-chat * { box-sizing:border-box; }
  .zotero-ai-paper-chat [hidden] { display:none !important; }
  .zotero-ai-paper-chat button,.zotero-ai-paper-chat select,.zotero-ai-paper-chat input {
    font:inherit; font-size:.92em; color:inherit; min-width:0; margin:0;
    border:1px solid var(--pc-border); border-radius:6px;
    background:var(--pc-input); padding:5px 8px; min-height:30px;
  }
  .zotero-ai-paper-chat button { cursor:pointer; }
  .zotero-ai-paper-chat button:disabled { opacity:.45; cursor:default; }
  .zotero-ai-paper-chat button.zotero-ai-paper-page-citation {
    display:inline-block; vertical-align:baseline; white-space:nowrap;
    margin:0 2px; padding:0 5px; min-height:0; border:0; border-radius:4px;
    font-size:.78em; line-height:1.6; color:var(--pc-muted); background:var(--pc-soft);
  }
  .zotero-ai-paper-chat button.zotero-ai-paper-page-citation:hover {
    color:var(--pc-text); background:color-mix(in srgb,var(--pc-text) 12%,var(--pc-input));
  }
  .zotero-ai-paper-chat button.zotero-ai-paper-page-citation:focus-visible {
    outline:2px solid var(--pc-text); outline-offset:2px;
  }
  .zotero-ai-paper-chat :is(button,select,input):focus-visible {
    outline:2px solid var(--pc-accent); outline-offset:2px;
  }
  .zotero-ai-paper-chat-toolbar,.zotero-ai-paper-chat-rename {
    display:flex; gap:6px; align-items:center; flex-shrink:0;
  }
  .zotero-ai-paper-chat-rename { flex:1; min-width:0; width:0; }
  .zotero-ai-paper-chat-toolbar select,.zotero-ai-paper-chat-rename input {
    flex:1; width:0; text-overflow:ellipsis;
  }
  .zotero-ai-paper-chat-toolbar button { white-space:nowrap; flex-shrink:0; }
  .zotero-ai-paper-chat-toolbar button:is([data-action=rename-paper-chat],[data-action=save-chat-name],[data-action=delete-paper-chat]) {
    width:31px; padding:5px; display:flex; align-items:center; justify-content:center;
  }
  .zotero-ai-paper-chat-delete {
    width:min(400px,calc(100vw - 40px)); max-height:calc(100vh - 40px); overflow:auto;
    padding:24px; border:1px solid var(--pc-border); border-radius:14px;
    color:var(--pc-text); background:var(--pc-input); font:inherit;
    box-shadow:0 14px 48px #0003;
  }
  .zotero-ai-paper-chat-delete::backdrop { background:#0005; }
  .zotero-ai-paper-chat-delete h3 { font-size:1.08em; margin:0 0 12px; }
  .zotero-ai-paper-chat-delete p { margin:10px 0; overflow-wrap:anywhere; }
  .zotero-ai-paper-chat-delete p:nth-of-type(2) { color:var(--pc-muted); font-size:.92em; }
  .zotero-ai-paper-chat-delete > div { display:flex; justify-content:flex-end; gap:8px; margin-top:22px; }
  .zotero-ai-paper-chat-delete button { min-width:64px; }
  .zotero-ai-paper-chat-delete [data-action=confirm-delete-paper-chat] { background:var(--pc-text); color:var(--pc-input); }
  .zotero-ai-paper-chat-models { display:flex; gap:2px; align-items:center; min-width:0; flex:1; }
  .zotero-ai-paper-chat-picker { position:relative; display:flex; min-width:0; max-width:100%; }
  .zotero-ai-paper-chat-picker:first-child { flex:0 1 auto; }
  .zotero-ai-paper-chat-picker:last-child { flex-shrink:0; }
  .zotero-ai-paper-chat-picker::after {
    content:""; position:absolute; right:9px; top:11px; width:5px; height:5px;
    border-right:1.2px solid currentColor; border-bottom:1.2px solid currentColor;
    transform:rotate(45deg); opacity:.55; pointer-events:none;
  }
  .zotero-ai-paper-chat-models select {
    appearance:none; -moz-appearance:none; border:0; background:transparent; box-shadow:none;
    border-radius:7px; padding:5px 22px 5px 8px; min-height:30px; height:30px;
    font-size:.84em; line-height:20px; max-width:100%; text-overflow:ellipsis; cursor:pointer;
  }
  .zotero-ai-paper-chat-models .zotero-ai-paper-chat-picker:first-child select { font-weight:500; }
  .zotero-ai-paper-chat-models .zotero-ai-paper-chat-picker:last-child select { width:9ch; color:var(--pc-muted); }
  .zotero-ai-paper-chat-models select:hover,.zotero-ai-paper-chat-more summary:hover { background:color-mix(in srgb,var(--pc-text) 5%,transparent); }
  .zotero-ai-paper-chat-more { flex-shrink:0; }
  .zotero-ai-paper-chat-more summary {
    list-style:none; display:flex; align-items:center; justify-content:center;
    width:26px; height:30px; border-radius:7px; font-size:18px; line-height:1;
    letter-spacing:1px; cursor:pointer; color:var(--pc-muted); user-select:none;
  }
  .zotero-ai-paper-chat-more summary::-webkit-details-marker { display:none; }
  .zotero-ai-paper-chat-more summary:focus-visible { outline:2px solid var(--pc-accent); outline-offset:1px; }
  .zotero-ai-paper-chat-more-panel {
    position:absolute; z-index:5; bottom:48px; right:8px; width:230px; max-width:calc(100% - 16px);
    padding:6px; border:1px solid var(--pc-border); border-radius:12px;
    background:var(--pc-input); box-shadow:0 5px 22px #0002;
  }
  .zotero-ai-paper-chat-more-panel button { display:block; width:100%; text-align:left; border:0; background:transparent; padding:7px 9px; }
  .zotero-ai-paper-chat-more-panel button:hover { background:color-mix(in srgb,var(--pc-text) 5%,transparent); }
  .zotero-ai-paper-chat-more-panel .zotero-ai-paper-chat-hint { display:block; padding:6px 9px; font-size:11px; }
  .zotero-ai-paper-chat-model-error { color:var(--pc-muted); font-size:.8em; overflow-wrap:anywhere; }
  .zotero-ai-paper-chat-icon { width:16px; height:16px; display:block; flex-shrink:0; }
  .zotero-ai-paper-chat-messages:focus { outline:none; box-shadow:none; }
  .zotero-ai-paper-chat-messages:focus-visible { outline:1px solid var(--pc-border); outline-offset:-1px; }
  .zotero-ai-paper-chat-messages {
    flex:1; min-height:0; overflow:auto; scrollbar-width:thin; overscroll-behavior:contain;
    display:flex; flex-direction:column; gap:17px; padding:5px 2px;
  }
  .zotero-ai-paper-chat .zotero-ai-paper-chat-selection {
    position:fixed; z-index:10; display:flex; flex-wrap:wrap; gap:2px; max-width:calc(100% - 12px); padding:3px;
    box-shadow:0 3px 14px #0002; background:var(--pc-input); color:var(--pc-accent);
    border:1px solid var(--pc-border); border-radius:8px; white-space:nowrap;
    -moz-user-select:none; user-select:none;
  }
  .zotero-ai-paper-chat-selection button { border:0; background:transparent; padding:4px 7px; min-height:28px; font-size:.85em; }
  .zotero-ai-paper-chat-selection button:hover { background:var(--pc-soft); }
  .zotero-ai-paper-chat-message-actions { display:flex; align-items:center; gap:3px; margin-top:6px; color:var(--pc-muted); font-size:.78em; }
  .zotero-ai-paper-chat-message-actions button {
    appearance:none; -moz-appearance:none; display:flex; align-items:center; justify-content:center;
    width:28px; height:28px; min-height:28px; padding:5px; border:0; background:transparent; box-shadow:none;
    color:var(--pc-muted); border-radius:5px;
  }
  .zotero-ai-paper-chat-message-actions button:hover:not(:disabled) { color:var(--pc-text); background:var(--pc-soft); }
  .zotero-ai-paper-chat-message-actions span { min-width:0; }
  .zotero-ai-paper-chat-message[data-role=user] .zotero-ai-paper-chat-message-actions { justify-content:flex-end; }
  .zotero-ai-paper-chat-message:focus { outline:1px solid var(--pc-border); outline-offset:-1px; }
  .zotero-ai-paper-chat-welcome { margin:auto; text-align:center; padding:20px 12px; }
  .zotero-ai-paper-chat-welcome-icon {
    width:37px; height:37px; border-radius:10px; margin:0 auto 12px;
    display:flex; align-items:center; justify-content:center;
    color:var(--pc-muted); background:var(--pc-soft);
  }
  .zotero-ai-paper-chat-welcome h3 { margin:0 0 6px; font-size:1.06em; font-weight:600; }
  .zotero-ai-paper-chat-welcome p { margin:0 0 15px; font-size:.92em; color:var(--pc-muted); line-height:1.8; }
  .zotero-ai-paper-chat button.zotero-ai-paper-chat-primary {
    background:var(--pc-accent); color:var(--pc-input); border-color:transparent;
  }
  .zotero-ai-paper-chat-message { min-width:0; flex-shrink:0; overflow-wrap:anywhere; }
  .zotero-ai-paper-chat-message[data-role=user] {
    align-self:flex-end; max-width:94%; padding:10px 12px;
    border-radius:10px 10px 3px 10px; background:var(--pc-soft);
  }
  /* Zotero's native window disables selection by default. Opt message
     content back in, including nested Markdown and quoted passages. */
  .zotero-ai-paper-chat-body,.zotero-ai-paper-chat-body *,
  .zotero-ai-paper-chat-quote p {
    -moz-user-select:text; user-select:text; cursor:text;
  }
  .zotero-ai-paper-chat-body { min-width:0; line-height:1.75; }
  .zotero-ai-paper-chat-math {
    display:inline-block; vertical-align:middle; max-width:100%; padding:3px 0;
    overflow-x:auto; overflow-y:hidden; overscroll-behavior:contain; white-space:normal;
  }
  .zotero-ai-paper-chat-math-display { display:block; margin:8px 0; }
  .zotero-ai-paper-chat-math .katex,.zotero-ai-paper-chat-math .katex * { box-sizing:content-box; }
  .zotero-ai-paper-chat-math .katex { font-size:1.08em; }
  .zotero-ai-paper-chat-math .katex-display { margin:4px 0; width:max-content; min-width:100%; }
  .zotero-ai-paper-chat-math .katex-mathml,.zotero-ai-paper-chat-math .katex-mathml * { user-select:none; }
  .zotero-ai-paper-chat-body p { margin:0 0 9px; white-space:pre-wrap; }
  .zotero-ai-paper-chat-body > :last-child { margin-bottom:0; }
  .zotero-ai-paper-chat-body :is(h1,h2,h3,h4) { font-size:1.08em; line-height:1.5; margin:12px 0 6px; }
  .zotero-ai-paper-chat-body :is(ol,ul) { margin:6px 0 9px; padding-left:21px; }
  .zotero-ai-paper-chat-body li { margin:3px 0; }
  .zotero-ai-paper-chat-body a { color:var(--pc-accent); }
  .zotero-ai-paper-chat-body code { font-size:.92em; background:var(--pc-soft); border-radius:3px; padding:1px 3px; }
  .zotero-ai-paper-chat-body pre { margin:8px 0; padding:9px; background:var(--pc-soft); border-radius:6px; white-space:pre-wrap; overflow-wrap:anywhere; }
  .zotero-ai-paper-chat-body pre code { padding:0; }
  .zotero-ai-paper-chat-body blockquote { margin:8px 0; padding-left:9px; border-left:2px solid var(--pc-border); color:var(--pc-muted); }
  .zotero-ai-paper-chat-quote {
    margin:0 0 8px; padding:0 0 0 9px; border-left:2px solid color-mix(in srgb,var(--pc-text) 28%,transparent); font-size:.85em;
  }
  .zotero-ai-paper-chat-quote-heading { display:flex; align-items:center; gap:5px; }
  .zotero-ai-paper-chat-quote p {
    margin:3px 0 0; color:var(--pc-muted); line-height:1.55;
    white-space:pre-wrap; overflow-wrap:anywhere; max-height:86px; overflow:auto; scrollbar-width:thin;
  }
  .zotero-ai-paper-chat .zotero-ai-paper-chat-quote button {
    font-size:inherit; min-height:0; padding:0; background:transparent; border:0; border-radius:3px;
  }
  .zotero-ai-paper-chat-quote button[data-action=jump-paper-quote] { color:var(--pc-accent); text-align:left; }
  .zotero-ai-paper-chat-quote button[data-action=remove-paper-quote] { margin-left:auto; font-size:16px; color:var(--pc-muted); padding:0 3px; }
  .zotero-ai-paper-chat-composer {
    position:relative; flex-shrink:0; min-width:0; max-height:55%; display:flex; flex-direction:column;
    height:var(--pc-composer-height,auto); padding:12px 10px 8px; border:1px solid var(--pc-border);
    border-radius:16px; background:var(--pc-input); box-shadow:0 2px 7px #00000005;
  }
  .zotero-ai-paper-chat-composer:focus-within { border-color:color-mix(in srgb,var(--pc-text) 28%,transparent); box-shadow:0 2px 8px #00000008; }
  .zotero-ai-paper-chat-attachments {
    display:flex; gap:8px; flex:0 0 auto; min-width:0; margin:0 0 8px; padding:2px;
    overflow-x:auto; overflow-y:hidden; scrollbar-width:thin; overscroll-behavior:contain;
  }
  .zotero-ai-paper-chat-attachments .zotero-ai-paper-chat-pending,
  .zotero-ai-paper-chat-attachments .zotero-ai-paper-chat-images { display:contents; }
  .zotero-ai-paper-chat-pending .zotero-ai-paper-chat-quote {
    display:flex; flex-direction:column; flex:0 0 var(--pc-card-size,88px);
    width:var(--pc-card-size,88px); height:var(--pc-card-size,88px); min-width:0;
    margin:0; padding:5px; border:1px solid var(--pc-border); border-radius:9px;
    background:var(--pc-soft); overflow:hidden;
  }
  .zotero-ai-paper-chat-pending .zotero-ai-paper-chat-quote-heading { flex:0 0 20px; min-width:0; gap:0; }
  .zotero-ai-paper-chat-pending button[data-action=jump-paper-quote] {
    flex:1; min-width:0; font-size:10px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
  }
  .zotero-ai-paper-chat-pending button[data-action=remove-paper-quote] {
    display:flex; align-items:center; justify-content:center; flex:0 0 18px;
    width:18px; height:20px; padding:0; line-height:1; font-size:15px;
  }
  .zotero-ai-paper-chat-pending button:hover { background:color-mix(in srgb,var(--pc-text) 8%,transparent); }
  .zotero-ai-paper-chat-pending .zotero-ai-paper-chat-quote p {
    flex:0 1 auto; min-height:0; margin:2px 0 0; max-height:calc(var(--pc-card-lines,3) * 1.4em); overflow:hidden;
    display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:var(--pc-card-lines,3);
    font-size:11px; line-height:1.4; white-space:normal; user-select:none; cursor:default;
  }
  .zotero-ai-paper-chat-composer[data-compact-cards=true] .zotero-ai-paper-chat-quote p { display:none; }
  .zotero-ai-paper-chat-composer[data-compact-cards=true] .zotero-ai-paper-chat-quote-heading { position:relative; display:block; flex:1; }
  .zotero-ai-paper-chat-composer[data-compact-cards=true] button[data-action=jump-paper-quote] { position:absolute; bottom:0; left:0; width:100%; line-height:14px; }
  .zotero-ai-paper-chat-composer[data-compact-cards=true] button[data-action=remove-paper-quote] { position:absolute; top:-3px; right:-3px; }
  .zotero-ai-paper-chat-attachments .zotero-ai-paper-chat-image {
    flex:0 0 var(--pc-card-size,88px); width:var(--pc-card-size,88px); height:var(--pc-card-size,88px);
  }
  .zotero-ai-paper-chat-attachments .zotero-ai-paper-chat-image img { width:100%; height:100%; }
  .zotero-ai-paper-chat-attachments .zotero-ai-paper-chat-image button { top:2px; right:2px; }

  .zotero-ai-paper-chat textarea {
    display:block; flex-shrink:0; width:100%; height:40px; min-height:40px; max-height:clamp(40px,12vh,128px); resize:none;
    padding:0 2px; margin:0; border:0; border-radius:0; outline:none; font:inherit; line-height:1.7;
    color:inherit; background:transparent; overscroll-behavior:contain;
  }
  .zotero-ai-paper-chat textarea::placeholder { color:var(--pc-muted); }
  .zotero-ai-paper-chat-composer[data-resized=true] textarea {
    flex:1; min-height:0; max-height:none; height:auto;
  }
  .zotero-ai-paper-chat-resize {
    position:relative; height:12px; flex-shrink:0; cursor:ns-resize;
    touch-action:none; user-select:none; border-radius:4px;
  }
  .zotero-ai-paper-chat-resize::after {
    content:""; position:absolute; width:30px; height:3px; top:4px; left:calc(50% - 15px);
    background:var(--pc-border); border-radius:3px;
  }
  .zotero-ai-paper-chat-resize[data-resize=input] { position:absolute; top:0; left:8px; right:8px; height:8px; }
  .zotero-ai-paper-chat-resize[data-resize=input]::after { opacity:0; top:3px; transition:opacity .12s; }
  .zotero-ai-paper-chat-composer:hover .zotero-ai-paper-chat-resize::after,
  .zotero-ai-paper-chat-resize:is(:focus-visible,[data-dragging=true])::after { opacity:1; }
  .zotero-ai-paper-chat-resize:is(:hover,:focus-visible,[data-dragging=true])::after { background:var(--pc-accent); }
  .zotero-ai-paper-chat-resize:focus-visible { outline:2px solid var(--pc-accent); outline-offset:-2px; }
  /* Zotero paints its native textarea focus ring with box-shadow. The
     composer provides the focus indicator for this combined input instead. */
  .zotero-ai-paper-chat textarea:focus,
  .zotero-ai-paper-chat textarea:focus-visible { border:0; outline:none; box-shadow:none; }
  .zotero-ai-paper-chat-actions { flex-shrink:0; display:flex; gap:6px; align-items:center; justify-content:flex-end; margin-top:6px; }
  .zotero-ai-paper-chat-hint { flex:1; min-width:0; color:var(--pc-muted); font-size:.77em; line-height:1.4; }
  .zotero-ai-paper-chat-actions button { font-size:.85em; flex-shrink:0; }
  .zotero-ai-paper-chat-actions button[data-action=send-paper-question] { min-height:30px; width:30px; height:30px; padding:6px; border-radius:50%; background:var(--pc-text); color:var(--pc-input); display:flex; align-items:center; justify-content:center; }
  .zotero-ai-paper-chat-actions button[data-action=send-paper-question]:disabled { opacity:1; background:color-mix(in srgb,var(--pc-text) 13%,var(--pc-input)); color:color-mix(in srgb,var(--pc-text) 40%,var(--pc-input)); }
  .zotero-ai-paper-chat-status { flex-shrink:1; min-height:0; max-height:72px; overflow:auto; font-size:.85em; color:var(--pc-muted); white-space:pre-wrap; overflow-wrap:anywhere; }
  .zotero-ai-paper-chat-status[data-error=true] { color:var(--accent-red,#b63333); }
  .zotero-ai-paper-chat-progress { flex-shrink:0; min-width:0; padding:7px 0; }
  .zotero-ai-paper-chat-progress-line { display:flex; gap:8px; align-items:center; color:var(--pc-muted); font-size:.92em; }
  .zotero-ai-paper-chat-progress-dots { display:inline-flex; gap:3px; flex-shrink:0; }
  .zotero-ai-paper-chat-progress-stage-hidden { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
  .zotero-ai-paper-chat-progress-dots span { width:4px; height:4px; border-radius:50%; background:var(--pc-accent); animation:paper-chat-wait 1.2s ease-in-out infinite; }
  .zotero-ai-paper-chat-progress-dots span:nth-child(2) { animation-delay:.15s; }
  .zotero-ai-paper-chat-progress-dots span:nth-child(3) { animation-delay:.3s; }
  .zotero-ai-paper-chat-progress-meta { display:flex; gap:8px; align-items:center; margin-top:5px; color:var(--pc-muted); font-size:.8em; }
  .zotero-ai-paper-chat-progress-meta button { margin-left:auto; min-height:24px; padding:1px 7px; font-size:inherit; }
  .zotero-ai-paper-chat button:is([data-action=stop-paper-reply],[data-action=stop-paper-progress]) {
    appearance:none; -moz-appearance:none; border:0; border-radius:0; background:transparent; box-shadow:none;
    color:var(--pc-muted); text-decoration:underline; text-underline-offset:3px; text-decoration-thickness:1px;
    padding:3px 7px; min-height:30px;
  }
  .zotero-ai-paper-chat button:is([data-action=stop-paper-reply],[data-action=stop-paper-progress]):hover:not(:disabled) { color:var(--pc-text); }
  @keyframes paper-chat-wait { 0%,80%,100% { opacity:.35; } 40% { opacity:1; } }
  @media(prefers-reduced-motion:reduce) { .zotero-ai-paper-chat-progress-dots span { animation:none; } }
`;
