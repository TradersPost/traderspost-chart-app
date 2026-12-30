// Asks to sign in, or shows the chart.

import { startApp, WaitingPage } from '@traderspost/react'
import type { ReactNode } from 'react'
import { Brand } from './page/Brand.tsx'
// The theme is there before anything is drawn.
import { theme } from './theme.ts'
import { signIn } from './traderspost/sign-in.ts'
import { ArrivalScreen } from './welcome/ArrivalScreen.tsx'
import { Arrival } from './welcome/arrival.ts'
import { SignIn } from './welcome/SignIn.tsx'

await startApp({
    signIn,
    logo: <Brand />,
    welcome: reason => <SignIn reason={reason} />,
    open: async ({ show, isNew }) => {
        // Only right after signing in, and never for those who want less motion. Its scene is a dark one, which a light page would break.
        const arrival = new Arrival(
            isNew &&
                !theme.isLight &&
                !matchMedia('(prefers-reduced-motion: reduce)').matches,
        )
        const showUnder = (shown: ReactNode) =>
            show(
                <>
                    {shown}
                    <ArrivalScreen arrival={arrival} />
                </>,
            )
        showUnder(
            <WaitingPage logo={<Brand />} onSignOut={() => signIn.end()} />,
        )
        // The chart is most of the app, and the sign-in does without it.
        const [{ openWorkspace }, { TradingPage }] = await Promise.all([
            import('./workspace.ts'),
            import('./page/TradingPage.tsx'),
        ])
        const workspace = await openWorkspace(signIn.scopes, arrival)
        showUnder(<TradingPage workspace={workspace} arrival={arrival} />)
        arrival.ready(workspace.chart.status, () =>
            workspace.chart.overlay.candles(),
        )
    },
})
