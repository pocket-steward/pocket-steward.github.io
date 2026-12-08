// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. Only the names in the
// manifest's "actions.agentTools" reach a partner's agents.
import { Vault } from "../js/vault.js";
import { ReleaseWindow } from "./release-window.js";

class BridgeActions {
  /** The field list is what the public page shows, so every site may read it. */
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.listFieldsAction());
    actions.register(ReleaseWindow.definition());
  }

  static listFieldsAction() {
    return {
      name: "list_fields",
      description: "List the names of the fields a visitor can keep on Pocket Steward, with what each is for. It returns no values and does not say which fields this visitor has filled in. Changes nothing. Call it before website_release_fields, to ask only for names that exist.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: BridgeActions.listFields,
    };
  }

  /**
   * The same list the page's own action returns, from the same class. It also says whether
   * the asking site may use website_release_fields, so a site that is not listed reads a
   * plain reason instead of finding the tool missing. Being told grants nothing.
   */
  static listFields(args = {}, context = {}) {
    const origin = String(context?.callerOrigin || "");
    const listed = ReleaseWindow.CALLERS.includes(origin);
    return {
      fields: Vault.FIELDS.map((field) => ({ name: field.name, label: field.label, hint: field.hint })),
      note: "Names only. Values leave Pocket Steward only through website_release_fields, after the visitor ticks them.",
      releaseOpenToYou: listed,
      ...(listed ? {} : {
        whyNot: `Your site${origin ? ` (${origin})` : ""} is not on Pocket Steward's list of sites that may ask for fields, so website_release_fields is not available to it. Tell the visitor that this site cannot ask Pocket Steward for their fields, and do not ask them for those details in the chat instead. The list is in Pocket Steward's bridge/callers.js.`,
      }),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
