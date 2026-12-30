// The positions, orders and fills of the account on the chart, and what is done with them there: drag, cancel, close and start an order.
import type { Vela } from '@luxalgo/vela'
import {
    registerNativeIndicator,
    registerRendererLayer,
} from '@luxalgo/vela/plugin'
import type { Order } from '@traderspost/sdk'
import type { Place } from '../desk/menus.ts'
import type { Draft, DraftPrice } from '../desk/order-rules.ts'
import type { Instrument } from '../traderspost/accounts.ts'
import type { AccountBook, HeldPosition } from '../traderspost/book.ts'
import type { EditableField, OrderChange } from '../traderspost/capabilities.ts'
import { isWorking, keyOfPosition } from '../traderspost/orders.ts'
import { type Measured, profitAt } from '../traderspost/profit.ts'
import {
    addAt,
    drawAdd,
    drawCard,
    drawFills,
    drawLines,
    type Handle,
    isOnPart,
    type PlacedCandles,
    placeCandles,
} from './drawing.ts'
import {
    type Exit,
    entryLines,
    exitLines,
    type Fill,
    FONT,
    fillOf,
    keyOfExit,
    type Line,
    orderLines,
    positionLine,
} from './lines.ts'

const LAYER = 'account-trading'

/** What is on the chart now. */
interface Shown {
    lines: Line[]
    fills: Fill[]
    /** Whether an order can be started. */
    canAdd: boolean
    tapped: number | null
}

type PointerPlace = Pick<PointerEvent, 'clientX' | 'clientY'>
type Priced = Pick<Instrument, 'symbol' | 'assetClass'>

/** What the prices of an order are stepped by: its own, when it has any. */
export type Stepped = Priced & Pick<Order, 'limitPrice' | 'stopPrice'>

const textOf = (value: number | null): string | null =>
    value === null ? null : String(value)

export interface OverlayOptions {
    /** Whether the broker takes a change of this field. */
    canEdit: (order: Order, field: EditableField) => boolean
    /** The step the prices of an order go in. */
    minMove: (order: Stepped) => number
    /** Asks to send a change. Without one the label was only clicked. */
    onEdit: (order: Order, change: OrderChange | null) => void
    /** Asks to cancel an order or to close a position. */
    onExit: (what: { order: Order } | { position: HeldPosition }) => void
    /** Whether something else can be done with a position, and what offers that. */
    hasMore: (position: HeldPosition) => boolean
    onMore: (position: HeldPosition, at: Place) => void
    /** The order that is being written, or null. */
    draft: () => (Draft & { entry: number }) | null
    /** Changes one of its prices, or takes it away. */
    setDraft: (name: DraftPrice, price: number | null) => void
    /** Lets the person type it. */
    askDraft: (name: DraftPrice) => void
    /** What a move of 1 is worth, or null when that is not known. */
    pointValue: () => number | null
    /** Whether an order can be started, and what offers those for a price. */
    canAdd: () => boolean
    onAdd: (price: number, at: Place) => void
}

/** Where the labels that can be dragged are, as they were last drawn. */
let drawnNow: {
    canvas: HTMLCanvasElement | null
    handles: Handle[]
    priceAt: (y: number) => number
    candles: () => PlacedCandles | null
} = { canvas: null, handles: [], priceAt: () => 0, candles: () => null }

registerRendererLayer({
    id: LAYER,
    placement: 'above-data',
    repaintOnCursor: true,
    create: () => {
        let canvas: HTMLCanvasElement | null = null

        return {
            mount: mounted => {
                canvas = mounted
            },
            render: args => {
                const ctx = canvas?.getContext('2d')
                if (canvas === null || !ctx) {
                    return
                }
                ctx.setTransform(1, 0, 0, 1, 0, 0)
                ctx.clearRect(0, 0, canvas.width, canvas.height)
                const {
                    lines = [],
                    fills = [],
                    canAdd = false,
                    tapped = null,
                } = (args.data ?? {}) as Partial<Shown>
                const { coords, bounds, bars, cursor } = args
                if (bars.length === 0) {
                    drawnNow.handles = []
                    drawnNow.candles = () => null

                    return
                }
                ctx.setTransform(coords.dpr, 0, 0, coords.dpr, 0, 0)
                ctx.save()
                ctx.beginPath()
                ctx.rect(0, bounds.top, coords.width, bounds.height)
                ctx.clip()
                ctx.font = FONT
                ctx.textBaseline = 'middle'
                ctx.lineWidth = 1
                const drawn = drawFills(ctx, fills, args)
                const add = addAt({ canAdd, tapped }, args)
                const shown = canvas
                drawnNow = {
                    canvas,
                    candles: () =>
                        placeCandles(args, shown.getBoundingClientRect()),
                    handles: [
                        ...drawLines(ctx, lines, args),
                        ...(add === null ? [] : [drawAdd(ctx, add, args)]),
                    ],
                    priceAt: y => coords.yToPrice(y, args.scale, bounds),
                }
                const pointed =
                    cursor === null
                        ? undefined
                        : drawn.find(
                              ({ x, y }) =>
                                  Math.hypot(cursor.x - x, cursor.y - y) < 12,
                          )
                if (pointed !== undefined) {
                    drawCard(ctx, pointed, args)
                }
                ctx.restore()
            },
        }
    },
})

/** Keeps what the account does in the charted symbol on the chart. */
export class TradeOverlay {
    book: AccountBook
    shown: Shown = { lines: [], fills: [], canAdd: false, tapped: null }
    isOn = true
    pushes = new Set<() => void>()
    /** The order price that is being moved, until the change is sent or given up. */
    moved: {
        order: Order
        field: 'stopPrice' | 'limitPrice'
        price: number
    } | null = null
    /** The price that was tapped on a touch screen, which has no pointer for the button to follow. */
    tapped: number | null = null
    #on: OverlayOptions

    constructor(book: AccountBook, options: OverlayOptions) {
        this.book = book
        this.#on = options
        const { pushes } = this
        const latest = () => this.shown
        registerNativeIndicator({
            type: LAYER,
            title: 'Your trades',
            paneHint: 'price',
            overlay: true,
            legend: false,
            inputsSchema: () => [],
            defaultInputs: () => ({}),
            create: () => {
                let push = () => {}

                return {
                    start: context => {
                        push = () => context.pushData(latest())
                        pushes.add(push)
                        push()
                    },
                    onBars: () => {},
                    onViewport: () => {},
                    setInputs: () => {},
                    suspend: () => {},
                    resume: () => push(),
                    stop: () => pushes.delete(push),
                }
            },
        })
        book.onChange(() => this.draw())
    }

    /** Where the candles are, once the chart has some. */
    candles(): PlacedCandles | null {
        return drawnNow.candles()
    }

    handleAt({ clientX, clientY }: PointerPlace): Handle | undefined {
        const { canvas, handles } = drawnNow
        if (canvas === null) {
            return undefined
        }
        const { left, top } = canvas.getBoundingClientRect()

        return handles.find(handle =>
            isOnPart(handle, { x: clientX - left, y: clientY - top }),
        )
    }

    /** What an exit button is for as it is now, or undefined when that is over. */
    exitNow({ order, position, draft, add, more }: Exit): Exit | undefined {
        if (more !== undefined) {
            const now = this.exitNow({ position: more })?.position

            return now === undefined ? undefined : { more: now }
        }
        if (add !== undefined) {
            return { add }
        }
        if (draft !== undefined) {
            return { draft }
        }
        if (order !== undefined) {
            const now = this.book.orders.get(order.id ?? '')

            return now !== undefined && isWorking(now)
                ? { order: now }
                : undefined
        }
        if (position === undefined) {
            return undefined
        }
        const now = this.book.positions.get(keyOfPosition(position))

        return now === undefined ? undefined : { position: now }
    }

    /** The labels take the pointer before Vela does, which would scroll the chart. Gives how to stop that. */
    listen(stage: HTMLElement): () => void {
        const gone = new AbortController()
        const { signal } = gone
        let from: {
            handle: Handle
            y: number
            isMoved: boolean
            before: number | null
        } | null = null
        let tap: PointerEvent | null = null
        stage.addEventListener(
            'pointermove',
            event => {
                if (from === null) {
                    const handle = this.handleAt(event)
                    stage.dataset.pointer =
                        handle === undefined
                            ? ''
                            : handle.exit
                              ? 'exit'
                              : 'order'
                }
            },
            { capture: true, signal },
        )
        for (const name of [
            'pointerdown',
            'mousedown',
            'touchstart',
        ] as const) {
            stage.addEventListener(
                name,
                (event: PointerEvent | MouseEvent | TouchEvent) => {
                    const place = 'touches' in event ? event.touches[0] : event
                    const handle =
                        place === undefined ? undefined : this.handleAt(place)
                    if (handle === undefined && from === null) {
                        if (event instanceof PointerEvent) {
                            // A second finger zooms.
                            tap =
                                event.pointerType === 'touch' && event.isPrimary
                                    ? event
                                    : null
                        }

                        return
                    }
                    event.stopPropagation()
                    event.preventDefault()
                    if (
                        handle !== undefined &&
                        event instanceof PointerEvent &&
                        event.button === 0
                    ) {
                        from = {
                            handle,
                            y: event.clientY,
                            isMoved: false,
                            before:
                                handle.draft === undefined
                                    ? null
                                    : (this.#on.draft()?.[handle.draft] ??
                                      null),
                        }
                    }
                },
                { capture: true, passive: false, signal },
            )
        }
        const move = (event: PointerEvent) => {
            if (from === null || from.handle.exit) {
                return
            }
            const moved = event.clientY - from.y
            // A hand that shakes is not a drag.
            from.isMoved ||= Math.abs(moved) > 4
            if (from.isMoved) {
                const { order, field, lineY = 0, draft } = from.handle
                if (draft !== undefined) {
                    this.#on.setDraft(
                        draft,
                        this.exitAt(
                            from.handle,
                            drawnNow.priceAt(lineY + moved),
                        ),
                    )

                    return
                }
                if (order === undefined || field === undefined) {
                    return
                }
                const step = this.#on.minMove(order)
                const price = drawnNow.priceAt(lineY + moved)
                this.moved = {
                    order,
                    field,
                    price: Math.max(
                        step,
                        Number((Math.round(price / step) * step).toFixed(10)),
                    ),
                }
                this.draw()
            }
        }
        const end = (isDone: boolean, event: PointerEvent | null) => {
            if (from === null) {
                if (tap !== null && isDone && event !== null) {
                    this.tap(tap, event)
                }
                tap = null

                return
            }
            const { handle, isMoved, before } = from
            from = null
            if (handle.exit) {
                // Leaving the button before letting go takes the click back.
                const isSame =
                    event !== null &&
                    keyOfExit(this.handleAt(event)?.exit) ===
                        keyOfExit(handle.exit)
                const now =
                    isDone && isSame ? this.exitNow(handle.exit) : undefined
                const at = { x: event?.clientX ?? 0, y: event?.clientY ?? 0 }
                if (now?.add !== undefined) {
                    this.#on.onAdd(this.stepped(now.add), at)
                } else if (now?.more !== undefined) {
                    this.#on.onMore(now.more, at)
                } else if (now?.draft !== undefined) {
                    this.#on.setDraft(now.draft, null)
                } else if (now?.order !== undefined) {
                    this.#on.onExit({ order: now.order })
                } else if (now?.position !== undefined) {
                    this.#on.onExit({ position: now.position })
                }

                return
            }
            if (handle.draft !== undefined) {
                if (!isDone) {
                    this.#on.setDraft(handle.draft, before)
                } else if (!isMoved) {
                    this.#on.askDraft(handle.draft)
                }

                return
            }
            const order = this.book.orders.get(handle.order?.id ?? '')
            if (isDone && order !== undefined && isWorking(order)) {
                this.#on.onEdit(
                    order,
                    isMoved && this.moved !== null
                        ? { [this.moved.field]: String(this.moved.price) }
                        : null,
                )
            } else {
                this.putBack()
            }
        }
        window.addEventListener('pointermove', move, { signal })
        window.addEventListener('pointerup', event => end(true, event), {
            signal,
        })
        window.addEventListener('pointercancel', event => end(false, event), {
            signal,
        })
        window.addEventListener(
            'keydown',
            event => {
                if (event.key === 'Escape' && from !== null) {
                    // It gives up the drag, and not the order form too.
                    event.stopPropagation()
                    end(false, null)
                }
            },
            { capture: true, signal },
        )

        return () => gone.abort()
    }

    /** Puts the button at the price that was tapped, or takes it away again. */
    tap(from: PointerPlace, { clientX, clientY }: PointerPlace): void {
        const isStill =
            Math.hypot(clientX - from.clientX, clientY - from.clientY) < 8
        if (!isStill || drawnNow.canvas === null) {
            return
        }
        const { left, top, right, bottom } =
            drawnNow.canvas.getBoundingClientRect()
        const isIn =
            clientX > left &&
            clientX < right &&
            clientY > top &&
            clientY < bottom
        const price = isIn ? drawnNow.priceAt(clientY - top) : null
        this.tapped =
            this.tapped === null && price !== null ? this.stepped(price) : null
        this.draw()
    }

    untap(): void {
        this.tapped = null
        this.draw()
    }

    /** A price of the charted symbol in the steps its orders go in. */
    stepped(price: number): number {
        const { symbol, assetClass } = this.book.ticker
        const step = this.#on.minMove({
            symbol,
            assetClass,
            limitPrice: null,
            stopPrice: null,
        })

        return Number(
            (Math.max(1, Math.round(price / step)) * step).toFixed(10),
        )
    }

    /** The price a line of the new order is dragged to: an exit stays on its own side of the entry, and the entry between its exits. */
    exitAt(
        { isUp, entry = 0, step = 0.01, between }: Handle,
        price: number,
    ): number {
        if (between !== undefined) {
            const kept = Math.min(
                Math.max(price, between.low + step),
                between.high - step,
            )

            return Number(
                (Math.max(1, Math.round(kept / step)) * step).toFixed(10),
            )
        }
        const steps = Math.round(price / step)
        // A hair less than a step, so that an entry on a step counts as on it.
        const own = isUp
            ? Math.floor(entry / step + 1e-6) + 1
            : Math.ceil(entry / step - 1e-6) - 1
        const kept = isUp ? Math.max(steps, own) : Math.min(steps, own)

        return Number((Math.max(1, kept) * step).toFixed(10))
    }

    /** The line goes where the order is. */
    putBack(): void {
        this.moved = null
        this.draw()
    }

    addTo(chart: Vela): void {
        chart.addNativeIndicator(LAYER)
    }

    toggle(isOn: boolean): void {
        this.isOn = isOn
        this.draw()
    }

    draw(): void {
        const { book } = this
        const isCharted = ({ symbol, assetClass }: Priced) =>
            this.isOn &&
            symbol === book.ticker?.symbol &&
            assetClass === book.ticker.assetClass
        const orders = [...book.orders.values()].filter(isCharted)
        const draft = this.#on.draft()
        const worth = (position: Measured) => (price: number) =>
            profitAt(
                {
                    ...position,
                    pointValue:
                        position.pointValue ?? textOf(this.#on.pointValue()),
                },
                price,
            )
        const step =
            draft === null
                ? 0.01
                : this.#on.minMove({
                      ...draft,
                      limitPrice: String(draft.entry),
                      stopPrice: null,
                  })
        this.shown = {
            canAdd: this.#on.canAdd(),
            tapped: this.tapped,
            lines: [
                ...[...book.positions.values()]
                    .filter(isCharted)
                    .filter(p => p.averageEntryPrice != null)
                    .map(p =>
                        positionLine(p, book.profitOf(p), {
                            hasMore: this.#on.hasMore(p),
                            canTrade: book.account.canTrade,
                        }),
                    ),
                ...orders
                    .filter(isWorking)
                    .map(order =>
                        this.moved !== null && order.id === this.moved.order.id
                            ? {
                                  ...order,
                                  [this.moved.field]: String(this.moved.price),
                              }
                            : order,
                    )
                    .flatMap(order => {
                        const exited = book.exitedBy(order)

                        return orderLines(order, {
                            canTrade: book.account.canTrade,
                            canEdit: field => this.#on.canEdit(order, field),
                            exited,
                            profitAt:
                                exited === null ? () => null : worth(exited),
                        })
                    }),
                ...(draft === null
                    ? []
                    : [
                          ...entryLines(draft, step),
                          ...(draft.hasExits
                              ? exitLines(draft, {
                                    step,
                                    profitAt: worth({
                                        ...draft,
                                        quantity: String(draft.quantity),
                                        side:
                                            draft.side === 'buy'
                                                ? 'long'
                                                : 'short',
                                        averageEntryPrice: String(draft.entry),
                                        valueCurrency: 'USD',
                                    }),
                                })
                              : []),
                      ]),
            ],
            fills: orders
                .filter(
                    order =>
                        order.filledAt !== null &&
                        order.averageFillPrice !== null,
                )
                .map(fillOf),
        }
        for (const push of this.pushes) {
            push()
        }
    }
}
