-- The owner must hold every grant a client role holds, so the owner can delegate it (Phase 6 added two the owner lacked).
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES ('owner', 'commission.disputes', 'write'), ('owner', 'operations.technical_approval', 'approve')) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
