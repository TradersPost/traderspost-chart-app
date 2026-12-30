import { byId } from '../dom.ts'
import { market } from './market.ts'
import { marketNow } from './market-hours.ts'

export type ChartLink =
    'loading' | 'connecting' | 'live' | 'polled' | 'lost' | 'none' | 'elsewhere'

/** Whether the prices move, in the words of a trader. A quiet symbol is live: it just has not traded. */
export const status = {
    link: 'loading' as ChartLink,
    /** The broker sends the prices of this symbol late, as one does without the exchange's realtime data. */
    isDelayed: false,
    set(link: ChartLink): void {
        this.link = link
        this.draw()
    },
    draw(): void {
        const [text, kind] = this.words()
        byId('status').textContent = text
        byId('status').dataset.kind = kind
    },
    words(): [text: string, kind: string] {
        const waiting = (
            {
                loading: ['Loading', ''],
                connecting: ['Connecting', 'wait'],
                lost: ['Reconnecting', 'wait'],
                none: ['No data', ''],
                elsewhere: ['Live in another tab', ''],
            } as Partial<Record<ChartLink, [string, string]>>
        )[this.link]
        if (waiting !== undefined) {
            return waiting
        }
        const assetClass = market.ticker?.assetClass
        const now = marketNow(assetClass, market.lastDay)
        const isExtended = assetClass === 'us_equity' && market.isExtended
        if (now === 'closed' || (now !== 'open' && !isExtended)) {
            return ['Market closed', '']
        }
        if (this.isDelayed) {
            return ['Delayed prices', 'wait']
        }
        if (this.link === 'polled') {
            return ['Updates every 5 seconds', '']
        }

        return [
            {
                open: 'Live',
                pre: 'Live · Pre-market',
                post: 'Live · After hours',
            }[now],
            'live',
        ]
    },
}
/** A market opens and closes without a message. */
setInterval(() => status.draw(), 15_000)

/** Instead of a chart that cannot be shown: what is wrong and what to do about it. */
export const explain = (
    title: string,
    text: string,
    canRetry = false,
): void => {
    byId('empty-title').textContent = title
    byId('empty-text').textContent = text
    byId('retry').hidden = !canRetry
    byId('empty').hidden = false
}
