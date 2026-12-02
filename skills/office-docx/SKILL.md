---
name: office-docx
description: Create, read, edit, and validate Word documents (.docx) through Univer Doc Units and the structured univer_* tools.
---

# Word documents

This deployment handles Word documents through Univer. Do not use python-docx, `load_workspace_dependencies`, ZIP or XML manipulation, or another writer for `.docx` content.

## Start here

The shared Univer contract — draft worktrees, worktree states, and failure codes — lives in the `univer` skill; read it when any step below is unclear.

1. `univer_new` for a new `.univer` file, or `univer_status` on an existing one.
2. `univer_worktree` with `action: "create"`, or `reopen` a `ready` worktree.
3. `univer_import` the existing `.docx`, or `univer_unit` with `kind: "doc"` for a new document.
4. Author with `univer_execute`, where `doc` is the selected `FDocument`; do not redeclare it.
5. Read back with `univer_inspect` and a fresh read-only `univer_execute`.
6. `univer_screenshot`, then inspect every returned PNG for wrapping, pagination, and layout.
7. `univer_export` to `.docx` only after readback succeeds; finish with `univer_worktree` `ready`.

## Doc-specific rules

Load `univer-doc` before writing Facade code: it owns page setup, text styles, section breaks, tables, images, and charts. Never simulate pagination with spacer paragraphs, and never claim a layout result that no inspected screenshot shows.
