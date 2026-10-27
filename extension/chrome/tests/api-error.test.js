import test from "node:test";
import assert from "node:assert/strict";
import { ApiError, localizeAPIError } from "../lib/api.js";
import { createI18n, initializeI18n } from "../lib/i18n.js";

test("background API errors use the chosen locale and preserve specific SSO failure copy", () => {
  const i18n = createI18n({ preference: "vi", root: null });
  assert.equal(localizeAPIError({ error_code: "AUTH_EMAIL_EXISTS" }, 409, i18n).message, "Email này đã có tài khoản.");
  assert.equal(localizeAPIError({ error_code: "CLIENT_SSO_CANCELLED" }, 0, i18n).message, i18n.t("errors.ssoCancelled"));
  assert.equal(localizeAPIError({ error_code: "CLIENT_NETWORK_ERROR" }, 0, i18n).message, i18n.t("errors.network"));
});

test("API error_code maps to localized copy while preserving server detail separately", async () => {
  await initializeI18n({ preference: "vi", browserLocales: [], root: null });
  const localized = localizeAPIError({
    error_code: "VOCAB_LIBRARY_CONFLICT",
    message: "VOCAB_LIBRARY_CONFLICT",
    meta: { code: 409, message: "VOCAB_LIBRARY_CONFLICT", error_code: "VOCAB_LIBRARY_CONFLICT" }
  }, 409);
  assert.equal(localized.code, "VOCAB_LIBRARY_CONFLICT");
  assert.equal(localized.message, "Từ này đã thay đổi ở nơi khác. Hãy tải lại phiên bản mới nhất.");
  assert.equal(localized.serverMessage, "VOCAB_LIBRARY_CONFLICT");

  const unknown = localizeAPIError({ error_code: "PROVIDER_PRIVATE_DETAIL", message: "upstream diagnostic text" }, 400);
  assert.equal(unknown.message, "Đã xảy ra lỗi. Hãy thử lại.");
  assert.equal(unknown.serverMessage, "upstream diagnostic text");
  assert.doesNotMatch(unknown.message, /upstream diagnostic/i);

  const passwordConflict = localizeAPIError({ error_code: "AUTH_PASSWORD_ALREADY_SET", message: "Password is already set" }, 409);
  assert.equal(passwordConflict.message, "Tài khoản này đã có mật khẩu đăng nhập.");

  const topicMissing = localizeAPIError({ error_code: "VOCAB_TOPIC_NOT_FOUND", message: "VOCAB_TOPIC_NOT_FOUND" }, 404);
  assert.equal(topicMissing.message, "Chủ đề từ vựng này hiện không khả dụng.");
  const currentPassword = localizeAPIError({ error_code: "AUTH_CURRENT_PASSWORD_INVALID", message: "Current password is incorrect" }, 401);
  assert.equal(currentPassword.message, "Mật khẩu hiện tại không đúng.");
  await initializeI18n({ preference: "en", browserLocales: [], root: null });
});

test("ApiError carries machine code and server message without requiring them in visible copy", () => {
  const error = new ApiError("Friendly", { status: 409, retriable: false, code: "VOCAB_LIBRARY_CONFLICT", serverMessage: "diagnostic" });
  assert.equal(error.message, "Friendly");
  assert.equal(error.code, "VOCAB_LIBRARY_CONFLICT");
  assert.equal(error.serverMessage, "diagnostic");
  assert.equal(error.status, 409);
  assert.equal(error.retriable, false);
});
