import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { acceptWebSocket, createEmulatorServer, sendJson, type EmulatorWebSocket, type RunningEmulator } from "../index.ts";

const runningServers: RunningEmulator<Record<string, never>>[] = [];

afterEach(async () => {
  while (runningServers.length > 0) {
    await runningServers.pop()!.stop();
  }
});

function makeMaskedClientFrame(opcode: number, payload: Buffer, fin = true): Buffer {
  const mask = Buffer.from([0x12, 0x34, 0x56, 0x78]);
  const header = Buffer.alloc(2);
  header[0] = (fin ? 0x80 : 0x00) | (opcode & 0x0f);
  header[1] = 0x80 | payload.byteLength;
  const masked = Buffer.alloc(payload.byteLength);
  for (let i = 0; i < payload.byteLength; i += 1) {
    masked[i] = payload[i]! ^ mask[i % 4]!;
  }
  return Buffer.concat([header, mask, masked]);
}

function decodeServerFrames(buf: Buffer): Array<{ readonly opcode: number; readonly payload: Buffer }> {
  const frames: Array<{ readonly opcode: number; readonly payload: Buffer }> = [];
  let offset = 0;
  while (offset + 2 <= buf.byteLength) {
    const opcode = buf[offset]! & 0x0f;
    let len = buf[offset + 1]! & 0x7f;
    offset += 2;
    if (len === 126) {
      len = buf.readUInt16BE(offset);
      offset += 2;
    }
    frames.push({ opcode, payload: buf.subarray(offset, offset + len) });
    offset += len;
  }
  return frames;
}

async function openWs(received: { texts: string[]; closes: Array<{ code: number; reason: string }>; handle?: EmulatorWebSocket }) {
  const srv = await createEmulatorServer<Record<string, never>>({
    createInitial: () => ({}),
    onRequest: (_req, res) => sendJson(res, 200, { ok: true }),
    onUpgrade: (req, socket, head) => {
      received.handle = acceptWebSocket(req, socket, {
        head,
        onText: (text) => {
          received.texts.push(text);
        },
        onClose: (code, reason) => {
          received.closes.push({ code, reason });
        },
      });
    },
  });
  runningServers.push(srv);
  const sock = await new Promise<net.Socket>((resolve, reject) => {
    const s = net.createConnection({ host: "127.0.0.1", port: srv.port }, () => {
      s.write(
        [
          "GET /ws HTTP/1.1",
          `Host: 127.0.0.1:${srv.port}`,
          "Upgrade: websocket",
          "Connection: Upgrade",
          "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
          "Sec-WebSocket-Version: 13",
          "",
          "",
        ].join("\r\n"),
      );
    });
    let raw = Buffer.alloc(0);
    const onData = (chunk: Buffer): void => {
      raw = Buffer.concat([raw, chunk]);
      if (raw.includes("\r\n\r\n")) {
        s.off("data", onData);
        resolve(s);
      }
    };
    s.on("data", onData);
    s.once("error", reject);
  });
  const chunks: Buffer[] = [];
  sock.on("data", (d: Buffer) => chunks.push(d));
  const waitForCloseFrame = async (): Promise<{ opcode: number; payload: Buffer } | undefined> => {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const frame = decodeServerFrames(Buffer.concat(chunks)).find((f) => f.opcode === 0x8);
      if (frame) return frame;
      await new Promise((r) => setTimeout(r, 10));
    }
    return undefined;
  };
  return { sock, waitForCloseFrame };
}

describe("emulate websocket frame validity", () => {
  it("fails the connection with 1007 instead of delivering replacement characters for invalid UTF-8 text", async () => {
    const received = { texts: [] as string[], closes: [] as Array<{ code: number; reason: string }> };
    const { sock, waitForCloseFrame } = await openWs(received);
    sock.write(makeMaskedClientFrame(0x1, Buffer.from([0x68, 0xff, 0x69])));
    const frame = await waitForCloseFrame();
    expect(received.texts).toEqual([]);
    expect(frame?.payload.readUInt16BE(0)).toBe(1007);
    expect(received.closes.map((c) => c.code)).toEqual([1007]);
    sock.destroy();
  });

  it("fails fragmented text whose joined bytes are not valid UTF-8, but accepts a code point split across fragments", async () => {
    const received = { texts: [] as string[], closes: [] as Array<{ code: number; reason: string }> };
    const { sock, waitForCloseFrame } = await openWs(received);
    const euro = Buffer.from("€", "utf8");
    sock.write(makeMaskedClientFrame(0x1, euro.subarray(0, 1), false));
    sock.write(makeMaskedClientFrame(0x0, euro.subarray(1), true));
    await new Promise((r) => setTimeout(r, 100));
    expect(received.texts).toEqual(["€"]);
    sock.write(makeMaskedClientFrame(0x1, Buffer.from([0xe2, 0x82]), false));
    sock.write(makeMaskedClientFrame(0x0, Buffer.from([0x28]), true));
    const frame = await waitForCloseFrame();
    expect(received.texts).toEqual(["€"]);
    expect(frame?.payload.readUInt16BE(0)).toBe(1007);
    sock.destroy();
  });

  it("rejects a one-byte close payload and reserved close codes instead of echoing them", async () => {
    for (const payload of [Buffer.from([0x03]), Buffer.from([0x03, 0xee]), Buffer.from([0x03, 0xed]), Buffer.from([0x00, 0x64])]) {
      const received = { texts: [] as string[], closes: [] as Array<{ code: number; reason: string }> };
      const { sock, waitForCloseFrame } = await openWs(received);
      sock.write(makeMaskedClientFrame(0x8, payload));
      const frame = await waitForCloseFrame();
      expect(frame?.payload.readUInt16BE(0)).toBe(1002);
      expect(received.closes.map((c) => c.code)).toEqual([1002]);
      sock.destroy();
    }
  });

  it("fails with 1007 when the close reason is not valid UTF-8, and still echoes a valid close", async () => {
    const bad = { texts: [] as string[], closes: [] as Array<{ code: number; reason: string }> };
    const first = await openWs(bad);
    first.sock.write(makeMaskedClientFrame(0x8, Buffer.concat([Buffer.from([0x03, 0xe8]), Buffer.from([0xff])])));
    const badFrame = await first.waitForCloseFrame();
    expect(badFrame?.payload.readUInt16BE(0)).toBe(1007);
    first.sock.destroy();

    const good = { texts: [] as string[], closes: [] as Array<{ code: number; reason: string }> };
    const second = await openWs(good);
    second.sock.write(makeMaskedClientFrame(0x8, Buffer.concat([Buffer.from([0x03, 0xe8]), Buffer.from("bye")])));
    const goodFrame = await second.waitForCloseFrame();
    expect(goodFrame?.payload.readUInt16BE(0)).toBe(1000);
    expect(goodFrame?.payload.subarray(2).toString("utf8")).toBe("bye");
    expect(good.closes).toEqual([{ code: 1000, reason: "bye" }]);
    second.sock.destroy();
  });

  it("rejects a non-minimal length encoding and refuses to send invalid control frames", async () => {
    const received = { texts: [] as string[], closes: [] as Array<{ code: number; reason: string }> };
    const { sock, waitForCloseFrame } = await openWs(received);
    const mask = Buffer.from([0x12, 0x34, 0x56, 0x78]);
    const payload = Buffer.from("hi");
    const header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(payload.byteLength, 2);
    const masked = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]!));
    sock.write(Buffer.concat([header, mask, masked]));
    const frame = await waitForCloseFrame();
    expect(received.texts).toEqual([]);
    expect(frame?.payload.readUInt16BE(0)).toBe(1002);
    sock.destroy();

    const sent: { texts: string[]; closes: Array<{ code: number; reason: string }>; handle?: EmulatorWebSocket } = { texts: [], closes: [] };
    const second = await openWs(sent);
    expect(() => sent.handle!.ping(Buffer.alloc(126))).toThrow(/125/);
    expect(() => sent.handle!.close(1006)).toThrow(/close code/);
    expect(() => sent.handle!.close(1000, "x".repeat(124))).toThrow(/123/);
    sent.handle!.close(1000, "done");
    const closeFrame = await second.waitForCloseFrame();
    expect(closeFrame?.payload.readUInt16BE(0)).toBe(1000);
    second.sock.destroy();
  });
});
