import {createNotebookStore} from '../src/notebook-store.js';
import {TRIAL_FORMAT} from '../src/notebook-archive.js';
// Isolated harness entry point: never connect to production.
export function createCandidateNotebook(db,uid){
 if(!/^demo-newlife-notebook-candidate-[a-z0-9-]+$/.test(db?.app?.options?.projectId??''))throw Error('隔離試験専用です');
 return createNotebookStore(db,uid,TRIAL_FORMAT);
}
