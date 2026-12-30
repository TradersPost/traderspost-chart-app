// The invented prices of the scene. A wave is how fast it goes, how high, and where it starts. The shader draws with the same ones.
const WAVES = [
    [0.11, 0.33, 0.6],
    [0.27, 0.23, 1.9],
    [0.71, 0.2, 4.1],
    [1.73, 0.15, 2.2],
    [4.9, 0.09, 0.4],
] as const

/** How far the price of the trade goes from its entry, in the units of the scene. */
const REACH = 3.4

/** The height of the trade's own price at a moment that is counted in candles. It never gets to an exit. */
export const heightAt = (at: number): number =>
    REACH *
    WAVES.reduce(
        (sum, [speed, part, phase]) =>
            sum + part * Math.sin(at * speed + phase),
        0,
    )

const glsl = (value: number): string => value.toFixed(4)

/** The same in the shader, where every row behind the trade is a market of its own that moves with those beside it. */
export const PRICE_GLSL = `
float heightAt(float at, float row) {
    float reach = ${glsl(REACH)} * (1.0 + row * 0.06);
    return reach * (${WAVES.map(
        ([speed, part, phase], i) =>
            `${glsl(part)} * sin(at * ${glsl(speed)} + ${glsl(phase)} + row * ${glsl(0.21 + i * 0.17)})`,
    ).join(' + ')});
}`
