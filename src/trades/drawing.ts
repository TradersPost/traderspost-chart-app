import type { RendererLayerArgs } from '@luxalgo/vela/plugin'
import { priceText } from '../format.ts'
import {
    ARROW,
    COLORS,
    type Drag,
    type Exit,
    type Fill,
    type Line,
} from './lines.ts'

/** The index of the bar a moment belongs to, or -1 before the first one. */
export function barAt(bars: RendererLayerArgs['bars'], time: number): number {
    let low = 0
    let high = bars.length
    while (low < high) {
        const middle = (low + high) >> 1
        if ((bars[middle]?.time ?? Infinity) <= time) {
            low = middle + 1
        } else {
            high = middle
        }
    }

    return low - 1
}

/** The candles of the chart as they are in the window, in pixels, the newest first. */
export interface PlacedCandles {
    candles: { open: number; close: number; high: number; low: number }[]
    /** The middle of the newest, and how far apart they are. */
    x: number
    step: number
    /** How wide they are. */
    body: number
    wick: number
}

/** The candles that are in view, or null when the last one is not. */
export function placeCandles(
    { bars, coords, scale, bounds }: RendererLayerArgs,
    { left, top }: { left: number; top: number },
): PlacedCandles | null {
    const { from, to } = coords.visibleLogicalRange()
    const last = bars.length - 1
    if (last < 0 || last > to || scale.max <= scale.min) {
        return null
    }
    const y = (price: number) => top + coords.priceToY(price, scale, bounds)

    return {
        candles: bars
            .slice(Math.max(0, Math.floor(from)))
            .reverse()
            .map(({ open, close, high, low }) => ({
                open: y(open),
                close: y(close),
                high: y(high),
                low: y(low),
            })),
        x: left + coords.logicalToX(last),
        step: coords.pxPerBar(),
        // As Vela draws them.
        body: Math.max(1, Math.floor(coords.bodySpacing() * 0.7)),
        wick: 1,
    }
}

/** Where a label or a button was drawn, and what it is for. */
interface Part extends Drag {
    left: number
    right: number
    y: number
    exit?: Exit
    /** Where the line of the label is. */
    lineY?: number
}
export type Handle = Part

/** A button to start an order with. */
interface Add {
    y: number
    price: number
    isPointed: boolean
    /** Shows its price too, where no crosshair does. */
    isLine: boolean
}

type Ctx = CanvasRenderingContext2D
type Button = { left: number; y: number; isPointed: boolean }
type Point = { x: number; y: number }

export function pill(
    ctx: Ctx,
    {
        text,
        left,
        y,
        color,
    }: { text: string; left: number; y: number; color: string },
): number {
    const width = ctx.measureText(text).width + 12
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(left, y - 9, width, 18, 4)
    ctx.fill()
    ctx.fillStyle = COLORS.text
    ctx.fillText(text, left + 6, y)

    return left + width
}

export const EXIT_WIDTH = 22

/** The button that cancels an order or closes a position. */
export function drawExit(ctx: Ctx, { left, y, isPointed }: Button): void {
    ctx.fillStyle = isPointed ? COLORS.down : COLORS.card
    ctx.strokeStyle = isPointed ? COLORS.down : COLORS.line
    ctx.beginPath()
    ctx.roundRect(left, y - 9, EXIT_WIDTH, 18, 4)
    ctx.fill()
    ctx.stroke()
    const x = left + EXIT_WIDTH / 2
    ctx.save()
    ctx.strokeStyle = COLORS.text
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x - 3.5, y - 3.5)
    ctx.lineTo(x + 3.5, y + 3.5)
    ctx.moveTo(x + 3.5, y - 3.5)
    ctx.lineTo(x - 3.5, y + 3.5)
    ctx.stroke()
    ctx.restore()
}

/** The button with what else can be done with a position. */
export function drawMore(ctx: Ctx, { left, y, isPointed }: Button): void {
    ctx.fillStyle = isPointed ? COLORS.order : COLORS.card
    ctx.strokeStyle = isPointed ? COLORS.order : COLORS.line
    ctx.beginPath()
    ctx.roundRect(left, y - 9, EXIT_WIDTH, 18, 4)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = COLORS.text
    for (const dot of [-5, 0, 5]) {
        ctx.beginPath()
        ctx.arc(left + EXIT_WIDTH / 2 + dot, y, 1.4, 0, 2 * Math.PI)
        ctx.fill()
    }
}

/** The button at the prices that starts an order at the one it is on. */
export function drawAdd(
    ctx: Ctx,
    { y, price, isPointed, isLine }: Add,
    { coords }: RendererLayerArgs,
): Part {
    const part = {
        exit: { add: price },
        left: coords.width - EXIT_WIDTH - 2,
        right: coords.width - 2,
        y,
    }
    if (isLine) {
        ctx.strokeStyle = COLORS.order
        ctx.setLineDash([2, 3])
        ctx.beginPath()
        ctx.moveTo(0, Math.round(y) + 0.5)
        ctx.lineTo(coords.width, Math.round(y) + 0.5)
        ctx.stroke()
        ctx.setLineDash([])
        const text = priceText(price)
        // A thumb needs more than the button.
        part.left -= ctx.measureText(text).width + 14
        pill(ctx, { text, left: part.left, y, color: COLORS.order })
    }
    const left = part.right - EXIT_WIDTH
    const x = left + EXIT_WIDTH / 2
    ctx.fillStyle = isPointed || isLine ? COLORS.order : COLORS.card
    ctx.strokeStyle = COLORS.order
    ctx.beginPath()
    ctx.roundRect(left, y - 9, EXIT_WIDTH, 18, 4)
    ctx.fill()
    ctx.stroke()
    ctx.save()
    ctx.strokeStyle = COLORS.text
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x - 4, y)
    ctx.lineTo(x + 4, y)
    ctx.moveTo(x, y - 4)
    ctx.lineTo(x, y + 4)
    ctx.stroke()
    ctx.restore()

    return part
}

/** Where the button that starts an order is: at the price that was tapped, or else at the pointer. */
export function addAt(
    { canAdd, tapped }: { canAdd: boolean; tapped: number | null },
    { coords, scale, bounds, cursor }: RendererLayerArgs,
): Add | null {
    const isLine = tapped !== null
    const y =
        (isLine ? coords.priceToY(tapped, scale, bounds) : cursor?.y) ??
        -Infinity
    const isIn = y > bounds.top + 9 && y < bounds.top + bounds.height - 9

    return canAdd && isIn
        ? {
              y,
              isLine,
              price: tapped ?? coords.yToPrice(y, scale, bounds),
              isPointed:
                  !isLine &&
                  cursor !== null &&
                  cursor.x >= coords.width - EXIT_WIDTH - 2 &&
                  cursor.x <= coords.width,
          }
        : null
}

/** Whether a point is on a part of a label. */
export const isOnPart = ({ left, right, y }: Part, point: Point): boolean =>
    point.x >= left && point.x <= right && Math.abs(point.y - y) <= 10

/** The lines with their labels at the left, clear of the newest bars. One out of view is told at the edge, and labels never cover each other. */
export function drawLines(
    ctx: Ctx,
    lines: Line[],
    { coords, scale, bounds, cursor }: RendererLayerArgs,
): Part[] {
    const handles: Part[] = []
    const top = bounds.top + 40
    const bottom = bounds.top + bounds.height - 12
    const placed = lines
        .map(line => ({
            ...line,
            labelY: 0,
            y: coords.priceToY(line.price, scale, bounds) + (line.offset ?? 0),
        }))
        .sort((a, b) => a.y - b.y)
    let free = top
    for (const line of placed) {
        line.labelY = Math.max(free, Math.min(line.y, bottom))
        free = line.labelY + 20
    }
    let limit = bottom
    for (const line of placed.toReversed()) {
        line.labelY = Math.min(line.labelY, limit)
        limit = line.labelY - 20
    }
    for (const line of placed) {
        const {
            y,
            labelY,
            isDashed,
            color,
            text,
            profit,
            handle,
            exit,
            more = null,
            isGhost,
        } = line
        const isAbove = y < bounds.top
        const isBelow = y > bounds.top + bounds.height
        if (!isAbove && !isBelow && !isGhost) {
            ctx.strokeStyle = color
            ctx.setLineDash(isDashed ? [5, 4] : [])
            ctx.beginPath()
            ctx.moveTo(0, Math.round(y) + 0.5)
            ctx.lineTo(coords.width, Math.round(y) + 0.5)
            ctx.stroke()
            ctx.setLineDash([])
        }
        const arrow = isGhost ? '' : isAbove ? '↑ ' : isBelow ? '↓ ' : ''
        const end = pill(ctx, {
            text: `${arrow}${text}`,
            left: 8,
            y: labelY,
            color,
        })
        let next = end + 2
        // Before the profit, whose width changes with the price: a button must not move under the pointer.
        for (const [button, draw] of [
            [exit, drawExit],
            [more, drawMore],
        ] as const) {
            if (!button) {
                continue
            }
            const part = {
                exit: button,
                left: next,
                right: next + EXIT_WIDTH,
                y: labelY,
            }
            draw(ctx, {
                ...part,
                isPointed: cursor !== null && isOnPart(part, cursor),
            })
            handles.push(part)
            next = part.right + 2
        }
        if (profit !== null) {
            pill(ctx, { ...profit, left: next, y: labelY })
        }
        if (handle) {
            handles.push({
                ...handle,
                left: 8,
                right: end,
                y: labelY,
                lineY: Math.max(
                    bounds.top,
                    Math.min(y, bounds.top + bounds.height),
                ),
            })
        }
    }

    return handles
}

/** An arrow on the chart, and the fills it stands for. */
interface Mark extends Point {
    fills: Fill[]
}

/** An arrow under the bar for what was bought in it and one above it for what was sold. Returns where they are, for the pointer. */
export function drawFills(
    ctx: Ctx,
    fills: Fill[],
    { bars, coords, scale, bounds }: RendererLayerArgs,
): Mark[] {
    const marks = new Map<
        string,
        { index: number; isBuy: boolean; fills: Fill[] }
    >()
    for (const fill of fills) {
        const index = barAt(bars, fill.time)
        // Before the first bar that is loaded, or after the newest one closed without another.
        if (index < 0) {
            continue
        }
        const key = `${index}${fill.isBuy}`
        marks.set(key, {
            index,
            isBuy: fill.isBuy,
            fills: [...(marks.get(key)?.fills ?? []), fill],
        })
    }
    const drawn: Mark[] = []
    for (const { index, isBuy, fills: here } of marks.values()) {
        const x = coords.logicalToX(index)
        const bar = bars[index]
        if (bar === undefined || x < 0 || x > coords.width) {
            continue
        }
        const edge = coords.priceToY(isBuy ? bar.low : bar.high, scale, bounds)
        const way = isBuy ? 1 : -1
        const tip = edge + way * ARROW.gap
        const base = tip + way * ARROW.height
        if (tip < bounds.top || tip > bounds.top + bounds.height) {
            continue
        }
        ctx.fillStyle = isBuy ? COLORS.up : COLORS.down
        ctx.strokeStyle = COLORS.text
        ctx.beginPath()
        ctx.moveTo(x, tip)
        ctx.lineTo(x - ARROW.width / 2, base)
        ctx.lineTo(x + ARROW.width / 2, base)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        drawn.push({ x, y: (tip + base) / 2, fills: here })
    }

    return drawn
}

export const MOST_FILLS_TOLD = 8

export function drawCard(
    ctx: Ctx,
    { x, y, fills }: Mark,
    { coords, bounds }: RendererLayerArgs,
): void {
    const when = new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'medium',
    })
    const rows = [...fills]
        .sort((a, b) => a.time - b.time)
        .slice(0, MOST_FILLS_TOLD)
        .map(fill => `${fill.text} · ${when.format(fill.time)}`)
    if (fills.length > MOST_FILLS_TOLD) {
        rows.push(`and ${fills.length - MOST_FILLS_TOLD} more`)
    }
    const width = Math.max(...rows.map(r => ctx.measureText(r).width)) + 16
    const height = rows.length * 18 + 10
    const left = Math.max(4, Math.min(x + 12, coords.width - width - 4))
    const top = Math.max(
        bounds.top + 4,
        Math.min(y - height / 2, bounds.top + bounds.height - height - 4),
    )
    ctx.fillStyle = COLORS.card
    ctx.strokeStyle = COLORS.line
    ctx.beginPath()
    ctx.roundRect(left, top, width, height, 6)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = COLORS.text
    for (const [i, row] of rows.entries()) {
        ctx.fillText(row, left + 8, top + 14 + i * 18)
    }
}
