// Whole-take feedback per https://sdk.quranlab.ai/docs/engine.
// Positions in the reference path are zero-based, excluding word boundaries.
const vowel = id => id >= 31 && id <= 36;
const sets = (keys, fn) => Object.fromEntries(keys.map(k => [k, fn(k)]));
const durationSets = ['strict', 'balanced'];
const neg = -Infinity;
function add(a, b) {
  if (a === neg || b === neg) return Math.max(a, b);
  return Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a-b)));
}

// Full CTC prefix/suffix tables. Each edit reuses the unchanged states and
// sums over the first frame entering the suffix, including repeated letters.
function likelihood({frames, classes, values}, path, foldBar) {
  const size = 2*path.length+1;
  const table = () => new Float64Array((frames+1)*size).fill(neg);
  const forward = table(), backward = table();
  const blank = Float64Array.from({length:frames}, (_, t) => {
    const p = t*classes;
    return foldBar ? add(values[p], values[p+1]) : values[p];
  });
  const labels = Array.from({length:size}, (_, j) => j%2 ? path[j>>1] : 0);
  forward[0] = 0;
  backward[frames*size+size-1] = 0;
  for (let t = 0; t < frames; t++) {
    const r = frames-1-t;
    for (let j = 0; j < size; j++) {
      const k = size-1-j, a = t*size+j, b = (r+1)*size+k;
      let x = forward[a], y = backward[b];
      if (j) { x = add(x, forward[a-1]); y = add(y, backward[b+1]); }
      if (j >= 2 && labels[j] !== labels[j-2]) x = add(x, forward[a-2]);
      if (j >= 2 && labels[k] !== labels[k+2]) y = add(y, backward[b+2]);
      forward[a+size] = x + (labels[j] ? values[t*classes+labels[j]] : blank[t]);
      backward[b-size] = y + (labels[k] ? values[r*classes+labels[k]] : blank[r]);
    }
  }
  const base = add(forward.at(-1), forward.at(-2));
  if (!Number.isFinite(base)) throw new RangeError('incomplete_take');
  return (i, k, id) => {
    let unit = neg, gap = neg, total = neg;
    for (let t = 0; t <= frames; t++) {
      const p = t*size+2*i;
      const left = i ? forward[p-1] : neg;
      const stop = id ? gap : forward[p];
      const last = id ? unit : left;
      if (t === frames) {
        if (k === path.length) total = add(stop,last);
        break;
      }
      if (k < path.length) {
        const before = path[k] === (id || path[i-1]) ? stop : add(last,stop);
        total = add(total, before + backward[t*size+2*k+1]);
      }
      if (id) {
        gap = add(gap, unit) + blank[t];
        const enter = id === path[i-1] ? forward[p] : add(left,forward[p]);
        unit = add(unit,enter) + values[t*classes+id];
      }
    }
    return total-base;
  };
}

function align({frames, classes, values}, path, words) {
  const labels = [0], state = [];
  for (let i=0;i<path.length;i++) {
    if (i && words[i-1] !== words[i]) labels.push(0);
    state.push(labels.length);
    labels.push(path[i]);
  }
  labels.push(0);
  const n = labels.length, moves = new Uint8Array(n*frames);
  let prev = new Float64Array(n).fill(neg), next = prev.slice();
  prev[0] = 0;
  for (let t=0;t<frames;t++) {
    for (let j=0;j<n;j++) {
      let best = prev[j], move = 0;
      if (j && prev[j-1] > best) { best = prev[j-1]; move=1; }
      if (j>=2 && !labels[j-1] && prev[j-2] > best) { best=prev[j-2]; move=2; }
      next[j] = best+values[t*classes+labels[j]];
      moves[t*n+j]=move;
    }
    [prev,next]=[next,prev];
  }
  let j = prev[n-1] >= prev[n-2] ? n-1 : n-2;
  const spans = labels.map(() => [frames,0]);
  for (let t=frames-1;t>=0;t--) {
    spans[j][0]=t;
    spans[j][1] ||= t+1;
    j -= moves[t*n+j];
  }
  return state.map((s,i) => [i,...spans[s]]);
}

function durations(heads, ctx, input, path, spans, enabled) {
  const lengths = spans.map(([,a,b]) => b-a);
  const short = lengths.filter((_,i) => path[i]>=31 && path[i]<=33).sort((a,b)=>a-b);
  const mid = short.length>>1, m = ctx.madd;
  const median = short.length < m.min_short_vowels ? null : (short[mid]+short[(short.length-1)>>1])/2;
  const entries = new Map(input.lengthening.map(x=>[x.unit,x]));
  const items = [], qalqalah = [], gemination = [];
  function mean(head,a,b) {
    const {values,frames,classes} = heads.get(head);
    b = Math.min(frames,b);
    if (a>=b) return null;
    let sum=0;
    for (let j=a;j<b;j++) sum+=values[j*classes+1]+(head==='gem'?0:values[j*classes+2]);
    return sum/(b-a);
  }
  const low = (name,p) => sets(durationSets, s => enabled(name,ctx[name]) && p!=null &&
    p < (ctx[name].preset_tau?.[s] ?? ctx[name].tau));
  for (const [i,a,b] of spans) {
    const id=path[i], next=path[i+1];
    const entry=entries.get(i);
    const stop=i===path.length-2 && id>=34 && id<=36 && next>=2 && next<=29 && (!entry || entry.class==='fixed2');
    if (entry || stop) {
      const cls=stop?'free':entry.class, scoring=stop?[2,4,6]:entry.scoring;
      const ratio=median ? lengths[i]/median : null;
      const count=sets(durationSets, s => {
        if (ratio==null) return null;
        const cut=m.preset_cuts?.[s]?.[cls] ?? m.cuts[cls] ?? m.preset_cuts?.[s]?.free ?? m.cuts.free;
        return ratio<cut['2|4']?2:ratio<Math.max(cut['2|4'],cut['4|6'])?4:6;
      });
      const flagged=sets(durationSets, s => count[s]!=null && enabled('madd',m) &&
        (cls!=='lazim' || enabled('lazim',m.cuts.lazim)) && !scoring.includes(count[s]));
      items.push({i,class:cls,scoring,aared_at_stop:stop,ratio,count,flagged});
    }
    if ([3,6,9,17,22].includes(id) && !vowel(next)) {
      const p_burst=mean('attr_qalqalah',b+2,b+14);
      qalqalah.push({i,p_burst,flagged:low('qalqalah',p_burst)});
    }
    if (input.geminate.includes(i)) {
      const p_held=mean('gem',a,Math.max(a+1,b));
      gemination.push({i,p_held,flagged:low('gemination',p_held)});
    }
  }
  return {madd:{short_vowel_median_frames:median,items}, qalqalah, gemination};
}

// Called once on final heads. Never use partial chunks or a decoded-text
// difference to flag a learner. Only validated checks are enabled by default.
export function evaluateTake(heads, calibration, context, input, optIn=[]) {
  const cal=JSON.parse(calibration), ctx=cal.contexts[context];
  const enabled=(name,rule) => rule?.status==='validated' ||
    (['experimental','unverified'].includes(rule?.status) && optIn.includes(name));
  const path=[], path_word=[];
  input.units.forEach((id,i)=>{
    if (id!==1) { path.push(id); path_word.push(input.words[i]); }
  });
  const A=likelihood(heads.get('log_probs'),path,false);
  const B=likelihood(heads.get('inter1_log_probs'),path,true);
  const {a,clip:[lo,hi]}=ctx.fusion;
  const clip=x=>Math.max(lo,Math.min(hi,x));
  const sites=[], words=[];
  const presets=Object.keys(cal.presets);
  const must_flag=sets(presets,()=>[]);
  // A single edit has the same likelihood in a site and in its word.
  let cache = new Map();
  function edits(start,end,wordMode) {
    const window=path.slice(start,end), best={};
    let winner;
    function consider(cls,i,k,id) {
      if (!id && wordMode && window.length===1) return;
      const key=(i*2+Number(i===k))*64+id;
      let scores=cache.get(key);
      if (!scores) {
        const x=A(i,k,id), y=B(i,k,id), weight=a[cls] ?? a.default;
        const result=weight*x+(1-weight)*y;
        scores={llr_log_probs:clip(x),llr_inter1:clip(y),fused:Number.isNaN(result)?lo:clip(result)};
        cache.set(key,scores);
      }
      if (!best[cls] || scores.fused>best[cls].fused) {
        const alternative=window.slice();
        alternative.splice(i-start,k-i,...(id?[id]:[]));
        best[cls]={...scores,alternative};
      }
      if (!winner || scores.fused>winner.fused) winner={class:cls,fused:scores.fused};
    }
    for (let i=start;i<end;i++) {
      const id=path[i], v=vowel(id);
      for (let other=v?31:2;other<=(v?36:30);other++) {
        if (id===other) continue;
        const cls=!v?'cons_sub':Math.abs(id-other)!==3?'vowel_sub':id<34?'short_to_long':'long_to_short';
        consider(cls,i,i+1,other);
      }
      consider(v?'vowel_del':'cons_del',i,i+1,0);
      if (!v && (i+1===end || !vowel(path[i+1]))) {
        for(let id=31;id<=36;id++) consider('vowel_ins',i+1,i+1,id);
      }
    }
    return {window,best,winner};
  }
  for (let first=0;first<path.length;) {
    const word=path_word[first];
    let end=first+1;
    while (end<path.length && path_word[end]===word) end++;
    cache.clear();
    for (let i=first;i<end;i++) {
      if (path[i]<2 || path[i]>29) continue;
      const {window,best}=edits(i,i+(vowel(path[i+1])?2:1),false);
      const flagged=sets(presets,s=>{
        const classes=cal.classes.filter(k=>best[k] && enabled(k,ctx.sites[k]) &&
          best[k].fused>ctx.sites[k].thresholds[s]);
        const site_class=classes.reduce((win,k)=>!win || best[k].fused>best[win].fused?k:win,null);
        if (site_class) must_flag[s].push([i,site_class]);
        return {classes,site_class};
      });
      sites.push({i,window,word,classes:best,flagged});
    }
    if (ctx.word) {
      const {winner}=edits(first,end,true);
      const flagged=sets(Object.keys(ctx.word.presets),s=>enabled('word',ctx.word) &&
        winner.fused>=Math.max(ctx.word.floor,ctx.word.presets[s].tau));
      words.push({word,...winner,flagged});
    }
    first=end;
  }
  const spans=align(heads.get('timing_log_probs'),path,path_word);
  return {path,path_word,sites,words,must_flag,spans,...durations(heads,ctx,input,path,spans,enabled)};
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage=({data})=>{
    try {
      const {sites,path_word,madd,gemination,qalqalah}=evaluateTake(...data);
      self.postMessage({sites,path_word,madd,gemination,qalqalah});
    } catch(error) {
      self.postMessage({error:error.message});
    }
  };
}
