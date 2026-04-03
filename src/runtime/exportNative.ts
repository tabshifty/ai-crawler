import { invoke, isTauri } from "@tauri-apps/api/core";

export const saveExportToDownloads = async (fileName: string, content: string): Promise<string> => {
  if (!isTauri()) {
    throw new Error("native export is only available in Tauri runtime");
  }
  return invoke<string>("save_export_to_downloads", {
    fileName,
    content
  });
};
