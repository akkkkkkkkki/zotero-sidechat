export const PAPER_SETTINGS_CSS = `
  .sc-diagnostics { margin-top:12px; }
  .sc-diagnostics-actions { display:flex; flex-wrap:wrap; gap:8px; margin:12px 0; }
  .sc-diagnostics details { margin-top:12px; }
  .sc-diagnostics-node { display:flex; gap:8px; min-width:0; }
  .sc-diagnostics-node input { flex:1; }
  .sc-diagnostics-node button { flex-shrink:0; }
  .sc-diagnostics pre { white-space:pre-wrap; overflow-wrap:anywhere; max-height:180px; overflow:auto; }
  .paper-settings {
    position:relative;
    display:flex; flex-direction:column; flex:1; min-height:0; width:100%;
    overflow:hidden; container-type:inline-size; container-name:paper-settings;
  }
  .paper-settings [hidden] { display:none!important; }
  .paper-settings .ps-toast {
    position:absolute; bottom:76px; left:50%; transform:translateX(-50%); z-index:5;
    width:max-content; max-width:calc(100% - 32px); padding:9px 14px; border-radius:9px;
    background:var(--ts-text); color:var(--ts-bg); font-size:13px; line-height:1.6;
    box-shadow:0 4px 18px #0002; pointer-events:none; text-align:center;
  }
  .paper-settings .ps-layout { display:flex; flex:1; min-height:0; overflow:hidden; }
  .paper-settings .ps-navigation {
    flex:0 0 168px; display:flex; flex-direction:column; gap:5px;
    padding:22px 12px; background:var(--ts-soft); border-right:1px solid var(--ts-border);
  }
  .paper-settings .ps-navigation button {
    justify-content:flex-start; border:1px solid transparent; background:transparent;
    white-space:normal; text-align:left; padding:10px 14px; min-height:40px;
    color:var(--ts-muted); border-radius:8px;
  }
  .paper-settings .ps-navigation button:hover { color:var(--ts-text); background:var(--ts-soft); }
  .paper-settings .ps-navigation button[aria-selected=true] {
    color:var(--ts-text); font-weight:600; background:var(--ts-bg); border-color:var(--ts-border);
  }
  .paper-settings .ps-scroll { flex:1; min-width:0; min-height:0; overflow:auto; overscroll-behavior:contain; }
  .paper-settings .ps-page { max-width:780px; margin:0 auto; padding:24px 28px 24px; outline:none; }
  .paper-settings .ps-page h2 { font:650 22px/1.4 system-ui; margin:0 0 6px; }
  .paper-settings .ps-page-intro { color:var(--ts-muted); font-size:12px; margin:0 0 20px; }
  .paper-settings .ts-section {
    padding:16px 18px; margin:0 0 16px; border:1px solid var(--ts-border); border-radius:12px;
  }
  .paper-settings .ts-section:last-child { margin-bottom:0; }
  .paper-settings h3 { font-size:13px; margin:0 0 12px; }
  .paper-settings .ts-field {
    display:grid; grid-template-columns:minmax(0,1fr) minmax(160px,46%);
    gap:20px; align-items:center; margin:0; padding:10px 0;
  }
  .paper-settings .ts-field + .ts-field { border-top:1px solid var(--ts-border); }
  .paper-settings .ps-field-copy { min-width:0; }
  .paper-settings .ts-label { font-weight:500; margin:0; }
  .paper-settings .ts-hint { overflow-wrap:anywhere; line-height:1.6; margin-top:4px; }
  .paper-settings .ps-field-copy .ts-hint { font-weight:400; }
  .paper-settings select,.paper-settings textarea {
    appearance:none; display:block; width:100%; min-width:0; box-sizing:border-box;
    background:var(--ts-bg); color:var(--ts-text); font:inherit;
    border:1px solid var(--ts-border); border-radius:7px; padding:8px 10px;
  }
  .paper-settings select {
    appearance:none; cursor:pointer; text-overflow:ellipsis; height:38px;
    padding:0 34px 0 10px; line-height:1.4;
    background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='m4 6 4 4 4-4' fill='none' stroke='%23777' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
    background-repeat:no-repeat; background-position:right 10px center; background-size:14px;
  }
  .paper-settings :is(input,select,textarea) { scroll-margin-block:16px; }
  .paper-settings :is(select,textarea):focus-visible { outline:2px solid var(--ts-text); outline-offset:2px; }
  .paper-settings textarea { min-height:112px; max-height:280px; resize:vertical; line-height:1.7; }
  .paper-settings .ps-field-stacked { display:flex; flex-direction:column; align-items:stretch; gap:10px; padding:0; }
  .paper-settings .ps-field-stacked .ts-label { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
  .paper-settings .ps-check-row { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:8px; }
  .paper-settings .ps-remote .ts-field { grid-template-columns:110px minmax(0,1fr); gap:16px; }
  .paper-settings .ps-remote { border-top:1px solid var(--ts-border); padding-bottom:14px; }
  .paper-settings .ps-model-row { display:grid; grid-template-columns:minmax(0,1fr) minmax(160px,46%); align-items:center; gap:20px; padding:10px 0; border-top:1px solid var(--ts-border); }
  .paper-settings .ps-model-row .ts-field { display:block; min-width:0; padding:0; }
  .paper-settings .ps-model-controls { display:grid; gap:8px; min-width:0; }
  .paper-settings .ps-model-select-line { display:flex; align-items:center; gap:8px; min-width:0; }
  .paper-settings .ps-model-select-line select {
    appearance:none; flex:1; min-width:0; height:38px; min-height:38px; margin:0;
    padding:0 30px 0 10px; line-height:1.4; border-radius:8px;
    background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='m4 6 4 4 4-4' fill='none' stroke='%23777' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
    background-repeat:no-repeat; background-position:right 10px center; background-size:14px;
  }
  .paper-settings .ps-model-manual { display:grid; gap:6px; min-width:0; }
  .paper-settings .ps-model-manual span { color:var(--ts-muted); font-size:12px; }
  .paper-settings .ps-model-row button { flex:none; height:38px; min-height:38px; padding:0 10px; font-size:12px; }
  .paper-settings .ps-model-row + .ts-field { border-top:1px solid var(--ts-border); }
  .paper-settings .ps-reading-choices { min-width:0; margin:14px 0 0; padding:0; border:0; display:grid; }
  .paper-settings .ps-reading-option {
    display:flex; align-items:flex-start; gap:10px; padding:12px 10px; cursor:pointer;
    border:1px solid transparent; border-radius:8px;
  }
  .paper-settings .ps-reading-option:hover { background:var(--ts-soft); }
  .paper-settings .ps-reading-option:has(input:checked) { background:var(--ts-soft); }
  .paper-settings .ps-reading-option input[type=radio] {
    appearance:none; flex:none; width:16px; height:16px; margin:3px 0 0; padding:0;
    border:1px solid var(--ts-muted); border-radius:50%; background:var(--ts-bg); cursor:pointer;
  }
  .paper-settings .ps-reading-option input[type=radio]:checked {
    border-color:var(--ts-text); background:radial-gradient(circle,var(--ts-text) 0 4px,var(--ts-bg) 4px);
  }
  .paper-settings .ps-reading-option-title { display:block; font-weight:500; }
  .paper-settings .ps-reading-option-description { display:block; font-size:12px; color:var(--ts-muted); margin-top:2px; }
  .paper-settings .ps-reading-status { padding:10px 0 0; }
  .paper-settings button.ps-text-button { border:0; padding:2px 0; min-height:28px; font-size:12px; background:transparent; }
  .paper-settings button.ps-text-button:hover { text-decoration:underline; }
  .paper-settings .ps-help { border-top:1px solid var(--ts-border); margin:12px 0 0; padding:12px 0 0; }
  .paper-settings .ps-help summary { color:var(--ts-muted); font-size:12px; }
  .paper-settings .ps-help p { margin-top:10px; }
  .paper-settings .ps-transport { padding:0 2px; border:0; }
  .paper-settings .ps-capabilities { display:grid; gap:0; margin:0; min-width:0; flex:1 1 320px; }
  .paper-settings .ps-check-row > button { flex:none; }
  .paper-settings .ps-input-row { display:grid; grid-template-columns:100px minmax(0,1fr); gap:16px; padding:9px 0; }
  .paper-settings .ps-input-row + .ps-input-row { border-top:1px solid var(--ts-border); }
  .paper-settings .ps-input-row span { font-size:13px; line-height:1.6; overflow-wrap:anywhere; }
  .paper-settings .ps-input-row span:last-child { color:var(--ts-muted); }
  .paper-settings .ps-footer {
    flex:none; display:flex; align-items:center; justify-content:space-between; gap:16px;
    border-top:1px solid var(--ts-border); background:var(--ts-bg); padding:12px 24px;
  }
  .paper-settings .ps-footer-note { color:var(--ts-muted); font-size:12px; }
  .paper-settings .ps-footer .ts-actions { flex:none; flex-wrap:nowrap; }
  .paper-settings .ps-footer button { min-width:80px; min-height:36px; }
  .paper-settings dialog {
    color:var(--ts-text); background:var(--ts-bg); border:1px solid var(--ts-border);
    border-radius:14px; padding:24px; max-width:min(360px,calc(100vw - 40px));
    max-height:calc(100vh - 40px); overflow:auto;
  }
  .paper-settings dialog::backdrop { background:#0003; }
  .paper-settings dialog p { margin:10px 0 20px; white-space:pre-wrap; }
  @container paper-settings (max-width:680px) {
    .paper-settings .ps-layout { flex-direction:column; }
    .paper-settings .ps-navigation {
      flex:0 0 auto; flex-direction:row; padding:10px 14px; gap:4px;
      border-right:0; border-bottom:1px solid var(--ts-border);
    }
    .paper-settings .ps-navigation button { flex:1; justify-content:center; padding:8px; min-height:36px; }
    .paper-settings .ps-page { padding:22px 20px; }
    .paper-settings .ps-page h2 { font-size:20px; }
  }
  @container paper-settings (max-width:460px) {
    .paper-settings .ps-page { padding:18px 14px; }
    .paper-settings .ts-section { padding:16px; }
    .paper-settings .ts-field,.paper-settings .ps-remote .ts-field { grid-template-columns:minmax(0,1fr); gap:8px; }
    .paper-settings .ps-model-row { grid-template-columns:minmax(0,1fr); gap:8px; }
    .paper-settings .ps-footer { padding:12px 16px; }
  }
`;
