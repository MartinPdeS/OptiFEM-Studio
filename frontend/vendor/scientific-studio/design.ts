// Design tokens and shared component rules for both React and standalone hosts.
export const studioDesign = `
:root {
  color-scheme:dark;
  font:13px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;
  --studio-radius:5px;
  --studio-sidebar-width:168px;
  --studio-accent:var(--blue);
  --base:#131313; --panel:#1b1b1a; --raised:#282725; --area:#101111;
  --ink:#fff5e9; --mute:#c2bcb3; --line:#393734; --axis:#8d8982; --grid:#302f2e;
  --blue:#ffab5d; --tint:#39291d; --on-accent:#211508;
}
:root.light {
  color-scheme:light;
  --base:#f1f0ed; --panel:#fdfcf9; --raised:#f1efeb; --area:#fff;
  --ink:#27211b; --mute:#655c52; --line:#d9d4cd; --axis:#827b74; --grid:#ece7df;
  --blue:#994206; --tint:#ffebda; --on-accent:white;
}
body :is(#views,.v-canvas)[data-studio-stage=geometry] {
  background:
    radial-gradient(ellipse at 48% 42%,color-mix(in srgb,var(--raised) 42%,var(--area)),var(--area) 76%);
}
button.primary {background:var(--blue);color:var(--on-accent);font-weight:600;box-shadow:inset 0 1px #ffffff30}
button.primary:hover:not(:disabled) {filter:brightness(1.07)}
body header :is(.primary,.stop) {border-radius:var(--studio-radius);font-weight:600;white-space:nowrap}
:root:not(.light) body header :is(.model-actions,#actions) .primary:not(:disabled) {
  color:var(--on-accent);background:linear-gradient(#ffb56d,#ff9e44);border:1px solid #ffc189;
  box-shadow:inset 0 1px #ffffff30,0 1px 3px #0004;border-radius:5px;
}
body .studio-navigation {
  display:flex; flex:0 0 var(--studio-sidebar-width); flex-flow:column nowrap; align-items:stretch;
  width:var(--studio-sidebar-width); min-height:0; height:auto; padding:12px 9px; gap:3px;
  overflow:auto; scrollbar-width:thin; background:var(--base); border:0; border-right:1px solid var(--line);
}
.studio-navigation > .studio-navigation-actions {
  display:flex; flex:none; flex-direction:column; gap:3px; margin-top:auto;
  padding-top:6px; border-top:1px solid var(--line);
}
body :is(.studio-navigation,.studio-navigation-actions) > button {
  position:relative; display:flex; flex:none; flex-direction:row; width:100%; align-items:center;
  justify-content:flex-start; height:39px; min-height:39px; gap:11px; padding:0 11px;
  font:470 13px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif; letter-spacing:0; white-space:nowrap; color:var(--mute);
  background:transparent; border:1px solid transparent; border-radius:7px; box-shadow:none;
}
body :is(.studio-navigation,.studio-navigation-actions) > button svg {
  display:block; width:16px; height:16px; flex:none; stroke-width:2;
}
body :is(.studio-navigation,.studio-navigation-actions) > button:hover:enabled {color:var(--ink);background:var(--raised)}
body :is(.studio-navigation,.studio-navigation-actions) > button:focus-visible {outline:2px solid var(--blue);outline-offset:-2px}
body .studio-navigation > button[data-view][aria-pressed=true] {
  color:var(--blue);background:color-mix(in srgb,var(--blue) 14%,var(--base));box-shadow:inset 0 0 0 1px var(--blue);font-weight:600;
}
body :is(.studio-navigation,.studio-navigation-actions) > button:disabled {opacity:.45;cursor:default}
.studio-navigation > .waypoint {display:block;flex:none;color:var(--ink);text-transform:uppercase;letter-spacing:.14em;font-size:10px;font-weight:650;padding:16px 10px 6px}
.studio-navigation > .waypoint:not(:first-child) {margin-top:7px;border-top:1px solid var(--line)}
.studio-navigation > .waypoint:first-child {padding-top:6px}
.studio-navigation-actions > button[data-action="checks"]:not(.has-findings,[data-blocked=true]) svg {color:#38ad85}
body .studio-navigation-actions > button.has-findings {color:var(--warn,#e69237)}
body .studio-navigation-actions > button[data-blocked=true] {color:#ef6262}
.studio-navigation-actions > button b {margin-left:auto;font-size:10px;border-radius:8px;padding:1px 5px;background:var(--base)}
@media(prefers-reduced-motion:no-preference) {
  :is(.studio-navigation,.studio-navigation-actions) > button {transition:background-color .13s,color .13s}
}
.studio-inspector {
  display:flex; flex-direction:column; min-height:0; min-width:0;
  background:var(--panel); color:var(--ink); font-size:12px;
  border:0; border-left:1px solid var(--line); width:var(--inspector-width,325px);
}
.studio-inspector[data-left=true] {border-left:0;border-right:1px solid var(--line)}
.studio-inspector[hidden] {display:none}
.studio-inspector > .inspector-scroll {
  flex:1; min-height:0; min-width:0; overflow:auto; overscroll-behavior:contain;
  scrollbar-width:thin; background:var(--panel);
}
.inspector-resize {
  position:absolute; width:9px; top:15px; bottom:15px; cursor:ew-resize; touch-action:none; z-index:3;
}
.inspector-resize:is(:hover,:active)::before {
  content:""; position:absolute; inset:0 3px; background:var(--blue); border-radius:3px;
}
body button.inspector-toggle {
  position:absolute;bottom:18px;right:0;z-index:10;
  display:flex;align-items:center;justify-content:center;flex:none;
  width:27px;height:40px;padding:0;
  background:var(--panel);color:var(--mute);box-shadow:-3px 2px 9px #0002;
  border:1px solid var(--line);border-right:0;border-radius:10px 0 0 10px;
}
body button.inspector-toggle[aria-expanded=true] {right:100%}
body button.inspector-toggle[data-left=true] {right:auto;left:0;border-radius:0 10px 10px 0;border:1px solid var(--line);border-left:0}
body button.inspector-toggle[data-left=true][aria-expanded=true] {left:100%}
body button.inspector-toggle:is([data-left=true][aria-expanded=true],[data-left=false][aria-expanded=false]) svg {transform:rotate(180deg)}
body button.inspector-toggle:is(:hover,:focus-visible) {color:var(--blue);background:var(--raised);outline:1px solid var(--blue);outline-offset:-1px}
body :is(.float-host,#viewport) .studio-tool-dock:not([hidden]) {
  display:flex; align-items:center; flex:none; flex-wrap:nowrap; align-self:center;
  position:relative; margin:0 auto var(--tool-dock-bottom,20px); z-index:4;
  width:max-content; max-width:calc(100% - 24px); height:auto; min-height:0;
  overflow-x:auto; scrollbar-width:thin;
  padding:6px; gap:3px; border:1px solid var(--line); border-radius:13px;
  background:var(--panel); box-shadow:0 10px 24px #0003;
}
body #viewport .studio-tool-dock:not([hidden]) {
  position:absolute; bottom:0; left:50%; transform:translateX(-50%);
}
body :is(.float-host,#viewport) .studio-tool-dock :is(button,.snap-choice) {
  display:inline-flex; flex:none; align-items:center; justify-content:center;
  height:31px; white-space:nowrap; font:450 12px system-ui;
  gap:6px; padding:0 8px; border:0; border-radius:6px; background:transparent; color:var(--mute);
}
body :is(.float-host,#viewport) .studio-tool-dock :is(button,.snap-choice) svg {
  display:block; width:16px; height:16px; flex:none;
}
body :is(.float-host,#viewport) .studio-tool-dock :is(button.active,button[aria-pressed=true],.snap-choice[data-active=true]) {
  background:color-mix(in srgb,var(--blue) 16%,var(--panel)); color:var(--blue);
}
body :is(.float-host,#viewport) .studio-tool-dock :is(button:enabled,.snap-choice):hover {
  box-shadow:inset 0 0 0 1px var(--line);
}
.studio-geometry-tools,.studio-mesh-metrics {display:contents}
body :is(.float-host,#viewport) .studio-analysis-tabs {
  display:flex;align-items:center;width:100%;gap:3px;padding:2px 6px;background:var(--panel);
}
body :is(.float-host,#viewport) .studio-analysis-tabs > button {margin-right:24px}
body :is(.float-host,#viewport) .studio-analysis-tabs nav {
  display:flex;flex:1;align-items:center;min-width:0;gap:3px;overflow-x:auto;scrollbar-width:thin;
}
body :is(.float-host,#viewport) .studio-analysis-tabs button {
  display:flex;flex:none;align-items:center;justify-content:center;gap:4px;
  height:30px;white-space:nowrap;font:450 12px system-ui;padding:0 9px;border:0;border-radius:5px;
  color:var(--mute);background:transparent;
}
body :is(.float-host,#viewport) .studio-analysis-tabs button:hover {background:var(--raised);color:var(--ink)}
body :is(.float-host,#viewport) .studio-analysis-tabs nav button[aria-expanded=true] {
  color:var(--blue);background:color-mix(in srgb,var(--blue) 16%,var(--panel));
}
.studio-analysis-tabs > button[aria-expanded=false] svg {transform:rotate(180deg)}
body :is(.float-host,#viewport) .studio-tool-dock .snap-choice {position:relative;margin:0 0 0 -4px;padding:0 3px}
body :is(.float-host,#viewport) .mesh-presets {
  display:grid;grid-auto-flow:column;grid-auto-columns:minmax(60px,1fr);
  gap:3px;overflow-x:auto;scrollbar-width:thin;margin:0;
}
body :is(.float-host,#viewport) .mesh-presets button {
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
  min-width:0;height:54px;padding:5px 0;background:transparent;color:var(--mute);
  font:450 11px system-ui;white-space:nowrap;border:0;border-radius:6px;
}
body :is(.float-host,#viewport) .mesh-presets button:is(:hover,[aria-pressed=true]) {
  color:var(--blue);background:var(--tint);
}
body :is(.float-host,#viewport) .mesh-presets button[aria-pressed=true] {
  box-shadow:inset 0 0 0 1px var(--blue);
}
body :is(.float-host,#viewport) .studio-mesh-metrics button {
  display:inline-flex;align-items:center;justify-content:center;flex:none;
  height:31px;padding:0 8px;white-space:nowrap;font:450 12px system-ui;
  border:0;border-radius:6px;background:transparent;color:var(--mute);
}
body :is(.float-host,#viewport) .studio-mesh-metrics button:hover {background:var(--raised);color:var(--ink)}
body :is(.float-host,#viewport) .studio-mesh-metrics button[aria-pressed=true] {
  background:color-mix(in srgb,var(--blue) 16%,var(--panel));color:var(--blue);
  box-shadow:inset 0 0 0 2px var(--blue);
}
.studio-tool-dock .snap-choice:focus-within {outline:2px solid var(--blue)}
.studio-tool-dock .snap-choice select {position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.studio-tool-dock .grow {display:none}
@media (max-width:1099px) {
  body :is(.float-host,#viewport) .studio-tool-dock :is(button,.snap-choice) {padding-inline:5px;gap:4px}
  .studio-tool-dock :is(button,.snap-choice) > span {display:none}
}
@media (max-width:900px) {
  body :is(.float-host,#viewport) .studio-tool-dock:not([hidden]) {margin-bottom:var(--tool-dock-bottom,6px);padding:3px}
}
.scientific-viewport:not([hidden]) {position:relative;display:flex;flex-direction:column;flex:1;min-width:0;min-height:0}
.scientific-viewport .viewport-slot {display:contents}
.scientific-viewport .orientation-axes {width:84px;height:84px;font:600 11px system-ui}
body :is(#viewport,.float-host) .studio-results-bar:not([hidden]) {
  container:result-tools / inline-size;
  max-width:calc(100vw - var(--studio-sidebar-width));
  display:flex; flex:none; flex-wrap:nowrap; align-items:center; justify-content:flex-start;
  box-sizing:border-box; min-height:41px; padding:4px 8px; gap:6px; overflow-x:auto;
  scrollbar-width:thin; background:var(--panel); border:0; border-bottom:1px solid var(--line);
}
.studio-results-bar .result-group {display:flex;align-items:center;gap:2px;flex:none}
body .studio-results-bar .view-choices[role=group] {min-width:0;flex:0 1 auto;overflow-x:auto;scrollbar-width:thin}
body .studio-results-bar .view-choices[role=group] > button[aria-pressed=true] {
  background:color-mix(in srgb,var(--blue) 16%,var(--panel));color:var(--blue);
}
body :is(#viewport,.float-host) .studio-results-bar .plot-trigger, #plot-settings .studio-plot-heading button {
  display:inline-flex;align-items:center;justify-content:center;flex:none;anchor-name:--plot-trigger;
  color:var(--mute);background:var(--panel);padding:0 6px;min-width:28px;height:28px;
  min-height:28px;margin:0 0 0 auto;border:0;border-radius:5px;box-shadow:none;
}
#plot-settings .studio-plot-heading button {anchor-name:none}
body .studio-results-bar button svg, #plot-settings .studio-plot-heading svg {width:15px;height:15px;flex:none}
body :is(#viewport,.float-host) .studio-results-bar .plot-trigger:focus-visible {outline:2px solid var(--blue);outline-offset:-1px}
body :is(#viewport,.float-host) .studio-results-bar .plot-trigger:hover,
#plot-settings .studio-plot-heading button:hover {background:var(--raised);color:var(--ink)}
body:has(#plot-settings:popover-open) .studio-results-bar button.plot-trigger {
  background:var(--tint);color:var(--blue);
}
@container result-tools (max-width: 580px) {
  body .studio-results-bar .view-choices[role=group] > button span {display:none}
}
@container result-tools (max-width: 390px) {
  body .studio-results-bar .view-choices[role=group] > button {padding:0 4px}
}
@media (max-width: 390px) {
  body :is(#viewport,.float-host) .studio-results-bar:not([hidden]) {padding-inline:4px;gap:3px}
}
@container result-tools (max-width: 225px) {
  body .studio-results-bar .view-choices[role=group] {gap:0}
  body .studio-results-bar .view-choices[role=group] > button {min-width:20px;padding:0 2px}
}
body #plot-settings input[type=checkbox] {
  appearance:none;box-sizing:border-box;display:flex;align-items:center;
  width:30px;min-width:30px;max-width:30px;flex:0 0 30px;height:17px;min-height:17px;max-height:17px;
  padding:2px;margin:0;border:1px solid var(--mute);border-radius:12px;cursor:pointer;background:var(--raised);
}
body #plot-settings input[type=checkbox]::before {
  content:"";width:11px;height:11px;border-radius:50%;background:var(--mute);
}
body #plot-settings input[type=checkbox]:checked {background:var(--blue);border-color:var(--blue)}
body #plot-settings input[type=checkbox]:checked::before {transform:translateX(13px);background:var(--area)}
body #plot-settings input[type=checkbox]:focus-visible {outline:2px solid var(--blue);outline-offset:2px}
body #plot-settings input[type=checkbox]:disabled {opacity:.45;cursor:default}
#isoBox {display:flex;align-items:center;gap:10px;padding:6px 12px;border-top:1px solid var(--line);font-size:12px}
#isoBox input[type=range] {flex:1;min-width:40px;width:auto;accent-color:var(--blue)}
#isoBox input[type=text] {width:94px;height:26px;font-size:12px;text-align:right}
#plot-settings .studio-field-settings :is(label,select,button,input,summary) {font-family:inherit;font-weight:400;font-size:12px;line-height:16px;letter-spacing:normal}
#plot-settings .studio-field-settings > details {border:0;border-top:1px solid var(--line);margin:0;padding:0;background:none}
#plot-settings .studio-field-settings details summary {color:var(--ink);font-weight:600;cursor:pointer;padding:9px 0;font-size:12px}
#plot-settings .studio-field-settings summary::marker {color:var(--blue)}
#plot-settings .studio-field-settings .field-objects summary {color:var(--mute);font-weight:400;padding:3px 0}
#plot-settings .studio-field-settings .plot-layer-toggle > span {display:flex;gap:7px;align-items:center}
#plot-settings .studio-field-settings .plot-layer-toggle svg {color:var(--mute);flex:none}
#plot-settings .studio-field-settings .plot-layer-toggle:has(input:checked) svg {color:var(--blue)}
#plot-settings .studio-field-settings .plot-layers input[type=range] {width:40%;min-width:50px}
#plot-settings .studio-field-settings .plot-bookmarks {display:flex;gap:6px;padding:12px 0}
#plot-settings .studio-field-settings .plot-bookmarks button {flex:1;background:var(--area);border:1px solid var(--line);border-radius:6px;padding:8px 3px;color:var(--ink);font-size:12px}
#plot-settings .studio-field-settings .plot-bookmarks button:disabled {opacity:.45}
#plot-settings .studio-field-settings .plot-bookmarks button:enabled:hover {border-color:var(--blue)}

.plane-controls .plane-distance,.studio-mesh-section .plane-distance {display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.plane-distance input[type=number] {width:86px;min-width:0;text-align:right;font-size:12px;font-variant-numeric:tabular-nums}
#plot-settings .field-objects label {padding-top:7px}
#plot-settings .field-visual:has(>.viewport-appearance:empty) {display:none}
#plot-settings .studio-field-settings .viewport-appearance {margin:1px 0 11px}
#plot-settings .studio-field-settings input[type=color] {width:56%;min-width:0;height:26px;padding:2px;background:var(--base);border:1px solid var(--line);border-radius:5px}
#plot-settings .studio-field-settings input[type=number] {width:56%;min-width:0}
#plot-settings .viewport-appearance {display:grid;gap:8px;margin:10px 0}
#plot-settings .viewport-appearance label {display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;margin:0}
#plot-settings .viewport-appearance select {width:56%;background:var(--raised);padding-inline:8px;height:28px;font-size:12px}
#plot-settings .viewport-appearance input[type=range] {width:56%;accent-color:var(--blue)}
#plot-settings {
  position: fixed;
  inset: 132px 16px auto auto;
  margin: 0;
  width: min(300px, calc(100vw - 20px));
  max-height: calc(100dvh - 154px);
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel);
  color: var(--ink);
  box-shadow:
    0 12px 36px #0004,
    0 2px 6px #0002;
  padding: 8px 15px 12px;
  font-size: 12px;
}
@supports (position-area: bottom span-left) {
  #plot-settings {
    position-anchor: --plot-trigger;
    position-area: bottom span-left;
    inset: auto;
    justify-self: end;
    margin-top: 7px;
    max-height: min(65dvh, calc(100% - 14px));
  }
}
#plot-settings .studio-plot-heading {
  position:sticky;top:-8px;z-index:2;background:var(--panel);
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--line);
  padding: 7px 0;
}
body .viewport-tools,body .view-choices[role=group] {
  display:flex;align-items:center;flex:none;gap:2px;pointer-events:auto;
  font-variant-numeric:tabular-nums;background:var(--area);border-radius:7px;padding:2px;
}
body .viewport-tools {
  padding:5px 8px;background:var(--panel);border:1px solid var(--line);border-radius:24px;
  max-width:100%;overflow-x:auto;scrollbar-width:thin;box-shadow:0 2px 8px #0002;
}
body .viewport-tools[data-floating] {
  position:absolute;z-index:3;top:var(--viewport-top,10px);left:var(--viewport-left,10px);
  max-width:calc(100% - var(--viewport-left,10px) - var(--viewport-right,10px));
}
body .studio-mesh-row {
  container: mesh-row / inline-size;
  position:absolute;z-index:4;top:10px;left:10px;right:calc(var(--reserve,0px) + 10px);
  display:flex;align-items:flex-start;gap:8px;pointer-events:none;
}
body .studio-mesh-row > :is(.viewport-tools,.view-choices[role=group]) {
  flex:0 1 auto;min-width:0;overflow-x:auto;scrollbar-width:thin;
  padding:5px 8px;background:var(--panel);border:1px solid var(--line);border-radius:24px;
  box-shadow:0 2px 8px #0002;
}
body .studio-mesh-row .view-choices[role=group] > button {height:27px;border-radius:16px}
body .studio-mesh-row > [data-inactive] {visibility:hidden}
body .studio-mesh-row > select {display:none}
body .studio-mesh-section > input[type=range] {flex-shrink:0;min-width:96px}
body .studio-mesh-section > button {flex:none}
@container mesh-row (max-width:290px) {
  body .studio-mesh-row .viewport-tools > button {min-width:22px;padding:0 2px}
  body .studio-mesh-row .viewport-tools .view-separator {display:none}
}
@container mesh-row (max-width:470px) {
  body .studio-mesh-row > .view-choices[role=group] {display:none}
  body .studio-mesh-row > select {
    display:block;pointer-events:auto;flex:none;width:100px;min-width:0;height:39px;
    background-color:var(--panel);color:var(--blue);font:500 12px system-ui;
    border:1px solid var(--line);border-radius:24px;padding:0 6px;
  }
}
body .studio-mesh-section {
  position:absolute;z-index:4;top:56px;left:10px;max-width:calc(100% - var(--reserve,0px) - 20px);
  display:flex;align-items:center;gap:6px;overflow-x:auto;padding:5px 8px;
  background:var(--panel);border:1px solid var(--line);border-radius:12px;
}
@media(max-width:900px){
  body .studio-mesh-row {
  container: mesh-row / inline-size;left:6px;top:6px;gap:4px;right:calc(var(--reserve,0px) + 6px)}
  body .studio-mesh-row > :is(.viewport-tools,.view-choices[role=group]) {padding:3px}
  body .studio-mesh-row > select {height:35px}
  body .studio-mesh-section {top:46px;left:6px}
}
body .viewport-tools > button,body .view-choices[role=group] > button {
  display:inline-flex;align-items:center;justify-content:center;flex:none;gap:5px;white-space:nowrap;
  min-width:28px;height:27px;min-height:0;padding:0 6px;font:600 11px system-ui;
  color:var(--mute);border:0;background:transparent;border-radius:6px;box-shadow:none;
}
body .view-choices[role=group] > button {height:28px;font-size:12px;font-weight:500;padding:0 7px}
body .viewport-tools > button[aria-label="Fit view"] {width:50px}
body .viewport-tools > button svg {width:15px;height:15px}
body .viewport-tools .view-separator {height:16px;flex:0 0 1px;background:var(--line);margin:0 3px}
body .viewport-tools > button[data-axis=x] {color:#eb737d}
body .viewport-tools > button[data-axis=y] {color:#39b785}
body .viewport-tools > button[data-axis=z] {color:#639ef6}
body :is(.viewport-tools,.view-choices[role=group]) > button:is(:hover:enabled,[aria-pressed=true],[aria-checked=true]) {
  color:var(--blue);background:var(--tint);
}
@media(max-width:900px){
  body .viewport-tools {padding:3px;gap:0}
  body .viewport-tools > button {min-width:24px;padding:0 4px}
  body .viewport-tools > button[data-axis=iso] svg {display:none}
}
body .activity-tabs button {height:28px;padding:0 7px;color:var(--mute);font-size:12px;font-weight:450}
.activity-tabs button[aria-expanded=true]{color:var(--blue);background:var(--tint)}
.study-tabs{display:flex;align-items:center;gap:18px;overflow-x:auto}
.study-navigation .study-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height:40px; padding: 10px 6px;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  color: var(--mute);
  font-weight: 600;
  background: transparent;
}
.study-navigation .study-tabs button[aria-pressed="true"] {
  color: var(--blue);
  border-bottom-color: currentColor;
}
.study-navigation .study-tabs button:hover {
  color: var(--ink);
}
:is([data-studio-file],[data-studio-nav],.activity-tabs button,[data-axis]):focus-visible{outline:2px solid var(--studio-accent);outline-offset:-2px}
button[data-studio-nav] .icon,button[data-studio-file] .icon,.activity-tabs svg{flex:none;pointer-events:none}
button[data-studio-nav] span,button[data-studio-file] span{pointer-events:none}
.activity-tabs{display:flex;align-items:center;gap:2px}
.activity-tabs button{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.activity-tabs b{font-size:11px;font-variant-numeric:tabular-nums}
.activity-tabs .issue-dot{width:7px;height:7px;border-radius:50%;background:#ed965d}

.studio-project{display:flex;align-items:center;min-width:0}
.studio-project>i{background:var(--studio-accent);width:6px;height:6px;border-radius:50%;flex:none}
.studio-project>button:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.studio-project button[title="Close project"]{display:flex;justify-content:center;align-items:center;flex:none}
.model-tree .tree-head{display:flex;align-items:center;gap:3px;min-width:0}
.model-tree .tree-head button{display:flex;gap:6px;align-items:center;min-width:0}
.model-tree .tree-head button:first-child{flex:1}
.model-tree .tree-head span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left;flex:1}
.model-tree .tree-head svg{flex:none}
.model-tree .tree-head [aria-expanded=true] svg:last-child{transform:rotate(90deg)}
.example-search{display:flex;align-items:center;gap:6px;min-width:0}
.example-search svg{color:var(--mute);flex:none}
button[data-dimension]{display:inline-flex;align-items:center;gap:6px}
@media(prefers-reduced-motion:reduce){[data-studio-nav],.inspector-card *,[data-studio-file]{transition:none!important}}
/* Shared panel rhythm. Keep form controls as direct children so each
   editor can retain its own measurement and number-field layouts. */
body :is(.work2,.work3,.study-builder,#root,#editor) details.inspector-card {
  --inset: 10px;
  min-width: 0;
  display: block;
  box-sizing: border-box;
  width: auto;
  margin: 0 0 10px;
  padding: 0 var(--inset);
  border: 1px solid color-mix(in srgb,var(--line),var(--mute) 12%);
  border-radius: var(--studio-radius);
  background: color-mix(in srgb,var(--panel),var(--raised) 34%);
  color: var(--ink);
  overflow-wrap: anywhere;
}
details.inspector-card[data-tone="field"] { --marker:var(--blue) }
details.inspector-card[data-tone="measurement"] { --marker:#65bfb7 }
details.inspector-card[data-tone="quality"] { --marker:#86a8ce }
body :is(.work2,.work3,.study-builder,#root,#editor) details.inspector-card[open] { padding-bottom:var(--inset) }
body :is(.work2,.work3,.study-builder,#root,#editor) details.inspector-card > summary {
  display:block;
  padding:0;
  list-style:none;
  margin:0 calc(-1 * var(--inset));
  cursor:pointer;
  border-radius:5px;
  background:color-mix(in srgb,var(--raised),var(--panel) 30%);
}
.inspector-card > summary::-webkit-details-marker { display:none }
body :is(.work2,.work3,.study-builder,#root,#editor) details.inspector-card[open] > summary {
  margin-bottom:var(--inset);
  border-radius:5px 8px 0 0;
  border-bottom:1px solid var(--line);
}
body :is(.work2,.work3,.study-builder,#root,#editor) details.inspector-card > summary:hover { background:var(--raised) }
.inspector-card > summary:focus-visible { outline:2px solid var(--blue);outline-offset:1px }
body :is(.work2,.work3,.study-builder,#root,#editor) details.inspector-card > summary > h3 {
  display:flex;
  align-items:center;
  gap:6px;
  min-height:36px;height:auto;background:none;border:0;
  padding:6px 9px;
  margin:0;
  text-transform:none;
  letter-spacing:normal;
  font:600 13px/1.35 system-ui;
  color:var(--ink);
}
body .inspector-card > summary h3::before {
  content:"";
  background:var(--marker,var(--axis));
  width:3px;
  height:14px;
  flex:none;
  border-radius:2px;
}
body :is(.work2,.work3,.study-builder,#root,#editor) details.inspector-card > summary > h3 > .card-title {
  color:inherit;background:none;padding:0;font:inherit;min-width:0;
}
.inspector-card > summary .card-arrow {color:var(--mute);flex:none;order:3}
.inspector-card[open] > summary .card-arrow {transform:rotate(90deg)}
body :is(.work2,.work3,.study-builder,#root,#editor) details.inspector-card > summary > h3 > .card-status {
  margin-left:auto;font:500 11px/1.35 system-ui;color:var(--mute);
  padding:0;background:none;text-align:right;
}
.inspector-card > summary .card-title {margin-right:auto}
.computeGuide {
  margin: 10px 0;
  color: var(--ink);
  font-size: 12px;
  line-height: 1.5;
}
.computeGuide summary {
  cursor: pointer;
  font-weight: 600;
  color: var(--accent, var(--blue));
}
.computeGuide .computeBody p {
  margin: 9px 0;
  color: var(--mute);
}
.computeGuide b {
  color: var(--ink);
}
.computeSample {
  padding: 10px 12px;
  background: var(--base);
  border: 1px solid var(--line);
  border-radius: 6px;
  font-variant-numeric: tabular-nums;
}
.computeSample div {
  display: flex;
  justify-content: space-between;
  margin-top: 5px;
}
.computeSample small {
  display: block;
  margin-top: 8px;
  font-size: 11px;
  color: var(--mute);
}

/* Shared editor header. The gallery keeps its own brand lockup. */
.bar.studio-bar {
  display: grid;
  grid-template-areas: "home project files settings history solve";
  grid-template-columns: auto minmax(0, 1fr) repeat(4, auto);
  flex: none;
  align-items: center;
  gap: 0;
  min-height: 54px;
  position: static;
  background: var(--base);
  border-bottom: 1px solid var(--line);
  padding: 0 16px;
}
.studio-bar .studio-home {
  grid-area: home;
  padding: 0;
  height: 34px;
  overflow: hidden;
  justify-content: flex-start;
}
.studio-bar .studio-home img {
  width: 29px;
  flex: none;
  margin: 0;
}
.studio-bar .studio-home picture img {display:block}
.studio-bar .project-title {
  grid-area: project;
  min-width: 0;
  padding-left: 16px;
  margin: 0 14px 0 16px;
  border-left: 1px solid var(--line);
  display: flex;
  align-items: center;
  gap: 6px;
}
.project-title .dimension {
  display: inline-flex;
  flex: none;
  border: 1px solid var(--line);
  color: var(--mute);
  font: 600 11px/19px system-ui;
  border-radius: 5px;
  padding: 0 5px;
}
.studio-bar .file-actions,
.studio-bar .bar-settings,
.studio-bar .bar-history {
  display: flex;
  align-items: center;
  gap: 2px;
}
.studio-bar .file-actions { grid-area: files; }
.studio-bar .bar-settings { grid-area: settings; }
.studio-bar .bar-history { grid-area: history; }
.studio-bar .bar-settings,
.studio-bar .bar-history {
  border-left: 1px solid var(--line);
  margin-left: 10px;
  padding-left: 10px;
}
.studio-bar button:not(.studio-home, .primary, .stop) {
  height: 30px;
  padding: 0 8px;
  font-size: 12px;
  gap: 7px;
  color: var(--mute);
}
.studio-bar button:not(.primary, .stop):hover:not(:disabled) {
  color: var(--ink);
  background: var(--panel);
}
.studio-bar button[aria-pressed="true"] { color: var(--blue); }
.studio-bar button svg { width: 16px; height: 16px; }
.bar.studio-bar .model-actions:not([hidden]) { display: contents; }
.studio-bar .model-actions :is(.primary, .stop) {
  grid-area: solve;
  margin-left: 14px;
  height: 32px;
  min-width: 96px;
  padding: 0 14px;
  font-size: 13px;
}
@media (max-width: 1050px) {
  .bar.studio-bar { padding: 0 10px; }
  .studio-bar .solve-detail { display: none; }
  .studio-bar .project-title { margin: 0 8px 0 12px; padding-left: 12px; }
  .studio-bar .bar-settings, .studio-bar .bar-history { margin-left: 6px; padding-left: 6px; }
  .studio-bar .model-actions :is(.primary, .stop) { margin-left: 8px; }
}
@media (max-width: 815px) {
  .studio-bar .studio-home { width: 28px; }
  .studio-bar .project-title { margin: 0 6px; padding: 0; border: 0; gap: 3px; }
}
@media (max-width: 710px) {
  .bar.studio-bar {
    grid-template-areas: "home project project solve" "files files history settings";
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    row-gap: 3px;
    padding: 5px 8px 3px;
  }
  .studio-bar .bar-settings, .studio-bar .bar-history {
    justify-self: end;
    border: 0;
    padding: 0;
    margin: 0;
  }
  .studio-bar .bar-history { margin-right: 6px; }
  .studio-bar .tabs > div:not(.active) [title="Close project"] { display: none; }
  .studio-bar .tabs > div:not(:only-child) { max-width: 65%; }
  .studio-bar .tabs > div:not(.active) { max-width: 32%; }
  .studio-bar .tabs > div:not(.active) button { display: block; text-overflow: ellipsis; }
  .studio-bar .model-actions :is(.primary, .stop) {
    justify-self: end;
    min-width: 76px;
    padding: 0 9px;
    margin: 0;
    font-size: 12px;
  }
  .studio-bar .file-actions { justify-content: flex-start; }
  .studio-bar .bar-settings { padding-left: 4px; border-left: 1px solid var(--line); }
  .studio-bar button:not(.studio-home, .primary, .stop) { padding: 0 7px; }
}
@media (max-width: 410px) {
  .studio-bar .file-actions button:not(.primary) {padding-inline:4px}
}
@media (max-width: 370px) {
  .studio-bar .file-actions {gap:1px}
  .studio-bar button:not(.studio-home, .primary, .stop) { padding: 0 5px; }
  .studio-bar .file-actions button:not(.primary) { padding: 0 2px; min-width: 21px; }
}
@media(min-width:1100px){
  .studio-bar .bar-settings {justify-self:end}
}

.studio-bar .file-actions button span { display: none; }
.studio-bar .file-actions button { flex: none; }

@media (min-width: 901px) {
  .bar.studio-bar {
    grid-template-areas: "home files project settings history solve";
    grid-template-columns: auto auto minmax(0, 1fr) auto auto auto;
    padding: 0 14px;
    min-height: 56px;
  }
  .bar.studio-bar .studio-home { width: 60px; justify-content: center; }
  .bar.studio-bar .file-actions {
    background: none;
    padding: 0 0 0 9px;
    margin-left: 13px;
    border-radius: 0;
    border-left: 1px solid var(--line);
  }
  .studio-bar .project-title { margin: 0 8px; padding-left: 12px; }
}

@media (min-width: 901px) and (max-width: 1150px) {
  .bar.studio-bar { padding: 0 8px; }
  .bar.studio-bar .studio-home { width: 40px; }
  .bar.studio-bar .file-actions { padding-left: 4px; margin-left: 4px; }
  .bar.studio-bar button:not(.studio-home, .primary, .stop) { padding-inline: 5px; }
  .bar.studio-bar .solve-detail { display: none; }
}
.studio-home small { display: none; }
.studio-mark, .studio-home small {
  color: var(--ink);
  text-transform: uppercase;
  letter-spacing: 1.4px;
  font-size: 10px;
  font-weight: 600;
}

@media (min-width: 1151px) {
  .bar.studio-bar { min-height: 62px; padding-inline: 18px; }
  .bar.studio-bar .studio-home { width: auto; gap: 7px; }
  .bar.studio-bar .studio-home img { width: 106px; }
  .studio-bar .studio-home small, .studio-bar .file-actions button span { display: inline; }
  .bar.studio-bar .project-title {
    justify-self: center;
    border: 0;
    padding: 0;
    width: min(94%, 320px);
  }
  .studio-bar .model-actions .primary { height: 35px; border-radius: 8px; }
}

.scale-range { position:relative; margin:4px 8px 12px; color:var(--mute); }
.scale-range svg {display:block;width:100%;height:55px;overflow:visible}
.live-scale .scale-range input {
  position:absolute; top:39px; left:-7px; width:calc(100% + 14px); height:18px;
  pointer-events:none; appearance:none; padding:0; margin:0; border:none; background:none;
}
.scale-range input::-webkit-slider-thumb {
  appearance:none; cursor:ew-resize; pointer-events:auto; background:var(--panel);
  border:2px solid var(--ink); width:14px; height:18px; border-radius:4px;
}
.scale-range input::-moz-range-thumb {
  cursor:ew-resize; pointer-events:auto; background:var(--panel);
  border:2px solid var(--ink); width:11px; height:15px; border-radius:4px;
}
.live-scale {
  display:flex; align-items:center; gap:9px; position:absolute; z-index:5;
  inset:auto 0 0; height:40px; padding:0 12px; background:var(--area);
  color:var(--ink); font-size:12px; font-variant-numeric:tabular-nums;
}
.live-scale small {color:var(--mute);white-space:nowrap;font-size:12px}
.live-scale button {min-width:0;padding:0 5px;color:var(--ink);white-space:nowrap}
.live-scale button:not(:last-child),.live-scale .scale-entry {width:10ch;text-align:center;padding:0;font:inherit}
.live-scale .scale-entry {min-width:0; height:28px}
.live-scale button:last-child svg {width:14px}
.live-scale .scale-range {flex:1;min-width:34px;margin:0 7px;height:32px;cursor:crosshair}
.live-scale .scale-range svg {height:28px;opacity:.5}
.live-scale .scale-range span {position:absolute;bottom:5px;height:8px;border-radius:4px}
.live-scale .scale-range input {top:14px;width:calc(100% + 14px)}
.live-scale .scale-range i {
  position:absolute;pointer-events:none;top:2px;bottom:1px;
  width:2px;background:white;box-shadow:0 0 2px 1px #0e162a;
}
@media(max-width:650px){
 .live-scale {padding:0 4px;gap:2px;font-size:10px}
 .live-scale small {font-size:10px}
 .live-scale button:not(:last-child),.live-scale .scale-entry {width:8ch}
}
.time-strip {
  display:flex; align-items:center; flex:0 0 42px; gap:5px; padding:0 12px;
  overflow-x:auto; border-top:1px solid var(--line); font-variant-numeric:tabular-nums;
}
.time-strip input { flex:1; min-width:90px; accent-color:var(--blue); }
.time-strip button[aria-pressed=true] { color:var(--blue);background:var(--tint) }
.time-strip output {white-space:nowrap;font-size:12px;flex:0 0 18ch;text-align:right}
.time-strip [role=group] {display:flex;gap:2px}
body .time-strip button {flex:none;padding:0 5px;min-width:26px;height:28px;min-height:0;font:500 12px system-ui}
body .time-strip input[type=range] {accent-color:var(--blue);height:22px;margin:0}
.time-strip button svg {width:15px;height:15px}
.time-strip:has([aria-label="Slice axis"]) {container:plane-player / inline-size;flex-wrap:wrap;flex:0 0 auto;min-height:42px;padding:4px 8px;gap:3px}
.time-strip:has([aria-label="Slice axis"]) input {flex:1 0 100px}
body .time-strip:has([aria-label="Slice axis"]) output {flex:0 0 11ch;font-size:11px}
@container plane-player (max-width:470px) {
  body .time-strip:has([aria-label="Slice axis"]) input {flex-basis:60%}
  body .time-strip button {min-width:22px;padding:0 3px}
}
.live-scale, .time-strip:has([aria-label="Slice axis"]) {
  box-sizing:border-box; max-width:calc(100vw - var(--studio-sidebar-width));
}
@container plane-player (max-width:330px) {
  body .time-strip:has([aria-label="Slice axis"]) input {flex-basis:50%;min-width:55px}
  body .time-strip:has([aria-label="Slice axis"]) output {flex-basis:9ch}
}
.live-scale {container:field-scale / inline-size;flex-wrap:wrap;height:auto;min-height:40px;justify-content:space-between}
@container field-scale (max-width:480px) {
  .live-scale .scale-range {order:4;flex:1 0 calc(100% - 14px);margin:0 7px}
  .live-scale button:not(:last-child),.live-scale .scale-entry {width:auto;min-width:6ch;font-size:11px}
  .live-scale button:last-child {width:22px;padding:0}
  .live-scale small {font-size:10px}
}

.context-help {
  min-width: 0;
  flex: 1;
  font: 13px/18px system-ui;
  color: var(--mute);
}
.context-help > div {
  display: flex;
  align-items: center;
  min-height: 42px;
  padding: 3px 10px;
  gap: 9px;
  border-radius: 6px;
  overflow-wrap: anywhere;
  white-space: normal;
}
.context-help svg {
  color: var(--accent, var(--blue));
  width: 16px;
  height: 16px;
  flex: none;
}
.context-help[data-active="true"] > div {
  color: var(--ink);
  background: var(--tint);
}
/* Reserve the same slots while the mesh builds, tools change and help wraps. */
.studio-footer {
  border-top:1px solid var(--line);
  --help-height: 36px;
  display: grid;
  grid-template-areas: "status help activity model";
  grid-template-columns: 118px minmax(0, 1fr) auto auto;
  align-items: center;
  position: relative;
  flex: none;
  gap: 0;
  padding: 4px 12px;
  font: 12px/16px system-ui;
  font-variant-numeric: tabular-nums;
  background: var(--base);
}

.studio-status {
  grid-area: status;
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink);
  min-width: 0;
}
.studio-status > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.studio-status::before {
  content: "";
  flex: none;
  width: 6px;
  height: 6px;
  background: #4bd1ab;
  border-radius: 50%;
}
.studio-status.busy::before { background: #6bbcf9; }
.studio-status.issue::before { background: #ee9651; }
.activity-tabs {
  grid-area: activity;
  margin: 0 14px;
  padding-left: 8px;
  border-left: 1px solid var(--line);
}
.studio-footer .physics-mark {
  grid-area: model;
  justify-self: end;
  font-size: inherit;
}
.studio-footer .context-help {
  grid-area: help;
  height: var(--help-height);
}
.studio-footer .context-help > div {
  height: 100%;
  min-height: 0;
}
.studio-footer .context-help span {
  max-height: 100%;
  overflow-y: auto;
}
@media (max-width: 1050px) {
  .studio-footer {
    grid-template-areas: "status . activity model" "help help help help";
    --help-height: 44px;
    font-size: 11px;
  }
  .studio-footer .context-help { font: 12px/16px system-ui; }
}
@media (max-width: 690px) {
  .studio-footer {
    grid-template-areas: "status model" "help help" "activity activity";
    grid-template-columns: minmax(0,1fr) auto;
    --help-height: 56px;
    padding: 3px 8px;
  }

  .activity-tabs {margin:0; padding:0; border:0; justify-content:space-between}
  .studio-footer .activity-tabs button {font-size:11px; padding:0 4px}
}
@media (max-width: 380px) {
  .activity-tabs button svg {display:none}
}


.studio-view-menu:popover-open {
  display:flex;flex-direction:column;gap:2px;margin:0;
  width:min(298px,90vw);max-height:min(80dvh,620px);overflow:auto;box-shadow:0 12px 32px #0005;
  color:var(--ink);background:var(--panel,#202020);padding:7px;
  border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 32px #0005;
}
button.studio-stop-recording {position:absolute;z-index:16;left:12px;bottom:68px;padding:7px 10px;background:var(--panel);color:#e35f58}
.studio-view-menu:has(.render-options[open]) {max-height:min(75vh,540px)}
.studio-view-menu .render-options {grid-column:1/-1;border-bottom:1px solid var(--line);padding:3px}
.studio-view-menu .render-options label {display:flex;align-items:center;justify-content:space-between;margin:6px;min-height:23px}
.studio-view-menu .render-options select {width:55%;font:inherit}
.studio-view-menu details {font-size:12px;align-self:stretch}
.studio-view-menu summary {cursor:pointer;padding:7px}
.studio-view-menu details[open] {grid-column:1/-1}
.studio-view-menu > * {flex:none}
.studio-view-menu > strong {font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--mute);padding:10px 8px 4px}
.studio-view-menu > :not(details)+strong {border-top:1px solid var(--line);margin-top:5px}
.studio-view-menu button {display:flex;gap:8px;align-items:center;font:inherit;font-size:13px;text-align:left;padding:7px 9px;border-radius:6px;border:0;background:transparent;color:var(--ink);min-width:0}
.studio-view-menu button span {overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.studio-view-menu kbd {margin-left:auto;color:var(--mute);font:11px monospace;border:1px solid var(--line);padding:1px 5px;border-radius:4px}
.studio-view-menu button:enabled:hover {background:color-mix(in srgb,var(--blue) 14%,transparent)}
.studio-view-menu button:disabled {opacity:.4}
.studio-view-menu details:not(.render-options)[open] {display:grid;grid-template-columns:1fr auto}
.studio-view-menu details summary {grid-column:1/-1}
.studio-view-menu .annotation-tools {display:grid;grid-template-columns:1fr 1fr;gap:4px}
.studio-view-menu .annotation-tools button {border:1px solid var(--line);background:var(--area)}
.studio-view-menu .annotation-tools svg {width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;color:var(--blue)}
.studio-view-menu small {padding:5px 8px;color:var(--mute);font-size:11px}
.studio-plane-grip,.studio-view-pin,[data-picking]::after {
  position:absolute;z-index:12;pointer-events:none;color:white;background:#151515dc;
  border-left:3px solid #ffa550;padding:3px 6px;font-size:12px;border-radius:3px;
}
body button.studio-view-pin {pointer-events:auto;cursor:pointer;line-height:1.35;max-width:230px;overflow-wrap:anywhere;border:1px solid #ffffff42;border-left:3px solid #ffa550;background:#151515ed;color:white;padding:4px 7px;text-align:left}
body button.studio-view-pin:hover {border-color:var(--blue)}
body button.studio-view-pin[aria-pressed=true] {outline:2px solid var(--blue);outline-offset:2px;background:var(--blue);color:#101319;z-index:15}
[data-picking] button.studio-view-pin {pointer-events:none}
[data-picking]::after {content:attr(data-picking) " · Click to pick · Esc to cancel";left:38%;top:12%}
[data-picking] canvas {cursor:crosshair!important}
.scientific-viewport:fullscreen {background:var(--area,#101112);--reserve:0px!important;width:100vw;height:100vh}
body .scientific-viewport .orientation-axes {pointer-events:auto;cursor:pointer}
.orientation-axes polygon {display:none;stroke:currentColor;stroke-width:1;fill-opacity:.38}
.orientation-axes:hover polygon {display:block}
.orientation-axes polygon:hover {fill-opacity:.95}
`;
