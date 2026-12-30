import type { OrderChange } from '@traderspost/accounts'
import { FIELD_NAMES, fieldText, fieldValue } from '@traderspost/accounts/text'
import { changeOf } from '@traderspost/orders'
import type { Order } from '@traderspost/sdk'
import { type SubmitEvent, useEffect, useRef, useState } from 'react'
import { AccountLine } from '../ui/AccountLine.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { NumberField, SelectField } from '../ui/Field.tsx'
import type { Desk } from './desk.ts'
import styles from './OrderEditor.module.css'
import { Head } from './parts.tsx'

/** The form to change an open order with. It offers what the broker lets change. */
export function OrderEditor({
    order,
    desk: { book, capabilities },
    onChange,
    onClose,
}: {
    order: Order
    desk: Pick<Desk, 'book' | 'capabilities'>
    onChange: (change: OrderChange) => void
    onClose: () => void
}) {
    const [why, setWhy] = useState('')
    const form = useRef<HTMLFormElement>(null)
    const { account } = book
    useEffect(() => form.current?.querySelector('input')?.select(), [])
    const submit = (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        const values = [...new FormData(event.currentTarget)].map(
            ([field, value]): [string, string] => [field, String(value)],
        )
        const change = changeOf(order, values)
        if (change === null) {
            setWhy('Nothing is changed yet.')
        } else {
            onChange(change)
        }
    }

    return (
        <Dialog id="edit" aria-labelledby="edit-title" onClose={onClose}>
            <form ref={form} onSubmit={submit}>
                <h2 id="edit-title">Edit order</h2>
                <AccountLine account={account} />
                <p className={`head ${styles.head}`}>
                    <Head one={order} />
                </p>
                <div className={styles.fields}>
                    {capabilities.editable(account, order).map(field => {
                        const value = fieldValue(order, field)
                        const shared = {
                            label: FIELD_NAMES[field],
                            name: field,
                            defaultValue: value,
                        }

                        return field === 'timeInForce' ? (
                            <SelectField
                                key={field}
                                {...shared}
                                options={[
                                    ...new Set([
                                        value,
                                        ...capabilities.durations(
                                            account,
                                            order,
                                        ),
                                    ]),
                                ].map(one => [one, fieldText(field, one)])}
                            />
                        ) : (
                            <NumberField key={field} {...shared} required />
                        )
                    })}
                </div>
                <p className={styles.why} role="alert">
                    {why}
                </p>
                <div className="actions">
                    <button type="button" onClick={onClose}>
                        Go back
                    </button>
                    <button type="submit" className="main">
                        Review change
                    </button>
                </div>
            </form>
        </Dialog>
    )
}
