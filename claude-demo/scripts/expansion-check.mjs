import assert from 'node:assert/strict';
import {mergeUnits,mergeCandidates,EXPANSION} from '../src/expansion-rules.js';
import {boostOrderMark,boostTimeFraction,isSpecialOrder,replayModifier,specialBonus,specialInterval,SPECIAL_MANUAL_SHARE} from '../src/run-rules.js';
const u=[{uid:1,id:'duck',stars:1},{uid:2,id:'rabbit',stars:1},{uid:3,id:'duck',stars:1},{uid:4,id:'dog',stars:2}];
let draws=0;assert.equal(mergeUnits(u,[1,2,4],['duck'],()=>{draws++;return 0;},5),null);assert.equal(draws,0);
assert.equal(mergeCandidates(u,[1,1,2]),null);assert.equal(mergeCandidates(u,[1,2,99]),null);
for(const [d,id] of [[0,'duck'],[.49,'duck'],[.5,'rabbit'],[.99,'rabbit']]){const x=mergeUnits(u,[1,2,3],['duck','duck','rabbit'],()=>d,5);assert.equal(x.result.id,id);assert.equal(x.result.stars,2);assert.equal(x.units.length,2);assert.equal(u.length,4);}
assert.equal(mergeCandidates([1,2,3].map(uid=>({uid,id:'duck',stars:3})),[1,2,3]),null);
const two=[1,2,3].map(uid=>({uid,id:'duck',stars:2}));assert.equal(mergeUnits(two,[1,2,3],['duck'],()=>0,4).result.stars,3);
assert.equal(EXPANSION.length,8);
for(let level=0;level<3;level++){
  const marks=Array.from({length:6},(_,pick)=>boostOrderMark(level,pick));
  assert.equal(new Set(marks).size,6);assert.ok(marks.every((mark,index)=>index===0||mark>marks[index-1]));
}
assert.deepEqual(Array.from({length:6},(_,pick)=>boostTimeFraction(pick)),[0,.12,.26,.42,.60,.78]);
assert.equal(isSpecialOrder(4),false);assert.equal(isSpecialOrder(5),true);assert.equal(isSpecialOrder(19),true);assert.equal(isSpecialOrder(20),false);
assert.equal(isSpecialOrder(15,10),true);assert.equal(isSpecialOrder(19,10),false);
assert.equal(specialBonus(20,SPECIAL_MANUAL_SHARE-.01,replayModifier(0)),0);
assert.equal(specialBonus(20,SPECIAL_MANUAL_SHARE,replayModifier(0)),20);
assert.equal(specialBonus(30,SPECIAL_MANUAL_SHARE,replayModifier(2)),45);
assert.equal(replayModifier(0).id,'standard');assert.equal(replayModifier(1).id,'rush');assert.equal(replayModifier(2).id,'heavy');assert.equal(replayModifier(4).id,'rush');
assert.equal(specialInterval(replayModifier(3)),10);
console.log('PASS: merge validation, unique equal-probability pools, 2/3 stars, no draw on invalid input, immutable source, 8-bay limit');
console.log('PASS: boost pacing, special-order intervals and 20% manual-share rewards, replay modifier rotation');
