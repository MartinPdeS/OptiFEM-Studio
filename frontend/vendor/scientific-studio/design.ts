// Design tokens and shared component rules for both React and standalone hosts.
export const studioDesign = `
:root {
  color-scheme:dark;
  font:13px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;
  --studio-radius:5px;
  --studio-sidebar-width:154px;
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
body :is(.studio-body .work-modes,#sections) {
  display:flex; flex:0 0 var(--studio-sidebar-width); flex-flow:column nowrap; align-items:stretch;
  width:var(--studio-sidebar-width); min-height:0; height:auto; padding:12px 9px; gap:3px;
  overflow:auto; scrollbar-width:thin; background:var(--base); border:0; border-right:1px solid var(--line);
}
body :is(.studio-body .work-modes,#sections) :is(button[data-studio-nav],button[data-view],.workspace-actions button,.railAction) {
  display:flex; flex:none; flex-direction:row; width:100%; align-items:center; justify-content:flex-start;
  height:39px; gap:11px; padding:0 11px; font-size:13px; font-weight:470; letter-spacing:0;
  border:1px solid transparent; border-radius:7px; box-shadow:none;
}
body :is(.studio-body .work-modes,#sections) :is(button[data-studio-nav],button[data-view],.workspace-actions button,.railAction) svg {
  display:block; width:16px; height:16px; flex:none;
}
body :is(.work-modes,#sections) button[data-studio-nav][aria-pressed=true] {
  color:var(--blue);background:var(--tint);box-shadow:inset 0 0 0 1px var(--blue);font-weight:600;
}
body .waypoint {display:block;flex:none;color:var(--ink);text-transform:uppercase;letter-spacing:.14em;font-size:10px;font-weight:650;padding:16px 10px 6px}
body .waypoint:not(:first-child) {margin-top:7px;border-top:1px solid var(--line)}
body .waypoint:first-child {padding-top:6px}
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
.activity-tabs{display:flex;align-items:center;gap:3px}
.activity-tabs button{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.activity-tabs b{font-size:11px;font-variant-numeric:tabular-nums}
.activity-tabs .issue-dot{width:7px;height:7px;border-radius:50%;background:#ed965d}

@media(min-width:901px){
  body button[data-studio-nav]{min-height:39px;border-radius:var(--studio-radius)}
}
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
`;
