import type { D1DatabaseLike, D1PreparedStatementLike, D1Value } from '../../src/d1';

export interface RecordedStatement {
  readonly sql: string;
  readonly values: readonly D1Value[];
}

/** 内存假 D1：记录每条被执行语句的 SQL 与全部绑定参数，不执行 SQL。 */
export class RecordingD1 implements D1DatabaseLike {
  readonly executed: RecordedStatement[] = [];
  readonly prepared: string[] = [];
  failWith: Error | undefined;

  prepare(sql: string): D1PreparedStatementLike {
    this.prepared.push(sql);
    return this.statement(sql, []);
  }

  async batch(statements: readonly D1PreparedStatementLike[]): Promise<unknown[]> {
    if (this.failWith !== undefined) {
      throw this.failWith;
    }
    const results: unknown[] = [];
    for (const statement of statements) {
      results.push(await statement.run());
    }
    return results;
  }

  private statement(sql: string, values: readonly D1Value[]): D1PreparedStatementLike {
    return {
      bind: (...next: D1Value[]) => this.statement(sql, next),
      run: () => {
        if (this.failWith !== undefined) {
          return Promise.reject(this.failWith);
        }
        this.executed.push({ sql, values });
        return Promise.resolve({ success: true });
      },
    };
  }
}
