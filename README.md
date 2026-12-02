# DPART-VvE-Retrofit-Prototyp

This prototype was developed as part of the DPART research project. It explores how a digital workspace could help the board of a Dutch homeowners’ association (VvE) manage information and prepare a renovation decision.

The project workflow follows the four phases described in the T3 VvE renovation process. The interactive example follows VvE Den Hof, a fictional apartment building in Eindhoven. The board is using its planned roof replacement to consider three insulation packages.

## What you can try

Open **Project workflow → 2.1 Study feasibility** to access the five substeps:

1. **2.1.1 Review the building and energy advice** – inspect sample extracts from the 1.3 assessment, maintenance plan and preliminary energy advice.
2. **2.1.2 Define renovation scenarios** – compare three packages covering the roof, walls and glazing.
3. **2.1.3 Check technical feasibility** – record open technical questions and identify specialist assessments to take forward under C2 after D2.
4. **2.1.4 Compare estimated costs and energy benefits** – compare extra investment and expected annual heating savings.
5. **2.1.5 Prepare the scenario decision** – review a draft brief for D2, when owners choose which scenario to study in more detail.

The dashboard shows progress and the next step. The simulated VvE chat answers questions about the example and links to the relevant substeps. The example documents and estimates are fictional.

## How to run it

Use Node.js 20.9 or newer. From the repository root, run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Run `npm run build` to create a production build and `npm start` to serve it.

The [original standalone HTML demo](firstPrototype/VvE_Renovation_Prototype.html) documents an earlier design.
