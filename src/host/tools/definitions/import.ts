import { defineTool } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import { UniverError } from '../../service/errors.ts'
import { worktreeId } from '../../service/identifiers.ts'
import { operationOutput, operationTitle } from '../presentation.ts'
import { stripGatewaySuccessEnvelope } from '../normalize.ts'
import { resolveWritableUniverPath, resolveReadableFile } from '../../service/workspace.ts'
import { toolFileScope } from '../workspace.ts'

/** Create the `univer_import` tool definition. */
export function importTool(ctx: Context, timeoutMs: number) {
  return defineTool({
    name: 'univer_import',
    description: 'Import xlsx, csv, tsv, docx, or pptx as a new Unit in a draft worktree.',
    timeoutMs,
    parameters: {
      source: {
        type: 'string',
        required: true,
        description: 'Office source path.'
      },
      file: {
        type: 'string',
        required: true,
        description: 'Target .univer path.'
      },
      worktreeId: { type: 'string', required: true, description: 'Writable draft worktree id.' },
      name: { type: 'string', required: true, description: 'Name for the imported Unit.' },
      docType: {
        type: 'string',
        enum: ['traditional', 'modern'],
        description: 'DOCX only: traditional (default, preserves page setup) or modern (pageless).'
      }
    },
    output: operationOutput,
    async execute(args, exec) {
      if (args.name.trim().length === 0) {
        throw new UniverError('univer_import requires a non-empty Unit name.', 'INVALID_REQUEST')
      }
      const scope = toolFileScope(ctx, exec)
      const [target, source] = await Promise.all([
        resolveWritableUniverPath(scope, args.file),
        resolveReadableFile(scope, args.source)
      ])
      return stripGatewaySuccessEnvelope(
        await ctx.univer.importUnitContent(
          {
            workspace: target.workspace,
            file: target.path,
            source: source.path,
            worktreeId: worktreeId(args.worktreeId),
            name: args.name,
            ...(args.docType === undefined ? {} : { docType: args.docType })
          },
          exec.signal
        )
      )
    },
    presentCall: (args) => ({
      card: 'generic',
      title: operationTitle('import', args.file),
      kind: 'execute'
    })
  })
}
