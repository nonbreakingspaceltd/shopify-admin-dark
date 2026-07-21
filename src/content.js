/*
 * Polaris Dusk — dark mode for the modern Shopify admin.
 *
 * The Spring '26 admin is built on Polaris web components (`s-*` custom
 * elements) with dozens of open shadow roots. Design tokens live INSIDE each
 * <s-internal-theme-provider> shadow root and are switched by that element's
 * `colorscheme` attribute — and Shopify already ships a `dark` scheme.
 *
 * So this is the lightest touch possible: set colorscheme="dark" on every
 * theme provider and inherit Shopify's own dark palette. We invent no colors,
 * so contrast and accessibility are exactly what Shopify designed. A
 * MutationObserver keeps up with providers React mounts later, and re-forces
 * dark if a re-render reverts one.
 *
 * Known gap: embedded apps render in cross-origin iframes with their own
 * providers this top-frame script can't reach, so app panels stay light.
 */

const PROVIDER = "s-internal-theme-provider";
const SCHEME_ATTR = "colorscheme";
const ROOT_ATTR = "data-polaris-dusk";
const KEY = "enabled";

let enabled = true;

// Remember each provider's original scheme so turning Dusk off restores
// whatever Shopify set (most are "light", a few are intentionally "dark").
const original = new WeakMap();

function force(el) {
  if (!original.has(el)) original.set(el, el.getAttribute(SCHEME_ATTR));
  // Guard against a mutation loop: only write when it isn't already dark.
  if (el.getAttribute(SCHEME_ATTR) !== "dark") el.setAttribute(SCHEME_ATTR, "dark");
}

function restore(el) {
  if (!original.has(el)) return;
  const orig = original.get(el);
  if (orig === null) el.removeAttribute(SCHEME_ATTR);
  else if (el.getAttribute(SCHEME_ATTR) !== orig) el.setAttribute(SCHEME_ATTR, orig);
}

function applyAll() {
  for (const el of document.querySelectorAll(PROVIDER)) {
    enabled ? force(el) : restore(el);
  }
  document.documentElement.setAttribute(ROOT_ATTR, enabled ? "on" : "off");
}

// The admin re-renders constantly (SPA); catch providers as they mount and
// re-force any that a render flips back to light.
const observer = new MutationObserver((mutations) => {
  if (!enabled) return;
  for (const m of mutations) {
    if (m.type === "attributes") {
      if (m.target.matches?.(PROVIDER)) force(m.target);
    } else {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches?.(PROVIDER)) force(node);
        node.querySelectorAll?.(PROVIDER).forEach(force);
      }
    }
  }
});

function start() {
  applyAll();
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [SCHEME_ATTR],
  });
}

// Optimistic dark canvas at document_start to soften the load flash, then
// reconcile with the stored preference once storage resolves.
document.documentElement.setAttribute(ROOT_ATTR, "on");

chrome.storage.sync.get({ [KEY]: true }, (state) => {
  enabled = state[KEY];
  start();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes[KEY]) {
    enabled = changes[KEY].newValue;
    applyAll();
  }
});
