import type { EntryRow } from '@/data/types'
import { hasReportContent } from './content'

export const evidenceKinds = {
  indicator: { label: '指标采集', title: '指标名称', detail: '当前数值' },
  alert: { label: '预警信号', title: '指标名称', detail: '当前状态' },
  measure: { label: '处置措施', title: '措施内容', detail: '执行期限' },
  review: { label: '复核结论', title: '复核意见', detail: '复核日期' },
  stress: { label: '压力测试', title: '测试场景', detail: '模拟结果' },
  history: { label: '历史追溯', title: '追溯期间', detail: '数据快照' },
  track: { label: '跟踪整改', title: '整改事项', detail: '当前进展' },
  handover: { label: '任务交接', title: '接手分析师', detail: '交接编号' },
} as const

export type EvidenceKind = keyof typeof evidenceKinds
export type Section = {
  id: string
  kind: EvidenceKind
  source: number
  title: string
  body: string
  audience: 'public' | 'review'
  decision: 'pending' | 'accepted' | 'returned'
  /** 同一措施/复核意见的证据归入同一张卡，确认一张卡只改它自己的结论。 */
  groupKey?: string
  /** 回执清单分项，用于对照视图写入证据包时保留强调。 */
  receiptNo?: string
}
export type Edition = { number: number; sections: Section[]; state: 'issued' | 'archived' }
export type Dossier = { sectionList: Section[]; editions: Edition[]; sequence: number }
const key = 'risk-report-desk:dossiers'

function readRecords(): Record<string, Dossier> {
  try {
    const records: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (records && typeof records === 'object' && !Array.isArray(records)) return records as Record<string, Dossier>
  } catch {
    // Unreadable storage is handled as an empty collection.
  }
  return {}
}

export function readDossier(report: string): Dossier {
  const records = readRecords()
  const dossier = Object.prototype.hasOwnProperty.call(records, report) ? records[report] : undefined
  if (dossier && Array.isArray(dossier.sectionList) && Array.isArray(dossier.editions) && Number.isSafeInteger(dossier.sequence)) return dossier
  return { sectionList: [], editions: [], sequence: 0 }
}

export function saveDossier(report: string, dossier: Dossier): void {
  const records = readRecords()
  Object.defineProperty(records, report, { value: dossier, enumerable: true, configurable: true })
  localStorage.setItem(key, JSON.stringify(records))
}

export function groupKeyFor(kind: EvidenceKind, source: number): string {
  return `${kind}:${source}`
}

export function addEvidence(
  dossier: Dossier,
  kind: EvidenceKind,
  row: EntryRow,
  body: string,
  audience: Section['audience'],
  groupKey = groupKeyFor(kind, Number(row.id)),
): Dossier {
  if (!hasReportContent(body, 'review')) throw new Error('证据说明需要可见正文。')
  const fields = evidenceKinds[kind]
  const section: Section = {
    id: crypto.randomUUID(), kind, source: Number(row.id), title: String(row[fields.title] || `记录 ${row.id}`),
    body, audience, decision: 'pending' as const, groupKey,
  }
  return { ...dossier, sectionList: [...dossier.sectionList, section] }
}

/** 同一措施与它的复核意见合并成一张卡；卡内条目共享一次复核结论。 */
export function groupSections(sections: Section[]): Section[][] {
  const groups = new Map<string, Section[]>()
  for (const section of sections) {
    const key = section.groupKey ?? groupKeyFor(section.kind, section.source)
    const bucket = groups.get(key)
    if (bucket) bucket.push(section)
    else groups.set(key, [section])
  }
  return [...groups.values()]
}

/**
 * 确认/退回一张卡：只改这张卡内条目的结论，
 * 不会顺带改到同报告下另一条措施或另一条复核意见。
 */
export function decideCard(dossier: Dossier, groupKey: string, decision: Section['decision']): Dossier {
  return {
    ...dossier,
    sectionList: dossier.sectionList.map((section) =>
      (section.groupKey ?? groupKeyFor(section.kind, section.source)) === groupKey
        ? { ...section, decision }
        : section,
    ),
  }
}

export function cardKey(section: Section): string {
  return section.groupKey ?? groupKeyFor(section.kind, section.source)
}

export function hasOpenCard(dossier: Dossier, groupKey: string): boolean {
  return dossier.sectionList.some(
    (section) => cardKey(section) === groupKey && section.decision === 'pending',
  )
}

export function eligibleSections(dossier: Dossier): Section[] {
  return dossier.sectionList.filter(section => section.decision === 'accepted' && section.audience === 'public' && hasReportContent(section.body, 'public'))
}

export function issueEdition(dossier: Dossier): Dossier {
  const sections = eligibleSections(dossier)
  if (!sections.length) throw new Error('没有可签发的公开证据。')
  const number = dossier.sequence + 1
  const edition: Edition = { number, sections: sections.map(section => ({ ...section })), state: 'issued' }
  return { ...dossier, sequence: number, editions: [...dossier.editions, edition] }
}

export function archiveEdition(dossier: Dossier, number: number): Dossier {
  return {
    ...dossier,
    editions: dossier.editions.map(edition => edition.number === number ? { ...edition, state: 'archived' } : edition),
  }
}
