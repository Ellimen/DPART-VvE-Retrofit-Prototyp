import { energyScopes, type Assessment } from "./assessment-model.ts";

export type AssessmentTarget = {
  section: "Building" | "Components" | "Maintenance" | "Energy";
  id: string;
  field?: string;
  rowId?: string;
};
export type AssessmentCheck = {
  id: string;
  label: string;
  done: boolean;
  missing: string[];
  help: string;
  target: AssessmentTarget;
};

function missingFields(fields: [string, boolean][]) {
  return fields.filter(([, present]) => !present).map(([label]) => label);
}

/** Use the same requirements for the editor, guidance and server completion gate. */
export function assessmentReadiness(a: Assessment): AssessmentCheck[] {
  const b = a.building;
  const identity = missingFields([["Name", Boolean(b.name.trim())], ["Address", Boolean(b.address.trim())], ["City", Boolean(b.city.trim())]]);
  const basics = missingFields([["Construction year", b.constructionYear !== null], ["Number of homes", b.homes !== null]]);
  const assessment = missingFields([["Assessment date", Boolean(b.assessmentDate)], ["Assessment source", Boolean(b.assessmentSource.trim())], ["Assessment summary", Boolean(b.summary.trim())]]);
  const components = a.components.map(row => ({ row, missing: missingFields([["Component name", Boolean(row.name.trim())], ["Source reference", Boolean(row.source.trim())]]) })).sort((x, y) => x.missing.length - y.missing.length);
  const component = components[0];
  const plan = missingFields([["Available maintenance plan", b.maintenancePlan !== "Unknown"], ["Plan source or availability note", Boolean(b.maintenanceSource.trim())]]);
  // A complete baseline must belong to one reading, not to a mixture of rows.
  const energyRows = a.energy.map(row => ({ row, missing: missingFields([
    ["Consumption", row.amount !== null],
    ["Period start", Boolean(row.periodStart)],
    ["Period end", Boolean(row.periodEnd)],
    ["Consumption scope", energyScopes.includes(row.scope)],
    ["Source reference", Boolean(row.source.trim())],
  ]) })).sort((x, y) => x.missing.length - y.missing.length || Number(y.row.amount !== null) - Number(x.row.amount !== null));
  const energy = energyRows[0];
  return [
    { id: "identity", label: "Building name, address and city", done: !identity.length, missing: identity, help: "Add the missing building details.", target: { section: "Building", id: "assessment-building-identity", field: identity[0] } },
    { id: "basics", label: "Construction year and number of homes", done: !basics.length, missing: basics, help: "Add the missing building details.", target: { section: "Building", id: "assessment-building-identity", field: basics[0] } },
    { id: "condition", label: "Dated condition assessment with a source", done: !assessment.length, missing: assessment, help: "Record the building condition, when it was assessed and where the information comes from.", target: { section: "Building", id: "assessment-condition", field: assessment[0] } },
    { id: "components", label: "At least one building component with a source", done: Boolean(component && !component.missing.length), missing: component?.missing ?? ["A building component"], help: "Record at least one component and its source, such as a roof inspection report.", target: component ? { section: "Components", id: "assessment-component-" + component.row.id, rowId: component.row.id, field: component.missing[0] } : { section: "Components", id: "assessment-component-add" } },
    { id: "maintenance", label: "Maintenance plan (MJOP) checked", done: !plan.length, missing: plan, help: "An MJOP is a multi-year maintenance plan; a DMJOP also considers sustainability. Choose your plan, or Not available if there is none, and record its source or how you checked.", target: { section: "Maintenance", id: "assessment-maintenance-plan", field: plan[0] } },
    { id: "energy", label: "Energy consumption recorded", done: Boolean(energy && !energy.missing.length), missing: energy?.missing ?? ["An energy consumption record"], help: energy ? `${energy.row.carrier} / ${energy.row.scope}: ${energy.row.amount === null ? "add consumption and the missing details" : "consumption is entered; add the missing details"} below to this same record. Energy advice is separate and optional.` : "Add a consumption reading with its period, scope and source, such as an annual energy statement. Energy advice is optional.", target: energy ? { section: "Energy", id: "assessment-energy-" + energy.row.id, rowId: energy.row.id, field: energy.missing[0] } : { section: "Energy", id: "assessment-energy-add" } },
  ];
}
