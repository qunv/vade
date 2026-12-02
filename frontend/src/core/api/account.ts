// Password management for signed-in accounts (SSO-only accounts can add one).
import type { ApiClient } from "./client";
import type { PasswordSetupProof } from "../auth/types";

const hasPassword = (value: unknown) =>
  typeof value === "object" && value !== null && (value as Record<string, unknown>).has_password === true;

export async function getPasswordStatus(api: ApiClient): Promise<{ hasPassword: boolean }> {
  return { hasPassword: hasPassword(await api.request("/v1/auth/password")) };
}

export async function createPassword(
  api: ApiClient,
  password: string,
  proof: PasswordSetupProof,
): Promise<{ hasPassword: boolean }> {
  const result = await api.request("/v1/auth/web/password", {
    method: "POST",
    headers: { "X-Vade-Client": "web" },
    body: JSON.stringify({ password, ...proof }),
  });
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
