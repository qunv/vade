// Password management for signed-in accounts (SSO-only accounts can add one).
import type { ApiClient } from "./client";

const hasPassword = (value: unknown) =>
  typeof value === "object" && value !== null && (value as Record<string, unknown>).has_password === true;

export async function getPasswordStatus(api: ApiClient): Promise<{ hasPassword: boolean }> {
  return { hasPassword: hasPassword(await api.request("/v1/auth/password")) };
}

export async function createPassword(api: ApiClient, password: string): Promise<{ hasPassword: boolean }> {
  const result = await api.request("/v1/auth/password", { method: "POST", body: JSON.stringify({ password }) });
  return { hasPassword: hasPassword(result) };
}

export async function changePassword(
  api: ApiClient,
  currentPassword: string,
  newPassword: string,
): Promise<{ hasPassword: boolean }> {
  const result = await api.request("/v1/auth/password", {
    method: "PATCH",
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
  return { hasPassword: hasPassword(result) };
}
