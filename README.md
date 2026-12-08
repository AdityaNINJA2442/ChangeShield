# ChangeShield

**Pick the best date to switch from an old part to a new one, and see exactly why.**

ChangeShield is a decision-support prototype for manufacturing planners. When engineering replaces a component (for example screw A101 with screw A102), the planner has to decide *when* to switch. Switch too early and the new part may not have arrived, so production stops. Switch too late and the warehouse is left with old stock nobody can use. ChangeShield shows what happens to stock and orders on each possible date and recommends the best one, with reasons.

> Built for a hackathon: *AI-Driven Engineering Change Management for Resilient Material and Sourcing Decisions.*

![ChangeShield screenshot](docs/screenshot-plan.png)
<!-- Add a screenshot of the Plan page at docs/screenshot-plan.png -->

---

## What problem does it solve?

Today a planner often checks several systems, copies numbers into spreadsheets and guesses. Published studies report that engineering changes absorb roughly a third or more of engineering effort, and they point to complex approvals and congestion as causes of delay (see [References](#references)).

ChangeShield is **not an ERP**. It does not run orders, stock or finance. It reads data from those systems and helps with one decision: the switch date.

---

## Features

- **Impact calculation:** day-by-day stock of the old and new part, showing shortage of the new part, leftover old stock and money tied up.
- **Reuse-aware leftover stock:** old stock counts as "truly stranded" only after checking whether other products or service spares can still use it.
- **Date slider:** drag the switch date and watch numbers and charts update live.
- **Best date finder:** one button finds the date with nothing left over, or the cheapest compromise.
- **Hard date and use-up modes:** switch on a fixed date, or use up old stock first.
- **What-if testing:** try cases such as "supplier B is 10 days late" or "demand rises 15%" and see the effect.
- **Pin and compare:** keep one plan and compare it with another.
- **Recommended plan with reasons:** each action comes with a short explanation and the numbers behind it.
- **Copilot:** ask questions about the current change. Answers come from the calculation engine, and it still answers when the AI service is unavailable.
- **Light and dark themes.**

<!-- Add any of these only if they are working in your build:
- AI intake of a pasted change notice
- Supplier delivery-risk simulation
- Role-based approvals and audit trail
- PDF decision pack
- CSV import -->

---

## How it works

1. The planner opens a change (old part, new part, proposed date).
2. The engine simulates stock, receipts and demand day by day for every allowed switch date.
3. It checks the old part's other uses, then reports shortage, leftover stock and cost.
4. It recommends a plan and explains it.
5. The planner tests other dates or what-if cases and makes the final decision.

**Design principle:** AI helps read and explain. A deterministic engine does the calculation. The numbers come from the engine, not from the AI model.

---

## Tech stack

| Layer | Technology | Purpose |
|---|---|---|
| Build environment | Google AI Studio | Generating and iterating the app |
| UI | React, TypeScript, Vite | Components, type safety, fast builds |
| Styling | Tailwind CSS, CSS variables | Layout and the light and dark themes |
| Charts | Recharts | Stock, cost and comparison charts |
| Animation and icons | framer-motion, lucide-react | Transitions and interface icons |
| Calculation engine | Plain TypeScript, no AI | Impact, reuse, date search, recommendations |
| AI | Google Gemini via `@google/genai` | Explanations, what-if wording and Copilot chat |
| Storage | Browser localStorage | Prototype storage, no backend |

---

## Getting started

Requirements: Node.js 18 or newer.

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
npm install
```

Create a `.env.local` file and add your Gemini key (optional, the calculation engine works without it):

```bash
GEMINI_API_KEY=your_key_here
```

Run the app:

```bash
npm run dev
```

Then open the local address shown in the terminal.

> Without a Gemini key, AI-written explanations are turned off, but the impact numbers, slider, best date and what-if tests still work.

---

## Project structure

Adjust this to match your repository.

```
/engine       Calculation logic (no AI, no UI)
/data         Illustrative demo scenario
/ai           Gemini client and prompts
/components   Reusable UI components
/pages        Screens (overview, impact, plan, suppliers, decision)
/lib          Helpers and formatting
/types        TypeScript types
```

---

## About the data

The demo scenario (part numbers, stock, order dates, costs) is **illustrative**. Real engineering-change and plant data is confidential, so none is published. The app labels the data as illustrative, and none of its results should be read as real-world savings.

Supplier lateness is a real concern in public procurement data. For example, published analyses of the USAID SCMS delivery dataset report roughly 11% of about 10,000 orders arriving late. That dataset covers health commodities, not manufacturing parts, and it is cited here only as context.

---

## Limitations

- Prototype only. It is not connected to any ERP or PLM system.
- Date-based effectivity only (no serial or lot effectivity).
- Browser storage only, with no backend or real user authentication.
- Demo data is illustrative.

## Roadmap

- Read-only connectors to ERP and PLM systems
- Serial and lot effectivity
- Optimisation solver for many concurrent changes
- Real company data through CSV import and connectors
- Learning from planner decisions

---

## References

- Terwiesch, C. and Loch, C. H. (1999). *Managing the Process of Engineering Change Orders: The Case of the Climate Control System in Automobile Development.* Journal of Product Innovation Management.
- Langer, S., Maier, A. M., Wilberg, J., Munch, T. J. and Lindemann, U. (2012). *Exploring differences between average and critical engineering changes.* International Design Conference (DS 70).
- USAID SCMS delivery dataset, available through data.usaid.gov and data.gov.

Check each source for exact wording and figures before quoting them.

---

## Team

<!-- Add team name and member names here -->

## License

<!-- Choose a license, for example MIT, and add a LICENSE file -->
