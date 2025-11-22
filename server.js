import express from "express";
import mysql from "mysql2";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import multer from "multer";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import fetch from "node-fetch"; // ✅ added for Hugging Face

// ✅ Load environment variables FIRST
dotenv.config();

// ✅ Initialize app before using it
const app = express();

// ✅ Get current directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ✅ Middleware setup
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use(express.static(__dirname)); // serve HTML files

// ✅ MySQL connection
const db = mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

db.connect((err) => {
  if (err) console.error("❌ DB Connection Error:", err);
  else console.log("✅ MySQL Connected Successfully");
});

// ✅ Multer setup (for professional document uploads)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"),
  filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname)),
});
const upload = multer({ storage });

// ✅ AI-based interior design route (Hugging Face version)
app.post("/api/generate-design", upload.single("image"), async (req, res) => {
  try {
    const style = req.body.style || "modern";
    const imagePath = req.file.path;

    const prompt = `Redesign this room in a ${style} interior design style with realistic lighting, furniture, and decor.`;

    // ✅ Send image to Hugging Face Stable Diffusion model
    const response = await fetch(
      "https://api-inference.huggingface.co/models/stabilityai/stable-diffusion-xl-base-1.0",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.HF_API_KEY}`,
          "Content-Type": "application/octet-stream",
        },
        body: fs.readFileSync(imagePath),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error("❌ Hugging Face API Error:", errText);
      return res.status(500).json({ error: "AI generation failed", details: errText });
    }

    const arrayBuffer = await response.arrayBuffer();
    const base64Image = Buffer.from(arrayBuffer).toString("base64");
    fs.unlinkSync(imagePath); // delete uploaded file after use

    res.json({ imageUrl: `data:image/png;base64,${base64Image}` });
  } catch (err) {
    console.error("AI Generation Error:", err);
    res.status(500).json({ error: "AI generation failed" });
  }
});

// ✅ Serve frontend pages
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "home.html")));
app.get("/register", (req, res) => res.sendFile(path.join(__dirname, "register.html")));
app.get("/login", (req, res) => res.sendFile(path.join(__dirname, "login.html")));

// ✅ User Registration
app.post("/api/register", async (req, res) => {
  const { name, email, password } = req.body;
  const hashed = await bcrypt.hash(password, 10);

  db.query("SELECT * FROM users WHERE email = ?", [email], (err, result) => {
    if (err) return res.status(500).json({ error: err });
    if (result.length > 0)
      return res.status(400).json({ message: "User already exists" });

    db.query(
      "INSERT INTO users (name, email, password) VALUES (?, ?, ?)",
      [name, email, hashed],
      (err) => {
        if (err) return res.status(500).json({ error: err });
        res.json({ message: "✅ User registered successfully" });
      }
    );
  });
});

// ✅ Professional Registration (with degree upload)
app.post("/api/professional-register", upload.single("degree"), async (req, res) => {
  const { name, email, password, specialization } = req.body;
  const hashed = await bcrypt.hash(password, 10);
  const degreePath = req.file ? req.file.path : null;

  db.query("SELECT * FROM professionals WHERE email = ?", [email], (err, result) => {
    if (err) return res.status(500).json({ error: err });
    if (result.length > 0)
      return res.status(400).json({ message: "Professional already registered" });

    db.query(
      "INSERT INTO professionals (name, email, password, specialization, degree_document) VALUES (?, ?, ?, ?, ?)",
      [name, email, hashed, specialization, degreePath],
      (err) => {
        if (err) return res.status(500).json({ error: err });
        res.json({
          message: "✅ Professional registered successfully (Pending verification)",
        });
      }
    );
  });
});

// ✅ Login (for both users/professionals)
app.post("/api/login", (req, res) => {
  const { email, password } = req.body;

  db.query("SELECT * FROM users WHERE email = ?", [email], async (err, result) => {
    if (err) return res.status(500).json({ error: err });

    if (result.length === 0) {
      db.query(
        "SELECT * FROM professionals WHERE email = ?",
        [email],
        async (err, proRes) => {
          if (err) return res.status(500).json({ error: err });
          if (proRes.length === 0)
            return res.status(404).json({ message: "No account found" });

          const match = await bcrypt.compare(password, proRes[0].password);
          if (!match)
            return res.status(401).json({ message: "Invalid credentials" });
          res.json({ message: "✅ Professional Login Successful", user: proRes[0] });
        }
      );
    } else {
      const match = await bcrypt.compare(password, result[0].password);
      if (!match)
        return res.status(401).json({ message: "Invalid credentials" });
      res.json({ message: "✅ User Login Successful", user: result[0] });
    }
  });
});

// ✅ Fetch verified professionals by specialization
app.get("/api/professionals", (req, res) => {
  const { specialization } = req.query;
  db.query(
    "SELECT name, email, specialization FROM professionals WHERE is_verified = TRUE AND specialization LIKE ?",
    [`%${specialization}%`],
    (err, result) => {
      if (err) return res.status(500).json({ error: err });
      res.json(result);
    }
  );
});

// ✅ Start Server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
