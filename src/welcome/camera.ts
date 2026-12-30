export type Point = [x: number, y: number, z: number]

const minus = (a: Point, b: Point): Point => [
    a[0] - b[0],
    a[1] - b[1],
    a[2] - b[2],
]
const dot = (a: Point, b: Point): number =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Point, b: Point): Point => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
]
const unit = (a: Point): Point => {
    const length = Math.hypot(...a)

    return [a[0] / length, a[1] / length, a[2] / length]
}

/** An eye in the scene that looks at a point. */
export class Camera {
    /** For the shader, column by column. */
    readonly matrix: Float32Array
    #right: Point
    #up: Point
    #back: Point
    #eye: Point
    #scale: [x: number, y: number]
    /** Where on the screen the point is that it looks at, from -1 to 1. */
    #shift: [x: number, y: number]

    constructor(
        eye: Point,
        target: Point,
        {
            angle,
            aspect,
            shift,
        }: { angle: number; aspect: number; shift: [number, number] },
    ) {
        this.#eye = eye
        this.#shift = shift
        this.#back = unit(minus(eye, target))
        this.#right = unit(cross([0, 1, 0], this.#back))
        this.#up = cross(this.#back, this.#right)
        const zoom = 1 / Math.tan(angle / 2)
        this.#scale = [zoom / aspect, zoom]
        const near = 0.1
        const far = 200
        const depth = (far + near) / (near - far)
        const rows = [
            this.#row(this.#right, this.#scale[0], shift[0]),
            this.#row(this.#up, this.#scale[1], shift[1]),
            [
                ...this.#back.map(part => part * depth),
                -dot(this.#back, eye) * depth + (2 * far * near) / (near - far),
            ],
            [...this.#back.map(part => -part), dot(this.#back, eye)],
        ]
        this.matrix = new Float32Array(
            [0, 1, 2, 3].flatMap(column => rows.map(row => row[column] ?? 0)),
        )
    }

    /** Where a point is on the screen, from -1 to 1. */
    see(point: Point): { x: number; y: number } {
        const from = minus(point, this.#eye)
        const away = -dot(this.#back, from)

        return {
            x:
                (dot(this.#right, from) * this.#scale[0]) / away +
                this.#shift[0],
            y: (dot(this.#up, from) * this.#scale[1]) / away + this.#shift[1],
        }
    }

    #row(axis: Point, scale: number, shift: number): number[] {
        return [
            ...axis.map(
                (part, i) => part * scale - (this.#back[i] ?? 0) * shift,
            ),
            -dot(axis, this.#eye) * scale + dot(this.#back, this.#eye) * shift,
        ]
    }
}
