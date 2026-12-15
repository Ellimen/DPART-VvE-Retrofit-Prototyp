import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createElement as h, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildingGroups, componentGroup, maintenanceGroup, withMaintenanceCategory, withMaintenanceComponent, filterByGroup, groupCounts } from "../lib/assessment-groups.ts";
import { fieldHelpGuides, fieldHelpQuestion } from "../lib/field-help.ts";
import { emptyAssessment, newAssessment } from "../lib/assessment-model.ts";
import { withEnergyLabel } from "../lib/energy-label.ts";
import { appGuide } from "../lib/chat-knowledge.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const modules = uiModules(); after(() => modules.close());
const { GroupNavigation } = await modules.load("app/assessment-groups.tsx");
const { Field, FieldHelp } = await modules.load("app/assessment-field.tsx");
const { EnergyLabelField } = await modules.load("app/energy-label-field.tsx");
const { ConditionScoreField, MaintenanceFields } = await modules.load("app/assessment.tsx");
const { RecordList } = await modules.load("app/record-list.tsx");
const component = (id, name, kind = "Other", location = "") => ({ ...newAssessment().components[0], id, name, kind, location });
function elements(node, type) {
  if (Array.isArray(node)) return node.flatMap(item => elements(item, type));
  if (!isValidElement(node)) return [];
  return [...(node.type === type ? [node] : []), ...elements(node.props.children, type)];
}

test("Dutch and English building parts map to practical, distinct groups", () => {
  const examples = [
    ["Dak", "Roof", "Hoofddak", "roof"], ["Dakgoot", "Other", "", "roof"],
    ["Schilderwerk", "Other", "Buitengevel", "exterior"],
    ["Schilderwerk", "Other", "Binnenwanden", "interior"],
    ["Internal glazing", "Glazing", "Corridor", "interior"],
    ["Heat pump", "Heating", "Roof terrace", "installations"],
    ["Lift", "Other", "", "installations"], ["Fundering", "Other", "", "structure"],
    ["Bestrating", "Other", "", "grounds"], ["Floor", "Floor", "", "interior"],
    ["Schilderwerk", "Other", "", "other"],
  ];
  for (const [name, kind, location, expected] of examples) assert.equal(componentGroup(component(name, name, kind, location)), expected, name + ": " + location);
});

test("maintenance follows its component link and unlinked or orphaned work stays visible", () => {
  const parts = [component("inside", "Schilderwerk", "Other", "Binnenwanden")];
  const template = newAssessment().maintenance[0];
  assert.equal(maintenanceGroup({ ...template, componentId: "inside", action: "Roof work mentioned in report" }, parts), "interior");
  assert.equal(maintenanceGroup({ ...template, componentId: "", action: "Replace roof tiles" }, parts), "roof");
  assert.equal(maintenanceGroup({ ...template, componentId: "missing", action: "Check condition" }, parts), "other");
  parts[0].location = "Buitengevel";
  assert.equal(maintenanceGroup({ ...template, componentId: "inside" }, parts), "exterior");
});

test("group filters partition repeated-name records without modifying or dropping any data", () => {
  const rows = [component("a", "Schilderwerk", "Other", "Buiten"), component("b", "Schilderwerk", "Other", "Binnen"), component("c", "Schilderwerk"), component("d", "Dak", "Roof")];
  const before = structuredClone(rows), counts = groupCounts(rows, componentGroup);
  const partition = buildingGroups.flatMap(group => filterByGroup(rows, group.id, componentGroup));
  assert.deepEqual(partition.map(row => row.id).sort(), rows.map(row => row.id).sort());
  assert.equal(Object.values(counts).reduce((sum, count) => sum + count, 0), rows.length);
  assert.equal(counts.other, 1);
  assert.equal(filterByGroup(rows, "all", componentGroup), rows);
  assert.deepEqual(filterByGroup(rows, "installations", componentGroup), []);
  assert.deepEqual(rows, before);
});

test("maintenance category changes filter component choices and release incompatible links", () => {
  const parts = [component("roof", "Roof covering", "Roof"), component("boiler", "Central boiler", "Heating")];
  const original = { ...newAssessment().maintenance[0], group: "roof", componentId: "roof", year: 2020 };
  const before = structuredClone(original);
  const changed = withMaintenanceCategory(original, "installations", parts);
  assert.equal(changed.componentId, ""); assert.equal(maintenanceGroup(changed, parts), "installations");
  assert.equal(changed.action, original.action); assert.equal(changed.year, 2020);
  const html = renderToStaticMarkup(h(MaintenanceFields, { item: changed, components: parts, onChange() {} }));
  const fields = [...html.matchAll(/data-field="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(fields.slice(0, 4), ["Work to be done", "Category", "Applies to which component?", "Planned year"]);
  assert.match(html, /Central boiler/); assert.doesNotMatch(html, /Roof covering/);
  const year = html.slice(html.indexOf('data-field="Planned year"')).match(/<input[^>]*>/)[0];
  assert.match(year, /value="2020"/); assert.match(year, /min="1900"/);
  const hint = year.match(/aria-describedby="([^"]+)"/)[1];
  assert.ok(html.includes('id="' + hint + '"'));
  assert.match(html, /You can also enter a past year to record previous maintenance/);
  const linked = withMaintenanceComponent(changed, "boiler", parts);
  assert.equal(linked.group, "installations"); assert.equal(linked.componentId, "boiler");
  assert.equal(withMaintenanceCategory(linked, "installations", parts).componentId, "boiler");
  assert.equal(withMaintenanceCategory(linked, undefined, parts).componentId, "boiler");
  assert.equal(withMaintenanceComponent(linked, "", parts).group, "installations");
  assert.equal(withMaintenanceComponent(linked, "roof", parts).group, "roof");
  const linkedHtml = renderToStaticMarkup(h(MaintenanceFields, { item: linked, components: parts, onChange() {} }));
  assert.match(linkedHtml, /data-field="Category"/);
  assert.deepEqual(original, before);
});

test("sidebar group controls expose totals and send selections without submitting the form", () => {
  const counts = groupCounts([component("a", "Dak", "Roof"), component("b", "Painting")], componentGroup);
  for (const section of ["Components", "Maintenance"]) {
    let selected;
    const tree = GroupNavigation({ section, selected: "roof", counts, total: 2, onSelect: value => { selected = value; } });
    const buttons = elements(tree, "button");
    assert.equal(buttons.length, buildingGroups.length + 1);
    assert.ok(buttons.every(button => button.props.type === "button"));
    assert.equal(buttons.filter(button => button.props["aria-pressed"]).length, 1);
    buttons.at(-1).props.onClick(); assert.equal(selected, "other");
    buttons[0].props.onClick(); assert.equal(selected, "all");
    const html = renderToStaticMarkup(tree);
    assert.match(html, new RegExp(section + " groups"));
    assert.match(html, /All<\/span><span class="count-badge">2/);
  }
});

test("continuous lists keep the first and newest entries visible without paging", () => {
  const rows = Array.from({ length: 24 }, (_, i) => component("roof-" + i, "Roof " + i, "Roof"));
  rows.push(component("new-entry", "New component"));
  const all = filterByGroup(rows, "all", componentGroup);
  for (const detailed of [false, true]) {
    const html = renderToStaticMarkup(h(RecordList, { rows: all, detailed, label: "Components", initialRowId: "new-entry", describe: row => row.name, children: row => h("p", { key: row.id }, row.name) }));
    assert.match(html, /New component/);
    assert.match(html, />Roof 0</);
    assert.doesNotMatch(html, /list-pager/);
  }
});

test("energy-label help uses the actual label and never changes the assessment", () => {
  const record = withEnergyLabel(emptyAssessment(), "C", "label"), before = structuredClone(record);
  let question;
  const tree = EnergyLabelField({ assessment: record, onChange() { throw Error("Help must not edit"); }, onReviewIndividual() {}, onAsk: value => { question = value; } });
  const field = tree.props.children[0];
  field.props.onHelp();
  assert.match(question, /Dutch energy label/);
  assert.match(question, /Current label: C/);
  assert.match(question, /step 1.3/);
  const html = renderToStaticMarkup(tree);
  assert.match(html, /Ask Mr VvE about Energy label/);
  assert.doesNotMatch(html, /<label[^>]*>[^<]*<button/);
  assert.deepEqual(record, before);
});

test("help controls are keyboard buttons separate from the associated field label", () => {
  let opened = 0;
  const tree = FieldHelp({ label: "Unit", onClick: () => { opened++; } });
  tree.props.onClick(); assert.equal(opened, 1);
  assert.equal(tree.props.type, "button");
  assert.equal(tree.props["aria-controls"], "chat");
  const html = renderToStaticMarkup(h(Field, { label: "Unit", onHelp() {} }, h("select", { defaultValue: "kWh" }, h("option", null, "kWh"))));
  const labelId = html.match(/<label for="([^"]+)"/)[1];
  assert.ok(html.includes('select id="' + labelId + '"'));
  assert.ok(html.indexOf("</label>") < html.indexOf('<button type="button"'));
  const condition = renderToStaticMarkup(h(ConditionScoreField, { value: null, onChange() {}, onHelp() {} }));
  assert.match(condition, /Ask Mr VvE about Condition score/);
});

test("field questions include component or energy context and official guides work without live search", () => {
  assert.match(fieldHelpQuestion("condition", "Component: Dak at Hoofddak. Current score: Unknown."), /NEN 2767[\s\S]*Dak at Hoofddak/);
  assert.match(fieldHelpQuestion("energy-unit", "Electricity, Communal installations. Selected unit: MWh."), /kWh[\s\S]*Selected unit: MWh/);
  for (const guide of fieldHelpGuides) assert.ok(appGuide.some(item => item.id === guide.id && item.text === guide.text));
  assert.match(fieldHelpGuides[0].text, /ep-online[\s\S]*MijnOverheid[\s\S]*Unknown/);
  assert.match(fieldHelpGuides[1].text, /inspector[\s\S]*MJOP[\s\S]*Unknown/);
  assert.match(fieldHelpGuides[2].text, /1 MWh = 1000 kWh[\s\S]*jaarafrekening/);
});
