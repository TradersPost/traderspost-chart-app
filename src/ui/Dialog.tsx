import {
    type ComponentProps,
    type MouseEvent,
    useLayoutEffect,
    useRef,
} from 'react'
import styles from './Dialog.module.css'

interface DialogProps extends Omit<ComponentProps<'dialog'>, 'open'> {
    onClose: () => void
    /** Whether Escape closes it. */
    canClose?: boolean
    /** Whether a click beside it closes it. */
    isLight?: boolean
}

/** A dialog of the browser, open for as long as it is drawn. The browser keeps the focus in it, and gives it back after. */
export function Dialog({
    onClose,
    canClose = true,
    isLight = false,
    className = '',
    children,
    ...rest
}: DialogProps) {
    const ref = useRef<HTMLDialogElement>(null)
    // Closed before it leaves the page, or the focus would be lost.
    useLayoutEffect(() => {
        const dialog = ref.current
        dialog?.showModal()

        return () => dialog?.close()
    }, [])
    const closed = () => {
        // The event comes a moment after: the dialog can be open again, or gone.
        if (ref.current === null || ref.current.open) {
            return
        }
        if (canClose) {
            onClose()
        } else {
            ref.current.showModal()
        }
    }
    const clicked = ({
        target,
        currentTarget,
        clientX,
        clientY,
    }: MouseEvent<HTMLDialogElement>) => {
        const { left, right, top, bottom } =
            currentTarget.getBoundingClientRect()
        const isInside =
            clientX >= left &&
            clientX <= right &&
            clientY >= top &&
            clientY <= bottom
        if (isLight && target === currentTarget && !isInside) {
            onClose()
        }
    }

    return (
        // biome-ignore lint/a11y/useKeyWithClickEvents: with a keyboard Escape does it.
        <dialog
            {...rest}
            ref={ref}
            className={`${styles.dialog} ${className}`}
            onCancel={event => {
                if (!canClose) {
                    event.preventDefault()
                }
            }}
            onClose={closed}
            onClick={clicked}
        >
            {children}
        </dialog>
    )
}
