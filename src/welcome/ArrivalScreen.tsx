import { type CSSProperties, useEffect, useRef } from 'react'
import { BrokerLogo } from '../ui/BrokerLogo.tsx'
import { useStore } from '../ui/use-store.ts'
import styles from './ArrivalScreen.module.css'
import type { Arrival } from './arrival.ts'
import { fly } from './flight.ts'
import { seaOn } from './sea.ts'

/** More of them would be too small on a screen. */
const MOST = 8
/** Any of these goes on to the chart at once. */
const SKIPS = ['pointerdown', 'keydown', 'wheel'] as const

/** Over the page, right after a sign-in: the brokers of the customer over the market, and the flight into the chart. */
export function ArrivalScreen({ arrival }: { arrival: Arrival }) {
    useStore(arrival)

    return arrival.phase === 'over' ? null : <Playing arrival={arrival} />
}

function Playing({ arrival }: { arrival: Arrival }) {
    const canvas = useRef<HTMLCanvasElement>(null)
    const { phase, brokers } = arrival
    const shown = brokers.slice(0, MOST)
    useEffect(() => {
        const sea = canvas.current === null ? null : seaOn(canvas.current)
        if (canvas.current === null || sea === null) {
            arrival.end()

            return
        }
        const gone = new AbortController()
        for (const name of SKIPS) {
            addEventListener(name, () => arrival.end(), {
                capture: true,
                passive: true,
                signal: gone.signal,
            })
        }
        const stop = fly(sea, canvas.current, arrival)

        return () => {
            gone.abort()
            stop()
        }
    }, [arrival])

    return (
        <>
            <canvas ref={canvas} className={styles.scene} />
            {phase === 'landing' && <PriceLine arrival={arrival} />}
            <div className={styles.words} data-phase={phase} role="status">
                <p className={styles.title}>
                    Your&nbsp;brokers, on&nbsp;one&nbsp;chart.
                </p>
                <ul className={styles.brokers}>
                    {shown.map(({ slug, name, isConnected }, index) => (
                        <Broker
                            key={slug}
                            slug={slug}
                            name={name}
                            isConnected={isConnected}
                            isLeaving={phase !== 'waiting'}
                            index={index}
                            count={shown.length}
                        />
                    ))}
                </ul>
            </div>
        </>
    )
}

/** Goes across to the last price, where the chart has its own line from then on. */
function PriceLine({ arrival }: { arrival: Arrival }) {
    const [last] = arrival.candles()?.candles ?? []

    return (
        last !== undefined && (
            <span
                className={styles.line}
                style={{ top: last.close }}
                data-way={last.close <= last.open ? 'up' : 'down'}
            />
        )
    )
}

function Broker({
    slug,
    name,
    isConnected,
    isLeaving,
    index,
    count,
}: {
    slug: string
    name: string
    isConnected: boolean
    isLeaving: boolean
    index: number
    count: number
}) {
    const item = useRef<HTMLLIElement>(null)
    useEffect(() => {
        if (isLeaving && item.current !== null) {
            flyToMenu(item.current, index)
        }
    }, [isLeaving, index])
    // From -1 to 1 along the arc.
    const place = count === 1 ? 0 : (index / (count - 1)) * 2 - 1

    return (
        <li
            ref={item}
            className={styles.broker}
            style={{ '--place': place, '--index': index } as CSSProperties}
            data-connected={isConnected || undefined}
        >
            <BrokerLogo slug={slug} name={name} className={styles.logo ?? ''} />
            <span className={styles.name}>{name}</span>
            <span className={styles.state}>
                {isConnected ? 'Connected' : 'Connecting'}
            </span>
        </li>
    )
}

/** To the account menu in the header, where they are from now on. */
function flyToMenu(broker: HTMLElement, index: number): void {
    const menu = document.querySelector('#account > :first-child')
    const from = broker.firstElementChild?.getBoundingClientRect()
    if (menu === null || from === undefined) {
        return
    }
    const to = menu.getBoundingClientRect()
    const x = to.left + to.width / 2 - from.left - from.width / 2
    const y = to.top + to.height / 2 - from.top - from.height / 2
    broker.firstElementChild?.animate(
        [
            { transform: 'none', opacity: 1 },
            {
                transform: `translate(${x * 0.35}px, ${y * 0.1 + 60}px) scale(1.15)`,
                opacity: 1,
                offset: 0.35,
            },
            {
                transform: `translate(${x}px, ${y}px) scale(${to.width / from.width})`,
                opacity: 1,
                offset: 0.96,
            },
            {
                transform: `translate(${x}px, ${y}px) scale(${to.width / from.width})`,
                opacity: 0,
            },
        ],
        {
            duration: 1_150,
            delay: 150 + index * 70,
            easing: 'cubic-bezier(0.5, 0, 0.2, 1)',
            fill: 'both',
        },
    )
}
