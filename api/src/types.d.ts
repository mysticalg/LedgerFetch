import "fastify";

import type {
  Session,
  User,
  Workspace,
  WorkspaceMember,
} from "@ledgerfetch/database";

declare module "fastify" {
  interface FastifyRequest {
    auth?: {
      session: Session;
      user: User;
      workspace: Workspace;
      membership: WorkspaceMember;
    };
  }
}

