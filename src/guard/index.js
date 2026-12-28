// Lớp chặn trong code. Mọi lệnh ghi lên Meta đều phải đi qua assertWriteAllowed().
export { GuardError, HaltError } from './errors.js';
export { parseVnd, toApiAmount, formatVnd } from './money.js';
export { AGENT_SCOPE, campaignTrack, campaignPillar } from './scope.js';
export {
  assertWriteAllowed,
  aiAdName,
  CREATIVE_FIELDS,
  AD_FIELDS,
  classifyEndpoint,
  CREATE_EDGES,
  UPDATE_TYPES,
  UPDATE_FIELDS,
  UPDATE_STATUSES,
} from './rules.js';
export { sheetOpsProblems, allocationAllowed, colLetter, writableTabs, tabOf, vnYm, addMonths } from './sheet.js';
