import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { unitId, worktreeId } from '../../service/identifiers.ts'
import { operationOutput, operationTitle } from '../presentation.ts'
import { resolveReadableUniverPath, resolveWritableOutput } from '../../service/workspace.ts'
import { toolFileScope } from '../workspace.ts'

/** Create the `univer_print_pdf` tool definition. */
export function printPdfTool(ctx: Context, timeoutMs: number) {
  return defineTool({
    name: 'univer_print_pdf',
    description:
      'Print one Sheet, Doc, Slide, or Board Unit to a writable PDF path. Base Units are not printable.',
    timeoutMs,
    parameters: {
      file: {
        type: 'string',
        required: true,
        description: '.univer file path.'
      },
      output: {
        type: 'string',
        required: true,
        description: '.pdf output path.'
      },
      unitId: {
        type: 'string',
        required: true,
        description: 'Explicit Unit id from univer_status.'
      },
      worktreeId: {
        type: 'string',
        description: 'Worktree scope; omit for trunk.'
      }
    },
    output: operationOutput,
    async execute(args, exec) {
      const scope = toolFileScope(ctx, exec)
      const [target, output] = await Promise.all([
        resolveReadableUniverPath(scope, args.file),
        resolveWritableOutput(scope, args.output)
      ])
      return ctx.univer.printUnitPdf(
        {
          workspace: target.workspace,
          file: target.path,
          output: output.path,
          unitId: unitId(args.unitId),
          ...(args.worktreeId === undefined ? {} : { worktreeId: worktreeId(args.worktreeId) })
        },
        exec.signal
      )
    },
    presentCall: (args) => ({
      card: 'generic',
      title: operationTitle('print PDF', args.file),
      kind: 'execute',
      locations: [{ path: args.output }]
    })
  })
}
