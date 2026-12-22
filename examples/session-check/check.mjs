// Offline reference for the three fixed examples. No file or network access.
import assert from 'node:assert/strict';
const firstTwo = ['S1,3', 'S2,3'];
for (const [id,last,kept,sum,conflict] of [
  ['A','S1,3',2,6,false],
  ['B','S3,3',3,9,false],
  ['C','S1,4',3,10,true]
]) {
  // These three fixtures contain only simple IDs and integers, no quoted CSV.
  const distinct = [...new Set([...firstTwo,last])].map(row=>row.split(','));
  const total = distinct.reduce((n,[,v])=>n+Number(v),0);
  const repeatedId = new Set(distinct.map(([key])=>key)).size !== distinct.length;
  assert.deepEqual([distinct.length,total,repeatedId],[kept,sum,conflict]);
  console.log('Case',id,'| kept',distinct.length,'| sum',total,'|',repeatedId?'review repeated ID':'no conflicting ID');
}
