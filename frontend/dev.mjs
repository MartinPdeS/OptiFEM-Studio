// Reuse model IDs only while constructing a named development fixture.
// Do not change crypto.randomUUID or the IDs of subsequent user edits.
const params = new URLSearchParams(location.search);
let loading = params.has("devResult") && params.has("example");
let sequence = 0;
export function fixtureId() {
  if (!loading) return crypto.randomUUID();
  return "00000000-0000-4000-8000-" + (++sequence).toString(16).padStart(12, "0");
}

let replay = false;
export function runPath(action) {
  if (!replay || action !== "solve") return "/api/run";
  replay = false;
  return "/api/run?devResult";
}

if (loading) {
  const selector = params.has("volume") ? ".bar .primary" : "#solve";
  const timer = setInterval(() => {
    const button = document.querySelector(selector);
    if (button && !button.disabled) {
      clearInterval(timer);
      loading = false;
      replay = true;
      button.click();
    }
  }, 100);
  setTimeout(() => { clearInterval(timer); loading = false; }, 30000);
}
