'use strict';
const assert=require('node:assert/strict');
const {evaluateTake}=require('../js/tasmi-feedback.js');
const fixtures=require('./fixtures/quranlab-4.0.0.json');
const {ruleInput,flags}=require('../js/tasmi-v4.js');
const table=require('../js/tasmi-rules.js').default;
assert.equal(Object.keys(table.verses).length,6236);
const metrics=['path','path_word','sites','words','must_flag','spans','madd','qalqalah','gemination'];
function compare(expected, actual, key, tol=0) {
  if (expected && typeof expected==='object') {
    assert.ok(actual,key);
    if (Array.isArray(expected)) assert.equal(actual.length,expected.length,key);
    for(const [k,x] of Object.entries(expected)) {
      if (k==='label') continue; // human-readable name of the edit, compared by alternative IDs
      const tolerance=k.startsWith('llr_')||k==='fused'?fixtures.tolerance.llr:
        k.startsWith('p_')?fixtures.tolerance.probability:k==='ratio'?fixtures.tolerance.ratio:tol;
      compare(x, actual[k], key+'.'+k,tolerance);
    }
  } else if (tol && expected!=null) {
    assert.ok(Number.isFinite(actual) && Math.abs(expected-actual)<=tol,key+' '+actual+' vs '+expected);
  } else assert.equal(actual,expected,key);
}
function check(c,heads,calibration=fixtures.calibration,input=c.input) {
  const cal=JSON.parse(calibration);
  for(const [key,value] of Object.entries(c.calibration_changes)){
    const keys=key.split('.'), last=keys.pop();
    keys.reduce((o,k)=>o[k],cal)[last]=value;
  }
  let ref;
  if(c.kind==='clean'||c.kind==='planted'){
    ref=ruleInput(table,c.ayah.join(':'),input);
    assert.deepEqual(ref.input.lengthening,c.input.lengthening);
    assert.deepEqual(ref.input.geminate,c.input.geminate);
    input=ref.input;
  }
  const result=evaluateTake(heads,JSON.stringify(cal),c.context,input,c.opt_in);
  const reference=ref||{sources:{madd:{},gemination:{},qalqalah:{}}};
  for (const [level,sites,duration] of [['normal','strict','strict'],['medium','balanced','balanced'],['strict','sensitive','balanced']]) {
    const alerts=flags(result,reference,cal.contexts[c.context],level);
    if (level==='normal') assert.deepEqual(flags(result,reference,cal.contexts[c.context]),alerts);
    assert.deepEqual(alerts.filter(x=>x.expected).map(x=>[x.i,x.cls]),c.must_flag[sites]);
    for(const [cls,items] of [['madd',c.madd.items],['gemination',c.gemination],['qalqalah',c.qalqalah]]) {
      assert.deepEqual(alerts.filter(x=>x.cls===cls).map(x=>[x.i,x.count]),
        items.filter(x=>x.flagged[duration]).map(x=>[x.i,x.count?.[duration]]));
    }
  }
  for(const field of metrics) compare(c[field],result[field],c.id+'.'+field);
}
module.exports={fixtures,check};
if (require.main===module) {
  let tested=0;
  for(const c of fixtures.cases) {
    const source=c.heads || fixtures.cases.find(x=>x.id===c.heads_from)?.heads;
    if (!source) continue;
    const heads=new Map(Object.entries(source).map(([name,h])=>{
      const buf=Buffer.from(h.float32le_base64,'base64');
      return [name,{...h,values:new Float32Array(buf.buffer,buf.byteOffset,buf.byteLength/4)}];
    }));
    check(c,heads);
    tested++;
  }
  assert.equal(tested,fixtures.cases.filter(c=>c.heads || c.heads_from).length);
  console.log('Quran Lab offline vectors passed:',tested);
}
