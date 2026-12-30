// The way of the camera from above the sea of candles to right in front of them, where they become the candles of the chart.
import type { Arrival } from './arrival.ts'
import { Camera, type Point } from './camera.ts'
import type { Sea } from './sea.ts'

const CANDLE_MS = 2_400
const FLIGHT_MS = 1_350
const LANDING_MS = 700
/** How long the camera hovers for a chart that is late. After that the scene only fades out. */
const PATIENCE_MS = 1_500

type Curve = [Point, Point, Point, Point]
/** Down from the view of the sign-in, close along the candles, and back until they are seen from the front. */
const EYE: Curve = [
    [9, 6.5, 18],
    [6, 0.5, 0.5],
    [-30, -2.5, -4],
    [-26, 0, 30],
]
const TARGET: Curve = [
    [-7, 0.4, -4],
    [-24, 0, -6],
    [-34, 0, -4],
    [-26, 0, 0],
]

const clamped = (part: number): number => Math.max(0, Math.min(1, part))
const smooth = (part: number): number => {
    const at = clamped(part)

    return at * at * (3 - 2 * at)
}

function along([a, b, c, d]: Curve, at: number): Point {
    const rest = 1 - at
    const on = (axis: 0 | 1 | 2) =>
        rest ** 3 * a[axis] +
        3 * rest ** 2 * at * b[axis] +
        3 * rest * at ** 2 * c[axis] +
        at ** 3 * d[axis]

    return [on(0), on(1), on(2)]
}

/** Flies as `arrival` says, and tells it of the landing. Gives how to stop. */
export function fly(
    sea: Sea,
    canvas: HTMLCanvasElement,
    arrival: Arrival,
): () => void {
    const began = performance.now()
    let left = 0
    let landed = 0
    let frame = 0
    const draw = (now: number) => {
        frame = requestAnimationFrame(draw)
        if (arrival.phase === 'flying' && left === 0) {
            left = now
        }
        const flown = left === 0 ? 0 : clamped((now - left) / FLIGHT_MS)
        const chart = left === 0 ? null : arrival.candles()
        // The candles begin to settle before the camera is quite there.
        if (landed === 0 && flown > 0.72) {
            if (chart !== null || now - left > FLIGHT_MS + PATIENCE_MS) {
                landed = now
                arrival.land()
            }
        }
        const landing = landed === 0 ? 0 : (now - landed) / LANDING_MS
        const drift = (now - began) / 1_000
        const turn = smooth(flown)
        const eye = along(EYE, turn)
        const hover = 1 - turn
        sea.paint(
            new Camera(
                [
                    eye[0] - drift * 0.5 * hover,
                    eye[1] + Math.sin(drift * 0.8) * 0.25 * hover,
                    eye[2] - drift * 0.4 * hover,
                ],
                along(TARGET, turn),
                {
                    // Wider in the middle, which feels faster.
                    angle: 0.75 + Math.sin(turn * Math.PI) * 0.55,
                    aspect: canvas.clientWidth / canvas.clientHeight,
                    shift: [0.14 * hover, -0.4 * hover],
                },
            ),
            {
                // No new candle comes while they look for their places.
                time: 400 + ((left || now) - began) / CANDLE_MS,
                rise: 1,
                fade: smooth((flown - 0.6) / 0.4),
                settle: clamped(landing),
                chart,
            },
        )
        // Then it only has to fade, which shows the same candles in the chart.
        canvas.style.opacity = String(1 - clamped((landing - 1) * 3))
        if (landing > 1.34) {
            arrival.end()
        }
    }
    draw(began)

    return () => cancelAnimationFrame(frame)
}
