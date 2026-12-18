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

function editCost(a, b) {
  let prev = Uint16Array.from({length: b.length + 1}, (_, j) => j);
  let next = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    next[0] = i;
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j-1]+1, prev[j]+1, prev[j-1]+Number(a[i-1] !== b[j-1]));
    }
    [prev, next] = [next, prev];
  }
  return prev[b.length];
}

export async function indexReference(model, counts, signal, progress) {
  const { reference, tokens } = model;
  if (!reference?.words) throw failure('reference_missing');
  await reference.fetch();
  const list = [];
  counts.forEach((count, i) => {
    for (let a = 1; a <= count; a++) list.push([i + 1, a]);
  });
  const offsets = new Map(), ayahs = new Map(), words = [], parts = [];
  let length = 0;
  // Batch cross-frame calls without queuing the entire Quran on the phone.
  for (let i = 0; i < list.length; i += 48) {
    signal.throwIfAborted();
    const batch = list.slice(i, i + 48);
    const rows = await Promise.all(batch.map(([s, a]) => reference.words(s, a)));
    rows.forEach((row, j) => {
      const [surah, ayah] = batch[j];
      if (!row.length) throw failure('reference_missing');
      const ayahStart = length;
      const firstWord = words.length;
      offsets.set(surah + ':' + ayah, ayahStart);
      row.forEach(({ units }, k) => {
        const text = units.map(id => phone(id, tokens)).join('');
        parts.push(text);
        words.push({ surah, ayah, word:k+1, start:length, end:length+text.length });
        length += text.length;
      });
      const nextKey = ayah < counts[surah - 1]
        ? surah + ':' + (ayah + 1)
        : (surah < counts.length ? (surah + 1) + ':1' : null);
      ayahs.set(surah + ':' + ayah, {
        surah, ayah, start: ayahStart, end: length,
        firstWord, lastWord: words.length - 1, wordCount: row.length, nextKey
      });
    });
    progress((i + batch.length) / list.length);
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
  return {text, words, ayahs, at, range, tokens};
}

function findUnique(text, at, heard, lo, hi) {
  for (let trim = 0; trim <= 2; trim++) {
    const tail = heard.slice(0, heard.length - trim);
    for (let size = Math.min(tail.length, 30); size >= 9; size--) {
      const needle = tail.slice(-size);
      const hit = text.indexOf(needle, lo);
      if (hit < 0 || hit + size > hi) continue;
      const other = text.indexOf(needle, hit + 1);
      if (other >= 0 && other + size <= hi && at(other + size - 1) !== at(hit + size - 1)) return -2;
      return hit + size;
    }
  }
  return -1;
}

function validNextEntry(text, cur, nextInfo, firstWordEnd, heard, hit) {
  const into = hit - nextInfo.start;
  const firstLen = firstWordEnd - nextInfo.start;
  const minInto = Math.min(firstLen, Math.max(2, firstLen - 1));
  if (into < minInto || heard.length < into) return false;
  const spoken = heard.slice(-into);
  const target = text.slice(nextInfo.start, hit);
  const w1Check = Math.min(into, firstLen);
  if (editCost(spoken.slice(0, w1Check), target.slice(0, w1Check)) > Math.floor(w1Check * 0.25)) return false;
  if (editCost(spoken, target) > Math.floor(into * 0.25)) return false;
  if (text.slice(cur.start, cur.end).endsWith(spoken)) {
    const bridge = Math.min(3, cur.end - cur.start);
    if (heard.length < into + bridge) return false;
    const seam = heard.slice(-(into + bridge));
    if (editCost(seam, text.slice(cur.end - bridge, hit)) > 1) return false;
  }
  return true;
}

// A short edit-distance search around the last reliable position handles
// waqf, repetitions, unheard words and small recognition differences while
// confining progression strictly to the current ayah and sequential next ayah.
function locate(index, heard, start, end, cursor, cur, nextInfo) {
  const { text, at, words } = index;
  if (cursor == null) return findUnique(text, at, heard, start, end);
  if (heard.length < 2 || !cur) return -1;

  const curEnd = Math.min(end, cur.end);
  const nextFirstEnd = nextInfo ? Math.min(end, words[nextInfo.firstWord].end) : curEnd;

  let dpBest = -1;
  if (heard.length >= 3) {
    const sample = heard.slice(-24);
    const alignLo = Math.max(start, cursor - sample.length - 20);
    const minCand = Math.max(start, cur.start);
    const hi = Math.min(nextInfo ? nextFirstEnd : curEnd, cursor + 60);
    if (hi > alignLo && hi >= minCand) {
      let prev = new Uint16Array(hi - alignLo + 1), next = prev.slice();
      for (let i = 1; i <= sample.length; i++) {
        next[0] = i;
        for (let j = 1; j < next.length; j++) {
          next[j] = Math.min(next[j-1]+1, prev[j]+1, prev[j-1]+Number(sample[i-1] !== text[alignLo+j-1]));
        }
        [prev, next] = [next, prev];
      }
      let best = -1, cost = Infinity;
      for (let j = Math.max(1, minCand - alignLo); j < prev.length; j++) {
        const cand = alignLo + j;
        if (cand > curEnd && nextInfo && !validNextEntry(text, cur, nextInfo, nextFirstEnd, heard, cand)) continue;
        const distance = Math.abs(cand - cursor);
        const score = prev[j] + Math.min(distance / 60, 0.9);
        if (score < cost) { best = cand; cost = score; }
      }
      if (best > 0 && Math.floor(cost) <= Math.floor(sample.length * 0.23) &&
          (sample.length >= 7 || best - cursor <= sample.length + 2)) {
        if (best >= 2 && sample.slice(-2) === text.slice(best - 2, best)) return best;
        dpBest = best;
      }
    }
  }

  // Recover forward inside the same ayah after one or more unheard words.
  const firstCandidate = at(Math.max(cur.start, cursor));
  if (firstCandidate <= cur.lastWord) {
    const maxLen = Math.min(heard.length, 20, curEnd - words[firstCandidate].start);
    for (let size = maxLen; size >= 4; size--) {
      const sample = heard.slice(-size);
      const maxEdits = size >= 7 ? Math.floor(size * 0.2) : 0;
      let matchEnd = -1, matchWord = -1, bestEdits = maxEdits + 1, ambiguous = false;
      for (let wi = firstCandidate; wi <= cur.lastWord; wi++) {
        const wStart = words[wi].start;
        if (wStart + size - maxEdits > curEnd) break;
        const spanMin = Math.max(1, size - maxEdits);
        const spanMax = Math.min(curEnd - wStart, size + maxEdits);
        for (let span = spanMin; span <= spanMax; span++) {
          const hit = wStart + span;
          const targetWord = words[at(hit - 1)];
          if (size === 4 && (wStart !== targetWord.start || hit !== targetWord.end)) continue;
          if (size < 7 && hit !== targetWord.end && span < targetWord.end - targetWord.start) continue;
          const d = editCost(sample, text.slice(wStart, hit));
          if (d < bestEdits) {
            bestEdits = d;
            matchEnd = hit;
            matchWord = at(hit - 1);
            ambiguous = false;
          } else if (d === bestEdits && at(hit - 1) !== matchWord) {
            ambiguous = true;
          }
        }
      }
      if (matchEnd > 0 && !ambiguous) return matchEnd;
    }
  }
  if (dpBest > 0) return dpBest;

  // Sequential entry into the immediately following ayah when current ayah is near/at completion.
  if (nextInfo && nextInfo.start < end) {
    const nextEnd = Math.min(end, nextInfo.end);
    const firstWordLen = nextFirstEnd - nextInfo.start;
    const minEntry = Math.min(firstWordLen, Math.max(2, firstWordLen - 1));
    const maxEntry = Math.min(heard.length, 20, nextEnd - nextInfo.start);
    for (let size = maxEntry; size >= minEntry; size--) {
      if (validNextEntry(text, cur, nextInfo, nextFirstEnd, heard, nextInfo.start + size)) {
        return nextInfo.start + size;
      }
    }
    const subHit = findUnique(text, at, heard, nextInfo.start, nextEnd);
    if (subHit > 0) {
      const matchedLen = Math.min(heard.length, subHit - nextInfo.start);
      const startWord = at(subHit - Math.min(matchedLen, 9));
      const endWord = at(subHit - 1);
      const tail9 = heard.slice(-Math.min(9, heard.length));
      if (endWord > startWord && !text.slice(cur.start, cur.end).includes(tail9)) return subHit;
    }
  }

  return -1;
}

export function track(index, passage, emit, mark) {
  const [start, end] = index.range(passage);
  let cursor = passage ? start : null;
  let activeKey = passage ? passage.surah + ':' + passage.fromAyah : null;
  let maxWordInAyah = 0;
  let lastState, lastWord = -1, lastTail;
  let processed = 0, retreat = 0, previousWord;
  return decoded => {
    const n = decoded.isFinal ? decoded.tokens.length : decoded.settled;
    if (!n || n < processed) return false;
    while (processed + 1 < n) {
      processed++;
      advance(decoded, processed);
    }
    processed = n;
    return advance(decoded, n);
  };
  function advance(decoded, n) {
    const tail = decoded.tokens.slice(Math.max(0, n - 45), n).map(t => phone(t.id, index.tokens)).join('');
    if (tail === lastTail && !decoded.isFinal) return false;
    lastTail = tail;
    const cur = activeKey ? index.ayahs.get(activeKey) : null;
    const candidateNext = cur?.nextKey ? index.ayahs.get(cur.nextKey) : null;
    const canOpenNext = Boolean(
      cur && candidateNext && candidateNext.start < end && maxWordInAyah > 0 &&
      (candidateNext.surah === cur.surah
        ? cur.wordCount - maxWordInAyah <= 2
        : maxWordInAyah >= cur.wordCount)
    );
    const hit = locate(index, tail, start, end, cursor, cur, canOpenNext ? candidateNext : null);
    const state = hit === -2 ? 'ambiguous' : hit < 0 ? (cursor == null || tail.length < 9 ? 'acquiring' : 'lost') : 'locked';
    const current = hit > 0 ? index.at(hit - 1) : -1;
    // Ignore transient backwards jitter inside an ayah; require sustained repetition to step back.
    if (hit > 0 && cursor != null && cursor > hit && ++retreat < 4) return false;
    if (hit > 0) retreat = 0;
    // A single extra sound after a stop is not enough to switch ayahs.
    const candidate = index.words[current];
    if (candidate && previousWord &&
        (candidate.ayah !== previousWord.ayah || candidate.surah !== previousWord.surah) &&
        hit - candidate.start < Math.min(2, candidate.end - candidate.start)) return false;
    // Adjacent possibilities can share the onset (e.g. الرحمن / الرحيم).
    // Wait for the distinguishing sound before moving the visible pointer.
    if (cur && previousWord && candidate && candidate !== previousWord &&
        current <= cur.lastWord && hit < candidate.end) {
      const prefix = index.text.slice(candidate.start, hit);
      for (let i = current + 1; i <= Math.min(current + 2, cur.lastWord); i++) {
        const other = index.words[i];
        if (other.start + prefix.length <= other.end && index.text.startsWith(prefix, other.start)) return false;
      }
    }
    const nextIndex = cur && cur.firstWord + maxWordInAyah;
    const untracked = candidate && cur && current > nextIndex
      ? index.words.slice(nextIndex, Math.min(current, nextIndex + 3)) : undefined;
    const pendingWord = state === 'lost' && previousWord && cur
      ? (cursor < previousWord.end ? previousWord : nextIndex <= cur.lastWord ? index.words[nextIndex] : undefined)
      : undefined;
    if (candidate) {
      previousWord = candidate;
      const key = candidate.surah + ':' + candidate.ayah;
      if (key !== activeKey) {
        activeKey = key;
        maxWordInAyah = candidate.word;
      } else if (candidate.word > maxWordInAyah) {
        maxWordInAyah = candidate.word;
      }
    }
    if (hit > 0 && hit !== cursor) {
      cursor = hit;
      mark?.(index.words[current], hit, n);
    }
    if (state !== lastState || current !== lastWord) {
      emit({ type:'position', state, untracked, pendingWord, observed:current < 0 ? [] : [{word:index.words[current]}] });
      lastWord = current;
      lastState = state;
    }
    return current >= 0 && hit === index.words[current].end;
  }
}

const key = globalThis.document?.querySelector('meta[name="quranlab-web-key"]')?.content;
export const headNames = ['log_probs','inter1_log_probs','timing_log_probs','attr_qalqalah','gem'];
let connecting, download, model, index, progress, bytes;
export async function client() {
  if (!key) throw failure('missing_key');
  if (!connecting) {
    connecting = loadSDK().then(sdk => sdk.TajweedClient.create({key,appVersion:'3.8.4'}))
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

export function flags(result,ref,ctx) {
  const out=[];
  for(const site of result.sites) {
    const cls=site.flagged.strict.site_class;
    if(cls) out.push({cls,i:site.i,word:site.word+1,expected:site.window,alternative:site.classes[cls].alternative});
  }
  for(const [cls,items] of [['madd',result.madd.items],['gemination',result.gemination],['qalqalah',result.qalqalah]]) {
    for(const x of items) {
      if (!x.flagged.strict) continue;
      const source=ref.sources[cls][x.i];
      out.push({cls,i:x.i,word:result.path_word[x.i]+1,
        rule:x.aared_at_stop && source?.id!=='R189_AARED'?null:source,
        experimental:ctx[cls].status!=='validated',
        scoring:x.scoring,count:x.count?.strict});
    }
  }
  return out;
}

// Each entry point must agree with the reference. A silence detector only
// separates recordings. It never contributes to the feedback scores.
export function splitTake(index,passage,decoded,quiet) {
  if(!decoded?.isFinal || !index) return [];
  const runs=[];
  let offset=0;
  const tokens=decoded.tokens;
  const advance=track(index,passage,()=>{},(w,hit,n)=>{
    const token=tokens[n-1];
    if(!w || token.id===index.tokens.wordBar) return;
    let run=runs.at(-1);
    if(!run || run.surah!==w.surah || run.ayah!==w.ayah){
      const bounds=index.range({surah:w.surah,fromAyah:w.ayah,toAyah:w.ayah});
      const entry=hit-bounds[0];
      run={surah:w.surah,ayah:w.ayah,bounds,first:n-entry,end:null,complete:false,lastHit:hit,lastN:n};
      runs.push(run);
    } else {
      if((hit - run.lastHit) - (n - run.lastN) > 2) run.gap=true;
      run.lastHit=hit;
      run.lastN=n;
    }
    if(hit===run.bounds[1]) {run.end=n;run.complete=!run.gap;}
    else if(run.complete && hit<run.bounds[1]-2) run.complete=false;
    offset=n;
  });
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
    } else if(!next && run.end===offset && run.end && tokens.slice(run.end).every(t=>t.id===index.tokens.wordBar)) {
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
  const worker=new Worker(new URL('./tasmi-feedback.js?v=3.8.0',import.meta.url),{type:'module'});
  try {
    return await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(failure(data.error)):resolve(data);
      worker.onerror=()=>reject(failure('feedback_failed'));
      worker.postMessage([data,model.calibration.text,context,input,optIn],[...data.values()].map(h=>h.values.buffer));
    });
  } finally { worker.terminate(); }
}

export function take({passage,emit,heard,warsh,onEnded,experimentalQalqalah}) {
  const positions=[],meter=levels(),checked=[],completed=new Set();
  let finalDecode;
  const follow=index && track(index,passage,e=>{
    const w=e.observed[0]?.word;
    if(w) {
      const prev=positions.at(-1);
      if(prev && (prev.surah!==w.surah || prev.ayah!==w.ayah)) {
        completed.add(prev.surah+':'+prev.ayah);
      }
      positions.push(w);
    }
    emit(e);
  }, (word,hit)=>{
    if(hit!==word.end)return;
    const end=index.range({surah:word.surah,fromAyah:word.ayah,toAyah:word.ayah})[1];
    if(hit===end)completed.add(word.surah+':'+word.ayah);
  });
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
    const segments=splitTake(index,passage,finalDecode,meter.quiet);
    if(!segments.length)return;
    const {default:table}=await import('./tasmi-rules.js?v=3.8.0');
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
      for (const flag of flags(result,ref,ctx)) {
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
