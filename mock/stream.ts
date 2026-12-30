// The live streams of the mock: bars and quotes every second, and the orders and positions of an account with every change.
import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { type WebSocket, WebSocketServer } from 'ws'
import type { Change, MockBroker } from './broker.ts'
import { channelsOf } from './brokers.ts'
import { barNow, listingOf, quoteOf } from './market.ts'

const PROTOCOL = 'traderspost.v1'
const HOUR = 3_600_000

interface Subscription {
    id: string
    channels: string[]
    accounts: string[]
    sources: string[]
    symbols: string[]
    timeframe: string
}

interface Client {
    endpoint: string
    socket: WebSocket
    subscriptions: Map<string, Subscription>
    count: number
}

export interface StreamedAccount {
    id: string
    mode: string
    slug: string
    broker: MockBroker
}

type Message = Record<string, unknown>

export class MockStreams {
    #accounts: StreamedAccount[]
    #server = new WebSocketServer({
        noServer: true,
        handleProtocols: () => PROTOCOL,
    })
    #clients = new Set<Client>()
    #tickets = new Set<string>()
    /** The number of the last message, for each account and stream. */
    #seqs = new Map<string, number>()
    #timer: ReturnType<typeof setInterval>

    constructor(accounts: StreamedAccount[]) {
        this.#accounts = accounts
        this.#timer = setInterval(() => this.#tick(), 1_000)
    }

    close(): void {
        clearInterval(this.#timer)
        for (const { socket } of this.#clients) {
            socket.terminate()
        }
        this.#server.close()
    }

    /** A ticket opens one connection. */
    ticket(): string {
        const ticket = randomUUID()
        this.#tickets.add(ticket)

        return ticket
    }

    upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
        const [endpoint = ''] = (request.url ?? '').split('/').slice(-1)
        // A browser can only send it as a protocol, Node sends a header.
        const { authorization, 'sec-websocket-protocol': protocols } =
            request.headers
        const ticket = /(?:ticket\.|Bearer )([\w-]+)/.exec(
            `${protocols} ${authorization}`,
        )?.[1]
        if (!this.#tickets.delete(ticket ?? '')) {
            socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n')

            return
        }
        this.#server.handleUpgrade(request, socket, head, opened =>
            this.#opened(endpoint, opened),
        )
    }

    /** Tells of a change in an account. */
    changed(account: StreamedAccount, change: Change): void {
        const stream = change.type === 'order' ? 'orders' : 'positions'
        const seq = this.#seqOf(account.id, stream) + 1
        this.#seqs.set(`${account.id} ${stream}`, seq)
        const data =
            change.type === 'order'
                ? { event: change.event, data: change.order }
                : { data: { ...change.position, closed: change.closed } }
        for (const client of this.#clients) {
            for (const one of client.subscriptions.values()) {
                if (
                    one.channels.includes(stream) &&
                    one.accounts.includes(account.id)
                ) {
                    say(client, {
                        type: change.type,
                        stream,
                        seq,
                        subscriptions: [one.id],
                        connection_account_id: account.id,
                        mode: account.mode,
                        ...data,
                    })
                }
            }
        }
    }

    #seqOf = (account: string, stream: string): number =>
        this.#seqs.get(`${account} ${stream}`) ?? 0

    #opened(endpoint: string, socket: WebSocket): void {
        const client: Client = {
            endpoint,
            socket,
            subscriptions: new Map(),
            count: 0,
        }
        this.#clients.add(client)
        socket.on('close', () => this.#clients.delete(client))
        socket.on('message', data =>
            this.#asked(client, JSON.parse(String(data))),
        )
        say(client, {
            type: 'hello',
            protocol: PROTOCOL,
            session_id: randomUUID(),
            expires_at: new Date(Date.now() + HOUR).toISOString(),
            heartbeat_interval_ms: 15_000,
            limits: {
                max_subscriptions: 25,
                max_symbols: 100,
                max_message_bytes: 16_384,
            },
            accounts: this.#accounts.map(({ id, mode, slug }) => ({
                connection_account_id: id,
                mode,
                broker_slug: slug,
                platform_broker_slug: slug,
                channels: channelsOf(slug),
            })),
            sources: [{ source: 'traderspost', channels: ['bars', 'quotes'] }],
        })
    }

    #asked(client: Client, command: Message): void {
        const { op, id } = command
        if (op === 'ping') {
            say(client, { type: 'pong', id })
        } else if (op === 'subscribe') {
            this.#subscribe(client, command)
        } else if (op === 'unsubscribe') {
            client.subscriptions.delete(String(command.subscription_id))
            say(client, {
                type: 'unsubscribed',
                id,
                subscription_id: command.subscription_id,
            })
        } else if (op === 'resync') {
            for (const one of client.subscriptions.values()) {
                this.#snapshot(client, one, 'client_requested')
            }
        } else {
            say(client, {
                type: 'error',
                id,
                code: 'invalid_command',
                message: 'The mock does not know this command.',
            })
        }
    }

    #subscribe(client: Client, command: Message): void {
        const list = (name: string) => (command[name] ?? []) as string[]
        const subscription: Subscription = {
            id: `sub_${++client.count}`,
            channels: list('channels'),
            accounts: ((command.accounts ?? []) as (string | Message)[]).map(
                one =>
                    typeof one === 'string'
                        ? one
                        : String(one.connection_account_id),
            ),
            sources: list('sources'),
            symbols: list('symbols'),
            timeframe: String(command.timeframe ?? '1m'),
        }
        client.subscriptions.set(subscription.id, subscription)
        const state = 'active'
        say(client, {
            type: 'subscribed',
            id: command.id,
            subscription_id: subscription.id,
            channels: subscription.channels,
            accounts: subscription.accounts.map(account => ({
                connection_account_id: account,
                state,
            })),
            sources: subscription.sources.map(source => ({ source, state })),
        })
        this.#snapshot(client, subscription, 'subscribe')
        // The first prices come at once.
        this.#market(client, subscription)
    }

    /** All orders and positions of the accounts of a subscription. */
    #snapshot(
        client: Client,
        { id, channels, accounts }: Subscription,
        reason: string,
    ): void {
        for (const account of this.#accounts) {
            for (const stream of ['orders', 'positions'] as const) {
                if (
                    accounts.includes(account.id) &&
                    channels.includes(stream)
                ) {
                    say(client, {
                        type: 'snapshot',
                        stream,
                        reason,
                        subscription_id: id,
                        connection_account_id: account.id,
                        mode: account.mode,
                        seq: this.#seqOf(account.id, stream),
                        part: 1,
                        parts: 1,
                        data: account.broker[stream](),
                    })
                }
            }
        }
    }

    #tick(): void {
        for (const { broker } of this.#accounts) {
            broker.tick()
        }
        for (const client of this.#clients) {
            for (const subscription of client.subscriptions.values()) {
                this.#market(client, subscription)
            }
        }
    }

    #market(client: Client, subscription: Subscription): void {
        const { id, channels, accounts, sources, symbols, timeframe } =
            subscription
        const [account] = accounts
        const envelope = {
            subscriptions: [id],
            source:
                account === undefined
                    ? { source: sources[0] }
                    : { connection_account_id: account },
        }
        for (const symbol of symbols) {
            const listing = listingOf(symbol)
            if (listing === undefined) {
                continue
            }
            if (channels.includes('quotes')) {
                say(client, {
                    type: 'quote',
                    ...envelope,
                    data: quoteOf(symbol),
                })
            }
            const bar = channels.includes('bars')
                ? barNow(listing, timeframe)
                : null
            if (bar !== null) {
                const session =
                    listing.assetClass === 'us_equity'
                        ? 'regular'
                        : 'continuous'
                say(client, {
                    type: 'bar',
                    ...envelope,
                    data: { symbol, timeframe, session, closed: false, ...bar },
                })
            }
        }
    }
}

function say({ socket }: Client, message: Message): void {
    socket.send(JSON.stringify({ ts: new Date().toISOString(), ...message }))
}
