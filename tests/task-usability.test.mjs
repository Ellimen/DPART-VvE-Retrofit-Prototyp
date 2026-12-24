
import assert from "node:assert/strict";
import { test, after, beforeEach } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newDraftHistory, changeDraft, undoDraft, redoDraft } from "../lib/draft-history.ts";
import { emptyFeasibility, newScenario } from "../lib/feasibility-model.ts";
import { taskTarget } from "../lib/task-target.ts";
import { reviewConfirmationHelp } from "../lib/review-confirmation.ts";
import { createChatHandlers } from "../lib/chat-service.ts";
import { openFeasibilityDatabase } from "../lib/feasibility-db.ts";
import { uiModules } from "./helpers/render-ui.mjs";

const directory=mkdtempSync(join(tmpdir(),"vve-usability-")); let index=0;
beforeEach(()=>{process.env.VVE_DATABASE_PATH=join(directory,++index+".sqlite");});
after(()=>rmSync(directory,{recursive:true,force:true}));

test("undo and redo recover deleted entries and discarded drafts; a new edit clears redo",()=>{
  const saved={rows:[{id:"one",text:"Roof"},{id:"two",text:"Windows"}]};
  let state=newDraftHistory(saved);
  state=changeDraft(state,{rows:[saved.rows[0]]});
  assert.equal(state.value.rows.length,1);
  state=undoDraft(state); assert.deepEqual(state.value,saved);
  state=redoDraft(state); assert.equal(state.value.rows.length,1);
  const edited=state.value;
  state=changeDraft(state,saved); // Discard edits
  state=undoDraft(state); assert.deepEqual(state.value,edited);
  state=redoDraft(state); assert.deepEqual(state.value,saved);
  state=undoDraft(state);
  state=changeDraft(state,{rows:[]}); assert.equal(state.future.length,0);
  assert.equal(newDraftHistory(state.value).past.length,0,"a saved/reloaded draft starts fresh");
});

test("direct to-do targets select the missing scenario field and actual review checkbox",()=>{
  const data=emptyFeasibility();
  assert.equal(taskTarget("feasibility-1",null,data).id,"review-confirmation-checkbox");
  const one={...newScenario("one"),title:"Scenario 1",measures:"Roof",technicalStatus:"Needs specialist",technicalFinding:"Needs checking",specialistCheck:"Moisture check"};
  data.scenarios=[one,{...one,id:"two",title:"Scenario 2",technicalFinding:""}];
  const target=taskTarget("feasibility-3",null,data);
  assert.equal(target.scenarioId,"two"); assert.equal(target.field,"Technical finding");
  assert.match(target.label,/Open Scenario 2 → Technical finding/);
});

test("save feedback reserves the same slots for every state and shows completion reasons",async()=>{
  const modules=uiModules();
  try {
    const {TaskFeedback}=await modules.load("app/task-feedback.tsx");
    for(const [props,label] of [[{dirty:true},"Unsaved changes"],[{saving:true},"Saving…"],[{},"All changes saved"]]){
      const html=renderToStaticMarkup(h(TaskFeedback,{...props,hint:"Complete is unavailable: confirm the review first.",canUndo:true}));
      assert.ok(html.includes(label));
      assert.match(html,/class="save-status" role="status"/);
      assert.match(html,/class="task-action-hint">Complete is unavailable/);
      assert.match(html,/>Undo<\/button>/); assert.match(html,/>Redo<\/button>/);
    }
  }finally{modules.close();}
});

test("review guidance distinguishes unchecked, unsaved, saved and completed states",()=>{
  assert.match(reviewConfirmationHelp({saved:false,checked:false,complete:false}),/checkbox/);
  assert.match(reviewConfirmationHelp({saved:true,checked:false,dirty:true,complete:false}),/Select.*checkbox/);
  assert.match(reviewConfirmationHelp({saved:false,checked:true,dirty:true,complete:false}),/current form.*Save feasibility data/s);
  assert.match(reviewConfirmationHelp({saved:true,checked:true,complete:false}),/No further save is needed/);
  assert.match(reviewConfirmationHelp({saved:true,complete:true}),/only if you want to change/);
});

test("review-location questions use current checkbox state without a model guess or stale chat sources",async()=>{
  const db=openFeasibilityDatabase(); try {const current=db.read(); current.data.reviewed=true; db.save(current.revision,current.buildingRevision,current.data);}finally{db.close();}
  const handler=createChatHandlers({fetcher:async()=>{throw Error("No model needed for an actual UI control");}});
  const response=await handler.POST(new Request("http://localhost/api/chat",{method:"POST",body:JSON.stringify({
    messages:[{role:"assistant",content:"The review is already confirmed, reviewed true, revision 88."},{role:"user",content:"Wo kann ich das confirmen?"}],
    context:{view:"feasibility-1",detail:"compact",mode:"step",reviewConfirmation:{checked:false,dirty:true}},prepareChanges:true
  })}));
  assert.equal(response.status,200);
  const events=(await response.text()).trim().split("\n").map(row=>JSON.parse(row));
  assert.match(events[0].text,/Select.*checkbox/s);
  assert.doesNotMatch(events[0].text,/revision|reviewed:|already confirmed|Confirm the review/);
  assert.deepEqual(events.at(-1).sources,[]);
});
