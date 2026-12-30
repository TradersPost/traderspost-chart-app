import type { Quote } from '@traderspost/sdk'
import type { AccountBook } from './book.ts'
import type { LiveStream } from './live.ts'

/**
 * What a position is worth by a quote: the last trade, or the bid or ask that has passed it. Some symbols trade seldom while their market moves,
 * and the middle of a wide market is no price at all.
 */
export function priceIn({
    last,
    mark,
    bid,
    ask,
}: Pick<Quote, 'last' | 'mark' | 'bid' | 'ask'>): number | null {
    if (last === null) {
        const best = mark ?? bid

        return best === null ? null : Number(best)
    }

    return Math.max(
        Number(bid ?? 0),
        Math.min(Number(last), Number(ask) || Infinity),
    )
}

/** Keeps the live prices of what the account holds in its book. */
export function followQuotes(stream: LiveStream, book: AccountBook): void {
    let followed = ''
    let stop = () => {}
    book.onChange(() => {
        const { id } = book.account
        const symbols = [
            ...new Set([...book.positions.values()].map(p => p.symbol)),
        ].sort()
        const wanted = [id, ...symbols].join()
        if (wanted === followed) {
            return
        }
        followed = wanted
        stop()
        stop = stream.quotes(id, symbols, quoted => {
            const price = priceIn(quoted)
            if (price !== null && book.account.id === id) {
                book.priced(quoted.symbol, price)
            }
        })
    })
}
