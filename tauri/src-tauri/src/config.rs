//! columns.json — same format as the Electron version, stored separately
//! (in this app's own config dir) so the two versions never fight over it.
//! On first run the Electron version's file is copied in, so both show the
//! same columns for a fair comparison.
//!
//! Saving writes a temp file and renames it over columns.json, so a crash
//! mid-write can't leave a half-written file. If columns.json still turns
//! out unreadable, it is moved aside to columns.json.broken-<time> and the
//! app starts with no columns — never silently with the Electron version's
//! (possibly long outdated) columns, which the next save would then keep.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tauri::{AppHandle, Manager};

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("columns.json"))
}

/// Electron's userData for package name "xdeck": %APPDATA%\xdeck.
fn electron_config_path() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(|d| PathBuf::from(d).join("xdeck").join("columns.json"))
}

fn parse_array(text: &str) -> Option<Vec<Value>> {
    match serde_json::from_str(text).ok()? {
        Value::Array(items) => Some(items),
        _ => None,
    }
}

/// Keeps an unreadable columns.json for inspection instead of losing it.
fn move_aside(path: &Path) {
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let mut broken = path.as_os_str().to_owned();
    broken.push(format!(".broken-{stamp}"));
    let _ = fs::rename(path, PathBuf::from(broken));
}

pub fn load(app: &AppHandle) -> Result<Vec<Value>, String> {
    let path = config_path(app)?;
    match fs::read_to_string(&path) {
        Ok(text) => {
            if let Some(columns) = parse_array(&text) {
                return Ok(columns);
            }
            eprintln!("columns.json is unreadable; moved aside, starting empty");
            move_aside(&path);
            Ok(Vec::new())
        }
        // First run only: no file of our own yet → take over Electron's.
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(electron_config_path()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|t| parse_array(&t))
            .unwrap_or_default()),
        Err(e) => Err(e.to_string()),
    }
}

pub fn save(app: &AppHandle, columns: &[Value]) -> Result<(), String> {
    let path = config_path(app)?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(columns).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    // std::fs::rename replaces an existing file on Windows (MoveFileEx with
    // MOVEFILE_REPLACE_EXISTING), so readers see either the old or the new file.
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}
