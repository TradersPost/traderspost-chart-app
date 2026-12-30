import type { ReactNode } from 'react'
import styles from './Table.module.css'

export interface Column<T> {
    /** Its head. That of the buttons is empty. */
    name: string
    isNumber?: boolean
    cell: (row: T) => ReactNode
}

/** A column by its name, for the styles: "Open profit" is `open-profit`. */
const keyOf = (name: string) =>
    name === '' ? 'actions' : name.toLowerCase().replaceAll(' ', '-')

/** A table that is a list of cards on a phone. The roles are written out, as a browser takes such cards for no table by itself. */
export const Table = <T,>({
    columns,
    rows,
    keyOfRow,
    onOpen,
}: {
    columns: Column<T>[]
    rows: T[]
    keyOfRow: (row: T) => string
    /** A click anywhere in a row, but not on something in it. Its ⓘ does the same with a keyboard. */
    onOpen: (row: T) => void
}) => (
    // biome-ignore-start lint/a11y/noRedundantRoles: they are lost with `display`, as said above.
    <table role="table" className={styles.table}>
        <thead role="rowgroup">
            <tr role="row">
                {columns.map(({ name, isNumber = false }) => (
                    <th
                        key={name}
                        scope="col"
                        role="columnheader"
                        data-column={keyOf(name)}
                        data-number={isNumber || undefined}
                    >
                        {name}
                    </th>
                ))}
            </tr>
        </thead>
        <tbody role="rowgroup">
            {rows.map(row => (
                <tr
                    key={keyOfRow(row)}
                    role="row"
                    onClick={({ target }) => {
                        const isOnButton =
                            target instanceof Element &&
                            target.closest('button') !== null
                        // Nor when words in it were selected.
                        if (!isOnButton && !String(getSelection())) {
                            onOpen(row)
                        }
                    }}
                >
                    {columns.map(({ name, isNumber = false, cell }) => (
                        <td
                            key={name}
                            role="cell"
                            data-column={keyOf(name)}
                            data-number={isNumber || undefined}
                        >
                            {cell(row)}
                        </td>
                    ))}
                </tr>
            ))}
        </tbody>
    </table>
    // biome-ignore-end lint/a11y/noRedundantRoles: see above.
)
