import { useEffect, useRef } from 'react'
import { AccountLine } from '../ui/AccountLine.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Pending } from '../ui/Pending.tsx'
import { useStore } from '../ui/use-store.ts'
import styles from './ConfirmDialog.module.css'
import type { Asked, Confirmation, Note, Preview } from './confirmation.ts'
import { Details, Figures } from './Facts.tsx'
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
    asked: { account, title, step, found, notes, expected },
    onSend,
    onClose,
}: {
    asked: Asked
    onSend: () => void
    onClose: () => void
}) {
    const back = useRef<HTMLButtonElement>(null)
    const isSending = step === 'sending'
    const isChecking = step === 'checking'
    const isBusy = isChecking || isSending
    const canSend = step === 'ready' || isBusy
    const shown = isChecking ? expected : found
    useEffect(() => {
        if (step === 'over') {
            back.current?.focus()
        }
    }, [step])

    return (
        <Dialog
            id="confirm"
            className={styles.confirm ?? ''}
            data-tone={shown?.blocked?.length ? '' : shown?.tone}
            aria-labelledby="confirm-title"
            canClose={!isSending}
            onClose={onClose}
        >
            <h2 id="confirm-title">{title}</h2>
            <AccountLine account={account} />
            {isChecking && (
                <p className="hint" role="status" data-busy>
                    Checking with the broker
                </p>
            )}
            {(isChecking || found !== null) && (
                <Found found={shown ?? {}} isChecking={isChecking} />
            )}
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
                        data-tone={shown?.tone}
                        disabled={isBusy}
                        aria-busy={isBusy}
                        onClick={onSend}
                    >
                        {isSending
                            ? 'Sending'
                            : isChecking
                              ? 'Checking'
                              : found?.action}
                    </button>
                )}
            </div>
        </Dialog>
    )
}

const Found = ({
    found: { head, about, figures = [], details = [], list = [] },
    isChecking,
}: {
    found: Partial<Preview>
    isChecking: boolean
}) => (
    <>
        {(head || (isChecking && head === undefined)) && (
            <p className="head">
                {head ? <Head one={head} /> : <Pending width="9ch" />}
            </p>
        )}
        {(about || (isChecking && about === undefined)) && (
            <p className={styles.about}>{about || <Pending width="20ch" />}</p>
        )}
        <Figures figures={figures} />
        <Details details={details} />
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
