# TradersPost Chart

**One trading app for every broker TradersPost supports.** A chart with live candles, your positions and orders on it, and an order form. Built
with React, the [TradersPost App Kit](https://github.com/TradersPost/traderspost-app-kit) and the
[TradersPost TypeScript SDK](https://github.com/TradersPost/traderspost-typescript-sdk).

**An official TradersPost app, made to be changed by you and your AI coding agent:** take it as the start of [your own app](#build-your-own-app-from-it).

**Works with** Tradovate · NinjaTrader · TradeStation · Alpaca · Interactive Brokers · ProjectX · Robinhood · tastytrade · Webull ·
E\*TRADE · Tradier · Coinbase · Kraken · Binance · OANDA · Public.com · Crypto.com · Bybit · [all of them](https://traderspost.io/connections)

[![CI](https://github.com/TradersPost/traderspost-chart-app/actions/workflows/ci.yml/badge.svg)](https://github.com/TradersPost/traderspost-chart-app/actions/workflows/ci.yml)

![The chart with a position, its take profit and stop loss, open orders and the order form, all with invented data](docs/screenshot.png)

> **Not trading advice.** It can place real orders if you allow live trading. Try it with a paper account, read the code before you
> trust it with money, and use it at your own risk.

[Build your own](#build-your-own-app-from-it) · [Try it](#try-it-in-a-minute) · [Your broker](#it-works-with-your-broker) · [Your account](#use-it-with-your-traderspost-account) · [What it does](#what-it-does) ·
[Make it yours](#make-it-yours) · [The SDK in it](#what-it-shows-of-the-sdk) · [How it works](#how-it-works) ·
[When something is off](#when-something-is-off)

## Build your own app from it

**This repository is a starting point for you and an AI coding agent,** such as [Claude Code](https://claude.com/claude-code), [Codex](https://openai.com/codex) or [Cursor](https://cursor.com). You say what
your app should do, and the agent changes the code. The parts that are hard to get right are here already: the sign-in, live prices and positions, orders that are confirmed and sent once.

1. **Get the code** and run it with invented accounts, as [below](#try-it-in-a-minute).
2. **Open the folder in your agent** and tell it what you want to make:

    ```text
    Read README.md and AGENTS.md first. I want to turn this app into my own:
    a trading app for my futures accounts, with two charts of the same contract and my daily profit at the top.

    Ask me what you need to know, and show me a short plan before you change anything.
    Try it out with the invented accounts of `npm run demo`, never with a live account.
    When it works, run `npm run check` and `npm run test:e2e`, and show me how it looks.
    ```

3. **Look at it, and ask for the next change.** There are more ideas under [Make it yours](#make-it-yours).

[AGENTS.md](AGENTS.md) is written for the agent: where things are, how to test a change, and what must never break, such as sending an order twice.
Most agents read it by themselves. Before you trade real money with what you made, have the code that sends orders reviewed, and try it with a paper account.

## Try it in a minute

You need [Node](https://nodejs.org) 24 or newer, and no account:

```bash
git clone https://github.com/TradersPost/traderspost-chart-app.git
cd traderspost-chart-app
npm ci
npm run demo
```

Open http://127.0.0.1:8899 and choose "Sign in to TradersPost", then "Allow". The accounts, prices and orders are invented and gone when you stop it.

Then try this:

1. Choose **Trade**, enter a quantity, a take profit and a stop loss, and review the order. Nothing is sent before you confirm it.
2. Drag the take profit or stop loss on the chart to another price, or cancel it with its ×.
3. Search for `AAPL` and choose **Options** to pick a contract by its bid or ask.
4. Choose another account in the menu. The order form then offers what that broker takes.
5. Scroll the chart back in time: older candles load as you go.
6. Choose **Replay** and a bar, and watch the past again. Then open two charts and compare.

## It works with your broker

You connect your brokers [in TradersPost](https://app.traderspost.io/app/trading/brokers/choose), and all their accounts are in the menu of the
app. The code is the same for each: there is one API to learn, and no broker to integrate.

<img src="docs/accounts.png" width="420" alt="The account menu: live and paper accounts of several brokers, each with its logo">

The app asks the API what each broker takes, and offers that:

```ts
const can = await client.brokers.getCapabilities({
    id: brokerId,
    assetClass: 'us_equity',
})

can.supportedOrderTypes // ['market', 'limit', 'stop', …]
can.bracketOrdersEnabled // Whether an order can have a take profit and a stop loss.
```

So the order form differs by broker: one has trailing stops, another has options, a third has neither. When a broker shares no market data, the
chart has that of TradersPost for stocks, crypto and forex. A broker that TradersPost adds later works without a change here:
its logo comes from TradersPost by the name the API gives it, or is its first letter when there is none (`BrokerLogo` of `@traderspost/react`).

The names and logos of brokers belong to their owners. They only show what TradersPost connects to, and mean no partnership or endorsement. The
license of this code does not cover them, so check what each owner allows before you use them in an app of your own.

## Use it with your TradersPost account

```bash
npm run dev
```

Open http://127.0.0.1:8899 and sign in on TradersPost. There is no key to create and nothing to configure: the app registers itself and never
sees your password.

![The sign-in screen: a market of candles in 3D, with the logos of well-known brokers in a curve above it](docs/sign-in.png)

It asks for as little as it needs, and TradersPost shows you the list before you allow it:

| Permission            | For                                               |
| --------------------- | ------------------------------------------------- |
| `read:account`        | Your broker accounts                              |
| `read:trading`        | Positions, orders and balances                    |
| `write:trading:paper` | Orders in paper accounts                          |
| `stream:market`       | Live candles and quotes                           |
| `stream:trading`      | Live changes of positions and orders              |
| `write:trading:live`  | Orders with real money, **only when you tick it** |

**The public API is not open to everyone yet.** Until it is, use `npm run demo`. The [documentation](https://docs.traderspost.io) has the news.

## What it does

**The chart** has live candles for stocks, crypto, forex, futures and options, from one minute to one month, with drawing tools and older candles
as you scroll back. The address of the page holds the symbol and the timeframe, so a chart can be bookmarked.

**Your own indicators:** put a file with `defineIndicator` of [`@traderspost/engine`](https://github.com/TradersPost/traderspost-app-kit/tree/main/packages/engine#your-own-indicators) into `library/indicators/`, and
it is in the list of the chart. `?indicator=` with the name of the file in the address puts it on the chart.

**Tools for the chart** are above it: more than 100 indicators, nine chart types, percent and logarithmic scales, other symbols to compare with, a replay
of the past bar by bar, a picture to save and full screen. Press `?` for the keys. Drawings and indicators are there again when you come back.
Three of the indicators are from [`@traderspost/indicators`](https://github.com/TradersPost/traderspost-indicators): the expected move of the day from the VIX or the VXN, the VIX term structure, and In
Play, which says whether a market trades and moves more than it normally has by this time of the day.

**Up to four charts** side by side or below each other, which can move together. The header and the order form go with the one you clicked last.

![Two charts side by side in the light theme, with a watchlist beside them. All data is invented](docs/charts.png)

**A watchlist** with live prices, and **price alerts:** set one with the + at a price of the chart, or with **Alerts**. The app tells you when the price is
reached, and when an order fills, with a sound, a voice that says "Order filled" or a notification. It has to be open for that: it is no stop order.

**Dark or light,** in the settings.

**Your trades are on it.** Positions, open orders and fills are drawn where they happened. Drag an order to change it, and cancel or close with the
× on its line.

**The order form** takes market, limit, stop, stop limit and trailing stop orders, as far as the broker does, with a take profit and a stop loss.
Give the most you want to risk and it works out the quantity. It shows what the order can make and lose, and warns when an exit is on the wrong side.

**Every order is reviewed first.** The broker is asked for a preview, and nothing is sent until you confirm it:

![The review of a buy order: its value, and what its take profit makes and its stop loss loses](docs/review.png)

**Options** have a chain with live prices. Choose an ask to buy or a bid to sell, and the order form opens with that contract:

![The option chain of a stock, with bids and asks of calls and puts beside each strike](docs/options.png)

**The account** is below the chart: its value, open profit and buying power, live, and lists of positions, open orders and closed orders, with
"Close all" and "Cancel all". Closing asks whether to cancel the open orders of the position first. Click an order to see all of it: its fills, fees, history and the exits that belong to it.

**The ⓘ beside a symbol** says what it is: its live bid and ask, where the price is in its day and its year, when a contract expires, what one step of
its price is worth, and what you have in it.

| A symbol                                                                                                                                             | An order                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/symbol.png" width="400" alt="The details of a future: its price, its day and its year, what a move is worth, and the position in it"> | <img src="docs/order.png" width="400" alt="The details of a filled order: its fill, its history, and the take profit and stop loss with it"> |

**It works on a phone** too:

|                                                Chart                                                 |                                  Order form                                  |                                        Review                                         |
| :--------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------: |
| <img src="docs/phone-chart.png" width="250" alt="The chart on a phone, with the positions below it"> | <img src="docs/phone-order.png" width="250" alt="The order form on a phone"> | <img src="docs/phone-review.png" width="250" alt="The review of an order on a phone"> |

## Make it yours

Some ideas to ask your agent for:

- "Group my watchlist by sector, and sort it by today's change."
- "Show today's closed trades and their total profit."
- "Add an alert when the price crosses a line I draw."
- "Give it my colors, in dark and in light."

To put it online:

1. Run `npm run build`. The app is then in `dist/`: static files for any web host, with nothing to run on a server.
2. Serve it over `https` at the root of a domain. It registers that address with TradersPost by itself at the first sign-in.
3. Give it your own logo (`src/assets/`; the TradersPost ones are trademarks) and your own name (`appName` in [`sign-in.ts`](src/traderspost/sign-in.ts), which people see when they sign in), and keep the Vela mark on the chart and the `NOTICE.txt` in the build.

## Keep it on your server

The app remembers your watchlist, price alerts, indicators, drawings, the theme and what is open in the browser. To have that on every device of a person, keep it on your server. It is one call,
as the first thing in `open` of [`main.tsx`](src/main.tsx), when the person is signed in and before the page is drawn:

```ts
import { openServerStorage, setStorage } from '@traderspost/accounts'

setStorage(
    await openServerStorage({
        // Everything of this person: { 'traderspost-theme': 'light', ... }
        load: () => fetch('/api/kept').then(answer => answer.json()),
        save: async (key, value) => {
            const answer = await fetch(`/api/kept/${encodeURIComponent(key)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(value),
                keepalive: true,
            })
            if (!answer.ok) {
                throw new Error(`Not saved: ${answer.status}`)
            }
        },
    }),
)
```

Nothing else in the app changes: the parts of the App Kit keep theirs there, and what you add with `readStored` and `writeStored` goes there too. Your server needs a sign-in of its own and one
table with the person, the key and the value. More is in the
[App Kit](https://github.com/TradersPost/traderspost-app-kit/tree/main/packages/accounts#keep-it-on-your-server). The tokens of TradersPost stay in the tab.

## Find your way in the code

It is TypeScript with [React](https://react.dev) and [Vite](https://vite.dev). React draws the page (`.tsx`), and everything else is plain
TypeScript (`.ts`) that knows nothing of it. The parts
that every trading app needs are not here but in the [TradersPost App Kit](https://github.com/TradersPost/traderspost-app-kit), which works with Vue,
Svelte or no framework too: `@traderspost/accounts` keeps the positions, orders and balances, `@traderspost/chart` draws the chart with them,
`@traderspost/orders` has the rules of the order form and sends an order once, `@traderspost/sign-in` signs people in, and `@traderspost/mock` is the
pretend API of the demo and the tests. `@traderspost/react` has what they look like in React: the order form, the option chain, the tables, the dialogs,
the menu of accounts, the symbol search, and `useStore`, the one small hook where React and the rest meet. It is built on `@traderspost/ui`,
which has the tabs, buttons, fields and colors of any app, those of [shadcn/ui](https://ui.shadcn.com).

| Folder                                 | What is in it                                                      |
| -------------------------------------- | ------------------------------------------------------------------ |
| [`src/traderspost/`](src/traderspost)  | The sign-in and the client of the API                              |
| [`src/desk/`](src/desk)                | The table below the chart, and the order form beside it            |
| [`src/welcome/`](src/welcome)          | The sign-in, the 3D scene behind it, and the flight into the chart |
| [`src/page/`](src/page)                | The page and its header                                            |
| [`src/workspace.ts`](src/workspace.ts) | Everything behind the page, put together                           |
| [`mock/`](mock)                        | Runs the app on invented accounts, with `@traderspost/mock`        |
| [`test/`](test), [`e2e/`](e2e)         | Unit tests, and tests of the built app in a browser                |

| Command            | What it does                                                                       |
| ------------------ | ---------------------------------------------------------------------------------- |
| `npm run demo`     | Runs the app with invented accounts                                                |
| `npm run dev`      | Runs it with your TradersPost account                                              |
| `npm run check`    | Lint, types, unit tests and build                                                  |
| `npm run test:e2e` | The browser tests. The first time, run `npx playwright install chromium` before it |
| `npm run format`   | Formats the code                                                                   |
| `npm run build`    | Makes the files to put online, in `dist/`                                          |

## What it shows of the SDK

This is the heart of it: a client, a preview, an order, and its changes as they happen.

```ts
import { createClient, OrderSide, OrderType } from '@traderspost/sdk'

const client = createClient({ tokenProvider: () => signIn.token() })
const order = {
    id: accountId,
    body: {
        symbol: 'BTC-USD',
        side: OrderSide.Buy,
        orderType: OrderType.Limit,
        quantity: '0.1',
        limitPrice: '60000',
    },
}

// What it would do, without sending it.
const { estimated, warnings } = await client.orders.previewCreate(order)

// Once the person agrees.
const sent = await client.orders.create(order)

// And what becomes of it.
const stream = client.stream()
stream.subscribe({ channels: ['orders'], accounts: [accountId] })
stream.on('*', event => console.log(event))
await stream.start()
```

The app has the rest, which a real one needs:

| What                                    | SDK                                                 | Here                                     |
| --------------------------------------- | --------------------------------------------------- | ---------------------------------------- |
| Sign in without a server or a secret    | `OAuth` with PKCE                                   | `@traderspost/sign-in`                   |
| A client that asks for a fresh token    | `createClient({ tokenProvider })`                   | [`client.ts`](src/traderspost/client.ts) |
| Preview, then send an order once        | `orders.previewCreate`, `orders.create`             | `@traderspost/orders`                    |
| Change, cancel and close                | `orders.modify`, `orders.cancel`, `positions.close` | `@traderspost/orders`                    |
| Live bars, quotes, orders and positions | `stream()`                                          | `@traderspost/accounts`                  |
| Keep up after a lost connection         | `resync()`                                          | `@traderspost/accounts`                  |
| History, a page at a time               | `bars.list`                                         | `@traderspost/accounts`                  |
| What each broker takes                  | `brokers.getCapabilities`                           | `@traderspost/accounts`                  |
| What a symbol is                        | `tickers.list`, `bars.list`, `stream.quotes`        | `@traderspost/chart`                     |
| Option chains                           | `options.listExpirations`, `options.listStrikes`    | `@traderspost/accounts`                  |
| Errors a person can act on              | `ApiError`, `ValidationError`                       | `@traderspost/accounts`                  |

## How it works

**There is no server.** The page signs in with OAuth and calls the API itself. The tokens are kept for the open tab (`sessionStorage`) and are
gone when it closes. Any script in the page could read them, so it loads none from elsewhere, and its `Content-Security-Policy` lets it talk to
TradersPost only, where the logos of the brokers are too. If your app needs more than that, keep the tokens on a server.

**Orders** are previewed, confirmed by the person and sent once. They are never sent again by themselves: after a failure that may have reached
the broker, the app says to check first.

**Positions and orders** are read once and then kept by the stream. They are read again after the stream was away or skipped a change, and
positions also when it told only a part of what changed.

**Prices** come from the stream: those of the option chain, and those that profit and loss are worked out from in the app.

**Balances** are in no stream, on purpose: the app moves them with the prices of the open positions. They are read once, and again after an
order or position changed.

**Market data** is that of the account's broker. When it has none or does not answer, the chart shows that of TradersPost, and always says
whose it is. TradersPost has candles of stocks, crypto and forex, and none of futures yet: a chart of a future needs an account at a broker
that shares them, as TradeStation does. The live quotes of TradersPost do have futures and options:
they price the positions and the option chain of an account whose broker streams none, as Tradovate. The demo with invented accounts has them all. Only when a broker has history but no live candles,
the newest are read every 5 seconds.

## Good to know

- The chart has the usual hours of the markets. The API tells of holidays and early closes, but the app does not ask for them yet.
- A take profit or stop loss cannot be added to a position that is already open, as a pair that cancels each other. Send them with the entry.
- Sizing by risk does not count fees, or a fill past the stop loss.
- To use another API address, copy the line in [`.env`](.env) to `.env.local` and change it there.
- The expected move and the VIX term structure, two indicators of [`@traderspost/indicators`](https://github.com/TradersPost/traderspost-indicators), need the daily closes of Cboe. A page can not get those by
  itself, so `closesPlugin` in [`vite.config.ts`](vite.config.ts) answers for them from `npm run demo`, `npm run dev` and `vite preview`, and
  only when a chart shows one of the two. On a server without Vite, mount `historyHandler` of the package: without it these two draw nothing.

## When something is off

| What you see                                 | What to do                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `Port 8899 is already in use`                | `npm run dev` and `npm run demo` use the same port. Stop the other one first                    |
| You have to sign in again in a new tab       | That is on purpose: a sign-in belongs to its tab                                                |
| "Live in another tab"                        | Your plan limits how many live streams are open. Return to this tab to go on                    |
| Market data from TradersPost                 | Your broker has none for this symbol, or did not answer                                         |
| "It is not clear if this went through"       | No answer came back. Look at your orders and positions before you try again                     |
| "This app may not trade with real money yet" | Real money was not allowed at the sign-in. Choose "Sign in again to allow it" in the order form |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md) for security problems.

## License

[Apache 2.0](LICENSE). The chart is [Vela](https://velacharts.dev) by LuxAlgo and the font is [Inter](https://rsms.me/inter/): see [NOTICE](NOTICE).
