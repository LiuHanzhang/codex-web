import type { FastifyInstance } from "fastify";
import { IdentityStore } from "./identity-store";
export declare function registerIdentityRoutes(app: FastifyInstance, { identityStore, onProfileUpdated, }: {
    identityStore: IdentityStore;
    onProfileUpdated?: (username: string) => void;
}): void;
//# sourceMappingURL=identity-routes.d.ts.map