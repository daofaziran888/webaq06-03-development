// @ts-nocheck
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createApp, defineComponent, h, nextTick } from 'vue'

const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
    configurable: true,
  })
})

afterEach(() => {
  document.body.innerHTML = ''
})

function mountView(component) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp(component)
  app.component('RouterLink', defineComponent({
    props: ['to'],
    setup(props, { slots }) {
      return () => h('a', { 'data-to': String(props.to) }, slots.default?.())
    },
  }))
  app.mount(host)
  return { host, app }
}

function click(host, testid) {
  const element = host.querySelector(`[data-testid="${testid}"]`)
  expect(element, `missing ${testid}`).toBeTruthy()
  element.dispatchEvent(new Event('click', { bubbles: true }))
}

describe('验收对照视图', () => {
  it('展示两站回执和两套验收条件，提交南站记录并回写复核', async () => {
    const { default: View } = await import('@/views/AcceptanceComparison.vue')
    const { host, app } = mountView(View)
    await nextTick()

    expect(host.textContent).toContain('措施执行验收对照')
    expect(host.textContent).toContain('RC-N-0731')
    expect(host.textContent).toContain('RC-S-0812')
    expect(host.textContent).toContain('原验收条件')
    expect(host.textContent).toContain('调整后验收条件')
    expect(host.textContent).toContain('补收并复测')

    // 原验收下北站可确认、南站待补足。
    expect(host.querySelector('[data-testid="site-north"]').textContent).toContain('原验收已实收')
    expect(host.textContent).toContain('南站记录已认领')

    click(host, 'claim-south-original')
    await nextTick()
    expect(host.textContent).toContain('只记一次')
    const claimsAfterFirst = host.querySelector('[data-testid="stat-claims"]').textContent
    expect(claimsAfterFirst).toContain('1')
    const receiptCount = host.querySelectorAll('[data-testid^="receipt-"]').length

    click(host, 'claim-south-original')
    await nextTick()
    expect(host.querySelector('[data-testid="stat-claims"]').textContent).toContain('1')
    // 重复提交不会新建第二条补足回执，北站原回执仍只有一条。
    expect(host.querySelectorAll('[data-testid^="receipt-"]').length).toBe(receiptCount)

    click(host, 'submit-review')
    await nextTick()
    expect(host.querySelector('[data-testid="review-conclusion"]').textContent).toContain('南站可确认')

    app.unmount()
  })

  it('调整后验收下北站仅作历史参考，补收前不能确认成新验收', async () => {
    const { default: View } = await import('@/views/AcceptanceComparison.vue')
    const { host, app } = mountView(View)
    await nextTick()

    const path = host.querySelector('[data-testid="acceptance-path"]')
    path.value = 'adjusted'
    path.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()

    expect(host.querySelector('[data-testid="site-north"]').textContent).toContain('历史参考')
    expect(host.querySelector('[data-testid="basis-北站补收复测回执"]').textContent).toContain('补收')
    expect(host.querySelector('[data-testid="basis-blockers"]').textContent).toContain('北站补收复测回执')
    expect(host.querySelector('[data-testid="stat-adjusted"]').textContent).toContain('1 / 2')

    app.unmount()
  })
})
