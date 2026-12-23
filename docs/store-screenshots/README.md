# Store screenshots

These draft previews come from the running web app with fictional data. Verify
appearance and feature availability on the native release before submission.

## Regenerate

```bash
cd expo
bun run e2e:build                    # web export → dist-web/
node e2e/serve.mjs dist-web 8099 &   # static server with SPA fallback
bun run screenshots                  # → docs/store-screenshots/<device>/
```

On a machine with a pre-installed Chromium (no browser download), point at it:

```bash
PLAYWRIGHT_CHROMIUM_PATH=/path/to/chromium bun run screenshots
```

The PNGs are deliberately **not committed** — they're ~14MB, they go stale on
any UI change, and they're three minutes of work to rebuild.

## What it produces

The script renders Home, Timeline, Tools, Food Intelligence, toxin search and
Patterns at eight sizes. The Apple draft uses the medium Dynamic Island size
in [Apple's screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/).

| Folder | Delivered size | Where it's used |
| --- | --- | --- |
| `ios-6.9-1320x2868` | 1320×2868 | iPhone 6.9" |
| `ios-6.7-1290x2796` | 1290×2796 | App Store 6.7" |
| `ios-6.5-1242x2688` | 1242×2688 | iPhone 6.5" |
| `ios-6.1-1179x2556` | 1179×2556 | Apple draft, medium Dynamic Island |
| `ios-5.5-1242x2208` | 1242×2208 | iPhone 5.5" |
| `ipad-12.9-2048x2732` | 2048×2732 | iPad preview, iPad support disabled |
| `android-phone-1080x1920` | 1080×1920 | Play Console phone |
| `android-tablet-1600x2560` | 1600×2560 | Play Console tablet |

## The copy check

The script reads the text of every captured screen and **fails** on language we
don't use: `cleanest`, `safest`, `purest`, `verified clean`, placeholder text,
`(sample)` demo scaffolding, and unqualified diagnosis claims. "Not a diagnosis"
and "AI never diagnoses" pass — the rule looks at whether the claim is negated
or deferred to a vet, not at the keyword. A screenshot is a public claim about
the product, so it's held to the same standard as the in-app evidence copy.

## Before submission

- Check that controls, text, safe areas and navigation match the phone.
- Replace any inaccurate screen. Use only fictional records and exclude developer labels and private features.
- Capture the actual subscription screen for each plan separately for App Review. Keep personal details out of these images.
