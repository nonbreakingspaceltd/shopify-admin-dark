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

The only CSS we ship (`src/dark.css`) paints a dark base on the bare document
so the gutters don't flash white while the web components mount.

## Known limitation

**Embedded app panels stay light.** Apps (e.g. a shipping app's settings page)
render inside a **cross-origin iframe** with their own theme providers that a
top-frame content script can't reach. Theming those would mean matching each
app's origin and injecting into its frame — out of scope for now.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. **Site access:** open the extension's **Details** and make sure it's set to
   run on `admin.shopify.com` (not "on click"), or the content script won't
   inject.
5. Open any Shopify admin page. Use the toolbar icon to toggle on/off.

Dark mode is **on by default**, stored in `chrome.storage.sync`, and applies
live to open admin tabs. Reload the extension after pulling changes.

## Files

| File             | Role                                                                     |
| ---------------- | ------------------------------------------------------------------------ |
| `manifest.json`  | MV3 manifest, content-script matches, `storage` permission.              |
| `src/content.js` | Flips `colorscheme="dark"` on theme providers + observes for new ones.   |
| `src/dark.css`   | Dark base color only, to suppress the load flash. No theming lives here. |
| `src/popup.*`    | Toolbar popup with the on/off switch.                                    |
| `icons/`         | Toolbar/store icons + their SVG sources.                                 |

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
