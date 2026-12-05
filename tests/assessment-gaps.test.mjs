import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { assessmentGaps, missingAssessmentInfo, newAssessment, emptyAssessment } from "../lib/assessment-model.ts";
import { uiModules } from "./helpers/render-ui.mjs";

function paintingRecord(locations = ["North facade", "South facade"]) {
  const record = newAssessment();
  const template = record.components[0];
  record.components = locations.map((location, index) => ({
    ...template, id: "painting-" + index, name: "Schilderwerk", kind: "Other", location,
  }));
  return record;
}

test("equal component names keep separate checks, distinguished by location", () => {
  const record = paintingRecord(), before = structuredClone(record);
  const gaps = assessmentGaps(record);
  assert.equal(gaps.length, 2);
  assert.equal(new Set(gaps.map(gap => gap.id)).size, 2);
  assert.deepEqual(gaps.map(gap => gap.componentId), ["painting-0", "painting-1"]);
  assert.match(gaps[0].text, /Schilderwerk.*North facade/);
  assert.match(gaps[1].text, /Schilderwerk.*South facade/);
  assert.deepEqual(missingAssessmentInfo(record), gaps.map(gap => gap.text));
  assert.deepEqual(record, before);
});

test("checks use persistent component IDs through renaming, reordering and verification", () => {
  const record = paintingRecord(["", "", ""]);
  const before = new Map(assessmentGaps(record).map(gap => [gap.componentId, gap.id]));
  record.components.reverse();
  record.components[0].name = "Renamed painting";
  record.components[0].location = "Entrance";
  record.components[1].status = "Documented";
  const after = assessmentGaps(record);
  assert.deepEqual(after.map(gap => gap.componentId), ["painting-2", "painting-0"]);
  for (const gap of after) assert.equal(gap.id, before.get(gap.componentId));
});

test("identical names and locations still produce distinct labels without dropping records", () => {
  for (const location of ["", "North facade"]) {
    const record = paintingRecord([location, location]);
    const gaps = assessmentGaps(record);
    assert.equal(gaps.length, record.components.length);
    assert.equal(new Set(gaps.map(gap => gap.id)).size, 2);
    assert.equal(new Set(gaps.map(gap => gap.text)).size, 2);
    assert.match(gaps[0].text, /entry 1 of 2/);
    assert.match(gaps[1].text, /entry 2 of 2/);
  }
});

test("building checks and uniquely named components retain the existing guidance text", () => {
  assert.deepEqual(missingAssessmentInfo(emptyAssessment()), [
    "Building assessment summary is missing.",
    "No building components have been recorded.",
    "No energy consumption value has been recorded.",
  ]);
  const record = newAssessment();
  assert.deepEqual(missingAssessmentInfo(record), record.components.map(row => row.name + ": further verification is needed."));
});

function findElements(node, type) {
  if (Array.isArray(node)) return node.flatMap(child => findElements(child, type));
  if (!isValidElement(node)) return [];
  return [...(node.type === type ? [node] : []), ...findElements(node.props.children, type)];
}

test("BuildingReview gives repeated-name checks unique React keys in both detail modes", async () => {
  const record = paintingRecord(["North facade", "North facade", "South facade"]);
  const modules = uiModules({
    [resolve("app/assessment-state.tsx")]: `const record = ${JSON.stringify(record)};
      export function useAssessment() { return { record, loading: false, error: "", dirty: false, reload() {} }; }`,
  });
  try {
    const { BuildingReview } = await modules.load("app/assessment.tsx");
    for (const detail of ["compact", "detailed"]) {
      const tree = BuildingReview({ detail });
      const articles = findElements(tree, "article").filter(item => item.props.className === "summary-component" && item.key !== null);
      assert.equal(articles.length, record.components.length);
      assert.equal(new Set(articles.map(item => item.key)).size, articles.length);
      assert.deepEqual(articles.map(item => item.key), record.components.map(row => row.id));
      assert.equal(findElements(tree, "aside").length, 0, "checks stay with their component, without a duplicate global list");
      const html = renderToStaticMarkup(tree);
      assert.match(html, /North facade/);
      assert.match(html, /South facade/);
      assert.match(html, /Information to check/);
    }
  } finally { modules.close(); }
});
