/** The element of the page with this id. It is in index.html, so it is there. */
export const byId = <T extends HTMLElement = HTMLElement>(id: string): T =>
    document.getElementById(id) as T

type Child = Node | string | null

/** An element with its properties and children. */
export function el<K extends keyof HTMLElementTagNameMap>(
    name: K,
    properties: Partial<Omit<HTMLElementTagNameMap[K], 'children'>> & {
        data?: Record<string, string | undefined>
    } = {},
    ...children: Child[]
): HTMLElementTagNameMap[K] {
    const { data = {}, ...rest } = properties
    const node = Object.assign(document.createElement(name), rest)
    Object.assign(node.dataset, data)
    node.append(...children.filter(child => child !== null))

    return node
}
