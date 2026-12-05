use sqlx::SqlitePool;

use super::repository;

pub async fn health(pool: &SqlitePool) -> Result<(), sqlx::Error> {
    return repository::health(pool).await;
}
