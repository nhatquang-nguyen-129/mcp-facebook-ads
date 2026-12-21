// Lớp chặn trong code. Mọi lệnh ghi lên Meta đều phải đi qua assertWriteAllowed().
export { GuardError, HaltError } from './errors.js';
export { checkHalt } from './halt.js';
export { parseVnd, toApiAmount, formatVnd } from './money.js';
export { AGENT_SCOPE, campaignTrack } from './scope.js';
export { sha256, writePlan, verifyPlan } from './integrity.js';
export {
  assertWriteAllowed,
  classifyEndpoint,
  CREATE_EDGES,
  UPDATE_TYPES,
  UPDATE_FIELDS,
  UPDATE_STATUSES,
} from './rules.js';
