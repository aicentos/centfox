# Data Viewer Plugin

A trusted Centfox **system plugin** (ADR-0024) that previews data files in the
activity panel file preview, via the **file preview slot**
(`ui.slot.file-preview`). Parsers are hand-rolled in `src/parsers.ts` and
unit-tested in `src/parsers.test.ts`; the only runtime dependencies are
`mermaid`, `react-markdown` and `remark-gfm`, each dynamically imported in
its own chunk so they load only when a diagram/markdown file is shown. The
entry itself is a `loadComponent` stub.

Registered extensions (priority 100, above the built-in text fallback so
`html`/`htm` open rendered instead of as source):

- `csv` / `tsv` — table preview (quoted fields, row/column caps with a
  truncation notice). Click rows to select (Shift-click for a range, multiple
  non-contiguous segments allowed); when the host provides
  `host.sendToAgent`, all segments are merged into ONE `table-region` send
  (bounding-box range + TSV text with per-segment row markers and a unique
  selection id) so segments cannot overwrite each other in the host's single
  pending context. Drag-selected cell text can be sent as a `selection`.
- `html` / `htm` — rendered in an `<iframe sandbox="">` via `srcDoc` (no
  scripts, forms, popups or same-origin access) with an injected CSP that
  also blocks external subresources, plus a source toggle (source text
  selection can be sent to the Agent with its line/column range).
- `md` / `markdown` — rendered markdown (GFM tables/task lists, mermaid
  fences rendered as diagrams, raw HTML not rendered, remote images not
  fetched), with a source toggle and text-selection sending.
- `mermaid` / `mmd` — real rendering via the `mermaid` library
  (dynamically imported, `securityLevel: "strict"`, host dark/light theme),
  degrading to the node/edge text summary plus source on failure.
- `zip` / `jar` / `apk` — directory-tree listing parsed from the ZIP central
  directory (incl. ZIP64), with search that prunes the tree to matches and
  their ancestors.
- `epub` — container.xml → OPF manifest/spine; chapters extracted on demand
  (stored/deflate via `DecompressionStream`, size-capped) and read as text in
  spine order with a chapter list.
- `ipynb` — Jupyter cells: rendered markdown, code / raw source, execution
  count, and stream (stderr highlighted) / result / error / image / HTML
  (sandboxed iframe) / markdown outputs.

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
