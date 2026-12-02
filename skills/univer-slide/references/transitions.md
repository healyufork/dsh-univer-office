# Slide transitions

Read this when the task asks for page transitions. A transition belongs to the destination slide. Query transition APIs before use and verify only through `getTransition()`; inspection and lint do not prove playback.

```js
const slide = presentation.getSlideByIndex(2);
slide.setTransition({
  type: univerAPI.Enum.SlideTransitionTypeEnum.Push,
  duration: 1000,
  direction: univerAPI.Enum.SlideTransitionDirectionEnum.Right,
});
return slide.getTransition();
```

Direction applies only to directional transition types and can otherwise be dropped. Auto-advance and sound fields are stored but not played; do not claim support.
