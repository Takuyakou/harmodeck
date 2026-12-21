use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::Manager;

const MIDI_EXPORT_CACHE_DIR: &str = "midi-export";
const MIDI_EXPORT_TTL: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Default)]
pub struct MidiExportState {
    artifacts: Mutex<HashMap<String, PreparedMidiArtifact>>,
    next_id: AtomicU64,
}

#[derive(Clone)]
struct PreparedMidiArtifact {
    drag_token: String,
    file_name: String,
    temp_path: PathBuf,
    bytes_length: usize,
    prepared_at: u64,
    expires_at: u64,
    content_hash: String,
}

impl MidiExportState {
    fn prepared_artifact(
        &self,
        drag_token: &str,
        now: u64,
    ) -> Result<PreparedMidiArtifact, String> {
        let mut artifacts = self
            .artifacts
            .lock()
            .map_err(|_| "MIDI drag preparation is unavailable.".to_string())?;
        let artifact = artifacts
            .get(drag_token)
            .cloned()
            .ok_or_else(|| "The prepared MIDI drag has expired. Try dragging again.".to_string())?;
        if artifact.expires_at <= now {
            artifacts.remove(drag_token);
            return Err("The prepared MIDI drag has expired. Try dragging again.".to_string());
        }
        Ok(artifact)
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedMidiFileDto {
    bytes_length: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparedMidiArtifactDto {
    drag_token: String,
    file_name: String,
    temp_path: String,
    bytes_length: usize,
    prepared_at: u64,
    expires_at: u64,
    content_hash: String,
    reused: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupMidiExportsDto {
    removed: usize,
    skipped: usize,
}

#[tauri::command]
pub async fn save_progression_midi(
    window: tauri::WebviewWindow,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<Option<SavedMidiFileDto>, String> {
    use tauri_plugin_dialog::DialogExt;

    validate_midi_bytes(&bytes)?;
    if window.label() != "main" {
        return Err("Unavailable in this window.".into());
    }
    // The renderer suggests only a leaf name. Never return a reusable write grant to it.
    tauri::async_runtime::spawn_blocking(move || {
        let Some(selected) = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(sanitize_midi_file_name(&file_name))
            .add_filter("MIDI", &["mid", "midi"])
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let chosen = selected
            .into_path()
            .map_err(|_| "The selected MIDI destination is invalid.".to_string())?;
        save_selected_midi(chosen, &bytes).map(Some)
    })
    .await
    .map_err(|_| "The MIDI save dialog is unavailable.".to_string())?
}

fn save_selected_midi(chosen: PathBuf, bytes: &[u8]) -> Result<SavedMidiFileDto, String> {
    let path = normalized_save_path(chosen.clone())?;
    if chosen == path {
        atomic_write(&path, bytes)?;
    } else {
        // The native overwrite confirmation covered only the exact path selected.
        let mut file = OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&path)
            .map_err(safe_io_error)?;
        if let Err(error) = file.write_all(bytes).and_then(|_| file.sync_all()) {
            drop(file);
            let _ = fs::remove_file(path);
            return Err(safe_io_error(error));
        }
    }
    Ok(SavedMidiFileDto {
        bytes_length: bytes.len(),
    })
}

#[tauri::command]
pub fn prepare_progression_midi_drag(
    app: tauri::AppHandle,
    state: tauri::State<'_, MidiExportState>,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<PreparedMidiArtifactDto, String> {
    validate_midi_bytes(&bytes)?;
    let cache_dir = midi_export_cache_dir(&app)?;
    fs::create_dir_all(&cache_dir).map_err(safe_io_error)?;
    let content_hash = sha256_hex(&bytes);
    // P26 C9f: the DAW receives the progression's own name, so the file keeps that name inside a folder
    // named by the content hash; two progressions with one name never share a path.
    let file_name = sanitize_midi_file_name(&file_name);
    let hash_dir = cache_dir.join(&content_hash);
    fs::create_dir_all(&hash_dir).map_err(safe_io_error)?;
    let temp_path = hash_dir.join(&file_name);
    let reused = reusable_cache_file(&temp_path, &bytes);
    if !reused {
        atomic_write(&temp_path, &bytes)?;
    }

    let prepared_at = unix_seconds();
    let expires_at = prepared_at + MIDI_EXPORT_TTL.as_secs();
    let drag_token = format!(
        "progression-midi-{}-{}",
        prepared_at,
        state.next_id.fetch_add(1, Ordering::Relaxed)
    );
    let artifact = PreparedMidiArtifact {
        drag_token: drag_token.clone(),
        file_name,
        temp_path,
        bytes_length: bytes.len(),
        prepared_at,
        expires_at,
        content_hash,
    };
    let dto = artifact.to_dto(reused);
    state
        .artifacts
        .lock()
        .map_err(|_| "MIDI export cache is unavailable.".to_string())?
        .insert(drag_token, artifact);
    Ok(dto)
}

#[tauri::command]
pub fn cleanup_stale_progression_midi_exports(
    app: tauri::AppHandle,
) -> Result<CleanupMidiExportsDto, String> {
    let cache_dir = midi_export_cache_dir(&app)?;
    Ok(cleanup_stale_files(&cache_dir, SystemTime::now()))
}

pub fn startup_cleanup(app: &tauri::AppHandle) {
    if let Ok(cache_dir) = midi_export_cache_dir(app) {
        let _ = cleanup_stale_files(&cache_dir, SystemTime::now());
    }
}

fn midi_export_cache_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_cache_dir()
        .map(|path| path.join(MIDI_EXPORT_CACHE_DIR))
        .map_err(|_| "MIDI export cache is unavailable.".to_string())
}

fn validate_midi_bytes(bytes: &[u8]) -> Result<(), String> {
    // V434-R1 H-02: a generated MIDI file is small; the 16 MiB cap stops a huge payload from filling the disk.
    if bytes.len() < 14 || &bytes[0..4] != b"MThd" || bytes.len() > 16 * 1024 * 1024 {
        return Err("Generated MIDI data is invalid.".to_string());
    }
    Ok(())
}

fn normalized_save_path(mut path: PathBuf) -> Result<PathBuf, String> {
    if path.file_name().is_none() {
        return Err("The selected MIDI file name is invalid.".to_string());
    }
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase);
    match extension.as_deref() {
        Some("mid" | "midi") => {}
        Some(_) | None => {
            let file_name = path
                .file_name()
                .and_then(|value| value.to_str())
                .ok_or_else(|| "The selected MIDI file name is invalid.".to_string())?;
            path.set_file_name(format!("{file_name}.mid"));
        }
    }
    Ok(path)
}

fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "The selected MIDI destination is invalid.".to_string())?;
    if !parent.exists() {
        return Err("The selected MIDI destination does not exist.".to_string());
    }
    let file_name = path
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "The selected MIDI file name is invalid.".to_string())?;
    let temp_path = parent.join(format!(
        ".{file_name}.{}.{}.tmp",
        std::process::id(),
        unix_nanos()
    ));
    let write_result = (|| -> Result<(), String> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp_path)
            .map_err(safe_io_error)?;
        file.write_all(bytes).map_err(safe_io_error)?;
        file.sync_all().map_err(safe_io_error)?;
        atomic_replace(&temp_path, path)?;
        if let Ok(directory) = File::open(parent) {
            let _ = directory.sync_all();
        }
        Ok(())
    })();
    if write_result.is_err() {
        let _ = fs::remove_file(&temp_path);
    }
    write_result
}

#[cfg(windows)]
fn atomic_replace(from: &Path, to: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::{
        MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
    };

    let mut from_wide: Vec<u16> = from.as_os_str().encode_wide().collect();
    from_wide.push(0);
    let mut to_wide: Vec<u16> = to.as_os_str().encode_wide().collect();
    to_wide.push(0);
    unsafe {
        MoveFileExW(
            PCWSTR(from_wide.as_ptr()),
            PCWSTR(to_wide.as_ptr()),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
        .map_err(|_| "The MIDI file could not be finalized.".to_string())
    }
}

#[cfg(not(windows))]
fn atomic_replace(from: &Path, to: &Path) -> Result<(), String> {
    fs::rename(from, to).map_err(safe_io_error)
}

fn reusable_cache_file(path: &Path, bytes: &[u8]) -> bool {
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.is_file() && !metadata.file_type().is_symlink() => metadata,
        _ => return false,
    };
    if metadata.len() != bytes.len() as u64 || metadata.len() == 0 {
        return false;
    }
    let mut existing = Vec::with_capacity(bytes.len());
    File::open(path)
        .and_then(|mut file| file.read_to_end(&mut existing))
        .is_ok()
        && existing == bytes
}

pub(crate) fn validated_drag_path(
    app: &tauri::AppHandle,
    state: &MidiExportState,
    drag_token: &str,
) -> Result<PathBuf, String> {
    let artifact = state.prepared_artifact(drag_token, unix_seconds())?;
    let cache_dir = midi_export_cache_dir(app)?;
    let hash_dir = cache_dir.join(&artifact.content_hash);
    if artifact.temp_path.parent() != Some(hash_dir.as_path())
        || !has_midi_extension(&artifact.temp_path)
    {
        return Err("The prepared MIDI drag is invalid. Try dragging again.".to_string());
    }
    let metadata = fs::symlink_metadata(&artifact.temp_path)
        .map_err(|_| "The prepared MIDI drag is unavailable. Try dragging again.".to_string())?;
    if !metadata.is_file()
        || metadata.file_type().is_symlink()
        || metadata.len() == 0
        || metadata.len() != artifact.bytes_length as u64
    {
        return Err("The prepared MIDI drag is unavailable. Try dragging again.".to_string());
    }
    let bytes = fs::read(&artifact.temp_path)
        .map_err(|_| "The prepared MIDI drag is unavailable. Try dragging again.".to_string())?;
    if sha256_hex(&bytes) != artifact.content_hash {
        return Err("The prepared MIDI drag is invalid. Try dragging again.".to_string());
    }
    Ok(artifact.temp_path)
}

fn lowercase_extension(path: &Path) -> Option<String> {
    path.extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
}

fn has_midi_extension(path: &Path) -> bool {
    matches!(lowercase_extension(path).as_deref(), Some("mid" | "midi"))
}

fn cleanup_stale_files(cache_dir: &Path, now: SystemTime) -> CleanupMidiExportsDto {
    cleanup_stale_entries(cache_dir, now, true)
}

fn cleanup_stale_entries(
    cache_dir: &Path,
    now: SystemTime,
    descend: bool,
) -> CleanupMidiExportsDto {
    let mut result = CleanupMidiExportsDto {
        removed: 0,
        skipped: 0,
    };
    let entries = match fs::read_dir(cache_dir) {
        Ok(entries) => entries,
        Err(_) => return result,
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let metadata = match fs::symlink_metadata(&path) {
            Ok(metadata) => metadata,
            Err(_) => {
                result.skipped += 1;
                continue;
            }
        };
        if descend && metadata.is_dir() && !metadata.file_type().is_symlink() {
            // P26 C9f: a content-hash folder holds the named files; clean it, and drop it once it has been
            // emptied (remove_dir fails while a file is left in it).
            let inner = cleanup_stale_entries(&path, now, false);
            result.removed += inner.removed;
            result.skipped += inner.skipped;
            if inner.removed > 0 {
                let _ = fs::remove_dir(&path);
            }
            continue;
        }
        if !metadata.is_file() || metadata.file_type().is_symlink() {
            result.skipped += 1;
            continue;
        }
        if !matches!(
            lowercase_extension(&path).as_deref(),
            Some("mid" | "midi" | "tmp")
        ) {
            result.skipped += 1;
            continue;
        }
        let modified = metadata.modified().unwrap_or(UNIX_EPOCH);
        let stale = now
            .duration_since(modified)
            .map(|age| age >= MIDI_EXPORT_TTL)
            .unwrap_or(false);
        if stale && fs::remove_file(&path).is_ok() {
            result.removed += 1;
        } else {
            result.skipped += 1;
        }
    }
    result
}

/// P26 C9f: the same rules as `sanitizeProgressionMidiFileName` (src/midiExport/fileService.ts): keep the
/// name's own letters, replace control characters, `<>:"/\|?*` and whitespace with `-` (one `-` for a run),
/// drop trailing dots/spaces/dashes, and fall back to `loop-vault-progression` when nothing usable is left
/// or the stem is a reserved device name.
fn sanitize_midi_file_name(value: &str) -> String {
    let replaced: String = value
        .chars()
        .map(|character| {
            if (character as u32) <= 31 || "<>:\"/\\|?*".contains(character) {
                '-'
            } else {
                character
            }
        })
        .collect();
    let mut collapsed = String::new();
    for character in replaced.trim_end_matches(['.', ' ']).chars() {
        let character = if character.is_whitespace() {
            '-'
        } else {
            character
        };
        if character == '-' && collapsed.ends_with('-') {
            continue;
        }
        collapsed.push(character);
    }
    let truncated: String = collapsed.chars().take(96).collect();
    let mut safe = truncated.trim_end_matches('-').to_string();
    if safe.is_empty() || is_windows_reserved_name(&safe) {
        safe = "loop-vault-progression".to_string();
    }
    if !safe.to_ascii_lowercase().ends_with(".mid") && !safe.to_ascii_lowercase().ends_with(".midi")
    {
        safe.push_str(".mid");
    }
    safe
}

fn is_windows_reserved_name(value: &str) -> bool {
    let stem = value
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    // P26 C9f: non-ASCII names reach here now, so no byte slicing (a 4-byte stem may split a character).
    let numbered = |prefix: &str| {
        stem.strip_prefix(prefix)
            .is_some_and(|rest| matches!(rest.as_bytes(), [b'1'..=b'9']))
    };
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") || numbered("COM") || numbered("LPT")
}

fn sha256_hex(bytes: &[u8]) -> String {
    // sha2 0.11 no longer prints the digest as hex, so the bytes are put out one by one.
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn safe_io_error(_error: std::io::Error) -> String {
    "The MIDI file could not be written.".to_string()
}

fn unix_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or_default()
}

fn unix_nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default()
}

impl PreparedMidiArtifact {
    fn to_dto(&self, reused: bool) -> PreparedMidiArtifactDto {
        PreparedMidiArtifactDto {
            drag_token: self.drag_token.clone(),
            file_name: self.file_name.clone(),
            temp_path: self.temp_path.to_string_lossy().into_owned(),
            bytes_length: self.bytes_length,
            prepared_at: self.prepared_at,
            expires_at: self.expires_at,
            content_hash: self.content_hash.clone(),
            reused,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIDI_BYTES: &[u8] = b"MThd\0\0\0\x06\0\x01\0\x01\x01\xe0MTrk";

    #[test]
    fn appending_an_extension_cannot_overwrite_an_unconfirmed_file() {
        let dir = std::env::temp_dir().join(format!("hd-save-{}", unix_nanos()));
        fs::create_dir(&dir).unwrap();
        let chosen = dir.join("clip");
        assert!(save_selected_midi(chosen.clone(), b"first").is_ok());
        assert!(save_selected_midi(chosen, b"second").is_err());
        let output = dir.join("clip.mid");
        assert_eq!(fs::read(&output).unwrap(), b"first");
        fs::remove_file(output).unwrap();
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn sanitizes_midi_file_names() {
        assert_eq!(
            sanitize_midi_file_name("progression.mid"),
            "progression.mid"
        );
        assert_eq!(
            sanitize_midi_file_name("my: progression"),
            "my-progression.mid"
        );
        assert_eq!(sanitize_midi_file_name("CON"), "loop-vault-progression.mid");
        assert_eq!(
            sanitize_midi_file_name("COM1.mid"),
            "loop-vault-progression.mid"
        );
        // P26 C9f: the progression's own letters stay; only what Windows refuses is replaced.
        assert_eq!(sanitize_midi_file_name("夜の進行.mid"), "夜の進行.mid");
        assert_eq!(sanitize_midi_file_name("あいう"), "あいう.mid");
        assert_eq!(sanitize_midi_file_name("A/B\\C*D\u{1}E"), "A-B-C-D-E.mid");
        assert_eq!(
            sanitize_midi_file_name("区切り1（1〜70小節）...  "),
            "区切り1（1〜70小節）.mid"
        );
        assert_eq!(sanitize_midi_file_name(""), "loop-vault-progression.mid");
        assert_eq!(sanitize_midi_file_name("?*"), "loop-vault-progression.mid");
        assert_eq!(sanitize_midi_file_name(&"a".repeat(150)).len(), 100);
    }

    #[test]
    fn sha256_hex_matches_the_standard_test_vector() {
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn atomic_write_replaces_complete_content_and_leaves_no_partial_file() {
        let directory = test_directory("atomic");
        fs::create_dir_all(&directory).unwrap();
        let path = directory.join("clip.mid");
        fs::write(&path, b"old").unwrap();

        atomic_write(&path, MIDI_BYTES).unwrap();

        assert_eq!(fs::read(&path).unwrap(), MIDI_BYTES);
        assert_eq!(fs::read_dir(&directory).unwrap().count(), 1);
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn cache_reuse_requires_exact_nonzero_regular_file() {
        let directory = test_directory("reuse");
        fs::create_dir_all(&directory).unwrap();
        let path = directory.join("clip.mid");
        fs::write(&path, MIDI_BYTES).unwrap();
        assert!(reusable_cache_file(&path, MIDI_BYTES));
        assert!(!reusable_cache_file(&path, b"different"));
        fs::write(&path, []).unwrap();
        assert!(!reusable_cache_file(&path, &[]));
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn cleanup_only_removes_stale_mid_and_tmp_files_inside_cache_directory() {
        let directory = test_directory("cleanup");
        fs::create_dir_all(&directory).unwrap();
        let stale_mid = directory.join("stale.mid");
        let keep_json = directory.join("keep.json");
        fs::write(&stale_mid, MIDI_BYTES).unwrap();
        fs::write(&keep_json, b"keep").unwrap();

        let result = cleanup_stale_files(
            &directory,
            SystemTime::now() + MIDI_EXPORT_TTL + Duration::from_secs(1),
        );

        assert_eq!(result.removed, 1);
        assert!(!stale_mid.exists());
        assert!(keep_json.exists());
        let _ = fs::remove_dir_all(directory);
    }

    // review #11: the extension was compared case-sensitively, and a stale `.midi` was never cleaned up.
    #[test]
    fn cleanup_removes_stale_midi_files_whatever_the_case_of_the_extension() {
        let directory = test_directory("cleanup-case");
        fs::create_dir_all(&directory).unwrap();
        let names = ["upper.MID", "long.midi", "mixed.Midi", "temp.TMP"];
        for name in names {
            fs::write(directory.join(name), MIDI_BYTES).unwrap();
        }
        let keep_json = directory.join("keep.JSON");
        fs::write(&keep_json, b"keep").unwrap();

        let result = cleanup_stale_files(
            &directory,
            SystemTime::now() + MIDI_EXPORT_TTL + Duration::from_secs(1),
        );

        assert_eq!(result.removed, names.len());
        assert!(names.iter().all(|name| !directory.join(name).exists()));
        assert!(keep_json.exists());
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn a_prepared_drag_file_named_with_an_upper_case_extension_is_a_midi_file() {
        let name = sanitize_midi_file_name("Song.MID");
        assert_eq!(name, "Song.MID");
        assert!(has_midi_extension(&PathBuf::from(name)));
        assert!(has_midi_extension(&PathBuf::from("Song.Midi")));
        assert!(!has_midi_extension(&PathBuf::from("Song.tmp")));
    }

    #[test]
    fn cleanup_removes_stale_named_files_inside_hash_folders_and_the_emptied_folder() {
        let directory = test_directory("cleanup-hash");
        let hash_dir = directory.join(sha256_hex(MIDI_BYTES));
        fs::create_dir_all(&hash_dir).unwrap();
        let named = hash_dir.join("夜の進行.mid");
        fs::write(&named, MIDI_BYTES).unwrap();

        assert_eq!(
            cleanup_stale_files(&directory, SystemTime::now()).removed,
            0
        );
        assert!(named.exists());

        let result = cleanup_stale_files(
            &directory,
            SystemTime::now() + MIDI_EXPORT_TTL + Duration::from_secs(1),
        );
        assert_eq!(result.removed, 1);
        assert!(!hash_dir.exists());
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn rejects_zero_byte_and_non_midi_payloads() {
        assert!(validate_midi_bytes(&[]).is_err());
        assert!(validate_midi_bytes(b"not-midi-bytes").is_err());
        assert!(validate_midi_bytes(MIDI_BYTES).is_ok());
    }

    #[test]
    fn rejects_a_payload_over_the_size_cap() {
        let mut huge = vec![0u8; 16 * 1024 * 1024 + 1];
        huge[0..4].copy_from_slice(b"MThd");
        assert!(validate_midi_bytes(&huge).is_err());
    }

    #[test]
    fn expired_drag_tokens_are_removed() {
        let state = MidiExportState::default();
        state.artifacts.lock().unwrap().insert(
            "expired".to_string(),
            PreparedMidiArtifact {
                drag_token: "expired".to_string(),
                file_name: "clip.mid".to_string(),
                temp_path: PathBuf::from("clip.mid"),
                bytes_length: MIDI_BYTES.len(),
                prepared_at: 10,
                expires_at: 20,
                content_hash: sha256_hex(MIDI_BYTES),
            },
        );

        assert!(state.prepared_artifact("expired", 20).is_err());
        assert!(!state.artifacts.lock().unwrap().contains_key("expired"));
    }

    fn test_directory(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "loop-vault-p514-{label}-{}-{}",
            std::process::id(),
            unix_nanos()
        ))
    }
}
