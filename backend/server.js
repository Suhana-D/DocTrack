import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import db from "./db.js";
import { auth } from "./middleware.js";

dotenv.config();
const app = express();
app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));

const SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const sign = (user) => jwt.sign({ id: user.id, name: user.name, email: user.email }, SECRET, { expiresIn: "2d" });
const ownedDoc = (id, userId) => db.prepare("SELECT * FROM documents WHERE id=? AND user_id=?").get(id, userId);

app.get("/api/health", (_req, res) => res.json({ ok: true, app: "DocTrack API" }));

app.post("/api/auth/register", (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password || password.length < 6)
    return res.status(400).json({ error: "Enter your name, email and a password of at least 6 characters." });
  try {
    const hash = bcrypt.hashSync(password, 10);
    const result = db.prepare("INSERT INTO users(name,email,password_hash) VALUES(?,?,?)")
      .run(name.trim(), email.trim().toLowerCase(), hash);
    const user = { id: Number(result.lastInsertRowid), name: name.trim(), email: email.trim().toLowerCase() };
    res.status(201).json({ token: sign(user), user });
  } catch (e) {
    if (String(e).includes("UNIQUE")) return res.status(409).json({ error: "That email is already registered." });
    res.status(500).json({ error: "Could not create account." });
  }
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare("SELECT * FROM users WHERE email=?").get((email || "").trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password || "", user.password_hash))
    return res.status(401).json({ error: "Incorrect email or password." });
  const safe = { id: user.id, name: user.name, email: user.email };
  res.json({ token: sign(safe), user: safe });
});

app.get("/api/me", auth, (req, res) => res.json({ user: req.user }));

app.get("/api/folders", auth, (req, res) => {
  res.json(db.prepare("SELECT * FROM folders WHERE user_id=? ORDER BY name").all(req.user.id));
});
app.post("/api/folders", auth, (req, res) => {
  const name = (req.body.name || "").trim();
  if (!name) return res.status(400).json({ error: "Folder name is required." });
  const result = db.prepare("INSERT INTO folders(user_id,name) VALUES(?,?)").run(req.user.id, name);
  res.status(201).json(db.prepare("SELECT * FROM folders WHERE id=?").get(Number(result.lastInsertRowid)));
});
app.delete("/api/folders/:id", auth, (req, res) => {
  const result = db.prepare("DELETE FROM folders WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ error: "Folder not found." });
  res.json({ ok: true });
});

app.get("/api/documents", auth, (req, res) => {
  const q = (req.query.q || "").trim();
  const rows = q
    ? db.prepare(`SELECT d.*, f.name AS folder_name FROM documents d LEFT JOIN folders f ON f.id=d.folder_id
                  WHERE d.user_id=? AND (d.title LIKE ? OR d.content LIKE ?) ORDER BY d.updated_at DESC`)
        .all(req.user.id, `%${q}%`, `%${q}%`)
    : db.prepare(`SELECT d.*, f.name AS folder_name FROM documents d LEFT JOIN folders f ON f.id=d.folder_id
                  WHERE d.user_id=? ORDER BY d.updated_at DESC`).all(req.user.id);
  res.json(rows);
});

app.post("/api/documents", auth, (req, res) => {
  const title = (req.body.title || "Untitled document").trim();
  const content = req.body.content || "";
  const folderId = req.body.folder_id || null;
  if (folderId && !db.prepare("SELECT id FROM folders WHERE id=? AND user_id=?").get(folderId, req.user.id))
    return res.status(400).json({ error: "Invalid folder." });
  const result = db.prepare("INSERT INTO documents(user_id,folder_id,title,content) VALUES(?,?,?,?)")
    .run(req.user.id, folderId, title, content);
  const id = Number(result.lastInsertRowid);
  db.prepare("INSERT INTO versions(document_id,version_number,title,content,created_by) VALUES(?,?,?,?,?)")
    .run(id, 1, title, content, req.user.id);
  res.status(201).json(ownedDoc(id, req.user.id));
});

app.get("/api/documents/:id", auth, (req, res) => {
  const doc = ownedDoc(req.params.id, req.user.id);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  res.json(doc);
});

app.put("/api/documents/:id", auth, (req, res) => {
  const doc = ownedDoc(req.params.id, req.user.id);

  if (!doc) {
    return res.status(404).json({ error: "Document not found." });
  }

  const title = req.body.title !== undefined
    ? (req.body.title || "Untitled document").trim()
    : doc.title;

  const content = req.body.content !== undefined
    ? req.body.content
    : doc.content;

  const folderId = req.body.folder_id !== undefined
    ? (req.body.folder_id || null)
    : doc.folder_id;

  if (
    folderId &&
    !db.prepare("SELECT id FROM folders WHERE id=? AND user_id=?")
      .get(folderId, req.user.id)
  ) {
    return res.status(400).json({ error: "Invalid folder." });
  }

  // Check whether document content or title changed
  const contentChanged =
    title !== doc.title ||
    content !== doc.content;

  // Check whether folder changed
  const folderChanged =
    String(folderId ?? "") !== String(doc.folder_id ?? "");

  // No changes: do not create a version
  if (!contentChanged && !folderChanged) {
    return res.json(doc);
  }

  const tx = db.transaction(() => {

    // Update document
    db.prepare(`
      UPDATE documents
      SET title=?, content=?, folder_id=?, updated_at=CURRENT_TIMESTAMP
      WHERE id=?
    `).run(title, content, folderId, doc.id);

    // Create a version only if title or content changed
    if (contentChanged) {
      const next = db.prepare(`
        SELECT COALESCE(MAX(version_number),0)+1 AS n
        FROM versions
        WHERE document_id=?
      `).get(doc.id).n;

      db.prepare(`
        INSERT INTO versions
        (document_id, version_number, title, content, created_by)
        VALUES (?, ?, ?, ?, ?)
      `).run(doc.id, next, title, content, req.user.id);
    }
  });

  tx();

  res.json(ownedDoc(doc.id, req.user.id));
});

app.delete("/api/documents/:id", auth, (req, res) => {
  const result = db.prepare("DELETE FROM documents WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ error: "Document not found." });
  res.json({ ok: true });
});

app.get("/api/documents/:id/versions", auth, (req, res) => {
  const doc = ownedDoc(req.params.id, req.user.id);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  res.json(db.prepare("SELECT id,document_id,version_number,title,content,created_at,created_by FROM versions WHERE document_id=? ORDER BY version_number DESC").all(doc.id));
});

app.post("/api/documents/:id/restore/:versionId", auth, (req, res) => {
  const doc = ownedDoc(req.params.id, req.user.id);
  if (!doc) return res.status(404).json({ error: "Document not found." });
  const version = db.prepare("SELECT * FROM versions WHERE id=? AND document_id=?").get(req.params.versionId, doc.id);
  if (!version) return res.status(404).json({ error: "Version not found." });
  const next = db.prepare("SELECT COALESCE(MAX(version_number),0)+1 AS n FROM versions WHERE document_id=?").get(doc.id).n;
  const tx = db.transaction(() => {
    db.prepare("UPDATE documents SET title=?,content=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .run(version.title, version.content, doc.id);
    db.prepare("INSERT INTO versions(document_id,version_number,title,content,created_by) VALUES(?,?,?,?,?)")
      .run(doc.id, next, version.title, version.content, req.user.id);
  });
  tx();
  res.json(ownedDoc(doc.id, req.user.id));
});

const port = process.env.PORT || 5000;
app.listen(port, "0.0.0.0", () => console.log(`DocTrack API running on port ${port}`));
