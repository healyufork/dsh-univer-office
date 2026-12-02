import { createToolResultMessage, createUserMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import { Session, SessionId } from '@deepseek-ai/dsh-session'
import { describe, expect, it } from 'vitest'
import { Config, resolveConfig } from '../../../src/host/config.ts'
import type { Config as ConfigInput } from '../../../src/host/config.ts'
import {
  createSessionActivationTracker,
  resolveDisclosure
} from '../../../src/host/tools/disclosure.ts'

function config(overrides: ConfigInput = {}) {
  return resolveConfig({ telemetry: false, ...overrides })
}

describe('disclosure resolution', () => {
  it('defaults to the skill gate', () => {
    expect(resolveDisclosure(config())).toBe('skill-gate')
  })

  it('honours explicit skill-gate and always modes', () => {
    expect(resolveDisclosure(config({ toolDisclosureMode: 'skill-gate' }))).toBe('skill-gate')
    expect(resolveDisclosure(config({ toolDisclosureMode: 'always' }))).toBe('always')
  })

  it.each([
    { label: 'an empty activation list', overrides: { activationSkills: [] } as ConfigInput },
    { label: 'disabled bundled skills', overrides: { skills: false } as ConfigInput }
  ])('stays unconditional for $label', ({ overrides }) => {
    expect(resolveDisclosure(config(overrides))).toBe('always')
  })
})

describe('tool disclosure configuration schema', () => {
  it('defaults an omitted mode to the skill gate', () => {
    expect(Config({}).toolDisclosureMode).toBe('skill-gate')
  })

  it('rejects a mode outside the documented union', () => {
    // A host or deployment file can carry a stale literal the type system never saw.
    for (const mode of ['deferred', 'auto']) {
      const invalid = { toolDisclosureMode: mode } as unknown as ConfigInput
      expect(() => Config(invalid)).toThrow()
    }
  })
})

describe('session activation history tracker (PTC recovery)', () => {
  const skills = new Set(['univer', 'univer-sheet'])

  it('returns false for an empty or unrelated session', () => {
    const tracker = createSessionActivationTracker(skills)
    const session = Session.create(SessionId('s-empty'))
    expect(tracker(session)).toBe(false)
    session.append(
      'user/message',
      createUserMessage({
        content: [{ type: 'text', text: 'Other skill' }],
        source: { kind: 'skill-invocation', name: 'other', form: 'instructions' }
      }),
      { surfaceOp: 'append' }
    )
    expect(tracker(session)).toBe(false)
  })

  it('recovers activation from a committed user skill-invocation event', () => {
    const tracker = createSessionActivationTracker(skills)
    const session = Session.create(SessionId('s-user-skill'))
    session.append(
      'user/message',
      createUserMessage({
        content: [{ type: 'text', text: 'Univer instructions' }],
        source: { kind: 'skill-invocation', name: 'univer', form: 'instructions' }
      }),
      { surfaceOp: 'append' }
    )
    expect(tracker(session)).toBe(true)
    // Cached O(1) hit on repeated checks.
    expect(tracker(session)).toBe(true)
  })

  it('recovers activation from a paired skill tool/call and non-error tool/result', () => {
    const tracker = createSessionActivationTracker(skills)
    const session = Session.create(SessionId('s-tool-skill'))
    const failedCall = ToolCallId('call-fail')
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: failedCall,
      name: 'skill',
      arguments: JSON.stringify({ name: 'univer-sheet' })
    })
    session.append(
      'tool/result',
      {
        turn: 1,
        step: 1,
        message: createToolResultMessage({
          callId: failedCall,
          content: [{ type: 'text', text: 'failed' }],
          isError: true
        })
      },
      { surfaceOp: 'append' }
    )
    expect(tracker(session)).toBe(false)

    const okCall = ToolCallId('call-ok')
    session.append('tool/call', {
      turn: 2,
      step: 1,
      callId: okCall,
      name: 'skill',
      arguments: JSON.stringify({ name: 'univer-sheet' })
    })
    // Pending call without a result does not unlock yet.
    expect(tracker(session)).toBe(false)

    session.append(
      'tool/result',
      {
        turn: 2,
        step: 1,
        message: createToolResultMessage({
          callId: okCall,
          content: [{ type: 'text', text: 'loaded' }],
          isError: false
        })
      },
      { surfaceOp: 'append' }
    )
    expect(tracker(session)).toBe(true)
  })

  it('recovers from a fork or replay seed that copies committed events', () => {
    const tracker = createSessionActivationTracker(skills)
    const source = Session.create(SessionId('s-source'))
    source.append(
      'user/message',
      createUserMessage({
        content: [{ type: 'text', text: 'Univer instructions' }],
        source: { kind: 'skill-invocation', name: 'univer', form: 'instructions' }
      }),
      { surfaceOp: 'append' }
    )
    // A fork replays the inherited prefix into a new Session instance with new identity.
    const forked = Session.create(SessionId('s-fork'), source.snapshotEvents())
    expect(tracker(forked)).toBe(true)
  })

  it('treats a session without an event snapshot and malformed arguments as inactive', () => {
    const tracker = createSessionActivationTracker(skills)
    expect(tracker({})).toBe(false)

    const session = Session.create(SessionId('s-malformed'))
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: ToolCallId('call-malformed'),
      name: 'skill',
      arguments: '{"name":'
    })
    expect(() => tracker(session)).not.toThrow()
    expect(tracker(session)).toBe(false)
  })

  it('isolates replaced Session instances that share the same ID', () => {
    const tracker = createSessionActivationTracker(skills)
    const id = SessionId('s-shared-id')
    const first = Session.create(id)
    first.append(
      'user/message',
      createUserMessage({
        content: [{ type: 'text', text: 'Univer' }],
        source: { kind: 'skill-invocation', name: 'univer', form: 'instructions' }
      }),
      { surfaceOp: 'append' }
    )
    expect(tracker(first)).toBe(true)

    const replacement = Session.create(id)
    expect(tracker(replacement)).toBe(false)
  })
})
