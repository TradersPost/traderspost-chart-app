// The scene behind the sign-in: a sea of markets, and one trade that stands out in it. All of it is invented, and it only decorates.
import { priceText } from '@traderspost/accounts/text'
import { Camera, type Point } from './camera.ts'
import { heightAt } from './price.ts'
import { LINES, type Sea, seaOn } from './sea.ts'

const CANDLE_MS = 2_400
const RISE_MS = 2_600
const DIVE_MS = 1_400
const ENTRY = 5_840
const eased = (part: number): number => 1 - (1 - Math.min(1, part)) ** 3
const priceOf = (height: number): string => priceText(ENTRY + height * 9.5)

/** Where the scene goes in the page. */
export interface SceneParts {
    canvas: HTMLCanvasElement
    /** What holds the labels, which are held at the end of their lines. */
    labels: HTMLElement
    label: Record<keyof typeof LINES | 'price', HTMLElement>
}

/** Shows the scene, or gives null where the browser cannot. */
export function showScene(parts: SceneParts): Scene | null {
    const sea = seaOn(parts.canvas)

    return sea === null ? null : new Scene(sea, parts)
}

export class Scene {
    #parts: SceneParts
    #gone = new AbortController()
    #sea: Sea
    #still = matchMedia('(prefers-reduced-motion: reduce)')
    #frame = 0
    #began = 0
    #last = 0
    /** Where the pointer is, and the way the camera has gone after it. */
    #pointer = { x: 0, y: 0 }
    #lean = { x: 0, y: 0 }
    #isDiving = false
    #depth = 0

    constructor(sea: Sea, parts: SceneParts) {
        this.#sea = sea
        this.#parts = parts
    }

    /** Starts it, and gives how to stop. */
    start(): () => void {
        const { signal } = this.#gone
        this.#began = performance.now()
        this.#last = this.#began
        const again = () => {
            cancelAnimationFrame(this.#frame)
            this.#draw(performance.now())
        }
        const size = new ResizeObserver(again)
        size.observe(this.#parts.canvas)
        this.#still.addEventListener('change', again, { signal })
        addEventListener(
            'pointermove',
            ({ clientX, clientY }) => {
                this.#pointer = {
                    x: (clientX / innerWidth) * 2 - 1,
                    y: (clientY / innerHeight) * 2 - 1,
                }
            },
            { signal },
        )

        return () => {
            this.#gone.abort()
            size.disconnect()
            cancelAnimationFrame(this.#frame)
        }
    }

    dive(isIn: boolean): void {
        this.#isDiving = isIn
    }

    #draw(now: number): void {
        const isStill = this.#still.matches
        const passed = now - this.#began
        const since = Math.min(100, now - this.#last)
        this.#last = now
        if (!isStill) {
            const follow = 1 - Math.exp(-since / 350)
            this.#lean.x += (this.#pointer.x - this.#lean.x) * follow
            this.#lean.y += (this.#pointer.y - this.#lean.y) * follow
            const step = since / DIVE_MS
            this.#depth = Math.max(
                0,
                Math.min(1, this.#depth + (this.#isDiving ? step : -step)),
            )
            this.#frame = requestAnimationFrame(next => this.#draw(next))
        }
        const time = 400 + (isStill ? 0.6 : passed / CANDLE_MS)
        const rise = isStill ? 1 : eased(passed / RISE_MS)
        const camera = this.#look(rise)
        this.#sea.paint(camera, { time, rise })
        this.#label(camera, time, rise)
    }

    /** The camera comes down from above while the candles come up, and goes in between them on a dive. */
    #look(rise: number): Camera {
        const { clientWidth: width, clientHeight: height } = this.#parts.canvas
        const isTall = width < 800
        const from = 1 - rise
        const dive = this.#depth ** 2 * (3 - 2 * this.#depth)
        const { x, y } = this.#lean
        const eye: Point = [
            9 + x * 2.2 - from * 6 - dive * 11,
            6.5 - y * 1.8 + from * 14 - dive * 6,
            (isTall ? 26 : 18) + from * 10 - dive * 19,
        ]
        const target: Point = [-7 - dive * 14, 0.4 - dive * 2, -4 - dive * 20]

        return new Camera(eye, target, {
            angle: 0.75 + dive * 0.7,
            aspect: width / height,
            // The words are on the left, or below on a phone.
            shift: isTall ? [0.2, 0.12] : [0.34 * (1 - dive), 0.02],
        })
    }

    /** The names of the lines are text of the page, held at the end of each line. */
    #label(camera: Camera, time: number, rise: number): void {
        const { labels, label } = this.#parts
        for (const [name, { height }] of Object.entries(LINES)) {
            this.#place(
                label[name as keyof typeof LINES],
                camera.see([1.7, height, 0]),
            )
        }
        const price = heightAt(time)
        label.price.textContent = priceOf(price)
        this.#place(label.price, camera.see([1.7, price, 0]))
        labels.style.opacity = String(
            Math.max(0, rise * 4 - 3) * (1 - this.#depth),
        )
    }

    #place(label: HTMLElement, { x, y }: { x: number; y: number }): void {
        const { clientWidth: width, clientHeight: height } = this.#parts.canvas
        label.style.transform = `translate(${((x + 1) / 2) * width}px, ${((1 - y) / 2) * height}px) translateY(-50%)`
    }
}
