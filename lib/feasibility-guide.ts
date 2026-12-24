import type { StepId } from "../app/prototype.ts";

export const feasibilityGuide: Record<StepId, { purpose: string; goal: string; needs: string; finish: string }> = {
  "2.1.1": {
    purpose: "Start from what is already known about the building, rather than collecting the same information again.",
    goal: "A shared understanding of the building condition, energy use, maintenance and information that still needs checking.",
    needs: "The saved building record from 1.3, including the components and their maintenance. Use existing energy advice and maintenance documents if available; missing optional information can remain unknown.",
    finish: "Read the summary and select the review checkbox below. Open 1.3 only to correct building information. Save feasibility data, then choose Complete 2.1.1.",
  },
  "2.1.2": {
    purpose: "Describe a renovation approach for the building and add alternatives when useful for comparison.",
    goal: "At least one clearly named scenario describing the measures and scope. Additional alternatives and a maintenance-only baseline are optional.",
    needs: "The building summary, the owners' aims and possible measures. Link the affected building components if useful. Costs and technical findings are entered in later steps.",
    finish: "Give at least one scenario a name and scope. Save feasibility data, then choose Complete 2.1.2. Complete 2.1.1 first.",
  },
  "2.1.3": {
    purpose: "Identify whether the proposed measures fit the building and where specialist advice is needed before developing them further.",
    goal: "A technical status and finding for each scenario, with a specific question for any required specialist check.",
    needs: "The scenario scopes and recorded building condition. Use existing technical information or an advisor's initial assessment. Record uncertainty instead of assuming a measure is feasible.",
    finish: "Record each scenario's status and finding. For Needs specialist, describe the check. Save the findings, then complete 2.1.3 after the earlier steps.",
  },
  "2.1.4": {
    purpose: "Compare the likely investment and energy benefit on the same basis before choosing an option for further study.",
    goal: "An indicative comparison showing ranges, assumptions and unresolved estimates. Generation and savings remain distinct.",
    needs: "The technically screened scenarios and indicative prices or advice. Record whether each amount is total investment or additional investment; align that basis before comparing options. Use the measures and scope described in each scenario and retain the source assumptions. The estimate editor shows recorded future maintenance for linked components from 1.3 as a cost reference. Check which work the scenario would actually replace at comparable timing and scope; amounts are not automatically deducted. Component links and maintenance sources remain optional. Recorded energy use is available as a reference. Unknown estimates may stay empty with an explanation.",
    finish: "Add ranges or explain missing estimates for each remaining option. Save the comparison, then complete 2.1.4 after the earlier steps.",
  },
  "2.1.5": {
    purpose: "Turn the comparison into a clear proposal that the owners can discuss when voting on which scenario to develop further.",
    goal: "A preferred scenario, a reason for the choice and a decision brief with the remaining questions. This is a proposal for further study, not approval to start work.",
    needs: "The reviewed scenarios, their technical findings, estimates and uncertainties. A technically rejected scenario cannot be the preferred option.",
    finish: "Select an option, explain the proposed choice and save. Download the brief if needed, then complete 2.1.5 after the earlier steps.",
  },
};
