import type { Balance, Worth } from '@traderspost/accounts'
import { profitText, signedText, wayOf } from '@traderspost/accounts/text'
import { Pending } from '@traderspost/react'
import styles from './BalanceStrip.module.css'

/** What the account is worth, above its positions. */
export function BalanceStrip({ balance }: { balance: Balance }) {
    const { state, now } = balance

    return (
        <div className={styles.strip}>
            {state === 'unreported' ? (
                <p>This broker does not report balances</p>
            ) : now === null && state === 'failed' ? (
                <p>The balances could not be read</p>
            ) : (
                <Figures worth={now} />
            )}
            {state === 'failed' && (
                <>
                    {now !== null && <p>Not up to date</p>}
                    <button
                        type="button"
                        className="tp-link"
                        onClick={() => balance.load()}
                    >
                        Try again
                    </button>
                </>
            )}
        </div>
    )
}

const NAMES = [
    'Account value',
    'Open profit',
    'Today',
    'Buying power',
    'Cash',
] as const

function Figures({
    worth,
}: {
    /** Null while it is read. */
    worth: Worth | null
}) {
    if (worth === null) {
        return (
            <dl aria-busy>
                {NAMES.map(name => (
                    <div key={name}>
                        <dt>{name}</dt>
                        <dd>
                            <Pending width="9ch" />
                        </dd>
                    </div>
                ))}
            </dl>
        )
    }
    const { value, day, dayPercent, open, cash, buyingPower } = worth
    const percent =
        dayPercent === null
            ? ''
            : ` (${dayPercent < 0 ? '−' : '+'}${Math.abs(dayPercent).toFixed(2)}%)`
    const figures: [
        name: (typeof NAMES)[number],
        text: string,
        profit?: number | null,
    ][] = [
        ['Account value', signedText(value)],
        ['Open profit', profitText(open), open],
        ['Today', `${profitText(day)}${percent}`, day],
        ['Buying power', signedText(buyingPower)],
        ['Cash', signedText(cash)],
    ]

    return (
        <dl>
            {figures
                .filter(([, text]) => text !== '–')
                .map(([name, text, profit]) => (
                    <div key={name}>
                        <dt>{name}</dt>
                        <dd data-way={wayOf(profit)}>{text}</dd>
                    </div>
                ))}
        </dl>
    )
}
