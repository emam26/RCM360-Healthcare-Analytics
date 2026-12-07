export const AMOUNTS=["billed_amount","allowed_amount","payer_paid_amount","patient_responsibility"], STATUSES=["paid","denied","pending"];
const require=(ok,msg)=>{if(!ok)throw Error(msg);};
export const rate=(n,d)=>d>0?n/d:null;
export function cents(v){require(typeof v==="string"&&/^-?\d+(\.\d{1,2})?$/.test(v),"Invalid source amount");const a=v.replace(/^-/,"").split("."),n=Number(a[0])*100+Number((a[1]||"").padEnd(2,"0"));require(Number.isSafeInteger(n),"Amount overflow");return v.startsWith("-")?-n:n;}
export function summarize(rows){
 const m={count:rows.length,paid:0,denied:0,pending:0,denied_billed:0,paidDays:[]};for(const f of AMOUNTS)m[f]=0;
 for(const r of rows){m[r.status]++;for(const f of AMOUNTS){m[f]+=cents(r[f]);require(Number.isSafeInteger(m[f]),"Amount sum overflow");}if(r.status==="denied")m.denied_billed+=cents(r.billed_amount);if(r.status==="paid")m.paidDays.push(Number(r.submission_to_payment_days));}
 m.denialRate=rate(m.denied,m.count);return m;
}
function validateWorkflow(groups,records){
 require(Array.isArray(groups),"Workflow groups missing");
 const counts=new Map(),seen=new Set();
 for(const row of records)counts.set(row.encounter_type,(counts.get(row.encounter_type)??0)+1);
 for(const row of groups){
  require(row&&Object.keys(row).sort().join("|")==="claim_count|encounter_type|p50_seconds|p90_seconds|submitted_before_discharge","Unexpected workflow fields");
  const {encounter_type:type,claim_count:count,p50_seconds:p50,p90_seconds:p90,submitted_before_discharge:before}=row;
  require(!seen.has(type)&&counts.has(type)&&count===counts.get(type),"Workflow claim count mismatch");
  require([before,p50,p90].every(Number.isSafeInteger)&&before>=0&&before<=count&&p50>=0&&p90>=p50,"Invalid workflow aggregate");
  seen.add(type);
 }
 require(seen.size===counts.size,"Incomplete workflow groups");
}
export function validate(d){
 require(d.schema_version===1&&d.metadata.reconciled_with_postgres===true,"Unvalidated snapshot");
 const records=d.records,fields=["claim_id","submitted_at","payer","encounter_type","provider_id","status",...AMOUNTS,"allowed_ratio","paid_at","denied_at","denial_reason","submission_to_payment_days"].sort().join("|");
 require(Array.isArray(records)&&records.length>0&&records.length===d.metadata.record_count,"Claim count mismatch");
 const ids=new Set();for(const r of records){require(Object.keys(r).sort().join("|")===fields,"Unexpected public fields");require(STATUSES.includes(r.status)&&typeof r.claim_id==="string"&&!ids.has(r.claim_id)&&/^\d{4}-\d{2}-\d{2}T/.test(r.submitted_at),"Invalid claim");ids.add(r.claim_id);for(const f of AMOUNTS)cents(r[f]);require(r.status==="paid"?typeof r.submission_to_payment_days==="string"&&Number.isFinite(Number(r.submission_to_payment_days))&&Number(r.submission_to_payment_days)>=0:r.submission_to_payment_days===null,"Invalid paid duration");}
 const m=summarize(records);for(const k of ["count",...STATUSES,...AMOUNTS,"denied_billed"])require(m[k]===d.totals[k],"Reconciliation failed: "+k);
 validateWorkflow(d.workflow,records);
 const {original:o,injected_test:t}=d.quality;
 require(o.rules.length===o.summary.rules_total&&t.rules.length===t.summary.rules_total,"QA rule count mismatch");
 require(o.rules.reduce((s,r)=>s+r.issue_count,0)===o.summary.issues_total&&t.issues.length===0,"QA scope mismatch");
 for(const k of ["expected","detected","missed"])require(t.rules.reduce((s,r)=>s+r[k+"_count"],0)===t.summary[k+"_findings"],"Injected QA mismatch");
 return d;
}
export function filter(rows,f){return rows.filter(r=>r.submitted_at.slice(0,10)>=f.start&&r.submitted_at.slice(0,10)<=f.end&&(!f.payer||r.payer===f.payer)&&(!f.provider||r.provider_id===f.provider)&&(!f.encounter||r.encounter_type===f.encounter));}
export function group(rows,key){const map=new Map();for(const r of rows){const value=key==="month"?r.submitted_at.slice(0,7):r[key]??"(Unrecorded)";if(!map.has(value))map.set(value,[]);map.get(value).push(r);}return [...map].map(([label,records])=>({label,...summarize(records)}));}
export function discrete(values,p){if(!values.length)return null;return [...values].sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*p)-1)];}

export function completeQuarters(start,end){
 if(!start||!end||start>end)return [];
 const periods=[];
 for(let year=Number(start.slice(0,4));year<=Number(end.slice(0,4));year++){
  for(let quarter=1;quarter<=4;quarter++){
   const month=String(quarter*3-2).padStart(2,"0");
   const first=year+"-"+month+"-01";
   const last=new Date(Date.UTC(year,quarter*3,0)).toISOString().slice(0,10);
   if(first>=start&&last<=end)periods.push({id:year+"-Q"+quarter,label:"Q"+quarter+" "+year,start:first,end:last});
  }
 }
 return periods;
}

function denialCounts(rows){
 const counts=new Map();
 let denied=0;
 for(const row of rows){
  const key=row.encounter_type,group=counts.get(key)??{count:0,denied:0};
  group.count++;
  if(row.status==="denied"){group.denied++;denied++;}
  counts.set(key,group);
 }
 return {count:rows.length,denied,rate:rate(denied,rows.length),counts};
}

export function compareQuarterDenials(rows,baseline,comparison){
 const inQuarter=(row,quarter)=>{const date=row.submitted_at.slice(0,10);return date>=quarter.start&&date<=quarter.end;};
 const first=denialCounts(rows.filter(row=>inQuarter(row,baseline)));
 const second=denialCounts(rows.filter(row=>inQuarter(row,comparison)));
 if(!first.count||!second.count)return {first,second,groups:[]};

 const groups=[],zero={count:0,denied:0},totals={mix:0,within:0,unshared:0};
 const encounterTypes=[...new Set([...first.counts.keys(),...second.counts.keys()])].sort();
 for(const type of encounterTypes){
  const before=first.counts.get(type)??zero,after=second.counts.get(type)??zero;
  const firstRate=rate(before.denied,before.count),secondRate=rate(after.denied,after.count);
  const firstShare=before.count/first.count,secondShare=after.count/second.count;
  // Midpoint weights give a symmetric decomposition. A missing rate stays undefined.
  const shared=firstRate!==null&&secondRate!==null;
  const mix=shared?(secondShare-firstShare)*(firstRate+secondRate)/2:null;
  const within=shared?(secondRate-firstRate)*(firstShare+secondShare)/2:null;
  const unshared=shared?null:(secondShare*(secondRate??0))-(firstShare*(firstRate??0));
  totals.mix+=mix??0;
  totals.within+=within??0;
  totals.unshared+=unshared??0;
  groups.push({type,before,after,firstRate,secondRate,mix,within,unshared,small:Math.min(before.count,after.count)<30});
 }
 return {first,second,change:second.rate-first.rate,groups,...totals};
}

export function search(rows,q,status,sort){q=q.trim().toLowerCase();const f=sort==="billed"?"billed_amount":sort==="payment"?"payer_paid_amount":"submitted_at";return rows.filter(r=>(!status||r.status===status)&&(!q||["claim_id","payer","provider_id","denial_reason","status","encounter_type"].some(k=>String(r[k]??"").toLowerCase().includes(q)))).sort((a,b)=>(f==="submitted_at"?b[f].localeCompare(a[f]):cents(b[f])-cents(a[f]))||a.claim_id.localeCompare(b.claim_id));}
export function csv(rows){const fields=["claim_id","submitted_at","payer","provider_id","encounter_type","status",...AMOUNTS,"denial_reason","submission_to_payment_days"];const cell=v=>'"'+String(v??"").replaceAll('"','""')+'"';return [fields.map(cell).join(","),...rows.map(r=>fields.map(f=>cell(!AMOUNTS.includes(f)&&f!=="submission_to_payment_days"&&typeof r[f]==="string"&&/^\s*[=+@-]/.test(r[f])?"'"+r[f]:r[f])).join(","))].join("\r\n")+"\r\n";}
