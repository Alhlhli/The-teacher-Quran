// Tilawa may report several words at once or relocate to a similar phrase.
// Keep the display and summary on the same sequential path.
const key = w => w && [w.surah,w.ayah,w.word].join(':');
const same = (a,b) => !!a && !!b && key(a)===key(b);

export function followTilawa(passage, wordCount, ayahCount, emit) {
  let next = passage ? {surah:passage.surah,ayah:passage.fromAyah,word:1} : null;
  let current, blocked, waiting=false;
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
      } else if (event.state==='suspected' && (same(event.location,next)||same(event.location,current)) &&
          ['wrong_word','omitted_word','skipped_passage','added_word'].includes(event.errorClass)) {
        blocked=event;
        hold();
      }
      emit(event);
      return;
    }
    if (event.type!=='position') return emit(event);
    // The basmala can remain ambiguous until well into the next verse.
    // In a selected passage only, use a continuous exact span at our cursor.
    if (passage && event.state==='ambiguous' && next) {
      const candidate=event.observed?.find(({word,per})=>per===0 &&
        word.surah===next.surah && word.ayah===next.ayah &&
        (word.word===next.word || word.word===next.word+1 || same(word,current)));
      if (candidate) event={...event,state:'locked',observed:[candidate]};
    }
    const observed=event.observed?.[0], word=observed?.word;
    if (!word || event.state!=='locked') {
      if (current || blocked) return hold();
      return emit(event);
    }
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
    if (same(word,current) && !waiting) return;
    if (current && !next && !same(word,current)) return;
    if (next && !same(word,next) && !same(word,current)) {
      const start=observed.span?.start;
      const pair=!waiting && !event.relocated && observed.per===0 &&
        word.surah===next.surah && word.ayah===next.ayah && word.word===next.word+1 &&
        start?.surah===next.surah && start.ayah===next.ayah && start.word<=next.word;
      if (!pair) return hold();
      visited.add(key(next));
    }
    waiting=false;
    current=word;
    visited.add(key(word));
    next=after(word);
    emit(event);
  }
  return {receive,relevant};
}
