import { expect, test, vi } from 'vitest'
import { strikeRows } from '../src/desk/chain.ts'

vi.mock('../src/traderspost/client.ts', () => ({ traderspost: {} }))

test('a put is beside the call of the same strike and root', () => {
    const option = (symbol: string, price: string, root: string) => ({
        symbol,
        price,
        root,
    })
    const rows = strikeRows(
        [option('c1', '5000', 'SPX'), option('c2', '5000', 'SPXW')],
        [option('p2', '5000', 'SPXW')],
    )

    expect(rows.map(({ name, put }) => [name, put?.symbol])).toEqual([
        ['5,000 SPX', undefined],
        ['5,000 SPXW', 'p2'],
    ])
})
