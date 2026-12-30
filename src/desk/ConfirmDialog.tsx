import { useEffect, useRef } from 'react'
import { AccountLine } from '../ui/AccountLine.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { useStore } from '../ui/use-store.ts'
import styles from './ConfirmDialog.module.css'
import type { Asked, Confirmation, Note, Preview } from './confirmation.ts'
import { Head, Profit } from './parts.tsx'

/** What would happen, and the button that sends it. */
export function ConfirmDialog({
    confirmation,
}: {
    confirmation: Confirmation
}) {
    useStore(confirmation)
    const { asked } = confirmation

    return (
        asked !== null && (
            <Question
                asked={asked}
                onSend={() => confirmation.send()}
                onClose={() => confirmation.close()}
            />
        )
    )
}

function Question({
    asked: { account, title, step, found, notes },
    onSend,
    onClose,
}: {
    asked: Asked
    onSend: () => void
    onClose: () => void
}) {
    const back = useRef<HTMLButtonElement>(null)
    const isSending = step === 'sending'
    const canSend = step === 'ready' || isSending
    useEffect(() => {
        if (step === 'over') {
            back.current?.focus()
        }
    }, [step])

    return (
        <Dialog
            id="confirm"
            className={styles.confirm ?? ''}
            data-tone={found?.blocked?.length ? '' : found?.tone}
            aria-labelledby="confirm-title"
            canClose={!isSending}
            onClose={onClose}
        >
            <h2 id="confirm-title">{title}</h2>
            <AccountLine account={account} />
            {step === 'checking' && (
                <p className={styles.busy} data-busy>
                    Checking with the broker
                </p>
            )}
            {found !== null && <Details found={found} />}
            <div role="alert">
                {notes.map(note => (
                    <NoteBox key={note.title} note={note} />
                ))}
            </div>
            {canSend && account.mode === 'live' && (
                <p className={styles.real}>
                    This is a live account and uses real money.
                </p>
            )}
            <div className="actions">
                <button
                    type="button"
                    ref={back}
                    disabled={isSending}
                    onClick={onClose}
                >
                    {step === 'over' ? 'Close' : 'Go back'}
                </button>
                {canSend && (
                    <button
                        type="button"
                        className={styles.send}
                        data-tone={found?.tone}
                        disabled={isSending}
                        aria-busy={isSending}
                        onClick={onSend}
                    >
                        {isSending ? 'Sending' : found?.action}
                    </button>
                )}
            </div>
        </Dialog>
    )
}

const Details = ({
    found: { head, about, figures = [], details = [], list = [] },
}: {
    found: Preview
}) => (
    <>
        {head && (
            <p className="head">
                <Head one={head} />
            </p>
        )}
        {about && <p className={styles.about}>{about}</p>}
        {figures.length > 0 && (
            <dl className={styles.figures}>
                {figures.map(({ name, value, note, way }) => (
                    <div key={name}>
                        <dt>{name}</dt>
                        <dd data-way={note ? '' : way}>{value}</dd>
                        {note && (
                            <dd className={styles.note} data-way={way}>
                                {note}
                            </dd>
                        )}
                    </div>
                ))}
            </dl>
        )}
        {details.length > 0 && (
            <dl className={styles.details}>
                {details.map(({ name, value, before }) => (
                    <div key={name}>
                        <dt>{name}</dt>
                        <dd>
                            {before === undefined ? (
                                value
                            ) : (
                                <>
                                    <s>{before}</s>
                                    <span className={styles.to}> to </span>
                                    <strong>{value}</strong>
                                </>
                            )}
                        </dd>
                    </div>
                ))}
            </dl>
        )}
        {list.length > 0 && (
            <ul className={styles.list}>
                {list.map(({ one, about: does, profit }) => (
                    <li key={'id' in one ? one.id : one.symbol}>
                        <span>
                            <Head one={one} />
                        </span>
                        {does && <span className={styles.about}>{does}</span>}
                        {profit !== undefined && <Profit amount={profit} />}
                    </li>
                ))}
            </ul>
        )}
    </>
)

const NoteBox = ({ note: { kind, title, texts } }: { note: Note }) => (
    <div className={styles.box} data-kind={kind}>
        <strong>{title}</strong>
        {texts.map(text => (
            <p key={text}>{text}</p>
        ))}
    </div>
)
