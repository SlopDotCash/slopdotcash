// spec/frontend/projectFeed.md, "A reply can be sent only with one to three hundred graphemes and at most three thousand bytes, and not while one is sending"
import { vectors } from "../../kernels/vectors.ts";
import { type ReplyLength, replyLength } from "./blueskyReply.ts";

export const invisibleReplyDraftsCountAsEmpty = vectors<string, ReplyLength>([
  ["\u200d", { graphemes: 0, bytes: 0 }],
  ["\u0301\ufe0f", { graphemes: 0, bytes: 0 }],
  [" \n ", { graphemes: 0, bytes: 0 }],
  ["\u2800\u3164\uffa0\u115f\u1160", { graphemes: 0, bytes: 0 }],
  ["\u200b", { graphemes: 0, bytes: 0 }],
  ["\u2060\u00ad\u061c", { graphemes: 0, bytes: 0 }],
  ["a\u200bb", { graphemes: 3, bytes: 5 }],
  ["cafe\u0301", { graphemes: 4, bytes: 6 }],
  ["\u{1f468}\u200d\u{1f469}\u200d\u{1f467}", { graphemes: 1, bytes: 18 }],
  ["hi", { graphemes: 2, bytes: 2 }],
], replyLength);
