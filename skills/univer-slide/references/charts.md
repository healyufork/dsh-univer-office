# Slide native charts

Read this when a Slide page needs an editable native chart. Reserve the chart rectangle in the page SVG first, then insert the chart after the final full-page SVG replacement, because replacement clears every page element.

Create detached chart information directly from the slide, call `.build()`, then await `slide.insertChart(info)` to obtain a live `FSlideChart`:

```js
const slide = presentation.getSlideByIndex(0);
const info = slide
  .newChart(univerAPI.Enum.ChartTypeString.Donut)
  .setTitle({ text: "Design Elements" })
  .setSource([
    ["Design element", "Share"],
    ["Color", 30],
    ["Composition", 22],
  ])
  .setCategoryField(0)
  .setValueFields([1])
  .setDoughnutHole(0.46)
  .setLegend(true)
  .setAbsolutePosition(390, 160)
  .setSize(260, 220)
  .build();
const inserted = await slide.insertChart(info);
return { chartId: inserted.getId(), info: inserted.getInfo(), resource: inserted.getChartData() };
```

`slide.getCharts()` and `slide.getChart(id)` return live charts. Await `chart.setDataSource(values)` for data changes. Common setters update the live chart; for a complete replacement, use `chart.toBuilder().build()` and `await chart.update(info)`. Remove it with `await chart.remove()` and check the boolean.

Verify in a fresh execution:

```js
return slide.getCharts().map((item) => ({
  id: item.getId(),
  type: item.getType(),
  info: item.getInfo(),
  resource: item.getChartData(),
}));
```

A chart whose data comes from another Unit's range is a cross-Unit reference, not a pasted snapshot; read `references/embed.md` in the `univer` skill.
