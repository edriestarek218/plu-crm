use anyhow::Context;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use sqlx::{Executor, PgPool};
use std::str::FromStr;
use std::time::Duration;
use tracing::info;

#[derive(Debug, Clone)]
pub struct DatabaseSettings {
    pub database_url: String,
    pub max_connections: u32,
    pub acquire_timeout_secs: u64,
    pub statement_timeout_ms: i64,
}

impl DatabaseSettings {
    pub fn from_env() -> Self {
        Self {
            database_url: std::env::var("APP_DATABASE_URL")
                .or_else(|_| std::env::var("DATABASE_URL"))
                .unwrap_or_else(|_| "postgresql://plu_app:plu-app-dev-password@localhost:5433/plu".to_string()),
            max_connections: std::env::var("PLU_POOL_MAX")
                .ok()
                .and_then(|raw| raw.parse().ok())
                .unwrap_or(10),
            acquire_timeout_secs: std::env::var("PLU_POOL_ACQUIRE_TIMEOUT_SECS")
                .ok()
                .and_then(|raw| raw.parse().ok())
                .unwrap_or(10),
            statement_timeout_ms: std::env::var("PLU_STATEMENT_TIMEOUT_MS")
                .ok()
                .and_then(|raw| raw.parse().ok())
                .unwrap_or(90_000),
        }
    }
}

pub async fn connect(settings: &DatabaseSettings) -> anyhow::Result<PgPool> {
    let options = PgConnectOptions::from_str(&settings.database_url)
        .with_context(|| "invalid database url")?;
    let pool = PgPoolOptions::new()
        .max_connections(settings.max_connections)
        .acquire_timeout(Duration::from_secs(settings.acquire_timeout_secs))
        .connect_with(options)
        .await
        .with_context(|| "postgres connection failed")?;
    info!(max_connections = settings.max_connections, "connected postgres pool");
    Ok(pool)
}

pub async fn set_tenant_context<'e, E>(executor: E, organization_id: &str, statement_timeout_ms: i64) -> anyhow::Result<()>
where
    E: Executor<'e, Database = sqlx::Postgres>,
{
    sqlx::query("select set_config('app.current_org', $1, true)")
        .bind(organization_id)
        .execute(executor)
        .await?;
    sqlx::query("select set_config('statement_timeout', $1, true)")
        .bind(statement_timeout_ms.to_string())
        .execute(executor)
        .await?;
    Ok(())
}
