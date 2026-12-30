# Rules for working on this app

For AI coding tools and for people. This app places real orders when its user allows it, so read "Never break these" first.

## What it is

A trading chart in the browser: plain TypeScript, Vite, no framework and no server of its own. It calls the TradersPost API with
[`@traderspost/sdk`](https://www.npmjs.com/package/@traderspost/sdk) and draws with [Vela](https://velacharts.dev).

## Commands

|                    |                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------- |
| `npm run demo`     | Runs it with invented accounts, at http://127.0.0.1:8899. **Use this while you work** |
| `npm run dev`      | Runs it against TradersPost, with the accounts of whoever signs in                    |
| `npm run check`    | Lint, types, unit tests and build. Has to pass before a change is done                |
| `npm run test:e2e` | The built app in a browser, against the mock                                          |
| `npm run format`   | Formats the code                                                                      |

Port 8899 can only be used by one of them at a time.

## Never break these

1. **Every order is previewed, confirmed by the person, then sent once.** Each call that changes something has a `preview…` one in the SDK.
   `src/desk/confirmation.ts` is the only way to send, and `src/desk/trader.ts` the only file that calls the broker.
2. **Never send an order again by yourself.** After a timeout it may have reached the broker. Say so, and let the person look first
   (`mayHaveBeenSent` in `src/traderspost/errors.ts`).
3. **Paper trading by default.** Live trading is asked for with its own checkbox at the sign-in, and a live account is always marked as one.
4. **A refresh token is used once.** `src/traderspost/session.ts` removes it before it is sent. Sending one twice ends the sign-in.
5. **No secret in the code or in `.env`.** `VITE_` variables end up in the page. The app needs no client secret.
6. **No script from another site,** and no wider `Content-Security-Policy` than needed: any script in the page can read the tokens.
7. **No polling of orders, positions or balances.** They are read once, then the stream tells of changes.
8. **Keep the Vela mark on the chart** and the `NOTICE` file. Its license asks for both.

Test with `npm run demo` or a paper account. Never place an order in a live account to try something out.

## Where things are

|                    |                                                                          |
| ------------------ | ------------------------------------------------------------------------ |
| `src/traderspost/` | All use of the API: sign-in, client, streams, bars, orders and positions |
| `src/chart/`       | The chart: Vela, where its bars come from, the price in the header       |
| `src/trades/`      | Positions, orders and fills drawn on the chart                           |
| `src/desk/`        | The table, the order form, the option chain and the confirmations        |
| `src/symbols/`     | Search                                                                   |
| `src/welcome/`     | The 3D scene behind the sign-in. It only decorates                       |
| `src/app.ts`       | Puts them together                                                       |
| `mock/`            | A stand-in for the API with invented data. Not part of the build         |
| `test/`, `e2e/`    | Unit tests (Vitest) and browser tests (Playwright)                       |

## How the code is written

- Types are strict. No `any`, no `!`: check, or throw with a message that says what is wrong.
- Prices and quantities come as text in the API. Keep the text for what is sent, and use numbers only to draw and to estimate.
- What a broker takes comes from its capabilities (`src/traderspost/capabilities.ts`). Do not write rules for one broker.
- What comes from the API or the person is put in the page with `textContent` or `el()` from `src/dom.ts`, never as HTML.
- Words on the screen are those of a trader, not of the API.
- A change of behavior comes with a test. When the app starts to use another endpoint, add it to `mock/server.ts` too.

## Where to look things up

- The API: https://docs.traderspost.io
- The SDK: `node_modules/@traderspost/sdk/README.md` and its types
- The chart: `node_modules/@luxalgo/vela/llms.txt` and `node_modules/@luxalgo/vela/docs/`
