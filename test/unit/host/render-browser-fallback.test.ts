import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, LaunchOptions } from 'puppeteer-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import renderBrowser from '../../../src/host/provider/render-browser.ts'

const { launchMock } = vi.hoisted(() => ({ launchMock: vi.fn() }))

// The adapter's only external boundary is Puppeteer's launch; the profile handling is real.
vi.mock('puppeteer-core', () => ({ default: { launch: launchMock } }))

const TRANSPORT_FAILURE = new TypeError('NodeWebSocket is not a constructor')

function fakeBrowser(): Browser {
  return {
    process: () => null,
    close: vi.fn(async () => {})
  } as unknown as Browser
}

function captureWarnings(): { codes: string[] } {
  const codes: string[] = []
  vi.spyOn(process, 'emitWarning').mockImplementation(((
    warning: string | Error,
    options?: string | { code?: string }
  ) => {
    const code = typeof options === 'object' ? options.code : undefined
    codes.push(code ?? (typeof warning === 'string' ? warning : warning.message))
  }) as typeof process.emitWarning)
  return { codes }
}

function call(index: number): LaunchOptions {
  return launchMock.mock.calls[index]?.[0] as LaunchOptions
}

afterEach(() => {
  launchMock.mockReset()
  vi.restoreAllMocks()
})

describe('render browser pipe fallback', () => {
  it('retries a WebSocket transport failure on a fresh pipe profile and warns once', async () => {
    launchMock.mockRejectedValueOnce(TRANSPORT_FAILURE)
    launchMock.mockResolvedValueOnce(fakeBrowser())
    const { codes } = captureWarnings()

    const browser = await renderBrowser.launch({
      args: ['--no-sandbox', '--remote-debugging-port=0']
    })

    expect(launchMock).toHaveBeenCalledTimes(2)
    expect(call(0).args).toEqual(['--no-sandbox', '--remote-debugging-port=0'])
    expect(call(1).pipe).toBe(true)
    expect(call(1).args).toEqual(['--no-sandbox'])
    // A failed attempt can leave Chrome owning the first directory, so the retry uses a new one.
    expect(call(1).userDataDir).toBeTruthy()
    expect(call(1).userDataDir).not.toBe(call(0).userDataDir)
    expect(codes).toEqual(['UNIVER_RENDER_WEBSOCKET_FALLBACK'])

    // The wrapped close removes the surviving temporary profile.
    await browser.close()
  })

  it('keeps a caller-owned profile directory on the retry', async () => {
    const owned = join(tmpdir(), 'univer-owned-profile')
    launchMock.mockRejectedValueOnce(TRANSPORT_FAILURE)
    launchMock.mockResolvedValueOnce(fakeBrowser())
    const { codes } = captureWarnings()

    await renderBrowser.launch({ userDataDir: owned, args: ['--remote-debugging-port=1'] })

    expect(launchMock).toHaveBeenCalledTimes(2)
    expect(call(1).pipe).toBe(true)
    expect(call(1).userDataDir).toBe(owned)
    expect(call(1).args).toEqual([])
    expect(codes).toEqual(['UNIVER_RENDER_WEBSOCKET_FALLBACK'])
  })

  it('does not retry an unrelated launch failure', async () => {
    const failure = new Error('Browser was not found at the configured executablePath')
    launchMock.mockRejectedValueOnce(failure)

    await expect(renderBrowser.launch({})).rejects.toBe(failure)
    expect(launchMock).toHaveBeenCalledTimes(1)
  })

  it('does not retry when the caller already asked for the pipe', async () => {
    launchMock.mockRejectedValueOnce(TRANSPORT_FAILURE)

    await expect(renderBrowser.launch({ pipe: true })).rejects.toBe(TRANSPORT_FAILURE)
    expect(launchMock).toHaveBeenCalledTimes(1)
  })

  it('keeps the original transport failure as the cause of a failed retry', async () => {
    const retryFailure = new Error('Failed to launch the browser process')
    launchMock.mockRejectedValueOnce(TRANSPORT_FAILURE).mockRejectedValueOnce(retryFailure)

    await expect(renderBrowser.launch({})).rejects.toMatchObject({ cause: TRANSPORT_FAILURE })
    expect(launchMock).toHaveBeenCalledTimes(2)
  })
})
