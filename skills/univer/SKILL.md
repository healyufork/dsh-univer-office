---
name: univer
description: Create, inspect, edit, import, export, and review multi-Unit .univer files through DSH tools. Load before the matching Sheet, Doc, Slide, Base, or Board skill.
---

# Univer files

Loading this skill discloses the `univer_*` tools from the next step on; they are not declared before that.

Use the structured `univer_*` tools whenever the task creates, reads, changes, converts, or reviews office content. Do not wait for the user to name a tool. Do not invoke a global `univer` CLI, edit `.univer` storage directly, or substitute openpyxl, python-pptx, python-docx, ZIP manipulation, or another writer.

## Start immediately

- Existing `.univer`: call `univer_status` before selecting a Unit or worktree.
- New `.univer`: call `univer_new`, then `univer_worktree` with `action: "create"`.
- Office source (`.xlsx`, `.csv`, `.tsv`, `.docx`, `.pptx`): create the target `.univer` and draft worktree, then call `univer_import`.
- Before authoring content, load the matching Unit skill: `univer-sheet`, `univer-doc`, `univer-slide`, `univer-base`, or `univer-board`.

## Mental model

- A `.univer` file is the authoritative multi-Unit container. Each Sheet, Doc, Slide, Base, or Board is a top-level Unit with a stable `unitId`.
- Sheet names, pages, paragraphs, tables, ranges, shapes, fields, records, and views live inside a Unit; none substitutes for `unitId`.
- `trunk` is the reviewed main line. A worktree is an isolated scope for agent changes. There is no implicit current worktree.
- Every content write requires the complete address: `file`, draft `worktreeId`, and `unitId`.
- `univer_execute` persists only when Facade mutations occurred. A read-only execution produces no revision.
- `ready` rejects writes until `reopen`. `merged` and `discarded` are terminal; never reuse them.
- Every tool path parameter accepts a workspace-relative or absolute local path; relative paths start at the session cwd.
- Tool success is not correctness evidence. Read the changed model back and verify task-specific assertions.

## Required workflow

1. Call `univer_status` to discover Unit IDs and worktree states.
2. Create or select one draft worktree. Continue an existing worktree only after confirming its state.
3. Create a Unit with `univer_unit`, or import one with `univer_import`.
4. Load the matching Unit skill before writing Facade code.
5. Resolve unfamiliar Facade usage with `univer_api`; never guess a signature, parameter type, or enum.
6. Mutate through `univer_execute`, or through `univer_compile_svg` for generated Slide page content.
7. Read the changed scope with `univer_inspect`; use a fresh read-only `univer_execute` when inspection omits a required field.
8. For every changed Slide page, call `univer_lint` and resolve or explicitly justify each finding.
9. For visually relevant changes, call `univer_screenshot` with an explicit workspace output directory and the narrowest useful target, then inspect every returned image.
10. Export with `univer_export` or print with `univer_print_pdf` only when requested and only from the verified scope.
11. Mark the worktree `ready` and confirm it with `univer_status`.

`univer_screenshot` returns model-visible PNG evidence and writes the same PNGs under its explicit `output` directory. It requires an image-capable model route. Screenshots complement rather than replace structural readback and Slide lint. Claim visual verification only for images actually inspected in the current result.

Merge or discard only when the user explicitly requests that outcome; both change review state and are not routine completion steps.

## References

Read only the reference the task needs, from this skill's `references/` directory, using the available file-reading tool.

| Task | Read when needed |
| --- | --- |
| Embed one Unit inside another, or bind a Chart to another Unit's range | [Embed](references/embed.md) |
| Sheet or Base data feeding a formula in another Unit | [Cross-Unit formulas](references/cross-unit-formula.md) |

## Facade API lookup and execution

- No relevant label is known: `find` with API-name keywords or identifier fragments.
- A class is known: use `show` on the class to inspect its APIs.
- A type or exact `Class.member` label is known: `show` on that label for signatures, documentation, and examples.

`find` is case-insensitive. Each query is searched independently and returns its own matches; queries are not combined as AND, and `find` does not interpret intent.

`univer_execute` injects `univerAPI`, `api` (the same object), and one Unit-specific handle. Do not redeclare them:

- Sheet: `workbook`
- Doc: `doc`
- Slide: `presentation`
- Base: `base`
- Board: `board`

Use `code` only for a small snippet; for multi-line or reusable logic, write a workspace JavaScript body file and pass it as `codeFile`. Provide exactly one of the two.

Execution is Node ESM: `require` is unavailable, while dynamic `import()` and `Buffer` are available. For a local workspace image, generate its data URI inside the execution instead of putting Base64 in the conversation:

```js
const { readFile } = await import("node:fs/promises");
const bytes = await readFile("/absolute/session/workspace/image.png");
const imageDataUri = `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
```

Read only task assets inside the session workspace and never return the data URI. Check boolean/null returns and retain stable IDs needed by later operations.

## SVG resources

When a Unit needs icons, logos, emoji, or illustrations, use the bundled library instead of inventing placeholders:

1. Call `univer_resources` with `action: "registries"` when registry choice matters.
2. Call it with `action: "find"` and one or more semantic `queries`; retain the exact returned handles.
3. Call it with `action: "export"`, those `handles`, and an explicit workspace `output` directory.
4. Reference the exported SVG files from Slide SVG, or read one handle with `action: "read"` when inline SVG text is required.

Only `colorEditable: true` resources may follow an authored color. Fixed logos, color emoji, and illustrations keep their intrinsic colors. Reuse the exported file; do not copy partial path data from it.

## Import and export

- Import a local source directly from its original path, including outside the workspace when the DSH session policy allows it; relative paths start at the session cwd. Import writes the destination draft, while export, PDF, screenshot, and resource export require writable destinations. In read-only mode use status, inspect, or lint. Opening a legacy `.univer` can upgrade the original file in place. Hosts without sandbox policy restrict all local paths to the workspace.
- Export Sheet or Base to `.xlsx`, `.csv`, or `.tsv`; Doc to `.docx`; Slide to `.pptx`. For CSV/TSV, omit the selector when the Unit has a single worksheet or table; otherwise inspect it and pass the intended `worksheetId` or `tableId`, one output file per table.
- Board export is unsupported. Export uses an explicit Unit and an explicit trunk or worktree scope; recalculate formulas and finish readback first.

## Rework and failure recovery

Continue in the same worktree only for changes to the same task, and only after `univer_status` confirms it is still `ready` or `draft`: `reopen` a `ready` worktree, then repeat the changes, readback, and Unit-specific verification before marking it `ready` again. Never reopen or reuse a merged or discarded worktree; create a new one instead.

Tool failures use `Error [CODE]: message`. Route recovery by the code, not free text. For `GATEWAY_UNAVAILABLE` or `GATEWAY_REQUEST_TIMEOUT`, retry one `univer_status` read and inspect content after a write timeout. For `FILE_PERMISSION_DENIED` or `SESSION_SCOPE_DENIED`, choose a permitted path instead of retrying the same one. For worktree or Unit state errors, refresh with `univer_status`.
