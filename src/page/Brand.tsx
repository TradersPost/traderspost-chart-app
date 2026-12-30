import { Logo } from '@traderspost/react'
import styles from './Brand.module.css'

/** The logo, or only its sign where the header is full. */
export const Brand = () => (
    <>
        <Logo className={styles.words ?? ''} />
        <Logo className={styles.sign ?? ''} isIcon />
    </>
)
