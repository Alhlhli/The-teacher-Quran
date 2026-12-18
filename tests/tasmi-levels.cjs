'use strict';
// Exercise both entry points and the session options without microphone access.
// The recognition engines are stubbed here. tasmi-live.cjs covers real V4 output.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {server}=require('./server.cjs');
async function test(){
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const site='http://localhost:'+server.address().port+'/?surah=1&tab=tasmi';
    const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(12000);
    const session=`function create(policy){
      window.policy=policy;
      return {subscribe(){},pushAudio(){},end(){return new Promise(r=>window.finish=r)},mistakes:()=>[],dispose(){}};
    }`;
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.hostname!=='localhost')return route.abort();
      const send=body=>route.fulfill({contentType:'text/javascript',body:session+body});
      if(url.pathname.endsWith('/js/tasmi-v4.js'))return send(`
        export function prepare(){}
        export function prefetch(){}
        export function stored(){return []}
        export function take({level}){return create(level)}
      `);
      if(url.pathname.endsWith('/vendor/tilawa/web.js'))return send(`
        export function createTilawa(){
          return {startMemorization:(_,policy)=>create(policy),dispose:async()=>{}}
        }
      `);
      return route.continue();
    });
    const selected=()=>page.locator('.tasmi-level [aria-pressed=true]').evaluateAll(nodes=>nodes.map(n=>n.dataset.level));
    await page.goto(site);
    await page.waitForSelector('#tasmiLevel button');
    assert.deepEqual(await selected(),['normal','normal']);
    await page.click('#tasmiLevel [data-level=medium]');
    await page.click('#tabMushafText');
    await page.click('#btnPracticeOptions');
    assert.deepEqual(await selected(),['medium','medium']);
    await page.click('#mushafLevel [data-level=strict]');
    await page.reload();
    await page.waitForSelector('#tasmiLevel button');
    assert.deepEqual(await selected(),['strict','strict']);
    for(const tier of ['Fast','V4']){
      await page.click('#btn'+tier+'Engine');
      for(const [i,level] of ['normal','medium','strict'].entries()){
        await page.click('#tasmiLevel [data-level='+level+']');
        assert.deepEqual(await selected(),[level,level]);
        await page.evaluate(()=>{window.finish=null;window.policy=null;});
        await page.locator('#inpTasmiAudioFile').setInputFiles('sound/minshawi/001.mp3');
        await page.waitForFunction(()=>window.finish || document.getElementById('tasmiErrorBox').textContent.trim());
        assert.equal(await page.textContent('#tasmiErrorBox'),'');
        assert.equal(await page.locator('.tasmi-level button:disabled').count(),6);
        assert.deepEqual(await page.evaluate(()=>window.policy),tier==='V4'?level:{
          confirm:i?{after:'next-word'}:{after:'delay',ms:2500},countSelfCorrections:i===2});
        await page.evaluate(()=>window.finish());
        await page.waitForSelector('#tasmiLevel button:enabled');
        assert.ok((await page.textContent('#lblTasmiSummaryText')).includes(['عادي','متوسط','صارم'][i]));
      }
    }
    assert.deepEqual(errors,[]);
    console.log('All levels, engines, reports, mobile controls and reload passed');
  }finally{await browser.close()}
}
server.listen(0,'127.0.0.1',()=>test().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>server.close()));
