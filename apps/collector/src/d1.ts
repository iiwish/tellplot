/**
 * Cloudflare D1 的最小本地接口声明：只声明接收端实际用到的方法，不引入 `@cloudflare/workers-types`
 * （TDR-027-A）。真实 D1 binding 在结构上满足这些接口；测试注入内存假实现或 `node:sqlite` 适配器。
 */

/** 接收端只绑定字符串、数字与 null。 */
export type D1Value = string | number | null;

export interface D1PreparedStatementLike {
  bind(...values: D1Value[]): D1PreparedStatementLike;
  run(): Promise<unknown>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  /** D1 在单个事务中执行整批语句：任何一条失败则整批回滚。 */
  batch(statements: readonly D1PreparedStatementLike[]): Promise<unknown[]>;
}
