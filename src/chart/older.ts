import type { Vela } from '@luxalgo/vela'
import { byId } from '../dom.ts'
import { PAGE_BARS } from '../traderspost/bars.ts'

/** Vela loads as many bars as it is asked for and no more, so a chart scrolled near its first bar is asked for more of them. */
export function loadOlderOnScroll(chart: Vela): { reset: () => void } {
    let first: number | null = null
    let isAtStart = false
    let isLoading = false
    const told = (isBusy: boolean) => {
        byId('older').hidden = !isBusy
    }
    chart.on('history:complete', ({ reason, oldestTime }) => {
        isAtStart = reason === 'genesis' || (isLoading && oldestTime === first)
        first = oldestTime
        isLoading = false
        told(false)
    })
    chart.on('viewport:changed', ({ from, to }) => {
        const isNear = first !== null && from < first + (to - from) / 2
        if (!isNear || isAtStart || isLoading) {
            return
        }
        isLoading = true
        told(true)
        chart.setMarket({
            bars: (chart.market.bars ?? PAGE_BARS) + PAGE_BARS,
            visibleRange: { from, to },
        })
    })

    return {
        /** Another market is charted: nothing is known of its bars yet. */
        reset: () => {
            first = null
            isAtStart = false
            isLoading = false
            told(false)
        },
    }
}
