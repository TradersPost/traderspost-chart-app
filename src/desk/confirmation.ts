import type { Order } from '@traderspost/sdk'
import type { Account } from '../traderspost/accounts.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import { mayHaveBeenSent, messageOf } from '../traderspost/errors.ts'
import { Store } from '../traderspost/store.ts'
import type { Notice } from './notice.ts'

/** A number to decide by. `note` is what it comes to, colored by `way`. */
export interface Figure {
    name: string
    /** Null while it is on its way, as for the note. */
    value: string | null
    note?: string | null
    way?: string
}

/** A detail by its name. With `before` it is a change. */
export interface Detail {
    name: string
    /** Null while it is on its way. */
    value: string | null
    before?: string
}

/** One of several orders or positions. */
export interface Listed {
    one: Order | HeldPosition
    about?: string
    profit?: number | null
}

/** What would happen, as a dry run told it. */
export interface Preview {
    /** What it is about. */
    head?: Order | HeldPosition | null
    /** The rest of it, in a line. */
    about?: string
    /** What matters most, large. */
    figures?: Figure[]
    details?: Detail[]
    /** The orders or positions, when there are several. */
    list?: Listed[]
    warnings?: string[]
    /** Why it cannot be sent. */
    blocked?: string[]
    action: string
    tone: string
}

/** What to say after it was sent: with `problems` when some of it did not go through. */
export interface Told {
    done: string
    problems: string[]
}

export interface Question {
    title: string
    preview: () => Promise<Preview>
    /** What is known of the preview before it is there, for the question to be as large from the start. */
    expected?: Partial<Preview> | undefined
    send: () => Promise<string | Told>
    /** Called when the question is over, whatever the answer. */
    onEnd?: (() => void) | undefined
}

export interface Note {
    kind: 'stop' | 'warn'
    title: string
    texts: string[]
}

/** A question on its way: it is checked, can be sent once, and then there may be something to read before it goes. */
export interface Asked extends Question {
    account: Account
    step: 'checking' | 'ready' | 'sending' | 'over'
    found: Preview | null
    notes: Note[]
}

/** Asks before anything is sent. Each question is sent once at most: after a failure it has to be asked again. */
export class Confirmation extends Store {
    asked: Asked | null = null
    #book: AccountBook
    #notice: Notice

    constructor(book: AccountBook, notice: Notice) {
        super()
        this.#book = book
        this.#notice = notice
    }

    #tell(asked: Asked, change: Partial<Asked>): void {
        Object.assign(asked, change)
        this.changed()
    }

    async ask(account: Account, question: Question): Promise<void> {
        this.close()
        if (this.asked !== null) {
            // The answer to the one before is still on its way.
            question.onEnd?.()

            return
        }
        const asked: Asked = {
            ...question,
            account,
            step: 'checking',
            found: null,
            notes: [],
        }
        this.asked = asked
        this.changed()
        try {
            const found = await question.preview()
            const { warnings = [], blocked = [] } = found
            this.#tell(asked, {
                step: blocked.length > 0 ? 'over' : 'ready',
                found,
                notes: [
                    {
                        kind: 'stop' as const,
                        title: 'This cannot be sent',
                        texts: blocked,
                    },
                    {
                        kind: 'warn' as const,
                        title: 'Before you send it',
                        texts: warnings,
                    },
                ].filter(({ texts }) => texts.length > 0),
            })
        } catch (error) {
            this.#tell(asked, {
                step: 'over',
                notes: [
                    {
                        kind: 'stop',
                        title: 'This could not be checked',
                        texts: [messageOf(error), 'Nothing was sent.'],
                    },
                ],
            })
        }
    }

    /** While it is sent the answer has to be waited for. */
    close(): void {
        const { asked } = this
        if (asked === null || asked.step === 'sending') {
            return
        }
        this.asked = null
        asked.onEnd?.()
        this.changed()
    }

    async send(): Promise<void> {
        const { asked } = this
        // Only what was checked and shown is sent, and only once.
        if (asked?.step !== 'ready') {
            return
        }
        this.#tell(asked, { step: 'sending' })
        try {
            const told = await asked.send()
            const { done, problems } =
                typeof told === 'string' ? { done: told, problems: [] } : told
            if (problems.length > 0) {
                this.#tell(asked, { found: null })
                this.#settle(asked, {
                    kind: 'warn',
                    title: 'Not everything went through',
                    texts: [done, ...problems],
                })

                return
            }
            this.#tell(asked, { step: 'over' })
            this.close()
            this.#notice.say(done)
            if (this.#book.link !== 'live') {
                this.#book.load()
            }
        } catch (error) {
            this.#settle(
                asked,
                mayHaveBeenSent(error)
                    ? {
                          kind: 'warn',
                          title: 'It is not clear if this went through',
                          texts: [
                              messageOf(error),
                              'The broker may have received it. Check your orders and positions before you try again.',
                          ],
                      }
                    : {
                          kind: 'stop',
                          title: 'This was not accepted',
                          texts: [messageOf(error)],
                      },
            )
        }
    }

    /** It is over, and there is something to read before it goes. */
    #settle(asked: Asked, note: Note): void {
        this.#tell(asked, { step: 'over', notes: [note] })
        this.#book.load()
    }
}

/** The outcome of a call for several, of which some can have failed. */
export function outcome(
    done: string,
    {
        stopped,
        failed,
        unknown,
        left,
    }: {
        stopped: boolean
        failed: string[]
        unknown: string[]
        left: string[]
    },
): Told {
    return {
        done,
        problems: [
            ...failed,
            unknown.length > 0
                ? `Not known for ${unknown.join(', ')}: check before you try again.`
                : null,
            left.length > 0 ? `Not tried: ${left.join(', ')}.` : null,
            stopped ? 'It stopped before the end.' : null,
        ].filter(problem => problem !== null),
    }
}
