import assert from 'node:assert/strict';
import {mergeUnits,mergeCandidates,EXPANSION} from '../src/expansion-rules.js';
const u=[{uid:1,id:'duck',stars:1},{uid:2,id:'rabbit',stars:1},{uid:3,id:'duck',stars:1},{uid:4,id:'dog',stars:2}];
let draws=0;assert.equal(mergeUnits(u,[1,2,4],['duck'],()=>{draws++;return 0;},5),null);assert.equal(draws,0);
assert.equal(mergeCandidates(u,[1,1,2]),null);assert.equal(mergeCandidates(u,[1,2,99]),null);
for(const [d,id] of [[0,'duck'],[.49,'duck'],[.5,'rabbit'],[.99,'rabbit']]){const x=mergeUnits(u,[1,2,3],['duck','duck','rabbit'],()=>d,5);assert.equal(x.result.id,id);assert.equal(x.result.stars,2);assert.equal(x.units.length,2);assert.equal(u.length,4);}
assert.equal(mergeCandidates([1,2,3].map(uid=>({uid,id:'duck',stars:3})),[1,2,3]),null);
const two=[1,2,3].map(uid=>({uid,id:'duck',stars:2}));assert.equal(mergeUnits(two,[1,2,3],['duck'],()=>0,4).result.stars,3);
assert.equal(EXPANSION.length,8);console.log('PASS: merge validation, unique equal-probability pools, 2/3 stars, no draw on invalid input, immutable source, 8-bay limit');
