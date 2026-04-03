import { describe, expect, test } from "vitest";
import {
  buildContextAuth,
  buildInitScript,
  type AuthContextPayload
} from "../auth.js";

describe("buildContextAuth", () => {
  test("maps auth payload into context cookies and headers", () => {
    const auth: AuthContextPayload = {
      headers: {
        Authorization: "Bearer token"
      },
      cookies: [
        {
          name: "sid",
          value: "abc",
          domain: "example.com",
          path: "/"
        }
      ],
      localStorage: {
        token: "token"
      }
    };

    const result = buildContextAuth(auth);
    expect(result.headers).toEqual({ Authorization: "Bearer token" });
    expect(result.cookies).toEqual([
      {
        name: "sid",
        value: "abc",
        domain: "example.com",
        path: "/"
      }
    ]);
  });
});

describe("buildInitScript", () => {
  test("creates script that sets localStorage keys", () => {
    const script = buildInitScript({
      headers: {},
      cookies: [],
      localStorage: {
        token: "abc",
        lang: "en-US"
      }
    });

    expect(script).toContain("localStorage.setItem");
    expect(script).toContain("token");
    expect(script).toContain("lang");
  });
});
