# Centfox Icon

`centfox-icon.png` is the Centfox Desktop factory icon, scaled from 512 px to
256 px:

`apps/desktop/build/icon.png`

Source: https://github.com/aicentos/centfox

The icon is embedded in the compiled Agent descriptor (`src/centfox-icon.ts`)
and in `package.json` under `magpie.icon`, so Magpie can display it without
network access. Regenerate both from the same source file when the factory
icon changes, and keep them byte-identical to this PNG.
