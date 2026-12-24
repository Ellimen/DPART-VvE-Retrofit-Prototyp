
import assert from "node:assert/strict";
import { test, after } from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { introductionNeeded, rememberIntroduction, taskIntroductionSessionKey, taskIntroductionStorageKey } from "../lib/task-introduction.ts";
import { clearDemoBrowserData } from "../lib/demo-browser.ts";
import { projectKey } from "../lib/project.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const modules=uiModules();
after(()=>modules.close());
test("shown introductions are remembered across sessions and earlier temporary choices are migrated per task",()=>{
  assert.equal(introductionNeeded("2.1.1",null,null),true);
  const seen=rememberIntroduction(null,"2.1.1");
  assert.equal(introductionNeeded("2.1.1",null,seen),false);
  const migrated=rememberIntroduction(null,"2.1.2",seen);
  assert.equal(introductionNeeded("2.1.1",migrated,null),false,"a prior temporary dismissal survives a later browser session");
  assert.equal(introductionNeeded("2.1.2",migrated,null),false);
  assert.equal(introductionNeeded("2.1.3",migrated,null),true);
  const dismissed=rememberIntroduction(null,"2.1.1");
  assert.equal(introductionNeeded("2.1.1",dismissed,null),false);
  assert.equal(introductionNeeded("2.1.2",dismissed,null),true);
  assert.equal(introductionNeeded("2.1.1","broken","{}"),true);
  assert.deepEqual(JSON.parse(rememberIntroduction(dismissed,"2.1.1")),["2.1.1"]);
});

test("resetting one project clears its remembered and session introductions without affecting another project",()=>{
  const keys=new Map([[projectKey("demo",taskIntroductionStorageKey),'["2.1.1"]'],[projectKey("other",taskIntroductionStorageKey),'["2.1.2"]']]);
  const storage={get length(){return keys.size;},key:index=>[...keys.keys()][index],removeItem:key=>keys.delete(key)};
  const removed=[];
  clearDemoBrowserData(storage,"demo",{removeItem:key=>removed.push(key)});
  assert.equal(keys.has(projectKey("demo",taskIntroductionStorageKey)),false);
  assert.equal(keys.has(projectKey("other",taskIntroductionStorageKey)),true);
  assert.deepEqual(removed,[projectKey("demo",taskIntroductionSessionKey)]);
});

test("each task introduction retains its accessible inline guide and a single Understood action",async()=>{
  const {TaskIntroduction}=await modules.load("app/task-introduction.tsx");
  for(const step of ["1.3","2.1.1","2.1.2","2.1.3","2.1.4","2.1.5"]){
    const html=renderToStaticMarkup(h(TaskIntroduction,{step,detailed:true}));
    assert.match(html,/Purpose and requirements of this step/);
    assert.match(html,/<dialog[^>]*aria-labelledby=/);
    assert.match(html,/>Understood<\/button>/);
    for (const label of ["Purpose", "Goal", "How to do it", "Good to know"]) assert.equal((html.match(new RegExp("<dt><svg[^]*?<\\/svg>" + label + "<\\/dt>", "g")) ?? []).length, 2);
    assert.equal((html.match(/<button /g)??[]).length,1);
    assert.doesNotMatch(html,/show again for this task/);
    assert.doesNotMatch(html,/<dialog[^>]* open/);
  }
});

