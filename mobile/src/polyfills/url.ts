const OriginalURL = globalThis.URL;

if (OriginalURL) {
  try {
    const testUrl = new OriginalURL("https://example.com");
    const desc = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(testUrl),
      "protocol"
    );

    if (desc && desc.get && !desc.set) {
      class PatchedURL {
        private _url: URL;

        constructor(url: string | URL, base?: string | URL) {
          this._url = new OriginalURL(url as string, base as string);
        }

        get href() { return this._url.href; }
        set href(v: string) { this._url = new OriginalURL(v); }

        get protocol() { return this._url.protocol; }
        set protocol(v: string) {
          const u = new OriginalURL(this._url.href);
          this._url = new OriginalURL(this._url.href.replace(/^[^:]+:/, v.endsWith(":") ? v : v + ":"));
        }

        get host() { return this._url.host; }
        set host(v: string) {
          this._url = new OriginalURL(`${this.protocol}//${v}${this.pathname}${this.search}${this.hash}`);
        }

        get hostname() { return this._url.hostname; }
        set hostname(v: string) {
          const port = this._url.port ? `:${this._url.port}` : "";
          this._url = new OriginalURL(`${this.protocol}//${v}${port}${this.pathname}${this.search}${this.hash}`);
        }

        get port() { return this._url.port; }
        set port(v: string) {
          const portPart = v ? `:${v}` : "";
          this._url = new OriginalURL(`${this.protocol}//${this.hostname}${portPart}${this.pathname}${this.search}${this.hash}`);
        }

        get pathname() { return this._url.pathname; }
        set pathname(v: string) {
          this._url = new OriginalURL(`${this.protocol}//${this.host}${v.startsWith("/") ? v : "/" + v}${this.search}${this.hash}`);
        }

        get search() { return this._url.search; }
        set search(v: string) {
          this._url = new OriginalURL(`${this.protocol}//${this.host}${this.pathname}${v}${this.hash}`);
        }

        get hash() { return this._url.hash; }
        set hash(v: string) {
          this._url = new OriginalURL(`${this.protocol}//${this.host}${this.pathname}${this.search}${v}`);
        }

        get origin() { return this._url.origin; }
        get username() { return this._url.username; }
        get password() { return this._url.password; }
        get searchParams() { return this._url.searchParams; }

        toString() { return this._url.toString(); }
        toJSON() { return this._url.toJSON(); }
      }

      (globalThis as any).URL = PatchedURL;
    }
  } catch (_e) {}
}
