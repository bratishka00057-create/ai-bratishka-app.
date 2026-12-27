import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright");
test("390px mobile Chromium: opens, shows labeled demo, escapes text, resets, closes",async()=>{
  const html=await readFile(new URL("./public/index.html",import.meta.url),"utf8");
  const style=html.match(/<style>([\s\S]*?)<\/style>/)?.[1]||"";
  const entry=html.match(/<section class="home-services"><div class="gpt">[\s\S]*?<\/section>/)[0];
  const dialog=html.match(/<dialog id="ai-chat"[\s\S]*?<\/dialog>/)[0];
  const css=await readFile(new URL("./public/ai-chat.css",import.meta.url),"utf8");
  const js=await readFile(new URL("./public/ai-chat.js",import.meta.url),"utf8");
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    let requests=0,errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.route("https://chat.test/",r=>r.fulfill({contentType:"text/html",body:"<!doctype html><meta name='viewport' content='width=device-width, initial-scale=1'><style>"+style+css+"</style>"+entry+dialog+"<script>"+js+"</script>"}));
    await page.route("https://chat.test/api/chat",r=>{requests++;assert.equal(r.request().method(),"GET");return r.fulfill({contentType:"application/json",body:JSON.stringify({enabled:false,preview:true})});});
    await page.goto("https://chat.test/");
    await page.locator("#chat-entry").fill("<b>тест</b>");
    await page.locator("#chat-open").click();
    await page.locator("#chat-submit").waitFor({state:"visible"});
    await page.waitForFunction(()=>!document.getElementById("chat-submit").disabled);
    assert.match(await page.locator("#chat-mode").textContent(),/Демо/);
    await page.locator("#chat-submit").click();
    assert.equal(await page.locator("#chat-messages .chat-message").count(),2);
    assert.equal(await page.locator("#chat-messages b").count(),0);
    assert.match(await page.locator("#chat-messages").textContent(),/без нейросети/);
    const box=await page.locator("#ai-chat").boundingBox();assert.ok(box.width<=390&&box.height<=844);
    await page.screenshot({path:"/tmp/bratishka-chat-mobile.png"});
    await page.locator("#chat-reset").click();assert.equal(await page.locator("#chat-messages .chat-message").count(),0);
    await page.locator("#chat-close").click();assert.equal(await page.locator("#ai-chat").evaluate(el=>el.open),false);
    assert.equal(requests,1);assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
