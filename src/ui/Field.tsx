import type { ComponentProps, ReactNode } from 'react'
import styles from './Field.module.css'

/** A field below its name. */
export const Field = ({
    label,
    children,
}: {
    label: string
    children: ReactNode
}) => (
    // biome-ignore lint/a11y/noLabelWithoutControl: the field is in `children`.
    <label className={styles.field}>
        {label}
        {children}
    </label>
)

/** A number that is typed. It stays text, as a price is sent the way it was written. */
export const NumberField = ({
    label,
    ...input
}: { label: string } & ComponentProps<'input'>) => (
    <Field label={label}>
        <input type="text" inputMode="decimal" autoComplete="off" {...input} />
    </Field>
)

export const SelectField = ({
    label,
    options,
    ...select
}: {
    label: string
    options: [value: string, text: string][]
} & ComponentProps<'select'>) => (
    <Field label={label}>
        <select {...select}>
            {options.map(([value, text]) => (
                <option key={value} value={value}>
                    {text}
                </option>
            ))}
        </select>
    </Field>
)

export const Check = ({
    label,
    className = '',
    ...input
}: { label: string } & ComponentProps<'input'>) => (
    <label className={`${styles.check} ${className}`}>
        <input type="checkbox" {...input} />
        {label}
    </label>
)
