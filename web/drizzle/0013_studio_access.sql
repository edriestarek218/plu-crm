-- A tenant membership and an independently provisioned user-role assignment
-- are both required. Existing client accounts receive no new role.
INSERT INTO roles (code, label)
VALUES ('scortech_technical', 'ScorTech technical administration')
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint
INSERT INTO permission_grants (organization_id, role_id, resource, action)
SELECT o.id, r.id, p.resource, p.action
FROM organizations o CROSS JOIN roles r
CROSS JOIN (VALUES ('studio','read'), ('studio','write'), ('formula','publish'),
                   ('finance.calculations','configure')) AS p(resource,action)
WHERE r.code = 'scortech_technical' AND NOT EXISTS (
  SELECT 1 FROM permission_grants g WHERE g.organization_id = o.id
    AND g.role_id = r.id AND g.resource = p.resource AND g.action = p.action
);
