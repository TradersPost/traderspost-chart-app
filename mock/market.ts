// Invented market data. The price of a symbol is a function of the time, so that bars, quotes and streams always agree and nothing is stored.

export interface Listing {
    symbol: string
    assetClass: 'us_equity' | 'crypto' | 'forex' | 'futures' | 'option'
    about: string
    price: number
    minMove: string
    pointValue: string
    /** The current contract of a future. */
    contract?: string
}

const stock = (symbol: string, about: string, price: number): Listing => ({
    symbol,
    about,
    price,
    assetClass: 'us_equity',
    minMove: '0.01',
    pointValue: '1',
})
const coin = (symbol: string, about: string, price: number): Listing => ({
    ...stock(symbol, about, price),
    assetClass: 'crypto',
})
const pair = (symbol: string, about: string, price: number): Listing => ({
    ...stock(symbol, about, price),
    assetClass: 'forex',
    minMove: price > 10 ? '0.001' : '0.00001',
})
const future = (
    symbol: string,
    about: string,
    price: number,
    [minMove, pointValue]: [string, string],
): Listing => ({
    symbol,
    about,
    price,
    minMove,
    pointValue,
    assetClass: 'futures',
    contract: `${symbol}${nextQuarter()}`,
})

export const LISTINGS: Listing[] = [
    stock('AAPL', 'Apple Inc.', 340),
    stock('AMZN', 'Amazon.com Inc.', 260),
    stock('MSFT', 'Microsoft Corporation', 540),
    stock('NVDA', 'NVIDIA Corporation', 210),
    stock('QQQ', 'Nasdaq 100 ETF', 680),
    stock('SPY', 'S&P 500 ETF', 740),
    stock('TSLA', 'Tesla Inc.', 420),
    coin('BTC-USD', 'Bitcoin', 62_000),
    coin('ETH-USD', 'Ethereum', 3_100),
    coin('SOL-USD', 'Solana', 140),
    pair('EUR/USD', 'Euro / US Dollar', 1.15),
    pair('GBP/USD', 'British Pound / US Dollar', 1.32),
    pair('USD/JPY', 'US Dollar / Japanese Yen', 152),
    future('ES', 'E-mini S&P 500', 7_400, ['0.25', '50']),
    future('NQ', 'E-mini Nasdaq 100', 27_000, ['0.25', '20']),
    future('MES', 'Micro E-mini S&P 500', 7_400, ['0.25', '5']),
    future('MNQ', 'Micro E-mini Nasdaq 100', 27_000, ['0.25', '2']),
    future('CL', 'Crude Oil', 71, ['0.01', '1000']),
    future('GC', 'Gold', 4_200, ['0.1', '100']),
]

/** The quarterly contract after this month, as H2027. */
function nextQuarter(now = new Date()): string {
    const quarter = Math.floor((now.getUTCMonth() + 1) / 3) % 4
    const year = now.getUTCFullYear() + (now.getUTCMonth() === 11 ? 1 : 0)

    return `${'HMUZ'[quarter]}${year}`
}

const MINUTE = 60_000
const DAY = 1_440 * MINUTE
/** How long each wave of a price is, and how far it moves it. */
const WAVES = [
    [97 * DAY, 0.12],
    [23 * DAY, 0.05],
    [5.3 * DAY, 0.02],
    [0.7 * DAY, 0.008],
    [171 * MINUTE, 0.004],
    [23 * MINUTE, 0.0015],
    [3.1 * MINUTE, 0.0006],
    [0.21 * MINUTE, 0.0002],
] as const

const seedOf = (symbol: string): number =>
    [...symbol].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 7)

/** The same number between -1 and 1 for the same step, and no pattern from step to step. */
function noise(step: number, seed: number): number {
    const value = Math.sin(step * 127.1 + seed * 311.7) * 43_758.5453

    return 2 * (value - Math.floor(value)) - 1
}

/** What moves smoothly from the number of one step to that of the next. */
function wave(at: number, length: number, seed: number): number {
    const step = Math.floor(at / length)
    const part = at / length - step
    const eased = part * part * (3 - 2 * part)

    return noise(step, seed) * (1 - eased) + noise(step + 1, seed) * eased
}

const OPTION = /^([A-Z]+) (\d\d)(\d\d)(\d\d)([CP])([\d.]+)$/

/** What is known of a symbol, contracts of futures and options too. Undefined when there is no such thing. */
export function listingOf(symbol: string): Listing | undefined {
    const found = LISTINGS.find(
        one => (one.contract ?? one.symbol) === symbol || one.symbol === symbol,
    )
    const [, root = '', , , , side, strike] = OPTION.exec(symbol) ?? []
    const underlying = LISTINGS.find(one => one.symbol === root)

    return (
        found ??
        (underlying?.assetClass === 'us_equity'
            ? {
                  symbol,
                  assetClass: 'option',
                  about: `${root} ${strike} ${side === 'C' ? 'call' : 'put'}`,
                  price: 0,
                  minMove: '0.01',
                  pointValue: '100',
              }
            : undefined)
    )
}

const rounded = (price: number, { minMove }: Listing): number => {
    const step = Number(minMove)

    return Number((Math.round(price / step) * step).toFixed(8))
}

/** The price of a symbol at a moment. A stock keeps its last one while its market is closed. */
export function priceAt(symbol: string, at = Date.now()): number {
    const listing = listingOf(symbol)
    if (listing === undefined) {
        throw new Error(`There is no ${symbol}.`)
    }
    if (listing.assetClass === 'option') {
        return optionPriceAt(symbol, at)
    }
    const seed = seedOf(listing.symbol)
    const moment = listing.assetClass === 'us_equity' ? lastOpen(at) : at
    const moved = WAVES.reduce(
        (sum, [length, size], i) => sum + size * wave(moment, length, seed + i),
        0,
    )

    return rounded(listing.price * (1 + moved), listing)
}

/** What it would make now, and a bit for the time that is left. */
function optionPriceAt(symbol: string, at: number): number {
    const [, root = '', year, month, day, side, strike] =
        OPTION.exec(symbol) ?? []
    const now = priceAt(root, at)
    const days = Math.max(
        0,
        (Date.parse(`20${year}-${month}-${day}`) - at) / DAY,
    )
    const away = Number(strike) - now
    const inside = Math.max(0, side === 'C' ? -away : away)
    const time =
        now * 0.03 * Math.sqrt(days / 30) * Math.exp(-Math.abs(away / now) * 15)

    return Math.max(0.01, Number((inside + time).toFixed(2)))
}

// ------------------------------------------------------------------------------------------------------- stock hours

const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hourCycle: 'h23',
    hour: 'numeric',
    timeZoneName: 'longOffset',
})

/** When stocks start and stop to trade on a day, or null on a weekend. There are no holidays here. */
function hoursOf(day: number): { open: number; close: number } | null {
    if ([0, 6].includes(new Date(day).getUTCDay())) {
        return null
    }
    const offset = clock
        .formatToParts(day + DAY / 2)
        .find(({ type }) => type === 'timeZoneName')?.value
    const hours = -Number(offset?.slice(3, 6) ?? -5)

    return {
        open: day + (hours * 60 + 570) * MINUTE,
        close: day + (hours * 60 + 960) * MINUTE,
    }
}

const dayOf = (at: number): number => Math.floor(at / DAY) * DAY

/** The moment itself while stocks trade, and the close before it otherwise. */
function lastOpen(at: number): number {
    for (let day = dayOf(at); ; day -= DAY) {
        const hours = hoursOf(day)
        if (hours !== null && at >= hours.open) {
            return Math.min(at, hours.close - 1)
        }
    }
}

export const isTrading = ({ assetClass }: Listing, at = Date.now()): boolean =>
    !['us_equity', 'option'].includes(assetClass) || lastOpen(at) === at

// --------------------------------------------------------------------------------------------------------------- bars

const LENGTHS: Record<string, number> = {
    '1m': MINUTE,
    '5m': 5 * MINUTE,
    '15m': 15 * MINUTE,
    '30m': 30 * MINUTE,
    '1h': 60 * MINUTE,
    '4h': 240 * MINUTE,
    '1d': DAY,
    '1w': 7 * DAY,
    '1mo': 30 * DAY,
}
/** How far back the bars go. */
const FIRST_DAY = Date.UTC(2022, 0, 3)
const SAMPLES = 8

/** The start of the bar a moment is in. */
function startOf(at: number, timeframe: string): number {
    const day = new Date(dayOf(at))
    if (timeframe === '1mo') {
        return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1)
    }
    if (timeframe === '1w') {
        return day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY
    }

    return (
        Math.floor(at / (LENGTHS[timeframe] ?? DAY)) *
        (LENGTHS[timeframe] ?? DAY)
    )
}

const nextStart = (start: number, timeframe: string): number =>
    timeframe === '1mo'
        ? startOf(start + 31 * DAY, timeframe)
        : start + (LENGTHS[timeframe] ?? DAY)

export interface MockBar {
    time: string
    open: string
    high: string
    low: string
    close: string
    volume: string
}

/** The bar that starts at a moment, as far as it is known by now. Null when nothing was traded in it. */
function barFrom(
    listing: Listing,
    start: number,
    timeframe: string,
    now: number,
): MockBar | null {
    let from = start
    let to = Math.min(nextStart(start, timeframe), now + 1)
    if (listing.assetClass === 'us_equity') {
        if (timeframe.endsWith('m') || timeframe.endsWith('h')) {
            const hours = hoursOf(dayOf(start))
            from = Math.max(from, hours?.open ?? Infinity)
            to = Math.min(to, hours?.close ?? 0)
        } else if (timeframe === '1d') {
            from = hoursOf(start)?.open ?? Infinity
        }
    }
    if (from >= to) {
        return null
    }
    const symbol = listing.contract ?? listing.symbol
    const prices = Array.from({ length: SAMPLES + 1 }, (_, i) =>
        priceAt(symbol, from + ((to - 1 - from) * i) / SAMPLES),
    )
    const volume =
        (1.5 + noise(start / MINUTE, seedOf(symbol))) *
        Math.sqrt((to - from) / MINUTE) *
        (listing.price > 10_000 ? 3 : 900)

    return {
        time: new Date(start).toISOString(),
        open: String(prices[0]),
        high: String(Math.max(...prices)),
        low: String(Math.min(...prices)),
        close: String(prices.at(-1)),
        volume: volume.toFixed(listing.assetClass === 'crypto' ? 4 : 0),
    }
}

/** A page of bars that ends before a moment, the oldest first, and where the page before it ends. */
export function barsBefore(
    listing: Listing,
    timeframe: string,
    limit: number,
    end = Infinity,
): { bars: MockBar[]; olderEnd: string | null } {
    const now = Date.now()
    const bars: MockBar[] = []
    let start = startOf(Math.min(now, end - 1), timeframe)
    while (bars.length < limit && start >= FIRST_DAY) {
        const bar = barFrom(listing, start, timeframe, now)
        if (bar !== null) {
            bars.unshift(bar)
        }
        start = startOf(start - 1, timeframe)
    }

    return {
        bars,
        olderEnd: start < FIRST_DAY ? null : (bars[0]?.time ?? null),
    }
}

/** The bar that is forming, or null while the market is closed. */
export const barNow = (listing: Listing, timeframe: string): MockBar | null =>
    isTrading(listing)
        ? barFrom(
              listing,
              startOf(Date.now(), timeframe),
              timeframe,
              Date.now(),
          )
        : null

// ------------------------------------------------------------------------------------------------- quotes and options

export function quoteOf(symbol: string) {
    const listing = listingOf(symbol)
    if (listing === undefined) {
        return null
    }
    const last = priceAt(symbol)
    const step = Number(listing.minMove)

    return {
        symbol,
        asset_class: listing.assetClass,
        bid: String(rounded(Math.max(step, last - step), listing)),
        ask: String(rounded(last + step, listing)),
        last: String(last),
        mark: String(last),
        quoted_at: new Date().toISOString(),
        status: 'realtime',
        source: 'mock',
        point_value: listing.pointValue,
        min_move: listing.minMove,
        base_min_move: null,
        account_conversion: null,
    }
}

/** The next Fridays. */
export const expirations = (count = 8) =>
    Array.from({ length: count }, (_, i) => {
        const today = dayOf(Date.now())
        const days = ((12 - new Date(today).getUTCDay()) % 7 || 7) + 7 * i

        return {
            expiration_date: new Date(today + days * DAY)
                .toISOString()
                .slice(0, 10),
            type: 'weekly',
            days_to_expiration: days,
        }
    })

/** The strikes around the price, the lowest first. */
export function strikesOf(
    root: string,
    date: string,
    side: 'call' | 'put',
    count: number,
) {
    const price = priceAt(root)
    const step = price > 400 ? 5 : 2.5
    const first = (Math.round(price / step) - Math.floor(count / 2)) * step

    return Array.from({ length: count }, (_, i) => {
        const strike = first + i * step

        return {
            price: String(strike),
            root,
            symbol: `${root} ${date.slice(2).replaceAll('-', '')}${side === 'call' ? 'C' : 'P'}${strike}`,
        }
    })
}
