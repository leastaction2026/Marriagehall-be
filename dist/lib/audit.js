"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordAudit = recordAudit;
const models_1 = require("../models");
async function recordAudit(entry, session) {
    await models_1.AuditLogModel.create([
        {
            userId: entry.userId || null,
            userName: entry.userName,
            userRole: entry.userRole,
            action: entry.action,
            entityType: entry.entityType,
            entityId: entry.entityId,
            summary: entry.summary,
            metadata: entry.metadata,
        },
    ], session ? { session } : undefined);
}
