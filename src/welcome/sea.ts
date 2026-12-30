// The sea of candles that the sign-in and the arrival are drawn with.
import type { PlacedCandles } from '../trades/drawing.ts'
import type { Camera } from './camera.ts'
import { FRAGMENT, FRONT, PART, SEA, VERTEX } from './shaders.ts'

/** The lines of the trade: how high, and in which color. */
export const LINES = {
    profit: { height: 4.6, color: [0.03, 0.72, 0.58] },
    entry: { height: 0, color: [0.2, 0.65, 0.95] },
    loss: { height: -4.6, color: [0.97, 0.22, 0.29] },
} as const
const PAGE = [14 / 255, 20 / 255, 26 / 255] as const

/** How it is drawn at one moment. */
export interface Moment {
    /** Counted in candles. */
    time: number
    /** How far the candles have come up, from 0 to 1. */
    rise: number
    /** How far all but the nearest row is gone, from 0 to 1. */
    fade?: number
    /** How far the nearest row has come to the candles of the chart, from 0 to 1, and where those are. */
    settle?: number
    chart?: PlacedCandles | null
}

export class Sea {
    #gl: WebGL2RenderingContext
    #canvas: HTMLCanvasElement
    #at: (name: string) => WebGLUniformLocation | null

    constructor(
        gl: WebGL2RenderingContext,
        program: WebGLProgram,
        canvas: HTMLCanvasElement,
    ) {
        this.#gl = gl
        this.#canvas = canvas
        this.#at = name => gl.getUniformLocation(program, name)
        // biome-ignore lint/correctness/useHookAtTopLevel: this is WebGL and no hook.
        gl.useProgram(program)
        gl.enable(gl.DEPTH_TEST)
        gl.clearColor(...PAGE, 1)
        gl.uniform3f(this.#at('page'), ...PAGE)
        gl.uniform4fv(
            this.#at('lines'),
            Object.values(LINES).flatMap(({ height, color }) => [
                ...color,
                height,
            ]),
        )
        gl.uniform1f(this.#at('fog'), 40)
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
        for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
            gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST)
        }
    }

    paint(
        camera: Camera,
        { time, rise, fade = 0, settle = 0, chart = null }: Moment,
    ): void {
        const gl = this.#gl
        this.#fit()
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        gl.uniformMatrix4fv(this.#at('camera'), false, camera.matrix)
        gl.uniform1f(this.#at('time'), time)
        gl.uniform1f(this.#at('rise'), rise)
        gl.uniform1f(this.#at('fade'), fade)
        gl.uniform1f(this.#at('settle'), chart === null ? 0 : settle)
        if (chart !== null) {
            this.#place(chart)
        }
        const front = Math.max(FRONT, chart?.candles.length ?? 0)
        this.#rows({ first: 0, columns: front, count: front })
        if (fade < 1) {
            this.#rows({
                first: 1,
                columns: SEA.columns,
                count: SEA.columns * SEA.rows,
            })
            this.#draw(PART.line, Object.keys(LINES).length)
        }
    }

    #rows(rows: { first: number; columns: number; count: number }): void {
        this.#gl.uniform1i(this.#at('first'), rows.first)
        this.#gl.uniform1i(this.#at('columns'), rows.columns)
        this.#draw(PART.body, rows.count)
        this.#draw(PART.wick, rows.count)
    }

    #draw(part: number, count: number): void {
        this.#gl.uniform1i(this.#at('part'), part)
        this.#gl.drawArraysInstanced(this.#gl.TRIANGLES, 0, 36, count)
    }

    /** Tells the graphics card where the candles of the chart are, from -1 to 1 across the canvas. */
    #place({ candles, x, step, body, wick }: PlacedCandles): void {
        const gl = this.#gl
        const { left, top, width, height } =
            this.#canvas.getBoundingClientRect()
        const up = (y: number) => 1 - ((y - top) / height) * 2
        gl.uniform4f(
            this.#at('chart'),
            ((x - left) / width) * 2 - 1,
            (step / width) * 2,
            body / width,
            wick / width,
        )
        gl.uniform1i(this.#at('placed'), candles.length)
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA32F,
            candles.length,
            1,
            0,
            gl.RGBA,
            gl.FLOAT,
            new Float32Array(
                candles.flatMap(({ open, close, high, low }) =>
                    [open, close, high, low].map(up),
                ),
            ),
        )
    }

    #fit(): void {
        const { clientWidth, clientHeight } = this.#canvas
        const ratio = Math.min(2, devicePixelRatio)
        const width = Math.round(clientWidth * ratio)
        const height = Math.round(clientHeight * ratio)
        if (this.#canvas.width !== width || this.#canvas.height !== height) {
            this.#canvas.width = width
            this.#canvas.height = height
        }
        this.#gl.viewport(0, 0, width, height)
    }
}

/** The sea on a canvas, or null where the browser cannot draw it. */
export function seaOn(canvas: HTMLCanvasElement): Sea | null {
    const gl = canvas.getContext('webgl2', { antialias: true })
    const program = gl === null ? null : programOf(gl)

    return gl === null || program === null ? null : new Sea(gl, program, canvas)
}

function programOf(gl: WebGL2RenderingContext): WebGLProgram | null {
    const program = gl.createProgram()
    for (const [type, source] of [
        [gl.VERTEX_SHADER, VERTEX],
        [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
        const shader = gl.createShader(type)
        if (shader === null) {
            return null
        }
        gl.shaderSource(shader, source)
        gl.compileShader(shader)
        gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error(
            `The scene cannot be drawn: ${gl.getProgramInfoLog(program)}`,
        )

        return null
    }

    return program
}
