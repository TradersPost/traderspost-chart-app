import { Pending } from '../ui/Pending.tsx'
import styles from './Facts.module.css'

/** A number to decide by. `note` is what it comes to, colored by `way`. */
interface Figure {
    name: string
    /** Null while it is on its way, as for the note. */
    value: string | null
    note?: string | null
    way?: string
}

/** A detail by its name. With `before` it is a change. */
export interface Detail {
    name: string
    /** Null while it is on its way. */
    value: string | null
    before?: string
}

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
