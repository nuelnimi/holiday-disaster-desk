# The Holiday Disaster Desk

**Your AI Christmas assistant. She plans the day, shares the jobs, guards the budget and fixes disasters.**

Purl is an elf who lives on a [Fly.io Sprite](https://fly.io/sprites/). You tell her about your Christmas in a sentence, like `Dinner at 7pm for eight, Ada and Tunde are helping, Mom cannot have nuts, I have ₦60,000`, and she writes the whole day: who does what, and when.

Then real life happens. Aunt Ruth is early, the cake shop is sold out. Tell Purl what went wrong and she reads your day, your rules and what she remembers about your family, then hands you a new plan with a reason next to every change. Nothing changes until you say yes. Every disaster you survive is knitted into her sweater as a new row. Press undo and it unravels.

![The Holiday Disaster Desk](docs/hero.jpg)

**Try it: https://disaster-desk-cavf3.sprites.app** (your own holiday is at [/app](https://disaster-desk-cavf3.sprites.app/app), no account needed)

Built for Fly.io Hack-mas 2026.

## Plan your own holiday

**The quick way:** type one sentence on the front page and press **Plan my Christmas**. Purl writes the jobs. Plain code then checks them: nobody is in two places at once, everything is ready in time, no food anybody is allergic to, and no price you did not give. You see the plan before anything is saved. It works for New Year, birthdays and Thanksgiving too.

Every box can be spoken to as well. Press **Talk**, say it, press **Stop**, and check the words before you use them.

**Step by step:** the app is at `/app`. No account is needed. Further down the front page there is a made-up family whose Christmas you can ruin on purpose.

1. **Answer four short questions:** what it is, when it is, who is helping (and who cannot eat what), and how much you can spend. A preview fills in beside you.
2. **Get a plan to start from.** You never begin with a blank page. The desk writes a first list of jobs for that kind of day, timed backwards from the big moment and shared between your helpers, with nobody in two places at once. Untick what you do not need. To add more, type one line, like `Ada collects the drinks at 4pm ₦3,000 #party`, and the time, person, price and tag are read out of it. Or paste a messy note and Purl turns it into a list for you to check before anything is saved.
3. **Today** shows how far along you are, what is next, what is left to pay and what clashes. Tick a knot when a job is done.
4. **Plan** gives every person a strand of yarn. Drag a job along to change its time, or onto somebody else to hand it over. Arrow keys work too.
5. **Something went wrong** is always one press away. Purl plans around the jobs that are already done and never starts one in the past.
6. **Family** holds the helpers and their free hours, allergies, the budget and what Purl remembers. It also makes a link so the family can see the jobs and tick them off. That link never shows money, notes or plans, and you can switch it off.
7. **Reminders** reach you as a notification on your phone or laptop, even when the site is closed, and by email too when a sending address is set up. Purl writes the evening before, on the morning itself and before each job, asks about a job nobody ticked, and tells you when the family ticks one off.
8. **Settings** can open the same holidays on your phone or another device, with a private link that works once for 15 minutes. That one opens everything, so keep it to yourself.
9. **Sweater** keeps every receipt, with undo.

## Try the demo

1. Press **Something went wrong**.
2. Type a disaster, or pick one of the three examples.
3. Read the new day. Untick anything you do not like and the budget is worked out again.
4. Press **Save the holiday**. A receipt prints and Purl knits a row.
5. Press **Oh no, undo**. The day goes back to exactly what it was.
6. Press **Worry for me**. Purl finds the weakest job in your day and seals a plan B behind glass.
7. Press **Uglier**. You were warned.

Each visitor gets a separate desk, kept by a cookie in their own browser. The demo family and your own holidays never mix, and nobody can see another person's desk.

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
    Alarm[next-reminder automation] -->|wakes at the right minute| Desk
  end
  You -->|yes or undo| Desk
  Desk -->|encrypted push| Phone[Your phone or laptop]
  Desk -->|one transaction| DB
  Purl -.-> GW{{Sprites connectors}}
  Desk -.-> GW
  GW -.-> Model & Pinecone & Resend
```

- **Purl can only suggest.** Her tools are `list_tasks`, `get_constraints`, `recall_memories` and `get_previous_plan`. None of them write. Approving and undoing are done by the app after a person presses a button.
- **Plain code checks every plan** for money, allergies, double bookings, deadlines and who has the car. A plan that breaks a rule goes back to her with the reason. See [`server/rules.js`](server/rules.js).
- **No invented evidence.** Every source on a change must be a record a tool returned during that same run. A price counts only if a source states that price for that thing. Otherwise it is shown as unknown.
- **A messy note is only a draft.** Purl's list is checked by [`server/draft.js`](server/draft.js), prices that are not in your note are dropped, guessed times are marked, and it is saved only when you press save.
- **Yes means once.** Approval is one database transaction with an idempotency key, so pressing twice changes the day once. Undo restores the saved copy from before.
- **She works nights.** A Sprite automation wakes the machine at 6 am. She checks each recent desk, leaves a note and seals a plan B.
- **She sets her own alarm.** The Sprite sleeps when nobody visits. After every change Purl works out the minute of the next reminder and moves one Sprite automation, `next-reminder`, to exactly that minute. The machine wakes, sends it, sets the next alarm and goes back to sleep. No AI is involved, so a reminder is never late because a model is busy. See [`server/alerts.js`](server/alerts.js).
- **Notifications without a service in between.** Web Push is written from scratch in [`server/push.js`](server/push.js): each message is encrypted for one browser and signed with the site's own key, and the code is tested against the example in the standard (RFC 8291). Email goes only to an address whose owner typed the code we sent there, and every email has a stop link.
- **Recordings are not kept.** The browser makes a small WAV, Gemini writes down the words, and the sound is gone.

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
| Gemini | Hearing you when you press Talk | The Talk buttons are hidden |
| Resend | Reminder emails. Needs an address on a domain you verified there: `MAIL_FROM=purl@your-domain` when you deploy | Email is not offered. Notifications still work |
| Deepgram (optional) | Reading the plan aloud, and hearing you instead of Gemini | The read-aloud button is hidden |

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
