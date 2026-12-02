import { defineTool } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import { UniverError } from '../../service/errors.ts'
import { apiOutput } from '../presentation.ts'

/** Create the `univer_api` tool definition. */
export function apiTool(ctx: Context) {
  return defineTool({
    name: 'univer_api',
    description:
      'Look up the installed Univer Facade API. Use find when no relevant class or API label is known; to inspect APIs on a known class, show the class itself. Each query runs independently, and find does not interpret intent.',
    parameters: {
      action: {
        type: 'string',
        required: true,
        enum: ['find', 'show'],
        description: 'find discovers labels; show names an exact Class.member.'
      },
      queries: {
        type: 'array',
        required: true,
        items: { type: 'string' },
        description: 'find: name keywords; show: exact labels.'
      },
      unit: {
        type: 'string',
        enum: ['sheet', 'doc', 'slide', 'base', 'board'],
        description: 'find only: limit to one Unit type.'
      },
      limit: {
        type: 'integer',
        description: 'find only: matches per query, 10 or fewer.'
      }
    },
    output: apiOutput,
    execute(args) {
      if (args.queries.length === 0 || args.queries.some((query) => query.trim().length === 0)) {
        throw new UniverError(
          'univer_api requires at least one non-empty query.',
          'INVALID_REQUEST'
        )
      }
      if (args.action === 'show')
        return ctx.univer.apiReference({ action: 'show', queries: args.queries })
      if (args.limit !== undefined && args.limit < 1) {
        throw new UniverError('univer_api limit must be a positive integer.', 'INVALID_REQUEST')
      }
      return ctx.univer.apiReference({
        action: 'find',
        queries: args.queries,
        ...(args.unit === undefined ? {} : { unit: args.unit }),
        ...(args.limit === undefined ? {} : { limit: args.limit })
      })
    },
    presentCall: (args) => ({
      card: 'generic',
      title: `Univer API ${args.action}: ${args.queries.join(', ')}`,
      kind: 'read'
    })
  })
}
