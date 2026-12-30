import type { Problem } from '@traderspost/chart'
import { useEffect, useRef } from 'react'
import { useStore } from '../ui/use-store.ts'
import type { Workspace } from '../workspace.ts'
import styles from './Stage.module.css'

/** The place of the chart. Vela draws in it, and React leaves it alone. */
export function Stage({
    workspace: { chart },
}: {
    workspace: Pick<Workspace, 'chart'>
}) {
    const { status } = chart
    useStore(status)
    const place = useRef<HTMLDivElement>(null)
    useEffect(
        () => (place.current === null ? undefined : chart.mount(place.current)),
        [chart],
    )
    const { problem, isLoadingOlder } = status

    return (
        <div className={styles.stage}>
            <div ref={place} className={styles.chart} />
            {isLoadingOlder && (
                <div className={styles.older} role="status">
                    Loading older bars
                </div>
            )}
            {problem !== null && (
                <ProblemText problem={problem} onRetry={() => chart.retry()} />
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
