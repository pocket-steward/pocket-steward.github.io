// The sites allowed to ask Pocket Steward for fields: the one list to edit.
//
// Each entry is an exact origin with scheme and port, such as "https://diner.example".
// Never "*", and never a whole free-hosting domain: on a shared host every user's pages
// would count as the same caller. A site that is not listed gets no window and no tool.
// tests/callers.test.mjs checks these rules.
export const CALLERS = Object.freeze([
  "https://harbour-diner-demo.github.io",
  "https://quay-hotel-demo.github.io",
]);
