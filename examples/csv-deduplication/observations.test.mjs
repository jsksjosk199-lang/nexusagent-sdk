import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixedRows,reviewObservation} from './observations.mjs';

const trial = {sameObject:true,separateSession:true,blindBeforeSharing:true,supervised:true};
test('identical CSV, three evidence states, constant row counts and unknown independence',()=>{
  assert.equal(fixedRows,'origin_id,route,text\nD1,direct,blue\nD1,direct,blue\nD2,relay,blue');
  for(const [flags,observation] of [[{copyDocumented:true},'same_observation'],[null,'unknown'],
      [trial,'separate_under_trial_conditions']]){
    assert.deepEqual(reviewObservation(flags),{inputRows:3,uniqueRows:2,removed:1,observation,operatorIndependence:'unknown'});
  }
});
test('missing controls and inherited claims cannot prove a second observation',()=>{
  for(const key of Object.keys(trial)){
    assert.equal(reviewObservation({...trial,[key]:false}).observation,'unknown');
  }
  assert.equal(reviewObservation(Object.create(trial)).observation,'unknown');
  for(const record of [{...trial,copyDocumented:true},{source:'new'},{copyDocumented:'yes'}]){
    assert.throws(()=>reviewObservation(record));
  }
});
