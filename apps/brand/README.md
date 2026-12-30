# KindFi Brand Studio

**[Browse the logo library](assets/README.md)** or [view the logo sheet](assets/logo-guide.png). The logo files, avatars, banners, icons, webfonts and palette in `assets/` are ready to use without a build.

A local workspace for preparing a month of social posts, sharing assets with organizers and reporting what happened. Open **Post planner**, set the date of the first post, and select a draft to edit. The interface is in English. ES and EN switch the campaign copy, profile copy, image descriptions and calendar.

## Run from the monorepo root

Use the repo's pinned Bun 1.3.14. If dependencies are missing, install them with `bun install --frozen-lockfile`. No environment file, social account, database or Next.js server is needed.

| Bun | Task | Result |
| --- | --- | --- |
| `bun run brand` | `task brand:dev` | Open [the studio](http://127.0.0.1:4174) locally. Reload after source edits. Set `BRAND_PORT` to use another port. |
| `bun run brand:assets` | `task brand:assets` | Refresh the permanent files in `apps/brand/assets/` after a design change. |
| `bun run brand:test` | `task brand:test` | Typecheck, render the drafts and test the planner, identity and offline package. |
| `bun run brand:build` | `task brand:build` | Write the offline studio, images, CSVs and templates under `apps/brand/dist/`. |

Open `dist/index.html` directly in a browser to run offline. In **Brand assets**, choose a layout to download any color as SVG or PNG. With the system `zip` utility the build creates `dist/KindFi-Assets.zip` for identity files alone and `dist/KindFi-Brand-Kit.zip` for the complete studio, including campaign drafts.

The [horizontal gradient master](assets/logos/horizontal/kindfi-horizontal-gradient.svg) mirrors the public website SVG. The [logo generator](src/logos.ts) derives the other versions from those paths. Keep the master and [asset guide](assets/README.md) under version control alongside the exported assets. Update both masters together, then run `bun run brand:assets`, `bun run brand:test` and `bun run brand:build`. The normal build writes only to `dist/`.

Every post and caption is a **draft**. The build has no access to live balances. The studio doesn't publish, schedule posts remotely or send messages. The [quick start](templates/START.md) walks through the first week.

## What lives here

| Source | How to use it |
| --- | --- |
| [Visual identity](templates/identity.md) and [SVG assets](assets/) | Wordmark, symbol, color and voice. The website's monochrome paths, palette and public font files are the reference. |
| [Post plan](src/content.ts) | Three posts a week for four weeks, with unique IDs, both languages, source links, suggested channels and review notes. |
| [Carousel and sponsor pitch](src/series.ts) | Ordered four-frame sequences. Use the square set for carousels and the landscape set for partner conversations. |
| [Design tokens](src/brand.ts) and [renderer](src/render.ts) | Illustrations, formats, profile assets and typography, shared between the editor and batch exporter. |
| [Foundation brief](templates/foundation.md) · [Sponsorship](templates/sponsor.md) | Collect publishable details, prepare a partner conversation and agree on reporting. |
| [Publishing](templates/publishing.md) · [Impact report](templates/impact-report.md) | Founder and channel copy, a short video script, weekly review and reporting. |

### Editing and handoff

- Select **Create** to change the message, theme, illustration, caption and direct link. Use **Design** to switch from football to a meal, heart or sprout. Text that cannot fit must be shortened before exporting that format.
- ES and EN are separate drafts. Browser storage holds edits and statuses for each post ID and language. A change resets that version to Draft. **Reset draft** restores its repository version. The first post date is shared between languages.
- Give each reviewer the PNG and CSV from the same revision. Export the CSV once per language for planning. Add results to a separate working copy. Browser edits are local to that origin or file, may be unavailable for local files or private browsing, and do not update Git. The CSV is a handoff file, not a restore format.
- To preserve edits for everyone, update the corresponding entry in [content.ts](src/content.ts). Maintain stable IDs for the same post. Use fresh IDs for a new cycle to avoid reusing earlier local edits. Update the source and both languages together. The build reads repository defaults. Keep `dist/`, approvals, unpublished partner details, donor identities and private documents out of Git.
- Use [the launch brief](templates/foundation.md) to confirm the current request and permission. Hold back sensitive drafts, including Ailani’s, until approved. Share only the selected files with a partner. Header graphics are design presets. Check the final crop in the target app.

### A reusable prompt for Codex

> Prepare week one in apps/brand from the approved campaign brief below. Use local Spanish and English. Keep one ask per post. Cite the direct project link, distinguish goals from releases, and flag missing evidence in the review notes. Keep the existing illustration and typography. Update source drafts and run the brand tests and build. Return the local previews for review without posting anything.

KindFi's [trademark notice](../../NOTICE) applies to the logo and name. Preserve the [license](../../LICENSE), notice and both font licenses with redistributed packages.
