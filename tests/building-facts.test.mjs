
import assert from "node:assert/strict";
import { test, after } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { emptyAssessment, newAssessment } from "../lib/assessment-model.ts";
import { recordedHeatingSystems } from "../lib/building-facts.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const modules=uiModules();
after(()=>modules.close());
function property(name,valueText,componentId=""){return{id:name,componentId,name,valueText,valueNumber:null,unit:"",source:""};}
function component(name,id=name){return{...newAssessment().components[0],id,name,kind:"Heating",group:"installations",notes:""};}

test("heating is not inferred from energy use, advice or distribution components",()=>{
  const record=emptyAssessment();
  record.energy=[{...newAssessment().energy[0],carrier:"Gas"}];
  record.building.energyAdvice="Consider installing a heat pump.";
  record.components=[component("Heating pipes"),component("Radiators"),component("Boiler flue")];
  assert.deepEqual(recordedHeatingSystems(record),{values:[],source:"unknown"});
});

test("explicit building heating properties take priority and unrelated properties do not become heating types",()=>{
  const record=emptyAssessment();
  record.properties=[property("Heating costs","Heat pump"),property("Heating type","Collective gas boilers"),property("HEATING TYPE"," collective gas boilers ")];
  record.components=[component("Air-source heat pump")];
  assert.deepEqual(recordedHeatingSystems(record),{values:["Collective gas boilers"],source:"property"});
  record.properties=[property("Heating type","Unknown"),property("Heating type","Roof boiler","roof")];
  assert.deepEqual(recordedHeatingSystems(record),{values:["Air-source heat pump"],source:"components"});
});

test("recorded equipment labels are retained without converting them into an inferred heating category",()=>{
  const record=emptyAssessment();
  record.components=[component("Gas boilers"),component("Heat pump"),component("Gas boilers","second"),component("Central heating pipes"),component("Heating")];
  assert.deepEqual(recordedHeatingSystems(record),{values:["Gas boilers","Heat pump"],source:"components"});
});

test("the text-only overview renders saved values, explicit unknowns and updated record props",async()=>{
  const {BuildingFacts}=await modules.load("app/building-facts.tsx");
  const empty=renderToStaticMarkup(h(BuildingFacts,{record:emptyAssessment()}));
  assert.match(empty,/Usable floor area/);assert.match(empty,/Heating system/);assert.match(empty,/Type not recorded/);
  assert.doesNotMatch(empty,/<img|<figure|<canvas|building-diagram/);
  const record=emptyAssessment();
  record.building.name="Saved VvE";record.building.floorAreaM2=2160;record.building.homes=24;record.building.constructionYear=2003;
  record.properties=[property("Energy label","C"),property("Heating type","District heating")];
  const html=renderToStaticMarkup(h(BuildingFacts,{record}));
  assert.match(html,/Saved VvE/);assert.match(html,/2,160 m²/);assert.match(html,/>C<\/span>/);assert.match(html,/District heating/);
  const updated=structuredClone(record);updated.building.floorAreaM2=2300;updated.properties[1].valueText="Collective heat pump";
  const changed=renderToStaticMarkup(h(BuildingFacts,{record:updated}));
  assert.match(changed,/2,300 m²/);assert.match(changed,/Collective heat pump/);
  assert.doesNotMatch(changed,/2,160 m²|District heating|<img|<figure|building-diagram/);
});
