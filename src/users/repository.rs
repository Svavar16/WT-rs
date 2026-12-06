use super::model::{UpdateUserInput, UserRow};
use sqlx::SqlitePool;

pub async fn find_by_id(pool: &SqlitePool, id: i64) -> Result<Option<UserRow>, sqlx::Error> {
    sqlx::query_as::<_, UserRow>(
        "SELECT id, email, user_name, phone_number, height, date_of_birth, male
        FROM users WHERE id = ?",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
}

pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &UpdateUserInput,
) -> Result<Option<UserRow>, sqlx::Error> {
    // PUT replaces the whole profile: a field that is null (or left out) is cleared.
    sqlx::query_as(
        "UPDATE users SET
            user_name     = ?,
            phone_number  = ?,
            height        = ?,
            date_of_birth = ?,
            male          = ?
        WHERE id = ?
        RETURNING id, email, user_name, phone_number, height, date_of_birth, male",
    )
    .bind(&input.user_name)
    .bind(&input.phone_number)
    .bind(input.height)
    .bind(input.date_of_birth)
    .bind(input.male)
    .bind(id)
    .fetch_optional(pool)
    .await
}
