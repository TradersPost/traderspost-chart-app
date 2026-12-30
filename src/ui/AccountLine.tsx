import type { Account } from '../traderspost/accounts.ts'
import styles from './AccountLine.module.css'
import { BrokerLogo } from './BrokerLogo.tsx'

const MODE_NAMES: Record<string, string> = { live: 'Live', paper: 'Paper' }

/** The account something is done in, and whether that is with real money. */
export const AccountLine = ({
    account: { label, mode, broker, brokerSlug },
}: {
    account: Account
}) => (
    <div className={styles.line}>
        <BrokerLogo slug={brokerSlug} name={broker} />
        <span>{label}</span>
        <span className={styles.mode} data-mode={mode}>
            {MODE_NAMES[mode] ?? mode}
        </span>
    </div>
)
