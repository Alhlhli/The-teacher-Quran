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
      return {subscribe(receive){window.receive=receive},pushAudio(){},end(){return new Promise(r=>window.finish=r)},mistakes:()=>[],dispose(){}};
    }`;
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.hostname!=='localhost')return route.abort();
      const send=body=>route.fulfill({contentType:'text/javascript',body:session+body});
      if(url.pathname.endsWith('/js/tasmi-v4.js'))return send(`
        export function prepare(){}
        export function listen(){return {async stop(){}}}
        export function prefetch(){}
        export function stored(){return []}
        export function take({level,emit}){window.receive=emit;return {...create(level),completedAyahs:new Set(['1:1'])}}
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
    assert.deepEqual(await selected(),['medium','medium']);
    assert.match(await page.textContent('#tasmiLevelTip'),/كلمتين/);
    await page.click('#tasmiLevel [data-level=normal]');
    await page.click('#tabMushafText');
    await page.click('#btnPracticeOptions');
    assert.deepEqual(await selected(),['normal','normal']);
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
        if (level==='medium') await page.evaluate(tier=>{
          const at=word=>({surah:1,ayah:1,word});
          const move=word=>window.receive({type:'position',state:'locked',observed:[{word:at(word),per:0}],
            untracked:tier==='V4' && word===4?[at(2),at(3)]:undefined});
          move(1);
          move(4);
        },tier);
        await page.evaluate(()=>window.finish());
        await page.waitForSelector('#tasmiLevel button:enabled');
        const summary=await page.textContent('#lblTasmiSummaryText');
        assert.ok(summary.includes(['عادي','متوسط','صارم'][i]));
        assert.equal(summary.includes('تجاوز المؤشر'),level==='medium',summary);
        if(level==='medium'){
          assert.match(summary,/«[^»]+ [^»]+»/);
          assert.equal(await page.textContent('#lblMushafTasmiResult'),summary);
          assert.equal(await page.textContent('#valTasmiMistakesCount'),'0');
        }
      }
    }
    await page.click('#tasmiLevel [data-level=medium]');
    await page.evaluate(()=>{ window.receive=null; });
    await page.click('#btnTasmiStartStop');
    await page.waitForFunction(()=>window.receive);
    await page.evaluate(()=>window.receive({type:'position',state:'lost',observed:[],expected:{surah:1,ayah:1,word:3}}));
    assert.match(await page.textContent('#lblTasmiStageHint'),/تابع القراءة/);
    assert.doesNotMatch(await page.textContent('#lblTasmiIslandPlace'),/أعد/);
    await page.evaluate(()=>{
      const at=word=>({surah:1,ayah:1,word});
      window.receive({type:'position',state:'locked',observed:[{word:at(4)}],untracked:[at(3)]});
    });
    const alert=page.locator('#tasmiEarlyAlert');
    await alert.waitFor({state:'visible',timeout:2000});
    assert.match(await alert.textContent(),/تجاوز المؤشر «[^»]+»/);
    assert.equal(await alert.getAttribute('data-confirmed'),'false');
    await page.evaluate(()=>document.getElementById('btnTasmiStartStop').click());
    await alert.waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log('All levels, engines, reports, mobile controls and reload passed');
  }finally{await browser.close()}
}
server.listen(0,'127.0.0.1',()=>test().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>server.close()));
