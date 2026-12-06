import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { TelegramAuthError, verifyTelegramInitData } from "./auth.js";

const token = "test-token-not-a-real-secret";
function signedInitData(authDate: number, user = { id: 123456, first_name: "Test", username: "tester" }) {
  const params = new URLSearchParams({
    auth_date: String(authDate),
    query_id: "AAExample",
    user: JSON.stringify(user)
  });
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(check).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

describe("Telegram WebApp authentication", () => {
  it("accepts a correctly signed, fresh initData payload", () => {
    const now = 1_800_000_000;
    expect(verifyTelegramInitData(signedInitData(now), token, now).id).toBe(123456);
  });

  it("rejects tampered user data", () => {
    const now = 1_800_000_000;
    const payload = signedInitData(now).replace("tester", "attacker");
    expect(() => verifyTelegramInitData(payload, token, now)).toThrow(TelegramAuthError);
  });

  it("rejects expired and future-dated payloads", () => {
    const now = 1_800_000_000;
    expect(() => verifyTelegramInitData(signedInitData(now - 86_401), token, now)).toThrow(TelegramAuthError);
    expect(() => verifyTelegramInitData(signedInitData(now + 31), token, now)).toThrow(TelegramAuthError);
  });
});