'use strict';
// Exercise both entry points and the restored session options without microphone access.
// The recognition engines are stubbed here. tasmi-live.cjs and microphone.cjs cover real model output.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { server } = require('./server.cjs');

async function test() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const site = 'http://localhost:' + server.address().port + '/?surah=1&tab=tasmi';
    const page = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(12000);
    const session = `function create(policy){
      window.policy=policy;
      return {subscribe(receive){window.receive=receive},pushAudio(){},end(){return new Promise(r=>window.finish=r)},mistakes:()=>[],dispose(){}};
    }`;
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname !== 'localhost') return route.abort();
      const send = body => route.fulfill({ contentType: 'text/javascript', body: session + body });
      if (url.pathname.endsWith('/js/tasmi-v4.js')) return send(`
        export function prepare(){}
        export function listen(){return {async stop(){}}}
        export function prefetch(){}
        export function stored(){return []}
        export function take({emit}){window.receive=emit;return {...create('v4'),completedAyahs:new Set(['1:1']),checked:true,checkedAyahs:['1:1']}}
      `);
      if (url.pathname.endsWith('/vendor/tilawa/web.js')) return send(`
        export function createTilawa(){
          return {listen(_,opts){opts.prepared.release();return {async stop(){}}},startMemorization:(_,policy)=>create(policy),startFreeRecitation:policy=>create(policy),dispose:async()=>{}}
        }
      `);
      return route.continue();
    });

    await page.addInitScript(()=>{navigator.mediaDevices.getUserMedia=async()=>new MediaStream();});
    await page.goto(site);
    await page.waitForSelector('#btnFastEngine');
    assert.equal(await page.locator('#tasmiLevel,#mushafLevel').count(), 0);

    // Check Tilawa original options (confirm timing & self-corrections)
    await page.click('#btnFastEngine');
    await page.evaluate(() => { document.getElementById('tasmiOptionsDetails').open = true; });
    assert.equal(await page.inputValue('#selTasmiConfirm'), 'next-word');
    await page.selectOption('#selTasmiConfirm', 'delay');
    await page.check('#chkTasmiCountSelfCorr');
    await page.reload();
    await page.waitForSelector('#btnFastEngine');
    assert.equal(await page.inputValue('#selTasmiConfirm'), 'delay');
    assert.equal(await page.isChecked('#chkTasmiCountSelfCorr'), true);

    await page.evaluate(() => { window.finish = null; window.policy = null; });
    await page.locator('#inpTasmiAudioFile').setInputFiles('sound/minshawi/001.mp3');
    await page.waitForFunction(() => window.finish || document.getElementById('tasmiErrorBox').textContent.trim());
    assert.equal(await page.textContent('#tasmiErrorBox'), '');
    assert.deepEqual(await page.evaluate(() => window.policy), {
      pronunciation: true,
      confirm: { after: 'delay', ms: 2500 },
      countSelfCorrections: true
    });
    await page.evaluate(() => {
      window.receive({ type: 'position', state: 'locked', observed: [{ word: { surah: 1, ayah: 1, word: 1 } }] });
      window.receive({ type: 'position', state: 'locked', observed: [{ word: { surah: 1, ayah: 1, word: 4 } }] });
      window.finish();
    });
    await page.waitForFunction(() => !document.getElementById('btnFastEngine').disabled);
    assert.match(await page.textContent('#lblTasmiSummaryText'), /سورة الفاتحة/);

    async function checkNotice(v4) {
      await page.evaluate(()=>document.getElementById('btnTasmiStartStop').click());
      await page.waitForSelector('#btnTasmiStartStop.is-listening',{state:'attached'});
      await page.evaluate(v4=>{
        const pos=word=>({surah:1,ayah:1,word});
        if (v4) window.receive({type:'position',state:'locked',observed:[{word:pos(4)}],untracked:[pos(3)]});
        else window.receive({type:'checker',id:1,state:'confirmed',errorClass:'missing_shadda',expected:'internal',location:pos(3)});
      },v4);
      const notice=page.locator('#tasmiEarlyAlert');
      await notice.waitFor({state:'visible'});
      const clean=async()=> (await notice.textContent()).normalize('NFKD').replaceAll('ٱ','ا').replace(/\p{M}|ـ/gu,'');
      assert.match(await clean(), /«الرحمن»/);
      assert.doesNotMatch(await clean(), /[0-9٠-٩]/);
      if (!v4) {
        const list=await page.textContent('#tasmiMistakesList');
        assert.match(list,/مراجعة الشدة/);
        assert.doesNotMatch(list,/undefined|internal/);
      }
      if (v4) {
        await page.evaluate(()=>window.receive({type:'position',state:'lost',pendingWord:{surah:1,ayah:1,word:4},observed:[]}));
        await page.waitForFunction(()=>document.getElementById('tasmiEarlyAlert').dataset.id==='lost');
        assert.match(await clean(), /«الرحيم»/);
      }
      await page.evaluate(()=>document.getElementById('btnTasmiStartStop').click());
      await notice.waitFor({state:'hidden'});
      await page.waitForFunction(()=>!document.getElementById('btnV4Engine').disabled);
    }
    await checkNotice(false);

    // Check V4 engine selection and run
    await page.click('#btnV4Engine');
    await page.evaluate(() => { window.finish = null; window.policy = null; });
    await page.locator('#inpTasmiAudioFile').setInputFiles('sound/minshawi/001.mp3');
    await page.waitForFunction(() => window.finish || document.getElementById('tasmiErrorBox').textContent.trim());
    assert.equal(await page.textContent('#tasmiErrorBox'), '');
    await page.evaluate(() => {
      window.receive({ type: 'position', state: 'locked', observed: [{ word: { surah: 1, ayah: 1, word: 1 } }] });
      window.receive({ type: 'position', state: 'locked', observed: [{ word: { surah: 1, ayah: 1, word: 4 } }] });
      window.finish();
    });
    await page.waitForFunction(() => !document.getElementById('btnV4Engine').disabled);
    assert.match(await page.textContent('#lblTasmiSummaryText'), /لم يرصد/);

    await checkNotice(true);

    // Mushaf practice bar toggle works cleanly on mobile
    await page.click('#tabMushafText');
    await page.click('#btnPracticeOptions');
    assert.equal(await page.isVisible('#mtbOptions'), true);
    await page.click('#btnPracticeOptions');

    assert.deepEqual(errors, []);
    console.log('Both engines, original options, summaries, mobile controls and reload passed');
  } finally {
    await browser.close();
  }
}
server.listen(0, '127.0.0.1', () => test().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => server.close()));
