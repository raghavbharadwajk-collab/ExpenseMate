require("dotenv").config();

const express = require("express");
const path = require("path");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
    console.error("Set JWT_SECRET to a random secret of at least 32 characters.");
    process.exit(1);
}

const dbConfig = {
    host: process.env.DB_HOST || process.env.MYSQLHOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || process.env.MYSQLPORT || 3306),
    user: process.env.DB_USER || process.env.MYSQLUSER,
    password: process.env.DB_PASSWORD || process.env.MYSQLPASSWORD,
    database: process.env.DB_NAME || process.env.MYSQLDATABASE,

    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    dateStrings: true,

    ssl: {
        minVersion: "TLSv1.2"
    }
};

if (!dbConfig.user || !dbConfig.database) {
    console.error("Database configuration is incomplete. Check DB_* or Railway MYSQL* variables.");
    process.exit(1);
}

const db = mysql.createPool(dbConfig);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000
};

function makeToken(user) {
    return jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: "7d" });
}

function authRequired(req, res, next) {
    const token = req.cookies.expensemate_token;
    if (!token) return res.status(401).json({ message: "Please log in." });
    try {
        req.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch {
        res.clearCookie("expensemate_token", { ...cookieOptions, maxAge: undefined });
        return res.status(401).json({ message: "Session expired. Please log in again." });
    }
}

const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function initializeDatabase() {
    await db.query(`
        CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            email VARCHAR(190) NOT NULL UNIQUE,
            password VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);

    await db.query(`
        CREATE TABLE IF NOT EXISTS transactions (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            type ENUM('income','expense') NOT NULL,
            description VARCHAR(255) NOT NULL,
            amount DECIMAL(12,2) NOT NULL,
            category VARCHAR(100) NOT NULL,
            date DATE NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_transactions_user_date (user_id, date),
            CONSTRAINT fk_transactions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);

    await db.query(`
        CREATE TABLE IF NOT EXISTS monthly_budgets (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            budget_month CHAR(7) NOT NULL,
            limit_amount DECIMAL(12,2) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_user_budget_month (user_id, budget_month),
            CONSTRAINT fk_budgets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);
}

app.get("/api/health", (req, res) => res.json({ ok: true, service: "ExpenseMate" }));

app.post("/api/auth/register", asyncRoute(async (req, res) => {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (name.length < 2 || name.length > 100) return res.status(400).json({ message: "Name must be between 2 and 100 characters." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: "Enter a valid email address." });
    if (password.length < 8) return res.status(400).json({ message: "Password must contain at least 8 characters." });

    const [existing] = await db.query("SELECT id FROM users WHERE email = ?", [email]);
    if (existing.length) return res.status(409).json({ message: "An account with this email already exists." });

    const hash = await bcrypt.hash(password, 12);
    const [result] = await db.query("INSERT INTO users (name, email, password) VALUES (?, ?, ?)", [name, email, hash]);
    const user = { id: result.insertId, name, email };
    res.cookie("expensemate_token", makeToken(user), cookieOptions);
    res.status(201).json({ message: "Account created successfully.", user });
}));

app.post("/api/auth/login", asyncRoute(async (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const [rows] = await db.query("SELECT id, name, email, password FROM users WHERE email = ?", [email]);
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password))) {
        return res.status(401).json({ message: "Incorrect email or password." });
    }
    const user = { id: rows[0].id, name: rows[0].name, email: rows[0].email };
    res.cookie("expensemate_token", makeToken(user), cookieOptions);
    res.json({ message: "Login successful.", user });
}));

app.get("/api/auth/me", authRequired, asyncRoute(async (req, res) => {
    const [rows] = await db.query("SELECT id, name, email FROM users WHERE id = ?", [req.user.id]);
    if (!rows.length) return res.status(401).json({ message: "Account not found." });
    res.json({ user: rows[0] });
}));

app.post("/api/auth/logout", (req, res) => {
    res.clearCookie("expensemate_token", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/"
    });
    res.json({ message: "Logged out." });
});

app.get("/api/profile", authRequired, asyncRoute(async (req, res) => {
    const [rows] = await db.query("SELECT id, name, email, created_at FROM users WHERE id = ?", [req.user.id]);
    if (!rows.length) return res.status(404).json({ message: "Profile not found." });
    res.json({ user: rows[0] });
}));

app.put("/api/profile", authRequired, asyncRoute(async (req, res) => {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    if (name.length < 2 || name.length > 100) return res.status(400).json({ message: "Name must be between 2 and 100 characters." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: "Enter a valid email address." });
    try {
        await db.query("UPDATE users SET name = ?, email = ? WHERE id = ?", [name, email, req.user.id]);
    } catch (err) {
        if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "That email is already registered." });
        throw err;
    }
    res.json({ message: "Profile updated successfully.", user: { name, email } });
}));

app.put("/api/profile/password", authRequired, asyncRoute(async (req, res) => {
    const currentPassword = String(req.body.currentPassword || "");
    const newPassword = String(req.body.newPassword || "");
    if (newPassword.length < 8) return res.status(400).json({ message: "New password must contain at least 8 characters." });
    const [rows] = await db.query("SELECT password FROM users WHERE id = ?", [req.user.id]);
    if (!rows.length || !(await bcrypt.compare(currentPassword, rows[0].password))) {
        return res.status(400).json({ message: "Current password is incorrect." });
    }
    const hash = await bcrypt.hash(newPassword, 12);
    await db.query("UPDATE users SET password = ? WHERE id = ?", [hash, req.user.id]);
    res.json({ message: "Password changed successfully." });
}));

app.get("/api/transactions", authRequired, asyncRoute(async (req, res) => {
    const [rows] = await db.query(
        "SELECT id, type, description, amount, category, DATE_FORMAT(date, '%Y-%m-%d') AS date FROM transactions WHERE user_id = ? ORDER BY date DESC, id DESC",
        [req.user.id]
    );
    res.json({ transactions: rows });
}));

app.post("/api/transactions", authRequired, asyncRoute(async (req, res) => {
    const { type, description, amount, category, date } = req.body;
    const cleanDescription = String(description || "").trim();
    const cleanCategory = String(category || "").trim();
    const numericAmount = Number(amount);
    if (!["income", "expense"].includes(type)) return res.status(400).json({ message: "Choose income or expense." });
    if (!cleanDescription || cleanDescription.length > 255) return res.status(400).json({ message: "Enter a description (maximum 255 characters)." });
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return res.status(400).json({ message: "Amount must be greater than zero." });
    if (!cleanCategory || cleanCategory.length > 100) return res.status(400).json({ message: "Choose a category." });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) || Number.isNaN(Date.parse(date))) return res.status(400).json({ message: "Choose a valid date." });
    const [result] = await db.query(
        "INSERT INTO transactions (user_id, type, description, amount, category, date) VALUES (?, ?, ?, ?, ?, ?)",
        [req.user.id, type, cleanDescription, numericAmount.toFixed(2), cleanCategory, date]
    );
    res.status(201).json({ message: "Transaction added.", id: result.insertId });
}));

app.put("/api/transactions/:id", authRequired, asyncRoute(async (req, res) => {
    const { type, description, amount, category, date } = req.body;
    const id = Number(req.params.id);
    const numericAmount = Number(amount);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "Invalid transaction." });
    if (!["income", "expense"].includes(type) || !String(description || "").trim() ||
        !Number.isFinite(numericAmount) || numericAmount <= 0 || !String(category || "").trim() ||
        !/^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) || Number.isNaN(Date.parse(date))) {
        return res.status(400).json({ message: "Please enter valid transaction details." });
    }
    const [result] = await db.query(
        "UPDATE transactions SET type=?, description=?, amount=?, category=?, date=? WHERE id=? AND user_id=?",
        [type, String(description).trim(), numericAmount.toFixed(2), String(category).trim(), date, id, req.user.id]
    );
    if (!result.affectedRows) return res.status(404).json({ message: "Transaction not found." });
    res.json({ message: "Transaction updated." });
}));

app.delete("/api/transactions/:id", authRequired, asyncRoute(async (req, res) => {
    const [result] = await db.query("DELETE FROM transactions WHERE id=? AND user_id=?", [Number(req.params.id), req.user.id]);
    if (!result.affectedRows) return res.status(404).json({ message: "Transaction not found." });
    res.json({ message: "Transaction deleted." });
}));

app.get("/api/budgets/:month", authRequired, asyncRoute(async (req, res) => {
    if (!/^\d{4}-\d{2}$/.test(req.params.month)) return res.status(400).json({ message: "Invalid month." });
    const [rows] = await db.query("SELECT limit_amount FROM monthly_budgets WHERE user_id=? AND budget_month=?", [req.user.id, req.params.month]);
    res.json({ limit: rows.length ? Number(rows[0].limit_amount) : 0 });
}));

app.put("/api/budgets/:month", authRequired, asyncRoute(async (req, res) => {
    const month = req.params.month;
    const limit = Number(req.body.limit);
    if (!/^\d{4}-\d{2}$/.test(month) || !Number.isFinite(limit) || limit <= 0) {
        return res.status(400).json({ message: "Enter a valid month and budget greater than zero." });
    }
    await db.query(
        "INSERT INTO monthly_budgets (user_id, budget_month, limit_amount) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE limit_amount=VALUES(limit_amount)",
        [req.user.id, month, limit.toFixed(2)]
    );
    res.json({ message: "Monthly budget saved." });
}));

app.get("*", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ message: "Something went wrong. Please try again." });
});

initializeDatabase()
    .then(() => {
        app.listen(PORT, "0.0.0.0", () => console.log(`ExpenseMate running on port ${PORT}`));
    })
    .catch(err => {
        console.error("Database initialization failed:", err.message);
        process.exit(1);
    });
