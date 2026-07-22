"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerIdentityRoutes = registerIdentityRoutes;
const identity_store_1 = require("./identity-store");
const identity_validation_1 = require("./identity-validation");
const IDENTITY_BODY_LIMIT_BYTES = 64 * 1024;
function sendIdentityError(reply, error) {
    if (error instanceof identity_validation_1.IdentityValidationError) {
        return reply.code(400).send({
            error: "invalid_identity_input",
            field: error.field,
            message: error.message,
        });
    }
    if (error instanceof identity_store_1.ProfileNotFoundError) {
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
function registerIdentityRoutes(app, { identityStore, onProfileUpdated, }) {
    app.get("/__backend/profiles/:username", async (request, reply) => {
        try {
            const profile = identityStore.getProfile(request.params.username);
            if (!profile) {
                throw new identity_store_1.ProfileNotFoundError(request.params.username);
            }
            return reply.send({ profile });
        }
        catch (error) {
            return sendIdentityError(reply, error);
        }
    });
    app.post("/__backend/profiles/select", { bodyLimit: IDENTITY_BODY_LIMIT_BYTES }, async (request, reply) => {
        try {
            const result = identityStore.selectProfile((0, identity_validation_1.normalizeProfileInput)(request.body));
            return reply.send(result);
        }
        catch (error) {
            return sendIdentityError(reply, error);
        }
    });
    app.patch("/__backend/profiles/:username", { bodyLimit: IDENTITY_BODY_LIMIT_BYTES }, async (request, reply) => {
        try {
            const profile = identityStore.updateProfile(request.params.username, (0, identity_validation_1.normalizeProfilePatch)(request.body));
            onProfileUpdated?.(profile.username);
            return reply.send({ profile });
        }
        catch (error) {
            return sendIdentityError(reply, error);
        }
    });
    app.post("/__backend/message-authors/batch", { bodyLimit: IDENTITY_BODY_LIMIT_BYTES }, async (request, reply) => {
        try {
            const messageIds = (0, identity_validation_1.normalizeMessageIdBatch)(request.body);
            return reply.send({
                authors: identityStore.getMessageAuthors(messageIds),
            });
        }
        catch (error) {
            return sendIdentityError(reply, error);
        }
    });
}
//# sourceMappingURL=identity-routes.js.map