import {validDay,budget,includesPurchase,hasActual,hasEstimate,missingEstimateCount} from './model.js';

// Pure preview of a transition, never a mode change or a persistence operation.
// deferredForDate is read from the current account's device-local preference.
// switchedForDate records the date acknowledged at the explicit shared switch.
export function moveInTransition({meta={},today,mode='preparing',switchedForDate='',deferredForDate=''}={}){
 const date=meta?.moveInDate;
 const confirmed=meta?.moveInConfirmed===true&&validDay(date);
 const eligible=Boolean(confirmed&&validDay(today)&&today>date);
 const knownMode=['preparing','daily'].includes(mode);
 return {
  eligible,
  showProposal:knownMode&&mode==='preparing'&&eligible&&deferredForDate!==date,
  needsDateReview:mode==='daily'&&(!confirmed||!validDay(switchedForDate)||switchedForDate!==date),
  // Never silently coerce a corrupt or future shared mode into a valid mode.
  invalidMode:!knownMode,
 };
}

// Preserve the current purchase inclusion and actual-amount rules. A subtotal
// of known estimates is not a complete estimate if any amount is missing.
export function remainingMoveInBudget(rows){
 const items=rows.filter(row=>row.kind==='items'&&!row.deleted&&row.data&&includesPurchase(row.data)).map(row=>row.data);
 const pending=items.filter(item=>!hasActual(item));
 const known=pending.filter(hasEstimate);
 const missing=missingEstimateCount(items);
 return {
  actual:budget(items.filter(hasActual)).actual,
  knownRemaining:known.length||!missing?budget(known).pending:null,
  missingEstimateCount:missing,
 };
}
