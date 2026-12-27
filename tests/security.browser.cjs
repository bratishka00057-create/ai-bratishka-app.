const assert=require("node:assert/strict");
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
const { chromium }=require("playwright");
(async()=>{
 const root=path.resolve(__dirname,"../public");
 const csp=fs.readFileSync(path.join(root,"_headers"),"utf8").match(/Content-Security-Policy: (.*)/)[1];
 let calls=0;
 const server=http.createServer((req,res)=>{
  const p=new URL(req.url,"http://127.0.0.1").pathname;
  res.setHeader("Content-Security-Policy",csp);res.setHeader("X-Content-Type-Options","nosniff");
  if(p.startsWith("/api/")){calls++;res.writeHead(503,{"Content-Type":"application/json"});return res.end('{"error":"Preview"}');}
  const f=path.join(root,p==="/"?"/index.html":p);
  if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}
  res.setHeader("Content-Type",{".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",".jpg":"image/jpeg",".png":"image/png",".webp":"image/webp",".svg":"image/svg+xml"}[path.extname(f)]||"application/octet-stream");res.end(fs.readFileSync(f));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.route("https://telegram.org/**",r=>r.fulfill({contentType:"application/javascript",body:""}));
  await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({contentType:"text/css",body:""}));
  const violations=[],errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.exposeFunction("recordCsp",detail=>violations.push(detail));
  await page.addInitScript(()=>document.addEventListener("securitypolicyviolation",e=>window.recordCsp(e.violatedDirective+" "+e.blockedURI)));
  const base="http://127.0.0.1:"+server.address().port;
  await page.goto(base);
  await page.locator("nav button").filter({hasText:"Профиль"}).click();
  await page.getByText("Политика конфиденциальности",{exact:true}).waitFor();
  await page.locator("nav button").filter({hasText:"Галерея"}).click();
  await page.locator(".pg").waitFor({state:"visible"});
  await page.locator("nav button").filter({hasText:"История"}).click();
  await page.locator("nav button").filter({hasText:"Видео"}).click();
  await page.locator("nav button").filter({hasText:"Главная"}).click();
  await page.goto(base+"/docs.html#privacy");await page.waitForTimeout(100);
  assert.match(await page.locator("body").innerText(),/конфиденциальности/i);
  assert.deepEqual(errors,[]);assert.deepEqual(violations,[]);assert.equal(calls,0);
  console.log("OK: strict CSP, mobile navigation, gallery, history, video, profile, legal page; no generation calls");
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exitCode=1;});
