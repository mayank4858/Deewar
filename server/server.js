"use strict";
const express = require("express");
const compression = require("compression");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, "..");
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(ROOT, "data");
const UP_DIR = path.join(DATA_DIR, "uploads");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 8) {
  console.error(
    '\nSet ADMIN_PASSWORD (min 8 characters) before starting. Example:\n  ADMIN_PASSWORD="YourStrongPass" node server/server.js\n',
  );
  process.exit(1);
}
fs.mkdirSync(UP_DIR, { recursive: true });

/* ---------- tiny JSON database ---------- */
const DB_FILE = path.join(DATA_DIR, "db.json");
let db = { inquiries: [], catalogs: [], dealers: [], hidden: [] };
try {
  db = Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, "utf8")));
} catch (e) {}
let saving = false,
  again = false;
function save() {
  if (saving) {
    again = true;
    return;
  }
  saving = true;
  const tmp = DB_FILE + ".tmp";
  fs.writeFile(tmp, JSON.stringify(db), (err) => {
    if (!err)
      try {
        fs.renameSync(tmp, DB_FILE);
      } catch (e) {
        console.error(e);
      }
    saving = false;
    if (again) {
      again = false;
      save();
    }
  });
}
// daily backup copy (keeps last 14)
function backup() {
  try {
    const d = path.join(DATA_DIR, "backups");
    fs.mkdirSync(d, { recursive: true });
    fs.copyFileSync(DB_FILE, path.join(d, "db-" + new Date().toISOString().slice(0, 10) + ".json"));
    fs.readdirSync(d)
      .sort()
      .slice(0, -14)
      .forEach((f) => fs.unlinkSync(path.join(d, f)));
  } catch (e) {}
}
setInterval(backup, 6 * 3600 * 1000);
setTimeout(backup, 5000);

/* ---------- auth (signed cookie) ---------- */
let SECRET = process.env.SESSION_SECRET;
if (!SECRET) {
  const f = path.join(DATA_DIR, "secret.key");
  try {
    SECRET = fs.readFileSync(f, "utf8");
  } catch (e) {
    SECRET = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(f, SECRET, { mode: 0o600 });
  }
}
const sign = (v) => crypto.createHmac("sha256", SECRET).update(v).digest("hex");
const sha = (v) => crypto.createHash("sha256").update(String(v)).digest();
function makeToken() {
  const exp = String(Date.now() + 7 * 864e5);
  return exp + "." + sign(exp);
}
function okToken(t) {
  if (!t) return false;
  const [exp, sig] = t.split(".");
  if (!exp || !sig || +exp < Date.now()) return false;
  const a = Buffer.from(sig),
    b = Buffer.from(sign(exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function cookie(req, name) {
  const m = (req.headers.cookie || "")
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(name + "="));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : "";
}
const needAdmin = (req, res, next) =>
  okToken(cookie(req, "dw_admin")) ? next() : res.status(401).json({ error: "Not logged in" });

/* dealer passwords + sessions */
function hashPw(p) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(String(p), salt, 32).toString("hex");
}
function checkPw(p, h) {
  if (!h) return false;
  const [salt, hex] = h.split(":");
  const a = crypto.scryptSync(String(p), salt, 32),
    b = Buffer.from(hex, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function makeDealerToken(id) {
  const exp = String(Date.now() + 7 * 864e5),
    v = id + "." + exp;
  return v + "." + sign("d" + v);
}
function dealerFromReq(req) {
  const t = cookie(req, "dw_dealer").split(".");
  if (t.length !== 3 || +t[1] < Date.now()) return null;
  const v = t[0] + "." + t[1],
    a = Buffer.from(t[2]),
    b = Buffer.from(sign("d" + v));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return db.dealers.find((d) => d.id === t[0]) || null;
}
const needDealer = (req, res, next) => {
  const d = dealerFromReq(req);
  if (!d) return res.status(401).json({ error: "Not logged in" });
  req.dealer = d;
  next();
};

/* ---------- simple rate limiter ---------- */
const hits = new Map();
function limit(key, max, ms) {
  const now = Date.now();
  const a = (hits.get(key) || []).filter((t) => now - t < ms);
  if (a.length >= max) {
    hits.set(key, a);
    return false;
  }
  a.push(now);
  hits.set(key, a);
  return true;
}
setInterval(() => {
  const n = Date.now();
  for (const [k, v] of hits) if (!v.some((t) => n - t < 36e5)) hits.delete(k);
}, 36e5);

/* ---------- app ---------- */
const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(compression());
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});
app.use(express.json({ limit: "100kb" }));

const clean = (v, n) =>
  String(v == null ? "" : v)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, n);
const uid = () => crypto.randomBytes(6).toString("hex");

/* public: data the website needs */
app.get("/api/site.js", (req, res) => {
  const out = {
    hidden: db.hidden,
    catalogs: db.catalogs
      .map((c) => ({
        id: c.id,
        name: c.name,
        fam: c.fam,
        items: c.items.map((i) => ({ c: i.code, g: "url(" + i.url + ") center/cover", k: i.k })),
      }))
      .filter((c) => c.items.length),
    dealers: db.dealers.map((d) => ({ n: d.n, ph: d.ph, c: "India", s: d.s, ci: d.ci })),
  };
  res
    .type("application/javascript")
    .set("Cache-Control", "no-store")
    .send("window.DW=" + JSON.stringify(out).replace(/</g, "\\u003c") + ";");
});

/* public: receive customer enquiries */
const TYPES = ["Quote", "Dealer", "Distributor", "Enquiry"];
app.post("/api/inquiries", (req, res) => {
  if (!limit("inq:" + req.ip, 20, 36e5))
    return res.status(429).json({ error: "Too many requests" });
  const b = req.body || {};
  const name = clean(b.name, 100),
    phone = clean(b.phone, 20);
  if (!name || !/^[0-9+\-() ]{6,20}$/.test(phone))
    return res.status(400).json({ error: "Name and a valid phone are required" });
  const cid = clean(b.id, 30);
  if (cid && db.inquiries.some((i) => i.cid === cid && i.phone === phone))
    return res.json({ ok: true, dup: true });
  const rec = {
    id: uid(),
    cid,
    createdAt: new Date().toISOString(),
    type: TYPES.includes(b.type) ? b.type : "Enquiry",
    name,
    phone,
    item: clean(b.item, 1000),
    place: clean(b.place, 200),
    dealer: clean(b.dealer, 120),
    status: "New",
    note: "",
  };
  db.inquiries.unshift(rec);
  save();
  res.json({ ok: true });
});

/* admin: login */
app.post("/api/admin/login", (req, res) => {
  if (!limit("login:" + req.ip, 10, 15 * 60e3))
    return res.status(429).json({ error: "Too many attempts. Try later." });
  const ok = crypto.timingSafeEqual(sha(req.body && req.body.password), sha(ADMIN_PASSWORD));
  if (!ok) return res.status(401).json({ error: "Wrong password" });
  res.setHeader(
    "Set-Cookie",
    "dw_admin=" +
      makeToken() +
      "; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800" +
      (req.secure ? "; Secure" : ""),
  );
  res.json({ ok: true });
});
app.post("/api/admin/logout", (req, res) => {
  res.setHeader("Set-Cookie", "dw_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
  res.json({ ok: true });
});
app.get("/api/admin/me", needAdmin, (req, res) => res.json({ ok: true }));

/* admin: enquiries */
const STATUS = ["New", "Called", "Quoted", "Closed"];
app.get("/api/admin/inquiries", needAdmin, (req, res) => res.json(db.inquiries));
app.patch("/api/admin/inquiries/:id", needAdmin, (req, res) => {
  const r = db.inquiries.find((i) => i.id === req.params.id);
  if (!r) return res.sendStatus(404);
  if (STATUS.includes(req.body.status)) r.status = req.body.status;
  if (typeof req.body.note === "string") r.note = clean(req.body.note, 500);
  save();
  res.json(r);
});
app.delete("/api/admin/inquiries/:id", needAdmin, (req, res) => {
  db.inquiries = db.inquiries.filter((i) => i.id !== req.params.id);
  save();
  res.json({ ok: true });
});
app.get("/api/admin/inquiries.csv", needAdmin, (req, res) => {
  const cell = (v) => {
    v = String(v == null ? "" : v);
    if (/^[=+\-@]/.test(v)) v = "'" + v;
    return '"' + v.replace(/"/g, '""') + '"';
  };
  const rows = [
    ["Date", "Type", "Name", "Phone", "Item", "Place", "Dealer", "Status", "Note"],
  ].concat(
    db.inquiries.map((i) => [
      i.createdAt.replace("T", " ").slice(0, 16),
      i.type,
      i.name,
      i.phone,
      i.item,
      i.place,
      i.dealer,
      i.status,
      i.note,
    ]),
  );
  res
    .set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="deewar-enquiries.csv"',
    })
    .send("\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n"));
});

/* admin: catalogues */
const MAGIC = [
  [/^\xff\xd8\xff/, ".jpg"],
  [/^\x89PNG/, ".png"],
  [/^RIFF[\s\S]{4}WEBP/, ".webp"],
];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 40 },
});
const catOf = (id) => db.catalogs.find((c) => c.id === id);
const rmFile = (url) => {
  try {
    fs.unlinkSync(path.join(UP_DIR, path.basename(url)));
  } catch (e) {}
};

app.get("/api/admin/catalogs", needAdmin, (req, res) =>
  res.json({
    catalogs: db.catalogs,
    hidden: db.hidden,
    builtin: JSON.parse(fs.readFileSync(path.join(__dirname, "builtin.json"), "utf8")),
  }),
);
app.post("/api/admin/catalogs", needAdmin, (req, res) => {
  const name = clean(req.body.name, 80),
    fam = clean(req.body.fam, 60) || "New Arrivals";
  if (!name) return res.status(400).json({ error: "Name required" });
  const c = { id: "x" + uid(), name, fam, items: [] };
  db.catalogs.push(c);
  save();
  res.json(c);
});
app.patch("/api/admin/catalogs/:id", needAdmin, (req, res) => {
  const c = catOf(req.params.id);
  if (!c) return res.sendStatus(404);
  if (req.body.name) c.name = clean(req.body.name, 80);
  if (req.body.fam) c.fam = clean(req.body.fam, 60);
  save();
  res.json(c);
});
app.delete("/api/admin/catalogs/:id", needAdmin, (req, res) => {
  const c = catOf(req.params.id);
  if (!c) return res.sendStatus(404);
  c.items.forEach((i) => rmFile(i.url));
  db.catalogs = db.catalogs.filter((x) => x !== c);
  save();
  res.json({ ok: true });
});
app.post("/api/admin/catalogs/:id/designs", needAdmin, upload.array("images", 40), (req, res) => {
  const c = catOf(req.params.id);
  if (!c) return res.sendStatus(404);
  const k = /^#[0-9a-fA-F]{6}$/.test(req.body.color || "") ? req.body.color : "#a0522d";
  const prefix = clean(req.body.prefix, 20);
  let added = 0,
    skipped = [];
  for (const f of req.files || []) {
    const head = f.buffer.slice(0, 16).toString("latin1");
    const m = MAGIC.find((x) => x[0].test(head));
    if (!m) {
      skipped.push(f.originalname);
      continue;
    }
    const fn = crypto.randomBytes(10).toString("hex") + m[1];
    fs.writeFileSync(path.join(UP_DIR, fn), f.buffer);
    const base =
      clean(path.basename(f.originalname, path.extname(f.originalname)), 40) ||
      "Design " + (c.items.length + 1);
    c.items.push({
      id: uid(),
      code: (prefix ? prefix + " " : "") + base,
      url: "/uploads/" + fn,
      k,
    });
    added++;
  }
  save();
  res.json({ added, skipped });
});
app.patch("/api/admin/catalogs/:id/designs/:did", needAdmin, (req, res) => {
  const c = catOf(req.params.id),
    i = c && c.items.find((x) => x.id === req.params.did);
  if (!i) return res.sendStatus(404);
  if (req.body.code) i.code = clean(req.body.code, 40);
  save();
  res.json(i);
});
app.delete("/api/admin/catalogs/:id/designs/:did", needAdmin, (req, res) => {
  const c = catOf(req.params.id),
    i = c && c.items.find((x) => x.id === req.params.did);
  if (!i) return res.sendStatus(404);
  rmFile(i.url);
  c.items = c.items.filter((x) => x !== i);
  save();
  res.json({ ok: true });
});
app.post("/api/admin/hidden", needAdmin, (req, res) => {
  const id = clean(req.body.id, 20),
    core = JSON.parse(fs.readFileSync(path.join(__dirname, "builtin.json"), "utf8")).find(
      (b) => b.id === id,
    );
  if (!core || core.core) return res.status(400).json({ error: "Cannot hide this one" });
  db.hidden = db.hidden.filter((h) => h !== id);
  if (req.body.hidden) db.hidden.push(id);
  save();
  res.json(db.hidden);
});

/* dealer: login + own enquiries */
app.post("/api/dealer/login", (req, res) => {
  if (!limit("dlogin:" + req.ip, 10, 15 * 60e3))
    return res.status(429).json({ error: "Too many attempts. Try later." });
  const u = clean(req.body.u, 40).toLowerCase(),
    d = db.dealers.find((x) => x.u && x.u === u);
  if (!d || !checkPw(req.body.p, d.pw))
    return res.status(401).json({ error: "Wrong username or password" });
  res.setHeader(
    "Set-Cookie",
    "dw_dealer=" +
      makeDealerToken(d.id) +
      "; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800" +
      (req.secure ? "; Secure" : ""),
  );
  res.json({ ok: true, name: d.n });
});
app.post("/api/dealer/logout", (req, res) => {
  res.setHeader("Set-Cookie", "dw_dealer=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
  res.json({ ok: true });
});
app.get("/api/dealer/me", needDealer, (req, res) => res.json({ ok: true, name: req.dealer.n }));
const mine = (d) =>
  db.inquiries.filter((i) => (i.dealer || "").toLowerCase() === d.n.toLowerCase());
app.get("/api/dealer/inquiries", needDealer, (req, res) => res.json(mine(req.dealer)));
app.patch("/api/dealer/inquiries/:id", needDealer, (req, res) => {
  const r = mine(req.dealer).find((i) => i.id === req.params.id);
  if (!r) return res.sendStatus(404);
  if (STATUS.includes(req.body.status)) r.status = req.body.status;
  if (typeof req.body.note === "string") r.note = clean(req.body.note, 500);
  save();
  res.json(r);
});

/* admin: dealers */
app.get("/api/admin/dealers", needAdmin, (req, res) =>
  res.json(db.dealers.map((d) => ({ id: d.id, n: d.n, ph: d.ph, s: d.s, ci: d.ci, u: d.u || "" }))),
);
app.post("/api/admin/dealers", needAdmin, (req, res) => {
  const d = {
    id: uid(),
    n: clean(req.body.n, 100),
    ph: clean(req.body.ph, 20),
    s: clean(req.body.s, 60),
    ci: clean(req.body.ci, 60),
  };
  if (!d.n || !d.s || !d.ci)
    return res.status(400).json({ error: "Name, state and city required" });
  const u = clean(req.body.u, 40).toLowerCase(),
    p = String(req.body.p || "");
  if (u || p) {
    if (!/^[a-z0-9._-]{3,40}$/.test(u) || p.length < 6)
      return res
        .status(400)
        .json({ error: "Username (3+ letters/numbers) and password (6+ chars) required" });
    if (db.dealers.some((x) => x.u === u))
      return res.status(400).json({ error: "Username already taken" });
    d.u = u;
    d.pw = hashPw(p);
  }
  db.dealers.push(d);
  save();
  res.json(d);
});
app.patch("/api/admin/dealers/:id/login", needAdmin, (req, res) => {
  const d = db.dealers.find((x) => x.id === req.params.id);
  if (!d) return res.sendStatus(404);
  const u = clean(req.body.u, 40).toLowerCase(),
    p = String(req.body.p || "");
  if (!/^[a-z0-9._-]{3,40}$/.test(u) || p.length < 6)
    return res
      .status(400)
      .json({ error: "Username (3+ letters/numbers) and password (6+ chars) required" });
  if (db.dealers.some((x) => x.u === u && x !== d))
    return res.status(400).json({ error: "Username already taken" });
  d.u = u;
  d.pw = hashPw(p);
  save();
  res.json({ ok: true });
});
app.delete("/api/admin/dealers/:id", needAdmin, (req, res) => {
  db.dealers = db.dealers.filter((d) => d.id !== req.params.id);
  save();
  res.json({ ok: true });
});

/* static */
app.use(
  "/uploads",
  express.static(UP_DIR, { maxAge: "30d", immutable: true, index: false, dotfiles: "deny" }),
);
// Admin page assets (CSS and JS are public files; all data calls still need the admin login)
app.get("/admin/admin.css", (req, res) => res.sendFile(path.join(ROOT, "admin", "admin.css")));
app.get("/admin/admin.js", (req, res) => res.sendFile(path.join(ROOT, "admin", "admin.js")));
app.get(["/admin", "/admin/"], (req, res) => {
  res
    .set("X-Frame-Options", "DENY")
    .set("Cache-Control", "no-store")
    .sendFile(path.join(ROOT, "admin", "admin.html"));
});
app.use(express.static(path.join(ROOT, "public"), { maxAge: "5m", dotfiles: "deny" }));
app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 500).json({
    error: err.code === "LIMIT_FILE_SIZE" ? "Image too large (max 8 MB)" : "Server error",
  });
});

app.listen(PORT, () =>
  console.log("Deewar site running on http://localhost:" + PORT + "  |  admin: /admin"),
);
