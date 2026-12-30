# TradersPost chart demo

A trading chart with live candles, your positions and orders on it, and an order form. Built with the
[TradersPost TypeScript SDK](https://github.com/TradersPost/traderspost-typescript-sdk), and made to be forked: start your own trading app from it.

[![CI](https://github.com/TradersPost/traderspost-chart-demo/actions/workflows/ci.yml/badge.svg)](https://github.com/TradersPost/traderspost-chart-demo/actions/workflows/ci.yml)

![The chart with a position, its take profit and stop loss, open orders and the order form, all with invented data](docs/screenshot.png)

> **A demo, not trading advice.** It can place real orders if you allow live trading. Try it with a paper account, read the code before you
> trust it with money, and use it at your own risk.

## Try it in a minute

You need [Node](https://nodejs.org) 24 or newer, and no account:

```bash
git clone https://github.com/TradersPost/traderspost-chart-demo.git
cd traderspost-chart-demo
npm ci
npm run demo
```

Open http://127.0.0.1:8899 and choose "Sign in to TradersPost", then "Allow". The accounts, prices and orders are invented and gone when you stop it.

## Use it with your TradersPost account

```bash
npm run dev
```

Open http://127.0.0.1:8899 and sign in on TradersPost. There is no key to create and nothing to configure: the app registers itself and never
sees your password. It asks for paper trading only, unless you tick "Also allow trading with real money".

**The public API is not open to everyone yet.** Until it is, use `npm run demo`. The [documentation](https://docs.traderspost.io) has the news.

## What it does

- Live candles for stocks, crypto, forex, futures and options, with older ones as you scroll back
- Positions, orders and fills on the chart: drag an order to change it, or cancel and close with the × on its line
- An order form with market, limit, stop, stop limit and trailing stop orders, take profit and stop loss, and sizing by risk
- An option chain with live prices
- Account value, open profit and buying power, live
- A preview from the broker before anything is sent

## Make it yours

Fork it, run `npm run demo`, and change it. [AGENTS.md](AGENTS.md) tells AI coding tools such as Claude Code, Codex and Cursor how the
app works and what must not break, such as sending an order twice. Some ideas to ask for:

- "Add a watchlist beside the chart with live prices."
- "Show today's closed trades and their total profit."
- "Add an alert when the price crosses a line I draw."
- "Give it a light theme with my colors."

To put it online:

1. Run `npm run build`. The app is then in `dist/`: static files for any web host, with nothing to run on a server.
2. Serve it over `https` at the root of a domain. It registers that address with TradersPost by itself at the first sign-in.
3. Give it your own logo (`src/assets/`; the TradersPost ones are trademarks) and your own name (`APP_NAME` in [`session.ts`](src/traderspost/session.ts), which people see when they sign in), and keep the Vela mark on the chart and the `NOTICE.txt` in the build.

## What it shows of the SDK

|                                         | SDK                                                 | Here                                                                       |
| --------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------- |
| Sign in without a server or a secret    | `OAuth` with PKCE                                   | [`session.ts`](src/traderspost/session.ts)                                 |
| A client that asks for a fresh token    | `createClient({ tokenProvider })`                   | [`client.ts`](src/traderspost/client.ts)                                   |
| Preview, then send an order once        | `orders.previewCreate`, `orders.create`             | [`trader.ts`](src/desk/trader.ts)                                          |
| Change, cancel and close                | `orders.modify`, `orders.cancel`, `positions.close` | [`trader.ts`](src/desk/trader.ts)                                          |
| Live bars, quotes, orders and positions | `stream()`                                          | [`live.ts`](src/traderspost/live.ts)                                       |
| Keep up after a lost connection         | `resync()`                                          | [`live.ts`](src/traderspost/live.ts), [`book.ts`](src/traderspost/book.ts) |
| History, a page at a time               | `bars.list`                                         | [`bars.ts`](src/traderspost/bars.ts)                                       |
| What each broker takes                  | `brokers.getCapabilities`                           | [`capabilities.ts`](src/traderspost/capabilities.ts)                       |
| Option chains                           | `options.listExpirations`, `options.listStrikes`    | [`chain.ts`](src/desk/chain.ts)                                            |
| Errors a person can act on              | `ApiError`, `ValidationError`                       | [`errors.ts`](src/traderspost/errors.ts)                                   |

## How it works

**There is no server.** The page signs in with OAuth and calls the API itself. The tokens are kept for the open tab (`sessionStorage`) and are
gone when it closes. Any script in the page could read them, so it loads none from elsewhere, and its `Content-Security-Policy` lets it talk to
TradersPost only. If your app needs more than that, keep the tokens on a server.

**Orders** are previewed, confirmed by the person and sent once. They are never sent again by themselves: after a failure that may have reached
the broker, the app says to check first.

**Positions and orders** are read once and then kept by the stream. They are read again only after the stream was away or skipped a change.

**Balances** are in no stream. They are read once, move with the prices of the open positions, and are read again after an order or position
changed.

**Market data** is that of the account's broker. When it has none or does not answer, the chart shows that of TradersPost, and always says whose
it is. Only when a broker has history but no live candles, the newest are read every 5 seconds.

## Good to know

- Holidays and early closes of the markets are not in the API: the hours are in [`market-hours.ts`](src/chart/market-hours.ts).
- A take profit or stop loss cannot be added to a position that is already open, as a pair that cancels each other. Send them with the entry.
- Sizing by risk does not count fees, or a fill past the stop loss.
- To use another API address, copy the line in [`.env`](.env) to `.env.local` and change it there.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) for security problems.

## License

[Apache 2.0](LICENSE). The chart is [Vela](https://velacharts.dev) by LuxAlgo and the font is [Inter](https://rsms.me/inter/): see [NOTICE](NOTICE).
