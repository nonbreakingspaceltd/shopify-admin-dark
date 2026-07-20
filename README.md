# Polaris Dusk

A light-touch dark theme for the **Shopify admin** (`admin.shopify.com` and
legacy `*.myshopify.com/admin`), delivered as a Manifest V3 Chrome extension.

## The approach

Most "dark mode" extensions slap `filter: invert()` on the whole page. That
destroys Polaris' carefully tuned contrast, inverts product images and brand
logos into negatives, and makes shadows glow. This one doesn't do that.

Instead it **remaps Polaris' own neutral design tokens** — surfaces, text,
borders, icons — to a dark scale, and does nothing else:

- No component CSS is overridden.
- Polaris consumes these tokens as matched background/text pairs, so remapping
  the whole neutral family preserves the intended contrast relationships.
- **Brand and status token families are left untouched** (interactive green,
  critical red, success, warning, magic). Their designed contrast and, more
  importantly, their _meaning_ survive.

Everything is gated behind a single `html[data-polaris-dusk="on"]` attribute
that the content script toggles, so the theme is trivially on/off and never
leaks onto pages it shouldn't.

## Known trade-off

Because brand fills are left alone, Polaris **primary buttons** (a near-black
fill with white text) look muted on the dark canvas — readable, but low
emphasis. This is deliberate: nudging the brand fill would change Shopify's
button semantics. Revisit if it proves annoying in practice.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. Open any Shopify admin page. Use the toolbar icon to toggle on/off.

Dark mode is **on by default**. The preference is stored in `chrome.storage.sync`
and applies without a reload; a page open before you toggle may need a refresh.

## Files

| File               | Role                                                        |
| ------------------ | ----------------------------------------------------------- |
| `manifest.json`    | MV3 manifest, content-script matches, `storage` permission. |
| `src/dark.css`     | The token remap. All styling lives here.                    |
| `src/content.js`   | Toggles the `data-polaris-dusk` attribute from the pref.    |
| `src/popup.*`      | Toolbar popup with the on/off switch.                       |
| `icons/`           | Toolbar/store icons + their SVG sources.                     |

## Icon

The shopping-bag-with-crescent-moon glyph is rendered in the theme's off-white
on a rounded dark tile (`#1b1c1d`) so it stays legible on both light and dark
browser toolbars. Sources live in `icons/`:

- `icons/glyph.svg` — the raw glyph as supplied.
- `icons/icon.svg` — the composited tile (glyph on the dark rounded square).
- `icons/icon{16,48,128}.png` — rasterized from `icon.svg`.

To regenerate the PNGs after editing `icon.svg`:

```sh
cd icons
for s in 16 48 128; do magick -background none icon.svg -resize ${s}x${s} icon${s}.png; done
```

## Caveats

Polaris token names are stable across v12/v13 but not guaranteed forever. If a
future admin redesign renames a neutral token, that surface will fall back to
its light value until the map in `dark.css` is updated.
