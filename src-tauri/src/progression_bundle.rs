// V433 U18: the Deck's 「書き出す」 bundle. The destination comes from the system dialog, so the check that the
// destination is a folder and the making of the new `HarmoDeck 書き出し …` folder happen here: the webview's `fs`
// scope only covers AppData and cannot look inside the chosen folder. The folder is made with `create_dir`, so
// another export that took the name first makes this one try ` (2)`, ` (3)` … — nothing is ever overwritten.
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::{SystemTime, UNIX_EPOCH},
};

/// V433 U18 §4: one bundle is at most this many files and this many bytes.
const MAX_BUNDLE_FILES: usize = 2000;
const MAX_BUNDLE_BYTES: u64 = 64 * 1024 * 1024;
/// V433 U18 §4: the ` (2)` search ends here rather than spinning forever on a folder full of exports.
const MAX_DIRECTORY_ATTEMPTS: usize = 1000;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BundleFileInput {
    relative_path: String,
    /// JSON text, or the MIDI bytes as Base64 (`encoding`).
    contents: String,
    encoding: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportBundleDto {
    folder_path: String,
    file_count: usize,
    total_bytes: u64,
}

/// V433 U18 §4: write one bundle into a newly made folder under `parent_dir` and answer where it went.
#[tauri::command]
pub fn export_progression_bundle(
    parent_dir: String,
    files: Vec<BundleFileInput>,
) -> Result<ExportBundleDto, String> {
    let parent = PathBuf::from(parent_dir);
    let metadata =
        fs::symlink_metadata(&parent).map_err(|_| "書き出し先のフォルダが見つかりません".to_string())?;
    if !plain_directory(&metadata) {
        return Err("書き出し先がフォルダではありません".to_string());
    }
    let folder =
        create_export_directory(&parent, &export_directory_base_name(&local_export_stamp()))?;
    let (file_count, total_bytes) = write_bundle(&folder, &files)?;
    // V433 FIX1: remember this one folder for the toast's 「開く」. Only the folder this command just made
    // is ever opened, so the webview cannot ask for any path of its choosing.
    remember_last_export(&folder);
    Ok(ExportBundleDto {
        folder_path: folder.to_string_lossy().into_owned(),
        file_count,
        total_bytes,
    })
}

/// V433 FIX1: the folder the last export made, for this run of the app only.
fn last_export_slot() -> &'static Mutex<Option<PathBuf>> {
    static SLOT: OnceLock<Mutex<Option<PathBuf>>> = OnceLock::new();
    SLOT.get_or_init(|| Mutex::new(None))
}

fn remember_last_export(folder: &Path) {
    if let Ok(mut slot) = last_export_slot().lock() {
        *slot = Some(folder.to_path_buf());
    }
}

/// V433 FIX1: open the folder the last export made, in the system file manager. An argument-less command:
/// the path is the one Rust remembered, never one the webview passes. A folder that has gone since (moved,
/// deleted) is an error, and the toast says so.
fn last_export_folder() -> Result<PathBuf, String> {
    let folder = last_export_slot()
        .lock()
        .ok()
        .and_then(|slot| slot.clone())
        .ok_or_else(|| "書き出したフォルダがありません".to_string())?;
    if !folder.is_dir() {
        return Err("書き出したフォルダが見つかりません".to_string());
    }
    Ok(folder)
}

#[tauri::command]
pub fn open_last_export_folder(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let folder = last_export_folder()?;
    app.opener()
        .open_path(folder.to_string_lossy().into_owned(), None::<&str>)
        .map_err(|_| "書き出したフォルダを開けませんでした".to_string())
}

/// V433 U18 §4: `HarmoDeck 書き出し YYYY-MM-DD HHmm`.
fn export_directory_base_name(stamp: &str) -> String {
    format!("HarmoDeck 書き出し {stamp}")
}

/// V433 U18 §4: make the folder, and on 「already exists」 try ` (2)`, ` (3)` … The returned path is the one made.
fn create_export_directory(parent: &Path, base_name: &str) -> Result<PathBuf, String> {
    for attempt in 1..=MAX_DIRECTORY_ATTEMPTS {
        let name = if attempt == 1 {
            base_name.to_string()
        } else {
            format!("{base_name} ({attempt})")
        };
        let candidate = parent.join(&name);
        match fs::create_dir(&candidate) {
            Ok(()) => return Ok(candidate),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => return Err("書き出し用のフォルダを作れませんでした".to_string()),
        }
    }
    Err("書き出し用のフォルダを作れませんでした".to_string())
}

fn plain_directory(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return false;
        }
    }
    metadata.is_dir() && !metadata.is_symlink()
}

/// Validate the entire bundle before the first write so an over-limit bundle leaves no partial files.
fn write_bundle(folder: &Path, files: &[BundleFileInput]) -> Result<(usize, u64), String> {
    enforce_limits(files.len(), 0)?;
    let mut decoded: Vec<(PathBuf, Vec<u8>)> = Vec::with_capacity(files.len());
    let mut total_bytes: u64 = 0;
    let mut seen = std::collections::HashSet::new();
    for file in files {
        let segments = validate_relative_path(&file.relative_path)?;
        // Windows treats `A.json` and `a.json` as one name, so the collision check does too.
        if !seen.insert(segments.join("/").to_lowercase()) {
            return Err("同じ名前のファイルが2つあります".to_string());
        }
        let bytes = decode_contents(&file.contents, &file.encoding)?;
        total_bytes = total_bytes.saturating_add(bytes.len() as u64);
        enforce_limits(decoded.len() + 1, total_bytes)?;
        let mut target = folder.to_path_buf();
        for segment in &segments {
            target.push(segment);
        }
        if !target.starts_with(folder) {
            return Err("相対パスが不正です".to_string());
        }
        if file.relative_path.to_ascii_lowercase().ends_with(".json") {
            serde_json::from_slice::<serde::de::IgnoredAny>(&bytes)
                .map_err(|_| "JSONの内容を確認できません".to_string())?;
        } else if bytes.len() < 14 || !bytes.starts_with(b"MThd") {
            return Err("MIDIヘッダーを確認できません".to_string());
        }
        decoded.push((target, bytes));
    }
    for (target, bytes) in &decoded {
        write_file_atomically(folder, target, bytes)?;
    }
    Ok((decoded.len(), total_bytes))
}

fn enforce_limits(file_count: usize, total_bytes: u64) -> Result<(), String> {
    if file_count == 0 {
        return Err("書き出すファイルがありません".to_string());
    }
    if file_count > MAX_BUNDLE_FILES {
        return Err(format!("ファイルが多すぎます（{MAX_BUNDLE_FILES} 件まで）"));
    }
    if total_bytes > MAX_BUNDLE_BYTES {
        return Err("書き出す量が多すぎます（64 MiB まで）".to_string());
    }
    Ok(())
}

/// V433 U18 §4: only `/`-separated relative paths inside the new folder are accepted. The path must not escape
/// (`..`), must not be absolute, carry a drive letter or `:`, and must not have an empty segment.
fn validate_relative_path(value: &str) -> Result<Vec<String>, String> {
    if value.is_empty()
        || value.starts_with('/')
        || value.contains('\\')
        || value.contains(':')
        || value
            .chars()
            .any(|character| (character as u32) < 0x20 || character == '\u{7f}')
    {
        return Err("相対パスが不正です".to_string());
    }
    let mut segments = Vec::new();
    for segment in value.split('/') {
        if segment.is_empty()
            || segment == "."
            || segment == ".."
            || segment.ends_with(' ')
            || segment.ends_with('.')
            || segment
                .chars()
                .any(|character| "<>\"|?*".contains(character))
            || segment.chars().count() > 200
            || is_windows_reserved_name(segment)
        {
            return Err("相対パスが不正です".to_string());
        }
        segments.push(segment.to_string());
    }
    // V434-R1 H-02: a bundle carries the JSON and MIDI files; an arbitrary extension (`.exe`, `.ps1`) was a way
    // to place any binary on disk through this command.
    let file_name = segments.last().map_or("", String::as_str).to_ascii_lowercase();
    if !(file_name.ends_with(".json") || file_name.ends_with(".mid") || file_name.ends_with(".midi")) {
        return Err("相対パスが不正です".to_string());
    }
    Ok(segments)
}

fn is_windows_reserved_name(value: &str) -> bool {
    let stem = value
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    let numbered = |prefix: &str| {
        stem.strip_prefix(prefix)
            .is_some_and(|rest| matches!(rest.as_bytes(), [b'1'..=b'9']))
    };
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") || numbered("COM") || numbered("LPT")
}

/// V433 U18 §4: JSON travels as text; MIDI as Base64 so a large file does not become a three-to-four-times
/// bigger array of numbers.
fn decode_contents(contents: &str, encoding: &str) -> Result<Vec<u8>, String> {
    match encoding {
        "utf8" => Ok(contents.as_bytes().to_vec()),
        "base64" => decode_base64(contents),
        _ => Err("ファイルの種類が不明です".to_string()),
    }
}

fn decode_base64(value: &str) -> Result<Vec<u8>, String> {
    let text = value.as_bytes();
    if text.is_empty() || text.len() % 4 != 0 {
        return Err("Base64 の長さが不正です".to_string());
    }
    let mut bytes = Vec::with_capacity(text.len() / 4 * 3);
    let chunks = text.len() / 4;
    for (index, group) in text.chunks(4).enumerate() {
        let last = index + 1 == chunks;
        let padding = if last {
            match (group[2], group[3]) {
                (b'=', b'=') => 2,
                (_, b'=') => 1,
                _ => 0,
            }
        } else {
            0
        };
        let mut values = [0u8; 4];
        for (position, byte) in group.iter().enumerate() {
            if *byte == b'=' {
                if padding == 0 || position < 4 - padding {
                    return Err("Base64 の文字が不正です".to_string());
                }
                continue;
            }
            values[position] = match byte {
                b'A'..=b'Z' => byte - b'A',
                b'a'..=b'z' => byte - b'a' + 26,
                b'0'..=b'9' => byte - b'0' + 52,
                b'+' => 62,
                b'/' => 63,
                _ => return Err("Base64 の文字が不正です".to_string()),
            };
        }
        let bits = ((values[0] as u32) << 18)
            | ((values[1] as u32) << 12)
            | ((values[2] as u32) << 6)
            | values[3] as u32;
        bytes.push((bits >> 16) as u8);
        if padding < 2 {
            bytes.push((bits >> 8) as u8);
        }
        if padding < 1 {
            bytes.push(bits as u8);
        }
    }
    Ok(bytes)
}

/// V433 U18 §4: write a temporary file beside the target and rename it into place, as the Deck's own saves do.
/// An existing target is refused, never replaced.
fn write_file_atomically(folder: &Path, target: &Path, bytes: &[u8]) -> Result<(), String> {
    if !target.starts_with(folder) {
        return Err("相対パスが不正です".to_string());
    }
    if fs::symlink_metadata(target).is_ok() {
        return Err("同じ名前のファイルが既にあります".to_string());
    }
    let parent = target
        .parent()
        .ok_or_else(|| "相対パスが不正です".to_string())?;
    // Check each newly created component without following links (including Windows junctions).
    let mut current = folder.to_path_buf();
    let check = |path: &Path| {
        if fs::symlink_metadata(path).is_ok_and(|meta| plain_directory(&meta)) {
            Ok(())
        } else {
            Err("書き出し先のフォルダを確認できません".to_string())
        }
    };
    check(folder)?;
    for component in parent.strip_prefix(folder).map_err(|_| "相対パスが不正です")? {
        current.push(component);
        if let Err(error) = fs::create_dir(&current) {
            if error.kind() != std::io::ErrorKind::AlreadyExists {
                return Err("書き出し用のフォルダを作れませんでした".to_string());
            }
        }
        check(&current)?;
    }
    let file_name = target
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "相対パスが不正です".to_string())?;
    let temporary = parent.join(format!(
        ".{file_name}.{}.{}.tmp",
        std::process::id(),
        unix_nanos()
    ));
    let result = (|| -> Result<(), String> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|_| "書き出しに失敗しました".to_string())?;
        file.write_all(bytes)
            .map_err(|_| "書き出しに失敗しました".to_string())?;
        file.sync_all()
            .map_err(|_| "書き出しに失敗しました".to_string())?;
        fs::rename(&temporary, target).map_err(|_| "書き出しに失敗しました".to_string())?;
        if let Ok(directory) = std::fs::File::open(parent) {
            let _ = directory.sync_all();
        }
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

/// V433 U18 §4: the folder's name uses the person's own clock, not UTC.
#[cfg(windows)]
fn local_export_stamp() -> String {
    use windows::Win32::System::SystemInformation::GetLocalTime;

    let time = unsafe { GetLocalTime() };
    format!(
        "{:04}-{:02}-{:02} {:02}{:02}",
        time.wYear, time.wMonth, time.wDay, time.wHour, time.wMinute
    )
}

/// The desktop app ships for Windows; another target (a test runner) still gets a name in the same shape.
#[cfg(not(windows))]
fn local_export_stamp() -> String {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or_default();
    let days = seconds / 86_400;
    let (year, month, day) = civil_from_days(days as i64);
    format!(
        "{year:04}-{month:02}-{day:02} {:02}{:02}",
        (seconds % 86_400) / 3_600,
        (seconds % 3_600) / 60
    )
}

/// Howard Hinnant's days-to-civil conversion, used only by the non-Windows fallback above.
#[cfg(not(windows))]
fn civil_from_days(days_since_epoch: i64) -> (i64, u32, u32) {
    let shifted = days_since_epoch + 719_468;
    let era = if shifted >= 0 {
        shifted
    } else {
        shifted - 146_096
    } / 146_097;
    let day_of_era = shifted - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_index = (5 * day_of_year + 2) / 153;
    let day = (day_of_year - (153 * month_index + 2) / 5 + 1) as u32;
    let month = if month_index < 10 {
        (month_index + 3) as u32
    } else {
        (month_index - 9) as u32
    };
    (year + i64::from(month <= 2), month, day)
}

fn unix_nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_directory(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "loop-vault-u18-{label}-{}-{}",
            std::process::id(),
            unix_nanos()
        ))
    }

    fn input(relative_path: &str, contents: &str, encoding: &str) -> BundleFileInput {
        BundleFileInput {
            relative_path: relative_path.to_string(),
            contents: contents.to_string(),
            encoding: encoding.to_string(),
        }
    }

    #[test]
    fn remembers_only_the_last_export_and_errors_once_that_folder_is_gone() {
        let first = test_directory("open-first");
        fs::create_dir_all(&first).unwrap();
        remember_last_export(&first);
        assert_eq!(last_export_folder().unwrap(), first);

        let second = test_directory("open-second");
        fs::create_dir_all(&second).unwrap();
        remember_last_export(&second);
        assert_eq!(last_export_folder().unwrap(), second);

        fs::remove_dir_all(&second).unwrap();
        assert!(last_export_folder().is_err());
    }

    #[test]
    fn names_the_new_folder_and_appends_a_number() {
        let parent = test_directory("names");
        fs::create_dir_all(&parent).unwrap();
        let base = export_directory_base_name("2026-12-10 1200");
        assert_eq!(base, "HarmoDeck 書き出し 2026-12-10 1200");

        let first = create_export_directory(&parent, &base).unwrap();
        let second = create_export_directory(&parent, &base).unwrap();
        let third = create_export_directory(&parent, &base).unwrap();

        assert_eq!(
            first.file_name().unwrap(),
            "HarmoDeck 書き出し 2026-12-10 1200"
        );
        assert_eq!(
            second.file_name().unwrap(),
            "HarmoDeck 書き出し 2026-12-10 1200 (2)"
        );
        assert_eq!(
            third.file_name().unwrap(),
            "HarmoDeck 書き出し 2026-12-10 1200 (3)"
        );
        assert!(first.is_dir() && second.is_dir() && third.is_dir());
        let _ = fs::remove_dir_all(parent);
    }

    #[test]
    fn decodes_base64_and_rejects_broken_text() {
        assert_eq!(decode_contents("AQID", "base64").unwrap(), vec![1, 2, 3]);
        assert_eq!(decode_contents("TWFu", "base64").unwrap(), b"Man".to_vec());
        assert_eq!(decode_contents("AQ==", "base64").unwrap(), vec![1]);
        assert_eq!(decode_contents("AQI=", "base64").unwrap(), vec![1, 2]);
        assert_eq!(
            decode_contents("C major", "utf8").unwrap(),
            b"C major".to_vec()
        );
        assert!(decode_contents("AQI", "base64").is_err());
        assert!(decode_contents("AQ=D", "base64").is_err());
        assert!(decode_contents("A=AA", "base64").is_err());
        assert!(decode_contents("AQID", "hex").is_err());
    }

    #[test]
    fn rejects_paths_that_would_leave_the_new_folder() {
        for path in [
            "",
            "/abs",
            "C:/x",
            "C:x",
            "..",
            "../x",
            "a/../b",
            "a//b",
            "a/",
            "a\\b",
            "a/b:c",
            "./a",
            "a/./b",
            "a/b.",
            "a/b ",
            "CON",
            "midi/CON/x.mid",
        ] {
            assert!(validate_relative_path(path).is_err(), "{path}");
        }
        assert_eq!(
            validate_relative_path("midi/Jazz/夜の 2-5-1.mid").unwrap(),
            vec![
                "midi".to_string(),
                "Jazz".to_string(),
                "夜の 2-5-1.mid".to_string()
            ]
        );
        assert!(validate_relative_path("harmodeck-progressions.json").is_ok());
    }

    #[test]
    fn writes_the_files_under_the_new_folder_and_never_overwrites() {
        let parent = test_directory("write");
        fs::create_dir_all(&parent).unwrap();
        let folder = create_export_directory(&parent, "bundle").unwrap();
        let midi = "TVRoZAAAAAYAAAABAGBNVHJrAAAABAD/LwA=";
        for bad in [input("broken.json", "{", "utf8"), input("broken.mid", "TWFu", "base64")] {
            assert!(write_bundle(&folder, &[bad]).is_err());
            assert_eq!(fs::read_dir(&folder).unwrap().count(), 0);
        }
        let files = vec![
            input("harmodeck-progressions.json", "{\"a\":1}", "utf8"),
            input("midi/Jazz/夜の 2-5-1.mid", midi, "base64"),
        ];

        let (count, total_bytes) = write_bundle(&folder, &files).unwrap();

        assert_eq!(count, 2);
        assert_eq!(total_bytes, 7 + 26);
        assert_eq!(
            fs::read(folder.join("harmodeck-progressions.json")).unwrap(),
            b"{\"a\":1}"
        );
        assert_eq!(
            fs::read(folder.join("midi/Jazz/夜の 2-5-1.mid")).unwrap(),
            decode_contents(midi, "base64").unwrap()
        );

        // A file that already exists is refused and keeps its content.
        assert!(write_bundle(
            &folder,
            &[input("harmodeck-progressions.json", "{}", "utf8")]
        )
        .is_err());
        assert_eq!(
            fs::read(folder.join("harmodeck-progressions.json")).unwrap(),
            b"{\"a\":1}"
        );

        // The same relative path twice in one request is refused before anything is written.
        let duplicate = vec![
            input("midi/Dup/a.mid", midi, "base64"),
            input("midi/Dup/a.mid", midi, "base64"),
        ];
        assert!(write_bundle(&folder, &duplicate).is_err());
        assert!(!folder.join("midi/Dup").exists());

        // No temporary file is left beside the target.
        let names: Vec<String> = fs::read_dir(folder.join("midi/Jazz"))
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(names, vec!["夜の 2-5-1.mid"]);
        let _ = fs::remove_dir_all(parent);
    }

    #[test]
    fn refuses_an_empty_bundle() {
        let parent = test_directory("empty");
        fs::create_dir_all(&parent).unwrap();
        let folder = create_export_directory(&parent, "bundle").unwrap();

        assert!(write_bundle(&folder, &[]).is_err());
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 0);
        let _ = fs::remove_dir_all(parent);
    }

    #[test]
    fn refuses_over_the_limits_without_writing_anything() {
        assert!(enforce_limits(MAX_BUNDLE_FILES + 1, 1).is_err());
        assert!(enforce_limits(1, MAX_BUNDLE_BYTES + 1).is_err());
        assert!(enforce_limits(MAX_BUNDLE_FILES, MAX_BUNDLE_BYTES).is_ok());

        let parent = test_directory("limits");
        fs::create_dir_all(&parent).unwrap();
        let folder = create_export_directory(&parent, "bundle").unwrap();
        let files: Vec<BundleFileInput> = (0..=MAX_BUNDLE_FILES)
            .map(|index| input(&format!("f{index}.json"), "{}", "utf8"))
            .collect();

        assert!(write_bundle(&folder, &files).is_err());
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 0);
        let _ = fs::remove_dir_all(parent);
    }

    #[test]
    fn the_command_refuses_a_destination_that_is_not_a_folder() {
        let missing = test_directory("missing");
        let error = export_progression_bundle(
            missing.to_string_lossy().into_owned(),
            vec![input("harmodeck-progressions.json", "{}", "utf8")],
        )
        .unwrap_err();
        assert_eq!(error, "書き出し先のフォルダが見つかりません");

        let parent = test_directory("file-parent");
        fs::create_dir_all(&parent).unwrap();
        let file = parent.join("not-a-folder");
        fs::write(&file, b"x").unwrap();
        let error = export_progression_bundle(
            file.to_string_lossy().into_owned(),
            vec![input("harmodeck-progressions.json", "{}", "utf8")],
        )
        .unwrap_err();
        assert_eq!(error, "書き出し先がフォルダではありません");
        let _ = fs::remove_dir_all(parent);
    }

    #[test]
    fn the_command_makes_the_folder_and_reports_it() {
        let parent = test_directory("command");
        fs::create_dir_all(&parent).unwrap();
        let result = export_progression_bundle(
            parent.to_string_lossy().into_owned(),
            vec![input("harmodeck-progressions.json", "{}\n", "utf8")],
        )
        .unwrap();

        let folder = PathBuf::from(&result.folder_path);
        assert_eq!(result.file_count, 1);
        assert_eq!(result.total_bytes, 3);
        assert!(folder.starts_with(&parent));
        assert!(folder
            .file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("HarmoDeck 書き出し "));
        assert_eq!(
            fs::read(folder.join("harmodeck-progressions.json")).unwrap(),
            b"{}\n"
        );
        let _ = fs::remove_dir_all(parent);
    }

    // V434-R1 H-02: the bundle may hold only the JSON and MIDI files it is for.
    #[test]
    fn refuses_a_non_bundle_extension() {
        for path in ["payload.exe", "scripts/run.ps1", "notes.txt", "midi/Jazz/a.mid.exe"] {
            assert!(validate_relative_path(path).is_err(), "{path}");
        }
        for path in ["harmodeck-progressions.json", "midi/Jazz/夜の 2-5-1.mid", "midi/a.MIDI"] {
            assert!(validate_relative_path(path).is_ok(), "{path}");
        }
    }
}
