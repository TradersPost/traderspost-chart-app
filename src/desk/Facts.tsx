import { Pending } from '../ui/Pending.tsx'
import type { Detail, Figure } from './confirmation.ts'
import styles from './Facts.module.css'

/** The few numbers that matter most, beside each other. */
export const Figures = ({ figures }: { figures: Figure[] }) =>
    figures.length > 0 && (
        <dl className={styles.figures}>
            {figures.map(({ name, value, note = '', way }) => (
                <div key={name}>
                    <dt>{name}</dt>
                    <dd data-way={note === '' ? way : ''}>
                        {value ?? <Pending width="6ch" />}
                    </dd>
                    {note !== '' && (
                        <dd className={styles.note} data-way={way}>
                            {note ?? <Pending />}
                        </dd>
                    )}
                </div>
            ))}
        </dl>
    )

/** One below the other, by their names. */
export const Details = ({ details }: { details: Detail[] }) =>
    details.length > 0 && (
        <dl className={styles.details}>
            {details.map(({ name, value, before }) => (
                <div key={name}>
                    <dt>{name}</dt>
                    <dd>
                        {before === undefined ? (
                            (value ?? <Pending width="7ch" />)
                        ) : (
                            <>
                                <s>{before}</s>
                                <span className={styles.to}> to </span>
                                <strong>{value}</strong>
                            </>
                        )}
                    </dd>
                </div>
            ))}
        </dl>
    )
