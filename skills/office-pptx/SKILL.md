---
name: office-pptx
description: Create, read, edit, and validate PowerPoint presentations (.pptx) through Univer Slide Units and the structured univer_* tools.
---

# PowerPoint presentations

This deployment handles PowerPoint presentations through Univer. Do not use python-pptx, `load_workspace_dependencies`, ZIP or XML manipulation, or another writer for `.pptx` content.

## Start here

The shared Univer contract — draft worktrees, worktree states, and failure codes — lives in the `univer` skill; read it when any step below is unclear.

1. `univer_new` for a new `.univer` file, or `univer_status` on an existing one.
2. `univer_worktree` with `action: "create"`, or `reopen` a `ready` worktree.
3. `univer_import` the existing `.pptx`, or `univer_unit` with `kind: "slide"` for a new presentation.
4. Author with `univer_compile_svg` for page content and `univer_execute` for edits, where `presentation` is the selected `FPresentation`; do not redeclare it.
5. Read back with `univer_inspect`, then `univer_lint` for every changed page.
6. `univer_screenshot` every page and inspect each PNG.
7. `univer_export` to `.pptx` only after verification succeeds; finish with `univer_worktree` `ready`.

## Slide-specific rules

Load `univer-slide` before authoring: it owns the SVG generation path, page indexing, lint rules, and deck review loop. Never hand-write Facade drawing calls for generated page content, and never fix a page with `mode: "add"`.
