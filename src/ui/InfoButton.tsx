import type { ComponentProps } from 'react'
import styles from './InfoButton.module.css'

/** The ⓘ that opens the details of something. `label` says of what. */
export const InfoButton = ({
    label,
    ...rest
}: { label: string } & ComponentProps<'button'>) => (
    <button
        type="button"
        className={styles.info}
        title="Details"
        aria-label={`Details: ${label}`}
        aria-haspopup="dialog"
        {...rest}
    >
        <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 7.3v3.6M8 4.9v.2" />
        </svg>
    </button>
)
