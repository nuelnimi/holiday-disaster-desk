# The Holiday Disaster Desk

**Holidays unravel. Purl re-knits them.**

Purl is an elf who lives on a [Fly.io Sprite](https://fly.io/sprites/). You tell her what went wrong with the holiday, in your own words. She reads your day, your rules and what she remembers about your family, then hands you a new plan with a reason next to every change. Nothing changes until you say yes. Every disaster you survive is knitted into her sweater as a new row. Press undo and it unravels.

![The Holiday Disaster Desk](docs/hero.jpg)

Built for Fly.io Hack-mas 2026.

## Try it

1. Press **Something went wrong**.
2. Type a disaster, or pick one of the three examples.
3. Read the new day. Untick anything you do not like and the budget is worked out again.
4. Press **Save the holiday**. A receipt prints and Purl knits a row.
5. Press **Oh no, undo**. The day goes back to exactly what it was.
6. Press **Worry for me**. Purl finds the weakest job in your day and seals a plan B behind glass.
7. Press **Uglier**. You were warned.

Each visitor gets a separate desk with a made-up family. Nobody can see another desk.

## How it works

```mermaid
flowchart LR
  You -->|what went wrong| Desk[Desk server]
  subgraph Sprite[Fly.io Sprite]
    Desk --> Purl[Purl, the agent]
    Purl -->|read only| DB[(SQLite)]
    Purl -->|a proposal| Rules[Rule checker]
    Rules -->|refused, with the reason| Purl
    Rules -->|passes| Desk
    Clock[Morning automation] --> Purl
  end
  You -->|yes or undo| Desk
  Desk -->|one transaction| DB
  Purl -.-> GW{{Sprites connectors}}
  Desk -.-> GW
  GW -.-> Model & Pinecone & Deepgram
```

- **Purl can only suggest.** Her tools are `list_tasks`, `get_constraints`, `recall_memories` and `get_previous_plan`. None of them write. Approving and undoing are done by the app after a person presses a button.
- **Plain code checks every plan** for money, allergies, double bookings, deadlines and who has the car. A plan that breaks a rule goes back to her with the reason. See [`server/rules.js`](server/rules.js).
- **No invented evidence.** Every source on a change must be a record a tool returned during that same run. A price counts only if a source states that price for that thing. Otherwise it is shown as unknown.
- **Yes means once.** Approval is one database transaction with an idempotency key, so pressing twice changes the day once. Undo restores the saved copy from before.
- **She works nights.** A Sprite automation wakes the machine at 6 am. She checks each recent desk, leaves a note and seals a plan B.

## The desk you are looking at

The whole page is one live 3D scene made with three.js, and scrolling moves the camera through it. Nothing in it is a downloaded model. It is all grown in code.

- Purl's sweater is thousands of real stitches, each a small piece of geometry (GPU instancing). That is why it can be knitted and pulled out row by row. See [`web/rig.js`](web/rig.js) and [`web/purl.js`](web/purl.js).
- Physically based materials, a winter sun that casts real shadows through a window, light shafts, a desk with a true mirror reflection, and glowing bulbs. See [`web/world.js`](web/world.js).
- Touch things. Purl, the phone, the snow globe and the printer all answer.
- On a slower machine it lowers its own quality, step by step. If you ask your system for less motion, it holds still.

## Connectors

The server never holds a provider key. It calls the Sprites gateway on a local address and the gateway adds the credential. See [`server/connectors.js`](server/connectors.js).

| Connector | What Purl uses it for | Without it |
| --- | --- | --- |
| Gemini, Claude, OpenAI or OpenRouter | Writing the plan | She says she cannot think right now. She does not fake a plan |
| Pinecone | Finding memories by meaning | Word matching over the same memories in SQLite |
| Deepgram | Hearing you, and reading the plan aloud | The voice buttons are hidden |

The page shows which ones are connected at that moment.

## Run it on your own machine

You need Node 22.5 or later and pnpm.

```sh
pnpm install
pnpm test
pnpm build
MODEL_PROVIDER=cli pnpm start   # thinks with the Claude Code login on this machine
```

Open http://localhost:8080.

## Put it on a Sprite

```sh
fly auth login
ORG=your-org sh scripts/deploy.sh
```

Then add the connectors in the Fly.io dashboard and give the Sprite `disaster-desk` access. Purl makes her own Pinecone index the first time she needs it.

Settings, all optional: `MODEL_PROVIDER`, `MODEL_NAME`, `PINECONE_INDEX`, `DB_PATH`, `PORT`.

## Good to know

- The family, shops and prices are made up. Purl does not look up live prices or flights.
- Desks nobody opens for 30 days are deleted.
- With a free Gemini key, Google may use what is typed to improve its products. Use a paid key for a real family.
- The allergy rule reads words in a job’s name. It is a safety net, not medical advice. Read the label.

MIT licence. Fonts: Caprasimo, Instrument Sans and Comic Neue, all under the Open Font Licence.
