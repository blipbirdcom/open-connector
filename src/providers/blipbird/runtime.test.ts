import { describe, expect, it } from "vitest";
import { blipbirdHandlers, validateBlipbirdKey } from "./runtime.ts";

function contextFor(body: unknown, status = 200) {
  const requests: Request[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    requests.push(new Request(url, init));
    return Response.json(body, { status });
  };
  return { context: { apiKey: "sample-key", fetcher }, requests };
}

describe("Blipbird reads", () => {
  it("checks a zero balance without using a billable profile lookup", async () => {
    const { context, requests } = contextFor({ recharge_credits: 0 });
    await expect(validateBlipbirdKey(context)).resolves.toEqual({});
    expect(requests.map((r) => r.url)).toEqual(["https://api.blipbird.com/oapi/my/info"]);
    expect(requests[0]?.headers.get("x-api-key")).toBe("sample-key");
  });
  it("rejects a malformed balance", async () => {
    await expect(validateBlipbirdKey(contextFor({}).context)).rejects.toMatchObject({ status: 502 });
  });
  it("distinguishes invalid setup credentials from revoked keys at runtime", async () => {
    const { context } = contextFor({ message: "invalid key" }, 403);
    await expect(validateBlipbirdKey(context)).rejects.toMatchObject({ status: 400 });
    await expect(blipbirdHandlers.get_user({ userName: "test" }, context)).rejects.toMatchObject({ status: 403 });
  });
  it("treats an HTTP 200 lookup error as an error", async () => {
    const { context } = contextFor({ status: "error", msg: "user not found" });
    await expect(blipbirdHandlers.get_user({ userName: "missing" }, context)).rejects.toThrow("user not found");
  });
  it("round-trips search operators and opaque cursors", async () => {
    const page = { tweets: [], has_next_page: true, next_cursor: "next==" };
    const { context, requests } = contextFor(page);
    const params = { query: "tea & coffee from:studio", queryType: "Latest", cursor: "+/=a" };
    await expect(blipbirdHandlers.advanced_search_tweets(params, context)).resolves.toEqual(page);
    const url = new URL(requests[0]!.url);
    expect(url.pathname).toBe("/twitter/tweet/advanced_search");
    expect(Object.fromEntries(url.searchParams)).toEqual(params);
  });
  it("preserves nested timeline data and explicit false", async () => {
    const page = { data: { tweets: [{ id: "42" }] }, next_cursor: "", has_next_page: false };
    const { context, requests } = contextFor(page);
    await expect(
      blipbirdHandlers.get_user_last_tweets({ userName: "test", includeReplies: false }, context),
    ).resolves.toEqual(page);
    const url = new URL(requests[0]!.url);
    expect(url.pathname).toBe("/twitter/user/last_tweets");
    expect(Object.fromEntries(url.searchParams)).toEqual({ userName: "test", includeReplies: "false" });
  });
  it("separates exhausted credit from rate limits", async () => {
    const get = (status: number) => blipbirdHandlers.get_user({ userName: "test" }, contextFor({}, status).context);
    await expect(get(402)).rejects.toMatchObject({ status: 402, code: "insufficient_credit" });
    await expect(get(429)).rejects.toMatchObject({ status: 429 });
  });
});
