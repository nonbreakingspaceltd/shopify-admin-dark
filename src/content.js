/*
 * Polaris Dusk — dark mode for the modern Shopify admin.
 *
 * The Spring '26 admin is built on Polaris web components (`s-*` custom
 * elements) with dozens of OPEN shadow roots. Design tokens live inside each
 * <s-internal-theme-provider> shadow root and switch on that element's
 * `colorscheme` attribute — Shopify already ships a `dark` scheme. So the
 * lightest touch that works is to set colorscheme="dark" on every provider
 * and inherit Shopify's own dark palette. We invent no colors; contrast and
 * accessibility are exactly what Shopify designed.
 *
 * Providers can live anywhere — in the light DOM OR nested inside other
 * components' shadow roots. A MutationObserver on `document` cannot see into
 * shadow roots, so we attach one observer per root (document + every shadow
 * root) and recurse into new shadow roots as they mount. Each observer also
 * re-forces any provider a re-render flips back to light.
 *
 * SCOPE: embedded apps (App Home) render in cross-origin iframes on the app's
 * own origin (shopify.dev/docs/apps/build/app-surfaces, the "iframe model").
 * To theme those too, the script is declared on all https frames, but only
 * runs its logic in the admin top frame or a frame embedded inside the admin
 * (checked via location.ancestorOrigins) — and only ever acts where
 * s-internal-theme-provider elements exist, so it's a no-op everywhere else.
 */

const PROVIDER = "s-internal-theme-provider";
const SCHEME_ATTR = "colorscheme";
const ROOT_ATTR = "data-polaris-dusk";
const KEY = "enabled";
const ADMIN_ORIGIN = "https://admin.shopify.com";

// Should this frame be themed? The admin top frame, or a frame embedded inside it.
function inShopifyAdmin() {
  const host = location.hostname;
  if (host === "admin.shopify.com") return true;
  if (host.endsWith(".myshopify.com") && location.pathname.startsWith("/admin")) return true;
  try {
    const ancestors = location.ancestorOrigins;
    if (ancestors) for (const origin of ancestors) if (origin === ADMIN_ORIGIN) return true;
  } catch {
    /* ancestorOrigins can throw in some sandboxed frames; treat as ineligible */
  }
  return false;
}

if (inShopifyAdmin()) {
  let enabled = true;

  // Original colorscheme per provider, so turning Dusk off restores exactly
  // what Shopify set (most "light", a few intentionally "dark").
  const original = new WeakMap();
  // Roots (document + shadow roots) we've already attached an observer to.
  const observedRoots = new WeakSet();

  const isProvider = (node) => node.nodeType === 1 && node.localName === PROVIDER;

  function force(el) {
    if (!original.has(el)) original.set(el, el.getAttribute(SCHEME_ATTR));
    // Only write when it isn't already dark — prevents a mutation feedback loop.
    if (el.getAttribute(SCHEME_ATTR) !== "dark") el.setAttribute(SCHEME_ATTR, "dark");
  }

  function restore(el) {
    if (!original.has(el)) return;
    const orig = original.get(el);
    if (orig === null) el.removeAttribute(SCHEME_ATTR);
    else if (el.getAttribute(SCHEME_ATTR) !== orig) el.setAttribute(SCHEME_ATTR, orig);
  }

  const applyProvider = (el) => (enabled ? force(el) : restore(el));

  // Attach a MutationObserver to a Document or ShadowRoot exactly once. The
  // observer stays alive as long as the root does (removed roots are GC'd
  // along with their observer).
  function observeRoot(root) {
    if (observedRoots.has(root)) return;
    observedRoots.add(root);
    new MutationObserver(onMutations).observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [SCHEME_ATTR],
    });
  }

  // Observe a root, theme every provider in it, and recurse into every shadow
  // root beneath it. Idempotent — safe to call repeatedly (on toggle, etc.).
  function processRoot(root) {
    observeRoot(root);
    for (const el of root.querySelectorAll(PROVIDER)) applyProvider(el);
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) processRoot(el.shadowRoot);
  }

  // Handle a freshly added element subtree: theme its providers and pick up
  // any shadow roots it brought with it.
  function processAddedSubtree(el) {
    if (isProvider(el)) applyProvider(el);
    if (!el.querySelectorAll) return;
    for (const p of el.querySelectorAll(PROVIDER)) applyProvider(p);
    if (el.shadowRoot) processRoot(el.shadowRoot);
    for (const d of el.querySelectorAll("*")) if (d.shadowRoot) processRoot(d.shadowRoot);
  }

  function onMutations(mutations) {
    if (!enabled) return;
    for (const m of mutations) {
      if (m.type === "attributes") {
        if (isProvider(m.target)) applyProvider(m.target);
      } else {
        for (const node of m.addedNodes) if (node.nodeType === 1) processAddedSubtree(node);
      }
    }
  }

  function applyAll() {
    document.documentElement.setAttribute(ROOT_ATTR, enabled ? "on" : "off");
    processRoot(document);
  }

  // Paint a dark base while the web components mount so gutters don't flash
  // white. Injected (not a manifest stylesheet) so it never lands on the
  // unrelated sites this script is declared on.
  function injectBase() {
    const style = document.createElement("style");
    style.textContent = `html[${ROOT_ATTR}="on"]{background-color:#1a1a1a;color-scheme:dark;}`;
    (document.head || document.documentElement).appendChild(style);
  }

  // Optimistic dark at document_start, then reconcile with the stored pref.
  document.documentElement.setAttribute(ROOT_ATTR, "on");
  injectBase();

  chrome.storage.sync.get({ [KEY]: true }, (state) => {
    enabled = state[KEY];
    applyAll();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes[KEY]) {
      enabled = changes[KEY].newValue;
      applyAll();
    }
  });
}
