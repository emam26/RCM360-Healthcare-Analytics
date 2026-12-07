import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
const root=resolve(process.env.RCM_SITE||"build/rcm360-pages");
const {validate,summarize,filter,group,discrete,search,csv,cents,completeQuarters,compareQuarterDenials}=await import(pathToFileURL(resolve(root,"assets/metrics.mjs")));
const d=JSON.parse(readFileSync(resolve(root,"data/snapshot.json"),"utf8"));
test("exact source totals and quality evidence reconcile",()=>{
 validate(d);const m=summarize(d.records);assert.equal(m.count,4737);assert.equal(m.denied,426);assert.equal(m.paid,4122);assert.equal(m.pending,189);
 assert.equal(m.billed_amount,1803394984);assert.equal(m.payer_paid_amount,793892410);assert.equal(m.allowed_amount,917290562);assert.equal(m.patient_responsibility,777912653);assert.equal(m.denied_billed,149559380);
 assert.equal((m.denialRate*100).toFixed(2),"8.99");assert.equal(d.quality.original.summary.rules_passed,32);assert.equal(d.quality.injected_test.summary.detected_findings,64);assert.equal(cents("0.10")+cents("0.20"),30);assert.equal(discrete([1,3,5,7,9],.9),9);
});
test("complete quarters and the denial change reconcile with PostgreSQL cohort counts",()=>{
 assert.deepEqual(completeQuarters("2025-01-02","2025-12-30").map(q=>q.id),["2025-Q2","2025-Q3"]);
 const [q3,q4]=completeQuarters("2025-07-01","2025-12-31");
 const result=compareQuarterDenials(d.records,q3,q4);
 assert.deepEqual(result.groups.map(g=>[g.type,g.before.count,g.before.denied,g.after.count,g.after.denied]),[
  ["emergency",84,14,96,8],["inpatient",81,10,87,12],["outpatient",336,25,369,27],
 ]);
 assert.equal(result.first.rate,49/501);assert.equal(result.second.rate,47/552);
 assert.equal((result.mix*100).toFixed(4),"0.0089");
 assert.equal((result.within*100).toFixed(4),"-1.2748");
 assert.ok(Math.abs(result.change-result.mix-result.within-result.unshared)<1e-12);
 assert.equal(compareQuarterDenials([],q3,q4).change,undefined);
});
test("a group absent in either quarter contributes separately and has no invented rate",()=>{
 const [q3,q4]=completeQuarters("2025-07-01","2025-12-31");
 const rows=[
  {submitted_at:q3.start,encounter_type:"emergency",status:"denied"},
  {submitted_at:q3.end,encounter_type:"inpatient",status:"paid"},
  {submitted_at:q4.start,encounter_type:"emergency",status:"paid"},
  {submitted_at:q4.end,encounter_type:"outpatient",status:"denied"},
 ];
 const result=compareQuarterDenials(rows,q3,q4);
 assert.equal(result.change,0);assert.equal(result.mix,0);
 assert.equal(result.within,-0.5);assert.equal(result.unshared,0.5);
 const absent=result.groups.find(g=>g.type==="outpatient");
 assert.equal(absent.firstRate,null);assert.equal(absent.mix,null);assert.ok(absent.small);
});
test("the public workflow has only aggregate fields and matches verified PostgreSQL results",()=>{
 assert.deepEqual(d.workflow.map(row=>[row.encounter_type,row.claim_count,row.submitted_before_discharge,row.p50_seconds,row.p90_seconds]),[
  ["emergency",801,7,598838,1118112],["inpatient",835,259,587452,1119606],["outpatient",3101,12,583531,1121615],
 ]);
 const invalid=structuredClone(d);invalid.workflow[0].submitted_before_discharge=802;
 assert.throws(()=>validate(invalid),/Invalid workflow aggregate/);
 const unsafe=structuredClone(d);unsafe.workflow[0].encounter_id="TEST";
 assert.throws(()=>validate(unsafe),/Unexpected workflow fields/);
});
test("filters, grouped denominators, search and export reconcile",()=>{
 const payer=d.records[0].payer,r=filter(d.records,{start:"0001-01-01",end:"9999-12-31",payer,provider:"",encounter:""});assert.ok(r.length&&r.every(x=>x.payer===payer));
 for(const key of ["payer","provider_id","month","status"]){const g=group(r,key);assert.equal(g.reduce((n,x)=>n+x.count,0),r.length);assert.equal(g.reduce((n,x)=>n+x.billed_amount,0),summarize(r).billed_amount);}
 const denied=search(r,"","denied","billed");assert.ok(denied.every(x=>x.status==="denied"));assert.equal(csv(denied).trim().split("\r\n").length,denied.length+1);assert.equal(summarize([]).denialRate,null);
});
test("invalid data rejected, only approved site files published, revision consistent",()=>{
 const wrong=structuredClone(d);wrong.totals.count++;assert.throws(()=>validate(wrong));const unsafe=structuredClone(d);unsafe.records[0].patient_id="TEST";assert.throws(()=>validate(unsafe));
 assert.deepEqual(readdirSync(root,{recursive:true}).map(x=>x.replaceAll("\\","/")).sort(),[".nojekyll","assets","assets/app.mjs","assets/metrics.mjs","assets/styles.css","data","data/snapshot.json","index.html"].sort());
 const h=readFileSync(resolve(root,"index.html"),"utf8"),a=readFileSync(resolve(root,"assets/app.mjs"),"utf8"),rev=h.match(/assets\/app\.mjs\?v=([^"]+)/)?.[1];
 assert.ok(rev&&!rev.includes("__"));assert.ok(h.includes("styles.css?v="+rev)&&a.includes("metrics.mjs?v="+rev)&&a.includes("snapshot.json?v="+rev));
 const ids=new Set([...h.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]));for(const m of a.matchAll(/\$\("([^"]+)"\)/g))assert.ok(ids.has(m[1]),"Missing element "+m[1]);
});
