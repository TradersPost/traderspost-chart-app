// The live stream of the SDK, shared by everything on the page: bars and quotes, and the orders and positions of the account that is shown.
// The SDK connects, connects again after a drop and subscribes again by itself. What is added here is who gets which message.
import {
    AuthenticationError,
    type BarSessionChoice,
    type BarTimeframe,
    type Order,
    type Position,
    type PositionChange,
    type Quote,
    type SnapshotMessage,
    type Stream,
    type StreamBar,
    type StreamEvent,
    StreamReplacedError,
    type StreamSubscription,
    StreamSubscriptionRefusedError,
    type SubscriptionRequest,
} from '@traderspost/sdk'
import type { Feed } from './accounts.ts'
import { traderspost } from './client.ts'

/** How a subscription stands. `elsewhere`: another tab took the stream over, as a plan allows only so many at a time. */
export type Link = 'connecting' | 'live' | 'lost' | 'elsewhere' | 'refused'
type Channel = 'bars' | 'quotes' | 'orders'

const START_AGAIN_MS = 5_000

interface Wanted {
    request: SubscriptionRequest
    /** The account the messages are of, or undefined for TradersPost's own data. */
    account: string | undefined
    endpoint: 'market' | 'trading'
    link: Link
    handle: StreamSubscription | null
    onLink: (link: Link) => void
    /** Takes a message that is for the account, and not only for others. */
    take: (event: StreamEvent) => void
}

export class LiveStream {
    /** The accounts whose broker streams each kind of data. */
    charting = new Set<string>()
    trading = new Set<string>()
    #quoting = new Set<string>()
    #stream: Stream | null = null
    #wanted = new Set<Wanted>()
    #isElsewhere = false

    /** Asks once what each account streams, to subscribe to nothing that is not there. */
    async open(): Promise<void> {
        const { accounts } = await traderspost.streaming.open()
        const with_ = (channel: Channel) =>
            new Set(
                accounts
                    .filter(({ channels }) => channels.includes(channel))
                    .map(({ connectionAccountId }) => connectionAccountId),
            )
        this.charting = with_('bars')
        this.trading = with_('orders')
        this.#quoting = with_('quotes')
    }

    /** The live bars of a symbol. Gives how to stop. */
    bars(
        feed: Feed,
        {
            symbol,
            timeframe,
            session,
        }: {
            symbol: string
            timeframe: BarTimeframe
            session: BarSessionChoice
        },
        onBar: (bar: StreamBar) => void,
        onLink: (link: Link) => void,
    ): () => void {
        return this.#want({
            endpoint: 'market',
            account: feed.account,
            request: {
                channels: ['bars'],
                ...(feed.account === undefined
                    ? { sources: [feed.name] }
                    : { accounts: [feed.account] }),
                symbols: [symbol],
                timeframe,
                session,
            },
            onLink,
            take: event => {
                if (
                    event.type === 'bar' &&
                    event.data.symbol === symbol &&
                    event.data.timeframe === timeframe &&
                    ['continuous', session].includes(event.data.session)
                ) {
                    onBar(event.data)
                }
            },
        })
    }

    /**
     * The live quotes for an account: of its broker, or of TradersPost when the broker streams none, as Tradovate does not. The last quote of
     * each symbol comes first, so there is nothing to read before. Gives how to stop.
     */
    quotes(
        account: string | undefined,
        symbols: string[],
        onQuote: (quote: Quote) => void,
    ): () => void {
        if (symbols.length === 0) {
            return () => {}
        }
        const isOfBroker = account !== undefined && this.#quoting.has(account)

        return this.#want({
            endpoint: 'market',
            account: isOfBroker ? account : undefined,
            request: {
                channels: ['quotes'],
                ...(isOfBroker
                    ? { accounts: [account] }
                    : { sources: ['traderspost'] }),
                symbols,
                minIntervalMs: 500,
            },
            onLink: () => {},
            take: event => {
                if (
                    event.type === 'quote' &&
                    symbols.includes(event.data.symbol)
                ) {
                    onQuote(event.data)
                }
            },
        })
    }

    /** The orders and positions of an account: a snapshot of each, and then every change. Gives how to stop. */
    trades(
        account: string,
        on: {
            orders: (all: Order[]) => void
            positions: (all: Position[]) => void
            order: (order: Order) => void
            position: (change: PositionChange) => void
            /** Something changed that was not told: read it again. */
            missed: () => void
            link: (link: Link) => void
        },
    ): () => void {
        const seqs = new Map<string, number>()
        let parts: (Order | Position)[] = []
        const snapshot = (event: SnapshotMessage) => {
            parts =
                event.part === 1 ? [...event.data] : [...parts, ...event.data]
            if (event.part !== event.parts) {
                return
            }
            seqs.set(event.stream, event.seq)
            if (event.stream === 'orders') {
                on.orders(parts as Order[])
            } else {
                on.positions(parts as Position[])
            }
            if (event.reason === 'upstream_reconnected') {
                on.missed()
            }
        }
        /** A number that was skipped is a change that was missed. */
        const inOrder = (stream: string, seq = 0) => {
            const last = seqs.get(stream)
            seqs.set(stream, seq)
            if (last !== undefined && seq > last + 1) {
                this.#stream?.resync(wanted.handle ?? undefined, account)
                on.missed()
            }
        }
        const wanted: Omit<Wanted, 'link'> = {
            endpoint: 'trading',
            account,
            request: { channels: ['orders', 'positions'], accounts: [account] },
            handle: null,
            onLink: link => {
                if (link !== 'live') {
                    // It starts over with a snapshot.
                    seqs.clear()
                }
                on.link(link)
            },
            take: event => {
                if (event.type === 'snapshot') {
                    snapshot(event)
                } else if (event.type === 'order') {
                    inOrder('orders', event.seq)
                    on.order(event.order)
                } else if (event.type === 'position') {
                    inOrder('positions', event.seq)
                    on.position(event.position)
                }
            },
        }

        return this.#want(wanted)
    }

    #want(asked: Omit<Wanted, 'link' | 'handle'>): () => void {
        const wanted: Wanted = Object.assign(asked, {
            link: 'connecting' as Link,
            handle: null,
        })
        this.#wanted.add(wanted)
        wanted.onLink(this.#isElsewhere ? 'elsewhere' : 'connecting')
        if (this.#stream !== null) {
            wanted.handle = this.#stream.subscribe(wanted.request)
        } else if (!this.#isElsewhere) {
            this.#start()
        }

        return () => {
            this.#wanted.delete(wanted)
            wanted.handle?.unsubscribe()
        }
    }

    #start(): void {
        if (this.#stream !== null || this.#wanted.size === 0) {
            return
        }
        const stream = traderspost.stream()
        this.#stream = stream
        for (const wanted of this.#wanted) {
            wanted.handle = stream.subscribe(wanted.request)
        }
        stream.on('*', event => this.#received(event))
        stream.start().then(
            // Nothing was subscribed anymore. Something can be since.
            () => this.#ended(),
            (error: unknown) => this.#ended(error),
        )
    }

    #ended(error?: unknown): void {
        this.#stream = null
        if (error === undefined) {
            this.#start()
        } else if (error instanceof StreamReplacedError) {
            // This tab takes it back when the person returns to it, or the two would fight.
            this.#isElsewhere = true
            this.#tellAll('elsewhere')
            addEventListener(
                'focus',
                () => {
                    this.#isElsewhere = false
                    this.#start()
                },
                { once: true },
            )
        } else if (error instanceof StreamSubscriptionRefusedError) {
            const refused = [...this.#wanted].find(
                ({ handle }) => handle?.id === error.subscriptionId,
            )
            if (refused !== undefined) {
                this.#refuse(refused, error.message)
            }
            this.#start()
        } else if (!(error instanceof AuthenticationError)) {
            console.error(error)
            this.#tellAll('lost')
            setTimeout(() => this.#start(), START_AGAIN_MS)
        }
    }

    #refuse(wanted: Wanted, why: string): void {
        console.error(why)
        this.#wanted.delete(wanted)
        this.#tell(wanted, 'refused')
    }

    #tell(wanted: Wanted, link: Link): void {
        if (wanted.link !== link) {
            wanted.link = link
            wanted.onLink(link)
        }
    }

    #tellAll(link: Link, endpoint?: string): void {
        for (const wanted of this.#wanted) {
            if (endpoint === undefined || wanted.endpoint === endpoint) {
                this.#tell(wanted, link)
            }
        }
    }

    #received(event: StreamEvent): void {
        const all = [...this.#wanted].filter(
            ({ endpoint }) => endpoint === event.endpoint,
        )
        switch (event.type) {
            case 'stream.reconnecting':
                this.#tellAll('lost', event.endpoint)
                break
            case 'subscribed':
                // It does not say which subscription it is of, but whose accounts are in it.
                for (const wanted of all) {
                    const states = statesIn(event.accounts)
                    if (
                        wanted.account === undefined ||
                        states.get(wanted.account) === 'active'
                    ) {
                        this.#tell(wanted, 'live')
                    }
                }
                break
            case 'account.status':
                // How the broker's own stream stands, which can take a moment to open.
                for (const wanted of all) {
                    if (
                        wanted.account === event.connectionAccountId &&
                        (event.channel === undefined ||
                            wanted.request.channels.some(
                                channel => channel === event.channel,
                            ))
                    ) {
                        this.#tell(
                            wanted,
                            event.state === 'open'
                                ? 'live'
                                : event.state === 'closed' &&
                                    wanted.endpoint === 'trading'
                                  ? 'refused'
                                  : 'connecting',
                        )
                    }
                }
                break
            case 'error': {
                // Nor does this say it: subscriptions are answered in turn, so it is the first one without an answer.
                const refused = all.find(({ link }) =>
                    ['connecting', 'lost'].includes(link),
                )
                if (refused === undefined) {
                    console.error(event.message)
                } else {
                    refused.handle?.unsubscribe()
                    this.#refuse(refused, event.message ?? event.code)
                }
                break
            }
            case 'bar':
            case 'quote':
                for (const wanted of all) {
                    if (wanted.account === event.source.connectionAccountId) {
                        this.#tell(wanted, 'live')
                        wanted.take(event)
                    }
                }
                break
            case 'snapshot':
            case 'order':
            case 'position':
                for (const wanted of all) {
                    if (wanted.account === event.connectionAccountId) {
                        wanted.take(event)
                    }
                }
                break
        }
    }
}

/** The state of each account in the answer to a subscription, which the SDK hands on as it came. */
function statesIn(accounts: unknown[] = []): Map<string, string> {
    return new Map(
        (accounts as Record<string, string>[]).map(account => [
            account.connectionAccountId ?? account.connection_account_id ?? '',
            account.state ?? '',
        ]),
    )
}
