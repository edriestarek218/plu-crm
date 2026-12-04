use axum::extract::State;
use axum::http::StatusCode;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::IntoResponse;
use axum::routing::{get, post};
use axum::{Json, Router};
use plu_database::{connect, DatabaseSettings};
use serde::{Deserialize, Serialize};
use std::convert::Infallible;
use std::time::Duration;
use tokio::sync::broadcast;
use tower_http::catch_panic::CatchPanicLayer;
use tower_http::compression::CompressionLayer;
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};
use tower_http::timeout::TimeoutLayer;
use tower_http::trace::TraceLayer;
use tracing::info;
use utoipa::OpenApi;
use utoipa_swagger_ui::SwaggerUi;

#[derive(Clone)]
struct AppState {
    events: broadcast::Sender<String>,
}

#[derive(Serialize, utoipa::ToSchema)]
struct HealthPayload {
    status: &'static str,
    backend: &'static str,
}

#[derive(Deserialize, utoipa::ToSchema)]
struct ClaimConversationRequest {
    conversation_id: String,
    expected_version: i32,
}

#[derive(Serialize, utoipa::ToSchema)]
struct ClaimConversationResponse {
    accepted: bool,
    note: &'static str,
}

#[derive(OpenApi)]
#[openapi(
    paths(health, claim_conversation),
    components(schemas(HealthPayload, ClaimConversationRequest, ClaimConversationResponse)),
    tags(
        (name = "PLU API", description = "Rust/Axum authoritative business API target")
    )
)]
struct ApiDoc;

#[utoipa::path(
    get,
    path = "/api/v1/health",
    responses(
        (status = 200, description = "Health check", body = HealthPayload)
    )
)]
async fn health() -> Json<HealthPayload> {
    Json(HealthPayload {
        status: "ok",
        backend: "rust-axum-target",
    })
}

#[utoipa::path(
    post,
    path = "/api/v1/conversations/claim",
    request_body = ClaimConversationRequest,
    responses(
        (status = 202, description = "Migration placeholder for exclusive claim semantics", body = ClaimConversationResponse)
    )
)]
async fn claim_conversation(
    State(state): State<AppState>,
    Json(payload): Json<ClaimConversationRequest>,
) -> impl IntoResponse {
    let _ = state.events.send(format!("conversation.claim:{}", payload.conversation_id));
    (
        StatusCode::ACCEPTED,
        Json(ClaimConversationResponse {
            accepted: false,
            note: "Rust endpoint scaffolded. The TypeScript backend remains authoritative until DB-backed parity tests pass.",
        }),
    )
}

async fn events(State(state): State<AppState>) -> Sse<impl futures::Stream<Item = Result<Event, Infallible>>> {
    let receiver = state.events.subscribe();
    let stream = futures::stream::unfold(receiver, |mut rx| async move {
        match rx.recv().await {
            Ok(message) => Some((Ok(Event::default().data(message)), rx)),
            Err(_) => None,
        }
    });
    Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(15)))
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .json()
        .init();

    let settings = DatabaseSettings::from_env();
    let _pool = connect(&settings).await?;
    let (events_tx, _) = broadcast::channel(256);

    let state = AppState { events: events_tx };

    let app = Router::new()
        .route("/api/v1/health", get(health))
        .route("/api/v1/conversations/claim", post(claim_conversation))
        .route("/api/v1/events", get(events))
        .merge(SwaggerUi::new("/swagger").url("/api-doc/openapi.json", ApiDoc::openapi()))
        .with_state(state)
        .layer(CatchPanicLayer::new())
        .layer(CompressionLayer::new())
        .layer(RequestBodyLimitLayer::new(2 * 1024 * 1024))
        .layer(TimeoutLayer::new(Duration::from_secs(30)))
        .layer(PropagateRequestIdLayer::x_request_id())
        .layer(SetRequestIdLayer::x_request_id(MakeRequestUuid))
        .layer(TraceLayer::new_for_http());

    let bind = std::env::var("PLU_API_BIND").unwrap_or_else(|_| "127.0.0.1:8080".to_string());
    let listener = tokio::net::TcpListener::bind(&bind).await?;
    info!(%bind, "starting plu rust api");
    axum::serve(listener, app).await?;
    Ok(())
}
