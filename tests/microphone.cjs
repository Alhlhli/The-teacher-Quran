'use strict';
// Opt-in only. No audio is stored, transmitted or played over speakers.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { server } = require('./server.cjs');
const realMic = process.argv.includes('--live-mic');
async function run() {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try {
    const context = await browser.newContext({serviceWorkers:'block'});
    const origin = 'http://localhost:' + server.address().port;
    if (realMic) await context.grantPermissions(['microphone'], {origin});
    let assetsReady = false;
    await context.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/') || (!assetsReady && url.startsWith('https://tilawa.dev/v1/'))) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    page.on('response', r=>{if(r.url().includes('tilawa.dev')) console.log(r.status(),new URL(r.url()).pathname)});
    page.on('pageerror',e=>console.log('page error', e.message));
    page.on('console',m=>{if(m.text().includes('[tasmi]'))console.log(m.text().slice(0,250))});
    page.on('requestfailed',r=>{if(r.url().includes('tilawa.dev')) console.log('asset error', r.failure())});
    await page.addInitScript(() => localStorage.setItem('quran_tasmi_engine','lite'));
    await page.goto(origin+'/?surah=1&tab=tasmi');
    await page.waitForFunction(()=>!!window.QuranTeacherBridge);
    await page.evaluate(()=>document.getElementById('btnTasmiPreload').click());
    await page.waitForFunction(()=>!document.querySelector('#btnTasmiStartStop').disabled && document.querySelector('#tasmiDownloadBox').style.display==='none' &&
      (document.querySelector('#lblTasmiDownloadPct').textContent==='100%' || document.querySelector('#tasmiErrorBox').textContent.trim()),null,{timeout:300000});
    const error=await page.locator('#tasmiErrorBox').textContent();
    assert.equal(error.trim(), '');
    console.log('Tilawa Lite loaded, blocking external requests');
    assetsReady = true;
    await page.evaluate(() => {
      window.trackInfo = {};
      const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async options => {
        const stream = await capture(options);
        const [track] = stream.getAudioTracks();
        window.trackInfo = {label:track.label, sampleRate:track.getSettings().sampleRate, state:()=>track.readyState};
        return stream;
      };
    });
    if (realMic) {
      console.log('Starting 7-second hardware input test');
      await page.evaluate(()=>document.getElementById('btnTasmiStartStop').click());
      await page.waitForFunction(()=>document.querySelector('#btnTasmiStartStop').classList.contains('is-listening') ||
        document.querySelector('#tasmiErrorBox').textContent.trim(),null,{timeout:12000});
      assert.equal((await page.locator('#tasmiErrorBox').textContent()).trim(),'');
      const stats=await page.evaluate(async()=>{
        const {label,sampleRate,state} = window.trackInfo;
        const levels=[];
        for(let i=0;i<70;i++) {
          await new Promise(resolve=>setTimeout(resolve,100));
          levels.push(parseInt(document.querySelector('#tasmiMeterFill').style.width,10)||0);
        }
        const timer = document.querySelector('#lblTasmiTimer').textContent;
        const live = state();
        document.getElementById('btnTasmiStartStop').click();
        return {label,sampleRate,live,timer,peak:Math.max(...levels),nonzero:levels.filter(x=>x>0).length};
      });
      await page.waitForFunction(()=>window.trackInfo.state()==='ended' && document.getElementById('tasmiSummaryCard').style.display!=='none');
      console.log('Live microphone', stats, 'released, session summary generated');
      assert.equal(stats.live,'live');
      assert.ok(stats.nonzero>0);
    }
    // A separate deterministic speech recognition test uses the bundled file, never a microphone.
    const medium=process.argv.includes('--medium-alerts');
    const checkAlerts=medium || process.argv.includes('--alerts');
    const result=await page.evaluate(async ({checkAlerts,medium})=>{
      const {createTilawa} = await import('./vendor/tilawa/web.js');
      const tilawa = await createTilawa({tier:'lite',providers:['wasm']});
      const ctx = new OfflineAudioContext(1,16000,16000);
      const audio = await ctx.decodeAudioData(await (await fetch('sound/minshawi/001.mp3')).arrayBuffer());
      const session = tilawa.startMemorization({surah:1,fromAyah:1,toAyah:7});
      const events=[];
      const samples=audio.getChannelData(0).slice(0,16000*16);
      for(let i=0;i<samples.length;i+=4000) events.push(...await session.pushAudio(samples.slice(i,i+4000),16000));
      events.push(...await session.end());
      session.dispose();
      if(checkAlerts){
        const {followTilawa}=await import('./js/tasmi-follow.js');
        const input=audio.getChannelData(0);
        const samples=new Float32Array(16000*25);
        let j=0;
        for(const [a,b] of [[0,3670],[7900,12690],[17860,20550],[24020,27350],[30820,35710]]) {
          samples.set(input.slice(a*16,b*16),j);j+=(b-a+500)*16;
        }
        const cases=[];
        for(const [a,b] of [[0,0],[6170,6750],[1700,2640],[4510,5910],[6750,7210]]){
          const passage={surah:1,fromAyah:1,toAyah:5};
          const session=tilawa.startMemorization(passage,{confirm:{after:'next-word'}});
          const positions=[], gaps=[];
          const tracker=followTilawa(passage,(s,a)=>[4,4,2,3,4][a-1],()=>7,e=>{
            if(e.type==='position' && e.state==='locked'){
              const w=e.observed[0].word;
              positions.push([w.ayah,w.word]);
              gaps.push(...(e.untracked||[]));
            }
          },medium ? 'medium' : 'strict');
          session.subscribe(tracker.receive);
          const data=new Float32Array(j-(b-a)*16);
          data.set(samples.slice(0,a*16));
          data.set(samples.slice(b*16,j),a*16);
          let log=[];
          for(let i=0;i<data.length;i+=1600) {
            const events=await session.pushAudio(data.slice(i,i+1600),16000);
            for(const e of events) if(e.type==='checker')log.push([(i+1600)/16,e.state,e.errorClass,e.location]);
          }
          await session.end();
          cases.push({a,b,log:log.slice(0,6),final:session.mistakes().map(m=>m.errorClass),last:positions.at(-1),gaps});
          session.dispose();
        }
        await tilawa.dispose();
        return cases;
      }
      await tilawa.dispose();
      return {count:events.length, types:[...new Set(events.map(e=>e.type))], sample:JSON.stringify(events.slice(-3)).slice(0,550)};
    },{checkAlerts,medium});
    if(checkAlerts) {
      console.log(JSON.stringify(result));
      assert.equal(result[0].log.length,0);
      assert.equal(result[0].final.length,0);
      assert.deepEqual(result[0].last,[5,4]);
      if (medium) {
        assert.deepEqual(result[0].gaps,[]);
        for (const row of result.slice(1)) {
          assert.deepEqual(row.last,[5,4]);
          assert.ok(row.gaps.length || row.final.includes('omitted_word'));
        }
        return;
      }
      for (const row of result.slice(1,4)){
        const early=row.log.find(e=>e[1]==='suspected'&&e[2]==='omitted_word');
        const confirmed=row.log.find(e=>e[1]==='confirmed'&&e[2]==='omitted_word');
        assert.ok(early && confirmed && early[0]<confirmed[0]);
        const [ayah,word]=row.last;
        assert.ok(ayah<early[3].ayah || (ayah===early[3].ayah && word<=early[3].word));
      }
      return;
    }
    console.log('Bundled Fatiha',result);
    assert.ok(result.count>0 && result.types.includes('position'));
  } finally { await browser.close(); }
}
server.listen(0,'127.0.0.1',()=>run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()));
