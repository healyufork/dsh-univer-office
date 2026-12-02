---
name: office
description: Route Office document, spreadsheet, and presentation work to Univer and the structured univer_* tools. Load to choose the matching Univer workflow.
---

# Office task routing

This deployment handles Office content through Univer. Load the matching Unit workflow directly — each one already covers the shared Univer prerequisites, so one skill call is enough:

- Word (`.docx`): `office-docx`.
- Excel (`.xlsx`, `.csv`, `.tsv`): `office-xlsx`.
- PowerPoint (`.pptx`): `office-pptx`.

Do not use python-docx, openpyxl, python-pptx, `load_workspace_dependencies`, ZIP or XML manipulation, or another writer for Office content.

Import an existing Office file into a `.univer` draft worktree with `univer_import`, author and verify the Unit there, and export with `univer_export` when the user expects an Office file. Use `univer_screenshot` for visual inspection and `univer_print_pdf` for PDF output of Univer content. `office-render`, `office-recalculate`, and `office-export-pdf` remain available only for LibreOffice Kit operations on Office files that do not pass through Univer.
