import type { TickerAssetClass } from '@traderspost/sdk'

export const tradesWithStocks = (
    assetClass: TickerAssetClass | undefined,
): boolean =>
    ['us_equity', 'option', 'index', 'index_options'].includes(assetClass ?? '')

/** The clock of New York, which every market here goes by. */
export function newYork(at = new Date()): {
    weekday: string
    date: string
    minutes: number
} {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/New_York',
            hourCycle: 'h23',
            weekday: 'short',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        })
            .formatToParts(at)
            .map(({ type, value }) => [type, value]),
    )

    return {
        weekday: parts.weekday ?? '',
        date: `${parts.year}-${parts.month}-${parts.day}`,
        minutes: Number(parts.hour) * 60 + Number(parts.minute),
    }
}

/**
 * Whether the market of the symbol trades now: 'open', 'pre', 'post' or 'closed'. The API has no market calendar yet, so a holiday is
 * known by its missing day, and an early close is not known.
 */
export function marketNow(
    assetClass: TickerAssetClass | undefined,
    lastDay: string | undefined,
): 'open' | 'pre' | 'post' | 'closed' {
    const { weekday, date, minutes } = newYork()
    if (assetClass === 'crypto') {
        return 'open'
    }
    if (tradesWithStocks(assetClass)) {
        if (['Sat', 'Sun'].includes(weekday)) {
            return 'closed'
        }
        if (minutes >= 570 && minutes < 960) {
            // The day has no bar in its first minutes.
            const isHoliday =
                minutes >= 585 && lastDay !== undefined && lastDay !== date

            return isHoliday ? 'closed' : 'open'
        }
        if (minutes >= 240 && minutes < 570) {
            return 'pre'
        }

        return minutes >= 960 && minutes < 1200 ? 'post' : 'closed'
    }
    // Futures and forex: from Sunday evening to Friday 17:00, and futures rest for an hour each day.
    const isWeekend =
        weekday === 'Sat' ||
        (weekday === 'Fri' && minutes >= 1020) ||
        (weekday === 'Sun' && minutes < 1080)
    const isBreak =
        assetClass === 'futures' && minutes >= 1020 && minutes < 1080

    return isWeekend || isBreak ? 'closed' : 'open'
}
