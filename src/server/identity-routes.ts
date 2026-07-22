import type { FastifyInstance, FastifyReply } from "fastify";
import { IdentityStore, ProfileNotFoundError } from "./identity-store";
import {
  IdentityValidationError,
  normalizeMessageIdBatch,
  normalizeProfileInput,
  normalizeProfilePatch,
} from "./identity-validation";

const IDENTITY_BODY_LIMIT_BYTES = 64 * 1024;

function sendIdentityError(reply: FastifyReply, error: unknown) {
  if (error instanceof IdentityValidationError) {
    return reply.code(400).send({
      error: "invalid_identity_input",
      field: error.field,
      message: error.message,
    });
  }
  if (error instanceof ProfileNotFoundError) {
    return reply.code(404).send({
      error: "profile_not_found",
      message: error.message,
    });
  }
  console.error("[identity] request failed", error);
  return reply.code(500).send({
    error: "identity_store_unavailable",
    message: "Identity storage is unavailable",
  });
}

export function registerIdentityRoutes(
  app: FastifyInstance,
  {
    identityStore,
    onProfileUpdated,
  }: {
    identityStore: IdentityStore;
    onProfileUpdated?: (username: string) => void;
  },
): void {
  app.get<{ Params: { username: string } }>(
    "/__backend/profiles/:username",
    async (request, reply) => {
      try {
        const profile = identityStore.getProfile(request.params.username);
        if (!profile) {
          throw new ProfileNotFoundError(request.params.username);
        }
        return reply.send({ profile });
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  app.post(
    "/__backend/profiles/select",
    { bodyLimit: IDENTITY_BODY_LIMIT_BYTES },
    async (request, reply) => {
      try {
        const result = identityStore.selectProfile(
          normalizeProfileInput(request.body),
        );
        return reply.send(result);
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  app.patch<{ Params: { username: string } }>(
    "/__backend/profiles/:username",
    { bodyLimit: IDENTITY_BODY_LIMIT_BYTES },
    async (request, reply) => {
      try {
        const profile = identityStore.updateProfile(
          request.params.username,
          normalizeProfilePatch(request.body),
        );
        onProfileUpdated?.(profile.username);
        return reply.send({ profile });
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  app.post(
    "/__backend/message-authors/batch",
    { bodyLimit: IDENTITY_BODY_LIMIT_BYTES },
    async (request, reply) => {
      try {
        const messageIds = normalizeMessageIdBatch(request.body);
        return reply.send({
          authors: identityStore.getMessageAuthors(messageIds),
        });
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );
}
