# DPART-VvE-Retrofit-Prototyp

This prototype was developed as part of the DPART research project. It explores how a digital workspace could help the board of a Dutch homeowners association (VvE) manage information and prepare a renovation decision.

The demo follows a fictional VvE in Eindhoven that is comparing offers for solar panels on a shared roof. The workflow shows the full renovation process. The interactive part focuses on **step 2.1 – Study feasibility**, from comparing offers to preparing a brief for the owners’ meeting.

## What you can try

- **Dashboard and workflow** – See where the project stands, what information is missing and what the board can do next.
- **Offer comparison** – Compare costs, expected energy output and what each offer includes. Open the relevant extracts from the sample documents and edit values if needed.
- **Simulated AI chat** – Ask about the offers or the next step. Try adding a third sample offer to the comparison.
- **Meeting brief** – Check and confirm a sample offer update to see a summary the board can use to prepare the owners’ meeting.

## How to run it

Use Node.js 20.9 or newer. From the repository root, run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Run `npm run build` to create a production build and `npm start` to serve it.

The original [standalone HTML demo](firstPrototype/VvE_Renovation_Prototype.html) is also available for reference.

The project documents are fictional. The AI suggestions, chat responses and document imports are simulated.
