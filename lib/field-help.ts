import { heritageGuide } from "./heritage.ts";

export const fieldHelpGuides = [
  { id: "help-energy-label", title: "Energy label: meaning and where to find it", text: "A Dutch energy label describes the assessed energy performance, not measured annual consumption. Find a registered label by address at https://www.ep-online.nl/ or https://www.energielabel.nl/woningen/zoek-je-energielabel/ . Private owners can download their certificate from MijnOverheid > Wonen > Energielabel. Ask the owner or VvE manager for it if needed. Apartments can have different labels; only record a building-wide label if its scope is supported. If no label is available, leave Unknown; this optional field does not block 1.3. Never estimate a label from age, condition or consumption. Reference: https://www.rvo.nl/onderwerpen/wetten-en-regels-gebouwen/ep-online" },
  { id: "help-condition", title: "NEN 2767 condition score: meaning and where to find it", text: "The NEN 2767 technical condition score runs from 1 Excellent to 6 Very poor; 1 is best. It is not a Dutch school grade from 1 to 10 or an energy label. A trained inspector evaluates defects, their severity, intensity and extent. Look for an explicit NEN 2767 score for the same component in an inspection report or Multi-year maintenance plan (MJOP), or ask the VvE manager or inspector. An MJOP may not contain this score. If it is absent or uses another scale, leave Unknown and retain the original rating in Notes. Do not invent a score or convert a 1-10 scale automatically. Reference: https://www.nen.nl/bouw/beheer-en-onderhoud/conditiemeting/achtergrond-conditiemeting" },
  { id: "help-energy-unit", title: "Energy consumption and units: meaning and where to find them", text: "kWh means kilowatt-hour, an amount of energy: a 1 kW appliance running for 1 hour uses 1 kWh. kW is power, not consumption. 1 MWh = 1000 kWh. Gas may be recorded in cubic metres (m³); do not change a unit without converting the amount and do not assume a fixed gas conversion. Find consumption on the supplier's annual bill (jaarafrekening), meter portal or dated meter readings; the VvE manager can provide communal bills. Use the actual consumption, not the monthly payment in euros. Copy the unit, start and end dates and identify whether the record covers communal installations, apartments or the whole building. For matching meter readings, end minus start gives use, subject to meter changes and separate import/export registers. If unsure, leave the value unknown and check the bill. Reference: https://consument.acm.nl/elektriciteit-en-gas/wat-betaal-ik-voor-mijn-energie/de-energierekening" },
  heritageGuide,
] as const;

export type FieldHelpTopic = "energy-label" | "condition" | "energy-unit" | "component-link" | "category";
export type AskFieldHelp = (question: string) => void;

const questions: Record<FieldHelpTopic, string> = {
  "component-link": "What does Applies to which component mean, and where does this list come from? Explain how to open a category group and select a component. Linked maintenance uses the selected component category. Whole building is for general work and always belongs to Other. There is no separate category dropdown for maintenance.",
  category: "What do the building categories mean, especially Grounds, and how do I assign a component or maintenance item to the right category? Explain the single Category selection and how linked maintenance follows its component.",
  "energy-label": "What does the Dutch energy label mean, and how can I find the right label for this building or its apartments? Explain what to enter if no label is available.",
  condition: "What does the NEN 2767 condition score (1-6) mean, and where can I find a reliable score for this component? Explain what to enter if no inspection score is available.",
  "energy-unit": "What does this energy unit mean, especially kWh, and where can I find the correct consumption value? Explain which value, unit, period and scope to copy from my bill.",
};
export function fieldHelpQuestion(topic: FieldHelpTopic, context: string) {
  return questions[topic] + "\n\nI am in step 1.3 Assess the building. " + context.slice(0, 1000);
}
