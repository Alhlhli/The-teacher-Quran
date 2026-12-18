'use strict';
// Only injected by the temporary USB measurement server.
(() => {
  const params = new URLSearchParams(location.search);
  const run = Number(params.get('run'));
  if (!run) return;
  const text = params.get('tab')==='text';
  const controlledAtStart = Number(!!navigator.serviceWorker?.controller);
  let installPrompt = false;
  window.addEventListener('beforeinstallprompt',()=>{installPrompt=true;});
  let ready = 0;
  let painted = 0;
  const afterPaint = callback => requestAnimationFrame(()=>requestAnimationFrame(callback));
  if (text) document.addEventListener('quran:textrendered',()=>afterPaint(()=>{ painted=performance.now(); }),{once:true});
  document.addEventListener('quran:appready',()=>{
    ready = performance.now();
    if (!text) afterPaint(()=>{painted=performance.now()});
  },{once:true});
  window.addEventListener('load', async () => {
    for(let i=0;i<200 && (!ready || !painted);i++) await new Promise(r=>setTimeout(r,100));
    await new Promise(r=>setTimeout(r,800));
    const row = {
      run, controlledAtStart, installPrompt:Number(installPrompt), text:Number(text), visible:Number(document.visibilityState==='visible'),
      width:innerWidth, height:innerHeight, chrome:navigator.userAgent.match(/Chrome\/(\d+)/)?.[1]||0,
      fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),
      ready:Math.round(ready), painted:Math.round(painted), controlled:Number(!!navigator.serviceWorker?.controller),
      pages:document.querySelectorAll('.mushaf-real-page').length,
      cards:document.querySelectorAll('.surah-card').length
    };
    await fetch('/test-result?'+new URLSearchParams(row),{cache:'no-store'});
    if(run < 7) {
      if (run===1) await Promise.race([navigator.serviceWorker.ready,new Promise(r=>setTimeout(r,8000))]);
      location.replace('/?run='+(run+1)+(run>=4?'&tab=text&surah=1':''));
    }
  });
})();
