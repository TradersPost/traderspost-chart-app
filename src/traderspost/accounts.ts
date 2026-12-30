import type {
    BarTimeframe,
    ConnectionAccount,
    Scope,
    TickerAssetClass,
    TradingMode,
} from '@traderspost/sdk'
import { traderspost } from './client.ts'
import type { LiveStream } from './live.ts'

/** Where bars come from: the broker of an account, or TradersPost itself when there is no `account`. */
export interface Feed {
    name: string
    label: string
    account?: string
}

export interface Account {
    /** The name of the account in links, and of its feed. */
    key: string
    /** Undefined for a customer without accounts, who sees the market data of TradersPost. */
    id?: string
    broker: string
    brokerId: string
    /** The stable name of the broker, which its logo goes by. */
    brokerSlug: string
    mode: TradingMode
    enabled: boolean
    isLocked: boolean
    /** Whether the person allowed this app to trade in accounts of this mode. */
    canTrade: boolean
    label: string
    classes: TickerAssetClass[]
    /** In the order to try them. */
    feeds: [Feed, ...Feed[]]
}

/** The ID of an account at a broker, where there has to be one. */
export function idOf({ id, label }: Account): string {
    if (id === undefined) {
        throw new Error(`${label} is no account at a broker.`)
    }

    return id
}

/** Something to chart or to trade. */
export interface Instrument {
    symbol: string
    assetClass: TickerAssetClass
    about: string
    /** The root of a future, as ES is of ESH2027. */
    root?: string | undefined
}

export const isSameInstrument = (
    one: Pick<Instrument, 'symbol' | 'assetClass'>,
    other: Pick<Instrument, 'symbol' | 'assetClass'>,
): boolean => one.symbol === other.symbol && one.assetClass === other.assetClass

export type Timeframe = BarTimeframe

/** What TradersPost has market data of itself, for the brokers that share none. */
export const OWN_CLASSES: TickerAssetClass[] = ['us_equity', 'crypto', 'forex']
/** Brokers with bars of the past and no stream to make live ones of. */
const HISTORY_ONLY = new Set(['publiccom'])

const OWN_FEED: Feed = { name: 'traderspost', label: 'TradersPost' }

/** The accounts of the customer, or one with TradersPost's own data for a customer without any. */
export async function accountsOf(
    stream: LiveStream,
    scopes: Scope[],
): Promise<[Account, ...Account[]]> {
    const [brokers, rows] = await Promise.all([
        Array.fromAsync(traderspost.brokers.listAll({ limit: 100 })),
        Array.fromAsync(traderspost.connectionAccounts.listAll({ limit: 100 })),
    ])
    const accounts = rows.map(row =>
        accountOf(row, {
            hasBars:
                stream.charting.has(row.id) || HISTORY_ONLY.has(row.brokerSlug),
            traded:
                brokers.find(({ slug }) => slug === row.brokerSlug)
                    ?.assetClasses ?? [],
            canTrade: scopes.includes(`write:trading:${row.mode}`),
        }),
    )
    const [first, ...others] = accounts
    if (first !== undefined) {
        return [first, ...others]
    }

    return [
        {
            key: OWN_FEED.name,
            broker: OWN_FEED.label,
            brokerId: '',
            brokerSlug: OWN_FEED.name,
            mode: 'paper',
            enabled: false,
            isLocked: false,
            canTrade: false,
            label: OWN_FEED.label,
            classes: OWN_CLASSES,
            feeds: [OWN_FEED],
        },
    ]
}

function accountOf(
    {
        id,
        name,
        broker,
        brokerId,
        brokerSlug,
        mode,
        enabled,
        entryLocked,
    }: ConnectionAccount,
    {
        hasBars,
        traded,
        canTrade,
    }: { hasBars: boolean; traded: TickerAssetClass[]; canTrade: boolean },
): Account {
    // Vela routes no provider whose name has a hyphen.
    const key = `account${id.replaceAll('-', '')}`

    return {
        key,
        id,
        broker,
        brokerId,
        brokerSlug,
        mode,
        enabled,
        isLocked: entryLocked,
        canTrade,
        label: name.toLowerCase().includes(broker.toLowerCase())
            ? name
            : `${name || 'Account'} (${broker})`,
        classes: hasBars
            ? [
                  ...traded,
                  // The API lists the options of an index, not the index.
                  ...(traded.includes('index_options')
                      ? ['index' as const]
                      : []),
              ]
            : traded.filter(one => OWN_CLASSES.includes(one)),
        feeds: hasBars
            ? [{ name: key, label: broker, account: id }, OWN_FEED]
            : [OWN_FEED],
    }
}
