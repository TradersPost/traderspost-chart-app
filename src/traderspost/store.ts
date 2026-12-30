/** Something that changes, and tells those who asked to know. It is plain TypeScript: `useStore` in `src/ui` is what React reads it with. */
export class Store {
    /** Goes up with each change. */
    version = 0
    #listeners = new Set<() => void>()

    /** Calls `listener` after each change, and gives how to stop that. */
    readonly onChange = (listener: () => void): (() => void) => {
        this.#listeners.add(listener)

        return () => {
            this.#listeners.delete(listener)
        }
    }

    changed(): void {
        this.version++
        for (const listener of this.#listeners) {
            listener()
        }
    }
}
