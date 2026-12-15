# Data Viewer Plugin

A trusted Centfox **system plugin** (ADR-0024) that previews data files in the
activity panel file preview, via the **file preview slot**
(`ui.slot.file-preview`). It is deliberately dependency-free: every parser is
hand-rolled in `src/parsers.ts` and unit-tested in `src/parsers.test.ts`.

Registered extensions (priority 100, above the built-in text fallback so
`html`/`htm` open rendered instead of as source):

- `csv` / `tsv` — table preview (quoted fields, row/column caps with a
  truncation notice). Click rows to select (Shift-click for a range); when the
  host provides `host.sendToAgent`, selected rows are sent as `table-region`
  contexts (one per contiguous run, TSV text with the header row).
- `html` / `htm` — rendered in an `<iframe sandbox="">` via `srcDoc` (no
  scripts, forms, popups or same-origin access), with a source toggle.
  Relative subresources do not resolve inside `srcDoc`.
- `mermaid` / `mmd` — textual degradation (no mermaid library): diagram type,
  node list and edge list extracted from the source, plus a source toggle.
- `zip` / `jar` / `apk` / `epub` — entry listing parsed from the ZIP central
  directory only (incl. ZIP64 sizes); nothing is decompressed. Filterable.
- `ipynb` — Jupyter cells: markdown / code / raw source, execution count, and
  stream / result / error output text (image outputs shown as a placeholder).

The preview watches the file and re-reads on disk changes, restoring the
scroll position of the content container after each reload.

## System plugin

This lives under `packages/plugins/presets/`, so it ships with the app as a
system plugin (auto-enabled, permissions auto-granted, users cannot delete or
modify it) once it is listed in `packages/plugins/tenants.json` for the
relevant profile/tenant. It is built by `bun run build:presets` from
`apps/desktop`; no manual install needed.

Install dependencies from the monorepo root, then build/test from this
directory:

```bash
cd ../../../..
bun install
cd packages/plugins/presets/data-viewer
bun run build   # writes dist/ and release/data-viewer-<version>.centfoxpkg
bun run test    # vitest parser tests
bun run check   # tsc --noEmit
```
