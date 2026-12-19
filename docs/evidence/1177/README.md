# Pitch Markdown loading evidence

Measured on 2026-12-19 against upstream `develop` at `0eec92e6`, with Next.js 16.0.10, React 19.2.1 and Chrome. Screenshots show a production fixture of the real component with sample analysis, not a live signed-in project.

## Route inspection and measurement boundary

`app/(routes)/projects/[slug]/manage/pitch/page.tsx` now redirects to `/projects/[slug]/manage/content?step=story-primary`. `ProjectPitchWrapper` is the sole caller of `PitchAIAnalysis`, but no active route mounts that wrapper. The baseline route manifest and emitted chunks consequently contain no `PitchAIAnalysis`. **No live-route byte reduction is claimed.** This change defers the dependency when the requested component is mounted.

The full app compiled before and after but page-data collection failed without configured Supabase service credentials (`supabaseKey is required`). For a controlled runtime comparison, a temporary Next production app rendered the original and updated components with identical state buttons, sample text, CSS, and a second route opening an already-populated result. Each version was built and served with `next build` / `next start`; Chrome used a fresh context with cache disabled.

## Browser network measurements

These are JavaScript response body bytes, excluding HTML, CSS, headers and unrelated network traffic. Decoded bytes measure uncompressed JavaScript; encoded bytes measure compressed response bodies. Both totals include the fixture's shared runtime/dependencies. `network-bytes.json` retains each resource's size and chunk name.

| Cold first open, before any result | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| Decoded JS bytes | 1,492,325 | 1,350,729 | 141,596 |
| Encoded JS bytes | 391,560 | 350,313 | 41,247 |

Before: Markdown was already in the initial payload; showing a result fetched no additional JS.

After: idle, loading and error states fetched no renderer. The first result requested `548c87b82e8a8447.js`: **141,740 decoded / 42,476 encoded bytes**. Blocking that request displayed “Loading analysis…” inside the existing 420px result area. Error and preparation states remained usable while it was blocked. Releasing it rendered the GFM result. Total decoded bytes after a result were 1,492,469; the optimization defers work, rather than removing the renderer.

Browser checks also verified:

- Same Markdown DOM before and after (ignoring empty `style` attributes from React visibility handling): headings, emphasis, task lists, tables, strikethrough and autolinks.
- Streaming updates, dismiss/reset, and a pre-populated result on first open.
- No JavaScript page errors in either fixture run.
- Desktop (1100 × 850) and mobile (390 × 844) rendering.

## Validation

```bash
# From apps/web, with repository-pinned Bun 1.3.14
bun test ./test/foundation-campaigns-page.test.tsx \
  ./test/pitch-analysis-markdown.test.tsx
```

All 8 tests pass. The campaign route test executes the real page and metadata helper against a traced viewer-client stub: exactly one `foundations` query selecting `id, name, founder_id`, with no detail enrichment. It checks ID/slug forwarding, missing records, database errors, and the real manage-layout permission helper for founder/editor/unauthorized/anonymous cases. Production Supabase cookie/RLS behavior is preserved by retaining `createSupabaseServerClient`; no live database was queried.

Biome passes on all changed TypeScript files. Standalone `tsc --noEmit` reports the same 99 diagnostics on clean upstream and this branch (absolute worktree paths normalized), with no added diagnostics. Full-app builds remain blocked during page-data collection by absent service credentials; both isolated production fixtures build successfully. Pollar spend tests remain pending operator access and the deployment gates documented in its README; no dashboard configuration was changed.

Screenshots: [desktop](analysis-desktop.png), [mobile](analysis-mobile.png), [delayed renderer](renderer-loading.png).
