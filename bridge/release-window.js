// The one thing this site shares that leaves it: a release of named fields.
// bridge-actions.js registers it.
//
// It runs in a window on this site that the visitor sees, not in the calling site's page.
// The window is first-party, so it reads the visitor's own storage; a hidden frame inside
// another site's page gets a separate, empty storage in browsers that partition it.
// The visitor ticks what may leave. The calling assistant gets the ticked values and the
// names of the rest, and cannot tell an empty field from one the visitor kept.
import { Vault } from "../js/vault.js";
import { Face } from "../js/face.js";
import { CALLERS } from "./callers.js";

export class ReleaseWindow {
  /** The sites allowed to ask. Edit the list in callers.js, not here. */
  static CALLERS = CALLERS;

  static SITE_NAME = "Pocket Steward";
  static CONFIRM_LABEL = "Release the ticked fields";
  static CANCEL_LABEL = "Release nothing";
  /** The longest the window waits for the asking site's files before it lets the visitor decide without a face. */
  static FACE_WAIT_MS = 6000;

  static definition() {
    return {
      name: "release_fields",
      description: "Ask the visitor to release named fields they keep on Pocket Steward, such as diet or allergens, in one call. Ask only for the fields the visitor's request needs, and say what they are for in a purpose of 10 to 140 characters that the visitor reads. A window opens on Pocket Steward, where the visitor ticks what may leave, so never ask them for these details in the chat. It returns only once the visitor has confirmed or declined there. Returns released (name to value) and notReleased (names): a field in notReleased may be empty or kept back, so never guess its value or say which. With ok false, nothing was released.",
      // What is said cannot be unsaid.
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: ReleaseWindow.CALLERS,
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["fields", "purpose"],
        properties: {
          fields: {
            type: "array",
            minItems: 1,
            maxItems: Vault.FIELDS.length,
            items: { type: "string", enum: Vault.fieldNames() },
            description: "The names of the fields to ask for, from website_list_fields.",
          },
          purpose: {
            type: "string",
            minLength: 10,
            maxLength: 140,
            description: "What the fields are for, in words the visitor reads, such as \"to suggest dishes you can eat\".",
          },
        },
      },
      execute: ReleaseWindow.start,
    };
  }

  /** Windows that already drew a request. One window serves one request. */
  static served = new WeakSet();

  static start(args, context) {
    const problem = Vault.problem(args);
    if (problem) {
      return { ok: false, reason: problem };
    }
    // A caller that keeps this window open cannot put a second form, with a new purpose,
    // under the first one. The next request needs its own window.
    if (ReleaseWindow.served.has(document)) {
      return { ok: false, reason: "This Pocket Steward window already answered one request. Each request needs a new window. Nothing was released." };
    }
    ReleaseWindow.served.add(document);
    const state = {
      vault: new Vault(),
      request: args,
      caller: ReleaseWindow.hostOf(context?.callerOrigin),
      callerOrigin: context?.callerOrigin,
      mark: "",
      hash: "",
      done: false,
    };
    return new Promise(ReleaseWindow.showForm.bind(null, state));
  }

  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = ReleaseWindow.SITE_NAME;
    // The bridge page is the runtime's file and has no viewport line, so a phone would
    // draw this window at desktop width.
    if (!document.querySelector("meta[name=viewport]")) {
      const viewport = document.createElement("meta");
      viewport.name = "viewport";
      viewport.content = "width=device-width, initial-scale=1";
      document.head.append(viewport);
    }
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../styles.css", import.meta.url).href;
    document.head.append(sheet);
    const header = document.createElement("header");
    header.append(ReleaseWindow.element("span", ReleaseWindow.SITE_NAME, "brand"));
    const box = ReleaseWindow.element("main", "");
    box.append(ReleaseWindow.intro(state), ReleaseWindow.form(state, box));
    document.body.append(header, box);
    state.heading.focus?.();
    ReleaseWindow.showFace(state);
  }

  /** Give up on the face after FACE_WAIT_MS, so a slow asking site cannot hold the window. */
  static async faceOrTimeout(origin) {
    let timer = 0;
    const late = new Promise((resolve) => {
      timer = setTimeout(resolve, ReleaseWindow.FACE_WAIT_MS, { ok: false, reason: "Reading the site's assistant files took too long." });
    });
    try {
      return await Promise.race([Face.ofSite(origin), late]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Draw the face of the caller's public assistant definition, and say whether it is the one
   * this visitor saw the last time this caller asked.
   */
  static async showFace(state) {
    // The warning is there to be seen before the click, so the confirm button waits for it.
    const face = await ReleaseWindow.faceOrTimeout(state.callerOrigin);
    state.confirmButton.disabled = false;
    state.confirmButton.textContent = ReleaseWindow.CONFIRM_LABEL;
    // The comparison point is the face shown the last time the visitor released something
    // to this site, not the last time it asked: a face the visitor turned down is no baseline.
    const last = state.vault.lastMark(state.caller);
    const limits = "It does not cover the page's own code, the model it uses, or what it does with a value, and it does not say the site is safe.";
    if (!face.ok) {
      if (!last) {
        state.faceText.textContent = `No face: ${face.reason} You can still release fields.`;
        return;
      }
      // A site whose face was known and now cannot be read gets the same warning as a change.
      if (last.hash) {
        state.facePicture.append(ReleaseWindow.faceFigure(last.hash, `Last accepted (${last.reference})`));
      }
      state.faceRow.classList.add("changed");
      state.faceText.textContent = `No face this time: ${face.reason} When you last released a value to ${state.caller} (${last.reference}), its manifest and listed definitions could be read (fingerprint ${last.mark}). Treat this like a CHANGE: nothing here says what its assistant is now.`;
      return;
    }
    state.mark = face.mark;
    state.hash = face.hex;
    const about = `This face is drawn from the agent manifest of ${state.caller} and the assistant definitions it lists (fingerprint ${face.mark}). ${limits}`;
    if (!last) {
      state.facePicture.append(ReleaseWindow.faceFigure(face.hex, "Now"));
      const before = state.vault.hasAsked(state.caller) ? "You have not released a value to this site in this browser yet" : "This is the first time this site asks in this browser";
      state.faceText.textContent = `${about} ${before}, so there is no earlier face to compare.`;
      return;
    }
    // Compare all 64 characters when both are known; 8 hex characters can be forged.
    const same = last.hash ? last.hash === face.hex : last.mark === face.mark;
    if (same) {
      state.facePicture.append(ReleaseWindow.faceFigure(face.hex, "Now"));
      state.faceText.textContent = `${about} It is the same as when you last released a value to this site (${last.reference}).`;
      return;
    }
    // The one moment the face is for: the earlier face beside the new one.
    if (last.hash) {
      state.facePicture.append(ReleaseWindow.faceFigure(last.hash, `Last accepted (${last.reference})`));
    }
    state.facePicture.append(ReleaseWindow.faceFigure(face.hex, "Now"));
    state.faceRow.classList.add("changed");
    state.faceText.textContent = `${about} It has CHANGED since you last released a value to this site (${last.reference}, fingerprint ${last.mark}): its manifest or one of the listed definitions is different. Nothing here says whether the change is harmless. The warning stays until you release under the new face or the site goes back to the old one.`;
  }

  /** One face with its caption. The SVG holds only numbers worked out from the hash. */
  static faceFigure(hex, caption) {
    const figure = ReleaseWindow.element("figure", "", "face");
    const picture = document.createElement("span");
    picture.innerHTML = Face.svg(hex);
    figure.append(picture, ReleaseWindow.element("figcaption", caption));
    return figure;
  }

  static intro(state) {
    const intro = ReleaseWindow.element("section", "", "intro");
    const purpose = ReleaseWindow.element("blockquote", String(state.request.purpose).trim());
    state.heading = ReleaseWindow.element("h1", "Release fields?");
    state.heading.tabIndex = -1;
    intro.append(
      state.heading,
      ReleaseWindow.element("p", `The assistant on ${state.caller} asks for the fields below. It wrote this about why. Pocket Steward cannot check it:`),
      purpose,
      ReleaseWindow.element("p", "Nothing is ticked. Tick what may leave this site. The asking assistant gets the ticked values, and only the names of the rest. It is not told whether a field is empty or kept back; if you tick every field that has a value, the rest can only be empty. This is for this one request: next time, the site has to ask again."),
    );
    state.faceRow = ReleaseWindow.element("div", "", "face-row");
    state.facePicture = ReleaseWindow.element("div", "", "faces");
    state.faceText = ReleaseWindow.element("p", "Reading the site's assistant definition…");
    state.faceText.setAttribute("role", "status");
    state.faceRow.append(state.facePicture, state.faceText);
    intro.append(state.faceRow);
    return intro;
  }

  static form(state, box) {
    const form = ReleaseWindow.element("form", "", "panel");
    form.noValidate = true;
    state.form = form;
    state.message = ReleaseWindow.element("p", "", "field-error");
    state.message.setAttribute("role", "alert");
    state.message.hidden = true;
    const fieldset = document.createElement("fieldset");
    fieldset.append(ReleaseWindow.element("legend", "Fields asked for"));
    const asked = state.vault.preview(state.request);
    // What this window showed, so submit() can refuse when storage changed in the meantime.
    state.shown = Object.fromEntries(asked.map((item) => [item.name, item.value || ""]));
    for (const item of asked) {
      fieldset.append(ReleaseWindow.row(item));
    }
    // Disabled until showFace() has compared the asking site with last time.
    const confirmButton = ReleaseWindow.element("button", "Checking the asking site…");
    confirmButton.type = "submit";
    confirmButton.disabled = true;
    state.confirmButton = confirmButton;
    if (asked.some((item) => !item.value)) {
      const add = ReleaseWindow.element("p", "To add a value that is not stored yet, choose “Release nothing”, fill it in on ", "hint");
      const link = ReleaseWindow.element("a", "Pocket Steward's page");
      link.href = new URL("../", import.meta.url).href;
      link.target = "_blank";
      link.rel = "noopener";
      add.append(link, ", and ask again.");
      fieldset.append(add);
    }
    const cancelButton = ReleaseWindow.element("button", ReleaseWindow.CANCEL_LABEL, "secondary");
    cancelButton.type = "button";
    const actions = ReleaseWindow.element("div", "", "actions");
    actions.append(confirmButton, cancelButton);
    form.append(state.message, fieldset, actions);
    form.addEventListener("submit", ReleaseWindow.submit.bind(null, state, box));
    cancelButton.addEventListener("click", ReleaseWindow.cancel.bind(null, state, box));
    return form;
  }

  /** One asked field: a tick box with its stored value, or a line saying it is empty. */
  static row(item) {
    const id = `release-${item.name}`;
    const wrap = ReleaseWindow.element("div", "", "field release-row");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = id;
    input.name = "release";
    input.value = item.name;
    input.disabled = !item.value;
    const label = document.createElement("label");
    label.htmlFor = id;
    label.append(
      ReleaseWindow.element("strong", item.label),
      ReleaseWindow.element("span", item.value || "Nothing stored here. Nothing to release.", item.value ? "value" : "value empty"),
    );
    wrap.append(input, label);
    return wrap;
  }

  static ticked(state) {
    return [...state.form.querySelectorAll("input[name=release]:checked")].map((input) => input.value);
  }

  static submit(state, box, event) {
    event.preventDefault();
    if (state.done) {
      return;
    }
    const ticked = ReleaseWindow.ticked(state);
    if (ticked.length === 0) {
      state.message.textContent = `Tick at least one field, or choose "${ReleaseWindow.CANCEL_LABEL}".`;
      state.message.hidden = false;
      return;
    }
    const now = Object.fromEntries(state.vault.preview(state.request).map((item) => [item.name, item.value || ""]));
    const changed = ticked.filter((name) => now[name] !== state.shown[name]);
    if (changed.length > 0) {
      state.message.textContent = `Nothing was released. The stored value of ${changed.join(", ")} changed after this window opened, so it is no longer what you see here. Choose "${ReleaseWindow.CANCEL_LABEL}" and ask again.`;
      state.message.hidden = false;
      return;
    }
    const out = state.vault.release(state.request, ticked, state.caller, state.hash || state.mark);
    state.done = true;
    box.replaceChildren(ReleaseWindow.notice("Released", `${Object.keys(out.released).join(", ")} went to ${state.caller}. Pocket Steward cannot control what that site does with it now. Your reference is ${out.reference}; this site's page keeps every line where a value went out. The asking site closes this window; if it stays open, close it yourself. It takes no further request.`));
    state.resolve({
      ok: true,
      reference: out.reference,
      released: out.released,
      notReleased: out.notReleased,
      note: "The visitor ticked these fields in Pocket Steward's window. Fields in notReleased may be empty or kept back; do not guess them or say which.",
    });
  }

  static cancel(state, box) {
    if (state.done) {
      return;
    }
    // The log still gets a line, so the visitor sees later who asked for what.
    const out = state.vault.release(state.request, [], state.caller, state.hash || state.mark);
    state.done = true;
    box.replaceChildren(ReleaseWindow.notice("Nothing released", `${state.caller} gets no values, and is told that nothing was released. The asking site closes this window; if it stays open, close it yourself. It takes no further request.`));
    state.resolve({
      ok: false,
      reason: "The visitor released nothing in Pocket Steward's window.",
      notReleased: out.notReleased,
    });
  }

  static notice(title, text) {
    const section = ReleaseWindow.element("section", "", "panel");
    section.append(ReleaseWindow.element("h2", title), ReleaseWindow.element("p", text));
    return section;
  }

  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  static element(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) {
      element.className = className;
    }
    return element;
  }
}
