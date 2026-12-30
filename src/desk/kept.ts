import { readStored, writeStored } from '@traderspost/accounts'

/** What the user last chose to see. It is kept in this browser, or where `setStorage` of `@traderspost/accounts` says. */
export const kept = {
    /** `start` is for somebody who never chose. */
    is: (name: string, start = false): boolean => {
        const said = readStored(`chart-${name}`)

        return typeof said === 'boolean' ? said : start
    },
    keep: (name: string, isOn: boolean): void =>
        writeStored(`chart-${name}`, isOn),
}
