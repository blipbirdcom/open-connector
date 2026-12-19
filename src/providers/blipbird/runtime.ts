import type { QueryValue } from "../../core/request.ts";
import type { CredentialValidationResult } from "../../core/types.ts";
import type { ProviderRequestPhase } from "../http-json-runtime.ts";
import type { ApiKeyProviderContext, ProviderActionHandlers, ProviderRuntimeHandler } from "../provider-executors.ts";

import { optionalBoolean, optionalNumber, optionalString } from "../../core/cast.ts";
import { requestJson } from "../http-json-runtime.ts";
import {
  ProviderRequestError,
  providerResponseError,
  requiredInputString,
  requiredResponseRecord,
  runProviderRequest,
} from "../provider-runtime.ts";

export const blipbirdHandlers: ProviderActionHandlers<"blipbird", ProviderRuntimeHandler<ApiKeyProviderContext>> = {
  get_user(input, context) {
    return readBlipbird(context, "/twitter/user/info", { userName: requiredInputString(input.userName, "userName") });
  },
  advanced_search_tweets(input, context) {
    return readBlipbird(context, "/twitter/tweet/advanced_search", {
      query: requiredInputString(input.query, "query"),
      queryType: requiredInputString(input.queryType, "queryType"),
      cursor: optionalString(input.cursor),
    });
  },
  get_user_last_tweets(input, context) {
    return readBlipbird(context, "/twitter/user/last_tweets", {
      userName: requiredInputString(input.userName, "userName"),
      includeReplies: optionalBoolean(input.includeReplies),
      cursor: optionalString(input.cursor),
    });
  },
};

/** The balance endpoint is free and can return zero for a valid key. */
export async function validateBlipbirdKey(context: ApiKeyProviderContext): Promise<CredentialValidationResult> {
  const result = await readBlipbird(context, "/oapi/my/info", {}, "validate");
  if (optionalNumber(result.recharge_credits) === undefined) {
    throw providerResponseError("Blipbird did not return an account balance.");
  }
  return {};
}

async function readBlipbird(
  context: ApiKeyProviderContext,
  path: string,
  query: Record<string, QueryValue>,
  phase: ProviderRequestPhase = "execute",
): Promise<Record<string, unknown>> {
  return runProviderRequest({ signal: context.signal, label: "Blipbird" }, async (signal) => {
    const payload = await requestJson({
      providerName: "Blipbird",
      baseUrl: "https://api.blipbird.com",
      path,
      headers: { "x-api-key": context.apiKey },
      fetcher: context.fetcher,
      query,
      phase,
      signal,
    });
    const result = requiredResponseRecord(payload, "Blipbird response");
    // A missing profile is reported in the response body even with HTTP 200.
    if (result.status === "error" || result.status === "failed") {
      throw new ProviderRequestError(
        400,
        optionalString(result.msg) ?? optionalString(result.message) ?? "Blipbird lookup failed",
      );
    }
    return result;
  }).catch((error: unknown) => {
    if (error instanceof ProviderRequestError && error.status === 402) {
      throw new ProviderRequestError(402, error.message, error.details, "insufficient_credit");
    }
    throw error;
  });
}
