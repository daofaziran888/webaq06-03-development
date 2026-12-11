import { cloneSeedAcceptanceCases } from './acceptance-seed'
import type { AcceptanceCase } from '@/domain/acceptance'

// 验收对照的认领、路径与复核回写单独持久化，现场回执本身不被覆盖。
const STORAGE_KEY = 'risk-report-desk:acceptance'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): AcceptanceCase[] {
  const fallback = cloneSeedAcceptanceCases()
  if (typeof window === 'undefined' || !window.localStorage) return fallback
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return fallback
    // 已保存的验收状态优先，缺失的示例措施补进来。
    const saved = parsed as AcceptanceCase[]
    const merged = fallback.map((seedCase) => saved.find((item) => item.measureNo === seedCase.measureNo) ?? seedCase)
    return [...merged, ...saved.filter((item) => !fallback.some((seedCase) => seedCase.measureNo === item.measureNo))]
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: AcceptanceCase[] | null = null

export function listAcceptanceCases(): AcceptanceCase[] {
  if (cache === null) cache = readStorage()
  return cache
}

export function findAcceptanceCase(measureNo: string): AcceptanceCase | undefined {
  return listAcceptanceCases().find((item) => item.measureNo === measureNo)
}

export function saveAcceptanceCase(next: AcceptanceCase): void {
  const cases = listAcceptanceCases()
  const index = cases.findIndex((item) => item.measureNo === next.measureNo)
  const merged = index < 0 ? [...cases, next] : cases.map((item, at) => (at === index ? next : item))
  cache = merged
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged))
  }
}

export function resetAcceptanceCases(): AcceptanceCase[] {
  const cases = cloneSeedAcceptanceCases()
  cache = cases
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cases))
  }
  return cases
}

export function acceptanceStorageKey(): string {
  return STORAGE_KEY
}
