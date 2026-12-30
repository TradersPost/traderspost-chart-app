import { plural } from '@traderspost/accounts/text'

/** From here on a day comes back in the list with another year. */
const NEXT_YEAR_DAYS = 330

/** The day of an expiration, as short as it can be told from the others. */
export const expirationText = (date: string, days: number): string =>
    new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        ...(days >= NEXT_YEAR_DAYS ? { year: 'numeric' } : {}),
        timeZone: 'UTC',
    }).format(new Date(`${date}T00:00:00Z`))

export const dayText = (date: string): string =>
    new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeZone: 'UTC',
    }).format(new Date(`${date}T00:00:00Z`))

export const awayText = (days: number): string =>
    days === 0 ? 'Today' : plural(days, 'day')
