import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';

export default class Database extends DatabaseSync {
  constructor(file, { fileMustExist = false, readonly = false } = {}) {
    if (fileMustExist && !existsSync(file)) throw new Error('Database file missing.');
    super(file, { readOnly: readonly });
  }

  pragma(expression) {
    return this.prepare('PRAGMA ' + expression).all();
  }

  // Callbacks must complete synchronously so requests cannot share a transaction.
  transaction(callback) {
    const wrap = begin => (...args) => {
      this.exec(begin);
      try {
        const result = callback(...args);
        if (typeof result?.then === 'function') throw new TypeError('Expected synchronous transaction');
        this.exec('COMMIT');
        return result;
      } catch (error) {
        if (this.isTransaction) this.exec('ROLLBACK');
        throw error;
      }
    };
    const deferred = wrap('BEGIN DEFERRED');
    return Object.assign(deferred, { deferred, immediate: wrap('BEGIN IMMEDIATE') });
  }
}
