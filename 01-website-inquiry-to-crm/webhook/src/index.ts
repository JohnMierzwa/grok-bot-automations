import { handleInquiry, type Env } from "./inquiry.ts";

export type { Env };

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    return handleInquiry(request, env);
  },
};
