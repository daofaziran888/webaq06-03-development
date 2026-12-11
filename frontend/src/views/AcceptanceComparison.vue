<template>
  <section class="page acceptance" data-testid="acceptance-view">
    <header class="page-head">
      <div>
        <h2>措施执行验收对照</h2>
        <p class="page-desc">
          对照措施与现场清单核对验收依据，复核员在此提交南站记录，下一班从原措施点提交复核。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink to="/measure">返回处置措施</RouterLink>
        <RouterLink to="/dossier" data-testid="open-dossier">打开报告证据包</RouterLink>
      </div>
    </header>

    <label class="filter-item">处置措施
      <select v-model="selectedMeasure" data-testid="acceptance-measure">
        <option v-for="item in cases" :key="item.measureNo" :value="item.measureNo">
          {{ item.measureNo }} · {{ item.measureContent }}
        </option>
      </select>
    </label>

    <template v-if="current">
      <p role="status" data-testid="acceptance-status">{{ message }}</p>

      <div class="stat-row">
        <article class="stat-card" data-testid="stat-original">
          <span class="stat-label">原验收可确认</span>
          <strong class="stat-value">{{ ledger.original.confirmableCount }} / 2</strong>
          <span class="stat-note">{{ ledger.original.confirmed.map(item => item.siteLabel).join('、') || '暂无' }}</span>
        </article>
        <article class="stat-card" data-testid="stat-adjusted">
          <span class="stat-label">调整后验收可确认</span>
          <strong class="stat-value">{{ ledger.adjusted.confirmableCount }} / 2</strong>
          <span class="stat-note">{{ ledger.adjusted.confirmed.map(item => item.siteLabel).join('、') || '暂无' }}</span>
        </article>
        <article class="stat-card" data-testid="stat-claims">
          <span class="stat-label">南站记录已认领</span>
          <strong class="stat-value">{{ current.claims.length }}</strong>
          <span class="stat-note">同一记录只记一次</span>
        </article>
        <article class="stat-card" data-testid="stat-review">
          <span class="stat-label">复核结论</span>
          <strong class="stat-value">{{ current.reviewConclusion ? '已回写' : '待提交' }}</strong>
          <span class="stat-note">回写处置措施待办</span>
        </article>
      </div>

      <div class="acceptance-grid">
        <section class="panel" aria-label="现场回执对照" data-testid="site-comparison">
          <h3>现场回执对照</h3>
          <article v-for="site in comparison.sites" :key="site.site" class="site-card" :data-testid="`site-${site.site}`">
            <header>
              <strong>{{ site.siteLabel }}</strong>
              <span>{{ site.statusText }}</span>
            </header>
            <table class="mini-table">
              <thead><tr><th>回执编号</th><th>验收条件</th><th>实收日期</th><th>结论</th></tr></thead>
              <tbody>
                <tr v-for="receipt in site.receipts" :key="receipt.id" :data-testid="`receipt-${receipt.id}`">
                  <td>{{ receipt.receiptNo }}</td>
                  <td>{{ CONDITION_LABELS[receipt.condition] }}</td>
                  <td>{{ receipt.receivedAt }}</td>
                  <td>
                    <strong>{{ receipt.accepted ? '已实收' : '待收' }}</strong>
                    <span v-if="receipt.independent" class="tag">独立检测</span>
                    <span v-if="receipt.derivedFrom" class="tag">补足</span>
                  </td>
                </tr>
              </tbody>
            </table>
            <ul class="receipt-items">
              <li v-for="(receipt, index) in site.receipts" :key="receipt.id">
                <strong v-if="index === 0">{{ receipt.receiptNo }}</strong>
                <ul>
                  <li v-for="item in receipt.items" :key="item.item">
                    <strong>{{ item.item }}</strong>：{{ item.result }}
                  </li>
                </ul>
              </li>
            </ul>
          </article>
        </section>

        <section class="panel" aria-label="验收条件适用范围" data-testid="condition-scope">
          <h3>验收条件适用范围</h3>
          <article v-for="item in comparison.conditions" :key="item.key" class="condition-card" :data-testid="`condition-${item.key}`">
            <header>
              <strong>{{ item.condition.label }}（{{ item.condition.version }}）</strong>
              <span>{{ item.condition.approvedBy }} · {{ item.condition.approvedAt }}</span>
            </header>
            <ul>
              <li v-for="scope in item.condition.scope" :key="scope">{{ scope }}</li>
            </ul>
            <p class="basis">验收依据：{{ item.condition.basis.join('、') }}</p>
            <p>
              <strong>{{ item.confirmableCount }} / 2 可确认</strong>
              <span v-if="item.pending.length"> · 待办：{{ item.pending.map(p => p.siteLabel).join('、') }}</span>
            </p>
          </article>
        </section>
      </div>

      <section class="panel" aria-label="验收依据核对" data-testid="basis-verification">
        <h3>验收依据核对</h3>
        <label class="filter-item">办理路径
          <select v-model="path" data-testid="acceptance-path" @change="changePath">
            <option value="original">原验收续办</option>
            <option value="adjusted">调整后验收</option>
          </select>
        </label>
        <div class="verification" :data-condition="path">
          <div
            v-for="check in basis.checks"
            :key="check.item"
            class="verify-check"
            :class="{ passed: check.passed, failed: !check.passed }"
            :data-testid="`basis-${check.item}`"
          >
            <span class="verify-icon">{{ check.passed ? '✓' : '✗' }}</span>
            <span class="verify-name">{{ check.item }}</span>
            <span class="verify-detail">{{ check.detail }}</span>
          </div>
        </div>
        <p v-if="basis.blockers.length" class="blocked" data-testid="basis-blockers">
          尚不能确认：{{ basis.blockers.join('、') }}
        </p>
        <p v-else class="ready" data-testid="basis-ready">按{{ CONDITION_LABELS[path] }}核对通过，可提交复核。</p>
      </section>

      <section class="panel" aria-label="复核与续办" data-testid="review-actions">
        <h3>复核与续办</h3>
        <p class="hint">
          复核员在对照视图提交南站记录；下一班从原措施点提交复核，结论回写到处置措施待办。
        </p>
        <div class="action-row">
          <button
            class="btn primary"
            type="button"
            data-testid="claim-south-original"
            :disabled="!canClaim"
            @click="claim('original')"
          >
            南站补足原验收
          </button>
          <button
            class="btn primary"
            type="button"
            data-testid="claim-south-adjusted"
            :disabled="!canClaim"
            @click="claim('adjusted')"
          >
            南站按调整后验收实收
          </button>
          <button class="btn" type="button" data-testid="submit-review" @click="submitReview">
            从原措施点提交复核
          </button>
          <button class="btn" type="button" data-testid="add-evidence" @click="addToDossier">
            加入报告证据包
          </button>
        </div>
        <p v-if="current.reviewConclusion" class="review-note" data-testid="review-conclusion">
          复核意见：{{ current.reviewConclusion }}
        </p>
        <p class="hint">
          原验收续办可计入既有北站实收；调整后验收下北站旧件仅作历史参考，补收前不能确认成新验收。
        </p>
      </section>
    </template>
    <p v-else>暂无可对照的措施。</p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { listRows, saveRows } from '@/data/local-store'
import { listAcceptanceCases, saveAcceptanceCase } from '@/data/acceptance-store'
import {
  CONDITION_LABELS,
  buildAcceptanceComparison,
  claimSouthRecord,
  confirmationLedger,
  evaluateCondition,
  setAcceptancePath,
  submitShiftReview,
  verifyAcceptanceBasis,
} from '@/domain/acceptance'
import type { AcceptanceCase, AcceptanceComparison, ConditionKey } from '@/domain/acceptance'
import { submitFullCard } from '@/dossier/acceptance-record'

const cases = ref<AcceptanceCase[]>(listAcceptanceCases())
const selectedMeasure = ref(cases.value[0]?.measureNo ?? '')
const message = ref('')

// 从已载入的 case 列表取当前措施，刷新列表即可驱动统计与对照重算。
const current = computed(() => cases.value.find((item) => item.measureNo === selectedMeasure.value))
const ledger = computed(() =>
  current.value
    ? confirmationLedger(current.value)
    : {
        original: evaluateCondition(emptyCase(), 'original'),
        adjusted: evaluateCondition(emptyCase(), 'adjusted'),
      },
)
const comparison = computed<AcceptanceComparison>(() =>
  current.value
    ? buildAcceptanceComparison(current.value)
    : { measureNo: '', measureContent: '', report: '', path: null, conditions: [], sites: [], reviewConclusion: '' },
)
const path = ref<ConditionKey>('original')
const basis = computed(() =>
  current.value
    ? verifyAcceptanceBasis(current.value, path.value)
    : { condition: path.value, checks: [], passed: false, blockers: [] as string[] },
)

function emptyCase(): AcceptanceCase {
  return {
    measureNo: '',
    measureId: 0,
    measureContent: '',
    report: '',
    conditions: {
      original: { key: 'original', label: '原验收', version: '', approvedBy: '', approvedAt: '', scope: [], basis: [] },
      adjusted: { key: 'adjusted', label: '调整后验收', version: '', approvedBy: '', approvedAt: '', scope: [], basis: [] },
    },
    receipts: [],
    claims: [],
    reviewConclusion: '',
    path: null,
  }
}
const canClaim = computed(() =>
  Boolean(current.value?.receipts.some((receipt) => receipt.site === 'south' && receipt.condition === 'adjusted')),
)

watch(current, (value) => {
  path.value = value?.path ?? 'original'
})

watch(selectedMeasure, () => {
  message.value = ''
  cases.value = listAcceptanceCases()
})

function refresh() {
  cases.value = listAcceptanceCases()
}

function changePath() {
  const item = current.value
  if (!item) return
  const next = setAcceptancePath(item, path.value)
  saveAcceptanceCase(next)
  refresh()
  message.value = `已切换为${CONDITION_LABELS[path.value]}，既有认领与北站实收保留。`
}

function claim(condition: ConditionKey) {
  const item = current.value
  if (!item) return
  const result = claimSouthRecord(item, condition, today())
  if (result.claimed || result.duplicate) {
    saveAcceptanceCase(result.case)
    refresh()
  }
  message.value = result.message
}

function submitReview() {
  const item = current.value
  if (!item) return
  const result = submitShiftReview(item, listRows('measure'), listRows('review'), {
    reviewer: '下一班·复核员',
    reviewDate: today(),
  })
  saveAcceptanceCase(result.case)
  saveRows('measure', result.measureRows)
  saveRows('review', result.reviewRows)
  refresh()
  message.value = `复核结论已回写到措施 ${item.measureNo} 的待办。`
}

function addToDossier() {
  const item = current.value
  if (!item) return
  try {
    const result = submitFullCard(item.report, item, path.value)
    message.value = result.message
  } catch (error) {
    message.value = error instanceof Error ? error.message : '加入证据包失败。'
  }
}

function today() {
  return new Date().toISOString().slice(0, 10)
}
</script>

<style scoped>
.acceptance { display: grid; gap: 1rem; }
.acceptance-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1rem; }
.panel { background: #fff; border: 1px solid var(--border); border-radius: 10px; padding: 14px; }
.panel h3 { margin: 0 0 10px; }
.site-card, .condition-card { border: 1px solid var(--border); border-radius: 8px; padding: 10px; margin-bottom: 10px; }
.site-card header, .condition-card header { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; }
.mini-table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 12px; }
.mini-table th, .mini-table td { border-bottom: 1px solid var(--border); padding: 5px 6px; text-align: left; }
.tag { margin-left: 6px; padding: 1px 6px; border-radius: 10px; background: #e6ede7; font-size: 11px; }
.receipt-items ul { margin: 4px 0 0 16px; padding: 0; font-size: 12px; }
.condition-card ul { margin: 6px 0; padding-left: 18px; font-size: 12px; }
.stat-note { display: block; color: var(--muted); font-size: 12px; }
.basis { color: var(--muted); font-size: 12px; }
.verification { display: grid; gap: 6px; margin: 10px 0; }
.verify-check { display: grid; grid-template-columns: 20px 1fr; gap: 2px 8px; font-size: 13px; }
.verify-check .verify-detail { grid-column: 2; color: var(--muted); font-size: 12px; }
.verify-check.passed .verify-icon { color: #15803d; }
.verify-check.failed .verify-icon { color: #b42318; }
.blocked { color: #b42318; font-size: 13px; }
.ready { color: #15803d; font-size: 13px; }
.action-row { display: flex; flex-wrap: wrap; gap: 8px; }
.hint { color: var(--muted); font-size: 12px; }
.review-note { background: #f2f5f0; border-left: 3px solid #708c70; padding: 8px 10px; font-size: 13px; }
</style>
