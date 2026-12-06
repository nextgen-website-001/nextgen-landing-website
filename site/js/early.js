// Runs before first paint (classic blocking script, tiny). Hides the
// announcement bar immediately for visitors who dismissed it, so the page
// never jumps. main.js re-shows it if the announcement text has changed.
try {
  if (localStorage.getItem('ng_ann_dismissed')) document.documentElement.classList.add('ann-dismissed');
} catch (e) { /* storage blocked */ }
