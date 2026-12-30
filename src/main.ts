// Asks to sign in, or shows the chart.
import { start } from './app.ts'
import { explain, status } from './chart/status.ts'
import { byId } from './dom.ts'
import { messageOf } from './traderspost/errors.ts'
import {
    comeBack,
    type NotSignedIn,
    session,
    signIn,
    signOut,
} from './traderspost/signed-in.ts'
import { showScene } from './welcome/scene.ts'

/** Why the person is back here without being signed in. */
const REASONS: Record<NotSignedIn, string> = {
    refused: 'You did not allow access, so nothing was connected.',
    failed: 'The sign-in did not finish. Try again.',
}

function signInWith(isLive: boolean, dive = (_isIn: boolean) => {}): void {
    const button = byId<HTMLButtonElement>('sign-in-go')
    button.disabled = true
    button.textContent = 'Opening TradersPost'
    dive(true)
    signIn(isLive).catch((error: unknown) => {
        console.error(error)
        button.disabled = false
        button.textContent = 'Sign in to TradersPost'
        dive(false)
        byId('sign-in-why').textContent =
            'TradersPost could not be reached. Try again.'
    })
}

if (location.hostname === 'localhost') {
    // TradersPost sends the person back to the address with numbers.
    location.hostname = '127.0.0.1'
}
const reason = await comeBack()
const { isSignedIn, scopes } = session
document.body.classList.toggle('signed-out', !isSignedIn)
byId('sign-in').hidden = isSignedIn
if (isSignedIn) {
    byId('sign-out').addEventListener('click', () => void signOut())
    byId('ticket-allow').addEventListener('click', () => signInWith(true))
    start(scopes).catch((error: unknown) => {
        console.error(error)
        status.set('none')
        explain('Charts could not be loaded', messageOf(error))
    })
} else {
    const dive = showScene()
    byId('sign-in-why').textContent = reason === null ? '' : REASONS[reason]
    // Back from TradersPost, a browser may show the page as it was left, with the button off.
    addEventListener('pageshow', ({ persisted }) => {
        if (persisted) {
            location.reload()
        }
    })
    byId('sign-in-form').addEventListener('submit', event => {
        event.preventDefault()
        signInWith(byId<HTMLInputElement>('sign-in-live').checked, dive)
    })
}
