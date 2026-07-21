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
 * Providers live anywhere — light DOM or nested inside other components'
 * shadow roots. A single observer on `document` can't see into shadow roots,
 * so we attach one observer per root (document + every shadow root) and
 * recurse into new roots as they mount.
 *
 * The admin also STREAMS its component definitions: an `s-*` host is often
 * inserted before its definition loads, then upgraded later, calling
 * attachShadow() and rendering a provider inside. attachShadow() emits no
 * mutation record, so a purely reactive observer never sees those providers.
 * To catch them we run a debounced full re-sweep on DOM activity plus a few
 * timed sweeps over the load window (processRoot is idempotent).
 *
 * SCOPE: embedded apps (App Home) render in cross-origin iframes on the app's
 * own origin (shopify.dev/docs/apps/build/app-surfaces, the "iframe model").
 * The script is declared on all https frames but only runs in the admin top
 * frame or a frame embedded inside the admin (location.ancestorOrigins). In
 * the top frame — always a Polaris surface — it themes immediately. In an
 * embedded frame it stays fully inert (no paint, no observer) until a provider
 * actually appears, so provider-less third-party widgets are never touched.
 */

const PROVIDER = "s-internal-theme-provider";
const SCHEME_ATTR = "colorscheme";
const ROOT_ATTR = "data-polaris-dusk";
const KEY = "enabled";
const ADMIN_ORIGIN = "https://admin.shopify.com";

const host = location.hostname;
const isTopAdmin =
  host === "admin.shopify.com" ||
  (host.endsWith(".myshopify.com") && location.pathname.startsWith("/admin"));

function embeddedInAdmin() {
  try {
    const ancestors = location.ancestorOrigins;
    if (ancestors) for (const origin of ancestors) if (origin === ADMIN_ORIGIN) return true;
  } catch {
    /* ancestorOrigins can throw in some sandboxed frames; treat as ineligible */
  }
  return false;
}

if (isTopAdmin || embeddedInAdmin()) {
  let enabled = true;
  let activated = false;
  let baseInjected = false;
  let sweepTimer = null;
  let detector = null;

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

  // Attach a MutationObserver to a Document or ShadowRoot exactly once.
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
  // root beneath it. Idempotent — safe to call on every sweep.
  function processRoot(root) {
    observeRoot(root);
    if (root.host) fixShadowSurfaces(root);
    for (const el of root.querySelectorAll(PROVIDER)) applyProvider(el);
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) processRoot(el.shadowRoot);
  }

  // Theme a freshly added element subtree and pick up shadow roots it brought.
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
    // Catch providers inside shadow roots attached to already-present hosts
    // (streamed/lazy upgrades), which emit no mutation record of their own.
    scheduleSweep();
  }

  // Debounced full re-sweep — re-discovers shadow roots (and their providers)
  // attached after their host was first seen.
  function scheduleSweep() {
    if (sweepTimer !== null || !enabled || !activated) return;
    sweepTimer = setTimeout(() => {
      sweepTimer = null;
      if (enabled && activated) processRoot(document);
    }, 300);
  }

  // A few admin surfaces are hardcoded light in Shopify's own CSS (literal
  // #fbfbfb/#ffffff, not colorscheme tokens), so flipping providers can't
  // touch them — the text goes dark-scheme pale and vanishes on white. These
  // rules remap just those surfaces to Shopify's own `--p-color-bg`. That
  // token resolves dark ONLY inside a dark-themed region and light (a no-op)
  // everywhere else, so the rules self-limit to where Dusk is actually active.
  // Targeted by stable hooks (data-testid / readable module-name substrings),
  // not the hash-suffixed class names, which change on Shopify rebuilds.
  const BASE_CSS = `
html[${ROOT_ATTR}="on"]{background-color:#1a1a1a;color-scheme:dark;}
/* Main content region on every page — a touch lighter than the near-black
   --p-color-bg canvas/chrome, for definition. */
html[${ROOT_ATTR}="on"] #AppFrameMain{background-color:#101010!important;}
html[${ROOT_ATTR}="on"] [data-testid="home-next"]{background-color:#101010!important;}
html[${ROOT_ATTR}="on"] [data-testid="home-next"] [class*="_MainContentOverlay_"]{background-color:transparent!important;}
html[${ROOT_ATTR}="on"] [data-testid="home-next"] [class*="_Fade_"]{background-image:none!important;}
html[${ROOT_ATTR}="on"] [data-testid="home-next"] canvas{filter:invert(1)!important;}
/* Card illustrations use mix-blend-mode:multiply, which crushes to black on a
   dark surface — render them normally so the real asset shows. */
html[${ROOT_ATTR}="on"] [data-testid="home-next"] [class*="_Media_"]{mix-blend-mode:normal!important;}
html[${ROOT_ATTR}="on"] [data-testid="home-next"] [class*="_MainPill_"]{background:var(--p-color-bg-fill,#2a2a2a)!important;box-shadow:none!important;}
html[${ROOT_ATTR}="on"] [data-testid="home-next"] [class*="_NumberPill_"]{background:transparent!important;box-shadow:none!important;}
html[${ROOT_ATTR}="on"] [data-testid="home-next"] [class*="_CardWrapper_"]{--card-shadow:0 .5625rem .625rem -.5rem #00000021,0 .125rem .0625rem -.0625rem #0000000d,0 0 0 .0625rem #00000012!important;}
/* Header strip hardcodes a 10%-white tint; keep the 10% but use the bg token. */
html[${ROOT_ATTR}="on"] [data-testid="home-next"] [class*="_Header_"]{background:color-mix(in srgb,var(--p-color-bg) 10%,transparent)!important;}
`;

  // Some hardcoded-light surfaces live INSIDE a shadow root (e.g. the index-page
  // metrics band: <s-metrics-bar> → shadow → div.card { background:#fff }). A
  // document-level stylesheet can't cross the shadow boundary, so the override
  // has to be injected into that shadow root itself. Gated by :host-context so
  // it still turns off with the toolbar toggle.
  const fixedRoots = new WeakSet();
  function fixShadowSurfaces(root) {
    if (fixedRoots.has(root)) return;
    if (root.host?.localName !== "s-metrics-bar") return;
    fixedRoots.add(root);
    const on = `:host-context([${ROOT_ATTR}="on"])`;
    const style = document.createElement("style");
    style.textContent =
      // EXPERIMENT (per design feedback): rather than surgically fixing each
      // hardcoded-light surface in this band (card bg, overflow gradient,
      // header tint, dividers, scroll-arrow hover), render it light-scheme and
      // invert the whole thing — one filter collapses all of them. The band
      // pulls its text colour from the ancestor dark provider, so we first set
      // the text tokens back to light-scheme values; invert then flips the
      // whole self-consistent-light card to dark. Trade-offs: colours invert
      // too (blue sparklines -> orange), and the result is pure-inverted black
      // rather than Shopify's --p-color-bg-surface token.
      `${on} .card{` +
      `--p-color-text:#202223;--p-color-text-secondary:#6d7175;` +
      `--p-color-icon:#5c5f62;--p-color-icon-secondary:#8c9196;` +
      `filter:invert(1);}`;
    root.appendChild(style);
  }

  function injectBase() {
    if (baseInjected) return;
    baseInjected = true;
    const style = document.createElement("style");
    style.textContent = BASE_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function applyAll() {
    document.documentElement.setAttribute(ROOT_ATTR, enabled ? "on" : "off");
    processRoot(document);
  }

  // Does this frame contain a Polaris theme provider anywhere (light DOM or any
  // open shadow root)?
  function hasProvider(root) {
    if (root.querySelector(PROVIDER)) return true;
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot && hasProvider(el.shadowRoot)) return true;
    return false;
  }

  function activate() {
    if (activated) return;
    activated = true;
    injectBase();
    applyAll();
    // Silent attachShadow on lazy-upgraded hosts emits no mutation, so sweep a
    // few times across the load window in addition to the mutation-driven sweep.
    for (const t of [400, 1000, 2000, 4000]) {
      setTimeout(() => { if (enabled && activated) processRoot(document); }, t);
    }
  }

  // Embedded frames: stay inert until a provider appears, so provider-less
  // third-party iframes embedded in the admin are never painted or observed.
  function activateWhenPolaris() {
    if (activated) return;
    if (hasProvider(document)) {
      activate();
      if (detector) detector.disconnect();
      return;
    }
    if (!detector) {
      detector = new MutationObserver(activateWhenPolaris);
      detector.observe(document, { subtree: true, childList: true });
      // Timed checks catch providers rendered via silent attachShadow.
      for (const t of [300, 800, 1500, 3000, 6000]) setTimeout(activateWhenPolaris, t);
    }
  }

  // The admin top frame is always a Polaris surface: paint dark immediately at
  // document_start to avoid a white flash (Dusk is on by default). NOTE: a user
  // who turned Dusk OFF sees a brief dark flash until the stored pref loads —
  // cosmetic and self-correcting (content scripts have no synchronous pref read).
  if (isTopAdmin) {
    document.documentElement.setAttribute(ROOT_ATTR, "on");
    injectBase();
  }

  chrome.storage.sync.get({ [KEY]: true }, (state) => {
    enabled = state[KEY];
    if (isTopAdmin) activate();
    else activateWhenPolaris();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes[KEY]) {
      enabled = changes[KEY].newValue;
      if (activated) applyAll();
    }
  });
}
