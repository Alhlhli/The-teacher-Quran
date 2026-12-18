'use strict';
const assert=require('node:assert/strict');
const {track,indexReference,splitTake}=require('../js/tasmi-v4.js');
const {followTilawa}=require('../js/tasmi-follow.js');
const {cases}=require('./fixtures/quranlab-4.0.0.json');

async function run(){
  const verse=cases[0].input;
  const rows=[];
  verse.units.forEach((id,i)=>{
    if(id!==1) (rows[verse.words[i]]??={units:[]}).units.push(id);
  });
  const model={
    tokens:{blank:0,wordBar:1},
    reference:{fetch:async()=>{},words:async()=>rows}
  };
  const build=(counts,signal=new AbortController().signal)=>indexReference(model,counts,signal,()=>{});
  const index=await build([1,1]);
  const events=[];
  const passage={surah:2,fromAyah:1,toAyah:1};
  const observe=track(index,passage,event=>events.push(event));
  const tokens=verse.units.map(id=>({id}));
  observe({tokens,settled:0});
  assert.equal(events.length,0);
  assert.equal(observe({tokens:tokens.slice(0,-2),isFinal:true}),false);
  assert.equal(observe({tokens,isFinal:true}),true);
  assert.ok(events.every(e=>e.type==='position' && e.observed.every(o=>o.word.surah===2)));
  assert.deepEqual(events.filter(e=>e.state==='locked').map(e=>e.observed[0].word.word),[1,2,3,4]);
  const free=idx=>{
    const states=[];
    track(idx,null,e=>states.push(e.state))({tokens,isFinal:true});
    return states.at(-1);
  };
  assert.equal(free(index),'ambiguous');
  assert.equal(free(await build([1])),'locked');
  // After a missing second word neither the rest of the verse nor a
  // repeated first word can advance the cursor. Retrying resumes in place.
  const first=await build([1]);
  const seenWords=[],marked=[];
  const hold=track(first,{surah:1,fromAyah:1,toAyah:1},
    e=>seenWords.push(e.observed[0]?.word.word??e.state),w=>marked.push(w.word));
  const input=[];
  function readWord(i) {
    input.push(...rows[i-1].units.map(id=>({id})));
    hold({tokens:input,settled:input.length});
  }
  [1,3,4,1].forEach(readWord);
  assert.deepEqual(seenWords,[1,'lost']);
  assert.deepEqual(marked,[1]);
  [2,3,4].forEach(readWord);
  assert.deepEqual(marked,[1,2,3,4]);
  assert.deepEqual(seenWords,[1,'lost',2,3,4]);
  // Tracking gaps must never become pronunciation flags or calibrated takes.
  for(const level of ['normal','medium','strict']) {
    for(const order of [[1,3,4],[1,4]]) {
      const log=[];
      const listen=track(first,{surah:1,fromAyah:1,toAyah:1},e=>log.push(e),null,level);
      const audio=order.flatMap(i=>rows[i-1].units.map(id=>({id})));
      listen({tokens:audio,settled:audio.length-1});
      if(order.length===2) assert.equal(log.some(e=>e.untracked),false);
      listen({tokens:audio,isFinal:true});
      assert.ok(log.every(e=>e.type==='position'));
      assert.deepEqual(log.filter(e=>e.state==='locked').map(e=>e.observed[0].word.word),level==='medium'?order:[1]);
      assert.deepEqual(log.flatMap(e=>(e.untracked||[]).map(w=>w.word)),level==='medium'?[2,3].slice(0,order[1]-2):[]);
      assert.deepEqual(splitTake(first,{surah:1,fromAyah:1,toAyah:1},{tokens:audio,isFinal:true},[],level),[]);
    }
  }
  const smallModel=async units=>indexReference({...model,reference:{fetch:async()=>{},
    words:async()=>units.map(units=>({units}))}},[1],new AbortController().signal,()=>{});
  for(const [ref,input] of [
    [[[2],[3],[4],[5],[6]],[2,6]],  // too far
    [[[2],[3],[4],[4]],[2,4]],      // duplicate target
    [[[2],[3],[2],[4]],[2,2]],      // retry of last word
    [[[2],[3,4],[3],[5]],[2,3]],    // partial expected word
    [[[2],[3],[4],[5]],[2,9,4]]     // unrelated sound before candidate
  ]){
    const log=[];
    track(await smallModel(ref),{surah:1,fromAyah:1,toAyah:1},e=>log.push(e),null,'medium')(
      {tokens:input.map(id=>({id})),isFinal:true});
    assert.equal(log.filter(e=>e.state==='locked').length,1);
  }
  for (const [ids,locked] of [[[2,9,4,5],[1,4]],[[2,9,1,4],[1,3]],[[2,9,4],[1]]]) {
    const log=[];
    track(await smallModel([[2],[3],[4],[5]]),{surah:1,fromAyah:1,toAyah:1},e=>log.push(e),null,'medium')(
      {tokens:ids.map(id=>({id})),isFinal:true});
    assert.deepEqual(log.filter(e=>e.state==='locked').map(e=>e.observed[0].word.word),locked);
    assert.deepEqual(log.flatMap(e=>(e.untracked||[]).map(w=>w.word)),locked.length===2?[2]:[]);
  }
  // The live decoder can insert unclear sounds before the last word or
  // change a phone at the join. Only a distinctive anchor can resume.
  const joinedRef=await smallModel([[2,3],[4,5],[6,7,8,9,10],[11,12,13,14,15]]);
  for (const [level,spoken,expected] of [
    ['medium',[2,3,20,11,12,13,14,15],[2,3]],
    ['medium',[2,3,20,12,13,14,15],[2,3]],
    ['medium',[2,3,20,12,13,14,21],[]],
    ['strict',[2,3,20,11,12,13,14,15],[]]
  ]){
    const log=[], tokens=spoken.map(id=>({id}));
    const follow=track(joinedRef,{surah:1,fromAyah:1,toAyah:1},e=>log.push(e),null,level);
    follow({tokens,settled:tokens.length});
    follow({tokens,isFinal:true});
    assert.deepEqual(log.flatMap(e=>(e.untracked||[]).map(w=>w.word)),expected);
    assert.ok(log.every(e=>e.type==='position'));
  }
  const fastEvents=[];
  const fast=followTilawa({surah:84,fromAyah:6,toSurah:114,toAyah:6},()=>4,()=>25,
    e=>{if(e.type==='position')fastEvents.push(e.observed[0]?.word.word??e.state)});
  const pos=(word,ayah=6,surah=84)=>({surah,ayah,word});
  const move=word=>fast.receive({type:'position',state:'locked',observed:[{word}]});
  move(pos(1));
  move(pos(4));
  move(pos(1,7));
  move(pos(1,19,69));
  assert.equal(fast.relevant(pos(1,19,69)),false);
  move(pos(2));
  const wrong={type:'checker',id:'a',errorClass:'wrong_word',location:pos(3)};
  fast.receive({...wrong,state:'suspected'});
  move(pos(3));
  move(pos(4));
  fast.receive({...wrong,state:'resolved'});
  move(pos(3));
  move(pos(4));
  move(pos(1,7));
  assert.deepEqual(fastEvents,[1,'lost',2,'lost',3,4,1]);
  function tilawa(level='medium'){
    const log=[];
    const tracker=followTilawa({surah:84,fromAyah:6,toAyah:7},()=>6,()=>25,e=>log.push(e),level);
    const send=(word,extra={},props={})=>tracker.receive({type:'position',state:'locked',
      observed:[{word,per:0,...extra}],...props});
    send(pos(1));
    return {log,tracker,send};
  }
  for(const level of ['normal','medium','strict']){
    const {log,send,tracker}=tilawa(level);
    const skip={...wrong,errorClass:'omitted_word',location:pos(2),state:'suspected'};
    tracker.receive(skip);
    send(pos(2)); // the engine may report the omitted position itself
    send(pos(4));
    tracker.receive({...skip,state:'confirmed'});
    assert.deepEqual(log.filter(e=>e.state==='locked').map(e=>e.observed[0].word.word),level==='medium'?[1,4]:[1]);
    assert.deepEqual(log.filter(e=>e.type==='checker').map(e=>e.state),['suspected','confirmed']);
    assert.equal(tracker.relevant(pos(3)),level==='medium');
  }
  for (const level of ['normal','medium','strict']) {
    const {log,send,tracker}=tilawa(level);
    [2,3,4].forEach(i=>send(pos(i)));
    const omission={...wrong,errorClass:'omitted_word',location:pos(5),state:'suspected'};
    tracker.receive(omission);
    send(pos(1,8)); // never skip a whole ayah
    send(pos(1,7,85)); // never relocate to another surah
    send(pos(1,7),{},{relocated:true});
    assert.equal(log.filter(e=>e.type==='position').at(-1).state,'lost');
    send(pos(1,7));
    if (level==='medium') {
      assert.deepEqual(log.at(-1).untracked,[pos(5),pos(6)]);
      tracker.receive({...omission,state:'confirmed'});
      assert.equal(log.at(-1).state,'confirmed');
      send(pos(2,7));
      assert.deepEqual(log.at(-1).observed[0].word,pos(2,7));
    } else assert.equal(log.filter(e=>e.type==='position').at(-1).state,'lost');
  }
  const batch=tilawa();
  batch.send(pos(4),{span:{start:pos(2)}});
  assert.equal(batch.log.at(-1).state,'locked');
  assert.equal(batch.log.at(-1).untracked,undefined);
  const single=tilawa();
  single.send(pos(3));
  assert.deepEqual(single.log.at(-1).untracked,[pos(2)]);
  for(const args of [[pos(5)],[pos(3,7)],[pos(3,6,69)],[pos(3),{per:1}],[pos(3),{},{relocated:true}],[pos(3),{},{state:'ambiguous'}]]){
    const {log,send}=tilawa();
    send(...args);
    assert.equal(log.at(-1).state,'lost');
    send(pos(2));
    assert.equal(log.at(-1).state,'locked');
  }
  for(const errorClass of ['wrong_word','added_word','skipped_passage']){
    const {log,send,tracker}=tilawa();
    tracker.receive({...wrong,errorClass,state:'suspected',location:pos(2)});
    send(pos(3));
    assert.equal(log.filter(e=>e.state==='locked').length,errorClass==='wrong_word'?2:1);
    if(errorClass==='wrong_word') assert.deepEqual(log.at(-1).untracked,[pos(2)]);
  }
  // Synthetic reference for the similar passages in 84 and 69. A full
  // competing phrase must not relocate either a free or selected take.
  const sequence=id=>Array.from({length:16},(_,i)=>id+i%6);
  const shared=sequence(50), start84=sequence(20), end84=sequence(30), start85=sequence(40);
  const refs=new Map([[69,[shared,sequence(60)]],[84,[start84,shared,end84]],[85,[start85]]]);
  const cross=await indexReference({...model,reference:{fetch:async()=>{},
    words:async s=>(refs.get(s)||[sequence(70)]).map(units=>({units}))}},
    Array(85).fill(1),new AbortController().signal,()=>{});
  for(const selected of [null,{surah:84,fromAyah:1,toSurah:85,toAyah:1}]){
    const seen=[], stream=[];
    const listen=track(cross,selected,e=>{
      if(e.state==='locked')seen.push(e.observed[0].word.surah);
    });
    const say=ids=>{
      stream.push(...ids.map(id=>({id})));
      listen({tokens:stream,settled:stream.length});
    };
    say(start84);
    say(shared);
    say(sequence(60));
    say(start85);
    assert.deepEqual([...new Set(seen)],[84]);
    say(end84);
    say(start85);
    assert.deepEqual([...new Set(seen)],[84,85]);
  }
  // The model can emit its last consonant inside an already quiet interval.
  const model2={...model,reference:{fetch:async()=>{},words:async(_,a)=>a===1?rows:rows.slice(2)}};
  const pair=await indexReference(model2,[2],new AbortController().signal,()=>{});
  const timed=[...verse.units,...verse.units.slice(11)].filter(x=>x!==1).map((id,i)=>{
    const firstMs=i<21?i*200:5560+(i-21)*150;
    return {id,firstMs,lastMs:firstMs+80};
  });
  const two={surah:1,fromAyah:1,toAyah:2};
  const final={tokens:timed,isFinal:true};
  assert.deepEqual(splitTake(pair,two,final,[[3680,4420]]).map(x=>x.ayah),[1,2]);
  const afterFirst=[];
  const withTail=track(pair,two,e=>{if(e.state==='locked')afterFirst.push(e.observed[0].word)},null,'medium');
  const wrongAyahStart=[...tokens,...rows[3].units.map(id=>({id}))];
  withTail({tokens:wrongAyahStart,isFinal:true});
  assert.deepEqual(afterFirst.map(w=>w.ayah),[1,1,1,1]);
  // The gap disqualifies only the incomplete ayah, not the next whole take.
  const gapThenComplete={...final,tokens:timed.filter((_,i)=>i<9 || i>=16)};
  assert.deepEqual(splitTake(pair,two,gapThenComplete,[[3680,4420]],'medium').map(x=>x.ayah),[2]);
  assert.equal(splitTake(pair,two,final,[]).length,0);
  assert.equal(splitTake(pair,two,final,[[3680,4100]]).length,0);
  assert.equal(splitTake(pair,two,{...final,isFinal:false},[[3680,4420]]).length,0);
  await assert.rejects(build([1],AbortSignal.abort()),{name:'AbortError'});
  console.log('Medium gaps, Tilawa guards, V4 range, unsettled tail, partial word, free tracking, ambiguity and cancellation passed.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
