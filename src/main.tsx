// Asks to sign in, or shows the chart.

import { messageOf } from '@traderspost/accounts'
import { type ReactNode, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { TradingPage, WaitingPage } from './page/TradingPage.tsx'
import { comeBack, session } from './traderspost/signed-in.ts'
import { ArrivalScreen } from './welcome/ArrivalScreen.tsx'
import { Arrival } from './welcome/arrival.ts'
import { SignIn } from './welcome/SignIn.tsx'
import { openWorkspace } from './workspace.ts'

if (location.hostname === 'localhost') {
    // TradersPost sends the person back to the address with numbers.
    location.hostname = '127.0.0.1'
}
const root = document.getElementById('root')
if (root === null) {
    throw new Error('index.html has no element with the id "root".')
}
const page = createRoot(root)
const show = (shown: ReactNode) => page.render(<StrictMode>{shown}</StrictMode>)

const result = await comeBack()
if (session.isSignedIn) {
    // Only right after signing in, and never for those who want less motion.
    const arrival = new Arrival(
        result === 'signed-in' &&
            !matchMedia('(prefers-reduced-motion: reduce)').matches,
    )
    const showUnder = (shown: ReactNode) =>
        show(
            <>
                {shown}
                <ArrivalScreen arrival={arrival} />
            </>,
        )
    showUnder(<WaitingPage problem={null} />)
    try {
        const workspace = await openWorkspace(session.scopes, arrival)
        showUnder(<TradingPage workspace={workspace} arrival={arrival} />)
        arrival.ready(workspace.chart.status, () =>
            workspace.chart.overlay.candles(),
        )
    } catch (error) {
        console.error(error)
        arrival.end()
        show(
            <WaitingPage
                problem={{
                    title: 'Charts could not be loaded',
                    text: messageOf(error),
                    canRetry: true,
                }}
            />,
        )
    }
} else {
    show(<SignIn reason={result === 'signed-in' ? null : result} />)
}
