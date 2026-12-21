import { describe, expect, it } from "vitest";
import { STAGING_KEY_RE, inspectImage, inspectVideo, presignR2Put, signR2, signR2Put } from "../storage";

const png = (w: number, h: number) => {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
  b.writeUInt32BE(13, 8); b.write("IHDR", 12, "ascii"); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
};
const jpeg = (w: number, h: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0, 0, 0, 0, 0, 0, 0, 0]);
const webpX = (w: number, h: number) => {
  const b = Buffer.alloc(40);
  b.write("RIFF", 0, "ascii"); b.write("WEBP", 8, "ascii"); b.write("VP8X", 12, "ascii");
  b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3);
  return b;
};

describe("image sniffing", () => {
  it("reads type and size from the bytes, whatever the file is called", () => {
    expect(inspectImage(png(1600, 2000))).toEqual({ type: "image/png", width: 1600, height: 2000 });
    expect(inspectImage(jpeg(1200, 1500))).toEqual({ type: "image/jpeg", width: 1200, height: 1500 });
    expect(inspectImage(webpX(800, 1000))).toEqual({ type: "image/webp", width: 800, height: 1000 });
  });

  it("refuses anything else", () => {
    expect(inspectImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(inspectImage(Buffer.from("GIF89a" + "\0".repeat(40)))).toBeNull();
    expect(inspectImage(Buffer.from("%PDF-1.7" + "\0".repeat(40)))).toBeNull();
  });
});

describe("R2 upload signing (SigV4)", () => {
  const base = { account: "acc", keyId: "AKID", secret: "s3cret", bucket: "media", key: "products/cadence/a b.jpg", body: Buffer.from("x"), contentType: "image/jpeg", now: new Date("2026-12-19T10:00:00Z") };

  it("signs a path-style PUT with the scope R2 expects", () => {
    const r = signR2Put(base);
    expect(r.url).toBe("https://acc.r2.cloudflarestorage.com/media/products/cadence/a%20b.jpg");
    expect(r.headers["x-amz-date"]).toBe("20261219T100000Z");
    expect(r.headers.Authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKID\/20261219\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
  });

  it("is deterministic and covers the body", () => {
    expect(signR2Put(base).headers.Authorization).toBe(signR2Put(base).headers.Authorization);
    expect(signR2Put({ ...base, body: Buffer.from("y") }).headers.Authorization).not.toBe(signR2Put(base).headers.Authorization);
  });
});

// Reference values produced with botocore 1.35 (region "auto", path-style addressing).
describe("R2 signing matches the AWS SDK", () => {
  const cfg = { account: "acc", keyId: "AKID", secret: "s3cret", bucket: "media", now: new Date("2026-12-19T10:00:00Z") };
  const key = "staging/0b6a1c1e-1111-4222-8333-944445555666";

  it("pre-signs a browser PUT", () => {
    expect(presignR2Put({ ...cfg, key, expiresIn: 600 })).toBe(
      "https://acc.r2.cloudflarestorage.com/media/staging/0b6a1c1e-1111-4222-8333-944445555666?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKID%2F20261219%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20261219T100000Z&X-Amz-Expires=600&X-Amz-SignedHeaders=host&X-Amz-Signature=3e89e0b8ffb683978f5b0218fd62f511148a3a47de387d25c8c5370408a3f321",
    );
  });

  it("signs GET and DELETE of a staged upload", () => {
    expect(signR2({ ...cfg, method: "GET", key }).headers.Authorization).toBe("AWS4-HMAC-SHA256 Credential=AKID/20261219/auto/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=3f85f70382693406b22ac7b47da4aa767f94f1d9972a646f9bcb01685f436954");
    expect(signR2({ ...cfg, method: "DELETE", key }).headers.Authorization).toBe("AWS4-HMAC-SHA256 Credential=AKID/20261219/auto/s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=0d4ee5ed1b2d16fc682ce677a13eaf98d6ae01d7d65eccb4d88952a186fe97ce");
  });

  it("only accepts staging keys it could have issued", () => {
    expect(STAGING_KEY_RE.test(key)).toBe(true);
    for (const bad of ["products/cadence/x.jpg", "staging/../products/x", "staging/0b6a1c1e-1111-4222-8333-944445555666/x", "staging/"]) expect(STAGING_KEY_RE.test(bad)).toBe(false);
  });
});

describe("inspectVideo", () => {
  const box = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(8 + body.length, 0);
    head.write(type, 4, "ascii");
    return Buffer.concat([head, body]);
  };
  const tkhd = (w: number, h: number) => {
    const body = Buffer.alloc(84); // version 0: box of 92 bytes, width and height in the last 8
    body.writeUInt32BE(w << 16, 76);
    body.writeUInt32BE(h << 16, 80);
    return box("tkhd", body);
  };

  it("accepts an MP4 by its ftyp box and reads the video track size", () => {
    const ftyp = box("ftyp", Buffer.from("isom\0\0\x02\0isomiso2mp41", "binary"));
    const audio = tkhd(0, 0);
    const video = tkhd(1080, 1350);
    expect(inspectVideo(Buffer.concat([ftyp, box("moov", Buffer.concat([audio, video]))]))).toEqual({ type: "video/mp4", width: 1080, height: 1350 });
  });

  it("refuses anything else", () => {
    expect(inspectVideo(Buffer.from("not a video at all, just text"))).toBeNull();
    expect(inspectVideo(Buffer.concat([Buffer.alloc(4), Buffer.from("ftypqt  ")]))).toBeNull();
  });
});
