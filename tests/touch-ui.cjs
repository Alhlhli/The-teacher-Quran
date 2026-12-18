'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright'),{server}=require('./server.cjs');
async function run(base){
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
    const client=await page.context().newCDPSession(page);
    page.setDefaultTimeout(12000);
    const failures=[];page.on('pageerror',e=>failures.push(e.message));
    await page.goto(base+'?tab=text&surah=2',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('.current-page[data-page="2"]');
    const cards=await page.locator('.reciter-card .reciter-tag').allTextContents();
    assert.ok(cards.length && cards.every(label=>label.includes('سورة') && !label.includes('المصحف المعلم')));
    const tap=id=>page.evaluate(id=>document.getElementById(id).click(),id);
    await page.evaluate(()=>document.querySelector('.reciter-card[data-id="2"]').click());
    assert.equal(await page.locator('#selPlayerReciter').evaluate(e=>e.classList.contains('reciter-no-audio')),true);
    async function swipe(selector,dx){
      const {x,y,width}=await page.locator(selector).boundingBox();
      const start={x:Math.round(x+width/2-dx/2),y:Math.round(y+52)};
      await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});
      for(const fraction of [.2,.5,.8,1]){
        await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start.x+dx*fraction,y:start.y}]});
      }
      await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    await swipe('.current-page',170);
    await page.waitForSelector('.current-page[data-page="3"]');
    await swipe('.current-page',-170);
    await page.waitForSelector('.current-page[data-page="2"]');
    await tap('btnMobileSettingsToggle');
    assert.equal(await page.locator('#settingsVersion').isVisible(),true);
    assert.equal(await page.locator('#settingsVersion').textContent(),await page.locator('#aboutVersion').textContent());
    await tap('btnSettingsClose');
    await tap('tabMushafImage');
    await page.waitForSelector('#mushafImageWrapper');
    const oldPage=await page.locator('#lblMushafPageNumber').textContent();
    await swipe('#mushafImageWrapper',170);
    await page.waitForFunction(old=>document.getElementById('lblMushafPageNumber').textContent!==old,oldPage);
    await swipe('#mushafImageWrapper',-170);
    await page.waitForFunction(old=>document.getElementById('lblMushafPageNumber').textContent===old,oldPage);
    await page.route('**/almatny-data.js*',async route=>{
      const response=await route.fetch(), body=await response.text();
      await route.fulfill({response,body:body+';window.ALMATNY_SOURA.find(x=>x.chapter_id===2).almatny_text += '+JSON.stringify('قبل'+String.fromCharCode(92,110)+'بعد')+';'});
    });
    await tap('tabMushafMindmap');
    const encyclopedia=page.locator('#mindmapTopicsFlow .encyclopedia-section-body').filter({hasText:/قبل\s*بعد/});
    await encyclopedia.waitFor();
    assert.ok(!(await encyclopedia.textContent()).includes(String.fromCharCode(92,110)));
    await page.evaluate(()=>window.print=()=>{});
    await tap('btnPrintSurahEncyclopedia');
    await page.emulateMedia({media:'print'});
    await page.locator('#encyclopediaPrintRoot .print-sec-body').filter({hasText:/قبل\s*بعد/}).waitFor();
    await page.evaluate(()=>document.querySelector('.reciter-card[data-id="1"]').click());
    assert.equal(await page.locator('#selPlayerReciter').evaluate(e=>e.classList.contains('reciter-no-audio')),false);
    await page.emulateMedia({media:'screen'});
    const cardCount = n => page.locator('.surah-card[data-number="' + n + '"]').getAttribute('aria-label');
    assert.match(await cardCount(77), /50 آية$/);
    assert.match(await cardCount(108), /3 آيات$/);
    await tap('tabMushafText');
    await page.evaluate(() => QuranTeacherBridge.setQuranFontFamily('tajweed'));
    const legend = page.locator('#tajweedLegend');
    const legendToggle = page.locator('#btnTajweedLegend');
    assert.equal(await legend.isVisible(), true);
    await legend.waitFor({state:'hidden',timeout:4500});
    assert.equal(await legendToggle.getAttribute('aria-expanded'),'false');
    await legendToggle.click();
    assert.equal(await legend.isVisible(), true);
    await legendToggle.click();
    assert.equal(await legend.isVisible(), false);
    await page.evaluate(() => QuranTeacherBridge.setQuranFontFamily('qcf4'));
    assert.equal(await legendToggle.isVisible(), false);
    assert.deepEqual(failures,[]);
    console.log('Touch turns in both directions on text and images, settings version, faded reciter name, encyclopedia print, Arabic counts and timed legend passed');
  }finally{await browser.close();}
}
if(process.argv[2])run(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1});
else server.listen(0,'127.0.0.1',()=>run('http://localhost:'+server.address().port+'/').catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()));