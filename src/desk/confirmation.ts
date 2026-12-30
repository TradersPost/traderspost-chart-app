import { byId, el } from '../dom.ts'
import type { Account } from '../traderspost/accounts.ts'
import type { AccountBook } from '../traderspost/book.ts'
import { mayHaveBeenSent, messageOf } from '../traderspost/errors.ts'
import { MODE_NAMES, type Parts, type Row } from './text.ts'

/** A number to decide by. `note` is what it comes to, colored by `way`. */
export interface Figure {
    name: string
    value: string
    note?: string
    way?: string
}

/** What would happen, as a dry run told it. */
export interface Preview {
    /** What it is about. */
    head?: Parts | null
    /** The rest of it, in a line. */
    about?: string
    /** What matters most, large. */
    figures?: (Figure | null)[]
    /** Its details by name. */
    rows?: Row[]
    /** The orders or positions, when there are several. */
    list?: Parts[]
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
    send: () => Promise<string | Told>
    /** Called when the question is over, whatever the answer. */
    onEnd?: (() => void) | undefined
}

type Note = [kind: string, title: string, texts: string[]]

/** Asks before anything is sent. Each question is sent once at most: after a failure it has to be asked again. */
export class Confirmation {
    dialog = byId<HTMLDialogElement>('confirm')
    book: AccountBook
    asked: Pick<Question, 'send'> | undefined
    isSending = false

    constructor(book: AccountBook) {
        this.book = book
        byId('confirm-no').addEventListener('click', () => this.dialog.close())
        byId('confirm-yes').addEventListener('click', () => this.send())
        // While it is sent the answer has to be waited for.
        this.dialog.addEventListener('cancel', event => {
            if (this.isSending) {
                event.preventDefault()
            }
        })
    }

    async ask(
        account: Account,
        { title, preview, send, onEnd = () => {} }: Question,
    ): Promise<void> {
        const asked = { send }
        this.asked = asked
        this.dialog.addEventListener('close', onEnd, { once: true })
        this.isSending = false
        byId('confirm-yes').removeAttribute('aria-busy')
        this.dialog.dataset.tone = ''
        byId('confirm-title').textContent = title
        byId('confirm-account').textContent = account.label
        byId('confirm-mode').textContent = MODE_NAMES[account.mode] ?? ''
        byId('confirm-mode').dataset.mode = account.mode
        byId('confirm-real').hidden = true
        byId('confirm-body').replaceChildren(
            el('p', {
                className: 'busy',
                textContent: 'Checking with the broker',
            }),
        )
        byId('confirm-notes').replaceChildren()
        byId('confirm-yes').hidden = true
        byId<HTMLButtonElement>('confirm-no').disabled = false
        byId('confirm-no').textContent = 'Go back'
        this.dialog.showModal()
        try {
            const found = await preview()
            if (asked !== this.asked || !this.dialog.open) {
                return
            }
            const { warnings = [], blocked = [], action, tone } = found
            const isBlocked = blocked.length > 0
            this.show(found)
            this.note(
                ['stop', 'This cannot be sent', blocked],
                ['warn', 'Before you send it', warnings],
            )
            byId('confirm-real').hidden = isBlocked || account.mode !== 'live'
            byId('confirm-yes').textContent = action
            byId('confirm-yes').dataset.tone = tone
            this.dialog.dataset.tone = isBlocked ? '' : tone
            byId<HTMLButtonElement>('confirm-yes').disabled = false
            byId('confirm-yes').hidden = isBlocked
            byId('confirm-no').textContent = isBlocked ? 'Close' : 'Go back'
        } catch (error) {
            if (asked === this.asked) {
                byId('confirm-body').replaceChildren()
                byId('confirm-no').textContent = 'Close'
                this.note([
                    'stop',
                    'This could not be checked',
                    [messageOf(error), 'Nothing was sent.'],
                ])
            }
        }
    }

    show({
        head = null,
        about = '',
        figures = [],
        rows = [],
        list = [],
    }: Preview): void {
        const shown = figures.filter(figure => figure !== null)
        byId('confirm-body').replaceChildren(
            ...[
                head === null ? null : el('p', { className: 'head' }, ...head),
                about === ''
                    ? null
                    : el('p', { className: 'about', textContent: about }),
                shown.length === 0
                    ? null
                    : el(
                          'dl',
                          { className: 'figures' },
                          ...shown.map(({ name, value, note = '', way = '' }) =>
                              el(
                                  'div',
                                  {},
                                  el('dt', { textContent: name }),
                                  el('dd', {
                                      textContent: value,
                                      data: { way: note === '' ? way : '' },
                                  }),
                                  note === ''
                                      ? null
                                      : el('dd', {
                                            className: 'note-of',
                                            textContent: note,
                                            data: { way },
                                        }),
                              ),
                          ),
                      ),
                rows.length === 0
                    ? null
                    : el(
                          'dl',
                          { className: 'rows' },
                          ...rows
                              .filter(row => row !== null)
                              .map(([name, ...value]) =>
                                  el(
                                      'div',
                                      {},
                                      el('dt', { textContent: name }),
                                      el('dd', {}, ...value),
                                  ),
                              ),
                      ),
                list.length === 0
                    ? null
                    : el(
                          'ul',
                          {},
                          ...list.map(parts => el('li', {}, ...parts)),
                      ),
            ].filter(part => part !== null),
        )
    }

    /** One without texts is left out. */
    note(...notes: Note[]): void {
        byId('confirm-notes').replaceChildren(
            ...notes
                .filter(([, , texts]) => texts.length > 0)
                .map(([kind, title, texts]) =>
                    el(
                        'div',
                        { className: 'note', data: { kind } },
                        el('strong', { textContent: title }),
                        ...texts.map(textContent => el('p', { textContent })),
                    ),
                ),
        )
    }

    /** It is over, and there is something to read before the dialog goes. */
    settle(...note: Note): void {
        this.isSending = false
        byId('confirm-real').hidden = true
        byId('confirm-yes').hidden = true
        byId<HTMLButtonElement>('confirm-no').disabled = false
        byId('confirm-no').textContent = 'Close'
        this.note(note)
        byId('confirm-no').focus()
        this.book.load()
    }

    async send(): Promise<void> {
        if (this.asked === undefined) {
            return
        }
        const { send } = this.asked
        this.isSending = true
        byId<HTMLButtonElement>('confirm-yes').disabled = true
        byId<HTMLButtonElement>('confirm-no').disabled = true
        byId('confirm-yes').textContent = 'Sending'
        byId('confirm-yes').setAttribute('aria-busy', 'true')
        try {
            const told = await send()
            const { done, problems } =
                typeof told === 'string' ? { done: told, problems: [] } : told
            if (problems.length > 0) {
                byId('confirm-body').replaceChildren()
                this.settle('warn', 'Not everything went through', [
                    done,
                    ...problems,
                ])

                return
            }
            this.isSending = false
            this.dialog.close()
            tell(done)
            if (this.book.link !== 'live') {
                this.book.load()
            }
        } catch (error) {
            if (mayHaveBeenSent(error)) {
                this.settle('warn', 'It is not clear if this went through', [
                    messageOf(error),
                    'The broker may have received it. Check your orders and positions before you try again.',
                ])
            } else {
                this.settle('stop', 'This was not accepted', [messageOf(error)])
            }
        }
    }
}

/** Says what was done, for a while. */
export let quiet: ReturnType<typeof setTimeout> | undefined
export function tell(text: string): void {
    byId('notice').textContent = text
    clearTimeout(quiet)
    quiet = setTimeout(() => {
        byId('notice').textContent = ''
    }, 10_000)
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
