// A small face drawn from the SHA-256 of a site's agent manifest and the network definitions
// the manifest lists. The same texts always give the same face. When one of them changes,
// the face changes, and the visitor can see that before releasing a field.
// A face is a reminder, not proof. It covers those texts only: not the page's own code
// (the action module the manifest names is page code), the model the site uses, or what the
// site does with a value once it has it. It says "these texts differ from last time", never
// "this site is safe".
export class Face {
  static TIMEOUT_MS = 4000;

  /** SHA-256 of a text, as 64 lower-case hex characters. */
  static async digest(text) {
    const bytes = new TextEncoder().encode(text);
    const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  /** The short form shown and stored beside a face. */
  static mark(hex) {
    return hex.slice(0, 8);
  }

  /**
   * Read a site's manifest and every network it lists, and hash them in a fixed order.
   *
   * :param origin: The calling site's origin, as the runtime reported it.
   * :param fetcher: fetch, or a stand-in for tests.
   * :return: {ok: true, hex, mark, networks} or {ok: false, reason}.
   */
  static async ofSite(origin, fetcher = globalThis.fetch) {
    try {
      const manifestUrl = new URL("/agent-manifest.json", origin);
      let manifestText = "";
      try {
        manifestText = await Face.read(manifestUrl, fetcher);
      } catch (error) {
        // A site with no assistant of its own, such as a page with a plain "ask" button.
        if (error.status === 404) {
          return { ok: false, reason: "This site publishes no assistant files (it has no agent-manifest.json), so there is no face to draw." };
        }
        throw error;
      }
      const manifest = JSON.parse(manifestText);
      const networks = [...(manifest.networks || [])].sort((a, b) => String(a.name).localeCompare(String(b.name)));
      if (networks.length === 0) {
        return { ok: false, reason: "The site lists no assistant." };
      }
      // The manifest goes in as the site serves it: it names the networks, the partner
      // sites and the page's action module, so a change there is a change to the assistant.
      const parts = [`agent-manifest.json\n${manifestText}`];
      for (const network of networks) {
        const url = new URL(network.hocon, manifestUrl);
        if (url.origin !== manifestUrl.origin) {
          return { ok: false, reason: "The site's assistant definition is kept on another site." };
        }
        parts.push(`${network.name}\n${await Face.read(url, fetcher)}`);
      }
      const hex = await Face.digest(parts.join("\n\n"));
      return { ok: true, hex: hex, mark: Face.mark(hex), networks: networks.map((network) => String(network.name)) };
    } catch (error) {
      return { ok: false, reason: "The site's assistant files could not be read: it may have no assistant, or they failed to load." };
    }
  }

  static async read(url, fetcher) {
    const options = { cache: "no-store", credentials: "omit" };
    if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) {
      options.signal = AbortSignal.timeout(Face.TIMEOUT_MS);
    }
    const response = await fetcher(url.href, options);
    if (!response.ok) {
      throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
    }
    return await response.text();
  }

  /**
   * Draw the face. Every number in the SVG comes from the hash, so the string holds no outside text.
   *
   * :param hex: 64 hex characters.
   * :param size: Width and height in CSS pixels.
   * :return: SVG markup.
   */
  static svg(hex, size = 72) {
    if (!/^[0-9a-f]{64}$/.test(hex)) {
      throw new Error("Face.svg needs 64 hex characters.");
    }
    const b = (i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    const hue = Math.round((b(0) / 255) * 360);
    const skin = `hsl(${hue} 55% ${62 + (b(1) % 16)}%)`;
    const ink = "#221a14";
    const round = 14 + (b(2) % 22);
    const eyeGap = 13 + (b(3) % 9);
    const eyeY = 42 + (b(4) % 7);
    const eyeKind = b(5) % 4;
    const browTilt = (b(6) % 13) - 6;
    const mouthKind = b(7) % 4;
    const mouthW = 9 + (b(8) % 10);
    const topKind = b(9) % 4;
    const cheek = b(10) % 3;
    const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" focusable="false">`];
    const hue2 = (hue + 150) % 360;
    if (topKind === 0) {
      out.push(`<line x1="50" y1="20" x2="50" y2="6" stroke="${ink}" stroke-width="3"/><circle cx="50" cy="6" r="5" fill="hsl(${hue2} 70% 55%)" stroke="${ink}" stroke-width="3"/>`);
    } else if (topKind === 1) {
      out.push(`<path d="M24 26 L18 6 L40 20 Z M76 26 L82 6 L60 20 Z" fill="${skin}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`);
    } else if (topKind === 2) {
      out.push(`<circle cx="22" cy="24" r="10" fill="${skin}" stroke="${ink}" stroke-width="3"/><circle cx="78" cy="24" r="10" fill="${skin}" stroke="${ink}" stroke-width="3"/>`);
    } else {
      out.push(`<path d="M38 20 Q50 2 62 20" fill="hsl(${hue2} 70% 55%)" stroke="${ink}" stroke-width="3"/>`);
    }
    out.push(`<rect x="14" y="18" width="72" height="70" rx="${round}" fill="${skin}" stroke="${ink}" stroke-width="3.5"/>`);
    for (const side of [-1, 1]) {
      const x = 50 + side * eyeGap;
      if (eyeKind === 0) {
        out.push(`<circle cx="${x}" cy="${eyeY}" r="4.5" fill="${ink}"/>`);
      } else if (eyeKind === 1) {
        out.push(`<circle cx="${x}" cy="${eyeY}" r="6.5" fill="#fff" stroke="${ink}" stroke-width="2.5"/><circle cx="${x + side}" cy="${eyeY + 1}" r="2.6" fill="${ink}"/>`);
      } else if (eyeKind === 2) {
        out.push(`<path d="M${x - 6} ${eyeY + 2} Q${x} ${eyeY - 6} ${x + 6} ${eyeY + 2}" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`);
      } else {
        out.push(`<rect x="${x - 5}" y="${eyeY - 4}" width="10" height="8" rx="2" fill="${ink}"/>`);
      }
      out.push(`<line x1="${x - 6}" y1="${eyeY - 11 + side * browTilt * 0.5}" x2="${x + 6}" y2="${eyeY - 11 - side * browTilt * 0.5}" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`);
      if (cheek === 1 || (cheek === 2 && side === 1)) {
        out.push(`<ellipse cx="${50 + side * 25}" cy="${eyeY + 14}" rx="5" ry="3" fill="hsl(${(hue + 20) % 360} 80% 50% / 0.55)"/>`);
      }
    }
    const my = 70;
    if (mouthKind === 0) {
      out.push(`<path d="M${50 - mouthW} ${my} Q50 ${my + 10} ${50 + mouthW} ${my}" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`);
    } else if (mouthKind === 1) {
      out.push(`<line x1="${50 - mouthW}" y1="${my + 3}" x2="${50 + mouthW}" y2="${my + 3}" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`);
    } else if (mouthKind === 2) {
      out.push(`<ellipse cx="50" cy="${my + 3}" rx="${mouthW * 0.5}" ry="5" fill="${ink}"/>`);
    } else {
      out.push(`<path d="M${50 - mouthW} ${my + 2} L${50 - mouthW / 2} ${my + 7} L50 ${my + 2} L${50 + mouthW / 2} ${my + 7} L${50 + mouthW} ${my + 2}" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
    out.push("</svg>");
    return out.join("");
  }
}
