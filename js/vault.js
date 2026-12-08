// Pocket Steward: what one visitor keeps about themselves, in this origin's storage.
// The page, the page's actions and the release window all use this one class, so they
// share one set of rules. Loading this module reads and changes nothing.

/**
 * Keeps a visitor's own fields and notes, and decides what leaves this site.
 *
 * Nothing leaves unless the visitor ticks it in this site's own window. A caller learns
 * the values the visitor released and the names of the fields it did not get, never
 * whether a field it did not get is empty or was withheld.
 */
export class Vault {
  static KEY = "pocket-steward/v1";

  /** The fields a visitor can keep here. Other sites can ask for these by name. */
  static FIELDS = [
    { name: "diet", label: "Diet", hint: "Such as vegetarian or halal" },
    { name: "allergens", label: "Allergens", hint: "Such as peanuts or shellfish" },
    { name: "languages", label: "Languages", hint: "The languages you read comfortably" },
    { name: "access_needs", label: "Access needs", hint: "Such as step-free access" },
    { name: "home_area", label: "Home area", hint: "A town or district, not an address" },
    { name: "budget_note", label: "Budget note", hint: "Such as under 20 per meal" },
  ];

  static MAX_VALUE = 160;
  static MAX_NOTE = 400;
  static MAX_NOTES = 200;
  static MAX_LOG = 100;

  /**
   * :param storage: A Storage-like object (getItem, setItem, removeItem). The browser's
   *     localStorage by default.
   * :param now: A function that returns the current time in ms, for tests.
   */
  constructor(storage = globalThis.localStorage, now = Date.now) {
    this.storage = storage;
    this.now = now;
  }

  static fieldNames() {
    return Vault.FIELDS.map((field) => field.name);
  }

  static empty() {
    return { version: 0, fields: {}, notes: [], log: [], nextNote: 1, nextRelease: 1 };
  }

  /** Read the stored data. Data that does not parse counts as empty. */
  load() {
    let data = null;
    try {
      data = JSON.parse(this.storage.getItem(Vault.KEY) || "null");
    } catch {
      data = null;
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return Vault.empty();
    }
    return { ...Vault.empty(), ...data };
  }

  save(data) {
    data.version += 1;
    this.storage.setItem(Vault.KEY, JSON.stringify(data));
    return data;
  }

  /**
   * What this page's assistant reads: which fields are filled in, never what they hold.
   * A value reaches a model only when the visitor types it into a chat, or ticks it in
   * the release window after another site asked.
   */
  getSummary() {
    const state = this.getState();
    return {
      ...state,
      fields: state.fields.map((field) => ({ name: field.name, label: field.label, filled: Boolean(field.value) })),
      // The purpose is text another site wrote. It stays on the visitor's page and is not
      // handed to this page's own assistant, which can change the visitor's fields.
      releases: state.releases.map(({ purpose, ...line }) => line),
    };
  }

  /** The state the visitor's own page draws. It holds the values, so it goes to no assistant. */
  getState() {
    const data = this.load();
    return {
      version: data.version,
      fields: Vault.FIELDS.map((field) => ({
        name: field.name,
        label: field.label,
        value: data.fields[field.name] || "",
      })),
      noteCount: data.notes.length,
      releases: Vault.visible(data.log).reverse(),
    };
  }

  /**
   * The log lines the page shows: the last ten, and before those every line where a value went out.
   * A caller cannot push a real release out of view with asks that release nothing.
   */
  static visible(log) {
    const from = Math.max(0, log.length - 10);
    return log.filter((line, index) => index >= from || line.released.length > 0);
  }

  /** Keep at most MAX_LOG lines. Lines that released nothing go first, oldest first. */
  static trim(log) {
    let extra = log.length - Vault.MAX_LOG;
    if (extra <= 0) {
      return log;
    }
    const kept = log.filter((line) => {
      if (extra > 0 && line.released.length === 0) {
        extra -= 1;
        return false;
      }
      return true;
    });
    return kept.slice(-Vault.MAX_LOG);
  }

  /** Set one field, or clear it with an empty value. */
  setField(name, value) {
    if (!Vault.fieldNames().includes(name)) {
      return { ok: false, reason: `There is no field named "${name}".`, field: "name" };
    }
    const text = String(value ?? "").trim();
    if (text.length > Vault.MAX_VALUE) {
      return { ok: false, reason: `Keep it to ${Vault.MAX_VALUE} characters.`, field: "value" };
    }
    const data = this.load();
    if (text) {
      data.fields[name] = text;
    } else {
      delete data.fields[name];
    }
    this.save(data);
    return { ok: true, state: this.getSummary() };
  }

  addNote(text) {
    const note = String(text ?? "").trim();
    if (!note) {
      return { ok: false, reason: "The note is empty.", field: "text" };
    }
    if (note.length > Vault.MAX_NOTE) {
      return { ok: false, reason: `Keep a note to ${Vault.MAX_NOTE} characters.`, field: "text" };
    }
    const data = this.load();
    if (data.notes.length >= Vault.MAX_NOTES) {
      return { ok: false, reason: `There are already ${Vault.MAX_NOTES} notes. Delete some first.` };
    }
    const added = { id: data.nextNote, text: note, at: new Date(this.now()).toISOString() };
    data.nextNote += 1;
    data.notes.push(added);
    this.save(data);
    return { ok: true, note: added, noteCount: data.notes.length };
  }

  /** Find notes that contain every word of the query, newest first. */
  searchNotes(query, limit = 5) {
    const words = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const notes = this.load().notes;
    const hits = notes.filter((note) => {
      const text = note.text.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    return { ok: true, total: hits.length, notes: hits.reverse().slice(0, limit) };
  }

  /** Delete every field, note and log line. It cannot be undone. */
  forgetAll() {
    this.storage.removeItem(Vault.KEY);
    return { ok: true, state: this.getSummary() };
  }

  /**
   * Say why a release request cannot be shown to the visitor, before any window content.
   *
   * :param request: {fields: [names], purpose: string}.
   * :return: The reason, or "" when the request is fine.
   */
  static problem(request) {
    const names = request?.fields;
    if (!Array.isArray(names) || names.length === 0) {
      return "Ask for at least one field by name.";
    }
    const known = Vault.fieldNames();
    const unknown = names.filter((name) => !known.includes(name));
    if (unknown.length > 0) {
      return `This site keeps no field named ${unknown.join(", ")}. It keeps: ${known.join(", ")}.`;
    }
    if (new Set(names).size !== names.length) {
      return "Each field can be asked for once.";
    }
    const purpose = String(request?.purpose ?? "").trim();
    if (purpose.length < 10 || purpose.length > 140) {
      return "Say what the fields are for in 10 to 140 characters. The visitor reads it.";
    }
    return "";
  }

  /** What the window shows for a request: each asked field, and its stored value. */
  preview(request) {
    const data = this.load();
    return request.fields.map((name) => ({
      name: name,
      label: Vault.FIELDS.find((field) => field.name === name).label,
      value: data.fields[name] || "",
    }));
  }

  /**
   * The face this visitor last accepted from this caller: the face shown when they last
   * released a value to it. A face shown on an ask the visitor turned down never becomes
   * the comparison point, so a CHANGED warning stays until the visitor releases under the
   * new face or the site goes back to the old one.
   *
   * :param caller: The caller's host, as logged.
   * :return: {mark, reference, hash}, or null. hash is the full 64 characters when they
   *     were stored, so the window can compare all of it and draw the earlier face, or "".
   */
  lastMark(caller) {
    const line = this.load().log.filter((entry) => entry.caller === caller && entry.mark && entry.released.length > 0).pop();
    return line ? { mark: line.mark, reference: line.reference, hash: line.hash || "" } : null;
  }

  /** Whether this caller has asked before, accepted or not. */
  hasAsked(caller) {
    return this.load().log.some((entry) => entry.caller === caller);
  }

  /**
   * Release the fields the visitor ticked, and log the names, the caller and the time.
   *
   * :param request: The checked request.
   * :param ticked: The names the visitor ticked in the window.
   * :param caller: The calling site's host, for the log.
   * :param mark: The caller's face: the 64 hex characters of its hash, or only the first 8.
   * :return: What the calling assistant gets.
   */
  release(request, ticked, caller, mark = "") {
    const hash = /^[0-9a-f]{64}$/.test(mark) ? mark : "";
    const short = hash ? hash.slice(0, 8) : mark;
    const data = this.load();
    const released = {};
    for (const name of request.fields) {
      if (ticked.includes(name) && data.fields[name]) {
        released[name] = data.fields[name];
      }
    }
    const reference = `REL-${String(data.nextRelease).padStart(4, "0")}`;
    data.nextRelease += 1;
    data.log.push({
      reference: reference,
      at: new Date(this.now()).toISOString(),
      caller: caller,
      purpose: String(request.purpose).trim(),
      asked: [...request.fields],
      released: Object.keys(released),
      mark: /^[0-9a-f]{8}$/.test(short) ? short : "",
      hash: hash,
    });
    data.log = Vault.trim(data.log);
    this.save(data);
    return {
      reference: reference,
      released: released,
      // One list for "empty" and "withheld": the caller cannot tell them apart.
      notReleased: request.fields.filter((name) => !(name in released)),
    };
  }
}
