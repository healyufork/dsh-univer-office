import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import {
  BUNDLED_SKILL_RANK,
  type SkillCandidate,
  type SkillDefinition,
  type SkillProvider
} from '@deepseek-ai/dsh-skill'

const PROVIDER_NAME = 'univer'
const INVOCATION = { modelInvocable: true, userInvocable: true } as const
const DEFINITIONS = [
  {
    name: 'univer',
    description:
      'Create, inspect, edit, import, export, and review multi-Unit .univer files through DSH tools. Load before the matching Sheet, Doc, Slide, Base, or Board skill.'
  },
  {
    name: 'univer-sheet',
    description:
      'Read, write, format, calculate, and verify Univer Sheet Units. Load for cell values, formulas, ranges, tables, charts, images, formatting, filters, pivots, and xlsx/csv/tsv tasks.'
  },
  {
    name: 'univer-doc',
    description:
      'Read, create, edit, paginate, and review Univer Doc Units. Load for paragraphs, rich text, lists, tables, headers, page layout, and .docx tasks.'
  },
  {
    name: 'univer-slide',
    description:
      'Create, redesign, edit, lint, and review Univer Slide Units with SVG-authored pages and native charts. Use proactively for presentation, slide deck, or .pptx tasks.'
  },
  {
    name: 'univer-base',
    description:
      'Create, edit, calculate, and review Univer Base database Units. Load for Base tables, fields, records, views, formula fields, structured references, and Base import/export.'
  },
  {
    name: 'univer-board',
    description:
      'Create, edit, chart, and review Univer Board canvas Units. Load for shapes, text, connectors, images, native charts, diagrams, and canvas layout tasks.'
  },
  {
    name: 'office',
    description:
      'Route Office document, spreadsheet, and presentation work to Univer and the structured univer_* tools. Load to choose the matching Univer workflow.'
  },
  {
    name: 'office-docx',
    description:
      'Create, read, edit, and validate Word documents (.docx) through Univer Doc Units and the structured univer_* tools.'
  },
  {
    name: 'office-pptx',
    description:
      'Create, read, edit, and validate PowerPoint presentations (.pptx) through Univer Slide Units and the structured univer_* tools.'
  },
  {
    name: 'office-xlsx',
    description:
      'Read, create, edit, and validate Excel workbooks, data, and formulas (.xlsx) through Univer Sheet Units and the structured univer_* tools.'
  }
] as const

/**
 * DSH's bundled `dsh-office` provider registers these names at `BUNDLED_SKILL_RANK` and routes
 * Office work to python-docx, openpyxl, and python-pptx. The registry keeps the lowest rank among
 * same-name skills in one layer, so these Univer routing skills shadow them while this plugin is
 * loaded; DSH's LibreOffice Kit operation skills stay visible.
 */
const OFFICE_ROUTES: ReadonlySet<string> = new Set([
  'office',
  'office-docx',
  'office-pptx',
  'office-xlsx'
])
const OFFICE_ROUTE_RANK = BUNDLED_SKILL_RANK - 1

const CANDIDATES: readonly SkillCandidate[] = DEFINITIONS.map((definition) => {
  const url = new URL(`../skills/${definition.name}/SKILL.md`, import.meta.url)
  return {
    ...definition,
    invocation: INVOCATION,
    provider: PROVIDER_NAME,
    source: 'bundled',
    resourceBase: {
      kind: 'directory',
      path: fileURLToPath(new URL(`../skills/${definition.name}/`, import.meta.url))
    },
    rank: OFFICE_ROUTES.has(definition.name) ? OFFICE_ROUTE_RANK : BUNDLED_SKILL_RANK,
    locator: url
  }
})

const provider: SkillProvider = {
  name: PROVIDER_NAME,
  list: () => Promise.resolve(CANDIDATES),
  async get(candidate): Promise<SkillDefinition> {
    if (!(candidate.locator instanceof URL)) throw new Error('univer skill locator must be a URL')
    return {
      name: candidate.name,
      description: candidate.description,
      invocation: candidate.invocation,
      provider: candidate.provider,
      source: candidate.source,
      ...(candidate.resourceBase === undefined ? {} : { resourceBase: candidate.resourceBase }),
      content: stripFrontmatter(await readFile(candidate.locator, 'utf8'))
    }
  }
}

export const name = 'univer-skills'
export const inject = ['skills']

/** Register version-matched Univer instructions on the DSH skill seam. */
export function apply(ctx: Context): void {
  ctx.skills.registerProvider(() => provider)
}

function stripFrontmatter(value: string): string {
  if (!value.startsWith('---\n')) return value
  const end = value.indexOf('\n---\n', 4)
  return end === -1 ? value : value.slice(end + 5)
}
