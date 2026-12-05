import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import type { D1DatabaseLike, D1PreparedStatementLike, D1Value } from '../../src/d1';

const collectorRoot = new URL('../../', import.meta.url);

export function readCollectorFile(relativePath: string): string {
  return readFileSync(new URL(relativePath, collectorRoot), 'utf8');
}

export function migrationNames(): string[] {
  return readdirSync(new URL('migrations/', collectorRoot))
    .filter(name => name.endsWith('.sql'))
    .sort();
}

/**
 * 用 Node 内置 SQLite（`node:sqlite`，与 D1 同为 SQLite 引擎）实现最小 D1 接口，
 * 让请求处理函数、迁移与统计查询在真实 SQL 引擎上执行。`batch` 与 D1 一样在单个事务中执行。
 */
export class SqliteD1 implements D1DatabaseLike {
  readonly db: DatabaseSync;

  constructor() {
    this.db = new DatabaseSync(':memory:');
  }

  /** 按文件名顺序执行全部迁移，与 `wrangler d1 migrations apply` 的顺序一致。 */
  static migrated(): SqliteD1 {
    const instance = new SqliteD1();
    for (const name of migrationNames()) {
      instance.applyMigration(name);
    }
    return instance;
  }

  applyMigration(name: string): void {
    this.db.exec(readCollectorFile(`migrations/${name}`));
  }

  prepare(sql: string): D1PreparedStatementLike {
    return this.statement(sql, []);
  }

  batch(statements: readonly D1PreparedStatementLike[]): Promise<unknown[]> {
    this.db.exec('BEGIN');
    try {
      const results = statements.map(statement => (statement as SqliteStatement).runSync());
      this.db.exec('COMMIT');
      return Promise.resolve(results);
    } catch (error) {
      this.db.exec('ROLLBACK');
      return Promise.reject(error instanceof Error ? error : new Error('batch failed'));
    }
  }

  /** 执行一个只读查询文件中的单条 SELECT（可含 CTE），返回全部行。 */
  all(sql: string): Record<string, unknown>[] {
    return this.db.prepare(sql).all() as Record<string, unknown>[];
  }

  private statement(sql: string, values: readonly D1Value[]): SqliteStatement {
    return new SqliteStatement(this.db, sql, values);
  }
}

class SqliteStatement implements D1PreparedStatementLike {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly values: readonly D1Value[],
  ) {}

  bind(...values: D1Value[]): D1PreparedStatementLike {
    return new SqliteStatement(this.db, this.sql, values);
  }

  run(): Promise<unknown> {
    try {
      return Promise.resolve(this.runSync());
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error('run failed'));
    }
  }

  runSync(): unknown {
    return this.db.prepare(this.sql).run(...this.values);
  }
}
