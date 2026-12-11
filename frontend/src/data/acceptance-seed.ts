import type { AcceptanceCase } from '@/domain/acceptance'

/**
 * 双站验收示例：
 *   北站已凭独立检测回执在原验收下实收；
 *   南站同批记录按主管后来核准的调整后条件检测并实收。
 * 两套验收条件在本次交接都有效，示例默认尚未选择办理路径。
 */
export const SEED_ACCEPTANCE_CASES: AcceptanceCase[] = [
  {
    measureNo: 'MEAS-0901',
    measureId: 901,
    measureContent: '增加移动供电车',
    report: 'REPO-0001',
    conditions: {
      original: {
        key: 'original',
        label: '原验收条件',
        version: 'AC-01',
        approvedBy: '主管·林岚',
        approvedAt: '2026-09-10',
        scope: [
          '北站：既有实收可计入原验收续办，保留独立检测回执',
          '南站：可按原条件补足检测后确认',
          '两站正式验收材料均可确认后交报告证据包',
        ],
        basis: ['主管核准记录 AC-01', '北站独立检测回执', '两站现场清单'],
      },
      adjusted: {
        key: 'adjusted',
        label: '调整后验收条件',
        version: 'AC-02',
        approvedBy: '主管·林岚',
        approvedAt: '2026-09-12',
        scope: [
          '南站：同批记录已按新条件检测，已实收可直接确认',
          '北站：旧回执仅作历史参考，补收并复测后才能确认成新验收',
          '可先实收南站，再追北站复测',
        ],
        basis: ['主管核准记录 AC-02', '南站同批检测记录', '北站补收复测回执'],
      },
    },
    receipts: [
      {
        id: 'receipt-north-original',
        sourceId: 9501,
        site: 'north',
        siteLabel: '北站',
        receiptNo: 'RC-N-0731',
        condition: 'original',
        receivedAt: '2026-09-09',
        inspector: '北站·陈朔',
        independent: true,
        accepted: true,
        acceptedUnder: 'original',
        items: [
          { item: '移动供电车到位', result: '2 台', emphasized: true },
          { item: '带载切换测试', result: '停供 0 秒' },
          { item: '检测单位', result: '第三方检测中心' },
        ],
        note: '<p>北站回执由独立检测机构出具，证明原条件下的真实完成。</p>',
      },
      {
        id: 'receipt-south-adjusted',
        sourceId: 9502,
        site: 'south',
        siteLabel: '南站',
        receiptNo: 'RC-S-0812',
        condition: 'adjusted',
        receivedAt: '2026-09-12',
        inspector: '南站·季禾',
        independent: false,
        accepted: true,
        acceptedUnder: 'adjusted',
        items: [
          { item: '同批移动供电车', result: '2 台' },
          { item: '按调整后条件检测', result: '通过', emphasized: true },
          { item: '检测时间', result: '2026-09-12' },
        ],
        note: '<p>南站记录与北站同批到货，已按主管核准的调整后条件完成检测。</p>',
      },
    ],
    claims: [],
    reviewConclusion: '',
    path: null,
  },
]

export function cloneSeedAcceptanceCases(): AcceptanceCase[] {
  return JSON.parse(JSON.stringify(SEED_ACCEPTANCE_CASES)) as AcceptanceCase[]
}
