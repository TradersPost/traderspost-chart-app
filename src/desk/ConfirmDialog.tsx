import type { HeldPosition } from '@traderspost/accounts'
import type { Asked, Confirmation } from '@traderspost/orders'
import { type Note, type Review, reviewOf } from '@traderspost/orders/text'
import type { Order } from '@traderspost/sdk'
import { useEffect, useRef } from 'react'
import { AccountLine } from '../ui/AccountLine.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Pending } from '../ui/Pending.tsx'
import { useStore } from '../ui/use-store.ts'
import styles from './ConfirmDialog.module.css'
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
    asked,
    onSend,
    onClose,
}: {
    asked: Asked
    onSend: () => void
    onClose: () => void
}) {
    const back = useRef<HTMLButtonElement>(null)
    const { account, step, found } = asked
    const review = reviewOf(asked)
    const isSending = step === 'sending'
    const isChecking = step === 'checking'
    const isBusy = isChecking || isSending
    const canSend = step === 'ready' || isBusy
    useEffect(() => {
        if (step === 'over') {
            back.current?.focus()
        }
    }, [step])

    return (
        <Dialog
            id="confirm"
            className={styles.confirm ?? ''}
            data-tone={
                (found === null && !isChecking) || found?.blocked.length
                    ? ''
                    : review.tone
            }
            aria-labelledby="confirm-title"
            canClose={!isSending}
            onClose={onClose}
        >
            <h2 id="confirm-title">{review.title}</h2>
            <AccountLine account={account} />
            {isChecking && (
                <p className="hint" role="status" data-busy>
                    Checking with the broker
                </p>
            )}
            <Found review={review} />
            <div role="alert">
                {review.notes.map(note => (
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
                        data-tone={review.tone}
                        disabled={isBusy}
                        aria-busy={isBusy}
                        onClick={onSend}
                    >
                        {isSending
                            ? 'Sending'
                            : isChecking
                              ? 'Checking'
                              : review.action}
                    </button>
                )}
            </div>
        </Dialog>
    )
}

/** What is undefined is on its way. */
const Found = ({
    review: { head, about, figures, details, list },
}: {
    review: Review
}) => (
    <>
        {head !== null && (
            <p className="head">
                {head === undefined ? (
                    <Pending width="9ch" />
                ) : (
                    <Head one={head} />
                )}
            </p>
        )}
        {about !== '' && (
            <p className={styles.about}>{about ?? <Pending width="20ch" />}</p>
        )}
        <Figures figures={figures} />
        <Details details={details} />
        {list.length > 0 && (
            <ul className={styles.list}>
                {list.map(({ one, about: does, profit }) => (
                    <li key={keyOf(one)}>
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

const keyOf = (one: Order | HeldPosition) => ('id' in one ? one.id : one.symbol)

const NoteBox = ({ note: { kind, title, texts } }: { note: Note }) => (
    <div className={styles.box} data-kind={kind}>
        <strong>{title}</strong>
        {texts.map(text => (
            <p key={text}>{text}</p>
        ))}
    </div>
)
