# Rules for working on this app

For AI coding tools and for people. This app places real orders when its user allows it, so read "Never break these" first.

## What it is

A trading chart in the browser, for every broker TradersPost supports: TypeScript, React and Vite, with no server of its own. It calls the
TradersPost API with [`@traderspost/sdk`](https://www.npmjs.com/package/@traderspost/sdk) and draws with [Vela](https://velacharts.dev).

It is made with the [TradersPost App Kit](https://github.com/TradersPost/traderspost-app-kit), npm packages that other apps use too:

| Package                 | What it does here                                                                                                                |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `@traderspost/accounts` | Accounts, live positions, orders, profit, balances, what a broker takes, errors                                                  |
| `@traderspost/chart`    | The chart, where its bars come from, and the trades that are drawn on it                                                         |
| `@traderspost/orders`   | What an order may be, its size by risk, the question before it and sending it                                                    |
| `@traderspost/react`    | The components: chart, account menu, symbol search, order form, option chain, tables, dialogs, broker logos and `useStore`       |
| `@traderspost/ui`       | The general components, those of [shadcn/ui](https://ui.shadcn.com): tabs, badges, cards, menus, fields and more. And the colors |
| `@traderspost/sign-in`  | The sign-in to TradersPost, its tokens and their renewal                                                                         |
| `@traderspost/mock`     | The pretend API of `npm run demo` and the tests                                                                                  |
| `@traderspost/vite`     | The security policy, the license texts and the port of the build                                                                 |

Until they are on npm, `package.json` links to the files of their GitHub release, which npm 12 only takes with the `.npmrc` here. A change of one of these is made in that repository, not in `node_modules`. How something looks is here.

Three indicators of the chart, the expected move, the VIX term structure and In Play, come from [`@traderspost/indicators`](https://github.com/TradersPost/traderspost-indicators), a package of its own, through
`src/indicators.ts`. Two of them need the daily closes of Cboe, which `closesPlugin` in `vite.config.ts` serves from the dev and the preview
server of Vite: that is the one thing here that a server does, and it reads nothing of the person.

## Commands

| Command            | What it does                                                                          |
| ------------------ | ------------------------------------------------------------------------------------- |
| `npm run demo`     | Runs it with invented accounts, at http://127.0.0.1:8899. **Use this while you work** |
| `npm run dev`      | Runs it against TradersPost, with the accounts of whoever signs in                    |
| `npm run check`    | Lint, types, unit tests and build. Has to pass before a change is done                |
| `npm run test:e2e` | The built app in a browser, against the mock                                          |
| `npm run format`   | Formats the code                                                                      |

The demo has a scenario for what can go wrong, such as `broker-down`, `market-closed` and `new-person`. Start in one with
`MOCK_SCENARIO=crash npm run demo`, or go to another while it runs:

```bash
curl http://127.0.0.1:8898/mock/scenarios
curl -X PUT http://127.0.0.1:8898/mock/scenario -d '{"name":"crash"}'
```

Port 8899 can only be used by one of them at a time.

## Never break these

1. **Every order is previewed, confirmed by the person, then sent once.** Each call that changes something has a `preview…` one in the SDK.
   The `Trader` of `@traderspost/orders` does that, and is the only way to send. No file here calls a method of the client that changes something.
2. **Never send an order again by yourself.** After a timeout it may have reached the broker. Say so, and let the person look first
   (`mayHaveBeenSent` of `@traderspost/accounts`).
3. **Paper trading by default.** Live trading is asked for with its own checkbox at the sign-in, and a live account is always marked as one.
4. **A refresh token is used once.** `@traderspost/sign-in` takes care of it. Do not read or store the tokens yourself.
5. **No secret in the code or in `.env`.** `VITE_` variables end up in the page. The app needs no client secret.
6. **No script from another site,** and no wider `Content-Security-Policy` than needed: any script in the page can read the tokens.
7. **No polling of orders, positions or balances.** They are read once, then the stream tells of changes.
8. **Keep the Vela mark on the chart** and the `NOTICE` file. Its license asks for both.

Test with `npm run demo` or a paper account. Never place an order in a live account to try something out.

## Where things are

| Where              | What is in it                                                      |
| ------------------ | ------------------------------------------------------------------ |
| `src/page/`        | The page: its header, and what is where                            |
| `src/traderspost/` | The sign-in and the client of the API                              |
| `src/desk/`        | The table below the chart, and the order form beside it            |
| `src/welcome/`     | The sign-in, the 3D scene behind it, and the flight into the chart |
| `src/workspace.ts` | Everything behind the page, put together. No React in it           |
| `src/theme.ts`     | Dark or light, made before anything is drawn                       |
| `src/main.tsx`     | Shows the sign-in or the page                                      |
| `mock/`            | Runs the app on invented accounts. Not part of the build           |
| `test/`, `e2e/`    | Unit tests (Vitest) and browser tests (Playwright)                 |

## React draws, plain TypeScript thinks

- A `.ts` file knows nothing of React. What changes over time is a `Store` (of `@traderspost/accounts`): it holds the state, has the methods that
  change it and calls `changed()`.
- A `.tsx` file draws. It reads a store with `useStore(store)`, calls its methods, and keeps in `useState` only what nobody else needs, such as
  the open tab. Prices tick faster than anyone reads: `useStore(store, 50)` draws at most every 50 ms. Do not use that for a store that a field is
  bound to, as what is typed would come late.
- A rule about orders is a function with a test in `@traderspost/orders`, not a line in a component. Its words are in `@traderspost/orders/text`.
- Vela and the 3D scene draw in an element of their own, which React leaves alone (`ChartStage` of `@traderspost/react/chart`).
- Take a component before you write markup: one for trading, and `Button`, `Check` and `Dialog`, from `@traderspost/react`, and anything general from `@traderspost/ui`, such as `@traderspost/ui/tabs`. A plain
  `<button>`, `<input>` or link has no look of its own.
- The styles of a component are in the `.module.css` beside it. `src/styles.css` has the colors. What a module says wins over the look of a component.

## How the code is written

- Types are strict. No `any`, no `!`: check, or throw with a message that says what is wrong.
- Prices and quantities come as text in the API. Keep the text for what is sent, and use numbers only to draw and to estimate.
- What a broker takes comes from its capabilities (`Capabilities` of `@traderspost/accounts`). Do not write rules for one broker: the app has to work with
  each one TradersPost supports, and with the next.
- An account is shown with `BrokerLogo` and its name beside it. Its logo comes from TradersPost, by the
  broker's name, and is a trademark of its owner: do not change its colors or shape, and never say that a broker is a
  partner.
- What comes from the API or the person is drawn as text by React, never with `dangerouslySetInnerHTML`.
- Words on the screen are those of a trader, not of the API.
- What waits for the API is as large before the answer as after it, with `Pending` where a value will be. A value that turns
  out not to be known is a dash, so that nothing on the screen moves.
- What the app remembers goes through `readStored`, `writeStored` and `onStored` of `@traderspost/accounts`, never straight to `localStorage`: then one
  `setStorage` keeps all of it on a server. Look at what comes back before you use it, as it can be of an older version.
- Colors are the variables of `@traderspost/ui`, with the names of shadcn/ui (`--foreground`, `--card`, `--border` and so on), so that the light theme works too.
- A change of behavior comes with a test. When the app starts to use another endpoint, `@traderspost/mock` has to
  have it too: add it there.

## Where to look things up

- The API: https://docs.traderspost.io
- The SDK: `node_modules/@traderspost/sdk/README.md` and its types
- The App Kit: the `README.md` and `src/` of each package in `node_modules/@traderspost/`
- The chart: `node_modules/@luxalgo/vela/llms.txt` and `node_modules/@luxalgo/vela/docs/`
