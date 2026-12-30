import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base=process.env.E2E_BASE||'http://127.0.0.1:4173',origin=new URL(base).origin;
const donation='https://www.magyariskola.at/donate';
const routes=[["/","hu",true],["/impresszum.html","hu",true],["/adatvedelem.html","hu",true],["/de/","de",false],["/en/","en",false]];
const texts={"hu":"Támogassa az iskolát","de":"Unterstützen Sie die Schule","en":"Support the school"},notes={"hu":"Önkéntes, egyszeri támogatás felnőtteknek.","de":"Freiwillige einmalige Spende für Erwachsene.","en":"Voluntary, one-time donation for adults."};
const browser=await chromium.launch({headless:true,executablePath:process.env.E2E_CHROMIUM_PATH||undefined});
let count=0;
try{
 for(const width of [320,1440]){
  const context=await browser.newContext({viewport:{width,height:900}});
  await context.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin||u.protocol==='data:'?route.continue():route.abort()});
  for(const [path,lang,menu] of routes){
   const page=await context.newPage(),donationRequests=[];
   page.on('request',req=>{const u=new URL(req.url());if(u.origin==='https://www.magyariskola.at'&&u.pathname.startsWith('/donate'))donationRequests.push(req.url())});
   await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:30000});
   const launcher=page.locator('#bmi-language-widget'),link=page.locator('a.bmi-donation-link');
   if(menu){await launcher.waitFor({state:'visible'});assert.equal(await launcher.getAttribute('aria-expanded'),'false');await launcher.focus();await page.keyboard.press('Enter');await page.locator('#bmi-language-panel.open').waitFor({state:'visible'});}
   await link.waitFor({state:'visible'});
   assert.equal(await link.count(),1,`duplicate donation ${path}`);
   assert.equal(await link.getAttribute('href'),donation,`URL mismatch ${path}`);
   assert.equal((await link.innerText()).trim(),texts[lang],`locale mismatch ${path}`);
   assert.equal(await link.getAttribute('target'),null,`unexpected new window ${path}`);
   assert.equal(await link.getAttribute('ping'),null,`tracking ping ${path}`);
   assert.equal(await link.getAttribute('onclick'),null,`unexpected click-handler ${path}`);
   assert((await link.locator('xpath=..').innerText()).includes(notes[lang]),`voluntary adult one-time notice absent ${path}`);
   await link.scrollIntoViewIfNeeded();
   const box=await link.boundingBox();assert(box&&box.height>=44&&box.x>=-1&&box.x+box.width<=width+1,`donation link geometry ${width} ${path} ${JSON.stringify(box)}`);
   await link.focus();
   await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');
   assert(await link.evaluate(el=>document.activeElement===el),`keyboard target unreachable ${path}`);
   if(menu){await page.keyboard.press('Escape');assert.equal(await launcher.getAttribute('aria-expanded'),'false',`Escape did not close ${path}`);assert(await launcher.evaluate(el=>document.activeElement===el),`focus not restored ${path}`)}
   assert.equal(donationRequests.length,0,`premature donation request ${path}`);assert.equal(await page.locator('iframe[src*="/donate"],script[src*="/donate"],link[href*="/donate"]').count(),0,`embedded donation ${path}`);
   await page.close();count++;
  }
  await context.close();
 }
}finally{await browser.close()}
console.log(`PASS: ${count} localized explicit donation links, 320px and desktop, keyboard access, no automatic donation requests.`);
