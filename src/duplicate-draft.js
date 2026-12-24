import { tables } from './schema.js';

// Build an unsaved draft from an existing record. The copy is never saved
// automatically: the editor opens with it so the user can rename, re-date and
// re-price before anything is shared. Completion state, past dates, actual
// amounts and external links (fixed-cost ledger, contract deadlines) are
// reset so a copy cannot double-count money or resurrect a finished task.
const stripKeys = ['id', 'deleted', 'revision', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'ledgerFixedCostLink', 'contractInfo'];

export function duplicateDraft(kind, data = {}) {
  const draft = { ...data };
  for (const key of stripKeys) delete draft[key];
  const titleField = tables[kind]?.title;
  if (titleField && typeof draft[titleField] === 'string' && draft[titleField].trim()) {
    draft[titleField] = draft[titleField].trim() + '（複製）';
  }
  switch (kind) {
    case 'items':
      draft.status = '検討中';
      draft.completed = false;
      draft.owned = false;
      draft.wishCandidate = false;
      draft.purchasePlanned = true;
      draft.actualPrice = null;
      draft.actualPriceRecorded = false;
      break;
    case 'tasks':
      draft.status = '未着手';
      draft.completed = false;
      draft.due = '';
      draft.dueOffsetDays = null;
      break;
    case 'measurements':
      draft.answer = '';
      draft.checked = false;
      draft.carryIn = '確認待ち';
      break;
    case 'delivery':
      draft.date = '';
      draft.dueOffsetDays = null;
      draft.status = '未定';
      draft.cost = 0;
      break;
    case 'questions':
      draft.current = '';
      draft.answer = '';
      draft.checked = false;
      break;
    case 'contacts':
      draft.checked = false;
      break;
    case 'network':
      draft.current = '';
      draft.answer = '';
      draft.checked = false;
      break;
    case 'guides':
      // A copied fixed cost must not enter totals until re-entered on purpose.
      draft.amount = null;
      draft.costBasis = '集計対象外';
      break;
    default:
      break;
  }
  return draft;
}
