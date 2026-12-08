// Registers Pocket Steward's own operations with the agent runtime, for the visitor's
// own chat on this page. Other sites never get these: they get bridge/bridge-actions.js.
import { App } from "./script.js";
import { Vault } from "./js/vault.js";

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_vault_state",
      description: "Read what this visitor keeps on this page: each field's name and whether it is filled in, the number of notes, the last ten releases to other sites and the version. It never returns a field's value: the visitor reads values on the page. Call it before answering about what is stored or released, and again in each turn that needs it: the visitor can also use the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getSummary(),
    });
    actions.register({
      name: "list_fields",
      description: "List the names of the fields a visitor can keep here, with what each is for. Returns no values. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.listFields(),
    });
    actions.register({
      name: "set_field",
      description: "Call it only when the visitor asks. Set one field to the value the visitor gave, or clear it with an empty value. The visitor can change it back on the page. Returns which fields are now filled in, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name", "value"],
        properties: {
          name: { type: "string", enum: Vault.fieldNames(), description: "The field's name." },
          value: { type: "string", maxLength: Vault.MAX_VALUE, description: "The visitor's own words, or an empty string to clear the field." },
        },
      },
      execute: (args) => App.page.setField(args.name, args.value),
    });
    actions.register({
      name: "add_note",
      description: "Call it only when the visitor asks to keep a note. Keeps the note's text in this browser. Returns the note, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["text"],
        properties: {
          text: { type: "string", minLength: 1, maxLength: Vault.MAX_NOTE, description: "The note, in the visitor's own words." },
        },
      },
      execute: (args) => App.page.addNote(args.text),
    });
    actions.register({
      name: "search_notes",
      description: "Find the visitor's notes that contain every word of the query, newest first, at most five. Changes nothing. Use one or two plain words.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 1, maxLength: 80, description: "Words the note must contain." },
        },
      },
      execute: (args) => App.page.searchNotes(args.query),
    });
    actions.register({
      name: "forget_everything",
      description: "Delete every field, note and release log line from this browser. Call it only when the visitor asks to delete everything. In the turn you call it, first call website_get_vault_state and wait for its result: this needs its current version, and results from earlier turns are not kept. The browser asks the visitor to confirm. Returns the empty state, or ok false with a reason.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["expectedVersion"],
        properties: {
          expectedVersion: { type: "integer", minimum: 0, description: "The version from website_get_vault_state in this turn." },
        },
      },
      execute: (args) => App.page.forgetAll(args.expectedVersion),
    });
  }
}

export const registerActions = SiteActions.registerActions;
