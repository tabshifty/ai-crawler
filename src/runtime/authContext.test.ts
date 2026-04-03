import { describe, expect, test } from "vitest";
import {
  buildAuthPayload,
  parseCookieHeader,
  type AuthFormState
} from "./authContext";

describe("parseCookieHeader", () => {
  test("parses cookie header string into entries", () => {
    const cookies = parseCookieHeader("sid=abc; theme=dark; empty=");
    expect(cookies).toEqual([
      { name: "sid", value: "abc" },
      { name: "theme", value: "dark" },
      { name: "empty", value: "" }
    ]);
  });

  test("ignores invalid cookie segments", () => {
    const cookies = parseCookieHeader("foo; bar=baz; =skip");
    expect(cookies).toEqual([{ name: "bar", value: "baz" }]);
  });
});

describe("buildAuthPayload", () => {
  test("builds combined headers, cookies and localStorage payload", () => {
    const form: AuthFormState = {
      cookieHeaderText: "sid=abc",
      cookieDomain: "example.com",
      cookiePath: "/",
      tokenValue: "token-123",
      tokenHeaderName: "Authorization",
      tokenPrefix: "Bearer",
      tokenStorageKey: "auth_token",
      localStorageRows: [{ key: "lang", value: "en-US" }]
    };

    const payload = buildAuthPayload(form);
    expect(payload).toEqual({
      headers: { Authorization: "Bearer token-123" },
      cookies: [
        {
          name: "sid",
          value: "abc",
          domain: "example.com",
          path: "/"
        }
      ],
      localStorage: {
        auth_token: "token-123",
        lang: "en-US"
      }
    });
  });

  test("returns undefined when no auth fields provided", () => {
    const form: AuthFormState = {
      cookieHeaderText: "",
      cookieDomain: "",
      cookiePath: "/",
      tokenValue: "",
      tokenHeaderName: "Authorization",
      tokenPrefix: "Bearer",
      tokenStorageKey: "auth_token",
      localStorageRows: []
    };
    expect(buildAuthPayload(form)).toBeUndefined();
  });
});
