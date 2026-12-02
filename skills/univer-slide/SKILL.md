---
name: univer-slide
description: Create, redesign, edit, lint, and review Univer Slide Units with SVG-authored pages and native charts. Use proactively for presentation, slide deck, or .pptx tasks.
---

# Univer Slide Units

Load `univer` first (skip if you already loaded `office-pptx`). `univer_execute` provides `univerAPI`, `api` (the same object), and `presentation` (the `FPresentation` selected by `unitId`). Do not redeclare them. A Slide Unit does not provide `workbook`; if it is undefined, verify the selected Unit type.

Facade page indexes are zero-based (`getSlideByIndex`, `getSlides()[i]`). Tool page numbers are one-based: `univer_compile_svg.page` and numeric `univer_lint.pages` use `1` for the first page. Prefer stable page IDs when carrying a page from inspection into Facade code.

## Route the task

- Create or redesign a page: author SVG and call `univer_compile_svg`. Do not hand-write Facade drawing calls for generated page content.
- Edit existing content: use `univer_execute` with live Facade handles.
- Insert or update native charts: reserve the rectangle in the page SVG, then use the direct `FSlide` chart methods.
- Verify every changed page: `univer_inspect`, then `univer_lint`, then `univer_screenshot` and inspect the returned PNG.
- Export only after verification: `univer_export` to `.pptx`.

## References

Read only the reference the task needs, from this skill's `references/` directory, using the available file-reading tool.

| Task | Read when needed |
| --- | --- |
| Editing existing text, fills, strokes, images, tables, or element order | [Text, shapes, and images](references/text-and-shapes.md) |
| Editable native charts on a page | [Native charts](references/charts.md) |
| Page transitions | [Transitions](references/transitions.md) |

## Presentation structure

A presentation contains ordered slides. A slide contains elements in bottom-to-top stacking order. Shapes, text boxes, images, groups, tables, and charts are elements. A text box is a shape. Imported decks may contain additional element kinds; query their Facade before editing. Master/layout pages and speaker notes are not edited by this Skill.

## Multi-page deck workflow

### 1. Write the page specification

Before drawing, write a workspace `spec.md` precise enough that page generation needs no fresh decisions about copy, palette, or structure. Fix deck-level constants once: `#RRGGBB` colors, font roles in points (`design px × 0.75`), font families, icon/illustration style, and page size.

For every page specify:

1. Exact layout, tier/card counts, and page dimensions.
2. Structure type such as process, hub-spoke, layers, circular stages, timeline, comparison, card grid, or hero.
3. One core message.
4. Verbatim final copy for every title, label, card, and annotation.
5. Required workspace image or SVG assets. Describe asset meaning here; select concrete resource handles while building the page.

Adjacent pages should not repeat the same structure. For reconstruction, transcribe reference text exactly.

### 2. Build each page in a closed loop

Finish page N before authoring page N+1.

1. Prepare this page's local assets and record paths in the spec. For bundled icons, logos, emoji, or illustrations, use `univer_resources` `find` followed by `export` into a workspace resource directory. Copy returned handles exactly, keep a consistent registry/style baseline, and reuse prior exports deliberately. Do not substitute Unicode glyphs or empty placeholders for required visuals.
2. Hand-author the complete `page-NN.svg` with inline styles and workspace-relative assets. Keep every page SVG through delivery.
3. Call `univer_compile_svg` with explicit `source`, target `file`, draft `worktreeId`, Slide `unitId`, one-based `page`, and default `mode: "replace"`.
4. Clear every compiler warning. Review every returned lint; retain one only when intentional and justified by evidence.
5. Call `univer_inspect` for the Slide Unit, then `univer_lint` for page N.
6. Fix the SVG and repeat replacement until the page is clean or every surviving lint has an explicit justification.

Never use `mode: "add"` to fix a page. Add overlays the corrected content while leaving the broken elements underneath. Rework by editing the source SVG and replacing the same page. Use `add` only for genuinely new elements on a finished page.

### 3. Review the deck

After every page passes its own loop, call `univer_screenshot` for every page and review the returned PNGs in batches of at most five pages. Pass the explicit Slide `pages` and a workspace `output` directory; use `contactSheet: true` only as an additional deck overview, never as the only per-page evidence. Check:

1. Elements clipped by or beyond the page.
2. Text overflowing cards or colored regions.
3. Text boxes overlapping unexpectedly.
4. Shapes hiding required information.
5. Low contrast or text placed over a complex image without backing.
6. Missing requested content.
7. Arrowheads disconnected, misdirected, or mismatched in color.
8. Cross-page consistency in palette, fonts, icon style, margins, and structure diversity.

Treat each defect as a pattern: search all page SVGs for the same mistake, fix sources, replace affected pages, rerun their inspect/lint loop, and re-screenshot the affected pages. Record an explicit PASS or FAIL with observed evidence for every checklist item; report anything that genuinely requires human redesign.

### 4. Deliver

Follow the `univer` ready/status workflow. Provide the `.univer` artifact and `.pptx` export only when requested. Do not merge unless the user explicitly asks.

## SVG is the generation path

For new pages or generated elements, author SVG and compile it. The compiler owns geometry, baseline conversion, text measurement, page selection, and common Facade workarounds. Native charts are the deliberate exception.

A new Slide Unit already contains one empty page. Compile page 1 into it. Do not call `appendSlide()` for the first page; use it only for page two and later. The default page is 960 × 540 with a top-left origin.

`univer_compile_svg` is declarative:

- Replacing an existing page clears and rebuilds it.
- Targeting `pageCount + 1` appends a page.
- A larger page number fails.
- Reapplying the same replacement is idempotent.
- `mode: "add"` overlays without clearing existing elements.

Use browser-valid SVG: shapes, paths, transforms, gradients, text, bitmaps, `<use>`, style sheets, CSS units, and color functions. `<image>` must declare width and height and may reference a local asset readable under the session file policy.

Break lines with `<tspan>` using scalar `x` and absolute `y` or non-zero `dy`. Do not use `dx`, per-glyph coordinate lists, or spaces for layout. Default SVG whitespace collapses consecutive and leading spaces. Use `xml:space="preserve"`, positioned text elements, or `&#160;` for deliberate fixed gaps.

Center badge/circle text with `dominant-baseline="middle"` and `text-anchor="middle"`. Draw arrowheads with `<marker orient="auto-start-reverse">`; do not hand-place triangle vertices. Gradient coordinates default to object bounding-box fractions, so a vertical gradient uses `x2="0" y2="1"`.

The Slide renderer cannot faithfully reproduce filters, translucent gradients, or radial gradients on non-square shapes. Mark only the affected subtree `data-univer-embed="image"` when bitmap embedding is acceptable; keep editable text and layout structure outside it. Compiler warnings mean content was degraded or dropped and must be handled before continuing.

External workspace SVGs may be referenced with `<image href="./path/icon.svg" ...>`. A self-authored graphic reused in one page may use `<defs><symbol>` and `<use>`. Do not copy truncated path data out of an asset merely to inline it.

## Layout lint discipline

`univer_lint` uses rendered glyph geometry for three conservative rules:

- text off the page;
- text escaping an opaque rectangular container;
- overlapping text glyph bands.

Treat every finding as real until its evidence proves the overlap intentional.

- Off-page text is clipped and must be fixed.
- Escaping a card usually needs shorter copy, explicit line breaks, or a wider/taller card.
- For text overlap, inspect both elements, colors, opacity, and intended stacking before deciding.
- Every finding must end as fixed or explicitly justified in the final report.

Structured inspection proves stored IDs, types, transforms, text, fill, stroke, and order. Lint proves only the three text-layout rules. Screenshot review proves the rendered frame actually inspected and is necessary for wrapping, centering, alignment, contrast, imagery, and overall composition. It does not prove transition playback or uninspected pages.

## Deck and pages through Facade

Select pages with `presentation.getSlideByIndex(0)`, `presentation.getSlideById(id)`, or `presentation.getSlides()`. Backgrounds support colors, images, gradients, and patterns through `slide.setBackground`. `deleteSlide`, `insertSlide`, and `moveSlide` return booleans; check them. Slides have no formulas or recalculation.

Read elements with `getElements()` or `getElementById(id)`; `getShapes()`, `getImages()`, and `getGroups()` narrow the type. Every element exposes `getId()`.

Create a normal shape with `slide.insertShape({ shapeType, transform?, shapeData? })`. It returns a live handle or `null`; check it and retain `getId()` immediately. Mutate the live handle. `getShapeData()` is detached, so modifying its object does not persist; use `setShapeData` or dedicated setters.

`slide.insertElement(element, index?)` restores a complete snapshot with explicit identity. Use it only when restoring imported snapshot IDs and references, not for ordinary authoring. Images use `newImage().…build()` followed by `insertImage`. Delete with `deleteElement(element)`, not an id. Check boolean/null mutation returns.

Always finish with complete structural readback, `univer_lint` for every changed page, rendered screenshots of every page, and the `univer` ready/status workflow.
