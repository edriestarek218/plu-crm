use anyhow::{anyhow, Context};
use chrono::{DateTime, Utc};
use plu_core::SessionPrincipal;
use sqlx::PgPool;
use uuid::Uuid;

#[derive(Debug, Clone, sqlx::FromRow)]
struct SessionRow {
    session_id: Uuid,
    user_id: Uuid,
    email: String,
    name: String,
    organization_id: Option<Uuid>,
    organization_name: Option<String>,
    must_change_password: bool,
    expires_at: DateTime<Utc>,
}

pub async fn load_session_principal(
    pool: &PgPool,
    session_token_hash: &str,
) -> anyhow::Result<Option<SessionPrincipal>> {
    let row = sqlx::query_as::<_, SessionRow>(
        r#"
        select
          s.id as session_id,
          u.id as user_id,
          u.email,
          u.name,
          s.organization_id,
          o.name as organization_name,
          coalesce(u.must_change_password, false) as must_change_password,
          s.expires_at
        from auth_sessions s
        inner join users u on u.id = s.user_id
        left join organizations o on o.id = s.organization_id
        where s.token_hash = $1
          and s.revoked_at is null
          and s.expires_at > now()
          and u.active = true
        limit 1
        "#,
    )
    .bind(session_token_hash)
    .fetch_optional(pool)
    .await
    .context("load auth session")?;

    let Some(session) = row else {
        return Ok(None);
    };

    let roles = if let Some(organization_id) = session.organization_id {
        sqlx::query_scalar::<_, String>(
            r#"
            select r.code
            from user_roles ur
            inner join roles r on r.id = ur.role_id
            where ur.user_id = $1
            "#,
        )
        .bind(session.user_id)
        .fetch_all(pool)
        .await
        .context("load roles")?
    } else {
        Vec::new()
    };

    let grants = if let Some(organization_id) = session.organization_id {
        sqlx::query_scalar::<_, String>(
            r#"
            select distinct (pg.resource || ':' || pg.action) as grant_key
            from permission_grants pg
            inner join user_roles ur on ur.role_id = pg.role_id
            where ur.user_id = $1
              and pg.organization_id = $2
            "#,
        )
        .bind(session.user_id)
        .bind(organization_id)
        .fetch_all(pool)
        .await
        .context("load grants")?
    } else {
        Vec::new()
    };

    if session.expires_at <= Utc::now() {
        return Err(anyhow!("session expired"));
    }

    Ok(Some(SessionPrincipal {
        user_id: session.user_id,
        session_id: session.session_id,
        organization_id: session.organization_id,
        organization_name: session.organization_name,
        roles,
        grants,
        synthetic: session.email.ends_with("@plu.local"),
        must_change_password: session.must_change_password,
    }))
}
