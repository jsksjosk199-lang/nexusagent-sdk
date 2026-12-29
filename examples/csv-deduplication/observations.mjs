// Synthetic review exercise, using the existing parser. No claims about real observers.
import {dedupe} from '../../skills/nexus-agent-tools/scripts/dedupe.mjs';
import {isEntry} from '../stock-watch/files.mjs';

export const fixedRows = 'origin_id,route,text\nD1,direct,blue\nD1,direct,blue\nD2,relay,blue';

export function reviewObservation(evidence = null) {
  const {inputRows, uniqueRows, removed} = dedupe(fixedRows);
  let observation = 'unknown';
  if (evidence !== null) {
    const fields = ['copyDocumented','sameObject','separateSession','blindBeforeSharing','supervised'];
    if (typeof evidence !== 'object' || Array.isArray(evidence) ||
        Object.keys(evidence).some(k => !fields.includes(k) || typeof evidence[k] !== 'boolean'))
      throw new TypeError('Invalid evidence flags');
    const has = field => Object.hasOwn(evidence, field) && evidence[field] === true;
    const copy = has('copyDocumented');
    const blind = fields.slice(1).every(has);
    if (copy && blind) throw new Error('Conflicting evidence requires review');
    if (copy) observation = 'same_observation';
    else if (blind) observation = 'separate_under_trial_conditions';
  }
  return {inputRows, uniqueRows, removed, observation, operatorIndependence:'unknown'};
}

if (isEntry(import.meta.url)) {
  const controls = [
    {copyDocumented:true},
    null,
    {sameObject:true,separateSession:true,blindBeforeSharing:true,supervised:true},
  ];
  console.log(JSON.stringify({synthetic:true, results:controls.map(reviewObservation)}));
}
