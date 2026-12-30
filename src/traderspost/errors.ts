import {
    ApiError,
    type Order,
    TradersPostError,
    ValidationError,
} from '@traderspost/sdk'

/** The broker took longer than a chart waits for it. */
export class LateError extends Error {}

/** It was not sent, as what it was asked for is over. */
export class NotSentError extends Error {}

/** The broker got it and said no. */
export class RejectedError extends Error {}

/** What the broker answered to an order. It can take the call and still reject the order. */
export function accepted<T extends { order: Order }>(answer: T): T {
    const { status, rejectReason } = answer.order
    if (status === 'rejected') {
        throw new RejectedError(
            rejectReason ?? 'The broker rejected the order.',
        )
    }

    return answer
}

/** What went wrong, for a person: the fields the API names are in its errors. */
export function messageOf(error: unknown): string {
    if (error instanceof ValidationError && error.errors.length > 0) {
        return error.errors.map(({ message }) => message).join(' ')
    }
    if (
        error instanceof ApiError ||
        error instanceof NotSentError ||
        error instanceof RejectedError
    ) {
        return error.message
    }

    return 'No answer came back.'
}

/** An answer that never came, or a failure behind the API, does not tell whether the broker got it. */
export const mayHaveBeenSent = (error: unknown): boolean =>
    error instanceof TradersPostError
        ? error.outcomeUnknown
        : !(error instanceof NotSentError || error instanceof RejectedError)

/** Whether a broker may answer the next time: it was late, down, or behind an API that had no answer from it. */
export const isAwayNow = (error: unknown): boolean =>
    error instanceof LateError ||
    (error instanceof ApiError && (error.status ?? 0) >= 500)

export const isUnknownSymbol = (error: unknown): boolean =>
    error instanceof ApiError && error.status === 422

/** The customer has to connect the broker again. */
export const needsReconnect = (error: unknown): boolean =>
    error instanceof ApiError && error.problem?.kind === 'authentication_failed'

export const hasCode = (error: unknown, code: string): boolean =>
    error instanceof ApiError && error.code === code
