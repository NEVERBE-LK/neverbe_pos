import { invoke } from "@tauri-apps/api/core";
import { isTauriApp } from "./printer";

export interface SavedDesktopCredential {
  email: string;
  password: string;
  label?: string | null;
  updatedAt: number;
}

export async function listDesktopCredentials(): Promise<SavedDesktopCredential[]> {
  if (!isTauriApp()) return [];
  try {
    const res = await invoke<SavedDesktopCredential[]>("list_desktop_credentials");
    return Array.isArray(res) ? res : [];
  } catch {
    return [];
  }
}

export async function saveDesktopCredential(
  email: string,
  password: string,
  label?: string,
): Promise<void> {
  if (!isTauriApp()) return;
  try {
    await invoke("save_desktop_credential", {
      email,
      password,
      label: label ?? null,
    });
  } catch (err) {
    console.debug("[DesktopCredentials] Failed to save credential:", err);
  }
}

export async function deleteDesktopCredential(email: string): Promise<void> {
  if (!isTauriApp()) return;
  try {
    await invoke("delete_desktop_credential", { email });
  } catch (err) {
    console.debug("[DesktopCredentials] Failed to delete credential:", err);
  }
}
