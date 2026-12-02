/**
 * Puppeteer reaches Chrome over a WebSocket built from a `ws` import. A host whose module
 * resolver selects the `browser` export condition of `ws` receives a stub that cannot be
 * constructed, so every WebSocket launch fails while the stdio pipe transport, which never
 * loads `ws`, still works. This predicate decides whether a launch failure is that transport
 * problem, so an unrelated launch error is never retried over the pipe.
 */
export function isWebSocketTransportFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return (
    message.includes('WebSocket') &&
    /not a constructor|not a function|does not work in the browser/.test(message)
  )
}

/**
 * Puppeteer adds `--remote-debugging-pipe` itself when `pipe` is set, and it rejects a
 * launch that also requests a port, so a pipe retry must drop any debugging flag the
 * caller passed.
 */
export function withoutRemoteDebuggingArgs(args: readonly string[] | undefined): string[] {
  return (args ?? []).filter((arg) => !arg.startsWith('--remote-debugging-'))
}
