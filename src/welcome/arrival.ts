// What is shown once after a sign-in, while the accounts are read: the brokers of the customer light up, then the camera flies into their chart.
import type { ChartStatus } from '../chart/status.ts'
import { Store } from '../traderspost/store.ts'
import type { PlacedCandles } from '../trades/drawing.ts'

/** Long enough to see where one is, and the last broker light up. */
const LOOK_MS = 900
const LAST_BROKER_MS = 600

export interface ArrivingBroker {
    slug: string
    name: string
    isConnected: boolean
}

/** `waiting` for the accounts, `flying` to the chart, `landing` on it, and `over`: the page is all there is. */
export type ArrivalPhase = 'waiting' | 'flying' | 'landing' | 'over'

export class Arrival extends Store {
    phase: ArrivalPhase
    brokers: ArrivingBroker[] = []
    /** Where the candles of the chart are, once they are drawn. */
    candles: () => PlacedCandles | null = () => null
    #from = performance.now() + LOOK_MS

    constructor(isPlaying: boolean) {
        super()
        this.phase = isPlaying ? 'waiting' : 'over'
    }

    /** The brokers the customer has, before anything of them is read. */
    found(brokers: Pick<ArrivingBroker, 'slug' | 'name'>[]): void {
        this.brokers = brokers.map(broker => ({
            ...broker,
            isConnected: false,
        }))
        this.changed()
    }

    connected(slug: string): void {
        this.brokers = this.brokers.map(broker =>
            broker.slug === slug ? { ...broker, isConnected: true } : broker,
        )
        this.#from = Math.max(this.#from, performance.now() + LAST_BROKER_MS)
        this.changed()
    }

    /** The page with the chart is there, behind this. */
    ready(status: ChartStatus, candles: () => PlacedCandles | null): void {
        this.candles = candles
        const stop = status.onChange(() => {
            if (status.problem !== null) {
                this.end()
            }
            if (this.phase === 'over') {
                stop()
            }
        })
        setTimeout(
            () => this.#go('waiting', 'flying'),
            Math.max(0, this.#from - performance.now()),
        )
    }

    land(): void {
        this.#go('flying', 'landing')
    }

    /** It is done, or the person wants to go on, or there is a problem to be seen. */
    end(): void {
        if (this.phase !== 'over') {
            this.phase = 'over'
            this.changed()
        }
    }

    #go(from: ArrivalPhase, to: ArrivalPhase): void {
        if (this.phase === from) {
            this.phase = to
            this.changed()
        }
    }
}
