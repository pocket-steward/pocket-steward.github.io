// Pocket Steward's page. The form, the buttons and the assistant all call App.page.
import { Vault } from "./js/vault.js";

/** The page object: one vault, and a redraw after each change. */
class Page {
  static FORGET_LABEL = "Delete everything kept here";
  static FORGET_AGAIN = "Press again to delete everything";
  static ARMED_MS = 10000;
  armedAt = 0;
  now = Date.now;

  constructor() {
    this.vault = new Vault();
  }

  getState() {
    return this.vault.getState();
  }

  /** What the assistant's read action returns: which fields are filled in, not the values. */
  getSummary() {
    return this.vault.getSummary();
  }

  /**
   * Made-up values for a first visit, so there is something to release. Fills only the
   * fields that are empty, and saves them.
   */
  static SAMPLE = { diet: "vegetarian", allergens: "peanuts", home_area: "Harbour Quarter" };

  useSample() {
    const state = this.vault.getState();
    const added = [];
    for (const field of state.fields) {
      if (!field.value && Page.SAMPLE[field.name]) {
        this.vault.setField(field.name, Page.SAMPLE[field.name]);
        added.push(field.label);
      }
    }
    this.draw();
    return added;
  }

  listFields() {
    return {
      fields: Vault.FIELDS.map((field) => ({ name: field.name, label: field.label, hint: field.hint })),
    };
  }

  setField(name, value) {
    const out = this.vault.setField(name, value);
    this.draw();
    return out;
  }

  addNote(text) {
    const out = this.vault.addNote(text);
    this.draw();
    return out;
  }

  searchNotes(query) {
    return this.vault.searchNotes(query);
  }

  /** The read-only check the irreversible action and its dialog call first. */
  forgetCheck(expectedVersion) {
    const state = this.vault.getState();
    if (state.version === 0) {
      return { ok: false, reason: "Nothing is stored here, so there is nothing to delete." };
    }
    if (expectedVersion !== state.version) {
      return { ok: false, reason: "The page changed since it was read. Read it again first.", field: "expectedVersion" };
    }
    const filled = state.fields.filter((field) => field.value).length;
    return { ok: true, filled: filled, noteCount: state.noteCount, releaseCount: state.releases.length };
  }

  forgetAll(expectedVersion) {
    const check = this.forgetCheck(expectedVersion);
    if (!check.ok) {
      return check;
    }
    const out = this.vault.forgetAll();
    this.draw();
    return out;
  }

  /** Draw the fields, the note count and the release log. Does nothing without a page. */
  draw(keepTyped = false) {
    if (typeof document === "undefined") {
      return;
    }
    const state = this.getState();
    for (const field of state.fields) {
      const input = document.querySelector(`#field-${field.name}`);
      // keepTyped: a visitor may have typed before this script ran. Their text stays.
      if (input && document.activeElement !== input && !(keepTyped && input.value)) {
        input.value = field.value;
      }
    }
    const count = document.querySelector("#note-count");
    if (count) {
      count.textContent = state.noteCount === 1 ? "1 note kept." : `${state.noteCount} notes kept.`;
    }
    const log = document.querySelector("#release-log");
    if (log) {
      log.replaceChildren();
      for (const line of state.releases) {
        const item = document.createElement("li");
        const what = line.released.length > 0 ? `released ${line.released.join(", ")}` : "released nothing";
        item.textContent = `${Page.when(line.at)} · ${line.caller} asked for ${line.asked.join(", ")} (${line.purpose}) · you ${what} · ${line.reference}${line.mark ? ` · assistant fingerprint ${line.mark}` : ""}`;
        log.append(item);
      }
      const none = document.querySelector("#release-none");
      if (none) {
        none.hidden = state.releases.length > 0;
      }
    }
  }

  /** A logged time in the visitor's own time zone, as 2026-01-31 18:05. */
  static when(iso) {
    const at = new Date(iso);
    if (Number.isNaN(at.getTime())) {
      return String(iso);
    }
    const two = (n) => String(n).padStart(2, "0");
    return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
  }

  /** Build the fields form and connect the page's own controls. */
  mount() {
    const form = document.querySelector("#fields-form");
    // The six inputs are in index.html, with the names and hints of Vault.FIELDS (tests/page.test.mjs compares them).
    const status = document.querySelector("#fields-status");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      for (const field of Vault.FIELDS) {
        this.vault.setField(field.name, document.querySelector(`#field-${field.name}`).value);
      }
      this.draw();
      status.textContent = "Saved in this browser.";
    });
    document.querySelector("#sample-button").addEventListener("click", () => {
      const added = this.useSample();
      document.querySelector("#sample-status").textContent = added.length > 0
        ? `Made-up values saved for ${added.join(", ")}. Change or clear them below.`
        : "Those fields already hold your own values, so nothing was changed.";
    });
    const noteForm = document.querySelector("#note-form");
    noteForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const out = this.addNote(document.querySelector("#note").value);
      document.querySelector("#note-status").textContent = out.ok ? "Note kept." : out.reason;
      if (out.ok) {
        noteForm.reset();
      }
    });
    // Deleting takes two presses of the same button, so no browser dialog is needed.
    const forget = document.querySelector("#forget-button");
    const forgetStatus = document.querySelector("#forget-status");
    forget.addEventListener("click", () => {
      const version = this.getState().version;
      if (!this.armedAt || this.now() - this.armedAt > Page.ARMED_MS) {
        const check = this.forgetCheck(version);
        if (!check.ok) {
          forgetStatus.textContent = check.reason;
          return;
        }
        this.armedAt = this.now();
        forget.textContent = Page.FORGET_AGAIN;
        forgetStatus.textContent = `This deletes ${check.filled} filled-in fields, ${check.noteCount} notes and the release log. Press the button again within 10 seconds to delete them.`;
        return;
      }
      this.armedAt = 0;
      forget.textContent = Page.FORGET_LABEL;
      const out = this.forgetAll(version);
      forgetStatus.textContent = out.ok === false ? out.reason : "Everything kept here was deleted.";
    });
    // Another tab or the release window may change the storage.
    globalThis.addEventListener?.("storage", () => this.draw());
    this.draw(true);
  }
}

export class App {
  static page = new Page();
}

if (typeof document !== "undefined" && document.querySelector("#fields-form")) {
  App.page.mount();
}
