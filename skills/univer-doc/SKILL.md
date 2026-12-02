---
name: univer-doc
description: Read, create, edit, paginate, and review Univer Doc Units. Load for paragraphs, rich text, lists, tables, headers, page layout, and .docx tasks.
---

# Univer Doc Units

Load `univer` first (skip if you already loaded `office-docx`). `univer_execute` provides `univerAPI`, `api` (the same object), and `doc` (the `FDocument` selected by `unitId`). Do not redeclare them. A Doc Unit does not provide `workbook` or `presentation`; if one appears undefined, verify the selected Unit type.

Select paragraphs with `doc.getParagraphs()` and `doc.getParagraph(paragraphId)`. Resolve exact signatures and enums with `univer_api`; do not guess or use Doc model internals.

## Model essentials

- A new Doc starts with one empty paragraph. Usually update it with `setText` or append with `doc.appendParagraph(text)`.
- Paragraph editing methods live on `doc`: `appendParagraph`, `insertParagraph`, `insertText`, and `deleteRange`.
- Paragraph IDs are stable across multi-step edits; indexes drift as content changes.
- `FDocumentParagraph` supports `getText`, `setText`, `appendText`, `setStyle`, and `getRange`.
- Lists and task helpers include `isListItem`, `isTask`, and `setTaskChecked`.
- Colors must use `#RRGGBB`. Docs do not support formulas or recalculation.

## References

Read only the reference the task needs, from this skill's `references/` directory, using the available file-reading tool.

| Task | Read when needed |
| --- | --- |
| Native images, layout or data tables, editable charts | [Images, tables, and charts](references/images-tables-charts.md) |

## Data stream

The body is one `dataStream` string. Paragraphs are separated by `\r`, and the document ends with `\r\n`. `body.paragraphs[i].startIndex` identifies the terminating `\r`; offsets passed to `insertText`, `deleteRange`, and text-style operations address this stream. Preserve paragraph terminators.

## Paragraph and text styles

Pass paragraph properties and `textStyle` together to `paragraph.setStyle` when the entire paragraph shares one style. Query `IParagraphStyle` rather than guessing enum values.

```js
const paragraph = doc.appendParagraph("Section Title");
const changed = paragraph.setStyle({
  namedStyleType: api.Enum.NamedStyleType?.HEADING_1 ?? "HEADING_1",
  textStyle: { bl: api.Enum.BooleanNumber.TRUE },
});
if (!changed) throw new Error("paragraph style update failed");
```

Important paragraph fields include `horizontalAlign`, `namedStyleType`, `headingId`, `indentStart`, and `indentFirstLine`. Text style uses compact fields such as `bl`, `it`, `cl: { rgb }`, and `bg: { rgb }`. Later style writes can replace earlier fields, so merge base font family, size, spacing, and color with local overlays deliberately.

## Document flavor and pagination

Check `doc.getDocumentFlavor()` or `doc.isTraditional()` before page-specific work. A new Doc is Modern and pageless. Traditional section/page APIs reject Modern Docs; do not simulate pages with large spacers.

`univer_import` imports `.docx` as Traditional by default so page size, orientation, margins, and headers/footers survive export. Pass `docType: "modern"` only when the user asks for a pageless document or the source has no page layout worth keeping: modern rewrites page geometry to a fixed layout and the source page setup cannot be recovered.

For a Traditional Doc, insert a hard page boundary with one atomic section command:

```js
if (!doc.isTraditional()) throw new Error("Traditional Doc required for physical pagination");
const chapter = doc.findParagraphByText("Chapter 2");
if (!chapter) throw new Error("chapter heading missing");
const section = doc.insertSectionBreak(chapter.getInfo().startOffset, {
  nextSectionType: api.Enum.SectionType.NEXT_PAGE,
});
if (!section) throw new Error("section break insert failed");
```

Use `section.getEffectivePageSetup()` for resolved geometry. `keepNext`, `keepLines`, and `widowControl` improve natural pagination but do not create hard breaks.

## Inspect and verify

After each mutation:

1. Call `univer_inspect` for the document overview and relevant paragraph or range.
2. Use a fresh read-only `univer_execute` to confirm full paragraph text and order, stable IDs, styles, lists and tasks, table dimensions, image identities, chart descriptions, document flavor, section breaks, headers, footers, and page setup required by the task.
3. Call `univer_screenshot` with the Doc `unitId`, selected worktree or trunk, and an explicit workspace `output` directory. Inspect every returned page PNG for wrapping, physical pagination, image placement, and layout failures. Logical inspection alone cannot prove these facts.
4. If `.docx` delivery is requested, call `univer_export` only after structural readback succeeds.
5. Follow the `univer` ready/status handoff workflow.

`compile-typst` is not available in this plugin. Do not reproduce it with unrelated converters.
