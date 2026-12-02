import { describe, expect, it } from 'vitest'
import {
  isWebSocketTransportFailure,
  withoutRemoteDebuggingArgs
} from '../../../src/host/provider/render-transport.ts'

describe('render transport fallback', () => {
  it('recognizes the unresolvable ws default import', () => {
    expect(isWebSocketTransportFailure(new TypeError('NodeWebSocket is not a constructor'))).toBe(
      true
    )
    expect(isWebSocketTransportFailure(new TypeError('WebSocket is not a function'))).toBe(true)
    expect(
      isWebSocketTransportFailure(
        new Error(
          'ws does not work in the browser. Browser clients must use the native WebSocket object'
        )
      )
    ).toBe(true)
  })

  it('keeps unrelated launch failures out of the fallback', () => {
    expect(
      isWebSocketTransportFailure(
        new Error('Browser was not found at the configured executablePath (/usr/bin/chromium)')
      )
    ).toBe(false)
    expect(isWebSocketTransportFailure(new Error('Waiting failed: 30000ms exceeded'))).toBe(false)
    expect(isWebSocketTransportFailure('NodeWebSocket is not a constructor')).toBe(true)
  })

  it('drops caller debugging flags before puppeteer adds its pipe flag', () => {
    expect(
      withoutRemoteDebuggingArgs(['--no-sandbox', '--remote-debugging-port=0', '--disable-gpu'])
    ).toEqual(['--no-sandbox', '--disable-gpu'])
    expect(withoutRemoteDebuggingArgs(undefined)).toEqual([])
  })
})
