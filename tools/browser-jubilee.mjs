import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base=process.env.E2E_BASE || 'http://127.0.0.1:4173';
const origin=new URL(base).origin;
const teacher=process.env.BMI_TEACHER==='1';
const paths=teacher ? ['/','/de/','/en/','/impresszum.html','/adatvedelem.html'] : ['/', '/foglalkozasok.html','/korosztalyok.html','/gyik.html','/de/','/de/programs.html','/en/','/en/programs.html','/ai-knowledge.html','/ai-visibility-qa.html','/gdpr-ai-trust.html','/csaladi-kozossegi-programok.html','/hirlevel/','/telapo-2026.html'];
const browser=await chromium.launch({headless:true,executablePath:process.env.E2E_CHROMIUM_PATH || undefined});
let count=0;
try {
 for (const width of [320,390,768,1440]) {
  const context=await browser.newContext({viewport:{width,height:900}});
  await context.route('**/*',route=> {const u=new URL(route.request().url()); return u.origin===origin||u.protocol==='data:' ? route.continue() : route.abort();});
  for(const path of paths){
   const page=await context.newPage();
   await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:30000});
   await page.locator('.bmi-jubilee-ribbon').waitFor({state:'visible'});
   await page.waitForFunction(()=>{const imgs=[...document.querySelectorAll('img[src*="bmi-jubilee-green-gold.svg"]')];return imgs.length>0&&imgs.every(i=>i.complete&&i.naturalWidth>0)});
   const state=await page.evaluate(()=>{
    const ribbon=document.querySelector('.bmi-jubilee-ribbon'), box=ribbon.getBoundingClientRect();const imgs=[...document.querySelectorAll('img[src*="bmi-jubilee-green-gold.svg"]')];
    const cnv=document.createElement('canvas');cnv.width=32;cnv.height=32;const ctx=cnv.getContext('2d');ctx.drawImage(imgs[0],0,0,32,32);const pixels=ctx.getImageData(0,0,32,32).data;let opaque=0,clear=0;const colors=new Set();for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]>200){opaque++;colors.add(pixels[i]+','+pixels[i+1]+','+pixels[i+2]);}if(!pixels[i+3])clear++;}
    return {text:ribbon.textContent,source:ribbon.querySelector('a').href,viewport:document.documentElement.clientWidth,box:[box.left,box.right,box.height],images:imgs.map(i=>{const b=i.getBoundingClientRect();return {loaded:i.complete&&i.naturalWidth>0,alt:i.alt,width:b.width,height:b.height};}),opaque,clear,colors:colors.size};
   });
   assert(state.text.includes('1987')&&state.text.includes('2027'),`${path} ${width}: anniversary date absent`);
   assert(state.source==='https://www.magyariskola.at/tortenetunk',`${path}: source missing`);
   assert(state.box[0]>=-1&&state.box[1]<=state.viewport+1&&state.box[2]>0,`${path} ${width}: ribbon clipping: ${JSON.stringify(state.box)}`);
   assert(state.images.every(i=>i.loaded&&i.alt&&i.width>0&&i.height>0),`${path} ${width}: visible accessible logo missing`);
   assert(state.opaque>100&&state.clear>50&&state.colors>30,`${path} ${width}: actual local transparent artwork failed decoding`);
   await page.close();count++;
  }
  await context.close();
 }
}finally{await browser.close()}
console.log(`PASS: ${count} actual logo render, transparency, text, history and ribbon geometry checks (${paths.length} routes; 4 viewport widths).`);
