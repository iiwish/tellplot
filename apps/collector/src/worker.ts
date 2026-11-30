import type { D1DatabaseLike } from './d1';
import { handleCollectorRequest } from './handler';
import { deleteExpiredEvents } from './storage';

/** Worker 绑定；`DB` 对应 `wrangler.toml` 中的 `[[d1_databases]] binding = "DB"`。 */
export interface CollectorEnv {
  readonly DB: D1DatabaseLike;
}

/** Cron Trigger 控制器的最小声明（只用到 `scheduledTime`）。 */
export interface ScheduledControllerLike {
  readonly scheduledTime: number;
}

/** `ctx.waitUntil` 的最小声明。 */
export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

const worker = {
  fetch(request: Request, env: CollectorEnv): Promise<Response> {
    return handleCollectorRequest(request, { db: env.DB, now: () => new Date() });
  },

  /**
   * 每日清理超过 180 天的事件（`wrangler.toml` 的 `[triggers] crons`）。
   * 失败时让 Cron 显示为失败：该语句只绑定截止日期，不含任何请求内容。
   */
  scheduled(
    controller: ScheduledControllerLike,
    env: CollectorEnv,
    ctx: ExecutionContextLike,
  ): void {
    ctx.waitUntil(deleteExpiredEvents(env.DB, new Date(controller.scheduledTime)));
  },
};

export default worker;
