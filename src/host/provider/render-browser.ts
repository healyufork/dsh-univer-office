import childProcess from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'
import type { Browser, LaunchOptions } from 'puppeteer-core'
import { spawnEnvironment } from '../processes/spawn-env.ts'
import { isWebSocketTransportFailure, withoutRemoteDebuggingArgs } from './render-transport.ts'

/** A separate process makes even a stuck filesystem request cancellable on Windows. */
function removeProfile(directory: string): Promise<void> {
  return new Promise((resolve) => {
    childProcess.execFile(
      process.execPath,
      [
        '-e',
        "require('node:fs').rmSync(process.argv[1], { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })",
        '--',
        directory
      ],
      { env: spawnEnvironment(), timeout: 8_000, killSignal: 'SIGKILL', windowsHide: true },
      (error) => {
        if (error !== null) {
          process.emitWarning('Could not remove a temporary render browser profile.', {
            code: 'UNIVER_RENDER_PROFILE_CLEANUP_FAILED'
          })
        }
        resolve()
      }
    )
  })
}

/** Keep the original transport failure visible when the pipe retry also fails. */
function withCause(error: unknown, cause: unknown): unknown {
  if (error instanceof Error) error.cause = cause
  return error
}

/**
 * Launch through Puppeteer, retrying over the stdio pipe transport when the host cannot load
 * `ws`. A failed WebSocket attempt can leave a Chrome having already claimed the profile
 * directory, so the retry runs on a fresh one and the caller is told which directory that is.
 * Only a transport failure is retried, once: a caller who already asked for a pipe, or any
 * unrelated launch error, is rethrown unchanged.
 */
async function launchNewProfile(
  options: LaunchOptions
): Promise<{ browser: Browser; userDataDir: string }> {
  const userDataDir = await mkdtemp(join(tmpdir(), 'univer-render-profile-'))
  try {
    return { browser: await puppeteer.launch({ ...options, userDataDir }), userDataDir }
  } catch (error) {
    await removeProfile(userDataDir)
    if (options.pipe === true || !isWebSocketTransportFailure(error)) throw error
    const retryDir = await mkdtemp(join(tmpdir(), 'univer-render-profile-'))
    let browser: Browser
    try {
      browser = await puppeteer.launch({
        ...options,
        args: withoutRemoteDebuggingArgs(options.args),
        pipe: true,
        userDataDir: retryDir
      })
    } catch (retryError) {
      await removeProfile(retryDir)
      throw withCause(retryError, error)
    }
    process.emitWarning('Render browser fell back to the stdio pipe transport.', {
      code: 'UNIVER_RENDER_WEBSOCKET_FALLBACK'
    })
    return { browser, userDataDir: retryDir }
  }
}

/** Used only for browsers launched by the bundled render runtime. */
async function launch(options: LaunchOptions): Promise<Browser> {
  if (
    options.userDataDir !== undefined ||
    options.args?.some((arg) => arg.startsWith('--user-data-dir'))
  ) {
    let browser: Browser
    try {
      browser = await puppeteer.launch(options)
    } catch (error) {
      if (options.pipe === true || !isWebSocketTransportFailure(error)) throw error
      // Preserve the caller-owned profile directory; surface both errors if a leftover process locked it.
      try {
        browser = await puppeteer.launch({
          ...options,
          args: withoutRemoteDebuggingArgs(options.args),
          pipe: true
        })
      } catch (retryError) {
        throw withCause(retryError, error)
      }
      process.emitWarning('Render browser fell back to the stdio pipe transport.', {
        code: 'UNIVER_RENDER_WEBSOCKET_FALLBACK'
      })
    }
    return browser
  }

  const { browser, userDataDir } = await launchNewProfile(options)

  // Puppeteer waits for its own temporary-profile removal inside browser.close().
  // Supplying our directory lets it finish waiting for Chrome independently.
  let cleanup: Promise<void> | undefined
  const cleanupOnce = (): Promise<void> => (cleanup ??= removeProfile(userDataDir))
  const child = browser.process()
  if (child !== null) {
    if (child.exitCode === null && child.signalCode === null) child.once('exit', cleanupOnce)
    else void cleanupOnce()
  }

  const close = browser.close.bind(browser)
  let closing: Promise<void> | undefined
  browser.close = () => (closing ??= close().then(cleanupOnce))
  return browser
}

export default { launch }
