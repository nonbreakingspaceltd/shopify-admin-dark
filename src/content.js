/*
 * Applies (or removes) the Polaris Dusk dark theme by toggling a single
 * attribute on <html>. All the actual styling lives in dark.css, gated behind
 * html[data-polaris-dusk="on"].
 *
 * Defaults to ON so there's no light flash for the common case; the stored
 * preference corrects it a beat later if the user has turned it off.
 */

const ATTR = "data-polaris-dusk";
const KEY = "enabled";

function apply(enabled) {
  document.documentElement.setAttribute(ATTR, enabled ? "on" : "off");
}

// Optimistic default at document_start to avoid a white flash, then reconcile
// with the stored preference.
apply(true);

chrome.storage.sync.get({ [KEY]: true }, (state) => {
  apply(state[KEY]);
});

// React to toggles from the popup without needing a reload.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes[KEY]) {
    apply(changes[KEY].newValue);
  }
});
