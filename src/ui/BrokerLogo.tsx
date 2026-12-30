import styles from './BrokerLogo.module.css'
import { logoOf } from './brokers.ts'

/** The logo of a broker, or its first letter when there is none. Its name is always beside it, so a screen reader skips it. */
export function BrokerLogo({
    slug,
    name,
    className = '',
}: {
    slug: string
    name: string
    className?: string
}) {
    const logo = logoOf(slug)

    return (
        <span className={`${styles.logo} ${className}`} aria-hidden="true">
            {logo === undefined ? (
                name.charAt(0).toUpperCase()
            ) : (
                <img src={logo} alt="" />
            )}
        </span>
    )
}
