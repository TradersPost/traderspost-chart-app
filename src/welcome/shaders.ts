import { PRICE_GLSL } from './price.ts'

export const COLUMNS = 120
export const ROWS = 44
/** What is drawn: the bodies of the candles, their wicks, or the three lines of the trade. */
export const PART = { body: 0, wick: 1, line: 2 } as const

/** Every candle is a box. Which one, where and how high comes from its number, so nothing is sent to the graphics card but the time. */
export const VERTEX = `#version 300 es
precision highp float;
uniform mat4 camera;
uniform float time;
uniform float rise;
uniform int part;
uniform vec4 lines[3];
out vec3 color;
out vec3 place;
out float far;
${PRICE_GLSL}

const vec2 CORNERS[6] = vec2[](
    vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1)
);
const vec3 LIGHT = normalize(vec3(0.35, 0.8, 0.55));

float random(vec2 of) {
    return fract(sin(dot(of, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
    int face = gl_VertexID / 6;
    int axis = face / 2;
    vec2 corner = CORNERS[gl_VertexID % 6];
    vec3 normal = vec3(0);
    normal[axis] = float(face % 2) * 2.0 - 1.0;
    vec3 box = normal;
    box[(axis + 1) % 3] = corner.x;
    box[(axis + 2) % 3] = corner.y;

    vec3 center;
    vec3 size;
    if (part == ${PART.line}) {
        vec4 line = lines[gl_InstanceID];
        center = vec3(-78.5 + 40.0 * rise, line.w, 0);
        size = vec3(40.0, 0.03, 0.03);
        color = line.rgb;
    } else {
        float row = float(gl_InstanceID / ${COLUMNS});
        float index = floor(time) - float(gl_InstanceID % ${COLUMNS});
        float end = min(index + 1.0, time);
        float from = heightAt(index, row);
        float to = heightAt(end, row);
        float high = max(from, to);
        float low = min(from, to);
        if (part == ${PART.wick}) {
            high += random(vec2(index, row)) * 0.5;
            low -= random(vec2(row, index)) * 0.5;
        }
        // The rows come up one behind the other.
        float up = clamp(rise * 2.4 - row / ${ROWS}.0 - (time - index) / 90.0, 0.0, 1.0);
        up = 1.0 - pow(1.0 - up, 3.0);
        float width = part == ${PART.wick} ? 0.03 : 0.27;
        center = vec3(index + 0.5 - time, (high + low) / 2.0, -row * 1.7);
        center.y = mix(-9.0, center.y - (row > 0.0 ? 1.2 : 0.0), up);
        size = vec3(width, max(0.05, (high - low) / 2.0), width) * up;
        bool isUp = to >= from;
        color = row == 0.0
            ? (isUp ? vec3(0.03, 0.72, 0.58) : vec3(0.97, 0.22, 0.29))
            : (isUp ? vec3(0.2, 0.76, 1.0) : vec3(0.03, 0.36, 0.72));
        color *= 0.55 + 0.6 * max(0.0, dot(normal, LIGHT));
        // The tops catch the light, and the valleys are dark.
        if (row > 0.0) {
            color *= 0.68 + 0.6 * smoothstep(-4.0, 4.5, center.y);
        }
    }
    place = center + box * size;
    gl_Position = camera * vec4(place, 1);
    far = gl_Position.w;
}`

/** Far away everything goes into the color of the page. */
export const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 page;
uniform int part;
uniform float fog;
in vec3 color;
in vec3 place;
in float far;
out vec4 result;

void main() {
    // The exits are dashed, as on the chart.
    if (part == ${PART.line} && abs(place.y) > 1.0 && fract(place.x * 1.1) > 0.6) {
        discard;
    }
    float clear = exp(-pow(max(0.0, far - 16.0) / fog, 1.7));
    result = vec4(mix(page, color, clear), 1);
}`
