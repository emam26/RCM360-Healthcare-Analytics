import {AMOUNTS,STATUSES,rate,cents,summarize,validate,filter,group,discrete,search,csv,completeQuarters,compareQuarterDenials} from "./metrics.mjs?v=__REV__";
const $=id=>document.getElementById(id),n=x=>x.toLocaleString("en-US"),money=x=>(x/100).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}),pct=x=>x===null?"—":(x*100).toFixed(2)+"%",days=x=>x===null?"—":x.toFixed(1)+" d",label=x=>String(x??"—").replaceAll("_"," ").replace(/^./,c=>c.toUpperCase());
const pages={overview:["Executive overview","Monitor claim volume, submitted charges, payer payments and observed denials."],denials:["Claims & denials","Explore denial reasons, financial exposure and monthly submission cohorts."],revenue:["Revenue & payments","Compare source-reported financial amounts and paid-claim timing."],performance:["Payer & provider","Investigate operational patterns across payer and provider cohorts."],quality:["Data quality & QA","Review original-source validation and separate injected-defect test evidence."]};
let data,rows=[],matches=[],page="overview",index=0,bounds,quarterChoice;
const PAGE=8;
function el(tag,cls,text){const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=String(text);return x;}
function add(x,...children){x.append(...children);return x;}
function note(text){return el("p","note",text);}
function panel(title,caption){const p=add(el("article","panel"),el("h2",null,title));if(caption)p.append(note(caption));return p;}
function grid(...items){return add(el("div","grid"),...items);}
const KPI_ICON_PATHS={
 claims:"M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 5h6m-6 4h6m-6 4h4",
 billed:"M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6m-6 4h3",
 payments:"M4 7h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm-1 4h18m-13 4h3",
 denied:"M12 3 2.6 20h18.8L12 3Zm0 6v4m0 3h.01",
 rate:"M19 5 5 19M9 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm10 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
 quality:"M12 3 5 6v5c0 4.5 2.8 7.8 7 10 4.2-2.2 7-5.5 7-10V6l-7-3Zm-3 9 2 2 4-4",
};
function kpi(title,value,foot,tone="",metric=""){
 const heading=add(el("div","kpi-heading"),el("div","kpi-label",title));
 const card=add(el("div","kpi"),heading,el("div","kpi-value "+tone,value),el("div","kpi-note",foot));
 if(metric){
  card.dataset.metric=metric;
  const icon=svg("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":1.75,
   "stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true",focusable:"false"});
  icon.append(svg("path",{d:KPI_ICON_PATHS[metric]}));
  heading.append(add(el("span","kpi-icon "+tone),icon));
 }
 return card;
}
function finding(title,body){return add(el("div","finding"),el("strong",null,title),el("p",null,body));}
function bar(title,value,max,display,caption="",tone=""){const fill=el("span","fill "+tone);fill.style.width=(max>0?Math.max(0,Math.min(100,value/max*100)):0)+"%";const track=add(el("div","track"),fill);track.setAttribute("aria-hidden","true");const r=add(el("div","bar-row"),add(el("div","bar-label"),el("span",null,title),el("strong",null,display)),track);if(caption)r.append(el("div","small",caption));return r;}
function table(headers,records,numeric=[]){const t=el("table"),head=el("thead"),hr=el("tr");headers.forEach((h,i)=>{const th=el("th",numeric.includes(i)?"num":null,h);th.scope="col";hr.append(th);});head.append(hr);t.append(head);const body=el("tbody");for(const record of records){const tr=el("tr");record.forEach((v,i)=>{const td=el(i===0?"th":"td",numeric.includes(i)?"num":null);if(i===0)td.scope="row";if(v instanceof Node)td.append(v);else td.textContent=String(v??"—");tr.append(td);});body.append(tr);}t.append(body);return add(el("div","scroll"),t);}
function details(title,content){return add(el("details"),el("summary",null,title),content);}
function svg(tag,attrs={},text){const x=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));if(text!==undefined)x.textContent=String(text);return x;}
function chart(title,w=720,h=300){return add(svg("svg",{viewBox:"0 0 "+w+" "+h,role:"img",class:"chart","aria-label":title}),svg("title",{},title));}
function statusChart(r){const m=summarize(r),p=panel("Claim status distribution","Observed status in the selected cohort.");for(const s of STATUSES)p.append(bar(label(s),m[s],m.count,n(m[s]),pct(rate(m[s],m.count)),s==="denied"?"risk":""));return p;}
function months(){let [y,m]=$("start").value.slice(0,7).split("-").map(Number),out=[];for(let i=0;i<240;i++){const k=String(y).padStart(4,"0")+"-"+String(m).padStart(2,"0");if(k>$("end").value.slice(0,7))break;out.push(k);if(++m===13){m=1;y++;}}return out;}
function trend(r,mode){
 const financial=mode==="amount",denials=mode==="denial",title=financial?"Billing & payment trends":denials?"Monthly observed denial rate":"Monthly claim volume";
 const p=panel(title,denials?"Submission cohorts; no observation cutoff or maturity window is supplied.":"Grouped by claim submission month.");
 if(!r.length)return add(p,note("No matching claims."));
 const ms=months(),g=new Map(group(r,"month").map(x=>[x.label,x])),v=ms.map(k=>g.get(k)||summarize([]));
 const series=financial?[["Billed","#7867af",v.map(m=>m.billed_amount/100)],["Payer payments","#5142a6",v.map(m=>m.payer_paid_amount/100)]]:[[denials?"Denial rate":"Claims",denials?"#a83c56":"#5142a6",v.map(m=>denials?m.denialRate:m.count)]];
 const w=720,h=300,l=92,t=20,b=48,rr=38,max=Math.max(denials?.1:1,...series.flatMap(s=>s[2].filter(x=>x!==null)))*1.08,x=i=>l+(ms.length===1?.5:i/(ms.length-1))*(w-l-rr),y=a=>h-b-a/max*(h-t-b),c=chart(title,w,h);
 for(let i=0;i<=4;i++){const a=max*i/4,py=y(a);c.append(svg("line",{x1:l,y1:py,x2:w-rr,y2:py,class:"chart-grid"}),svg("text",{x:l-8,y:py+4,"text-anchor":"end",class:"chart-text"},denials?(a*100).toFixed(1)+"%":n(Math.round(a))));}
 c.append(svg("path",{d:"M"+l+" "+t+" V"+(h-b)+" H"+(w-rr),fill:"none",class:"chart-axis"}));
 ms.forEach((m,i)=>{if(i%Math.max(1,Math.ceil(ms.length/6))===0||i===ms.length-1)c.append(svg("text",{x:x(i),y:h-b+20,"text-anchor":"middle",class:"chart-text"},m));});
 const legend=el("div","chart-legend");
 for(const [name,color,values] of series){
  const dashed=name==="Billed";
  let path="",open=false;
  values.forEach((a,i)=>{if(a===null){open=false;return;}path+=(open?" L":" M")+x(i)+" "+y(a);open=true;});
  c.append(svg("path",{d:path,fill:"none",stroke:color,"stroke-width":2.5,"stroke-dasharray":dashed?"6 4":"none"}));
  values.forEach((a,i)=>{if(a===null)return;const point=svg("circle",{cx:x(i),cy:y(a),r:4,fill:color});point.append(svg("title",{},ms[i]+" · "+name+": "+(denials?pct(a):financial?money(Math.round(a*100)):n(a))));c.append(point);});
  const sample=el("i",dashed?"legend-line dashed":"legend-line");
  sample.style.setProperty("--series-color",color);
  sample.setAttribute("aria-hidden","true");
  legend.append(add(el("span"),sample,name));
 }
 p.append(c,legend);
 return add(p,details("View monthly values",table(["Month","Claims","Denied","Rate","Billed","Payer payment"],ms.map((m,i)=>[m,n(v[i].count),n(v[i].denied),pct(v[i].denialRate),money(v[i].billed_amount),money(v[i].payer_paid_amount)]),[1,2,3,4,5])));
}
function ranked(r,key,title,metric,tone="",limit=10,caption=""){const p=panel(title,caption),g=group(r,key).sort((a,b)=>b[metric]-a[metric]||a.label.localeCompare(b.label)).slice(0,limit);if(!g.length)return add(p,note("No matching records."));const max=g[0][metric];for(const v of g)p.append(bar(label(v.label),v[metric],max,metric==="count"?n(v[metric]):money(v[metric]),n(v.count)+" claims",tone));return p;}
function reasons(r,exposure=false){const p=panel(exposure?"Denied billed amount by reason":"Recorded denial reasons",exposure?"Gross billed exposure in source units; not confirmed loss or recoverable revenue.":"Recorded reason labels on denied claims.");const g=group(r.filter(x=>x.status==="denied"),"denial_reason").sort((a,b)=>(exposure?b.billed_amount-a.billed_amount:b.count-a.count)||a.label.localeCompare(b.label));if(!g.length)return add(p,note("No matching denied claims."));const metric=exposure?"billed_amount":"count",total=g.reduce((a,x)=>a+x.count,0);for(const x of g)p.append(bar(label(x.label),x[metric],g[0][metric],exposure?money(x[metric]):n(x[metric]),n(x.count)+" denied · "+pct(rate(x.count,total))+" of denied","risk"));if(!exposure){let sum=0;p.append(details("Cumulative denial concentration",table(["Reason","Denied","Cumulative share"],g.map(x=>{sum+=x.count;return [label(x.label),n(x.count),pct(rate(sum,total))];}),[1,2])));}return p;}
function compare(r,key,title){const p=panel(title,"Groups under 30 claims are flagged. Click a group to filter the report."),g=group(r,key).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));if(!g.length)return add(p,note("No matching claims."));return add(p,table(["Group","Claims","Denied","Observed rate","Billed","Payer payment","Caution"],g.map(x=>{const btn=el("button","table-link",x.label);btn.type="button";btn.addEventListener("click",()=>{$(key==="payer"?"payer":"provider").value=x.label;refresh();});return [btn,n(x.count),n(x.denied),pct(x.denialRate),money(x.billed_amount),money(x.payer_paid_amount),x.count<30?"Small sample":"—"];}),[1,2,3,4,5]));}
function scatter(r){const p=panel("Provider volume versus denial rate","One point per provider. Hollow markers indicate fewer than 30 claims; the dashed line is the overall filtered rate."),g=group(r,"provider_id"),benchmark=summarize(r).denialRate;if(!g.length)return add(p,note("No provider cohorts."));const w=720,h=340,l=62,t=24,b=58,rr=22,maxX=Math.max(10,Math.ceil(Math.max(...g.map(x=>x.count))/10)*10),maxY=Math.max(.1,Math.ceil(Math.max(benchmark,...g.map(x=>x.denialRate))*10)/10),x=v=>l+v/maxX*(w-l-rr),y=v=>h-b-v/maxY*(h-t-b),c=chart("Provider volume and observed denial rate",w,h);for(let i=0;i<=5;i++){const vx=maxX*i/5,vy=maxY*i/5;c.append(svg("line",{x1:x(vx),y1:t,x2:x(vx),y2:h-b,class:"chart-grid"}),svg("line",{x1:l,y1:y(vy),x2:w-rr,y2:y(vy),class:"chart-grid"}),svg("text",{x:x(vx),y:h-b+18,"text-anchor":"middle",class:"chart-text"},n(Math.round(vx))),svg("text",{x:l-8,y:y(vy)+4,"text-anchor":"end",class:"chart-text"},(vy*100).toFixed(0)+"%"));}c.append(svg("path",{d:"M"+l+" "+t+" V"+(h-b)+" H"+(w-rr),fill:"none",class:"chart-axis"}),svg("line",{x1:l,y1:y(benchmark),x2:w-rr,y2:y(benchmark),class:"benchmark"}),svg("text",{x:l+7,y:Math.max(15,y(benchmark)-7),class:"chart-text"},"Overall "+pct(benchmark)),svg("text",{x:(l+w-rr)/2,y:h-8,"text-anchor":"middle",class:"chart-label"},"Claim count"),svg("text",{x:13,y:h/2,transform:"rotate(-90 13 "+h/2+")","text-anchor":"middle",class:"chart-label"},"Observed denial rate"));for(const v of g){const desc=v.label+": "+n(v.denied)+" / "+n(v.count)+" denied · "+pct(v.denialRate),point=svg("circle",{cx:x(v.count),cy:y(v.denialRate),r:5.5,fill:v.count<30?"white":"#5145b8",stroke:"#5145b8","stroke-width":1.5,class:"chart-point",tabindex:0,"aria-label":desc});point.append(svg("title",{},desc));c.append(point);}return add(p,c,note("Use volume and rate together when prioritizing investigation."));}
function heat(r,key,title){const p=panel(title,"Asterisk: fewer than 30 claims. Empty cells have no claims. Denied / total counts appear below each rate.");if(!r.length)return add(p,note("No matching cohorts."));const payers=[...new Set(r.map(x=>x.payer))].sort(),cols=key==="month"?months():[...new Set(r.map(x=>x.encounter_type))].sort(),map=new Map();for(const row of r){const k=JSON.stringify([row.payer,key==="month"?row.submitted_at.slice(0,7):row.encounter_type]);if(!map.has(k))map.set(k,{count:0,denied:0});const v=map.get(k);v.count++;if(row.status==="denied")v.denied++;}const t=el("table","heat"),head=el("thead"),hr=el("tr");for(const a of ["Payer",...cols]){const th=el("th",null,label(a));th.scope="col";hr.append(th);}head.append(hr);t.append(head);const body=el("tbody");for(const payer of payers){const tr=el("tr"),th=el("th",null,payer);th.scope="row";tr.append(th);for(const col of cols){const v=map.get(JSON.stringify([payer,col])),a=v?rate(v.denied,v.count):null,cl=a===null?"none":a>=.2?"very":a>=.1?"high":a>=.05?"mid":"low";tr.append(add(el("td"),add(el("div","heat-cell heat-"+cl),el("strong",null,v?pct(a)+(v.count<30?"*":""):"—"),el("span",null,v?n(v.denied)+"/"+n(v.count):"No claims"))));}body.append(tr);}t.append(body);return add(p,add(el("div","scroll"),t),note("Shade thresholds: below 5%, 5–<10%, 10–<20%, 20% or more."));}
function timing(r){const p=panel("Submission-to-payment timing","Paid claims only; discrete observed P50 and P90 follow PostgreSQL percentile_disc."),g=group(r,"payer").filter(x=>x.paidDays.length).sort((a,b)=>a.label.localeCompare(b.label));if(!g.length)return add(p,note("No recorded paid-claim durations."));const max=Math.max(1,...g.map(x=>discrete(x.paidDays,.9)));for(const x of g)p.append(bar(x.label,discrete(x.paidDays,.9),max,days(discrete(x.paidDays,.9)),"P50 "+days(discrete(x.paidDays,.5))+" · "+n(x.paidDays.length)+" paid claims"+(x.paidDays.length<30?" · small sample":"")));return p;}
function reconcile(r){const p=panel("Financial reconciliation by claim status","Amounts are separate source fields; assigned responsibility is not received patient cash. No currency field is supplied."),g=STATUSES.map(s=>({label:label(s),...summarize(r.filter(x=>x.status===s))}));g.push({label:"Total",...summarize(r)});return add(p,table(["Status","Claims","Billed","Allowed","Payer payments","Assigned responsibility"],g.map(x=>[x.label,n(x.count),...AMOUNTS.map(f=>money(x[f]))]),[1,2,3,4,5]));}
function watch(r){const p=panel("Operational watchlist","Priorities from the selected cohort."),m=summarize(r),g=group(r.filter(x=>x.status==="denied"),"denial_reason").sort((a,b)=>b.count-a.count);p.append(finding("Denial exposure",n(m.denied)+" denied claims · "+money(m.denied_billed)+" gross billed amount."));if(g.length)p.append(finding("Largest recorded denial reason",label(g[0].label)+" · "+n(g[0].count)+" denied claims."));return add(p,finding("Pending status",n(m.pending)+" pending claims. Aging is unavailable."));}
function qa(){const o=data.quality.original,t=data.quality.injected_test,p=panel("Original-source validation","Source-wide validation is independent of report filters."),q=panel("Injected-defect detection","Separate intentionally introduced test cases."),e=panel("Linked claim exceptions","Original-source findings linked to selected claims only.");
 p.append(add(el("div","kpis"),kpi("Source rows",n(o.summary.source_rows),"Seven source tables"),kpi("Checks passed",n(o.summary.rules_passed)+"/"+n(o.summary.rules_total),"Original checks","good"),kpi("Findings",n(o.summary.issues_total),"Original rule findings")),table(["Rule","Table","Tested rows","Findings","Pass rate"],o.rules.map(x=>[x.rule_id,x.source_table,n(x.tested_rows),n(x.issue_count),pct(x.pass_rate===null?null:Number(x.pass_rate))]),[2,3,4]));
 q.append(add(el("div","kpis"),kpi("Expected defects",n(t.summary.expected_findings),"Injected cases"),kpi("Detected",n(t.summary.detected_findings),"Detected test defects","good"),kpi("Missed",n(t.summary.missed_findings),"Missed test defects")),table(["Rule","Expected","Detected","Missed","Result"],t.rules.map(x=>[x.rule_id,n(x.expected_count),n(x.detected_count),n(x.missed_count),label(x.result)]),[1,2,3]));
 const ids=new Set(rows.map(x=>x.claim_id)),issues=o.issues.filter(x=>ids.has(x.record_ref));e.append(issues.length?table(["Rule","Claim","Severity","Action"],issues.map(x=>[x.rule_id,x.record_ref,x.severity,x.recommended_action])):note("No original-source claim exceptions match the selected cohort."));return [p,e,q];}
function render(){
 const m=summarize(rows),ids=new Set(rows.map(x=>x.claim_id));
 const linked=new Set(data.quality.original.issues.filter(x=>ids.has(x.record_ref)).map(x=>x.record_ref));
 $("kpis").replaceChildren(
  kpi("Total claims",n(m.count),"Unique claims in the selected cohort","","claims"),
  kpi("Billed amount",money(m.billed_amount),"Source units","","billed"),
  kpi("Payer payments",money(m.payer_paid_amount),"Source-reported amount","","payments"),
  kpi("Denied claims",n(m.denied),"Observed status","risk","denied"),
  kpi("Observed denial rate",pct(m.denialRate),n(m.denied)+" / "+n(m.count)+" claims","risk","rate"),
  kpi("Claims with QA findings",n(linked.size),"Linked original findings",linked.size?"risk":"good","quality"),
 );
 renderReport();
}
function overviewBento(){
 const panels=[
  ["billing",trend(rows,"amount")],
  ["reasons",reasons(rows)],
  ["status",statusChart(rows)],
  ["watch",watch(rows)],
  ["volume",trend(rows,"volume")],
 ];
 const layout=el("div","overview-bento");
 for(const [slot,card] of panels){
  card.classList.add("bento-"+slot);
  layout.append(card);
 }
 return layout;
}

function signedPoints(rateChange){
 if(rateChange===null)return "—";
 const points=rateChange*100;
 return (Math.abs(points)<0.005?"0.00":(points>0?"+":"")+points.toFixed(2))+" pp";
}

function comparisonResult(baseline,comparison){
 if(baseline.start>=comparison.start)return note("Choose a comparison quarter after the baseline.");
 const result=compareQuarterDenials(rows,baseline,comparison);
 const {first,second,change,groups}=result;
 const summary=add(el("div","kpis"),
  kpi(baseline.label,pct(first.rate),n(first.denied)+" denied / "+n(first.count)+" claims"),
  kpi(comparison.label,pct(second.rate),n(second.denied)+" denied / "+n(second.count)+" claims"),
  kpi("Observed change",change===undefined?"—":signedPoints(change),"Comparison minus baseline"),
 );
 const content=add(el("div"),summary);
 if(change===undefined)return add(content,note("The selected filters return no claims in at least one quarter. A change cannot be calculated."));
 const drivers=[
  ["Encounter mix",signedPoints(result.mix),"Changes in the share of claims in each encounter type."],
  ["Within encounter types",signedPoints(result.within),"Changes in denial rates within the same encounter types."],
 ];
 if(groups.some(group=>group.unshared!==null)){
  drivers.push(["Types present in one quarter",signedPoints(result.unshared),"Denials from groups with no claims in the other quarter."]);
 }
 const counts=(count,r)=>n(count.denied)+" / "+n(count.count)+" · "+pct(r);
 const columns=["Encounter type",baseline.label,comparison.label,"Mix effect","Within-type effect",...(drivers.length===3?["One-quarter effect"]:[]),"Caution"];
 const detail=table(columns,groups.map(group=>[
  label(group.type),counts(group.before,group.firstRate),counts(group.after,group.secondRate),
  signedPoints(group.mix),signedPoints(group.within),...(drivers.length===3?[signedPoints(group.unshared)]:[]),
  group.small?"Fewer than 30 claims in at least one quarter":"—",
 ]),drivers.length===3?[1,2,3,4,5]:[1,2,3,4]);
 detail.tabIndex=0;
 detail.setAttribute("role","region");
 detail.setAttribute("aria-label","Denial change by encounter type");
 const contributions=table(["Contributor","Change","What it measures"],drivers,[1]);
 contributions.classList.add("quarter-contributions");
 return add(content,
  contributions,
  details("View denied counts and contributions by encounter type",detail),
  note("Rates use all claims in each cohort. Components add to the observed change before rounding. The source has no follow-up cutoff, so the change is descriptive."),
 );
}

function quarterComparison(){
 const p=panel("Quarterly denial change","Compare two full submission quarters. The report date range limits the quarter choices; payer, provider, and encounter filters apply.");
 const start=$("start").value,end=$("end").value;
 const periods=start&&end?completeQuarters(start>bounds[0]?start:bounds[0],end<bounds[1]?end:bounds[1]):[];
 if(periods.length<2)return add(p,note("Select a report date range containing at least two full quarters."));
 const lookup=new Map(periods.map(period=>[period.id,period]));
 if(!quarterChoice||quarterChoice.some(id=>!lookup.has(id)))quarterChoice=periods.slice(-2).map(period=>period.id);
 const controls=el("div","quarter-controls"),result=el("div");
 const show=()=>result.replaceChildren(comparisonResult(...quarterChoice.map(id=>lookup.get(id))));
 ["Baseline quarter","Comparison quarter"].forEach((name,index)=>{
  const select=el("select");
  for(const period of periods){
   const option=el("option",null,period.label);
   option.value=period.id;
   select.append(option);
  }
  select.value=quarterChoice[index];
  select.addEventListener("change",()=>{quarterChoice[index]=select.value;show();});
  controls.append(add(el("label",null,name),select));
 });
 result.setAttribute("aria-live","polite");
 show();
 return add(p,controls,result);
}

function billingWorkflow(){
 const p=panel("Encounter-to-billing workflow","Uses all claims in the validated source. Report filters do not change these aggregates.");
 const hours=seconds=>(seconds/3600).toLocaleString("en-US",{maximumFractionDigits:1,minimumFractionDigits:1});
 const summary=data.workflow.map(group=>[
  label(group.encounter_type),n(group.claim_count),hours(group.p50_seconds),hours(group.p90_seconds),
  n(group.submitted_before_discharge),pct(rate(group.submitted_before_discharge,group.claim_count)),
 ]);
 const grid=table(["Encounter type","Linked claims","Median hours","P90 hours","Submitted before discharge","Share before discharge"],summary,[1,2,3,4,5]);
 grid.tabIndex=0;
 grid.setAttribute("role","region");
 grid.setAttribute("aria-label","Admission-to-submission timing by encounter type");
 return add(p,
  note("Hours run from encounter admission to claim submission and include time spent in the encounter."),
  grid,
  note("Percentiles use observed durations. The before-discharge share is submissions strictly before discharge divided by linked claims in each encounter type. These are timing observations without a service target."),
 );
}

function renderReport(){
 $("title").textContent=pages[page][0];$("description").textContent=pages[page][1];document.title="RCM360 | "+pages[page][0];
 for(const a of document.querySelectorAll("[data-page]")){if(a.dataset.page===page)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");}
 $("overview-banner").hidden=page!=="overview";
 $("kpis").classList.toggle("kpis-bento",page==="overview");
 $("investigation").hidden=page==="quality";
 $("csv").hidden=$("investigation").hidden;
 let content;
 if(page==="overview")content=[overviewBento()];
 else if(page==="denials")content=[quarterComparison(),grid(trend(rows,"denial"),reasons(rows)),grid(reasons(rows,true),ranked(rows.filter(x=>x.status==="denied"),"payer","Denied billed amount by payer","billed_amount","risk")),heat(rows,"month","Monthly denial rate by payer")];
 else if(page==="revenue")content=[grid(trend(rows,"amount"),ranked(rows,"payer","Assigned patient responsibility by payer","patient_responsibility","",10,"Assigned amount, not patient cash received.")),timing(rows),billingWorkflow(),reconcile(rows),note("The synthetic source includes payer-payment amounts under self_pay. No observation cutoff, currency, adjustment ledger or patient-payment transactions are available.")];
 else if(page==="performance")content=[grid(ranked(rows,"payer","Payer payments by payer","payer_paid_amount"),ranked(rows,"provider_id","Provider claim volume (top 10)","count")),scatter(rows),heat(rows,"encounter","Denial rate by payer and encounter type"),compare(rows,"payer","Payer performance summary"),compare(rows,"provider_id","Provider performance summary")];
 else content=qa();$("report").replaceChildren(...content);}
function refresh(){const f={start:$("start").value,end:$("end").value,payer:$("payer").value,provider:$("provider").value,encounter:$("encounter").value};const valid=f.start&&f.end&&f.start<=f.end;rows=valid?filter(data.records,f):[];index=0;$("cohort").textContent=valid?n(rows.length)+" of "+n(data.records.length)+" claims match the report filters.":"Choose a valid date range.";render();renderClaims();}
function renderClaims(){matches=search(rows,$("search").value,$("status").value,$("sort").value);const count=Math.ceil(matches.length/PAGE);index=Math.max(0,Math.min(index,count-1));const start=index*PAGE;const values=matches.slice(start,start+PAGE).map(r=>{const btn=el("button","table-link",r.claim_id);btn.type="button";btn.addEventListener("click",()=>openClaim(r));return [btn,r.submitted_at.slice(0,10),r.payer,r.provider_id,el("span","status "+r.status,label(r.status)),money(cents(r.billed_amount)),money(cents(r.payer_paid_amount))];});$("claim-table").replaceChildren(values.length?table(["Claim ID","Submitted","Payer","Provider","Status","Billed","Payer payment"],values,[5,6]):note("No claims match these filters."));$("prev").disabled=index===0;$("next").disabled=index+1>=count;$("csv").disabled=matches.length===0;$("page-count").textContent=matches.length?n(start+1)+"–"+n(Math.min(start+PAGE,matches.length))+" of "+n(matches.length):"0 claims";}
function openClaim(r){$("claim-title").textContent=r.claim_id;const p=el("div","details-grid");for(const f of ["submitted_at","payer","provider_id","encounter_type","status",...AMOUNTS,"denial_reason","paid_at","denied_at","submission_to_payment_days"]){let v=r[f];if(AMOUNTS.includes(f))v=money(cents(v));if(f==="submission_to_payment_days"&&v!==null)v=days(Number(v));p.append(add(el("div"),el("div","small",label(f)),el("strong",null,v??"—")));}$("claim-detail").replaceChildren(p);$("dialog").showModal();}
function exportCsv(){const u=URL.createObjectURL(new Blob([csv(matches)],{type:"text/csv;charset=utf-8"})),a=el("a");a.href=u;a.download="rcm360-filtered-claims.csv";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);}
function choose(){const k=location.hash.slice(1);page=Object.hasOwn(pages,k)?k:"overview";if(data){renderReport();window.scrollTo({top:0,behavior:"auto"});}}
function reset(){quarterChoice=null;$("start").value=bounds[0];$("end").value=bounds[1];for(const id of ["payer","provider","encounter","search","status"])$(id).value="";$("sort").value="newest";refresh();}
function error(message,err){console.error(message,err);$("loading").textContent=message;$("loading").className="error";$("loading").setAttribute("role","alert");$("loading").hidden=false;}
async function start(){try{const response=await fetch(new URL("../data/snapshot.json?v=__REV__",import.meta.url),{cache:"no-cache"});if(!response.ok)throw Error("HTTP "+response.status);data=validate(await response.json());}catch(err){error("Validated claim data could not be loaded. Refresh or consult the source repository.",err);return;}
 try{const dates=data.records.map(x=>x.submitted_at.slice(0,10)).sort();bounds=[dates[0],dates.at(-1)];for(const id of ["start","end"]){$(id).min=bounds[0];$(id).max=bounds[1];}
 for(const [id,field] of [["payer","payer"],["provider","provider_id"],["encounter","encounter_type"]])for(const value of [...new Set(data.records.map(x=>x[field]))].sort()){const option=el("option",null,value);option.value=value;$(id).append(option);}
 $("filters").addEventListener("submit",e=>e.preventDefault());for(const id of ["start","end","payer","provider","encounter"])$(id).addEventListener("change",refresh);for(const id of ["search","status","sort"])$(id).addEventListener(id==="search"?"input":"change",()=>{index=0;renderClaims();});$("reset").addEventListener("click",reset);$("prev").addEventListener("click",()=>{index--;renderClaims();});$("next").addEventListener("click",()=>{index++;renderClaims();});$("csv").addEventListener("click",exportCsv);$("close").addEventListener("click",()=>$("dialog").close());window.addEventListener("hashchange",choose);
 const k=location.hash.slice(1);page=Object.hasOwn(pages,k)?k:"overview";reset();$("dashboard").hidden=false;$("loading").hidden=true;
 }catch(err){error("Data was validated, but the dashboard could not be displayed. Refresh the page.",err);}}
start();
