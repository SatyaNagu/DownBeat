//! The desktop shell. Everything DownBeat does (finding the beat, drawing, encoding) happens in
//! the page; the shell gives it a window and puts the finished video in the Downloads folder.

use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
};

use tauri::{
    ipc::{InvokeBody, Request},
    AppHandle, Manager,
};

/// "My%20song.mp4" becomes "My song.mp4". The name travels in a header, which carries plain
/// letters only, so the page sends it percent-encoded.
fn decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
            if let Some(value) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(value);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// A name Windows will accept, that cannot point outside the folder, and that ends in .mp4.
fn safe_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { ' ' } else { c })
        .collect();
    let stem = cleaned.trim().trim_end_matches(".mp4").trim_matches(|c: char| c == '.' || c == ' ');
    if stem.is_empty() {
        "DownBeat montage.mp4".into()
    } else {
        format!("{stem}.mp4")
    }
}

/// The name if it is free, otherwise "name (2).mp4", "name (3).mp4" and so on: never write over a file.
fn free_path(dir: &Path, name: &str) -> PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let stem = name.trim_end_matches(".mp4");
    (2..)
        .map(|n| dir.join(format!("{stem} ({n}).mp4")))
        .find(|p| !p.exists())
        .expect("a free name exists")
}

/// Writes the finished video into the Downloads folder and says where it went.
#[tauri::command]
fn save_video(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The video did not arrive.".into());
    };
    let name = request
        .headers()
        .get("x-name")
        .and_then(|v| v.to_str().ok())
        .map(decode)
        .unwrap_or_default();
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = free_path(&dir, &safe_name(&name));
    fs::write(&path, bytes).map_err(|e| format!("Could not write {}: {e}", path.display()))?;
    Ok(path.to_string_lossy().into_owned())
}

/// Opens the Downloads folder with the saved video selected.
#[tauri::command]
fn reveal(app: AppHandle, path: String) -> Result<(), String> {
    // Only a video this app could have saved: a file directly inside Downloads.
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    let file = PathBuf::from(&path);
    if file.parent() != Some(dir.as_path()) || !file.is_file() {
        return Err("That is not a saved video.".into());
    }
    #[cfg(windows)]
    Command::new("explorer").arg("/select,").arg(&file).spawn().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    Command::new("open").arg("-R").arg(&file).spawn().map_err(|e| e.to_string())?;
    #[cfg(all(unix, not(target_os = "macos")))]
    Command::new("xdg-open").arg(&dir).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        // A second launch brings the window that is already open to the front.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .invoke_handler(tauri::generate_handler![save_video, reveal])
        .run(tauri::generate_context!())
        .expect("DownBeat could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_decoded_and_made_safe() {
        assert_eq!(decode("My%20song%20montage.mp4"), "My song montage.mp4");
        assert_eq!(decode("100%25%20%E2%9A%A1.mp4"), "100% \u{26a1}.mp4");
        assert_eq!(decode("odd%zzname%2"), "odd%zzname%2");
        assert_eq!(safe_name("a/b\\c:d?.mp4"), "a b c d.mp4");
        assert_eq!(safe_name("..\\..\\evil"), "evil.mp4");
        assert_eq!(safe_name("  ...  "), "DownBeat montage.mp4");
        assert_eq!(safe_name("song montage.mp4"), "song montage.mp4");
    }
}
