import { maxAssessmentRequestBytes } from "../lib/record-limits.ts";
import { newAssessment } from "../lib/assessment-model.ts";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { GET, PUT } from "../app/api/assessment/route.ts";

test("assessment API persists saves and rejects invalid, cross-site and stale requests", async () => {
  const directory = mkdtempSync(join(tmpdir(), "vve-api-"));
  const previous = process.env.VVE_DATABASE_PATH;
  process.env.VVE_DATABASE_PATH = join(directory, "api.sqlite");
  const request = (body, headers = {}) => new Request("http://localhost/api/assessment", {
    method: "PUT", headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  try {
    const first = await GET();
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("Cache-Control"), "no-store");
    const blank = await first.json();
    assert.equal(blank.building.name, ""); assert.equal(blank.components.length, 0);
    const data = newAssessment();
    const stale = structuredClone(data);
    assert.equal((await PUT(request("not JSON"))).status, 400);
    assert.equal((await PUT(request({}))).status, 400);
    assert.equal((await PUT(request(data, { "sec-fetch-site": "cross-site" }))).status, 403);
    assert.equal((await PUT(request("x".repeat(maxAssessmentRequestBytes + 1)))).status, 413);
    const invalid = structuredClone(data);
    invalid.notes[0].componentId = "missing-component";
    assert.equal((await PUT(request(invalid))).status, 400);
    data.building.name = "API building";
    data.building.homes = 30;
    data.properties = [{ id: "access", componentId: "roof", name: "Roof access", valueText: "Through apartment 12", valueNumber: null, unit: "", source: "Survey, p. 3" }];
    const savedResponse = await PUT(request(data));
    assert.equal(savedResponse.status, 200);
    const saved = await savedResponse.json();
    assert.equal(saved.building.revision, 1);
    assert.equal(saved.building.isExample, false);
    assert.deepEqual(await (await GET()).json(), saved);
    assert.equal((await PUT(request(stale))).status, 409);
    assert.equal((await (await GET()).json()).building.name, "API building");
  } finally {
    if (previous === undefined) delete process.env.VVE_DATABASE_PATH;
    else process.env.VVE_DATABASE_PATH = previous;
    rmSync(directory, { recursive: true, force: true });
  }
});
