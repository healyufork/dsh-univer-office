import { defineTool } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import { unitId, worktreeId } from '../../service/identifiers.ts'
import { operationOutput, operationTitle } from '../presentation.ts'
import { resolveReadableUniverPath } from '../../service/workspace.ts'
import { toolFileScope } from '../workspace.ts'

/** Create the `univer_status` tool definition. */
export function statusTool(ctx: Context, timeoutMs: number) {
  return defineTool({
    name: 'univer_status',
    description:
      'List trunk Units and worktrees, or inspect one worktree scope. Call before choosing unitId or continuing prior work.',
    timeoutMs,
    parameters: {
      file: {
        type: 'string',
        required: true,
        description: '.univer file path.'
      },
      worktreeId: {
        type: 'string',
        description: 'Worktree whose Units to return.'
      },
      unitId: { type: 'string', description: 'Narrow to one Unit.' }
    },
    output: operationOutput,
    async execute(args, exec) {
      const scope = toolFileScope(ctx, exec)
      const target = await resolveReadableUniverPath(scope, args.file)
      return ctx.univer.status(
        {
          workspace: target.workspace,
          file: target.path,
          ...(args.worktreeId === undefined ? {} : { worktreeId: worktreeId(args.worktreeId) }),
          ...(args.unitId === undefined ? {} : { unitId: unitId(args.unitId) })
        },
        exec.signal
      )
    },
    presentCall: (args) => ({
      card: 'generic',
      title: operationTitle('status', args.file),
      kind: 'read'
    })
  })
}
