// Tilawa may report several words at once or relocate to a similar phrase.
// Keep the display and summary on the same sequential path.
const key = w => w && [w.surah,w.ayah,w.word].join(':');
const same = (a,b) => !!a && !!b && key(a)===key(b);

export function followTilawa(passage, wordCount, ayahCount, emit, level) {
  const medium = level==='medium';
  let next = passage ? {surah:passage.surah,ayah:passage.fromAyah,word:1} : null;
  let current, blocked, omission, waiting=false;
  const visited = new Set();
  const relevant = w => !!w && (visited.has(key(w)) || same(w,next));

  function after({surah,ayah,word}) {
    if (word<wordCount(surah,ayah)) return {surah,ayah,word:word+1};
    if (passage && surah===(passage.toSurah||passage.surah) && ayah===passage.toAyah) return null;
    if (ayah<ayahCount(surah)) return {surah,ayah:ayah+1,word:1};
    return surah<114 ? {surah:surah+1,ayah:1,word:1} : null;
  }
  function hold() {
    if (!waiting) emit({type:'position',state:'lost',observed:[],expected:blocked?.location||next});
    waiting=true;
  }
  function receive(event) {
    if (event.type==='checker') {
      if (!relevant(event.location)) return;
      if (event.state==='resolved') {
        if (blocked?.id===event.id) blocked=null;
        if (omission?.id===event.id) omission=null;
      } else if (event.state==='suspected' && (same(event.location,next)||same(event.location,current)) &&
          ['wrong_word','omitted_word','skipped_passage','added_word'].includes(event.errorClass)) {
        if (medium && event.errorClass==='omitted_word' && !blocked) {
          if (same(event.location,next)) omission={id:event.id,away:false};
        } else {
          omission=null;
          blocked=event;
          hold();
        }
      }
      emit(event);
      return;
    }
    if (event.type!=='position') return emit(event);
    const locked=event.state==='locked';
    // The basmala can remain ambiguous until well into the next verse.
    // In a selected passage only, use a continuous exact span at our cursor.
    if (passage && event.state==='ambiguous' && next) {
      const candidates=event.observed?.filter(({word,per,span})=>{
        if (word.surah!==next.surah || word.ayah!==next.ayah) return false;
        const distance=word.word-next.word;
        if (per===0 && (distance===0 || distance===1 || same(word,current))) return true;
        const start=span?.start;
        const inRun=start?.surah===next.surah && start.ayah===next.ayah && start.word<=next.word;
        return medium && inRun && (distance===0 || (omission && distance>=1 && distance<=2));
      });
      if (candidates?.length && (!medium || candidates.length===1)) {
        event={...event,state:'locked',observed:[candidates[0]]};
      }
    }
    const observed=event.observed?.[0], word=observed?.word;
    if (!word || event.state!=='locked') {
      if (current || blocked) return hold();
      return emit(event);
    }
    const start=observed.span?.start;
    const local=next && word.surah===next.surah && word.ayah===next.ayah;
    const distance=local ? word.word-next.word : 0;
    const continuousSpan=local && start?.surah===next.surah && start.ayah===next.ayah &&
      start.word<=next.word;
    const hearingNextAyah=next && current?.surah===next.surah && current.ayah===next.ayah &&
      word.surah===next.surah && word.ayah===next.ayah+1 &&
      (observed.per===0 || (omission && start?.surah===next.surah && start.ayah===next.ayah && start.word<=next.word)) &&
      (word.word===1 || (start?.surah===word.surah && start.ayah===word.ayah && start.word===1));
    const remaining=hearingNextAyah ? wordCount(next.surah,next.ayah)-next.word+1 : 0;
    const canRecover=medium && locked && !event.relocated;
    const batchedOmission=medium && !event.relocated && omission && continuousSpan && distance>=1 && distance<=3;
    const shortGap=batchedOmission || (canRecover && distance>=1 && distance<=2 &&
      (observed.per===0 || continuousSpan || (omission && distance===1)));
    const endGap=canRecover && remaining>=1 && remaining<=2;
    const bypass=blocked?.errorClass==='wrong_word' &&
      ((same(blocked.location,next) && (shortGap || endGap)) ||
       (same(blocked.location,current) && same(word,next) && canRecover && observed.per===0));
    if (bypass) blocked=null;
    if (blocked) {
      // An omission can itself produce a position at the omitted word.
      // Wait for a retry after the engine has moved away, or a resolution.
      if (!same(word,blocked.location)) {
        blocked={...blocked,away:true};
        return hold();
      }
      if (!blocked.away) return hold();
      blocked=null;
    }
    if (omission && same(word,next) && !omission.away) return;
    if (omission && !same(word,next) && !shortGap && !endGap) {
      omission.away=true;
      return hold();
    }
    if (same(word,current) && !waiting) return;
    if (current && !next && !same(word,current)) return;
    let untracked;
    if (next && !same(word,next) && !same(word,current)) {
      const continuous=!waiting && !omission && !bypass && !event.relocated && observed.per===0 && continuousSpan;
      if (continuous && (distance===1 || (shortGap && distance===2))) {
        // One exact observation can include multiple spoken words.
        for(let i=0;i<distance;i++) visited.add(key({...next,word:next.word+i}));
      } else if (shortGap || endGap) {
        const passed=Array.from({length:endGap ? remaining : distance},(_,i)=>({...next,word:next.word+i}));
        untracked=batchedOmission ? passed.slice(0,1) : passed;
        for(const w of passed) visited.add(key(w));
      } else return hold();
    }
    omission=null;
    waiting=false;
    current=word;
    visited.add(key(word));
    if (endGap) {
      // The locked span can contain several spoken words of the next ayah.
      for(let i=1;i<word.word;i++) visited.add(key({...word,word:i}));
    }
    next=after(word);
    emit(untracked ? {...event,untracked} : event);
  }
  return {receive,relevant};
}
