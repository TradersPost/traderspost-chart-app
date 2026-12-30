import type { Balance, Worth } from '../traderspost/balance.ts'
import styles from './BalanceStrip.module.css'
import { profitText, signedText, wayOf } from './text.ts'

/** What the account is worth, above its positions. */
export function BalanceStrip({ balance }: { balance: Balance }) {
    const { state, now } = balance

    return (
        <div className={styles.strip}>
            {state === 'unreported' ? (
                <p>This broker does not report balances</p>
            ) : now === null ? (
                <p>
                    {state === 'failed'
                        ? 'The balances could not be read'
                        : 'Loading balances'}
                </p>
            ) : (
                <Figures worth={now} />
            )}
            {state === 'failed' && (
                <>
                    {now !== null && <p>Not up to date</p>}
                    <button
                        type="button"
                        className="link"
                        onClick={() => balance.load()}
                    >
                        Try again
                    </button>
                </>
            )}
        </div>
    )
}

function Figures({
    worth: { value, day, dayPercent, open, cash, buyingPower },
}: {
    worth: Worth
}) {
    const percent =
        dayPercent === null
            ? ''
            : ` (${dayPercent < 0 ? '−' : '+'}${Math.abs(dayPercent).toFixed(2)}%)`
    const figures: [name: string, text: string, profit?: number | null][] = [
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
