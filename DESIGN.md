# Converter interface

The primary task is converting a business statement PDF and checking the results before export. The title leads into the conversion steps, terms and file picker. The appearance selector sits above the converter and uses a native select for keyboard and touch input.

## Appearance

System follows the device preference. Light and Dark are explicit choices. The selector saves only the chosen mode in browser storage when available.

The shared palette in [docs/index.html](docs/index.html) covers page and table surfaces, text, controls, keyboard focus, and balance and disclaimer states. The same palette styles the public page and the sandboxed converter. Balance status is written out alongside its color.

## Acceptance

Check the upload, balance checks, preview, export and reset in both colors. Verify System follows changes to the device preference, explicit choices persist on reload, and the selector and consent flow work with a keyboard. Check the heading, controls and preview on narrow and desktop viewports.
