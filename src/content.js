/*
 * Polaris Dusk — dark mode for the modern Shopify admin.
 *
 * The Spring '26 admin is built on Polaris web components (`s-*` custom
 * elements). Design tokens live INSIDE each <s-internal-theme-provider>
 * shadow root and are switched by that element's `colorscheme` attribute —
 * and Shopify already ships a `dark` scheme. So the lightest touch that works
 * is to set colorscheme="dark" on every provider and inherit Shopify's own
 * dark palette. We invent no colors; contrast/accessibility are exactly what
 * Shopify designed. A MutationObserver keeps up with providers the SPA mounts
 * and re-forces dark if a render reverts one.
 *
 * SCOPE: embedded apps (App Home) render in cross-origin iframes on the app's
 * own origin (see shopify.dev/docs/apps/build/app-surfaces — the recommended
 * "iframe model"). To theme those too, this script is declared on all https
 * frames, but it only *runs its logic* in the admin top frame or in frames
 * embedded inside the admin (checked via location.ancestorOrigins). And even
 * then it only *acts* where s-internal-theme-provider elements exist, so on
 * any unrelated page it does nothing at all.
 */

const PROVIDER = "s-internal-theme-provider";
const SCHEME_ATTR = "colorscheme";
const ROOT_ATTR = "data-polaris-dusk";
const KEY = "enabled";
const ADMIN_ORIGIN = "https://admin.shopify.com";

// Should this frame be themed? The admin top frame, or an app iframe nested
// inside it.
function inShopifyAdmin() {
  const host = location.hostname;
  if (host === "admin.shopify.com") return true;
  if (host.endsWith(".myshopify.com") && location.pathname.startsWith("/admin")) return true;
  try {
    const ancestors = location.ancestorOrigins;
    if (ancestors) {
      for (const origin of ancestors) if (origin === ADMIN_ORIGIN) return true;
    }
  } catch {
    /* ancestorOrigins can throw in some sandboxed frames; treat as ineligible */
  }
  return false;
}

if (inShopifyAdmin()) {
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
  // re-force any a render flips back to light.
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

  // Paint a dark base while the web components mount, so gutters don't flash
  // white. Injected (not a manifest stylesheet) so it never lands on the
  // unrelated sites this script is declared on.
  function injectBase() {
    const style = document.createElement("style");
    style.textContent = `html[${ROOT_ATTR}="on"]{background-color:#1a1a1a;color-scheme:dark;}`;
    (document.head || document.documentElement).appendChild(style);
  }

  function start() {
    injectBase();
    applyAll();
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [SCHEME_ATTR],
    });
  }

  // Optimistic dark canvas at document_start, then reconcile with the pref.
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
}
