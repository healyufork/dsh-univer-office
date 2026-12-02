/**
 * Tool disclosure strategy resolution, per-Agent tool attachment, and session-history activation
 * tracking.
 *
 * A step sees the `univer_*` tools according to one of two strategies:
 *
 * - `skill-gate` (default) registers every tool in a private `AgentToolRegistry` that the plugin
 *   includes into `ctx.tools` once. An inactive Agent is added to no set, so its steps declare no
 *   `univer_*` tool at all. Once this session loads one of the activation skills, the next step
 *   declares the whole set. DSH's `dsh-agent-loop` then records a `tool-addition` developer block
 *   and `dsh-llm`'s `projectToolUpdates` projects the added tools as `deferLoading: true` on
 *   `toolUpdate`-capable routes (`addition-only` / `in-history`), keeping the cached prefix intact
 *   without any extra host port.
 * - `always` registers into `ctx.tools` without an agent gate, so every request declares all
 *   fourteen tools. This is recommended for Office-heavy deployments on routes that do not declare
 *   `toolUpdate`, where keeping the compressed schemas resident avoids a mid-conversation cache
 *   break.
 *
 * @module univer/tools/disclosure
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import type { ResolvedConfig } from '../config.ts'

/** Strategy that registration actually follows for this process. */
export type DisclosureStrategy = 'skill-gate' | 'always'

/** Minimal session shape needed to replay durable skill-activation history. */
export interface ActivationHistorySession {
  snapshotEvents?: () => readonly SessionEvent[]
}

/** Handle over the per-Agent attachment of the gated tools. */
export interface ActivationHandle {
  /**
   * Add a name registered after the attachment started, such as a conditional tool.
   * @param name - registered tool name now available to every activated Agent.
   */
  add(name: string): void
}

interface SessionActivationState {
  eventCount: number
  activated: boolean
  readonly pendingSkillCalls: Set<string>
}

/**
 * Decide the registration strategy for one process.
 *
 * `always`, a disabled bundled-skill switch, or an empty `activationSkills` list keeps the
 * pre-#159 unconditional registration; otherwise registration uses the per-Agent gate.
 *
 * @param config - validated activation skills and disclosure mode.
 * @returns the effective disclosure strategy.
 */
export function resolveDisclosure(config: ResolvedConfig): DisclosureStrategy {
  // A disabled skill bundle can never load a listed skill, and an empty list means always on.
  const gateAvailable = config.skills && config.activationSkills.length > 0
  if (config.toolDisclosureMode === 'always' || !gateAvailable) {
    return 'always'
  }
  return 'skill-gate'
}

function parseSkillNameFromArguments(raw: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || !('name' in parsed)) return undefined
    return typeof parsed.name === 'string' ? parsed.name : undefined
  } catch {
    // Malformed tool-call JSON cannot represent a valid skill load.
    return undefined
  }
}

/**
 * Incremental session-log fallback for recovering skill activation after restart, resume, or fork.
 *
 * Native executors can recover prior disclosure from `requestHeader().tools`, but PTC request
 * headers carry only `run_code`. Scanning committed `user/message` (`skill-invocation`) and paired
 * `tool/call` + non-error `tool/result` events with a per-Session `WeakMap` cache recovers
 * activation in amortized O(1) per step and stays isolated per Session instance.
 *
 * @param skills - configured activation skill names.
 * @returns predicate reporting whether `session` already committed a matching skill load.
 */
export function createSessionActivationTracker(
  skills: ReadonlySet<string>
): (session: ActivationHistorySession) => boolean {
  const cache = new WeakMap<ActivationHistorySession, SessionActivationState>()
  return (session) => {
    const events = session.snapshotEvents?.()
    if (events === undefined || events.length === 0) return false
    let state = cache.get(session)
    if (state === undefined || events.length < state.eventCount) {
      state = { eventCount: 0, activated: false, pendingSkillCalls: new Set() }
      cache.set(session, state)
    }
    if (state.activated) return true
    if (events.length === state.eventCount) return false

    for (let index = state.eventCount; index < events.length; index += 1) {
      const event = events[index]
      if (event === undefined) continue
      if (
        event.type === 'user/message' &&
        event.data.source.kind === 'skill-invocation' &&
        skills.has(event.data.source.name)
      ) {
        state.activated = true
        break
      }
      if (event.type === 'tool/call' && event.data.name === 'skill') {
        const skillName = parseSkillNameFromArguments(event.data.arguments)
        if (skillName !== undefined && skills.has(skillName)) {
          state.pendingSkillCalls.add(event.data.callId)
        }
      } else if (event.type === 'tool/result') {
        const callId = event.data.message.toolCallId
        if (state.pendingSkillCalls.delete(callId) && event.data.message.isError !== true) {
          state.activated = true
          break
        }
      }
    }
    state.eventCount = events.length
    return state.activated
  }
}

/**
 * Attach the gated `univer_*` tools to each Agent as its session proves activation.
 *
 * Every source of activation feeds one `set(agent, names)` call, so an Agent's step sees either
 * the whole set or nothing:
 *
 * 1. A successful `skill` tool result naming a configured skill.
 * 2. A committed user message whose source is `skill-invocation`, validated against the Agent the
 *    registry holds so a replaced Session with the same id cannot activate its successor.
 * 3. An Agent that resumed past activation: its request header declares one of the names, or, for
 *    PTC headers that carry only `run_code`, its history committed a matching skill load.
 * 4. Agents created before this plugin loaded, which receive no creation event.
 *
 * The listeners and the inclusion belong to the current fiber; disposing it releases both.
 *
 * @param ctx - registration scope owning the listeners and the inclusion.
 * @param config - validated activation skills.
 * @param tools - private registry holding the registered `univer_*` tools.
 * @param names - names already registered, so a deployment that withholds a conditional tool never
 *   asks the registry to add an unknown name.
 * @returns a handle that late conditional registrations use to extend the set.
 */
export function attachActivation(
  ctx: Context,
  config: ResolvedConfig,
  tools: AgentToolRegistry,
  names: readonly string[]
): ActivationHandle {
  const skills = new Set(config.activationSkills)
  const registered = new Set(names)
  const activated = new Set<Agent>()
  const hasActivatedInSession = createSessionActivationTracker(skills)
  const reveal = (agent: Agent): void => {
    if (activated.has(agent)) return
    activated.add(agent)
    tools.set(agent, [...registered])
  }
  const accepts = (agent: Agent): boolean => {
    const headerTools = agent.session.requestHeader?.()?.tools
    if (headerTools?.some((tool) => registered.has(tool.name)) === true) return true
    // PTC request headers carry only `run_code`, so recover prior skill loads from session history.
    return (
      headerTools?.some((tool) => tool.name === 'run_code') === true &&
      hasActivatedInSession(agent.session)
    )
  }

  ctx.on('tools/result', (exec, result) => {
    if (exec.agent === undefined || exec.name !== 'skill' || result.isError) return
    const args: unknown = exec.arguments
    if (typeof args !== 'object' || args === null || !('name' in args)) return
    const skill: unknown = args.name
    if (typeof skill === 'string' && skills.has(skill)) reveal(exec.agent)
  })
  ctx.inject(['agents'], (agentCtx) => {
    agentCtx.on('session/event', (session, event) => {
      if (
        event.type !== 'user/message' ||
        event.data.source.kind !== 'skill-invocation' ||
        !skills.has(event.data.source.name)
      )
        return
      const agent = agentCtx.agents.get(session.id)
      // An event from a replaced Session must not activate its current Agent.
      if (agent?.session === session) reveal(agent)
    })
    // Agents created before this plugin loaded never receive a creation event.
    for (const agent of agentCtx.agents.list()) {
      if (accepts(agent)) reveal(agent)
    }
    agentCtx.on('agent/created', ({ agent }) => {
      if (accepts(agent)) reveal(agent)
    })
    agentCtx.on('agent/disposed', ({ agent }) => {
      activated.delete(agent)
    })
  })

  // Including after registration lets a name conflict fail this plugin at load.
  ctx.tools.include(tools)
  return {
    add: (name) => {
      if (registered.has(name)) return
      registered.add(name)
      for (const agent of activated) tools.set(agent, [...registered])
    }
  }
}
