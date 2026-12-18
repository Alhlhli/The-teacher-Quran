'use strict';
// Run with the local web development key. Uses Quran Lab sample clips and
// simulated Chrome input, never the device microphone or user recordings.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {server}=require('./server.cjs');
const {fixtures,check}=require('./tasmi-feedback.cjs');
const sdkPath='./js/tasmi-v4.js?v=3.7.5';

async function run(){
  const browser=await chromium.launchPersistentContext(process.env.TASMI_TEST_PROFILE||'',{channel:'chrome',headless:true,permissions:['microphone'],args:['--use-fake-device-for-media-stream']});
  try {
    const page=await browser.newPage();
    page.on('console',m=>{if(m.text().startsWith('[tasmi]')) console.log(m.text().replace(/ql[aks]_v1_[\w.-]+/g,'[redacted]'));});
    page.on('pageerror',e=>console.error('Page:',e.message));
    await page.goto('http://localhost:'+(process.env.TASMI_TEST_PORT||server.address().port)+'/?surah=1&tab=tasmi&quranlab-sample');
    await page.waitForFunction(()=>document.getElementById('quranlabSample') || document.getElementById('tasmiErrorBox').textContent.trim(),null,{timeout:300000});
    const error=()=>page.locator('#tasmiErrorBox').textContent();
    if ((await error()).trim()) {
      const diag=await page.evaluate(async path=>{
        const c=await (await import(path)).client();
        const {lastError,model,config,key,protected:p}=await c.diagnose();
        return {lastError,model,config,key,reason:p?.lastFailure?.reason};
      },sdkPath);
      console.log(diag);
    }
    assert.equal((await error()).trim(),'');
    const report=JSON.parse(await page.locator('#quranlabSample').textContent());
    console.log('Sample:',report);
    const click=id=>page.evaluate(id=>document.getElementById(id).click(),id);
    await click('btnTasmiPreload');
    await page.waitForFunction(()=>!document.getElementById('btnTasmiStartStop').disabled,null,{timeout:180000});
    assert.equal((await error()).trim(),'');
    const clips=await page.evaluate(async path=>{
      const sdk=await import(path);
      const model=await sdk.prepare(Object.values(window.QURAN_DATA).map(s=>s.ayahs),new AbortController().signal,()=>{});
      return model.sampleClips.map(clip=>clip.name);
    },sdkPath);
    console.log('Ready',clips);
    await page.evaluate(async()=>{
      const ctx=new OfflineAudioContext(1,16000,16000);
      const file=await (await fetch('sound/minshawi/001.mp3')).arrayBuffer();
      const audio=await ctx.decodeAudioData(file);
      const pcm=audio.getChannelData(0).slice(0,16*3670);
      const bytes=new ArrayBuffer(44+pcm.length*2), view=new DataView(bytes);
      const put=(at,str)=>Array.from(str).forEach((s,i)=>view.setUint8(at+i,s.charCodeAt(0)));
      put(0,'RIFF');view.setUint32(4,bytes.byteLength-8,true);put(8,'WAVEfmt ');
      view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
      view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);
      view.setUint16(34,16,true);put(36,'data');view.setUint32(40,pcm.length*2,true);
      pcm.forEach((x,i)=>view.setInt16(44+i*2,Math.max(-1,Math.min(1,x))*32767,true));
      const transfer=new DataTransfer();
      transfer.items.add(new File([bytes],'first-ayah.wav',{type:'audio/wav'}));
      const input=document.getElementById('inpTasmiAudioFile');
      input.files=transfer.files;
      input.dispatchEvent(new Event('change'));
    });
    await page.waitForFunction(()=>!document.getElementById('btnTasmiStartStop').disabled);
    assert.equal((await error()).trim(),'');
    const summary=await page.locator('#lblTasmiSummaryText').textContent();
    console.log('Bundled Fatiha:',summary,await page.locator('#tasmiHeard').textContent());
    assert.equal(await page.locator('#valTasmiAyahsCount').textContent(),'1');
    assert.match(summary,/لم يرصد|تنبيهات للمراجعة/);
    // Splice only bundled audio in memory. A gap is navigation feedback,
    // never a calibrated pronunciation result for an incomplete ayah.
    const gaps=await page.evaluate(async path=>{
      const sdk=await import(path);
      const ctx=new OfflineAudioContext(1,16000,16000);
      const audio=await ctx.decodeAudioData(await(await fetch('sound/minshawi/001.mp3')).arrayBuffer());
      const input=audio.getChannelData(0), results=[];
      for(const [ayah,start,cut,resume,end] of [[1,0,1300,2640,3670],[5,30820,32280,34220,35710]]){
        const positions=[],untracked=[];
        const session=sdk.take({level:'medium',passage:{surah:1,fromAyah:ayah,toAyah:ayah},heard(){},emit(e){
          if (e.state!=='locked') return;
          positions.push(e.observed[0].word.word);
          for(const w of e.untracked||[]) untracked.push(w.word);
        }});
        session.pushAudio(input.slice(start*16,cut*16),16000);
        session.pushAudio(input.slice(resume*16,end*16),16000);
        session.pushAudio(new Float32Array(12000),16000);
        await session.end();
        results.push({positions,untracked,checked:session.checked,flags:session.mistakes().length});
      }
      return results;
    },sdkPath);
    assert.deepEqual(gaps,[
      {positions:[1,2,4],untracked:[3],checked:false,flags:0},
      {positions:[1,4],untracked:[2,3],checked:false,flags:0}
    ]);
    console.log('Bundled one- and two-word gaps passed');
    if(report.calibration===fixtures.model.calibration_sha256){
      let passed=0;
      for(const context of fixtures.model.contexts) for(const clip of clips){
        const cases=fixtures.cases.filter(c=>c.context===context && c.clip===clip);
        if(!cases.length) continue;
        const live=await page.evaluate(async ({path,context,clip,ayah})=>{
          const sdk=await import(path);
          const model=await sdk.prepare(Object.values(window.QURAN_DATA).map(s=>s.ayahs),new AbortController().signal,()=>{});
          const from=model.sampleClips.find(c=>c.name===clip);
          const session=await model.listen({from,backend:'cpu',pace:'fast',context,heads:sdk.headNames});
          for await(const chunk of session.chunks) if(chunk.decoded.isFinal) break;
          const heads=await session.finish();
          const ref=await model.reference.units(...ayah);
          const data=sdk.headNames.map(name=>{
            const {frames,classes,values}=heads.get(name);
            return [name,{frames,classes,values:Array.from(values)}];
          });
          return {data,ref,calibration:model.calibration.text};
        },{path:sdkPath,context,clip,ayah:cases[0].ayah});
        for(const c of cases){
          let input=c.input;
          if(c.kind!=='probe'){
            const units=Array.from(live.ref.units);
            if(c.mutation){
              const p=units.map((v,i)=>v!==1?i:null).filter(i=>i!=null)[c.mutation.unit];
              assert.equal(units[p],c.mutation.from);
              units[p]=c.mutation.to;
            }
            input={...input,units,words:Array.from(live.ref.words)};
          }
          check(c,new Map(live.data),live.calibration,input);
          passed++;
        }
      }
      assert.ok(passed);
      console.log('Live CPU vectors passed:',passed);
    } else console.log('No engine vectors for calibration '+report.calibration+' yet.');
    await page.evaluate(()=>{
      const capture=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia=async o=>{
        const stream=await capture(o);
        window.inputTrack=stream.getAudioTracks()[0];
        return stream;
      };
    });
    await click('btnTasmiStartStop');
    await page.waitForFunction(()=>window.inputTrack?.readyState==='live' || document.getElementById('tasmiErrorBox').textContent.trim());
    assert.equal((await error()).trim(),'');
    await page.waitForFunction(()=>parseInt(document.querySelector('#tasmiMeterFill').style.width)>0);
    await click('btnTasmiStartStop');
    await page.waitForFunction(()=>window.inputTrack.readyState==='ended' && document.querySelector('#tasmiSummaryCard').style.display!=='none');
    assert.equal((await error()).trim(),'');
    const diag=await page.evaluate(async path=>{
      const client=await (await import(path)).client();
      const {sdk,key,config,model,backend,microphone,lastError,droppedChunks}=await client.diagnose();
      return {sdk,key,config,model,backend,microphone,lastError,droppedChunks};
    },sdkPath);
    console.log('Diagnosis:',diag);
    assert.ok(diag.model.verified && diag.key.accepted && diag.config==='fresh' && !diag.lastError);
  }finally{await browser.close();}
}
server.listen(0,'127.0.0.1',()=>run().catch(e=>{console.error(e.message.replace(/ql[aks]_v1_[\w.-]+/g,'[redacted]'));process.exitCode=1;}).finally(()=>server.close()));
