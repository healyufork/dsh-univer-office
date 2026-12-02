import { readFile, readdir } from 'node:fs/promises'
import { Context } from '@deepseek-ai/cordis'
import { projectToolSchema } from '@deepseek-ai/dsh-tools'
import { describe, expect, it } from 'vitest'
import { apiTool } from '../../../src/host/tools/definitions/api.ts'
import { compileSvgTool } from '../../../src/host/tools/definitions/compile-svg.ts'
import { executeTool } from '../../../src/host/tools/definitions/execute.ts'
import { exportTool } from '../../../src/host/tools/definitions/export.ts'
import { importTool } from '../../../src/host/tools/definitions/import.ts'
import { inspectTool } from '../../../src/host/tools/definitions/inspect.ts'
import { lintTool } from '../../../src/host/tools/definitions/lint.ts'
import { newTool } from '../../../src/host/tools/definitions/new.ts'
import { printPdfTool } from '../../../src/host/tools/definitions/print-pdf.ts'
import { resourcesTool } from '../../../src/host/tools/definitions/resources.ts'
import { screenshotTool } from '../../../src/host/tools/definitions/screenshot.ts'
import { statusTool } from '../../../src/host/tools/definitions/status.ts'
import { unitTool } from '../../../src/host/tools/definitions/unit.ts'
import { worktreeTool } from '../../../src/host/tools/definitions/worktree.ts'
import { repoPath } from '../../support/paths.ts'

/**
 * Model-facing prompt budget.
 *
 * The Skill Catalog is re-sent on every request, and so is every registered tool description. A
 * regression here is invisible in behaviour tests but raises the cost and latency of every turn,
 * so the ceilings below fail the build instead of drifting upward unnoticed.
 *
 * The numbers sit just above the current measurements: raise one only with a deliberate prompt
 * change, and lower it when a change shrinks the payload.
 */
const SKILL_DESCRIPTION_BUDGET = 1_650
const SKILL_CATALOG_BUDGET = 1_750
const TOOL_DESCRIPTION_BUDGET = 4_200

interface SkillFrontmatter {
  readonly name: string
  readonly description: string
}

async function bundledSkills(): Promise<SkillFrontmatter[]> {
  const names = (await readdir(repoPath('skills'), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
  const skills = await Promise.all(
    names.map(async (directory) => {
      const source = await readFile(repoPath('skills', directory, 'SKILL.md'), 'utf8')
      return parseFrontmatter(source)
    })
  )
  return skills.toSorted((left, right) => left.name.localeCompare(right.name))
}

/** Read the two frontmatter fields the catalog exposes, rejecting a file that omits either. */
function parseFrontmatter(source: string): SkillFrontmatter {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(source)
  if (block === null) throw new Error('SKILL.md is missing its YAML frontmatter')
  const field = (label: string): string => {
    const match = new RegExp(`^${label}: (.+)$`, 'm').exec(block[1] ?? '')
    if (match?.[1] === undefined) throw new Error(`SKILL.md frontmatter is missing ${label}`)
    return match[1]
  }
  return { name: field('name'), description: field('description') }
}

/** Collect every `description` string inside a projected JSON Schema tree. */
function collectSchemaDescriptions(node: unknown, out: string[]): void {
  if (typeof node !== 'object' || node === null) return
  if (Array.isArray(node)) {
    for (const item of node) collectSchemaDescriptions(item, out)
    return
  }
  const record = node as Record<string, unknown>
  if (typeof record.description === 'string') out.push(record.description)
  for (const [key, value] of Object.entries(record)) {
    if (key === 'description') continue
    collectSchemaDescriptions(value, out)
  }
}

/** Measure the runtime model-facing description strings across all 14 projected tool schemas. */
function toolDefinitionDescriptions(): string {
  const ctx = new Context()
  const timeoutMs = 1_000
  const tools = [
    newTool(ctx, timeoutMs),
    statusTool(ctx, timeoutMs),
    worktreeTool(ctx, timeoutMs),
    unitTool(ctx, timeoutMs),
    importTool(ctx, timeoutMs),
    inspectTool(ctx, timeoutMs),
    executeTool(ctx, timeoutMs),
    exportTool(ctx, timeoutMs),
    lintTool(ctx, timeoutMs),
    printPdfTool(ctx, timeoutMs),
    compileSvgTool(ctx, timeoutMs),
    screenshotTool(ctx, timeoutMs),
    apiTool(ctx),
    resourcesTool(ctx, timeoutMs)
  ]
  const parts: string[] = []
  for (const tool of tools) {
    const schema = projectToolSchema(tool, false)
    parts.push(schema.description)
    collectSchemaDescriptions(schema.parameters, parts)
  }
  return parts.join('')
}

describe('model-facing prompt budget', () => {
  it('keeps every bundled skill description at or below the catalog budget', async () => {
    const skills = await bundledSkills()
    const descriptionChars = skills.reduce((total, skill) => total + skill.description.length, 0)
    expect(descriptionChars).toBeLessThanOrEqual(SKILL_DESCRIPTION_BUDGET)
    const catalogChars = skills.reduce(
      (total, skill) => total + skill.name.length + skill.description.length,
      0
    )
    expect(catalogChars).toBeLessThanOrEqual(SKILL_CATALOG_BUDGET)
  })

  it('keeps the bundled skill catalog at ten entries', async () => {
    expect(await bundledSkills()).toHaveLength(10)
  })

  it('keeps the fourteen tool descriptions at or below the tool budget', () => {
    const chars = toolDefinitionDescriptions().length
    expect(chars).toBeGreaterThan(0)
    expect(chars).toBeLessThanOrEqual(TOOL_DESCRIPTION_BUDGET)
  })
})
