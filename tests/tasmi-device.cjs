'use strict';
// Interactive V4 or Tilawa check. Chrome never opens device audio before the manual signal.
// Neither raw audio nor the decoded transcript is written to disk.
const {chromium,devices}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {server}=require('./server.cjs');
const path='./js/tasmi-v4.js?v=3.7.8';
const fast=process.argv.includes('--tilawa');
const published=process.argv.includes('--published');
const mobile=process.argv.includes('--mobile');
const live=process.argv.includes('--live-mic');

async function run(){
  const browser=await chromium.launchPersistentContext(process.env.TASMI_TEST_PROFILE||'',{
    ...(mobile?devices['Pixel 7']:{}),headless:true,channel:'chrome',serviceWorkers:published?'allow':'block'
  });
  try{
    const origin=published?'https://alhlhli.github.io/The-teacher-Quran':'http://localhost:'+(process.env.TASMI_TEST_PORT || server.address().port);
    const page=await browser.newPage();
    if(live) await page.context().grantPermissions(['microphone'],{origin:new URL(origin).origin});
    page.on('pageerror',e=>console.log('page:',e.message));
    if(!published||fast)await page.addInitScript(tier=>localStorage.setItem('quran_tasmi_engine',tier),fast?'lite':'v4');
    const version=path.split('?v=')[1];
    await page.goto(origin+'/?tab=tasmi&surah=1'+(published?'&v='+version:''),{timeout:120000,waitUntil:'domcontentloaded'});
    assert.equal(await page.locator('#selTasmiTier').inputValue(),fast?'lite':'v4');
    if(published) {
      const hash=require('node:crypto').createHash('sha256')
        .update(require('node:fs').readFileSync(require.resolve('../tasmi.js'))).digest('hex').slice(0,8);
      assert.equal(await page.locator('script[src^="tasmi.js"]').getAttribute('src'),'tasmi.js?v='+hash);
      assert.equal(await page.locator('meta[name="quranlab-web-key"]').count(),1);
      await page.locator('#btnTasmiStartStop').waitFor({state:'visible'});
      assert.ok(await page.evaluate(()=>isSecureContext && !!navigator.mediaDevices?.getUserMedia));
    }
    const click=id=>page.evaluate(id=>document.getElementById(id).click(),id);
    const error=()=>page.locator('#tasmiErrorBox').textContent();
    await click('btnTasmiPreload');
    await page.waitForFunction(()=>!document.getElementById('btnTasmiStartStop').disabled||document.getElementById('tasmiErrorBox').textContent.trim(),null,{timeout:300000});
    assert.equal(await error(),'');
    if(published&&!fast){
      const diag=await page.evaluate(async path=>{
        const sdk=await import(path);
        await sdk.sample();
        const el=document.getElementById('quranlabSample');
        const {text,sdk:version,key,config,model,lastError,backend}=JSON.parse(el.textContent);
        el.remove();
        return {text,version:version.version,accepted:key.accepted,config,verified:model.verified,model:model.version,lastError:lastError?.code,backend,width:innerWidth};
      },path);
      console.log('Public sample',diag);
      assert.ok(diag.accepted && diag.verified && diag.config==='fresh' && !diag.lastError);
    }
    console.log('READY',await page.locator('#selTasmiTier').inputValue());
    await page.evaluate(()=>{
      const capture=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia=async o=>{
        const stream=await capture(o);
        window.audioTrack=stream.getAudioTracks()[0];
        return stream;
      };
      window.positions=[];
      window.hints=[];
      const alert=document.getElementById('tasmiEarlyAlert');
      new MutationObserver(()=>{
        if(!alert.hidden) window.hints.push([document.getElementById('lblTasmiTimer').textContent,alert.dataset.confirmed]);
      }).observe(alert,{childList:true});
      new MutationObserver(()=>{
        const current=document.querySelector('.tasmi-w-current');
        if(current){
          const pos=[document.getElementById('lblTasmiStagePlace').textContent,current.dataset.word].join('/');
          if(pos!==window.positions.at(-1))window.positions.push(pos);
        }
      }).observe(document.getElementById('tasmiVerseDisplay'),{childList:true,attributes:true,subtree:true});
    });
    if(fast&&!published)await page.route(/^https:/,r=>r.abort());
    if(live){
      const signal=process.env.TASMI_START_SIGNAL;
      if(signal){
        const until=Date.now()+600000;
        while(!fs.existsSync(signal) && Date.now()<until) await new Promise(r=>setTimeout(r,250));
        if(!fs.existsSync(signal))throw Error('No start signal');
      }
      console.log('Opening hardware microphone for up to 32 seconds');
      await page.locator('#btnTasmiStartStop').click();
      await page.waitForFunction(()=>window.audioTrack?.readyState==='live'||document.getElementById('tasmiErrorBox').textContent.trim());
      assert.equal(await error(),'');
      console.log('LISTENING');
      const stats=await page.evaluate(async()=>{
        const levels=[];
        for(let i=0;i<320 && window.audioTrack.readyState==='live';i++){
          await new Promise(r=>setTimeout(r,100));
          levels.push(parseInt(document.getElementById('tasmiMeterFill').style.width)||0);
        }
        const btn=document.getElementById('btnTasmiStartStop');
        if(btn.classList.contains('is-listening'))btn.click();
        return {rate:window.audioTrack.getSettings().sampleRate,peak:Math.max(...levels),nonzero:levels.filter(x=>x>0).length};
      });
      await page.waitForFunction(()=>window.audioTrack.readyState==='ended'&&!document.getElementById('btnTasmiStartStop').disabled);
      console.log('Hardware released',stats,await page.evaluate(()=>({positions:window.positions,hints:window.hints,ayahs:document.getElementById('valTasmiAyahsCount').textContent,alerts:document.getElementById('valTasmiMistakesCount').textContent,checked:document.getElementById('lblTasmiSummaryText').textContent.includes('شمل الفحص')})));
      assert.equal(await error(),'');
      assert.ok(stats.nonzero>0,'No microphone signal');
    }
    if(fast)return;
    const runSequence=order=>page.evaluate(async ({path,order})=>{
      const sdk=await import(path);
      const ctx=new OfflineAudioContext(1,16000,16000);
      const audio=await ctx.decodeAudioData(await(await fetch('sound/minshawi/001.mp3')).arrayBuffer());
      const input=audio.getChannelData(0);
      const positions=[],flags=[],held=[];
      const session=sdk.take({passage:{surah:1,fromAyah:1,toAyah:4},emit:e=>{
        if(e.type==='position'&&e.state==='locked'){
          const w=e.observed[0].word;
          positions.push([w.ayah,w.word].join(':'));
        } else if(e.state==='lost') held.push([e.expected.ayah,e.expected.word].join(':'));
        else if(e.type==='checker') flags.push(e.errorClass);
      },heard(){}});
      const clips=[[0,3670],[7940,12690],[17860,20550],[24020,27350]];
      for(const i of order) {
        const [a,b]=clips[i-1];
        session.pushAudio(input.slice(a*16,b*16),16000);
        session.pushAudio(new Float32Array(12000),16000);
      }
      await session.end();
      return {positions,flags,held,completed:[...session.completedAyahs],checked:session.checkedAyahs};
    },{path,order});
    const check=await runSequence([1,2,3,4]);
    console.log('Four ayahs',check);
    assert.deepEqual(check.checked,['1:1','1:2','1:3','1:4']);
    assert.deepEqual(check.completed,check.checked);
    assert.deepEqual(check.positions,['1:1','1:2','1:3','1:4','2:1','2:2','2:3','2:4','3:1','3:2','4:1','4:2','4:3']);
    const retry=await runSequence([1,4,2]);
    console.log('Skipped ahead, then corrected',retry);
    assert.ok(retry.held.includes('2:1'));
    assert.deepEqual(retry.positions,check.positions.slice(0,8));
    assert.deepEqual(retry.completed,['1:1','1:2']);
  }finally{await browser.close();}
}
server.listen(0,'127.0.0.1',()=>run().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(()=>server.close()));
