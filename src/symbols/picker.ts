import { market } from '../chart/market.ts'
import { byId } from '../dom.ts'
import type { Instrument } from '../traderspost/accounts.ts'
import { CLASS_NAMES, search } from './search.ts'

/** The symbol box: suggestions while typing, and the asset class comes with the one picked. */
export function symbolPicker(onPick: (row: Instrument) => void): void {
    const input = byId<HTMLInputElement>('symbol')
    const list = byId('suggestions')
    let rows: Instrument[] = []
    let active = 0
    let asked = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const close = () => {
        clearTimeout(timer)
        asked++
        list.hidden = true
        input.setAttribute('aria-expanded', 'false')
        input.removeAttribute('aria-activedescendant')
    }
    const pick = (row: Instrument) => {
        close()
        input.blur()
        onPick(row)
    }
    const draw = () => {
        list.replaceChildren(
            ...rows.map((row, index) => {
                const item = document.createElement('li')
                item.id = `suggestion-${index}`
                item.role = 'option'
                item.setAttribute('aria-selected', String(index === active))
                for (const [name = '', text = ''] of [
                    ['symbol', row.symbol],
                    [
                        'about',
                        row.root ? `${row.root}: ${row.about}` : row.about,
                    ],
                    ['class', CLASS_NAMES[row.assetClass] ?? row.assetClass],
                ]) {
                    const part = document.createElement('span')
                    part.className = name
                    part.textContent = text
                    item.append(part)
                }
                // Before the box loses the focus, which closes the list.
                item.addEventListener('pointerdown', event => {
                    event.preventDefault()
                    pick(row)
                })

                return item
            }),
        )
        if (rows.length === 0) {
            const none = document.createElement('li')
            none.className = 'none'
            none.textContent = `Nothing in ${market.account.label} starts with “${input.value.trim()}”. Another account may have it.`
            list.append(none)
        }
        list.hidden = false
        input.setAttribute('aria-expanded', 'true')
        input.setAttribute('aria-activedescendant', `suggestion-${active}`)
        list.children[active]?.scrollIntoView({ block: 'nearest' })
    }
    const suggest = async (text: string) => {
        const mine = ++asked
        try {
            const found = await search(text)
            if (mine === asked) {
                rows = found
                active = 0
                draw()
            }

            return found
        } catch (error) {
            console.error(error)

            return []
        }
    }
    input.addEventListener('focus', () => {
        input.select()
        suggest('')
    })
    input.addEventListener('input', () => {
        clearTimeout(timer)
        // What is on its way is for what was typed before.
        asked++
        rows = []
        timer = setTimeout(() => suggest(input.value), 120)
    })
    input.addEventListener('blur', () => {
        close()
        input.value = market.ticker.symbol
    })
    input.addEventListener('keydown', async event => {
        if (event.key === 'Escape') {
            input.blur()
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (rows.length > 0) {
                const step = event.key === 'ArrowDown' ? 1 : -1
                active = (active + step + rows.length) % rows.length
                draw()
            }
        } else if (event.key === 'Enter') {
            event.preventDefault()
            clearTimeout(timer)
            // Typed faster than the suggestions came.
            const row = rows[active] ?? (await suggest(input.value))[0]
            if (row !== undefined) {
                pick(row)
            }
        }
    })
}
