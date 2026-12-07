import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const root=resolve(process.env.RCM_SITE||"build/rcm360-pages"),prefix="/RCM360-Healthcare-Analytics/";
const types={"index.html":"text/html","assets/app.mjs":"text/javascript","assets/metrics.mjs":"text/javascript","assets/styles.css":"text/css","data/snapshot.json":"application/json"};
test("Chromium renders all pages, filters and claim investigation",async()=>{
 const server=createServer(async(req,res)=>{try{const pathname=new URL(req.url,"http://localhost").pathname;if(pathname.endsWith("/favicon.ico")){res.writeHead(204).end();return;}if(!pathname.startsWith(prefix)){res.writeHead(404).end();return;}const file=pathname.slice(prefix.length)||"index.html";if(!Object.hasOwn(types,file)){res.writeHead(404).end();return;}res.writeHead(200,{"Content-Type":types[file]+"; charset=utf-8"}).end(await readFile(resolve(root,file)));}catch(err){if(!res.headersSent)res.writeHead(500);res.end(String(err));}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const url="http://127.0.0.1:"+server.address().port+prefix;let browser;
 try{browser=await chromium.launch({headless:true});for(const viewport of [{width:1360,height:900},{width:390,height:844}]){const p=await browser.newPage({viewport,acceptDownloads:true}),errors=[];p.on("pageerror",e=>errors.push(e.message));p.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
 try{await p.goto(url,{waitUntil:"networkidle"});try{await p.waitForSelector("#dashboard:not([hidden])",{timeout:12000});}catch(e){throw Error("Dashboard not visible: "+await p.locator("#loading").innerText()+"; "+errors.join("; "),{cause:e});}
 assert.match(await p.locator("#kpis").innerText(),/4,737/);assert.match(await p.locator("#kpis").innerText(),/18,033,949.84/);assert.match(await p.locator("#kpis").innerText(),/8.99%/);
 assert.equal(await p.locator("#kpis .kpi-icon svg[aria-hidden='true']").count(),6);
 assert.equal(await p.locator(".overview-bento > article").count(),5);
 const claimsCard=await p.locator('#kpis [data-metric="claims"]').boundingBox();
 const billedCard=await p.locator('#kpis [data-metric="billed"]').boundingBox();
 assert.ok(viewport.width>800?claimsCard.height>billedCard.height:claimsCard.width>billedCard.width,
  "The featured claims card should span rows on desktop and columns on phones");
 assert.equal(await p.locator("#claim-table tbody tr").count(),8);await p.locator("#next").click();assert.match(await p.locator("#page-count").innerText(),/9–16/);
 await p.locator("#claim-table button").first().click();assert.ok(await p.locator("#dialog").isVisible());await p.locator("#close").click();
 const download=p.waitForEvent("download");await p.locator("#csv").click();assert.equal((await download).suggestedFilename(),"rcm360-filtered-claims.csv");
 await p.locator("#status").selectOption("denied");assert.match(await p.locator("#page-count").innerText(),/of 426/);assert.match(await p.locator("#kpis").innerText(),/4,737/);
 const payer=await p.locator("#payer option").nth(1).getAttribute("value");await p.locator("#payer").selectOption(payer);assert.notEqual((await p.locator("#cohort").innerText()).split(" of ")[0],"4,737");await p.locator("#reset").click();
 await p.locator('[data-page="denials"]').click();
 await p.getByRole("heading",{name:"Quarterly denial change"}).waitFor();
 await p.getByRole("combobox",{name:"Baseline quarter"}).selectOption("2025-Q3");
 await p.getByRole("combobox",{name:"Comparison quarter"}).selectOption("2025-Q4");
 assert.ok(await p.getByText("49 denied / 501 claims").isVisible());
 assert.ok(await p.getByText("47 denied / 552 claims").isVisible());
 await p.locator('[data-page="revenue"]').click();
 await p.getByRole("heading",{name:"Encounter-to-billing workflow"}).waitFor();
 const workflow=p.getByRole("region",{name:"Admission-to-submission timing by encounter type"});
 assert.equal(await workflow.locator("tbody tr").count(),3);
 assert.match(await workflow.getByRole("row",{name:/Inpatient/}).innerText(),/31\.02%/);
 for(const key of ["denials","revenue","performance","quality","overview"]){await p.locator('[data-page="'+key+'"]').click();await p.waitForFunction(k=>document.querySelector('[data-page="'+k+'"]').getAttribute("aria-current")==="page",key);assert.ok((await p.locator("#report article").count())>0);if(key==="denials")assert.ok(await p.getByRole("heading",{name:"Monthly denial rate by payer"}).isVisible());if(key==="performance")assert.ok((await p.locator(".chart-point").count())>0);if(key==="quality"){assert.match(await p.locator("#report").innerText(),/32\/32/);assert.equal(await p.locator("#investigation").isVisible(),false);}}
 assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Page overflows viewport");
 }finally{await p.close();}}
 const p=await browser.newPage();try{await p.route("**/data/snapshot.json*",r=>r.fulfill({status:503,body:"Unavailable"}));await p.goto(url,{waitUntil:"networkidle"});await p.waitForSelector("#loading[role=alert]");assert.equal(await p.locator("#dashboard").isVisible(),false);}finally{await p.close();}
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
});
