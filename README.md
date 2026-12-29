# Budget dashboard

See where your money goes each month, and what is left to spend.

![The dashboard with made-up sample data: spending, money in, budgets and charts](screenshot.png)

- **Dashboard.** Spending so far against the same day last month, budgets by category, six months of history, and a searchable list.
- **Import from your bank.** Reads the CSV files banks export. It works out the columns itself and shows them for checking. Importing the same file twice adds nothing twice.
- **Learns categories.** Once a shop has a category, later imports from that shop get it too.
- **Exact amounts.** Money is stored in whole sen, so totals are never off by a rounding error.

Built with TypeScript, Next.js and PostgreSQL. The charts are plain SVG and CSS, without a chart library. They work with a keyboard, on a phone and in dark mode.

## Run it

You need Node.js 24 or newer.

```
npm install
npm run build
npm start
```

Open http://127.0.0.1:8300 and choose **Try with sample data** to look around. You can remove the sample data later with one click.

There is no database to install. By default the app runs PostgreSQL inside Node ([PGlite](https://pglite.dev)) and saves to the `data` folder. Only one copy of the app can use that folder at a time.

To use a PostgreSQL server instead, set its address first:

```
DATABASE_URL=postgres://user:password@host:5432/budget
```

The tables are created on the first start.

## Test it

```
npm test
```

The database tests run twice, once on the built-in PostgreSQL and once through the network driver used for a server.

## How it works

- `lib/csv.ts` reads bank files in the browser. It skips account details above the headings, and handles separate or signed amounts, card statements, and several date styles.
- `lib/data.ts` holds every database query. Totals are added up by PostgreSQL, not by the page.
- Each imported row gets a key made from its date, amount, description and position among identical rows. The database refuses a key it already has. That way two coffees on one day both count, but importing the file again adds neither.
- `app/actions.ts` receives changes from the page. Every value is checked again on the server.

## Settings

| Variable | Default | |
|---|---|---|
| `DATABASE_URL` | none | Address of a PostgreSQL server |
| `DATA_DIR` | `data/postgres` | Folder for the built-in database |
| `ALLOWED_HOSTS` | `127.0.0.1,localhost` | Addresses the app answers to |

## Before putting it online

**There is no login.** The app is made to run on your own computer. Add a login before putting it anywhere others can reach, because this is private financial data.

Transactions typed in by hand are not matched against imported ones, so the same purchase added both ways counts twice.

## How it was made

I built this with the help of AI coding assistants.
