export type OfferId = "a" | "b" | "c";
export type DocumentId = OfferId | "energy" | "add";
export type SourcePage = number | string;
type SourceRef = readonly [DocumentId, SourcePage];
export type View = "dashboard" | "workflow" | "feasibility" | "chat";
type RowId = "price" | "panels" | "capacity" | "output" | "meter" | "items" | "warranty" | "time";
export type ManualEntries = Partial<Record<RowId, string>>;

export type ProjectState = {
  supplement: boolean;
  confirmed: boolean;
  detail: "compact" | "detailed";
  delivery: "auto" | "manual";
  sort: "open" | "standard";
  quoteAdded: boolean;
  manualValues: Partial<Record<OfferId, ManualEntries>>;
};

export const initialProject: ProjectState = {
  supplement: false,
  confirmed: false,
  detail: "compact",
  delivery: "auto",
  sort: "open",
  quoteAdded: false,
  manualValues: {},
};

type Advice = {
  title: string;
  text: string;
  details: string;
  refs: SourceRef[];
};

type ChatAnswer = {
  text: string;
  refs?: SourceRef[];
  links?: [label: string, url: string][];
  destination?: View;
  offer?: boolean;
};

export type Message = ({ kind: "question"; attachment?: string } & Pick<ChatAnswer, "text">)
  | ({ kind: "answer" } & ChatAnswer);

export type ChatState = {
  active: string;
  threads: { id: string; title: string; messages: Message[] }[];
};

export const ui = {
  "quoteFile": "Offer C · Solardach Fictief.pdf",
  "prompts": [
    "What should our VvE check before installing solar panels?",
    "What is the next step?",
    "What should the brief for the owners’ meeting include?"
  ],
  "intro": "Ask a question or try an example.",
  "newTitle": "New chat",
  "solarThread": "Solar panels for the VvE",
  "quoteThread": "Compare a solar offer",
  "imported": "Offer C is now in the comparison in step 2.1 and in Project documents.",
  "import": "Add to comparison in step 2.1",
  "view": "Open comparison in step 2.1",
  "quoteQuestion": "Can you compare this solar offer with the others in step 2.1?",
  "quoteAnswer": "The sample offer from Solardach Fictief offers 42 panels, a capacity of 18.9 kWp and a total price of €25,400 including VAT. It includes work on the meter cabinet. You can add Offer C to the comparison in step 2.1.",
  "solarAnswer": "Check if the roof is suitable for solar panels, if roof work is planned soon, and how much electricity the VvE uses in shared areas. Verbeterjehuis also explains the options for shared and private use.",
  "solarGuide": "Verbeterjehuis · Solar panels for your VvE (Dutch)",
  "done": "Completed",
  "decision": "Decision",
  "vote": "Vote",
  "conditional": "If needed",
  "headings": {
    "D1": "Decide whether to start a study or order a plan",
    "D2": "Vote on the preferred renovation option",
    "D3": "Decide the investment amount",
    "D4": "Approve the renovation and its budget",
    "C1": "Arrange a loan or a change to the deed of division"
  },
  "doc": {
    "name": "Offer C · Solardach Fictief",
    "page": "2–3",
    "text": "p. 2 · 42 panels, 450 Wp each, with a total capacity of 18.9 kWp. Estimated output: 16,000 kWh per year for shared areas.\np. 3 · €25,400 including VAT. This includes panels, an inverter, installation, scaffolding and work on the meter cabinet. Panel warranty: 25 years. Estimated installation time: 4 working days."
  },
  "offer": {
    "price": "€25,400",
    "capacity": "18.9 kWp",
    "output": "about 16,000 kWh",
    "included": "Included",
    "items": "Panels, inverter, installation and scaffolding",
    "warranty": "25 years",
    "time": "4 working days"
  },
  "briefSource": "Also see Offer C pp. 2–3.",
  "offerA": "Offer A",
  "offerB": "Offer B",
  "offerC": "Offer C",
  "annex": "Update to Offer B",
  "report": "Solar potential report",
  "manual": "Manual entry",
  "workflowLink": "Open project workflow",
  "stepLink": "Open step 2.1",
  "stepCaption": "Review solar offers",
  "rows": [
    "Total price including VAT",
    "Panels",
    "System capacity",
    "Estimated yearly output",
    "Work on the meter cabinet",
    "Other items included",
    "Panel product warranty",
    "Estimated installation time"
  ],
  "aPrice": "€21,800",
  "bPrice": "€28,900",
  "aCapacity": "16.2 kWp",
  "bCapacity": "21.6 kWp",
  "aOutput": "about 13,800 kWh",
  "bOutput": "about 18,200 kWh",
  "bWarranty": "30 years",
  "aTime": "3 working days",
  "checked": "Included · checked",
  "needsCheck": "Included in the update · needs checking",
  "missing": "Information missing",
  "criterion": "Criterion",
  "detailed": "Detailed view",
  "compact": "Quick view",
  "more": "Show all criteria",
  "fewer": "Show fewer criteria"
};

export const documents = {
  c: ui.doc,
  energy: {name:"Solar potential report", page:2, text:"VvE Den Hof, Eindhoven (fictional). The solar panels would supply shared areas such as the lift and hallway lighting. Option A uses 36 panels, and Option B uses 48. Both offers use 450 Wp panels."},
  a: {name:"Offer A · Zonnelus Fictief", page:"2–3", text:"p. 2 · 36 panels, 450 Wp each, with a total capacity of 16.2 kWp. Estimated output: 13,800 kWh per year. The offer assumes the system supplies shared areas.\np. 3 · €21,800 including VAT. This includes panels, an inverter, installation, scaffolding and the planned work on the meter cabinet. Panel warranty: 25 years. Estimated installation time: 3 working days."},
  b: {name:"Offer B · Daklicht Fictief", page:"2–3", text:"p. 2 · 48 panels, 450 Wp each, with a total capacity of 21.6 kWp. Estimated output: 18,200 kWh per year. The offer assumes the system supplies shared areas.\np. 3 · €28,900 including VAT. This includes panels, an inverter, installation and scaffolding. The offer does not say if it includes work on the meter cabinet. Panel warranty: 30 years. Estimated installation time: 4 working days."},
  add: {name:"Offer B update", page:1, text:"Daklicht Fictief confirms that Offer B includes the planned work on the meter cabinet. The total price stays at €28,900 including VAT."}
};

export const documentLabels: Record<DocumentId, string> = {
  energy: ui.report,
  a: ui.offerA,
  b: ui.offerB,
  c: ui.offerC,
  add: ui.annex,
};

export const phases = [
  ["Onboarding", [["1.1","Recognise the need"],["1.2","Gather information"],["D1","Mandate to investigate or commission a plan"],["1.3","Assess the building"]]],
  ["In-depth", [["2.1","Study feasibility"],["D2","Vote on a scenario"],["2.2","Plan the finances"],["D3","Decide the investment amount"],["2.3","Specify the plan"]]],
  ["Transaction", [["3.1","Identify finance"],["3.2","Arrange funding"],["3.3","Arrange permissions"],["C1","If applicable"]]],
  ["Implementation and use", [["4.1","Prepare the work"],["D4","Approve the renovation and project expenditure"],["4.2","Carry out renovation"],["4.3","Use and evaluate"]]]
] as const;

export const offers = {
  a:{label:ui.offerA,company:"Zonnelus Fictief"},
  b:{label:ui.offerB,company:"Daklicht Fictief"},
  c:{label:ui.offerC,company:"Solardach Fictief"}
};

export function nextStep(s: ProjectState): Advice {
  if (s.confirmed) return {title:"Review the brief for the owners’ meeting", text:"The board has confirmed the update. The brief for the owners’ meeting is ready.", details:"Check that the question for the meeting is clear and that owners can understand both options.", refs:[["add",1]]};
  if (s.supplement) return {title:"Check and confirm the offer update", text:"The update says that Offer B includes work on the meter cabinet. The price stays at €28,900.", details:"Compare the update with Offer B, then confirm the information as the board.", refs:[["add",1],["b",3]]};
  return {title:"Check if Offer B includes work on the meter cabinet", text:"Offer A includes this work. Offer B does not say if it is included.", details:"Ask Daklicht Fictief if the work is included in the €28,900 price. In this demo, you can add the sample offer update.", refs:[["a",3],["b",3]]};
}

export function activeOffers(state: ProjectState): OfferId[] {
  return state.quoteAdded ? ["a", "b", "c"] : ["a", "b"];
}

export type ComparisonRow = Record<OfferId, string> & {
  id: RowId;
  label: string;
  page: number;
  core?: boolean;
  open?: boolean;
};

export function comparisonRows(state: ProjectState): ComparisonRow[] {
  const [price, panels, capacity, output, meter, items, warranty, time] = ui.rows;
  const meterStatus = state.confirmed ? ui.checked : state.supplement ? ui.needsCheck : ui.missing;

  return [
    { id: "price", label: price, a: ui.aPrice, b: ui.bPrice, c: ui.offer.price, page: 3, core: true },
    { id: "panels", label: panels, a: "36 × 450 Wp", b: "48 × 450 Wp", c: "42 × 450 Wp", page: 2, core: true },
    { id: "capacity", label: capacity, a: ui.aCapacity, b: ui.bCapacity, c: ui.offer.capacity, page: 2, core: true },
    { id: "output", label: output, a: ui.aOutput, b: ui.bOutput, c: ui.offer.output, page: 2, core: true },
    { id: "meter", label: meter, a: ui.offer.included, b: meterStatus, c: ui.offer.included, page: 3, core: true, open: !state.confirmed },
    { id: "items", label: items, a: ui.offer.items, b: ui.offer.items, c: ui.offer.items, page: 3 },
    { id: "warranty", label: warranty, a: ui.offer.warranty, b: ui.bWarranty, c: ui.offer.warranty, page: 3 },
    { id: "time", label: time, a: ui.aTime, b: ui.offer.time, c: ui.offer.time, page: 3 },
  ];
}

export function valueFor(state: ProjectState, row: ComparisonRow, offer: OfferId) {
  return state.manualValues[offer]?.[row.id] ?? row[offer];
}

export function chatAnswer(question: string, state: ProjectState): ChatAnswer {
  const q = question.toLowerCase();
  if (/solar.{0,3}panels?|photovoltaic/.test(q) && /check|install|work|learn|start|information/.test(q)) return solarAnswer();
  if (/meter cabinet|scaffold|missing|offer update|next|outstanding|what.*do|\b2\.1\b/.test(q)) {
    const step = nextStep(state);
    return {text:step.title+". "+step.text,refs:step.refs,destination:"feasibility"};
  }
  if (/owners.{0,2} meeting|owners.{0,2} vote|\balv\b|vot(e|ing)|\bd2\b|decision|brief/.test(q)) return {text:"The board prepares a choice between the two options for the owners’ meeting. The brief should explain both options, estimated costs, open questions and what owners are being asked to choose. In this demo, the brief appears after the board confirms the offer update.",refs:[["energy",2],["a",3],["b",3]],destination:"feasibility"};
  if (/grants?|subsid|financ|funding|loans?|reserve/.test(q)) return {text:"Funding is part of the Transaction phase. Start with a cost estimate and ask the board what the VvE can pay from its savings. You can look for current grants for VvEs on the RVO website. Check the conditions for your own project.",links:[["RVO grant information","https://www.rvo.nl/subsidies-financiering"]],destination:"workflow"};
  if (/permits?|permissions?|omgev|building rules|listed building/.test(q)) return {text:"Check permits in the Transaction phase. For a real project, enter the building’s address in Omgevingsloket to check local rules. You can also ask the city of Eindhoven.",links:[["Omgevingsloket","https://omgevingswet.overheid.nl/"],["City of Eindhoven","https://www.eindhoven.nl/"]],destination:"workflow"};
  if (/warrant/.test(q)) return {text:"Zonnelus Fictief offers a 25-year panel warranty. Daklicht Fictief offers 30 years. See page 3 of each offer.",refs:[["a",3],["b",3]],destination:"feasibility"};
  if (/roof|grid|load|risks?|asbestos|shade|consider|shared.*(areas|electricity)/.test(q)) return {text:"Check the roof condition, how much weight it can carry, shade, the electrical connection and how much power the shared areas use. Ask the installer which of these checks are included in the offer. The report shows what the system would supply in the demo.",refs:[["energy",2]],destination:"feasibility"};
  if (/output|cost|price|compare|comparison|company|companies|installer|offers?|option|panels?|kwp|kwh/.test(q)) return {text:"Zonnelus Fictief offers 36 panels (16.2 kWp) for €21,800 in Option A. Daklicht Fictief offers 48 panels (21.6 kWp) for €28,900 in Option B. The estimated yearly output is 13,800 kWh for A and 18,200 kWh for B. Page 2 shows the output estimates. Page 3 shows prices and what each offer includes.",refs:[["a",2],["a",3],["b",2],["b",3]],destination:"feasibility"};
  if (/phase|process|workflow|start|documents?|where.*(info|find)|onboarding/.test(q)) return {text:"The project has four phases. In Onboarding, the board learns what the building needs. In In-depth, the board compares options. In Transaction, it deals with funding and permissions. In the last phase, the building work starts and the board checks the results. Open step 2.1 for the sample report and offers.",refs:[["energy",2]],destination:"workflow"};
  return {text:"This demo can answer questions about the project phases, the two offers, the next to-do and the owners’ meeting. Try asking: ‘What’s missing from Offer B?’"};
}
const solarGuideUrl = "https://www.verbeterjehuis.nl/huis-met-vve/verbeteropties/zonnepanelen-voor-je-vve-hoe-werkt-het";

function solarAnswer(): ChatAnswer {
  return {text: ui.solarAnswer,links:[[ui.solarGuide,solarGuideUrl]]};
}
export function sampleQuoteExchange(question: string): Message[] {
  return [
    {kind:"question",text:question,attachment:ui.quoteFile},
    {kind:"answer",text:ui.quoteAnswer,refs:[["c","2–3"]],offer:true}
  ];
}

export const initialChat: ChatState = {
  active: "solar",
  threads: [
    {
      id: "solar",
      title: ui.solarThread,
      messages: [
        { kind: "question", text: ui.prompts[0] },
        { kind: "answer", ...solarAnswer() },
      ],
    },
    { id: "offer", title: ui.quoteThread, messages: sampleQuoteExchange(ui.quoteQuestion) },
  ],
};
