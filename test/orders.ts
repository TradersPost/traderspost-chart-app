import type { Account } from '@traderspost/accounts'

export const ACCOUNT: Account = {
    key: 'account1',
    id: 'one',
    broker: 'Broker',
    brokerId: 'broker',
    mode: 'paper',
    enabled: true,
    isLocked: false,
    canTrade: true,
    equityHasProfit: true,
    label: 'Paper',
    classes: ['us_equity'],
    feeds: [{ name: 'traderspost', label: 'TradersPost' }],
}
