# Polaris Dusk

A light-touch dark theme for the modern **Shopify admin** (`admin.shopify.com`
and legacy `*.myshopify.com/admin`), delivered as a Manifest V3 Chrome
extension.

## The approach

Most "dark mode" extensions slap `filter: invert()` on the whole page. That
destroys the admin's tuned contrast, inverts product images and brand logos
into negatives, and makes shadows glow. This one doesn't do that — and it
doesn't invent any colors of its own either.

The current admin ("Spring '26") is built on **Polaris web components** (`s-*`
custom elements) with dozens of open shadow roots. Design tokens live _inside_
each `<s-internal-theme-provider>` shadow root, and each provider swaps its
whole token palette based on one attribute: `colorscheme`. Shopify already
ships a **`dark`** scheme — some surfaces use it out of the box.

So Polaris Dusk does the lightest thing that works: it sets
`colorscheme="dark"` on every theme provider and lets Shopify's own dark
palette take over.

- **We define zero colors.** Contrast, focus states, and accessibility are
  exactly what Shopify designed for their dark theme.
- **No component CSS is overridden**, and page-level CSS never tries (and
  couldn't anyway — shadow encapsulation walls the tokens off).
- A `MutationObserver` tracks providers the SPA mounts on navigation, and
  re-applies dark if a re-render flips one back to light.
- Turning Dusk off restores each provider's original scheme.
- `content.js` injects a small dark-base style so gutters don't flash white
  while the web components mount.

## Embedded app surfaces (and why the permissions are broad)

Apps' App Home pages (e.g. a shipping app's settings) render in **cross-origin
iframes** on the app's own origin — Shopify's recommended "iframe model"
([app-surfaces docs](https://shopify.dev/docs/apps/build/app-surfaces)). To
theme those iframes too, the content script has to be able to run inside them,
and their origins are arbitrary and per-app — so it's declared on **all https
frames** (`"matches": ["https://*/*"]`, `all_frames: true`).

That is a broad permission, so the script is deliberately conservative:

- **It only runs its logic** in the admin top frame, or in a frame whose
  ancestor origin is `https://admin.shopify.com` (checked via
  `location.ancestorOrigins`). On any other site it returns immediately.
- **It only ever acts** where `s-internal-theme-provider` elements exist, so
  even if it runs somewhere unexpected, it changes nothing.
- It requests no `host_permissions` and makes no network requests; the only
  API it uses is `chrome.storage`.

An app built with Polaris web components goes dark natively — the content
script running inside its iframe flips the theme providers, exactly as in the
top frame. For apps with a custom/non-Polaris UI there's no provider to flip
and no way to reach the cross-origin document, so those fall back to inverting
the **iframe element** from the admin side (`filter: invert(1) hue-rotate(180deg)`
— the hue-rotate keeps blues blue instead of orange). Styling the iframe box is
not a cross-origin violation; we never touch the child's document.

The two are kept from fighting by a tiny `postMessage` handshake: an embedded
frame that finds no provider across the whole load window asks its parent to
invert it; if a provider mounts later it self-themes and cancels the request.
The parent acts only on a message whose sender matches an iframe it actually
hosts, and reads nothing from the payload but a fixed action — so a spoofed
message from an embedded page can do no more than invert itself. The fallback
is a genuine last resort: it flips photos and logos to negatives, which native
theming never does.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. **Site access:** open the extension's **Details** and make sure site access
   is set to run automatically (not "on click"), or the content script won't
   inject.
5. Open any Shopify admin page. Use the toolbar icon to toggle on/off.

Dark mode is **on by default**, stored in `chrome.storage.sync`, and applies
live to open admin tabs. Reload the extension after pulling changes.

## Files

| File             | Role                                                                          |
| ---------------- | ----------------------------------------------------------------------------- |
| `manifest.json`  | MV3 manifest, content-script declaration, `storage` permission.               |
| `src/content.js` | Frame gate + flips `colorscheme="dark"` on theme providers + observes/injects. |
| `src/popup.*`    | Toolbar popup with the on/off switch (themed in Shopify's brand palette).      |
| `icons/`         | Toolbar/store icons + their SVG sources.                                       |

## Icon

The glyph is rendered from `icons/icon.svg` to PNGs at the sizes Chrome needs.
Sources live in `icons/`:

- `icons/glyph.svg` — the raw glyph as supplied.
- `icons/icon.svg` — the composited icon the PNGs are generated from.
- `icons/icon{16,48,128}.png` — rasterized from `icon.svg`.

To regenerate the PNGs after editing `icon.svg`:

```sh
cd icons
for s in 16 48 128; do magick -background none icon.svg -resize ${s}x${s} icon${s}.png; done
```

## Caveats

- This rides on Shopify's **internal** `s-internal-theme-provider` /
  `colorscheme` mechanism, which is undocumented. If a future admin release
  renames it or removes the `dark` scheme, theming stops until this is updated.
- Because we adopt Shopify's dark palette wholesale, a surface Shopify hasn't
  finished styling for dark will look however they left it — not something the
  extension can fix without overriding tokens (which it deliberately won't).
