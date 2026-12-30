import { CloseButton, useStore, WatchlistPanel } from '@traderspost/react'
import { symbols } from '../traderspost/client.ts'
import type { Workspace } from '../workspace.ts'
import styles from './WatchlistColumn.module.css'

/** The symbols to keep an eye on, beside the chart. A click charts one. */
export function WatchlistColumn({ workspace }: { workspace: Workspace }) {
    const { watchlist } = workspace
    const { market } = workspace.chart
    useStore(market)

    return (
        <aside id="watchlist" className={styles.column}>
            <header>
                <h2>Watchlist</h2>
                <CloseButton
                    label="Hide the watchlist"
                    onClick={() => workspace.showWatchlist(false)}
                />
            </header>
            <WatchlistPanel
                watchlist={watchlist}
                account={market.account}
                find={(typed, one) => symbols.find(typed, one)}
                chosen={market.ticker}
                onSymbol={ticker => {
                    workspace.choose({ ticker })
                    // On a phone it covers the chart.
                    if (!matchMedia('(width > 800px)').matches) {
                        workspace.showWatchlist(false)
                    }
                }}
            />
        </aside>
    )
}
