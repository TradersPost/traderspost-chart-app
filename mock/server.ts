// A stand-in for the TradersPost API, for trying the app without an account and for its tests. Everything in it is invented and gone when it stops.
import {
    createServer,
    type IncomingMessage,
    type Server,
    type ServerResponse,
} from 'node:http'
import type { AddressInfo } from 'node:net'
import { MockBroker, type MockOrder, Refused } from './broker.ts'
import {
    ALPACA,
    BROKERS,
    COINBASE,
    channelsOf,
    type MockBrokerInfo,
    TRADERSPOST,
    TRADESTATION,
    TRADOVATE,
} from './brokers.ts'
import {
    barsBefore,
    expirations,
    LISTINGS,
    type Listing,
    listingOf,
    priceAt,
    quoteOf,
    strikesOf,
} from './market.ts'
import { MockOAuth } from './oauth.ts'
import { MockStreams, type StreamedAccount } from './stream.ts'

const HOST = '127.0.0.1'

/** What the mock answers when it does not do what is asked. */
class Problem extends Error {
    readonly status: number
    readonly code: string
    readonly field: string | undefined

    constructor(status: number, code: string, message: string, field?: string) {
        super(message)
        this.status = status
        this.code = code
        this.field = field
    }
}

interface Call {
    method: string
    /** The parts of the path after `/v1`. */
    path: string[]
    query: URLSearchParams
    body: Record<string, unknown>
    scopes: string[]
    /** Of a call that may only be done once. */
    key: string | undefined
}

export interface MockOptions {
    /** 0 takes one that is free. */
    port?: number
    /** How many seconds an access token lasts. */
    tokenLifetime?: number
}

export interface Mock {
    url: string
    /** An account of each mode, to look at and to change what is in it. There are more. */
    accounts: Record<'paper' | 'live', StreamedAccount>
    close: () => Promise<void>
}

export async function startMock({
    port = 0,
    tokenLifetime = 3_600,
}: MockOptions = {}): Promise<Mock> {
    const server = createServer((request, response) => {
        answer(request, response).catch((error: unknown) => {
            console.error(error)
            response.writeHead(500).end()
        })
    })
    await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, HOST, resolve)
    })
    const url = `http://${HOST}:${(server.address() as AddressInfo).port}`
    const oauth = new MockOAuth(url, tokenLifetime)
    const accounts = {
        paper: accountOf(TRADERSPOST, 'paper', 1),
        live: accountOf(COINBASE, 'live', 2),
    }
    const all = [
        ...Object.values(accounts),
        accountOf(ALPACA, 'paper', 3),
        accountOf(TRADESTATION, 'live', 4),
        accountOf(TRADOVATE, 'paper', 5),
    ]
    const streams = new MockStreams(all)
    const api = new Api(all, streams, url)
    server.on('upgrade', (request, socket, head) =>
        streams.upgrade(request, socket, head),
    )

    function accountOf(
        info: MockBrokerInfo,
        mode: 'paper' | 'live',
        count: number,
    ): StreamedAccount {
        const account: StreamedAccount = {
            id: `00000000-0000-4000-8000-00000000000${count}`,
            mode,
            slug: info.slug,
            broker: new MockBroker(change => streams.changed(account, change)),
        }

        return account
    }

    async function answer(
        request: IncomingMessage,
        response: ServerResponse,
    ): Promise<void> {
        response.setHeader('Access-Control-Allow-Origin', '*')
        response.setHeader(
            'Access-Control-Allow-Headers',
            'Authorization, Content-Type, Idempotency-Key, X-Request-Id',
        )
        response.setHeader(
            'Access-Control-Allow-Methods',
            'GET, POST, PATCH, DELETE, OPTIONS',
        )
        const json = (status: number, body: unknown) => {
            response.writeHead(status, { 'Content-Type': 'application/json' })
            response.end(JSON.stringify(body))
        }
        if (request.method === 'OPTIONS') {
            response.writeHead(204).end()

            return
        }
        const { pathname, searchParams } = new URL(request.url ?? '/', url)
        const text = await bodyOf(request)
        if (pathname.startsWith('/.well-known/oauth-authorization-server')) {
            json(200, oauth.metadata)
        } else if (pathname === '/oauth/register') {
            json(201, { client_id: 'mock-client', ...JSON.parse(text) })
        } else if (pathname === '/oauth/authorize') {
            const page = oauth.page(searchParams)
            response.writeHead(page === null ? 400 : 200, {
                'Content-Type': 'text/html; charset=utf-8',
            })
            response.end(page ?? 'The mock only signs in to 127.0.0.1.')
        } else if (pathname === '/oauth/token') {
            const { status, body } = oauth.token(new URLSearchParams(text))
            json(status, body)
        } else if (pathname === '/oauth/revoke') {
            oauth.revoke(new URLSearchParams(text).get('token'))
            response.writeHead(200).end()
        } else {
            const token = request.headers.authorization?.slice(7) ?? ''
            try {
                const scopes = oauth.scopesOf(token)
                if (scopes === null) {
                    throw new Problem(
                        401,
                        'unauthorized',
                        'The token is not valid.',
                    )
                }
                const key = request.headers['idempotency-key']
                json(
                    200,
                    api.call({
                        method: request.method ?? 'GET',
                        path: pathname
                            .split('/')
                            .slice(2)
                            .map(decodeURIComponent),
                        query: searchParams,
                        body: text === '' ? {} : JSON.parse(text),
                        scopes,
                        key: typeof key === 'string' ? key : undefined,
                    }),
                )
            } catch (error) {
                const problem = problemOf(error)
                json(problem.status, {
                    type: 'about:blank',
                    title: problem.message,
                    status: problem.status,
                    code: problem.code,
                    detail: problem.message,
                    ...(problem.field === undefined
                        ? {}
                        : {
                              errors: [
                                  {
                                      field: problem.field,
                                      message: problem.message,
                                  },
                              ],
                          }),
                })
            }
        }
    }

    return { url, accounts, close: () => close(server, streams) }
}

const close = (server: Server, streams: MockStreams): Promise<void> =>
    new Promise(resolve => {
        streams.close()
        server.close(() => resolve())
        server.closeAllConnections()
    })

async function bodyOf(request: IncomingMessage): Promise<string> {
    let body = ''
    for await (const part of request) {
        body += part
    }

    return body
}

function problemOf(error: unknown): Problem {
    if (error instanceof Problem) {
        return error
    }
    if (error instanceof Refused) {
        return new Problem(422, 'order_rejected', error.message, error.field)
    }
    throw error
}

const page = (data: unknown[]) => ({
    data,
    pagination: { limit: 100, has_more: false, next_cursor: null },
})
const preview = (what: Record<string, unknown>) => ({
    dry_run: true,
    result: null,
    preview: what,
})
const submitted = (what: Record<string, unknown>) => ({
    dry_run: false,
    preview: null,
    result: { status: 'submitted', ...what },
})
const missing = () => new Problem(404, 'not_found', 'There is no such thing.')

class Api {
    #accounts: StreamedAccount[]
    #streams: MockStreams
    #url: string
    /** What was answered to a call that may only be done once. */
    #done = new Map<string, unknown>()

    constructor(
        accounts: StreamedAccount[],
        streams: MockStreams,
        url: string,
    ) {
        this.#accounts = accounts
        this.#streams = streams
        this.#url = url
    }

    call(call: Call): unknown {
        const [group, id = '', ...rest] = call.path
        switch (group) {
            case 'brokers':
                return id === ''
                    ? page(BROKERS.map(brokerOf))
                    : capabilitiesOf(id, call.query.get('asset_class') ?? '')
            case 'connection-accounts':
                return id === ''
                    ? page(this.#accounts.map(connectionOf))
                    : this.#inAccount(this.#account(id), rest, call)
            case 'market-data':
                return barsOf(call.query)
            case 'streaming':
                return this.#session()
            case 'tickers':
                return page(tickersOf(call.query))
            default:
                throw missing()
        }
    }

    #account(id: string): StreamedAccount {
        const account = this.#accounts.find(one => one.id === id)
        if (account === undefined) {
            throw missing()
        }

        return account
    }

    #session() {
        const endpoint = (name: string) => ({
            url: `${this.#url.replace('http', 'ws')}/stream/${name}`,
            ticket: this.#streams.ticket(),
            expires_at: new Date(Date.now() + 60_000).toISOString(),
        })

        return {
            subprotocol: 'traderspost.v1',
            endpoints: {
                market: endpoint('market'),
                trading: endpoint('trading'),
            },
            accounts: this.#accounts.map(({ id, mode, slug }) => ({
                connection_account_id: id,
                mode,
                broker_slug: slug,
                platform_broker_slug: slug,
                name: nameOf(slug, mode),
                channels: channelsOf(slug),
            })),
            limits: {
                max_connections: 2,
                max_subscriptions: 25,
                max_symbols: 100,
                max_message_bytes: 16_384,
            },
        }
    }

    #inAccount(account: StreamedAccount, path: string[], call: Call): unknown {
        const [group, id = ''] = path
        const { query } = call
        if (call.method !== 'GET') {
            return this.#change(account, group, id, call)
        }
        switch (group) {
            case 'bars':
                return barsOf(query)
            case 'broker-account':
                return account.broker.account()
            case 'quote':
                if (infoOf(account.slug).isWithoutMarketData) {
                    throw new Problem(
                        422,
                        'broker_does_not_support_quotes',
                        'This broker does not support quotes.',
                    )
                }

                return quoteOf(query.get('symbol') ?? '') ?? unknownSymbol()
            case 'quotes': {
                const symbols = (query.get('symbols') ?? '').split(',')

                return {
                    data: symbols.map(quoteOf).filter(one => one !== null),
                    missing: symbols.filter(one => !listingOf(one)),
                }
            }
            case 'options':
                return id === 'expirations'
                    ? optionDates(query.get('symbol') ?? '')
                    : optionStrikes(query)
            case 'positions':
                return page(account.broker.positions())
            case 'orders':
                return page(
                    account.broker.orders({
                        isOnlyOpen: query.get('status') === 'open',
                        symbols:
                            query.get('symbols')?.split(',').filter(Boolean) ??
                            [],
                    }),
                )
            default:
                throw missing()
        }
    }

    /** What changes something: only looked at with `dry_run`, and done once for each key. */
    #change(
        { mode, broker }: StreamedAccount,
        group: string | undefined,
        id: string,
        { method, query, body, scopes, key }: Call,
    ): unknown {
        const isDry = query.get('dry_run') === 'true'
        if (!scopes.includes(`write:trading:${mode}`)) {
            throw new Problem(
                403,
                'insufficient_scope',
                `This app may not trade in ${mode} accounts.`,
            )
        }
        const done = this.#done.get(key ?? '')
        if (done !== undefined) {
            return done
        }
        const result =
            group === 'positions'
                ? closing(broker, id, isDry)
                : method === 'POST'
                  ? sending(broker, mode, body, isDry)
                  : method === 'PATCH'
                    ? changing(broker, id, body, isDry)
                    : canceling(broker, id, isDry)
        if (!isDry && key !== undefined) {
            this.#done.set(key, structuredClone(result))
        }

        return result
    }
}

function sending(
    broker: MockBroker,
    mode: string,
    body: Record<string, unknown>,
    isDry: boolean,
) {
    if (!isDry) {
        return submitted({ order: broker.send(body), warnings: [] })
    }
    const order = broker.draft(body)
    const price = Number(
        order.limit_price ?? order.stop_price ?? priceAt(order.symbol),
    )
    const worth = Number(listingOf(order.symbol)?.pointValue ?? 1)

    return preview({
        mode,
        order,
        estimated: {
            price: String(price),
            quantity: order.quantity,
            notional: (price * worth * Number(order.quantity)).toFixed(2),
        },
        warnings: [],
        blocked_by: [],
    })
}

function openOrder(broker: MockBroker, id: string): MockOrder {
    const order = broker.order(id)
    if (order === undefined) {
        throw missing()
    }
    if (!['new', 'held'].includes(order.status)) {
        throw new Problem(422, 'order_not_open', 'This order is over.')
    }

    return order
}

function changing(
    broker: MockBroker,
    id: string,
    body: Record<string, unknown>,
    isDry: boolean,
) {
    const order = openOrder(broker, id)
    if (isDry) {
        return preview({
            previous_order_id: id,
            order: MockBroker.changed(order, body),
            warnings: [],
        })
    }

    return submitted({
        previous_order_id: id,
        order_id: id,
        has_new_order_id: false,
        order: broker.modify(order, body),
        warnings: [],
    })
}

function canceling(broker: MockBroker, id: string, isDry: boolean) {
    if (id !== '') {
        const order = openOrder(broker, id)
        if (isDry) {
            return preview({ would_cancel: order })
        }
        broker.cancel(order)

        return submitted({ canceled_order_id: id })
    }
    const orders = broker.orders({ isOnlyOpen: true })
    if (isDry) {
        return preview({ would_cancel: orders, count: orders.length })
    }
    for (const order of orders) {
        broker.cancel(order)
    }

    return submitted({
        complete: true,
        stopped: false,
        canceled_order_ids: orders.map(order => order.id),
        failed: [],
        unknown_order_ids: [],
        not_attempted_order_ids: [],
    })
}

function closing(broker: MockBroker, symbol: string, isDry: boolean) {
    if (symbol !== '') {
        const position = broker.position(symbol)
        if (position === undefined) {
            throw missing()
        }

        return isDry
            ? preview({ would_close: position })
            : submitted({ position, order: broker.close(symbol) })
    }
    const positions = broker.positions()

    return isDry
        ? preview({ would_close: positions, count: positions.length })
        : submitted({
              complete: true,
              stopped: false,
              closed: positions.map(position => ({
                  position,
                  order: broker.close(position.symbol),
              })),
              failed: [],
              unknown_symbols: [],
              not_attempted_symbols: [],
          })
}

function unknownSymbol(): never {
    throw new Problem(
        422,
        'unknown_symbol',
        'The mock does not have this symbol.',
        'symbol',
    )
}

function barsOf(query: URLSearchParams) {
    const symbol = query.get('symbol') ?? ''
    const listing = listingOf(symbol)
    if (listing === undefined || listing.assetClass === 'option') {
        unknownSymbol()
    }
    const timeframe = query.get('timeframe') ?? '1d'
    const end = query.get('end')
    const { bars, olderEnd } = barsBefore(
        listing,
        timeframe,
        Number(query.get('limit') ?? 500),
        end === null ? undefined : Date.parse(end),
    )

    return {
        symbol,
        asset_class: listing.assetClass,
        timeframe,
        session: listing.assetClass === 'us_equity' ? 'regular' : 'continuous',
        data: bars,
        older_end: olderEnd,
    }
}

function optionDates(root: string) {
    const isListed = listingOf(root)?.assetClass === 'us_equity'
    const data = isListed
        ? expirations().map(one => ({ ...one, roots: [root] }))
        : []

    return { data, total: data.length, truncated: false }
}

function optionStrikes(query: URLSearchParams) {
    const data = strikesOf(
        query.get('symbol') ?? '',
        query.get('expiration_date') ?? '',
        query.get('option_type') === 'put' ? 'put' : 'call',
        Number(query.get('strike_count') ?? 12),
    )

    return { data, total: 100, truncated: true }
}

function tickersOf(query: URLSearchParams) {
    const typed = (query.get('query') ?? '').toUpperCase()
    const assetClass = query.get('asset_class')
    const fits = ({ symbol, about, contract = '' }: Listing) =>
        symbol.startsWith(typed) ||
        contract.startsWith(typed) ||
        about.toUpperCase().includes(typed)

    return LISTINGS.filter(
        one =>
            fits(one) && (assetClass === null || one.assetClass === assetClass),
    ).map((one, i) => ({
        id: `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`,
        name: one.symbol,
        asset_class: one.assetClass,
        exchange: 'MOCK',
        status: 'active',
        description: one.about,
        expiration_date: null,
        point_value: one.pointValue,
        min_move: one.minMove,
        current_contract:
            one.contract === undefined
                ? null
                : {
                      id: `00000000-0000-4000-9001-${String(i).padStart(12, '0')}`,
                      name: one.contract,
                      expiration_date: lastDayOf(one.contract),
                  },
        next_contract: null,
    }))
}

/** The third Friday of the month of a quarterly contract, as ESH2027. */
function lastDayOf(contract: string): string {
    const [, code = 'H', year] = /([HMUZ])(\d{4})$/.exec(contract) ?? []
    const month = 'HMUZ'.indexOf(code) * 3 + 2
    const first = new Date(Date.UTC(Number(year), month, 1)).getUTCDay()

    return new Date(Date.UTC(Number(year), month, 15 + ((12 - first) % 7)))
        .toISOString()
        .slice(0, 10)
}

const infoOf = (wanted: string): MockBrokerInfo => {
    const info = BROKERS.find(({ id, slug }) => [id, slug].includes(wanted))
    if (info === undefined) {
        throw missing()
    }

    return info
}
const nameOf = (slug: string, mode: string) =>
    `${infoOf(slug).name} ${mode === 'live' ? 'Live' : 'Paper'}`

const brokerOf = ({ id, slug, name, orderTypes }: MockBrokerInfo) => ({
    id,
    slug,
    name,
    is_prop_firm: false,
    supports_oauth: true,
    modes: ['live', 'paper'],
    powered_by: [],
    asset_classes: Object.keys(orderTypes),
})

const connectionOf = ({ id, mode, slug }: StreamedAccount) => ({
    id,
    name: nameOf(slug, mode),
    mode,
    enabled: true,
    broker_account_id: `DEMO-${mode.toUpperCase()}`,
    display_account_id: `DEMO-${mode.toUpperCase()}`,
    entry_locked: false,
    entry_lock_until: null,
    connection_id: id,
    broker_id: infoOf(slug).id,
    broker: infoOf(slug).name,
    broker_slug: slug,
    platform_broker_slug: slug,
})

function capabilitiesOf(brokerId: string, assetClass: string) {
    const info = infoOf(brokerId)
    const orderTypes = info.orderTypes[assetClass] ?? []
    const { modes, asset_classes: classes, ...broker } = brokerOf(info)
    const charted = info.isWithoutMarketData ? [] : classes

    return {
        ...broker,
        modes,
        asset_classes: classes,
        supports_shorting: true,
        supports_fractional: assetClass === 'crypto',
        supports_quotes: !info.isWithoutMarketData,
        supports_trailing_stop: orderTypes.includes('trailing_stop'),
        bracket_orders_enabled: info.brackets.includes(assetClass),
        supported_order_types: orderTypes,
        supported_entry_order_types: orderTypes,
        supported_short_order_types: orderTypes,
        time_in_forces: info.durations,
        default_time_in_force: info.durations[0],
        order_classes: ['simple', 'bracket', 'oto'],
        extended_hours: false,
        options_support: 'option' in info.orderTypes,
        index_options_support: false,
        futures_support: 'futures' in info.orderTypes,
        trailing_stop_leg_support: false,
        supported_modify_fields: [
            'quantity',
            'limit_price',
            'stop_price',
            'trail_amount',
            'trail_percent',
            'time_in_force',
        ],
        supported_modify_time_in_forces: info.durations,
        non_modifiable_order_statuses: [],
        non_modifiable_order_types: [],
        modify_returns_new_order_id: false,
        fractional_max_decimals: 6,
        equity_includes_open_pl: true,
        netting_asset_classes: [],
        supported_quote_currencies: [],
        supported_order_statuses: ['new', 'held', 'filled', 'canceled'],
        live_quote_asset_classes: charted,
        live_quote_modes: modes,
        delayed_live_quote_modes: [],
        live_trade_update_modes: modes,
        historical_bar_asset_classes: charted,
        live_bar_asset_classes: charted,
        modes_without_order_fees: [],
        default_mode: 'paper',
        requires_mode_choice: true,
        supports_both_modes: true,
    }
}
