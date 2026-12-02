---
name: office-xlsx
description: Read, create, edit, and validate Excel workbooks, data, and formulas (.xlsx) through Univer Sheet Units and the structured univer_* tools.
---

# Excel workbooks

This deployment handles Excel workbooks through Univer. Do not use openpyxl, `load_workspace_dependencies`, ZIP or XML manipulation, or another writer for `.xlsx`, `.csv`, or `.tsv` content.

## Start here

The shared Univer contract — draft worktrees, worktree states, and failure codes — lives in the `univer` skill; read it when any step below is unclear.

1. `univer_new` for a new `.univer` file, or `univer_status` on an existing one.
2. `univer_worktree` with `action: "create"`, or `reopen` a `ready` worktree.
3. `univer_import` the existing workbook or delimited file, or `univer_unit` with `kind: "sheet"` for a new workbook.
4. Author with `univer_execute`, where `workbook` is the selected `FWorkbook`; do not redeclare it.
5. Read back with `univer_inspect` and a fresh read-only `univer_execute`.
6. `univer_screenshot` with a narrow `range` when formatting, charts, or layout matter.
7. `univer_export` to `.xlsx`, `.csv`, or `.tsv` only after readback succeeds; finish with `univer_worktree` `ready`.

## Sheet-specific rules

Load `univer-sheet` before writing Facade code: it owns the cell model, formula recalculation, number formats, rich text, and tables. Recalculate formulas and read the calculated values back before reporting or exporting them. Imported csv or tsv data needs a per-column type check before any computation.
