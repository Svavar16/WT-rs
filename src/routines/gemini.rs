//! A small client for Google's Gemini API (`generateContent` with JSON output).
//! Configured from the environment:
//! - `GEMINI_API_KEY`: without it, generating a routine answers 503.
//! - `GEMINI_MODEL`: defaults to `DEFAULT_MODEL`.

use std::{sync::Arc, time::Duration};

use serde_json::{Value, json};
use tokio::sync::Mutex;

use crate::error::AppError;

pub const DEFAULT_MODEL: &str = "gemini-3.5-flash-lite";
const BASE_URL: &str = "https://generativelanguage.googleapis.com";

/// Cheap to clone: the HTTP client and the lock are shared handles.
#[derive(Clone)]
pub struct Gemini {
    client: reqwest::Client,
    api_key: Option<String>,
    pub model: String,
    base_url: String,
    /// One generation at a time, so two quick clicks can't both pass the
    /// once-every-3-months check and pay for two routines.
    pub lock: Arc<Mutex<()>>,
}

impl Gemini {
    pub fn new(api_key: Option<String>, model: String, base_url: String) -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(120))
            .build()
            .expect("failed to build HTTP client");
        Gemini {
            client,
            api_key,
            model,
            base_url,
            lock: Arc::default(),
        }
    }

    pub fn from_env() -> Self {
        let api_key = std::env::var("GEMINI_API_KEY")
            .ok()
            .filter(|k| !k.is_empty());
        let model = std::env::var("GEMINI_MODEL").unwrap_or_else(|_| DEFAULT_MODEL.to_string());
        Gemini::new(api_key, model, BASE_URL.to_string())
    }

    /// False without an API key: generating would answer 503.
    pub fn is_configured(&self) -> bool {
        self.api_key.is_some()
    }

    /// Sends the prompts and returns the model's JSON text (matching `schema`).
    pub async fn generate_json(
        &self,
        system: &str,
        prompt: &str,
        schema: Value,
    ) -> Result<String, AppError> {
        let Some(api_key) = &self.api_key else {
            return Err(AppError::Unavailable(
                "Workout generation isn't set up on this server".into(),
            ));
        };
        let url = format!(
            "{}/v1beta/models/{}:generateContent",
            self.base_url, self.model
        );
        let body = json!({
            "systemInstruction": { "parts": [{ "text": system }] },
            "contents": [{ "role": "user", "parts": [{ "text": prompt }] }],
            "generationConfig": {
                "responseMimeType": "application/json",
                "responseJsonSchema": schema,
            },
        });
        let response = self
            .client
            .post(url)
            .header("x-goog-api-key", api_key)
            .json(&body)
            .send()
            .await
            .map_err(|e| AppError::BadGateway(format!("Gemini request failed: {e}")))?;
        let status = response.status();
        let text = response
            .text()
            .await
            .map_err(|e| AppError::BadGateway(format!("Gemini response unreadable: {e}")))?;
        if !status.is_success() {
            let start: String = text.chars().take(500).collect();
            return Err(AppError::BadGateway(format!(
                "Gemini answered {status}: {start}"
            )));
        }
        answer_text(&text).ok_or_else(|| AppError::BadGateway("Gemini response had no text".into()))
    }
}

/// The answer's text: `candidates[0].content.parts[*].text`, skipping "thought"
/// parts, without a ```json fence if the model added one.
fn answer_text(response: &str) -> Option<String> {
    let value: Value = serde_json::from_str(response).ok()?;
    let parts = value["candidates"][0]["content"]["parts"].as_array()?;
    let text: String = parts
        .iter()
        .filter(|p| p["thought"] != Value::Bool(true))
        .filter_map(|p| p["text"].as_str())
        .collect();
    let trimmed = text.trim();
    let unfenced = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .and_then(|t| t.strip_suffix("```"))
        .unwrap_or(trimmed);
    Some(unfenced.trim().to_string()).filter(|t| !t.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_text_skipping_thoughts_and_fences() {
        let response = json!({
            "candidates": [{ "content": { "parts": [
                { "text": "thinking...", "thought": true },
                { "text": "```json\n{\"a\":1}\n```" }
            ]}}]
        });
        assert_eq!(
            answer_text(&response.to_string()).as_deref(),
            Some("{\"a\":1}")
        );
        assert_eq!(answer_text("{\"candidates\":[]}"), None);
    }
}
