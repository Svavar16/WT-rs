use super::model::{UpdateUserInput, UserRow};
use sqlx::SqlitePool;

pub async fn find_by_id(pool: &SqlitePool, id: i64) -> Result<Option<UserRow>, sqlx::Error> {
    sqlx::query_as::<_, UserRow>(
        "SELECT id, email, user_name, phone_number, height, date_of_birth, male 
        from users where id = ?",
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
    sqlx::query_as(
        "
    UPDATE users SET
    user_name     = COALESCE(?, user_name),
    phone_number  = COALESCE(?, phone_number),
    height        = COALESCE(?, height),
    date_of_birth = COALESCE(?, date_of_birth),
    male          = COALESCE(?, male)
WHERE id = ?
RETURNING id, email, user_name, phone_number, height, date_of_birth, male
    ",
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
