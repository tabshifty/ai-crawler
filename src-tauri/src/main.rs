#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::{Path, PathBuf};

#[tauri::command]
fn save_export_to_downloads(file_name: String, content: String) -> Result<String, String> {
  let home = std::env::var("USERPROFILE")
    .or_else(|_| std::env::var("HOME"))
    .map_err(|_| "failed to resolve user home directory".to_string())?;
  let downloads = Path::new(&home).join("Downloads");
  fs::create_dir_all(&downloads).map_err(|error| error.to_string())?;

  let safe_name = sanitize_file_name(&file_name);
  let file_path = downloads.join(safe_name);
  fs::write(&file_path, content).map_err(|error| error.to_string())?;
  Ok(file_path.to_string_lossy().to_string())
}

fn sanitize_file_name(input: &str) -> String {
  let trimmed = input.trim();
  if trimmed.is_empty() {
    return "result.txt".to_string();
  }

  let mut name = String::with_capacity(trimmed.len());
  for ch in trimmed.chars() {
    if matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') {
      name.push('_');
    } else {
      name.push(ch);
    }
  }

  let as_path = PathBuf::from(&name);
  let file_name = as_path
    .file_name()
    .and_then(|item| item.to_str())
    .unwrap_or("result.txt");
  if file_name.is_empty() {
    "result.txt".to_string()
  } else {
    file_name.to_string()
  }
}

fn main() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![save_export_to_downloads])
    .plugin(tauri_plugin_shell::init())
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
