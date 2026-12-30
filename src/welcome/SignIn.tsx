import { useEffect, useRef, useState } from 'react'
import logo from '../assets/traderspost-logo.svg'
import { type NotSignedIn, signIn } from '../traderspost/signed-in.ts'
import { BrokerLogo } from '../ui/BrokerLogo.tsx'
import { BROKERS, BROKERS_PAGE } from '../ui/brokers.ts'
import { Check } from '../ui/Field.tsx'
import styles from './SignIn.module.css'
import { type Scene, showScene } from './scene.ts'

/** Why the person is back here without being signed in. */
const REASONS: Record<NotSignedIn, string> = {
    refused: 'You did not allow access, so nothing was connected.',
    failed: 'The sign-in did not finish. Try again.',
}

export function SignIn({ reason }: { reason: NotSignedIn | null }) {
    const [isLeaving, setLeaving] = useState(false)
    const [isLive, setLive] = useState(false)
    const [why, setWhy] = useState(reason === null ? '' : REASONS[reason])
    useReload()
    const go = async () => {
        setLeaving(true)
        try {
            await signIn(isLive)
        } catch (error) {
            console.error(error)
            setLeaving(false)
            setWhy('TradersPost could not be reached. Try again.')
        }
    }

    return (
        <main className={styles.page} aria-labelledby="sign-in-title">
            <Background isDiving={isLeaving} />
            <img
                className={styles.logo}
                src={logo}
                alt="TradersPost"
                width="208"
                height="22"
            />
            <form
                className={styles.form}
                onSubmit={event => {
                    event.preventDefault()
                    go()
                }}
            >
                <h1 id="sign-in-title">
                    Your&nbsp;brokers, on&nbsp;one&nbsp;chart.
                </h1>
                <p className={styles.lead}>
                    It works with every broker TradersPost supports. See your
                    positions and orders on live candles, and drag an order to
                    change it.
                </p>
                <div className={styles.choice}>
                    <Check
                        label="Also allow trading with real money"
                        className={styles.check ?? ''}
                        checked={isLive}
                        onChange={({ target }) => setLive(target.checked)}
                        aria-describedby="sign-in-live-help"
                    />
                    <p className="help" id="sign-in-live-help">
                        Without it you can trade in paper accounts and only look
                        at live ones.
                    </p>
                </div>
                <p className={styles.why} role="alert">
                    {why}
                </p>
                <button
                    type="submit"
                    className={styles.go}
                    disabled={isLeaving}
                >
                    {isLeaving
                        ? 'Opening TradersPost'
                        : 'Sign in to TradersPost'}
                </button>
                <p className="help">
                    You sign in on TradersPost. This app never sees your
                    password.
                </p>
            </form>
            <section className={styles.brokers} aria-labelledby="brokers-title">
                <h2 id="brokers-title">Trade with the broker you have</h2>
                <ul>
                    {Object.entries(BROKERS).map(([slug, name]) => (
                        <li key={slug}>
                            <BrokerLogo
                                slug={slug}
                                name={name}
                                className={styles.broker ?? ''}
                            />
                            {name}
                        </li>
                    ))}
                    <li>
                        <a href={BROKERS_PAGE} target="_blank" rel="noreferrer">
                            See them all
                        </a>
                    </li>
                </ul>
            </section>
            <footer>
                A demo built with the TradersPost SDK. Not trading advice. The
                brokers are what it connects to, not partners.{' '}
                <a
                    href="https://github.com/TradersPost/traderspost-chart-demo"
                    target="_blank"
                    rel="noreferrer"
                >
                    See the code
                </a>
            </footer>
        </main>
    )
}

/** Back from TradersPost, a browser may show the page as it was left, with the button off. */
function useReload(): void {
    useEffect(() => {
        const again = ({ persisted }: PageTransitionEvent) => {
            if (persisted) {
                location.reload()
            }
        }
        addEventListener('pageshow', again)

        return () => removeEventListener('pageshow', again)
    }, [])
}

/** The scene, which moves by itself: React only puts it there. */
function Background({ isDiving }: { isDiving: boolean }) {
    const canvas = useRef<HTMLCanvasElement>(null)
    const labels = useRef<HTMLDivElement>(null)
    const scene = useRef<Scene>(null)
    const [isShown, setShown] = useState(true)
    useEffect(() => {
        const [profit, entry, loss, price] = labels.current?.children ?? []
        if (
            canvas.current === null ||
            labels.current === null ||
            !(profit instanceof HTMLElement) ||
            !(entry instanceof HTMLElement) ||
            !(loss instanceof HTMLElement) ||
            !(price instanceof HTMLElement)
        ) {
            return
        }
        scene.current = showScene({
            canvas: canvas.current,
            labels: labels.current,
            label: { profit, entry, loss, price },
        })
        setShown(scene.current !== null)

        return scene.current?.start()
    }, [])
    useEffect(() => scene.current?.dive(isDiving), [isDiving])

    return (
        <>
            {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas takes no focus. */}
            <canvas ref={canvas} className={styles.scene} aria-hidden="true" />
            <div
                ref={labels}
                className={styles.labels}
                aria-hidden="true"
                hidden={!isShown}
            >
                <span className={styles.profit}>Take profit</span>
                <span className={styles.entry}>Your trade</span>
                <span className={styles.loss}>Stop loss</span>
                <span className={styles.price} />
            </div>
        </>
    )
}
