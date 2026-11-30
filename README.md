# BolProof — जो बोला, वो दर्ज हुआ

BolProof is a voice-first app for India's informal workers: construction workers, domestic helpers, mechanics, electricians, plumbers and daily-wage labourers. A worker says what happened in Hindi, Hinglish or English. BolProof turns that into a structured record of working days, daily wage, payments received, the amount still owed and the promised payment date. The employer can then acknowledge the record or dispute it.

## Quick start

You need **Node.js 20 or newer** (22 LTS recommended, see `.nvmrc`) and **Google Chrome**, because voice input uses Chrome's built-in speech recognition. No database server and no native build tools are needed: SQLite runs through `sql.js` (WebAssembly).

```bash
git clone <your-repo-url> bolproof && cd bolproof
npm install        # installs root, server and client dependencies
npm run seed       # optional: adds demo accounts and records
npm run dev        # starts the API (:4000) and the web app (:5173) together
```

Open **http://localhost:5173**. Port 4000 is only the API that the app talks to. Log in with a demo account (PIN **1234**):

| Phone      | Who                     |
|------------|-------------------------|
| 9000000001 | Ramesh — worker         |
| 9000000002 | Suresh Sharma — employer |
| 9000000003 | Sunita — worker         |

**Trying it on a phone:** `npm run dev` also serves the app on your local network. Chrome only allows the microphone on `https` or `localhost`, though. Over plain `http://<laptop-ip>:5173` you can type instead of speak. For voice on a phone, use a tunnel such as `ngrok http 5173`.

**Production build:** run `npm run build`, then `npm start`. The API serves the built app on http://localhost:4000.
Before doing that, set `JWT_SECRET` in `server/.env` (see `server/.env.example`). The local database lives in `server/data/` and is git-ignored, because it holds personal data.

## What it does

| Feature from the brief | Where it is implemented |
|---|---|
| Speak in Hindi, Hinglish or English, get a structured commitment | `shared/parser.js` (rule-based, works offline, no API keys) → review screen in `NewCommitment.jsx` |
| “Mera kitna paisa baaki hai?” | `shared/query.js` + `POST /api/ask`. The answer is shown and read aloud in Hindi. |
| Worker and employer review the same record | Employer phone number → `pending_ack` → employer acknowledges, with explicit consent |
| Discrepancies flagged without taking sides | Employer gives their own figures → `disputed` → both versions shown side by side. The worker can accept the employer's version, correct their own, or reply with a clarification. |
| Payment updates, history, reminders | Payments from either side, a full event timeline, overdue and due-soon reminders, and a one-tap WhatsApp reminder |
| Offline drafts | With no internet, records are saved on the phone and sent automatically when the connection returns. Each draft has an ID so it is never saved twice. |
| Explicit consent and the ability to correct records | Consent checkbox on every record and every acknowledgement. Corrections are logged before → after, and any correction needs the employer to acknowledge again. |
| Self-reported vs mutually acknowledged | Status badges: खुद दर्ज किया (self-reported) · मालिक की पुष्टि बाकी · दोनों ने माना (mutually acknowledged) · हिसाब में फ़र्क · पूरा भुगतान |
| Impact measured with concrete indicators | The Impact page: workers, employers, commitments and acknowledgement rate tracked against pilot targets (1,000 / 200 / 500 / 70%), plus discrepancies, settlements, wages recovered and returning workers |

## Project layout

```
bolproof/
├── shared/            # used by both server and browser
│   ├── numbers.js     # Hindi/Hinglish number words (do hazaar paanch sau → 2500)
│   ├── parser.js      # speech text → commitment fields
│   ├── query.js       # questions → answers
│   ├── ledger.js      # totals, outstanding, discrepancy comparison
│   ├── dates.js       # local-calendar dates (avoids UTC off-by-one in India)
│   └── parser.test.js # npm test
├── server/            # Express + SQLite (sql.js — no native build needed), JWT login with phone + PIN
│   ├── src/
│   │   ├── app.js (routes) · index.js (starts the server) · db.js (schema) · sqlite.js
│   │   ├── auth.js · seed.js · env.js
│   │   ├── lib/commitments.js
│   │   └── routes/ auth.js · commitments.js · insights.js
│   └── test/api.test.js
└── client/            # React + Vite, mobile-first, bilingual UI
    └── src/ App.jsx · pages/ · components/ui.jsx · hooks/useSpeech.js · lib/drafts.js
```

## API (all under `/api`)

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/auth/register`, `/auth/login` | anyone | Phone + 4–6 digit PIN |
| GET | `/commitments` | both | My records, with computed totals |
| POST | `/commitments` | worker | Create a record (`consent: true` required) |
| GET / PATCH | `/commitments/:id` | both / worker | Get a record / correct it |
| POST | `/commitments/:id/payments` | both | Record a payment |
| POST | `/commitments/:id/acknowledge` | employer | Agree to the record |
| POST | `/commitments/:id/dispute` | employer | Give different figures |
| POST | `/commitments/:id/accept-employer-version` | worker | Resolve a discrepancy by accepting the employer's figures |
| POST | `/commitments/:id/clarify` | both | Add a message to the history |
| POST | `/ask` | both | Answer a natural-language question |
| GET | `/reminders`, `/impact` | both | Due payments / pilot metrics |

## Tests

```bash
npm test          # parser tests + API tests (uses a temporary database)
npm run check     # tests + production build
```

The parser tests cover the example from the brief (12 days × ₹800, only 5 days paid, rest due next Friday → ₹5,600 outstanding), Devanagari input, number words such as *saadhe chhe sau*, and relative dates such as *10 din mein*, *agle shukravar* and *5 tarikh*. The API tests cover registration, consent, offline-draft de-duplication, the dispute → accept → settle flow, access control and the PIN lockout. GitHub Actions runs both on every push (`.github/workflows/ci.yml`).

## Troubleshooting

| What you see | What to do |
|---|---|
| “Server nahi chal raha / The API server is not running” | Look at the `[server]` lines in the terminal. Usually a dependency is missing: stop with Ctrl + C, run `npm install`, then `npm run dev` again. |
| `Cannot find package 'sql.js'` | Run `npm install` from the project root (or inside `server/`). |
| `Port 4000 is already in use` | BolProof is already running in another terminal. Stop it there, or start on another port with `PORT=4001 npm run dev`. |
| localhost:4000 shows plain text | That's expected: it's the API. Open http://localhost:5173. |
| Microphone does nothing | Use Chrome, allow microphone access, and open the app on `localhost` or `https`. You can always type instead. |
| Start over with fresh data | Stop the app, delete `server/data/bolproof.db`, then run `npm run seed`. |

## Known limits and next steps

- **Speech recognition** uses Chrome's Web Speech API, which needs internet. The parser itself runs offline. Possible upgrades: an on-device or Indic ASR model (AI4Bharat IndicConformer, Whisper), or an LLM for extraction behind the same `parseStatement()` interface.
- **The parser is rule-based.** Every field it fills is highlighted as “from voice” and must be checked by the worker before saving.
- **Login:** this version uses phone + PIN, and locks a number for 15 minutes after 5 wrong PINs. Before a pilot, add OTP verification.
- **Legal:** BolProof does not guarantee payment and does not make records legally enforceable. It makes informal commitments visible and accountable.
- **More languages:** Marathi, Bengali, Tamil and others would need their own number words in `shared/numbers.js` and keywords in `shared/parser.js`.
