# Pet's Care

Pet's Care is a veterinary booking app for one clinic. Pet owners can create an account, add pets, find a service, and book an available time. They can check a confirmation reference, view past and upcoming visits, reschedule or cancel an upcoming visit, and rebook a completed visit. Staff manage the service list, available times, and appointment status.

The frontend is static HTML, CSS, and JavaScript. The Express and MySQL API runs separately.

## Download both repositories

Open a new project directory in PowerShell and clone the repositories into sibling folders.

```powershell
git clone https://github.com/K74224/Petcare-backend.git backend
git clone https://github.com/K74224/Petcare-frontend.git frontend
```

Run the commands below from that project directory unless a step specifies a different folder.

## Set up the database once

Install Node.js 24 LTS, version 24.22.3 or later, and start MySQL. Create a database in MySQL Workbench or the MySQL terminal.

```sql
CREATE DATABASE kindred_vet CHARACTER SET utf8mb4;
```

From the project folder, open PowerShell and prepare the backend.

```powershell
cd backend
npm ci
Copy-Item .env.example .env
```

Edit `backend/.env` with your MySQL host, port, user, and password. Set `DB_NAME=kindred_vet`. For a local MySQL connection without TLS, set `DB_SERVER_PUBLIC_KEY_FILE` to the server's trusted `public_key.pem`. For MySQL over TLS, set `DB_CA_FILE` to the trusted CA file and use the hostname on the certificate.

Generate a random cookie signing secret. Run this in PowerShell.

```powershell
[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
```

Paste the 64 characters into `JWT_SECRET` in `backend/.env`. Keep this secret private. Changing it signs everyone out.

The first `npm start` creates any missing Pet's Care tables. Use a MySQL account that can create tables for the first start or run `npm run db:init` with that account. After setup, a runtime account with `SELECT`, `INSERT`, `UPDATE`, and `DELETE` can start the API.

To create the first staff account, set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in your local `backend/.env`, then run `npm run admin:create` from `backend/`. You can remove those three settings after the account is created. Keep your `.env` file private.

## Start the app

**Terminal 1** runs the API on [port 5000](http://127.0.0.1:5000/api/health). Run this from `backend/`.

```powershell
npm start
```

**Terminal 2** serves the static site on [port 5500](http://127.0.0.1:5500). With Python installed, run this command from the project folder.

```powershell
python -m http.server 5500 --bind 127.0.0.1 --directory frontend
```

Open [Pet's Care](http://127.0.0.1:5500). On a fresh database, sign in as staff and add a service and an available time. Then use an owner account to add a pet and book that time.

Use the same hostname for the web page and the API so the browser can send the login cookie. If you serve the site at a different address, set `FRONTEND_ORIGIN` in `backend/.env` to that address. The API port is set in `frontend/config.js`.

## Follow one booking request

1. **Browser.** The booking form sends the pet, service, and available time IDs with `fetch()` to `POST /api/appointments`.
2. **Express.** The middleware checks the token in the login cookie and the pet-owner role. The appointment controller checks the request and confirms the pet belongs to the owner.
3. **MySQL.** One `db.query()` statement saves the appointment only when the pet belongs to the owner and the time is still available.
4. **Browser.** The API returns the booking in `data`. The page displays the reference number and adds the visit to My appointments.

## Find the code

| File or folder | What to look for |
| --- | --- |
| `frontend/index.html`, `frontend/home.html`, `frontend/style.css` | Page layout and styling. |
| `frontend/config.js`, `frontend/script.js` | API address and browser actions. |
| `frontend/login.html`, `frontend/signup.html` | Account forms. Each has its own JavaScript file. |
| `backend/index.js`, `backend/server.js` | Configure Express and start the API on port 5000. |
| `backend/routes/`, `backend/controllers/` | Match the paths and handle each API request. |
| `backend/middlewares/authMiddlewares.js` | Check the login cookie and the user's role. |
| `backend/db.js` | Connect to MySQL and define the five tables. |

## Security in the project

- CORS lets the configured frontend send the authentication cookie. Owner and staff routes check the role on the server.
- The API stores bcrypt password hashes. Login returns a JWT in an `HttpOnly`, `SameSite=Lax` cookie. It expires after 30 minutes by default. Logout clears the cookie.
- A separate short-lived cookie remembers where to return after sign-in, such as a booking form.
- Login is rate-limited. The auth code logs login successes and failures with the IP address and time.
- Controllers check input and pass values through `db.query()` placeholders. Foreign keys connect each booking to its owner, pet, service and time.

## Try the API in Postman

Import the [Pet's Care Postman collection](postman/Pets%20Care.postman_collection.json) and use `http://127.0.0.1:5000` as the base URL. Log in as the right role before running owner or staff requests. Postman keeps the authentication cookie after login. Sign in again when it expires. Resource lists return `status`, `results`, and `data`. A successful resource creation or update returns a `message` and the record in `data`.
