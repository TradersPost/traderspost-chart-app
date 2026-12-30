/** What the user last chose to see, kept in this browser. */
export const kept = {
    is: (name: string): boolean =>
        localStorage.getItem(`chart-${name}`) === 'yes',
    keep: (name: string, isOn: boolean): void =>
        localStorage.setItem(`chart-${name}`, isOn ? 'yes' : 'no'),
}
