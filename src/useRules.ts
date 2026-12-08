// The compliance rulebook, loaded once from /api/rules and shared by every screen.
// Until it loads, screens use the default library so nothing flickers empty.

import { useEffect, useState } from 'react'
import { RULE_LIBRARY, RULES_VERSION, type Rule } from './rules'
import { request } from './api'

export interface RuleSet {
  rules: Rule[]
  version: string
  /** False if the database table isn't set up: the defaults are shown read-only. */
  editable: boolean
  /** False until the server has answered (the defaults are shown meanwhile). */
  loaded?: boolean
}

const fallback: RuleSet = { rules: RULE_LIBRARY, version: RULES_VERSION, editable: false, loaded: false }
let current: RuleSet | null = null
let loading: Promise<void> | null = null
const listeners = new Set<(s: RuleSet) => void>()

export function setRuleSet(next: RuleSet) {
  current = { ...next, loaded: true }
  listeners.forEach((l) => l(current!))
}

function load() {
  loading ??= request<RuleSet>('/api/rules')
    .then(setRuleSet)
    .catch(() => {
      loading = null // try again next time a screen asks
    })
}

export function useRules(): RuleSet {
  const [set, setSet] = useState<RuleSet>(current ?? fallback)
  useEffect(() => {
    listeners.add(setSet)
    if (current) setSet(current)
    else load()
    return () => {
      listeners.delete(setSet)
    }
  }, [])
  return set
}
