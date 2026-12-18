// Quran Lab returns cumulative phone tokens. Word positions belong to this app,
// not to the SDK. Keep the phone index in memory only for the open model.
const modelVersion='4.0.0';
const hosts = ['web.quranlab.ai', 'web2.quranlab.ai'];
const failure = code => Object.assign(new Error(code), {code});
let loading;
function loadSDK() {
  if (window.QuranLab?.api === 4) return Promise.resolve(window.QuranLab);
  if (!loading) loading = (async () => {
    for (const host of hosts) {
      const loaded = await new Promise(resolve => {
        const script = document.createElement('script');
        script.crossOrigin = 'anonymous';
        script.src = 'https://' + host + '/4/loader.js';
        script.onload = () => resolve(true);
        script.onerror = () => { script.remove(); resolve(false); };
        document.head.appendChild(script);
      });
      if (loaded && window.QuranLab?.api === 4) return window.QuranLab;
    }
    throw failure('needs_connection');
  })().finally(() => { loading = null; });
  return loading;
}

// One code unit per phone. Dropping word bars allows for joined recitation.
function phone(id, vocab) {
  return id === vocab.blank || id === vocab.wordBar ? '' : String.fromCharCode(id + 1);
}

export async function indexReference(model, counts, signal, progress) {
  const { reference, tokens } = model;
  if (!reference?.words) throw failure('reference_missing');
  await reference.fetch();
  const ayahs = [];
  counts.forEach((count, i) => {
    for (let a = 1; a <= count; a++) ayahs.push([i + 1, a]);
  });
  const offsets = new Map(), words = [], parts = [];
  let length = 0;
  // Batch cross-frame calls without queuing the entire Quran on the phone.
  for (let i = 0; i < ayahs.length; i += 48) {
    signal.throwIfAborted();
    const batch = ayahs.slice(i, i + 48);
    const rows = await Promise.all(batch.map(([s, a]) => reference.words(s, a)));
    rows.forEach((row, j) => {
      const [surah, ayah] = batch[j];
      if (!row.length) throw failure('reference_missing');
      offsets.set(surah + ':' + ayah, length);
      const verse=globalThis.QURAN_DATA?.[surah]?.verses?.[ayah-1];
      const wasl=verse?.num===ayah && /^\s*ٱ/u.test(verse.text) && tokens.name?.(row[0].units[0])==='ء';
      row.forEach(({ units }, k) => {
        const text = units.map(id => phone(id, tokens)).join('');
        parts.push(text);
        words.push({ surah, ayah, word:k+1, start:length, end:length+text.length, wasl:k===0 && wasl });
        length += text.length;
      });
    });
    progress((i + batch.length) / ayahs.length);
  }
  const text = parts.join('');
  const at = offset => {
    let lo = 0, hi = words.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (words[mid].end <= offset) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  function range(p) {
    if (!p) return [0, length];
    const last = p.toSurah || p.surah;
    const start = offsets.get(p.surah + ':' + p.fromAyah);
    const end = offsets.get(last + ':' + (p.toAyah + 1)) ?? offsets.get((last+1) + ':1') ?? length;
    if (start == null || start >= end || p.toAyah > counts[last-1]) throw failure('reference_missing');
    return [start, end];
  }
  return {text, words, at, range, tokens};
}

// Free recitation needs one unambiguous starting point. Once found, never
// search the page or the book again during this take.
function findStart(index, tail) {
  for (let size = tail.length; size >= 9; size--) {
    const needle = tail.slice(-size);
    const hit = index.text.indexOf(needle);
    if (hit < 0) continue;
    const other = index.text.indexOf(needle, hit + 1);
    const word = index.at(hit + size - 1);
    if (other >= 0 && index.at(other + size - 1) !== word) return -2;
    return index.words[word].end === hit + size ? word : -1;
  }
  return -1;
}

// Navigation only. A mismatch holds the last position; it is never an
// error verdict. Retrying the pending word needs no microphone restart.
// Compare settled sounds for locating a word. The assessment engine does
// not use this comparison. Allow one changed sound while keeping a clear ending.
function nearWordEnd(heard, reference) {
  if (heard.length<4 || reference.length<5 || heard.slice(-2)!==reference.slice(-2)) return false;
  let first=0;
  while (first<heard.length && heard[first]===reference[first]) first++;
  const a=heard.slice(first), b=reference.slice(first);
  return a===b || (a.length===b.length ? a.slice(1)===b.slice(1) :
    a.length>b.length ? a.slice(1)===b : a===b.slice(1));
}

export function track(index, passage, emit, mark, level) {
  const [start, end] = index.range(passage);
  let next = passage ? index.at(start) : null;
  let pending = '', prefix = '', processed = 0, lastState, matched = false;
  // Navigation only. The decoder can join words without emitting word bars.
  // Look ahead only from a known boundary, never from a suffix of a mismatch.
  const sounds = w => index.text.slice(w.start,w.end);
  let alternatives = [], recovery = [], anchors = [], tail = '', tailLimit = 0;
  let lastSoundEnd, lastSoundToken, lastLocked;
  function lock(at, untracked, tokenEnd=processed) {
    const word=index.words[at];
    next=at+1;
    pending=prefix='';
    matched=true;
    lastLocked=word;
    lastState='locked';
    lookAhead();
    mark?.(word,word.end,tokenEnd,untracked);
    emit({type:'position',state:'locked',observed:[{word}],untracked});
  }
  function resume(atBoundary) {
    const exact=recovery.filter(pair=>tail.endsWith(pair.text));
    if (exact.length===1) {
      lock(exact[0].i+1,index.words.slice(next,exact[0].i),lastSoundToken);
      return;
    }
    const candidates=anchors.filter(({text,competing})=>{
      if (!atBoundary) {
        // Joining can elide the onset. Require all remaining sounds and a
        // distinctive suffix before moving the cursor in a live chunk.
        const suffix=text.slice(1);
        return (tail.endsWith(text) || (suffix.length>=5 && tail.endsWith(suffix))) &&
          !competing.some(other=>other.includes(suffix));
      }
      return [text.length-1,text.length,text.length+1].some(size=>{
        const heard=tail.slice(-size);
        return nearWordEnd(heard,text) &&
          !competing.some(other=>other===heard || nearWordEnd(heard,other));
      });
    });
    if (candidates.length!==1) return;
    const [{i}]=candidates;
    lock(i,index.words.slice(next,i),lastSoundToken);
  }
  function lookAhead() {
    alternatives = [];
    recovery = [];
    anchors = [];
    tail = '';
    tailLimit = 0;
    const expected = index.words[next];
    if (level !== 'medium' || !expected || expected.end > end) return;
    const previous = index.words[next-1];
    // A gap can only be recovered inside the ayah already being followed.
    if (lastLocked?.surah!==expected.surah || lastLocked.ayah!==expected.ayah) return;
    for (let i=next+1; i<=next+2; i++) {
      const w = index.words[i];
      if (!w || w.end>end || w.surah!==expected.surah || w.ayah!==expected.ayah) break;
      const text = sounds(w);
      const following = index.words[i+1];
      if (text.length>=5) anchors.push({i,text,competing:[]});
      if (following?.ayah===w.ayah && following.surah===w.surah && following.end<=end) {
        recovery.push({i,text:text+sounds(following)});
      }
      if (text && !sounds(expected).startsWith(text) &&
          !(previous && previous.start>=start && sounds(previous)===text)) {
        alternatives.push({i,text});
      }
    }
    // A pair can restore the cursor after unclear sounds. Ignore pairs that
    // could also belong to another position in the same local window.
    recovery = recovery.filter(candidate=>{
      for (let i=Math.max(0,next-1); i<=next+2; i++) {
        if (i===candidate.i) continue;
        const w=index.words[i], following=index.words[i+1];
        if (w?.surah!==expected.surah || w.ayah!==expected.ayah ||
            following?.surah!==expected.surah || following.ayah!==expected.ayah) continue;
        if (sounds(w)+sounds(following)===candidate.text) return false;
      }
      return true;
    });
    for (const anchor of anchors) {
      for (let i=Math.max(0,next-1); i<=next+2; i++) {
        const other=index.words[i];
        if (i!==anchor.i && other?.surah===expected.surah && other.ayah===expected.ayah) {
          anchor.competing.push(sounds(other));
        }
      }
    }
    tailLimit=Math.max(0,...recovery.map(pair=>pair.text.length),...anchors.map(a=>a.text.length+1));
  }
  lookAhead();
  function wait(state) {
    if (state !== lastState) emit({type:'position',state,observed:[],expected:index.words[next]});
    lastState = state;
  }
  return decoded => {
    const n = decoded.isFinal ? decoded.tokens.length : decoded.settled;
    if (!n || n < processed) return false;
    while (processed < n) {
      const {id,firstMs,lastMs} = decoded.tokens[processed++];
      const sound = phone(id, index.tokens);
      if (!sound) {
        if (id===index.tokens.wordBar && tail) resume(true);
        if (level==='medium' && lastState==='lost' && id===index.tokens.wordBar) {
          pending = prefix = '';
          lookAhead();
        }
        continue;
      }
      if (tail && firstMs-lastSoundEnd>=240) resume(true);
      lastSoundEnd=lastMs;
      lastSoundToken=processed;
      let untracked;
      matched = false;
      if (next == null) {
        pending = (pending + sound).slice(-30);
        const first = findStart(index, pending);
        if (first < 0) {
          wait(first === -2 ? 'ambiguous' : 'acquiring');
          continue;
        }
        next = first;
      } else {
        const word = index.words[next];
        if (!word || word.end > end) return false;
        const target = sounds(word);
        pending = (pending + sound).slice(-target.length);
        if (tailLimit) tail = (tail + sound).slice(-tailLimit);
        // At a joined verse boundary the decoder can omit the glottal
        // onset of alif wasl. Still require the rest of this exact word.
        const joined=word.wasl && word.start>start && pending.endsWith(target.slice(1));
        if (pending !== target && !joined) {
          if (alternatives.length) {
            prefix += sound;
            alternatives = alternatives.filter(a=>a.text.startsWith(prefix));
          }
          if (alternatives.length===1 && alternatives[0].text===prefix) {
            const candidate=alternatives[0].i;
            untracked = index.words.slice(next,candidate);
            next = candidate;
          } else {
            resume(false);
            if (!matched && !alternatives.length && !target.startsWith(pending)) wait('lost');
            continue;
          }
        }
      }
      lock(next,untracked);
    }
    if (decoded.isFinal && tail) resume(true);
    return matched;
  };
}

const key = globalThis.document?.querySelector('meta[name="quranlab-web-key"]')?.content;
export const headNames = ['log_probs','inter1_log_probs','timing_log_probs','attr_qalqalah','gem'];
let connecting, download, model, index, progress, bytes;
export async function client() {
  if (!key) throw failure('missing_key');
  if (!connecting) {
    connecting = loadSDK().then(sdk => sdk.TajweedClient.create({key,appVersion:'3.7.8'}))
      .catch(error => { connecting=null; throw error; });
  }
  return connecting;
}

export async function prefetch() {
  if (localStorage.getItem('quranlab_removed') || model) return;
  if (!download) {
    download=client().then(c=>c.prefetch({version:modelVersion,onProgress(p) {
      bytes=p;
      progress?.(p);
    }})).finally(()=>{ download=null; });
  }
  return download;
}

export async function prepare(counts,signal,notify) {
  localStorage.removeItem('quranlab_removed');
  const c=await client();
  signal.throwIfAborted();
  progress=p=>notify({stage:'model',fraction:p.bytesTotal?p.bytesDone/p.bytesTotal:0,total:p.bytesTotal});
  try {
    if (bytes) progress(bytes);
    if (download) await download;
    signal.throwIfAborted();
    model ??= await c.model(modelVersion);
    notify({stage:'model',fraction:1,fromCache:true});
    signal.throwIfAborted();
    if (!index && model.reference) {
      index=await indexReference(model,counts,signal,fraction=>notify({stage:'reference',fraction}));
    }
    signal.throwIfAborted();
    notify({stage:'reference',fraction:1});
    notify({stage:'warmup',fraction:1});
    return model;
  } finally { progress=null; }
}

export async function clearModel() {
  const c=await client();
  localStorage.setItem('quranlab_removed','1');
  await download?.catch(()=>{});
  if (model) await model.close();
  model=null;
  index=null;
  bytes=null;
  await c.removeModels();
}

export async function stored() {
  if (!connecting) return null;
  return (await (await client()).storage()).models.filter(m=>m.version===modelVersion);
}

// Position matching is used for navigation and take boundaries only.
// A review requires a complete ayah with a stop, never a live chunk.
export function ruleInput(table, key, ref) {
  const row=table.verses[key];
  let checksum=0;
  for(const id of ref.units) if(id!==1) checksum=(Math.imul(checksum,31)+id)>>>0;
  if(!row || row[0]!==checksum) return null;
  const lengthening=[],geminate=[],sources={madd:{},gemination:{},qalqalah:{}};
  for(let j=0;j<row[1].length;j+=2){
    const unit=row[1][j], [cls,scoring,id]=table.patterns[row[1][j+1]];
    lengthening.push({unit,class:cls,scoring});
    sources.madd[unit]=table.rules[id];
  }
  for (const [idx,type] of [[2,'gemination'],[3,'qalqalah']]) {
    for(let j=0;j<row[idx].length;j+=2) {
      const unit=row[idx][j];
      if(idx===2) geminate.push(unit);
      sources[type][unit]=table.rules[row[idx][j+1]];
    }
  }
  return {input:{units:ref.units,words:ref.words,lengthening,geminate},sources};
}

// The calibration's strict set is strict about evidence (fewest alerts).
// Only sites have a third preset. Duration checks stop at balanced.
export function flags(result,ref,ctx,level='normal') {
  const duration = level==='medium' || level==='strict' ? 'balanced' : 'strict';
  const preset = level==='strict' ? 'sensitive' : duration;
  const out=[];
  for(const site of result.sites) {
    const cls=(site.flagged[preset] ?? site.flagged.strict).site_class;
    if(cls) out.push({cls,i:site.i,word:site.word+1,expected:site.window,alternative:site.classes[cls].alternative});
  }
  for(const [cls,items] of [['madd',result.madd.items],['gemination',result.gemination],['qalqalah',result.qalqalah]]) {
    for(const x of items) {
      if (!x.flagged[duration]) continue;
      const source=ref.sources[cls][x.i];
      out.push({cls,i:x.i,word:result.path_word[x.i]+1,
        rule:x.aared_at_stop && source?.id!=='R189_AARED'?null:source,
        experimental:ctx[cls].status!=='validated',
        scoring:x.scoring,count:x.count?.[duration]});
    }
  }
  return out;
}

// Each entry point must agree with the reference. A silence detector only
// separates recordings. It never contributes to the feedback scores.
export function splitTake(index,passage,decoded,quiet,level) {
  if(!decoded?.isFinal || !index) return [];
  const runs=[];
  const tokens=decoded.tokens;
  const advance=track(index,passage,()=>{},(w,hit,n,untracked)=>{
    const token=tokens[n-1];
    if(!w || token.id===index.tokens.wordBar) return;
    let run=runs.at(-1);
    if(!run || run.surah!==w.surah || run.ayah!==w.ayah){
      const bounds=index.range({surah:w.surah,fromAyah:w.ayah,toAyah:w.ayah});
      const entry=hit-bounds[0];
      run={surah:w.surah,ayah:w.ayah,bounds,first:n-entry,end:null,complete:false};
      runs.push(run);
    }
    if(untracked) run.gap=true;
    if(hit===run.bounds[1]) {run.end=n;run.complete=!run.gap;}
  },level);
  advance(decoded);
  const segments=[];
  let from=0;
  for(let i=0;i<runs.length;i++){
    const run=runs[i],next=runs[i+1];
    const endToken=tokens[run.end-1];
    let to=null;
    if(next && endToken){
      const after=tokens.slice(run.end).find(t=>t.id!==index.tokens.wordBar);
      // V4 may peak on the final consonant after acoustic silence begins.
      // Cut only within the intersection of a real pause and the space
      // between the last and next settled sounds, on a 40 ms frame.
      if(after) {
        for(const [a,b] of quiet) {
          if(b-a<240 || a>=after.firstMs) continue;
          const left=Math.max(a,endToken.lastMs+40);
          const right=Math.min(b,after.firstMs-40);
          if(right-left<120) continue;
          to=Math.round((left+right)/80)*40;
          break;
        }
      }
    } else if(!next && run.end && tokens.slice(run.end).every(t=>t.id===index.tokens.wordBar)) {
      to=Infinity;
    }
    const previous=runs[i-1];
    const start=previous?.end || 0;
    const bars=tokens.slice(start,Math.max(start,run.first+1)).filter(t=>t.id===index.tokens.wordBar).length;
    if(from!=null && to!=null && to>from && run.complete && Math.abs(run.first-start-bars)<=1) {
      segments.push({surah:run.surah,ayah:run.ayah,from,to});
    }
    from=to;
  }
  return segments;
}

// Infer quiet intervals relative to this input's noise floor. Retain one
// energy value per 20 ms, never microphone samples. These cuts are for
// segmentation only and cannot produce a recitation warning.
function levels() {
  const power=[];
  let energy=0, count=0;
  return {
    get quiet() {
      if(!power.length)return [];
      const sorted=power.slice().sort((a,b)=>a-b);
      const floor=sorted[Math.floor(sorted.length*0.15)];
      const speech=sorted[Math.floor(sorted.length*0.9)];
      const cutoff=Math.max(0.000032,Math.min(speech/8,floor*5));
      const quiet=[];
      power.forEach((value,i)=>{
        if(value>cutoff) return;
        const at=i*20, last=quiet.at(-1);
        if(last && at-last[1]<=40)last[1]=at+20;
        else quiet.push([at,at+20]);
      });
      return quiet;
    },
    push(samples,rate) {
      const frame=Math.round(rate/50);
      for(const sample of samples) {
        energy+=sample*sample;
        if(++count<frame) continue;
        power.push(energy/count);
        energy=count=0;
      }
    }
  };
}

// Keep final evaluation off the rendering thread, especially on mobile.
async function evaluate(heads, context, input, {from,to}, optIn) {
  const data=new Map(headNames.map(name=>{
    const head=heads.get(name);
    const {classes,frameMs}=head;
    const first=Math.floor(from/frameMs), last=Math.min(head.frames,Math.ceil(to/frameMs));
    const values=head.values.slice(first*classes,last*classes);
    return [name,{values,frames:last-first,classes}];
  }));
  const worker=new Worker(new URL('./tasmi-feedback.js?v=3.6.6',import.meta.url),{type:'module'});
  try {
    return await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(failure(data.error)):resolve(data);
      worker.onerror=()=>reject(failure('feedback_failed'));
      worker.postMessage([data,model.calibration.text,context,input,optIn],[...data.values()].map(h=>h.values.buffer));
    });
  } finally { worker.terminate(); }
}

export function take({passage,level,emit,heard,warsh,onEnded,experimentalQalqalah}) {
  const positions=[],meter=levels(),checked=[],completed=new Set();
  let finalDecode;
  const follow=index && track(index,passage,e=>{
    const w=e.observed[0]?.word;
    if(w) positions.push(w);
    emit(e);
  }, (word,hit)=>{
    if(hit!==word.end)return;
    const end=index.range({surah:word.surah,fromAyah:word.ayah,toAyah:word.ayah})[1];
    if(hit===end)completed.add(word.surah+':'+word.ayah);
  },level);
  const mistakes=[];
  const context=model.defaultContext;
  let session, reading, ending, failureReason, closed=false;
  function start(sampleRate) {
    session=model.session({context,sampleRate,heads:headNames,onEvent(e) {
      if(e.type==='ended' && !closed) {
        failureReason=e.error;
        onEnded?.(e.error);
      }
    }});
    reading=(async()=>{
      for await (const {decoded} of session.chunks) {
        if (closed && !ending) break;
        heard(decoded);
        follow?.(decoded);
        if(decoded.isFinal) finalDecode=decoded;
      }
    })().catch(e=>{ failureReason=e; if (!closed) onEnded?.(e); });
  }
  async function end() {
    if (!session) return;
    closed=true;
    const heads=await session.finish();
    await reading;
    if(failureReason) throw failureReason;
    const recognized=positions.filter(w=>completed.has(w.surah+':'+w.ayah));
    const first=recognized[0], last=recognized.at(-1);
    if (!first) return;
    if (recognized.every(w=>w.surah===first.surah && w.ayah>=first.ayah && w.ayah<=last.ayah)) {
      session.reportRecited(first.surah,first.ayah,last.ayah);
    }
    if(warsh || !model.calibration || !finalDecode) return;
    const segments=splitTake(index,passage,finalDecode,meter.quiet,level);
    if(!segments.length)return;
    const {default:table}=await import('./tasmi-rules.js?v=3.6.6');
    const ctx=model.calibration.context(context);
    if(!ctx || !Object.values(ctx.sites).some(rule=>rule.status==='validated'))return;
    const optIn=experimentalQalqalah ? ['qalqalah'] : [];
    for(const segment of segments) {
      const {surah,ayah}=segment;
      const key=surah+':'+ayah;
      const ref=ruleInput(table,key,await model.reference.units(surah,ayah));
      if(!ref)continue;
      let result;
      try {result=await evaluate(heads,context,ref.input,segment,optIn);}
      catch(error){if(error.code==='incomplete_take')continue; throw error;}
      checked.push(key);
      const names=ids=>ids.map(id=>model.tokens.name(id)).join(' ') || '∅';
      for (const flag of flags(result,ref,ctx,level)) {
        const {cls,word,i}=flag;
        const warning={...flag,type:'checker',state:'confirmed',id:[key,i,cls].join('-'),
          location:{surah,ayah,word},errorClass:cls};
        if(flag.expected) {
          warning.expected=names(flag.expected);
          warning.alternative=names(flag.alternative);
        }
        mistakes.push(warning);
        emit(warning);
      }
    }
  }
  return {
    start,
    pushAudio(samples,sampleRate) {
      if (!session) start(sampleRate);
      if (failureReason) throw failureReason;
      meter.push(samples,sampleRate);
      session.push(samples);
    },
    end() { return ending ??= end(); },
    mistakes:()=>mistakes,
    get checked() {return checked.length>0;},
    get checkedAyahs() {return checked;},
    get completedAyahs() {return completed;},
    dispose() {
      if(!closed && session) void session.cancel().catch(()=>{});
      closed=true;
    }
  };
}

export async function listen(take, {onLevel,onError}, signal) {
  const mic=await window.QuranLab.Microphone.open();
  let stopped=false;
  try {
    signal.throwIfAborted();
    take.start(mic.sampleRate);
  } catch(error) { mic.close(); throw error; }
  void (async()=>{
    for await(const samples of mic.samples()) {
      if(stopped) return;
      let power=0;
      for (const x of samples) power+=x*x;
      onLevel(10*Math.log10(power/samples.length+1e-12));
      take.pushAudio(samples,mic.sampleRate);
    }
    if(!stopped) onError(failure('microphone_unavailable'));
  })().catch(error=>{if(!stopped) onError(error);});
  return {stop() {
    stopped=true;
    mic.close();
    return take.end();
  }};
}

// Local development self-test. Only public sample output, never mic audio.
export async function sample() {
  const c=await client();
  model ??= await c.model(modelVersion);
  if(!model.sampleClips.length) throw failure('sample_unavailable');
  const session=await model.listen({from:model.sampleClips[0],backend:'cpu',pace:'fast',heads:headNames});
  let text;
  for await(const {decoded} of session.chunks) if(decoded.isFinal) text=decoded.text;
  if(!text) throw failure('missing_sample_output');
  const {sdk,key,config,backend,microphone,lastError,model:verified}=await c.diagnose();
  const result={text,sdk,key,config,backend,microphone,lastError,model:verified,calibration:model.calibration?.sha256};
  const box=document.createElement('pre');
  box.id='quranlabSample';
  box.dir='ltr';
  box.textContent=JSON.stringify(result,null,2);
  document.getElementById('tasmiPanel').prepend(box);
  console.info('[Quran Lab]',box.textContent);
}
