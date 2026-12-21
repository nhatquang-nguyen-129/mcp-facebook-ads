export class GuardError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GuardError';
    this.code = code;
  }
}

export class HaltError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HaltError';
    this.code = 'HALT';
  }
}
