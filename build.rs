// Tells cargo to recompile when anything in migrations/ changes.
// `sqlx::migrate!()` embeds the .sql files at compile time, but cargo doesn't
// know about them, so without this a new or edited migration can be silently
// ignored until some .rs file changes.
fn main() {
    println!("cargo:rerun-if-changed=migrations");
}
