# Slide text, shapes, and images

Read this when a page needs manual Facade authoring beyond `univer_compile_svg`: editing existing text, adjusting fills and strokes, inserting images, or reordering elements.

## Text

Font size is in points while positions and boxes use pixels. Convert design pixels with `fontSize = px × 0.75`.

Do not rely on text-box defaults. Explicitly set wrapping, auto-fit, and padding. For measured single-line text:

```js
shape.getText().setText("...").setTextBoxOptions({
  textWrap: univerAPI.Enum.ShapeTextWrapType.None,
  autoFitType: univerAPI.Enum.ShapeTextAutoFitType.NoAutoFit,
  padding: { left: 0, top: 0, right: 0, bottom: 0 },
});
```

For wrapped text, use `Square`, explicit padding, and enough height. A starting estimate is `lines × fontSizePx × 1.4`. `univer_compile_svg` emits the measured single-line contract automatically.

Use the rich-text builder for multiple styles or lines. Break lines with `.paragraph()` and never put `\n` inside `.span()`. Repeat line-height settings for every paragraph. `univerAPI.newRichText()` takes no argument.

### Read and edit existing text

Styled text is a flat stream plus `[st, ed)` text runs. Each paragraph ends in `\r`, which must never be deleted.

Copy rich text immediately, including for reads:

```js
shape.getText().getRichText()?.copy()?.toPlainText();
```

Without `copy()`, `getTextRuns()` can silently return an empty array. Edit the copy and persist it with `setRichText`:

```js
const rt = shape.getText().getRichText().copy();
for (const paragraph of rt.getParagraphs()) {
  for (const run of paragraph.getTextRuns()) {
    if (run.getText() === "48%") run.setText("52%");
  }
}
shape.getText().setRichText(rt);
```

`run.setText()` keeps style and shifts later runs. Emptying a run invalidates its handle. After any insert/delete, reacquire run handles. Insert unstyled text first and then apply style; always pass both offsets to deletion. Prove each write with a fresh read-only execution.

## Shapes, fill, and stroke

Query `ShapeTypeEnum`, `ShapeFillEnum`, and `ShapeLineTypeEnum`. Geometry belongs in `transform`; visual data belongs in `shapeData`. For every manual element, set fill, stroke, and text color explicitly.

- Fill with `setSolidFill`, `setGradientFill`, `setImageFill`, or `setNoneFill`.
- For visible strokes, set color and width explicitly.
- For no stroke, call `setStrokeLineType(api.Enum.ShapeLineTypeEnum.NoLine)`; width zero does not disable a line.
- Use `#RRGGBB` or `rgba(...)`; color names and `hsl()` are unsupported.

Connectors use `bindStart` / `bindEnd` with stable target shape IDs. Arbitrary paths require `setCustomGeometry` with `dataArray`; prefer SVG compilation for complex geometry.

## Images

Use bitmap images for photos, logos, QR codes, complex illustrations, and 3D icons instead of Unicode or assemblies of primitives. In SVG, reference a local workspace asset:

```svg
<image x="0" y="0" width="240" height="160" href="./materials/photo.png"/>
```

The compiler validates PNG, JPEG, GIF, WebP, and SVG files. Facade insertion supports Base64 and URL sources, but local Base64 is more reproducible. Crop values are displayed-element pixel distances, not source pixels or percentages. Never place a full-page reference screenshot behind editable elements.

## Editing existing pages

For a dense page, track logical block element IDs. To rebuild one block, delete all its old elements before applying an SVG containing only the new block with `mode: "add"`. If identity or coverage is uncertain, redraw the entire page and replace it. Always inspect and lint the full page after block edits.

## Stacking order

There is no `zIndex`; element order is bottom to top. SVG document order is preserved. A normal insertion lands on top. Use element reorder methods when available or the complete `slide.command.reorder-elements` command after confirming its exact API.

The reorder command requires the complete order. A partial list moves listed elements to the bottom. A wrong ID may return success as a silent no-op, so always read `getElements().map((item) => item.getId())` back.

## Tables

A native table is one editable element, unlike an SVG grid of loose shapes. Build with `slide.newTable()`, configure values, rows/columns, dimensions, position, size, then `slide.insertTable(builder.build())`. Cells are zero-based and expose rich text.

Table style requires both a valid style ID and matching role options such as `{ firstRow: true, bandRow: true }`. `setStyleId` does not validate; a typo silently loses styling. Verify with `table.describe()` and relevant cells.

## Capability limits

- Element animation, speaker notes, and master/layout-page editing are unsupported.
- Non-image elements do not support arbitrary clipping, masks, blur, or glow.
- Letter spacing is stored but not rendered.
