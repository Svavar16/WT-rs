//! AI workout routines. Gemini writes a two-week template with a weekly
//! multiplier per exercise; the app repeats it for `PLAN_WEEKS` weeks, growing
//! each one. A user can generate one routine every `DAYS_BETWEEN` days.
//!
//! Privacy: Gemini only gets age, sex, height, weight, goal weight and the
//! preferences. Never the email, name, phone or date of birth; emails and phone
//! numbers typed into the notes are removed.

use chrono::{DateTime, Duration, Utc};
use serde_json::{Value, json};
use sqlx::SqlitePool;

use super::{
    gemini::Gemini,
    model::{
        Completion, CompletionInput, CurrentRoutine, Plan, Progression, Routine, RoutineInput,
        RoutineRow, StartingWeightInput,
    },
    repository,
};
use crate::{error::AppError, users::service as users};

pub const PLAN_WEEKS: u32 = 13;
pub const DAYS_BETWEEN: i64 = 90;
const MAX_NOTES: usize = 500;

pub async fn current(
    pool: &SqlitePool,
    gemini: &Gemini,
    user_id: i64,
) -> Result<CurrentRoutine, AppError> {
    let routine = match repository::latest(pool, user_id).await? {
        Some(row) => Some(to_routine(row)?),
        None => None,
    };
    let next_generation_at = routine
        .as_ref()
        .and_then(|r| next_allowed(&r.created))
        .filter(|next| *next > Utc::now())
        .map(iso);
    Ok(CurrentRoutine {
        routine,
        next_generation_at,
        available: gemini.is_configured(),
    })
}

pub async fn generate(
    pool: &SqlitePool,
    gemini: &Gemini,
    user_id: i64,
    input: &RoutineInput,
) -> Result<Routine, AppError> {
    if !gemini.is_configured() {
        return Err(AppError::Unavailable(
            "Workout generation isn't set up on this server".into(),
        ));
    }
    validate(input)?;
    let _one_at_a_time = gemini.lock.lock().await;

    if let Some(latest) = repository::latest(pool, user_id).await?
        && let Some(next) = next_allowed(&latest.created)
        && next > Utc::now()
    {
        return Err(AppError::TooManyRequests(format!(
            "You can generate a new routine on {}",
            next.format("%Y-%m-%d")
        )));
    }

    let user = users::get_me(pool, user_id).await?;
    let (Some(age), Some(male), Some(height)) = (user.age, user.male, user.height) else {
        return Err(AppError::BadRequest(
            "Complete your profile (height, date of birth and sex) first".into(),
        ));
    };
    let weight = repository::latest_weight(pool, user_id).await?;
    let mut private_words: Vec<&str> = vec![&user.email];
    private_words.extend(user.user_name.as_deref());
    private_words.extend(user.phone_number.as_deref());

    let person = json!({
        "age": age,
        "sex": if male { "male" } else { "female" },
        "heightM": height,
        "weightKg": weight,
        "goalWeightKg": user.goal_weight,
    });
    let request = json!({
        "person": person,
        "goal": input.goal,
        "experience": input.experience,
        "daysPerWeek": input.days_per_week,
        "sessionMinutes": input.session_minutes,
        "equipment": input.equipment,
        "notes": input.notes.as_deref().map(|n| scrub(n, &private_words)),
    });

    let text = gemini
        .generate_json(
            &system_prompt(input),
            &request.to_string(),
            plan_schema(input.days_per_week),
        )
        .await?;
    let plan: Plan = serde_json::from_str(&text)
        .map_err(|e| AppError::BadGateway(format!("Gemini's plan didn't parse: {e}")))?;
    let plan = sanitize(plan)?;

    let input_json = serde_json::to_string(input).map_err(|e| AppError::Internal(e.to_string()))?;
    let plan_json = serde_json::to_string(&plan).map_err(|e| AppError::Internal(e.to_string()))?;
    let row = repository::insert(pool, user_id, &input_json, &plan_json, &gemini.model).await?;
    to_routine(row)
}

/// Sets one exercise's starting (week 1) weight; later weeks grow from it.
/// Doesn't count as a new routine, so the 90-day limit doesn't apply.
pub async fn set_starting_weight(
    pool: &SqlitePool,
    user_id: i64,
    id: i64,
    input: &StartingWeightInput,
) -> Result<Routine, AppError> {
    if !input.weight_kg.is_finite() || input.weight_kg <= 0.0 || input.weight_kg > 500.0 {
        return Err(AppError::BadRequest(
            "weightKg must be above 0 and at most 500".into(),
        ));
    }
    let row = repository::find(pool, user_id, id)
        .await?
        .ok_or(AppError::NotFound)?;
    let mut plan: Plan = serde_json::from_str(&row.plan)
        .map_err(|e| AppError::Internal(format!("stored routine is invalid: {e}")))?;
    let exercise = plan
        .weeks
        .get_mut(input.week)
        .and_then(|week| week.days.get_mut(input.day))
        .and_then(|day| day.exercises.get_mut(input.exercise))
        .ok_or_else(|| AppError::BadRequest("No such exercise in this routine".into()))?;
    exercise.weight_kg = Some((input.weight_kg * 100.0).round() / 100.0);

    let plan_json = serde_json::to_string(&plan).map_err(|e| AppError::Internal(e.to_string()))?;
    let row = repository::update_plan(pool, user_id, id, &plan_json)
        .await?
        .ok_or(AppError::NotFound)?;
    to_routine(row)
}

/// The finished exercises of one of the user's routines.
pub async fn completions(
    pool: &SqlitePool,
    user_id: i64,
    id: i64,
) -> Result<Vec<Completion>, AppError> {
    repository::find(pool, user_id, id)
        .await?
        .ok_or(AppError::NotFound)?;
    Ok(repository::completions(pool, id).await?)
}

/// Marks (or unmarks) one exercise of a week. The position must exist in the template.
pub async fn set_completion(
    pool: &SqlitePool,
    user_id: i64,
    id: i64,
    input: &CompletionInput,
) -> Result<(), AppError> {
    let row = repository::find(pool, user_id, id)
        .await?
        .ok_or(AppError::NotFound)?;
    let plan: Plan = serde_json::from_str(&row.plan)
        .map_err(|e| AppError::Internal(format!("stored routine is invalid: {e}")))?;

    let no_such_exercise = || AppError::BadRequest("No such exercise in this routine".into());
    if !(1..=i64::from(PLAN_WEEKS)).contains(&input.week) {
        return Err(no_such_exercise());
    }
    // Weeks 1 and 2 use the template's week 1 and 2; later weeks repeat them.
    let template_week = ((input.week - 1) % 2) as usize;
    let template = plan.weeks.get(template_week).ok_or_else(no_such_exercise)?;
    let day = usize::try_from(input.day)
        .ok()
        .and_then(|d| template.days.get(d))
        .ok_or_else(no_such_exercise)?;
    let has_exercise = usize::try_from(input.exercise)
        .ok()
        .is_some_and(|e| e < day.exercises.len());
    if !has_exercise {
        return Err(no_such_exercise());
    }

    let position = (input.week, input.day, input.exercise);
    if input.done {
        repository::mark_completed(pool, id, position).await?;
    } else {
        repository::unmark_completed(pool, id, position).await?;
    }
    Ok(())
}

fn validate(input: &RoutineInput) -> Result<(), AppError> {
    if !(2..=6).contains(&input.days_per_week) {
        return Err(AppError::BadRequest("daysPerWeek must be 2 to 6".into()));
    }
    if !(20..=120).contains(&input.session_minutes) {
        return Err(AppError::BadRequest(
            "sessionMinutes must be 20 to 120".into(),
        ));
    }
    if input
        .notes
        .as_deref()
        .is_some_and(|n| n.chars().count() > MAX_NOTES)
    {
        return Err(AppError::BadRequest(format!(
            "notes can be at most {MAX_NOTES} characters"
        )));
    }
    Ok(())
}

fn to_routine(row: RoutineRow) -> Result<Routine, AppError> {
    let bad = |e: serde_json::Error| AppError::Internal(format!("stored routine is invalid: {e}"));
    Ok(Routine {
        id: row.id,
        created: row.created,
        weeks: PLAN_WEEKS,
        input: serde_json::from_str(&row.input).map_err(bad)?,
        plan: serde_json::from_str(&row.plan).map_err(bad)?,
    })
}

fn next_allowed(created: &str) -> Option<DateTime<Utc>> {
    let created: DateTime<Utc> = created.parse().ok()?;
    Some(created + Duration::days(DAYS_BETWEEN))
}

fn iso(time: DateTime<Utc>) -> String {
    time.format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()
}

/// Removes emails, phone-like numbers and the user's own name/email/phone.
fn scrub(notes: &str, private_words: &[&str]) -> String {
    let mut text = notes.to_string();
    for word in private_words.iter().filter(|w| w.chars().count() >= 2) {
        text = replace_case_insensitive(&text, word, "[removed]");
    }
    text.split_whitespace()
        .map(|token| {
            let digits = token.chars().filter(char::is_ascii_digit).count();
            if token.contains('@') || digits >= 7 {
                "[removed]"
            } else {
                token
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn replace_case_insensitive(text: &str, word: &str, with: &str) -> String {
    let lower_text = text.to_lowercase();
    let lower_word = word.to_lowercase();
    // Lowercasing can change byte lengths for some letters; then skip, rather than cut mid-character.
    if lower_text.len() != text.len() || lower_word.len() != word.len() {
        return text.replace(word, with);
    }
    let mut out = String::new();
    let mut rest = 0;
    for (start, _) in lower_text.match_indices(&lower_word) {
        out.push_str(&text[rest..start]);
        out.push_str(with);
        rest = start + word.len();
    }
    out.push_str(&text[rest..]);
    out
}

/// Keeps the plan within sane bounds whatever the model produced.
fn sanitize(mut plan: Plan) -> Result<Plan, AppError> {
    if plan.weeks.len() != 2 {
        return Err(AppError::BadGateway(format!(
            "Gemini's plan had {} weeks, not 2",
            plan.weeks.len()
        )));
    }
    plan.title = truncate(&plan.title, 100);
    plan.summary = truncate(&plan.summary, 800);
    for week in &mut plan.weeks {
        week.days.truncate(7);
        if week.days.is_empty() {
            return Err(AppError::BadGateway(
                "Gemini's plan had an empty week".into(),
            ));
        }
        for day in &mut week.days {
            day.name = truncate(&day.name, 80);
            day.exercises.truncate(15);
            for ex in &mut day.exercises {
                ex.name = truncate(&ex.name, 80);
                ex.notes = ex.notes.as_deref().map(|n| truncate(n, 200));
                ex.sets = ex.sets.clamp(1, 10);
                ex.reps = ex.reps.map(|r| r.clamp(1, 100));
                ex.seconds = ex.seconds.map(|s| s.clamp(5, 3600));
                ex.weight_kg = ex.weight_kg.filter(|w| *w > 0.0).map(|w| w.min(500.0));
                ex.rest_seconds = ex.rest_seconds.min(600);
                // Progress only something the exercise has.
                let has_target = match ex.progression {
                    Progression::Weight => ex.weight_kg.is_some(),
                    Progression::Reps => ex.reps.is_some(),
                    Progression::Seconds => ex.seconds.is_some(),
                    Progression::None => true,
                };
                if !has_target {
                    ex.progression = Progression::None;
                }
                let max = match ex.progression {
                    Progression::Weight => 1.03,
                    Progression::Reps | Progression::Seconds => 1.05,
                    Progression::None => 1.0,
                };
                ex.weekly_multiplier = if ex.weekly_multiplier.is_finite() {
                    ex.weekly_multiplier.clamp(1.0, max)
                } else {
                    1.0
                };
            }
        }
    }
    Ok(plan)
}

fn truncate(text: &str, max: usize) -> String {
    text.trim().chars().take(max).collect()
}

fn system_prompt(input: &RoutineInput) -> String {
    let language = match input.language.as_deref() {
        Some("is") => "Icelandic",
        _ => "English",
    };
    format!(
        "You are an experienced, safety-minded strength and conditioning coach. \
         The user message is JSON describing a person and what they want. \
         Write a two-week training template (exactly 2 weeks, exactly {days} training days \
         each, each session fitting in {minutes} minutes including warm-up and rest). \
         The app repeats the template for {weeks} weeks and grows each exercise every week: \
         week n's value = week 1's value x weeklyMultiplier^(n-1), applied to the field named \
         by `progression` (weight, reps or seconds; none for warm-ups and mobility). \
         Use 1.01 to 1.03 for weight and 1.02 to 1.05 for reps or seconds, lower for beginners. \
         Give realistic starting weights in kg for this person's size and experience, \
         or null for bodyweight exercises. Respect anything in `notes` (injuries, dislikes). \
         Only use the available equipment ({equipment:?}). \
         Write all text (title, summary, day and exercise names, notes) in {language}. \
         Keep notes short (form cues).",
        days = input.days_per_week,
        minutes = input.session_minutes,
        weeks = PLAN_WEEKS,
        equipment = input.equipment,
    )
}

/// JSON Schema for `Plan`, in the subset Gemini supports.
fn plan_schema(days_per_week: u8) -> Value {
    let int_or_null = json!({ "type": ["integer", "null"] });
    let exercise = json!({
        "type": "object",
        "properties": {
            "name": { "type": "string" },
            "sets": { "type": "integer" },
            "reps": int_or_null,
            "seconds": int_or_null,
            "weightKg": { "type": ["number", "null"] },
            "restSeconds": { "type": "integer" },
            "progression": { "type": "string", "enum": ["weight", "reps", "seconds", "none"] },
            "weeklyMultiplier": { "type": "number" },
            "notes": { "type": ["string", "null"] },
        },
        "required": ["name", "sets", "reps", "seconds", "weightKg", "restSeconds",
                     "progression", "weeklyMultiplier", "notes"],
    });
    let day = json!({
        "type": "object",
        "properties": {
            "name": { "type": "string" },
            "exercises": { "type": "array", "items": exercise },
        },
        "required": ["name", "exercises"],
    });
    let week = json!({
        "type": "object",
        "properties": {
            "days": {
                "type": "array", "items": day,
                "minItems": days_per_week, "maxItems": days_per_week,
            },
        },
        "required": ["days"],
    });
    json!({
        "type": "object",
        "properties": {
            "title": { "type": "string" },
            "summary": { "type": "string" },
            "weeks": { "type": "array", "items": week, "minItems": 2, "maxItems": 2 },
        },
        "required": ["title", "summary", "weeks"],
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::routines::model::{Exercise, PlanDay, PlanWeek};

    #[test]
    fn scrub_removes_emails_phones_and_the_users_own_details() {
        let notes = "Bad knee. Mail me at me@x.is or 555 1234? 5551234. Sign: Svabbi, svabbi";
        let clean = scrub(notes, &["me@x.is", "Svabbi"]);
        assert!(!clean.contains('@'));
        assert!(!clean.contains("5551234"));
        assert!(!clean.to_lowercase().contains("svabbi"));
        assert!(clean.starts_with("Bad knee."));
    }

    fn exercise(progression: Progression, multiplier: f64) -> Exercise {
        Exercise {
            name: "Squat".into(),
            sets: 30,
            reps: Some(8),
            seconds: None,
            weight_kg: None,
            rest_seconds: 9999,
            progression,
            weekly_multiplier: multiplier,
            notes: None,
        }
    }

    fn plan(weeks: usize, ex: Exercise) -> Plan {
        let week = PlanWeek {
            days: vec![PlanDay {
                name: "Day 1".into(),
                exercises: vec![ex],
            }],
        };
        Plan {
            title: "t".into(),
            summary: "s".into(),
            weeks: vec![week; weeks],
        }
    }

    #[test]
    fn sanitize_clamps_numbers_and_drops_progression_without_a_target() {
        let p = sanitize(plan(2, exercise(Progression::Weight, 1.5))).unwrap();
        let ex = &p.weeks[0].days[0].exercises[0];
        assert_eq!(ex.sets, 10);
        assert_eq!(ex.rest_seconds, 600);
        assert_eq!(ex.progression, Progression::None, "no weight to grow");
        assert_eq!(ex.weekly_multiplier, 1.0);

        let p = sanitize(plan(2, exercise(Progression::Reps, 1.5))).unwrap();
        assert_eq!(p.weeks[0].days[0].exercises[0].weekly_multiplier, 1.05);
    }

    #[test]
    fn sanitize_rejects_a_plan_without_exactly_two_weeks() {
        assert!(sanitize(plan(1, exercise(Progression::None, 1.0))).is_err());
    }
}
