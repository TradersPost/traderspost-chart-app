import type { Order } from '@traderspost/sdk'
import { byId, el } from '../dom.ts'
import type { AccountBook } from '../traderspost/book.ts'
import type {
    Capabilities,
    EditableField,
    OrderChange,
} from '../traderspost/capabilities.ts'
import {
    FIELD_NAMES,
    fieldText,
    fieldValue,
    headOf,
    MODE_NAMES,
} from './text.ts'
import type { Trader } from './trader.ts'

/** The form to change an open order with. It offers what the broker lets change. */
export class OrderEditor {
    dialog = byId<HTMLDialogElement>('edit')
    form = byId<HTMLFormElement>('edit-form')
    order!: Order
    book: AccountBook
    capabilities: Capabilities

    constructor(book: AccountBook, capabilities: Capabilities, trader: Trader) {
        this.book = book
        this.capabilities = capabilities
        byId('edit-no').addEventListener('click', () => this.dialog.close())
        this.form.addEventListener('submit', event => {
            event.preventDefault()
            const change = Object.fromEntries(
                [...new FormData(this.form)]
                    .map(
                        ([field, value]) =>
                            [
                                field as EditableField,
                                String(value).trim(),
                            ] as const,
                    )
                    .filter(
                        ([field, value]) =>
                            value !== fieldValue(this.order, field) &&
                            (field === 'timeInForce' ||
                                Number(value) !==
                                    Number(fieldValue(this.order, field))),
                    ),
            )
            if (Object.keys(change).length === 0) {
                byId('edit-why').textContent = 'Nothing is changed yet.'

                return
            }
            this.dialog.close()
            trader.modify(this.order, change as OrderChange)
        })
    }

    open(order: Order): void {
        this.order = order
        const { account } = this.book
        byId('edit-order').replaceChildren(...headOf(order))
        byId('edit-account').textContent = account.label
        byId('edit-mode').textContent = MODE_NAMES[account.mode] ?? ''
        byId('edit-mode').dataset.mode = account.mode
        byId('edit-why').textContent = ''
        byId('edit-fields').replaceChildren(
            ...this.capabilities.editable(account, order).map(field => {
                const value = fieldValue(order, field)
                const input =
                    field === 'timeInForce'
                        ? el(
                              'select',
                              { name: field },
                              ...[
                                  ...new Set([
                                      value,
                                      ...this.capabilities.durations(
                                          account,
                                          order,
                                      ),
                                  ]),
                              ].map(
                                  one => new Option(fieldText(field, one), one),
                              ),
                          )
                        : el('input', {
                              type: 'text',
                              name: field,
                              value,
                              inputMode: 'decimal',
                              autocomplete: 'off',
                              required: true,
                          })

                return el(
                    'label',
                    { className: 'field' },
                    FIELD_NAMES[field],
                    input,
                )
            }),
        )
        this.dialog.showModal()
        this.form.querySelector('input')?.select()
    }
}
