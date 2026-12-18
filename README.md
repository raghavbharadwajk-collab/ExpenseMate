# ExpenseMate Final

A full-stack personal expense tracker using HTML, CSS, vanilla JavaScript, Node.js, Express and MySQL.

## Features
- Registration, login, logout and protected user sessions
- Password hashing with bcrypt
- User-specific transactions and budgets
- Add, edit and delete transactions
- Dashboard balance, income and expense totals
- Date/category/type filters and CSV export
- Monthly budgets with progress and warnings
- Expense category, income/expense and monthly charts
- Profile and password management
- MySQL schema initialized automatically at startup

## Requirements
- Node.js 20+
- MySQL 8+

## Local setup
1. Create a MySQL database, for example `expensemate`.
2. Copy `.env.example` to `.env`.
3. Enter your MySQL credentials and a private JWT secret in `.env`.
4. Run `npm install`.
5. Run `npm start`.
6. Open `http://localhost:3000`.

The app creates its own `users`, `transactions`, and `monthly_budgets` tables. It does not import or overwrite an older ExpenseMate database. Use a new empty database for this clean final version, or back up any existing database before attempting a migration.

## Railway deployment
1. Push this folder to a private GitHub repository. Do not commit `.env`.
2. Create a Railway project and add a MySQL service.
3. Add a Node.js service from the GitHub repository.
4. Set `NODE_ENV=production` and `JWT_SECRET` to a long random secret.
5. Map the MySQL service variables to `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME`, or use the matching Railway MySQL variable names supported by the app (`MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, `MYSQLDATABASE`).
6. Set the start command to `npm start`.
7. Generate a public domain in the application service's Networking settings.

The public domain will use HTTPS. Cloud hosting keeps the application independent of your personal computer, subject to the hosting provider's uptime, plan and usage limits.

## Security notes
- Keep `.env` private.
- Use a unique strong `JWT_SECRET`.
- Use a database dedicated to this deployment.
- This starter project is suitable for a college mini-project. Before production use with real financial data, add HTTPS-only security headers, rate limiting, backups, monitoring, and a formal privacy/security review.
