import { Store } from '../traderspost/store.ts'

const SHOWN_MS = 10_000

/** What was done, said for a while. */
export class Notice extends Store {
    text = ''
    #timer: ReturnType<typeof setTimeout> | undefined

    say(text: string): void {
        clearTimeout(this.#timer)
        this.text = text
        this.changed()
        if (text !== '') {
            this.#timer = setTimeout(() => this.say(''), SHOWN_MS)
        }
    }
}
