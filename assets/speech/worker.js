/* Turns recordings into text inside the browser, with tinyasr (https://github.com/dkaraush/tinyasr, Apache License 2.0,
   see LICENSE.txt; the voice detection is Silero VAD, MIT). The sound never leaves this page.
   In:  { type: "load", base, files: { vad: [[file, bytes, sha256]…], model: [[…]…] }, lang }, then { type: "text", id, pcm }
   Out: progress { done }, ready, text { id, text }, error { stage, id?, message } */
"use strict";
const CACHE = "ykitie-speech-v1"; // the downloaded model, for the next visit. New models: raise it here and in mock.js.
const BEAM = 0; // the library's most accurate setting
let x = null, model = 0, lang = "";

const mem = () => new Uint8Array(x.memory.buffer);
function put(bytes) { const p = x.tinyasr_alloc(bytes.length); mem().set(bytes, p); return [p, bytes.length]; }
const cstr = (s) => put(new TextEncoder().encode(`${s}\0`));
const free = ([p, n]) => x.tinyasr_dealloc(p, n);
function str(p) { if (!p) return null; const m = mem(); let e = p; while (m[e]) e++; return new TextDecoder().decode(m.slice(p, e)); }
/** Calls f(err, size) with room for the library's error message and throws it when f returns 0. */
function check(f) {
  const err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  const p = f(err, 512), message = str(err);
  x.tinyasr_dealloc(err, 512);
  if (!p) throw new Error(message || "tinyasr failed");
  return p;
}

// A tiny module with one relaxed SIMD instruction: only browsers that know it can use the faster build.
const RELAXED = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11]);

async function hex(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** One file, from this browser's cache or the server. Throws when it isn't exactly the file we expect. */
async function get(base, [name, size, sha], onBytes) {
  const url = `${base}${name}`;
  let cache = null;
  try { cache = await caches.open(CACHE); } catch (e) { /* private window: download every time */ }
  const hit = cache && await cache.match(url).catch(() => null);
  if (hit) {
    const bytes = new Uint8Array(await hit.arrayBuffer());
    if (bytes.length === size && await hex(bytes) === sha) { onBytes(size); return bytes; }
    await cache.delete(url);
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${name}: ${res.status}`);
  const bytes = new Uint8Array(size), reader = res.body.getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) throw new Error(`${name}: too long`);
    bytes.set(value, at);
    at += value.length;
    onBytes(value.length);
  }
  if (at !== size || await hex(bytes) !== sha) throw new Error(`${name}: damaged`);
  if (cache) await cache.put(url, new Response(bytes)).catch(() => {}); // no room: fine
  return bytes;
}
async function unzip(parts) {
  return new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

async function load(m) {
  const all = [...m.files.vad, ...m.files.model], total = all.reduce((n, f) => n + f[1], 0);
  let done = 0;
  const count = (n) => { done += n; postMessage({ type: "progress", done: done / total }); };
  const parts = [];
  for (const f of all) parts.push(await get(m.base, f, count));
  const wasm = await fetch(WebAssembly.validate(RELAXED) ? "tinyasr-relaxed.wasm" : "tinyasr.wasm");
  if (!wasm.ok) throw new Error(`wasm: ${wasm.status}`);
  const { instance } = await WebAssembly.instantiate(await wasm.arrayBuffer(), { env: { now: () => performance.now() / 1000 } });
  x = instance.exports;
  const v = put(await unzip(parts.splice(0, m.files.vad.length))), a = put(await unzip(parts));
  try { model = check((err, n) => x.tinyasr_load(a[0], a[1], v[0], v[1], err, n)); } finally { free(a); free(v); }
  lang = m.lang;
}

/** pcm: mono, 16 kHz, -1…1. */
function text(pcm) {
  const l = cstr(lang);
  let f;
  try { f = check((err, n) => x.tinyasr_file_new(model, l[0], BEAM, err, n)); } finally { free(l); }
  const out = [];
  const drain = () => { for (let r; (r = x.tinyasr_file_next(f));) for (const w of JSON.parse(str(r))) out.push(w.text.trim()); };
  try {
    for (let i = 0; i < pcm.length; i += 80000) {
      const part = pcm.subarray(i, i + 80000), p = x.tinyasr_alloc(part.length * 4);
      new Float32Array(x.memory.buffer, p, part.length).set(part);
      x.tinyasr_file_push(f, p, part.length);
      x.tinyasr_dealloc(p, part.length * 4);
      drain();
    }
    x.tinyasr_file_finish(f);
    drain();
  } finally { x.tinyasr_file_free(f); }
  return out.filter(Boolean).join(" ");
}

let queue = Promise.resolve(); // one message at a time
onmessage = ({ data: m }) => {
  queue = queue.then(async () => {
    try {
      if (m.type === "load") { await load(m); postMessage({ type: "ready" }); }
      else if (m.type === "text") postMessage({ type: "text", id: m.id, text: text(m.pcm) });
    } catch (e) { postMessage({ type: "error", stage: m.type, id: m.id, message: String((e && e.message) || e) }); }
  });
};
