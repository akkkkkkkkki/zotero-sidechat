export const TRANSLATION_SETTINGS_CSS = `
  .translation-settings {
    --ts-text:var(--fill-primary,CanvasText);
    --ts-muted:var(--fill-secondary,GrayText);
    --ts-bg:var(--material-background,Canvas);
    --ts-border:color-mix(in srgb,var(--ts-text) 14%,transparent);
    --ts-soft:color-mix(in srgb,var(--ts-text) 5%,var(--ts-bg));
    color:var(--ts-text); font:13px/1.6 system-ui; min-width:0;
  }
  .translation-settings * { box-sizing:border-box; }
  .translation-settings p { margin:0; }
  .translation-settings .ts-intro { color:var(--ts-muted); margin-bottom:20px; }
  .translation-settings .ts-section { padding:0 0 18px; margin:0 0 18px; border-bottom:1px solid var(--ts-border); }
  .translation-settings h3 { font:600 13px/1.6 system-ui; margin:0 0 12px; }
  .translation-settings .ts-field { display:block; margin-top:12px; }
  .translation-settings .ts-label { display:block; margin-bottom:6px; }
  .translation-settings .ts-hint { display:block; color:var(--ts-muted); font-size:12px; margin-top:5px; }
  .translation-settings input:not([type=checkbox]) {
    appearance:none; display:block; width:100%; min-width:0; margin:0;
    border:1px solid var(--ts-border); border-radius:8px; padding:9px 11px;
    background:var(--ts-bg); color:var(--ts-text); font:inherit; box-shadow:none;
  }
  .translation-settings input::placeholder { color:var(--ts-muted); opacity:.85; }
  .translation-settings :is(input,button):focus-visible { outline:2px solid var(--ts-text); outline-offset:2px; }
  .translation-settings .ts-toggle { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:9px 0; cursor:pointer; }
  .translation-settings .ts-toggle .ts-hint { margin:1px 0 0; }
  .translation-settings input[type=checkbox] {
    appearance:none; -moz-appearance:none; position:relative; flex:none;
    width:32px; height:20px; margin:0; padding:0; border:1px solid var(--ts-border);
    border-radius:20px; background:var(--ts-soft); cursor:pointer; box-shadow:none;
  }
  .translation-settings input[type=checkbox]::after {
    content:""; display:block; position:absolute; top:3px; left:3px; width:12px; height:12px;
    border-radius:50%; background:var(--ts-muted);
  }
  .translation-settings input[type=checkbox]:checked { background:var(--ts-text); border-color:var(--ts-text); }
  .translation-settings input[type=checkbox]:checked::after { left:15px; background:var(--ts-bg); }
  .translation-settings .ts-toggle:has(input:disabled) { opacity:.45; cursor:default; }
  .translation-settings .ts-limit-row { display:flex; align-items:center; gap:10px; }
  .translation-settings .ts-limit-row input { width:130px; }
  .translation-settings .ts-limit-row span { color:var(--ts-muted); }
  .translation-settings details { color:var(--ts-muted); font-size:12px; margin-top:8px; }
  .translation-settings summary { cursor:pointer; }
  .translation-settings details p { margin-top:5px; }
  .translation-settings .ts-actions { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:8px; }
  .translation-settings button {
    appearance:none; font:inherit; color:var(--ts-text); background:var(--ts-bg);
    display:inline-flex; align-items:center; justify-content:center;
    height:auto; min-height:36px; max-height:none; line-height:1.4; white-space:nowrap;
    border:1px solid var(--ts-border); border-radius:8px; padding:7px 14px; margin:0; cursor:pointer;
  }
  .translation-settings button:hover { background:var(--ts-soft); }
  .translation-settings button.ts-primary { background:var(--ts-text); color:var(--ts-bg); border-color:var(--ts-text); }
  .translation-settings button.ts-primary:hover { opacity:.85; }
  .translation-settings button:disabled { opacity:.45; cursor:default; }
  .translation-settings .ts-notice-overlay {
    position:fixed; inset:0; z-index:2147483647; background:#0003;
    display:flex; align-items:center; justify-content:center; padding:20px;
  }
  .translation-settings .ts-notice {
    background:var(--ts-bg); color:var(--ts-text); border:1px solid var(--ts-border);
    border-radius:14px; padding:24px; width:340px; max-width:100%; box-shadow:0 12px 48px #0002;
  }
  .translation-settings .ts-notice h3 { font-size:16px; margin-bottom:8px; }
  .translation-settings .ts-notice p { white-space:pre-wrap; overflow-wrap:anywhere; color:var(--ts-muted); }
  .translation-settings .ts-notice .ts-actions { margin-top:22px; }
  .translation-settings[data-translation-settings] { container-type:inline-size; }
  .translation-settings[data-translation-settings] .ts-intro { margin-bottom:16px; }
  .translation-settings .ts-grid { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:16px 24px; }
  .translation-settings .ts-grid .ts-section { min-width:0; margin:0; padding:0; border:0; }
  .translation-settings .ts-grid .ts-connection { grid-row:span 2; padding-right:24px; border-right:1px solid var(--ts-border); }
  .translation-settings .ts-grid .ts-behaviour { padding-bottom:12px; border-bottom:1px solid var(--ts-border); }
  .translation-settings .ts-grid h3 { margin-bottom:8px; }
  .translation-settings .ts-grid .ts-field { margin-top:8px; }
  .translation-settings .ts-grid .ts-toggle { padding:6px 0; }
  .translation-settings .ts-footer { border-top:1px solid var(--ts-border); margin-top:16px; padding-top:12px; }
  .translation-settings .ts-test-row { display:flex; flex-wrap:wrap; gap:8px 12px; align-items:center; margin-top:16px; }
  .translation-settings .ts-test-row .ts-hint { margin:0; overflow-wrap:anywhere; }
  @container (max-width:480px) {
    .translation-settings .ts-grid { grid-template-columns:minmax(0,1fr); }
    .translation-settings .ts-grid .ts-connection { grid-row:auto; padding-right:0; padding-bottom:12px; border-right:0; border-bottom:1px solid var(--ts-border); }
  }
`;
