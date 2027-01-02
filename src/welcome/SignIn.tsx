import {
    BrokerArc,
    Button,
    Check,
    Logo,
    type NotSignedIn,
    useSignIn,
} from '@traderspost/react'
import { useEffect, useRef, useState } from 'react'
import { goToSignIn } from '../traderspost/sign-in.ts'
import styles from './SignIn.module.css'
import { type Scene, showScene } from './scene.ts'

export function SignIn({ reason }: { reason: NotSignedIn | null }) {
    const [isLive, setLive] = useState(false)
    const { isLeaving, why, go } = useSignIn({
        reason,
        onSignIn: () => goToSignIn(isLive),
    })

    // The scene is a dark one, whatever the theme of the app is. The page is left from here.
    useEffect(() => {
        document.documentElement.dataset.theme = 'dark'
    }, [])

    return (
        <main className={styles.page} aria-labelledby="sign-in-title">
            <Background isDiving={isLeaving} />
            <BrokerArc isDiving={isLeaving} />
            <Logo className={styles.logo ?? ''} />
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
                    <p className={styles.help} id="sign-in-live-help">
                        Without it you can trade in paper accounts and only look
                        at live ones.
                    </p>
                </div>
                <p className={styles.why} role="alert">
                    {why}
                </p>
                <Button
                    type="submit"
                    look="main"
                    className={styles.go ?? ''}
                    disabled={isLeaving}
                >
                    {isLeaving
                        ? 'Opening TradersPost'
                        : 'Sign in to TradersPost'}
                </Button>
                <p className={styles.help}>
                    You sign in on TradersPost. This app never sees your
                    password.
                </p>
            </form>
            <footer>
                An official TradersPost app, built with the SDK. Not trading
                advice. The brokers are what it connects to, not partners.{' '}
                <a
                    href="https://github.com/TradersPost/traderspost-chart-app"
                    target="_blank"
                    rel="noreferrer"
                >
                    See the code
                </a>
            </footer>
        </main>
    )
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
