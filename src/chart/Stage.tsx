import { useEffect, useRef } from 'react'
import { useStore } from '../ui/use-store.ts'
import type { Workspace } from '../workspace.ts'
import styles from './Stage.module.css'
import type { Problem } from './status.ts'

/** The place of the chart. Vela draws in it, and React leaves it alone. */
export function Stage({
    workspace: { view, overlay, status },
}: {
    workspace: Pick<Workspace, 'view' | 'overlay' | 'status'>
}) {
    useStore(status)
    const stage = useRef<HTMLDivElement>(null)
    const chart = useRef<HTMLDivElement>(null)
    useEffect(() => {
        if (stage.current === null || chart.current === null) {
            return
        }
        const stopListening = overlay.listen(stage.current)
        const unmount = view.mount(chart.current)

        return () => {
            stopListening()
            unmount()
        }
    }, [view, overlay])
    const { problem, isLoadingOlder } = status

    return (
        <div ref={stage} className={styles.stage}>
            <div ref={chart} className={styles.chart} />
            {isLoadingOlder && (
                <div className={styles.older} role="status">
                    Loading older bars
                </div>
            )}
            {problem !== null && (
                <ProblemText problem={problem} onRetry={() => view.retry()} />
            )}
        </div>
    )
}

/** Instead of a chart that cannot be shown: what is wrong and what to do about it. */
export const ProblemText = ({
    problem: { title, text, canRetry },
    onRetry,
}: {
    problem: Problem
    onRetry: () => void
}) => (
    <div className={styles.problem} role="alert">
        <h1>{title}</h1>
        <p>{text}</p>
        {canRetry && (
            <button type="button" onClick={onRetry}>
                Try again
            </button>
        )}
    </div>
)
