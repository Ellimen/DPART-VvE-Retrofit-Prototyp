import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { parseMjopExtraction, factSources, buildingFactConflicts } from '../lib/mjop-schema.ts';
import { mergeLocalExtractions } from '../lib/mjop-local.ts';
import { applyMjopImport, importCandidates, toggleImportCandidate } from '../lib/mjop-import.ts';
import { newAssessment } from '../lib/assessment-model.ts';
import { createMjopImportHandlers } from '../lib/mjop-service.ts';
import { extractionIssues } from '../lib/mjop-common.ts';

const empty=()=>({facts:[],components:[],maintenance:[],energy:[],notes:[],properties:[],warnings:[]});
const year=(value,page=1,quote='Bouwjaar '+value)=>({field:'constructionYear',valueText:null,valueNumber:value,page,quote});
const p=(extraction)=>({document:{filename:'report.pdf',sha256:'f'.repeat(64),pageCount:80},extraction,model:'test',createdAt:'2026-12-03T00:00:00Z'});
const info={details:{format:'gguf'},capabilities:['completion','thinking'],model_info:{'qwen3.context_length':40960}};
async function pdfBytes(texts){const pdf=await PDFDocument.create();for(const text of texts)pdf.addPage().drawText(text,{x:30,y:700,size:12});return pdf.save();}
async function upload(texts){const form=new FormData();form.append('file',new File([await pdfBytes(texts)],'test.pdf',{type:'application/pdf'}));return new Request('http://localhost/api/mjop-import',{method:'POST',body:form});}

test('identical facts combine before preview while retaining all pages and quotes',()=>{
 const raw=empty();raw.facts=[year(1985),year(1985,2),year(1985,2)];
 const result=parseMjopExtraction(raw,2);assert.equal(result.facts.length,1);
 assert.deepEqual(factSources(result.facts[0]),[{page:1,quote:'Bouwjaar 1985'},{page:2,quote:'Bouwjaar 1985'}]);
 assert.equal(raw.facts.length,3);assert.equal(raw.facts[0].sources,undefined);
 assert.deepEqual(parseMjopExtraction(result,2),result);
 const text=empty();text.facts=[{field:'name',valueText:'VvE Example',valueNumber:null,page:1,quote:'VvE Example'},{field:'name',valueText:' VvE  Example ',valueNumber:null,page:2,quote:'VvE  Example'}];
 assert.equal(parseMjopExtraction(text,2).facts.length,1);
 text.facts[1].valueText='VVE Example';assert.equal(parseMjopExtraction(text,2).facts.length,2,'case/punctuation changes are not assumed equivalent');
});

test('same-batch and cross-batch conflicts retain every value and never preselect an alternative',()=>{
 const first=empty(),second=empty();first.facts=[year(1985),year(1986,2)];second.facts=[year(1985,3),year(1987,4)];
 const combined=mergeLocalExtractions([parseMjopExtraction(first,2),parseMjopExtraction(second,4)],[]);
 assert.deepEqual(combined.facts.map(r=>r.valueNumber),[1985,1986,1987]);assert.equal(factSources(combined.facts[0]).length,2);
 assert.deepEqual(buildingFactConflicts(combined.facts),[{field:'constructionYear',label:'Construction year',pages:[1,2,3,4]}]);
 for(const fresh of [false,true]) assert.ok(importCandidates(newAssessment(),p(combined),fresh).filter(r=>r.field==='constructionYear').every(r=>!r.selected&&r.conflict));
 assert.ok(combined.warnings.some(w=>w.includes('constructionYear')&&w.includes('No alternative is preselected')));
});

test('all duplicate rows are validated and invalid hidden values or extra sources still fail',()=>{
 const raw=empty();raw.facts=[year(1985),{...year(1985,2),valueText:'PRIVATE_BAD_VALUE'}];
 assert.throws(()=>parseMjopExtraction(raw,2));
 raw.facts=[year(1985),year(1985,3)];assert.throws(()=>parseMjopExtraction(raw,2),/outside/);
 raw.facts=[{...year(1985),sources:[{page:3,quote:'Bouwjaar 1985'}]}];
 let error;try{parseMjopExtraction(raw,2);}catch(e){error=e;}
 assert.equal(extractionIssues(error)[0].field,'constructionYear');
 assert.ok(!JSON.stringify(extractionIssues(error)).includes('PRIVATE'));
});

test('checkbox selection is exclusive and applying two alternatives is rejected without modifying the draft',()=>{
 const data=empty();data.facts=[year(1985),year(1986,2)];const preview=p(parseMjopExtraction(data,2));
 const current=newAssessment(),before=structuredClone(current),choices=importCandidates(current,preview,true);
 let selected=toggleImportCandidate(['notes-0'],choices,'facts-0',true);
 selected=toggleImportCandidate(selected,choices,'facts-1',true);assert.deepEqual(selected,['notes-0','facts-1']);
 assert.throws(()=>applyMjopImport(current,preview,['facts-0','facts-1'],true),/only one value for Construction year/);
 assert.deepEqual(current,before);
 const chosen=applyMjopImport(current,preview,['facts-1'],true);assert.equal(chosen.building.constructionYear,1986);
 assert.ok(chosen.notes.some(r=>r.source.includes('PDF p. 2')));assert.ok(chosen.notes.every(r=>!r.source.includes('PDF p. 1')));
});

test('many equal header facts coalesce and persist all citations within SQLite text limits',()=>{
 const parts=Array.from({length:80},(_,i)=>{const d=empty();d.facts=[year(1985,i+1,'Bouwjaar 1985 '+'.'.repeat(220))];return d;});
 const combined=mergeLocalExtractions(parts,[]);assert.equal(combined.facts.length,1);assert.equal(factSources(combined.facts[0]).length,80);
 const preview=p(parseMjopExtraction(combined,80)),result=applyMjopImport(newAssessment(),preview,['facts-0'],true);
 assert.ok(result.notes.length<100);assert.ok(result.notes.every(r=>r.source.length<=4000));
 for(let page=1;page<=80;page++)assert.ok(result.notes.some(r=>r.source.includes('PDF p. '+page+' —')));
 assert.equal(applyMjopImport(result,preview,['facts-0']).notes.length,result.notes.length);
 const altered=structuredClone(preview);altered.extraction.facts[0].valueNumber=1986;
 assert.equal(applyMjopImport(result,altered,['facts-0']).building.constructionYear,1986);
 assert.ok(applyMjopImport(result,altered,['facts-0']).notes.length>result.notes.length,'changed proposals cannot silently reuse old provenance IDs');
});

test('local duplicate/conflict analysis succeeds in one attempt with all source evidence checked',async()=>{
 for(const invalidSource of [false,true]){
  let calls=0;const data=empty();data.facts=[year(1985),year(1985,2,invalidSource?'Invented quote':'Bouwjaar 1985'),year(1986,2)];
  const handlers=createMjopImportHandlers({fetcher:async(url)=>{if(url.endsWith('/api/show'))return Response.json(info);calls++;return Response.json({done:true,done_reason:'stop',message:{content:JSON.stringify(data)}});}});
  const response=await handlers.POST(await upload(['Bouwjaar 1985','Bouwjaar 1985 en Bouwjaar 1986']));
  assert.equal(response.status,200);
  const output=await response.json();if(invalidSource){assert.equal(output.review.skippedEntryCount,1);assert.equal(output.extraction.facts.length,2);assert.equal(factSources(output.extraction.facts[0]).length,1);}else{assert.equal(output.extraction.facts.length,2);assert.equal(factSources(output.extraction.facts[0]).length,2);}
  assert.equal(calls,1);
 }
});

test('terminal reports conflicting field names and pages without leaking their values', {timeout:10000},async()=>{
 const server=createServer(async(req,res)=>{for await(const _ of req){}res.setHeader('content-type','application/json');if(req.url==='/api/show'){res.end(JSON.stringify(info));return;}const d=empty();d.facts=[{field:'name',valueText:'VvE Test',valueNumber:null,page:1,quote:'VvE Test'},year(1985),{field:'summary',valueText:'PRIVATE_FIRST',valueNumber:null,page:1,quote:'VvE Test'},{field:'summary',valueText:'PRIVATE_SECOND',valueNumber:null,page:2,quote:'Dak hoofdgebouw'}];res.end(JSON.stringify({done:true,done_reason:'stop',message:{content:JSON.stringify(d)}}));});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const child=spawn(process.execPath,['--experimental-strip-types','scripts/diagnose-mjop.mjs','--self-test'],{cwd:new URL('../',import.meta.url),env:{...process.env,OLLAMA_BASE_URL:'http://127.0.0.1:'+server.address().port,OLLAMA_MJOP_MODEL:'qwen3:14b'},stdio:['ignore','pipe','pipe']});let output='',errors='';child.stdout.on('data',v=>output+=v);child.stderr.on('data',v=>errors+=v);const [code]=await once(child,'exit');assert.equal(code,0,output+errors);const report=JSON.parse(output.slice(output.indexOf('{')));assert.equal(report.status,'review_required');assert.equal(report.conflictingFields[0].field,'summary');assert.deepEqual(report.conflictingFields[0].pages,[1,2]);assert.ok(!output.includes('PRIVATE'));}finally{server.closeAllConnections();server.close();}
});


test('local import shares duplicate review without adding runtime source metadata to the model contract',async()=>{
 const raw=empty();raw.facts=[year(1985),year(1985,2),year(1986,2)];
 const handlers=createMjopImportHandlers({fetcher:async(url,options)=>{
  if(url.endsWith('/api/show'))return Response.json({details:{format:'gguf'},capabilities:['completion'],model_info:{'qwen3.context_length':40960}});
  const body=JSON.parse(options.body);assert.ok(!JSON.stringify(body.format).includes('"sources"'));
  return Response.json({done:true,done_reason:'stop',message:{content:JSON.stringify(raw)}});
 }});
 const response=await handlers.POST(await upload(['Bouwjaar 1985','Bouwjaar 1985 en Bouwjaar 1986']));
 assert.equal(response.status,200);const data=await response.json();assert.equal(data.extraction.facts.length,2);
 assert.equal(factSources(data.extraction.facts[0]).length,2);assert.ok(data.extraction.warnings.some(w=>w.includes('Construction year')));
});
