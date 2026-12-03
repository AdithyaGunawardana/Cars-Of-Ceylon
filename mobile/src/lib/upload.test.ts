import { uploadWithProgress } from "./upload";

class FakeXhr {
  static last: FakeXhr;
  status = 200;
  method = "";
  url = "";
  headers: Record<string, string> = {};
  sent: unknown = undefined;
  upload: { onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  send(body: unknown) {
    this.sent = body;
  }
  abort() {
    this.onabort?.();
  }
}

const blob = { size: 3 };
const flush = () => new Promise<void>((r) => setImmediate(() => r()));

beforeEach(() => {
  globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest;
  globalThis.fetch = jest.fn(async () => ({ blob: async () => blob })) as unknown as typeof fetch;
});

describe("uploadWithProgress", () => {
  it("PUTs the blob with the content type and reports rounded progress", async () => {
    const onProgress = jest.fn();
    const { promise } = uploadWithProgress("https://s/put", "file:///a.jpg", "image/jpeg", onProgress);
    await flush();
    const xhr = FakeXhr.last;
    expect(globalThis.fetch).toHaveBeenCalledWith("file:///a.jpg");
    expect(xhr.method).toBe("PUT");
    expect(xhr.url).toBe("https://s/put");
    expect(xhr.headers["Content-Type"]).toBe("image/jpeg");
    expect(xhr.sent).toBe(blob);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 3 });
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 3, total: 3 });
    xhr.upload.onprogress?.({ lengthComputable: false, loaded: 1, total: 0 });
    xhr.status = 200;
    xhr.onload?.();
    await expect(promise).resolves.toBeUndefined();
    expect(onProgress.mock.calls).toEqual([[33], [100]]);
  });

  it("works without a progress callback", async () => {
    const { promise } = uploadWithProgress("u", "f", "image/png");
    await flush();
    FakeXhr.last.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 });
    FakeXhr.last.onload?.();
    await expect(promise).resolves.toBeUndefined();
  });

  it("rejects on a non-2xx status", async () => {
    const { promise } = uploadWithProgress("u", "f", "image/png");
    await flush();
    FakeXhr.last.status = 403;
    FakeXhr.last.onload?.();
    await expect(promise).rejects.toThrow("File upload failed.");
  });

  it("rejects on a network error", async () => {
    const { promise } = uploadWithProgress("u", "f", "image/png");
    await flush();
    FakeXhr.last.onerror?.();
    await expect(promise).rejects.toThrow("File upload failed.");
  });

  it("rejects with 'Upload cancelled.' when cancelled", async () => {
    const { promise, cancel } = uploadWithProgress("u", "f", "image/png");
    await flush();
    cancel();
    await expect(promise).rejects.toThrow("Upload cancelled.");
  });
});
