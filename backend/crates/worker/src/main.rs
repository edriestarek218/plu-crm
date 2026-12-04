use plu_database::{connect, DatabaseSettings};
use tracing::info;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .json()
        .init();

    let settings = DatabaseSettings::from_env();
    let _pool = connect(&settings).await?;

    info!("plu rust worker scaffold started; durable PostgreSQL job parity is pending DB-backed port from web/src/server/jobs");
    Ok(())
}
