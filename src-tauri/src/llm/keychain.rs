use super::errors::LlmError;
use serde::Serialize;

const SERVICE: &str = "com.takuyakou.loopvault";
const OPENAI_ACCOUNT: &str = "openai-api-key";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiKeyStatus {
    pub registered: bool,
}

fn entry() -> Result<keyring::Entry, LlmError> {
    keyring::Entry::new(SERVICE, OPENAI_ACCOUNT).map_err(|_| LlmError::SecretStoreUnavailable)
}

pub(crate) fn read_openai_api_key() -> Result<String, LlmError> {
    stored_api_key(entry()?.get_password())
}

fn stored_api_key(stored: Result<String, keyring::Error>) -> Result<String, LlmError> {
    match stored {
        Ok(key) if key.trim().is_empty() => Err(LlmError::ApiKeyMissing),
        Ok(key) => Ok(key),
        Err(keyring::Error::NoEntry) => Err(LlmError::ApiKeyMissing),
        Err(_) => Err(LlmError::SecretStoreUnavailable),
    }
}

#[tauri::command]
pub async fn openai_api_key_status() -> Result<ApiKeyStatus, LlmError> {
    tauri::async_runtime::spawn_blocking(|| match read_openai_api_key() {
        Ok(_) => Ok(ApiKeyStatus { registered: true }),
        Err(LlmError::ApiKeyMissing) => Ok(ApiKeyStatus { registered: false }),
        Err(error) => Err(error),
    })
    .await
    .map_err(|_| LlmError::SecretStoreUnavailable)?
}

#[tauri::command]
pub async fn delete_openai_api_key() -> Result<ApiKeyStatus, LlmError> {
    tauri::async_runtime::spawn_blocking(|| match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(ApiKeyStatus { registered: false }),
        Err(_) => Err(LlmError::SecretStoreUnavailable),
    })
    .await
    .map_err(|_| LlmError::SecretStoreUnavailable)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_payload_never_contains_the_key() {
        let json = serde_json::to_value(ApiKeyStatus { registered: true }).unwrap();

        assert_eq!(json, serde_json::json!({ "registered": true }));
        assert!(json.get("apiKey").is_none());
    }

    // review #32: an empty key in the store counted as a registered key.
    #[test]
    fn an_empty_stored_key_is_not_registered() {
        for empty in ["", "  "] {
            assert!(matches!(
                stored_api_key(Ok(empty.to_string())),
                Err(LlmError::ApiKeyMissing)
            ));
        }
        assert_eq!(
            stored_api_key(Ok("test-key".to_string())).unwrap(),
            "test-key"
        );
        assert!(matches!(
            stored_api_key(Err(keyring::Error::NoEntry)),
            Err(LlmError::ApiKeyMissing)
        ));
    }
}
