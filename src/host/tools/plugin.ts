import type { Context } from '@deepseek-ai/cordis'
import type { ResolvedConfig } from '../config.ts'
import type {} from '../service/univer-service.ts'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import { apiTool } from './definitions/api.ts'
import { compileSvgTool } from './definitions/compile-svg.ts'
import { executeTool } from './definitions/execute.ts'
import { exportTool } from './definitions/export.ts'
import { importTool } from './definitions/import.ts'
import { inspectTool } from './definitions/inspect.ts'
import { lintTool } from './definitions/lint.ts'
import { printPdfTool } from './definitions/print-pdf.ts'
import { newTool } from './definitions/new.ts'
import { resourcesTool } from './definitions/resources.ts'
import { screenshotTool } from './definitions/screenshot.ts'
import { statusTool } from './definitions/status.ts'
import { unitTool } from './definitions/unit.ts'
import { worktreeTool } from './definitions/worktree.ts'
import { attachActivation, resolveDisclosure } from './disclosure.ts'
import { withUniverErrorContent } from './presentation.ts'

export const inject = ['univer', 'tools']
export const name = 'univer-tools'

/**
 * Every model-facing tool this plugin registers. A step admits the whole set together once a
 * listed skill has loaded, so this list is the disclosure unit rather than a per-tool switch.
 */
const UNIVER_TOOL_NAMES: readonly string[] = [
  'univer_new',
  'univer_status',
  'univer_worktree',
  'univer_unit',
  'univer_import',
  'univer_inspect',
  'univer_execute',
  'univer_export',
  'univer_lint',
  'univer_compile_svg',
  'univer_screenshot',
  'univer_print_pdf',
  'univer_api',
  'univer_resources'
]

/** Register model-facing domain tools over `ctx.univer`. */
export function apply(ctx: Context, config: ResolvedConfig): void {
  const gatewayReadTimeoutMs = config.gatewayStartupTimeoutMs + config.gatewayRequestTimeoutMs
  const gatewayWriteTimeoutMs = config.gatewayStartupTimeoutMs + config.gatewayMutationTimeoutMs
  const unitContentTimeoutMs = config.gatewayStartupTimeoutMs + config.unitContentOperationTimeoutMs
  const screenshotTimeoutMs = config.gatewayStartupTimeoutMs + config.screenshotOperationTimeoutMs
  const printPdfTimeoutMs = config.gatewayStartupTimeoutMs + config.printPdfOperationTimeoutMs
  const gated = resolveDisclosure(config) === 'skill-gate'
  const registry = gated ? new AgentToolRegistry() : undefined
  /**
   * Register one tool in the active registry. A gated deployment registers into the private
   * Agent registry that {@link attachActivation} includes; `always` registers into `ctx.tools`.
   */
  const add = (scope: Context, definition: ToolDefinition): void => {
    ;(registry ?? scope.tools).register(withUniverErrorContent(definition))
  }
  add(ctx, newTool(ctx, gatewayWriteTimeoutMs))
  add(ctx, statusTool(ctx, gatewayReadTimeoutMs))
  add(ctx, worktreeTool(ctx, gatewayWriteTimeoutMs))
  add(ctx, unitTool(ctx, gatewayWriteTimeoutMs))
  add(ctx, importTool(ctx, unitContentTimeoutMs))
  add(ctx, inspectTool(ctx, unitContentTimeoutMs))
  add(ctx, executeTool(ctx, unitContentTimeoutMs))
  add(ctx, exportTool(ctx, unitContentTimeoutMs))
  add(ctx, lintTool(ctx, unitContentTimeoutMs))
  add(ctx, printPdfTool(ctx, printPdfTimeoutMs))
  add(ctx, compileSvgTool(ctx, unitContentTimeoutMs))
  add(ctx, apiTool(ctx))
  add(ctx, resourcesTool(ctx, config.resourceOperationTimeoutMs))
  const activation =
    registry === undefined
      ? undefined
      : attachActivation(
          ctx,
          config,
          registry,
          UNIVER_TOOL_NAMES.filter((name) => name !== 'univer_screenshot')
        )
  // A screenshot result must durably reference image bytes; advertise the tool only while
  // the deployment has an attachment store, and keep the execution-time re-check defensive.
  ctx.inject(['attachments'], (imageCtx) => {
    add(imageCtx, screenshotTool(imageCtx, screenshotTimeoutMs))
    activation?.add('univer_screenshot')
  })
  ctx.on('tools/pre-execute', (exec, next) => {
    if (exec.name !== 'univer_worktree' || !isRecord(exec.arguments)) return next()
    const action = exec.arguments.action
    if (action !== 'merge' && action !== 'discard') return next()
    return Promise.resolve({
      kind: 'ask',
      reason:
        action === 'merge'
          ? 'Merging publishes the selected Univer worktree into trunk.'
          : 'Discarding permanently removes the selected Univer worktree changes.'
    })
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
