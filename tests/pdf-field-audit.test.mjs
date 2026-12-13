import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mjopModelSchema, parseMjopExtraction } from '../lib/mjop-schema.ts';
import { newAssessment } from '../lib/assessment-model.ts';
import { applyMjopImport, importCandidates } from '../lib/mjop-import.ts';
const sample=()=>({facts:[{field:'name',valueText:'VvE Example',valueNumber:null,page:1,quote:'VvE Example'}],components:[{key:'roof',name:'Roof',kind:'Roof',location:'',areaM2:0,condition:null,insulation:'',notes:'',page:1,quote:'Roof'}],maintenance:[{componentKey:'roof',componentIdentity:null,action:'Repair roof',year:null,cost:0,costBasis:'Unspecified',cycleYears:null,page:1,quote:'Repair roof'}],energy:[{carrier:'Electricity',amount:0,unit:'kWh',periodStart:'',periodEnd:'',scope:'Communal installations',page:1,quote:'Electricity'}],notes:[{componentKey:'roof',text:'Inspect access',page:1,quote:'Inspect access'}],properties:[{componentKey:'roof',name:'U value',valueText:null,valueNumber:0,unit:'W/m2K',page:1,quote:'U value'}],warnings:[]});
test('all import sections produce a valid assessment draft and preserve zero versus unknown',()=>{
 const raw=sample();assert.equal(mjopModelSchema.safeParse(raw).success,true);
 const extraction=parseMjopExtraction(raw,1),p={document:{filename:'report.pdf',sha256:'f'.repeat(64),pageCount:1},extraction,model:'test',createdAt:'2026-12-03T00:00:00Z'};
 const current=newAssessment(), result=applyMjopImport(current,p,importCandidates(current,p,true).map(r=>r.id),true);
 assert.equal(result.components[0].areaM2,0);assert.equal(result.components[0].condition,null);assert.equal(result.maintenance[0].year,null);assert.equal(result.maintenance[0].cost,0);assert.equal(result.energy[0].amount,0);assert.equal(result.properties[0].valueNumber,0);assert.equal(result.notes.at(-1).componentId,result.components[0].id);
});
test('generation rules cover per-field bounds, required text, categories, units and exactly one property value',()=>{
 const mutations=[
 d=>{d.facts=[{...d.facts[0],field:'constructionYear',valueText:null,valueNumber:1985.5}]},
 d=>{d.facts=[{...d.facts[0],field:'constructionYear',valueText:null,valueNumber:999}]},
 d=>{d.facts=[{...d.facts[0],field:'homes',valueText:null,valueNumber:0}]},
 d=>{d.facts=[{...d.facts[0],field:'homes',valueText:null,valueNumber:1.5}]},
 d=>{d.facts[0].valueText='x'.repeat(201)},
 d=>{d.facts[0].field='address';d.facts[0].valueText='x'.repeat(301)},
 d=>{d.components[0].name='   '}, d=>{d.components[0].kind='Unknown category'},
 d=>{d.components[0].areaM2=-1},d=>{d.components[0].condition=7},d=>{d.components[0].condition=1.5},
 d=>{d.maintenance[0].action=' '},d=>{d.maintenance[0].year=2030.5},d=>{d.maintenance[0].cycleYears=0},
 d=>{d.maintenance[0].cost='12.000,00'},d=>{d.maintenance[0].cost=-1},d=>{d.maintenance[0].costBasis='Unknown'},
 d=>{d.energy[0].amount=-1},d=>{d.energy[0].unit='m³'},d=>{d.energy[0].unit='litres'},d=>{d.energy[0].scope='Unknown'},
 d=>{d.notes[0].text=' '},d=>{d.properties[0].name=' '},
 d=>{d.properties[0].valueText='also text'},d=>{d.properties[0].valueNumber=null},
 d=>{d.properties[0].unit='x'.repeat(51)},d=>{d.components[0].page=0},d=>{d.components[0].quote=' '},
 ];
 for(const change of mutations){const d=sample();change(d);assert.equal(mjopModelSchema.safeParse(d).success,false);}
});
test('runtime still rejects broken references, duplicate keys, invalid units and invented pages',()=>{
 for(const change of [d=>{d.notes[0].componentKey='missing'},d=>{d.components.push({...d.components[0]})},d=>{d.energy[0].unit='m³'},d=>{d.components[0].page=2}]){const d=sample();change(d);assert.throws(()=>parseMjopExtraction(d,1));}
});
