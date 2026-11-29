export const AMOUNTS=["billed_amount","allowed_amount","payer_paid_amount","patient_responsibility"], STATUSES=["paid","denied","pending"];
const require=(ok,msg)=>{if(!ok)throw Error(msg);};
export const rate=(n,d)=>d>0?n/d:null;
export function cents(v){require(typeof v==="string"&&/^-?\d+(\.\d{1,2})?$/.test(v),"Invalid source amount");const a=v.replace(/^-/,"").split("."),n=Number(a[0])*100+Number((a[1]||"").padEnd(2,"0"));require(Number.isSafeInteger(n),"Amount overflow");return v.startsWith("-")?-n:n;}
export function summarize(rows){
 const m={count:rows.length,paid:0,denied:0,pending:0,denied_billed:0,paidDays:[]};for(const f of AMOUNTS)m[f]=0;
 for(const r of rows){m[r.status]++;for(const f of AMOUNTS){m[f]+=cents(r[f]);require(Number.isSafeInteger(m[f]),"Amount sum overflow");}if(r.status==="denied")m.denied_billed+=cents(r.billed_amount);if(r.status==="paid")m.paidDays.push(Number(r.submission_to_payment_days));}
 m.denialRate=rate(m.denied,m.count);return m;
}
export function validate(d){
 require(d.schema_version===1&&d.metadata.reconciled_with_postgres===true,"Unvalidated snapshot");
 const records=d.records,fields=["claim_id","submitted_at","payer","encounter_type","provider_id","status",...AMOUNTS,"allowed_ratio","paid_at","denied_at","denial_reason","submission_to_payment_days"].sort().join("|");
 require(Array.isArray(records)&&records.length>0&&records.length===d.metadata.record_count,"Claim count mismatch");
 const ids=new Set();for(const r of records){require(Object.keys(r).sort().join("|")===fields,"Unexpected public fields");require(STATUSES.includes(r.status)&&typeof r.claim_id==="string"&&!ids.has(r.claim_id)&&/^\d{4}-\d{2}-\d{2}T/.test(r.submitted_at),"Invalid claim");ids.add(r.claim_id);for(const f of AMOUNTS)cents(r[f]);require(r.status==="paid"?typeof r.submission_to_payment_days==="string"&&Number.isFinite(Number(r.submission_to_payment_days))&&Number(r.submission_to_payment_days)>=0:r.submission_to_payment_days===null,"Invalid paid duration");}
 const m=summarize(records);for(const k of ["count",...STATUSES,...AMOUNTS,"denied_billed"])require(m[k]===d.totals[k],"Reconciliation failed: "+k);
 const {original:o,injected_test:t}=d.quality;
 require(o.rules.length===o.summary.rules_total&&t.rules.length===t.summary.rules_total,"QA rule count mismatch");
 require(o.rules.reduce((s,r)=>s+r.issue_count,0)===o.summary.issues_total&&t.issues.length===0,"QA scope mismatch");
 for(const k of ["expected","detected","missed"])require(t.rules.reduce((s,r)=>s+r[k+"_count"],0)===t.summary[k+"_findings"],"Injected QA mismatch");
 return d;
}
export function filter(rows,f){return rows.filter(r=>r.submitted_at.slice(0,10)>=f.start&&r.submitted_at.slice(0,10)<=f.end&&(!f.payer||r.payer===f.payer)&&(!f.provider||r.provider_id===f.provider)&&(!f.encounter||r.encounter_type===f.encounter));}
export function group(rows,key){const map=new Map();for(const r of rows){const value=key==="month"?r.submitted_at.slice(0,7):r[key]??"(Unrecorded)";if(!map.has(value))map.set(value,[]);map.get(value).push(r);}return [...map].map(([label,records])=>({label,...summarize(records)}));}
export function discrete(values,p){if(!values.length)return null;return [...values].sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*p)-1)];}
export function search(rows,q,status,sort){q=q.trim().toLowerCase();const f=sort==="billed"?"billed_amount":sort==="payment"?"payer_paid_amount":"submitted_at";return rows.filter(r=>(!status||r.status===status)&&(!q||["claim_id","payer","provider_id","denial_reason","status","encounter_type"].some(k=>String(r[k]??"").toLowerCase().includes(q)))).sort((a,b)=>(f==="submitted_at"?b[f].localeCompare(a[f]):cents(b[f])-cents(a[f]))||a.claim_id.localeCompare(b.claim_id));}
export function csv(rows){const fields=["claim_id","submitted_at","payer","provider_id","encounter_type","status",...AMOUNTS,"denial_reason","submission_to_payment_days"];const cell=v=>'"'+String(v??"").replaceAll('"','""')+'"';return [fields.map(cell).join(","),...rows.map(r=>fields.map(f=>cell(!AMOUNTS.includes(f)&&f!=="submission_to_payment_days"&&typeof r[f]==="string"&&/^\s*[=+@-]/.test(r[f])?"'"+r[f]:r[f])).join(","))].join("\r\n")+"\r\n";}
