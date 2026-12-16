const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const base = process.env.BMI_TEST_URL || 'http://127.0.0.1:4173';
const capture = process.env.BMI_CAPTURES;
const widths = [320,360,389,390,430,439,440,441,519,520,521,639,640,641,768,820,1024,1079,1080,1081,1280,1440,1920,2560,3840];
const locales = [['hu','/','#bajka-kinga-csengele'],['de','/de/','#bajka-kinga-csengele-details'],['en','/en/','#bajka-kinga-csengele-details']];
const legacy = process.env.BMI_BASELINE === '1';
const fixtures = process.env.BMI_FIXTURES;
const capturesHereHelper = width => capture && [320,390,1080,1440].includes(width);
const start = async () => {
  const b = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  let checks = 0;
  let shots = 0;
  for (const [locale,route,fragment] of locales) {
    const page = await b.newPage({reducedMotion:'reduce'});
    await page.route('**/*', req => {
      const url = new URL(req.request().url());
      if ((url.origin === new URL(base).origin && !url.pathname.includes('analytics-consent')) ||
          (!legacy && url.pathname === '/analytics-consent.js' && url.origin === new URL(base).origin)) return req.continue();
      if (fixtures && url.hostname === 'programvalaszto.magyariskola.at') {
        const path = url.pathname.slice(1);
        if (['data.js','zenebona-program.js','program-taxonomy.js','area-icons.js','bmi-hero-original.png'].includes(path)) {
          try { return req.fulfill({body:readFileSync(fixtures+'/'+path),contentType:path.endsWith('.js')?'application/javascript':'image/png'}); }
          catch {}
        }
      }
      return req.abort();
    });
    let runtime = [];
    page.on('pageerror', e => runtime.push(String(e)));
    for (const width of legacy ? [320,390,1080,1440] : widths) {
      await page.setViewportSize({width,height:900});
      const response = await page.goto(base+route);
      assert.equal(response.status(),200);
      if (capturesHereHelper(width)) {
        const reject = page.getByRole('button',{name:'Nem kérem',exact:true});
        if (await reject.isVisible()) await reject.click();
      }
      const capturesHere = capturesHereHelper(width);
      if (capturesHere) {
        await fs.mkdir(capture,{recursive:true});
        await page.screenshot({path:capture+'/'+locale+'-'+width+'.png',animations:'disabled'});
        shots++;
      }
      if (legacy) {
        if (capturesHere && locale==='hu') {
          const head=page.locator('article.profile .profile-head').first();
          if (await head.getAttribute('aria-expanded') === 'false') await head.click();
          await head.scrollIntoViewIfNeeded();
          await page.screenshot({path:capture+'/'+locale+'-'+width+'-open.png',animations:'disabled'});
          shots++;
        }
        continue;
      }
      const measure = () => page.evaluate(() => ({
        html:document.documentElement.clientWidth, width:document.documentElement.scrollWidth,
        nav:!document.querySelector('#site-nav').hidden,
        menu:!document.querySelector('.menu-toggle').hidden,
        lang:document.querySelectorAll('.lang-switcher a').length
      }));
      let m = await measure();
      assert.equal(m.width,m.html,locale+' '+width+' closed overflow');
      assert.equal(m.menu,width<=1080);
      assert.equal(m.nav,width>1080);
      assert.equal(m.lang,3);
      if (m.menu) {
        await page.locator('.menu-toggle').focus();
        await page.keyboard.press('Enter');
        assert.equal((await measure()).nav,true);
        assert.equal((await measure()).width,m.html);
        const firstLink = page.locator('#site-nav a').first();
        await firstLink.focus();
        await page.keyboard.press('Escape');
        assert.equal((await measure()).nav,false);
        assert.equal(await page.evaluate(()=>document.activeElement.className),'menu-toggle');
      }
      const profiles = page.locator('article.profile,article.localized-profile');
      assert.equal(await profiles.count(),27);
      const a = profiles.first().locator('.disclosure-button');
      const c = profiles.nth(1).locator('.disclosure-button');
      await a.scrollIntoViewIfNeeded();
      const svgRect = await a.locator('.disclosure-icon').boundingBox();
      await a.focus();
      await page.keyboard.press('Space');
      assert.equal(await a.getAttribute('aria-expanded'),'true');
      const moved = await a.locator('.disclosure-icon').boundingBox();
      assert.ok(Math.abs(svgRect.x-moved.x)<2,locale+' '+width+' icon jumped');
      await c.focus();
      await page.keyboard.press('Enter');
      assert.equal(await c.getAttribute('aria-expanded'),'true');
      assert.equal(await a.getAttribute('aria-expanded'),'true');
      assert.equal((await measure()).width,m.html,locale+' '+width+' open overflow');
      if (capturesHere) {
        await a.scrollIntoViewIfNeeded();
        await page.screenshot({path:capture+'/'+locale+'-'+width+'-open.png',animations:'disabled'});
        shots++;
      }
      await a.click();
      assert.equal(await a.getAttribute('aria-expanded'),'false');
      assert.equal(await c.getAttribute('aria-expanded'),'true');
      assert.equal(runtime.length,0,String(runtime));
      checks++;
    }
    if (!legacy) {
      await page.setViewportSize({width:390,height:850});
      await page.goto(base+route+fragment);
      assert.equal(await page.locator(fragment+' .disclosure-button').getAttribute('aria-expanded'),'true');
      const offsets=await page.evaluate(hash=>({anchor:document.querySelector(hash).getBoundingClientRect().top,header:document.querySelector('.head').getBoundingClientRect().bottom}),fragment);
      assert.ok(offsets.anchor>=offsets.header-2,JSON.stringify(offsets));
      await page.goto(base+route+'#%ZZ');
      assert.equal(runtime.length,0);
      const finder = page.locator('.teacher-area-search');
      await finder.locator('.disclosure-button').click();
      await finder.locator('[data-area]').first().waitFor();
      assert.equal(await finder.locator('[data-area]').count(),6);
      let exercised = false;
      for (const cat of await finder.locator('[data-area]').all()) {
        await cat.click();
        assert.equal(await cat.getAttribute('aria-pressed'),'true');
        const result = finder.locator('a.ts-teacher-link').first();
        if (await result.count()) {
          const href = await result.getAttribute('href');
          await result.click();
          assert.equal(await page.locator(href+' .disclosure-button').getAttribute('aria-expanded'),'true');
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth),true);
          exercised = true;
          break;
        }
      }
      assert.equal(exercised,true);
      const profile = page.locator('article.profile,article.localized-profile').first();
      await profile.locator('.disclosure-button').evaluate(b=>{ if(b.getAttribute('aria-expanded')==='false')b.click(); });
      const external = profile.locator('.profile-panel a[href^="https:"]').first();
      if (await external.count()) {
        await external.evaluate(a=>a.addEventListener('click',e=>{ e.preventDefault(); a.dataset.activated='yes'; },{once:true}));
        await external.focus();
        await page.keyboard.press('Enter');
        assert.equal(await external.getAttribute('data-activated'),'yes','profile swallowed link activation');
        assert.equal(await profile.locator('.disclosure-button').getAttribute('aria-expanded'),'true');
      }
      const empty = await b.newPage({viewport:{width:320,height:820}});
      await empty.route('**/teacher-program-map.json',p=>p.fulfill({json:{teachers:{}}}));
      await empty.route('https://programvalaszto.magyariskola.at/**',p=>p.abort());
      await empty.goto(base+route);
      await empty.locator('.teacher-area-search .disclosure-button').click();
      await empty.locator('[data-area]').first().click();
      assert.equal(await empty.locator('.ts-empty').isVisible(),true);
      await empty.close();
      const nojs = await b.newPage({javaScriptEnabled:false,viewport:{width:320,height:820}});
      await nojs.goto(base+route+fragment);
      assert.equal(await nojs.locator(fragment+' .role').isVisible(),true);
      assert.equal(await nojs.locator(fragment+' .bio-segments').isVisible(),true);
      assert.equal(await nojs.locator('#site-nav').isVisible(),true);
      await nojs.close();
      for (const img of await page.locator('.profile-head .portrait img').all()) {
        await img.evaluate(e => { e.loading='eager'; });
      }
      await page.waitForFunction(()=>[...document.querySelectorAll('.profile-head .portrait img')].every(i=>i.complete && i.naturalWidth>0));
      await page.setViewportSize({width:640,height:900});
      await page.evaluate(()=>{ document.body.style.zoom='2'; });
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth),true,'2× CSS zoom overflow '+locale);
    }
    await page.close();
  }
  if (!legacy) for (const route of ['/impresszum.html','/adatvedelem.html']) {
    const page = await b.newPage();
    for (const width of widths) {
      await page.setViewportSize({width,height:850});
      assert.equal((await page.goto(base+route)).status(),200);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth),true,route+' '+width);
      checks++;
    }
    await page.close();
  }
  await b.close();
  console.log(JSON.stringify({checks,screenshots:shots,widths:widths.length,profileLocales:3}));
};
start().catch(e=>{console.error(e);process.exit(1);});
