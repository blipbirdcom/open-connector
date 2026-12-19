import type { ProviderDefinition } from "../../core/types.ts";

import { s } from "../../core/json-schema.ts";
import { defineProviderAction } from "../../core/provider-definition.ts";

const service = "blipbird";
const userName = s.string("X account handle without the @ prefix.", { minLength: 1 });
const cursor = s.string("Opaque next_cursor from the preceding page. Omit on the first request.");
const user = s.looseObject("Public X profile.", {
  id: s.string("User ID as a string to preserve precision."),
  userName,
  name: s.string("Display name."),
  followers: s.integer("Number of followers."),
});
const tweet = s.looseObject("A public post on X.", {
  id: s.string("Post ID as a string."),
  text: s.string("Text of the post."),
  url: s.string("Link to the post."),
  author: user,
});
const tweets = s.array("Posts returned on this page.", tweet);
const pagination = {
  has_next_page: s.boolean("Whether a subsequent page is available."),
  next_cursor: s.string("Pass this value as cursor to read the next page."),
};

export const provider: ProviderDefinition = {
  service,
  displayName: "Blipbird",
  homepageUrl: "https://blipbird.com",
  categories: ["Social", "Data"],
  authTypes: ["api_key"],
  auth: [
    {
      type: "api_key",
      label: "API Key",
      placeholder: "BLIPBIRD_API_KEY",
      description:
        "Create a Blipbird key at https://blipbird.com/dashboard/keys. Test keys return sample data. Live reads are billed per result.",
    },
  ],
  actions: [
    defineProviderAction(service, {
      name: "get_user",
      description: "Look up a public X profile by handle.",
      operationType: "read",
      requiredScopes: [],
      inputSchema: s.object("Profile to retrieve.", { userName }, { required: ["userName"] }),
      outputSchema: s.looseObject("Profile lookup result.", { data: user }),
    }),
    defineProviderAction(service, {
      name: "advanced_search_tweets",
      description: "Search public X posts by keyword, account, date or other X search operators.",
      operationType: "read",
      requiredScopes: [],
      inputSchema: s.object(
        "Search terms and page selection.",
        {
          query: s.string("X search query, for example from:example since:2025-01-01.", { minLength: 1 }),
          queryType: s.stringEnum("Order posts by recency or relevance.", ["Latest", "Top"]),
          cursor,
        },
        { optional: ["cursor"] },
      ),
      outputSchema: s.looseObject("Search results with a cursor for the next page.", { tweets, ...pagination }),
    }),
    defineProviderAction(service, {
      name: "get_user_last_tweets",
      description: "Read recent posts by an X account, optionally including replies.",
      operationType: "read",
      requiredScopes: [],
      inputSchema: s.object(
        "Select an account and page.",
        {
          userName,
          includeReplies: s.boolean("Include replies in the timeline."),
          cursor,
        },
        { optional: ["includeReplies", "cursor"] },
      ),
      outputSchema: s.looseObject("Timeline page with pagination outside data.", {
        data: s.looseObject("Timeline results.", { tweets, pin_tweet: s.nullable(tweet) }),
        ...pagination,
      }),
    }),
  ],
};
