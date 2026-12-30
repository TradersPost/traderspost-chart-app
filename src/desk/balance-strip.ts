import { byId, el } from '../dom.ts'
import type { Worth } from '../traderspost/balance.ts'
import type { AccountBook } from '../traderspost/book.ts'
import { profitText, signedText, wayOf } from './text.ts'

/** What the account is worth, above its positions. */
export class BalanceStrip {
    strip = byId('balance')
    book: AccountBook

    constructor(book: AccountBook) {
        this.book = book
        book.onChange(() => this.draw())
    }

    draw(): void {
        const { hasAccount, balance } = this.book
        const { state, now } = balance
        this.strip.hidden = !hasAccount
        if (state === 'unreported') {
            this.say('This broker does not report balances')
        } else if (now === null) {
            this.say(
                state === 'failed'
                    ? 'The balances could not be read'
                    : 'Loading balances',
            )
        } else {
            this.show(now, state === 'failed')
        }
        if (state === 'failed') {
            this.strip.append(this.retry())
        }
    }

    say(textContent: string): void {
        this.strip.replaceChildren(el('p', { textContent }))
    }

    show(
        { value, day, dayPercent, open, cash, buyingPower }: Worth,
        isOld: boolean,
    ): void {
        const percent =
            dayPercent === null
                ? ''
                : ` (${dayPercent < 0 ? '−' : '+'}${Math.abs(dayPercent).toFixed(2)}%)`
        const figures: [string, string, (number | null)?][] = [
            ['Account value', signedText(value)],
            ['Open profit', profitText(open), open],
            ['Today', `${profitText(day)}${percent}`, day],
            ['Buying power', signedText(buyingPower)],
            ['Cash', signedText(cash)],
        ]
        this.strip.replaceChildren(
            el(
                'dl',
                {},
                ...figures
                    .filter(([, text]) => text !== '–')
                    .map(([name, textContent, profit]) =>
                        el(
                            'div',
                            {},
                            el('dt', { textContent: name }),
                            el('dd', {
                                textContent,
                                data: { way: wayOf(profit) },
                            }),
                        ),
                    ),
            ),
            ...(isOld ? [el('p', { textContent: 'Not up to date' })] : []),
        )
    }

    retry() {
        const button = el('button', {
            type: 'button',
            className: 'link',
            textContent: 'Try again',
        })
        button.addEventListener('click', () => this.book.balance.load())

        return button
    }
}
