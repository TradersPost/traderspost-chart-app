import type { ComponentProps } from 'react'
import styles from './CloseButton.module.css'

/** The × of a form or a dialog. `label` says what it closes. */
export const CloseButton = ({
    label,
    ...rest
}: { label: string } & ComponentProps<'button'>) => (
    <button type="button" className={styles.close} aria-label={label} {...rest}>
        ×
    </button>
)
