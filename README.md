# Work Tracker

Task allocation, attendance, leave, chat and file sharing, with separate HR and CEO dashboards.
No packages to install. Only Node.js 18 or newer is needed (https://nodejs.org).

## Run in VS Code
Open this folder in VS Code, then press **F5** (pick *Work Tracker* or *Work Tracker (demo users)*), or run `npm start` in the terminal. Then open http://localhost:3000.

## Run
1. Put `server.js`, `index.html` and `package.json` in one folder.
2. Open a terminal in that folder and run:

       node server.js

3. Open http://localhost:3000 in your browser.

First login: **admin / admin123** (you will be asked to change it).

Users created automatically on first run (everyone is asked to change the default password):

| Person | Username | Password |
|---|---|---|
| Sri Harsha (Admin) | admin | admin123 |
| Babu (Manager) | babu | manager123 |
| Jeyaram (Program Manager) | jeyaram | lead123 |
| Abishek V (Team Lead) | abishek | lead123 |
| CEO | ceo | ceo123 |
| HR | hr | hr123 |
| Team members: abinesh, madhan, silambarasan, deepika, dhivya, divya, gunaseelan, pooja, rajashree, santheesh, pavithra | same as name | emp123 |
| Bhargavi (Team Lead) | bhargavi | lead123 |
| Selvakumar (Team Lead) | selvakumar | lead123 |
| Pradeepa, Pooja V (Bhargavi's team) | pradeepa, poojav | emp123 |
| Visnupriya (Selvakumar's team) | visnupriya | emp123 |

Reporting line: Admin → Babu → Jeyaram → team leads (Abishek, Bhargavi, Selvakumar) → their team members. CEO and HR report to Admin.
Everyone sees a reminder to change their default password; do it in *My Profile → Update profile* (current password + new password, at least 6 characters).
Bhargavi, Pradeepa, Pooja V, Selvakumar and Visnupriya are also added to an existing `data` folder the next time the server starts (only if that username is not there yet).
To start again from scratch, stop the server and delete the `data` folder.

To try it with sample users: `node server.js --demo`
(manager / manager123, program / program123, lead / lead123, emp / emp123, hr / hr123, ceo / ceo123)

## Add the HR and CEO logins
Sign in as admin → Team Members → Add employee → choose the role **HR** or **CEO**, set a username and password.
Everyone signs in on the same page; the role decides which menu and dashboard they get.

## Settings (optional environment variables)
- `PORT` (default 3000), `HOST` (default 0.0.0.0)
- `MEET_URL` video-room address for calls and meetings (default https://meet.jit.si/)
- `DATA_DIR` where `db.json` is saved (default `./data`) — back this folder up
- `COOKIE_SECURE=1` when the site is served over HTTPS

## Notes
- Passwords are stored hashed on the server and never sent to the browser.
- Uploaded files are kept inside `db.json`. Limit is 2 MB per file (photos are shrunk automatically).
  For many large files, move uploads to disk or cloud storage.
- To use from other computers, share `http://<this-computer-ip>:3000`, or put it behind HTTPS (nginx, Caddy) for internet use.

## Holidays & Compensatory Off
- **Holidays** page (all roles): Year view (12 coloured mini calendars with holiday names, any year, Print button; HR can copy fixed-date holidays to a new year), Month view and List. Holidays are red, restricted holidays amber, and the leave of the selected person is coloured by type. Only HR can add, edit or remove holidays and restricted holidays.
- **Compensatory Off** is a leave type. Employees claim it under *Leave > Leave Balance* (worked on a holiday/Sunday), a manager/Admin/HR approves it (never your own claim), then it can be taken as leave within 90 days. Approvers can also grant it directly under *Leave > Approvals*.

## Projects & tasks: assigning, editing, hold, filters
- **Assign by team.** *+ New Task* shows everyone in your scope grouped by team (department). Click a team chip (e.g. **Development**) to select the whole team, tick **Team members only** to leave out leads, tick a few people, or pick one person. Each person gets their own copy and a notification. When you assign, a **"Task assigned successfully"** pop-up says who got it (e.g. *everyone in your team (11 people)*, *2 of 11 in Development*).
- **Edit projects.** Every project card has a ✎ button: name, description, **deadline** and an optional project team (a shortcut when assigning tasks). Renaming a project moves its tasks with it. A project can be deleted once it has no tasks. Cards show the deadline, who set the project up, and turn red when overdue.
- **Edit tasks.** In *Projects & Tasks* use **✎ Edit** (or open the task): title, person, project, priority, **deadline**, hours, instructions. Changing the deadline or details notifies the assignee.
- **Reassign.** Choose another person (with an optional reason). The *previous* employee is notified "X reassigned your task … to Y", the new person is notified of the new task, and the task restarts as *Assigned*. You can only assign inside your own team (enforced on the server).
- **On hold.** An employee can press **⏸ Hold** on an accepted / in-progress task (a reason is required) and **▶ Resume** later. The assigner is notified; held work does not count toward workload and does not trigger due-date reminders.
- **Date filter.** Task lists (*Projects & Tasks*, *My Tasks*, *All Employees' Tasks*) have a date bar: **Today / This week / This month** with ‹ › arrows to move to earlier or later periods, or a **Custom** from–to range, by **due date** or **assigned date**.

## Dark / light mode
Use the 🌙 / ☀️ button in the top bar. Your choice is remembered in that browser; until you choose, the site follows your device's setting.

## Meetings
- **Meetings** page (all roles): *+ Schedule meeting* → title, date, start time, duration, people to invite (search, select all), optional link and agenda. Tabs: Today / Upcoming / Past. Today's meetings also show on every dashboard, and the top bar shows your next meeting with a **Join** button.
- Invitees get a notification when invited, rescheduled or cancelled. Only the organiser (or Admin) can edit, cancel or delete; meetings are visible only to the people in them.
- **Teams-style ring:** 5 minutes before the start you get a reminder. At the start time, if you have not joined, a *Meeting started* card appears with a ringtone, flashing tab title and (if enabled) a desktop alert, with **Join now / Snooze 2 min / Dismiss**. It repeats every 2 minutes until you join, dismiss, or the meeting ends. If you open the app mid-meeting it rings straight away. Use *Test ringtone* on the Meetings page to check your sound.
- Browsers only allow sound after you have clicked on the page once; if blocked, the card says so and a click turns it on. The ring respects the *Sound* switch in the 🔔 panel.
- **Join** opens the meeting link and records who joined and when (organiser sees it in the meeting details). With no link pasted, a free Jitsi room link is created (the host may need to sign in). To use Microsoft Teams, paste your Teams meeting link when scheduling.

## Calls
- **Calls** page (all roles): search a teammate and press 📞 (audio) or 📹 (video). You can also call from the top of any chat (one person, or everyone in a group). *Recent calls* shows outgoing, incoming and missed calls with a call-back button.
- The person called gets an **incoming-call card** (Accept / Decline) with a phone ringtone, a flashing tab title and, if enabled, a desktop alert. You hear a softer ringback while you wait. An unanswered call becomes a **missed call** after a minute and the person gets a notification.
- Accepting opens the call room in a new tab; a green **In call** bar with a timer, *Rejoin* and *End call* stays on top of the site. A call is ringing about 1–3 seconds after you press the button (the site checks for new calls every second while one is active).
- Rooms are free Jitsi rooms by default. To use your own Jitsi server set `MEET_URL` (e.g. `MEET_URL=https://meet.yourcompany.com/ node server.js`); it is used for calls and for meetings created without a link.

## Sounds
Four different sounds, all made in the browser: a short two-note chime for notifications and chat, a marimba tune for meetings, a **Teams-style bell melody for incoming calls**, and a soft ringback the caller hears. The *Sound* switch in the 🔔 panel turns all of them on or off. Previews you can play without running the site are in `sound-previews/`.

**Use your own sounds:** put `call.mp3`, `meeting.mp3`, `notification.mp3` and/or `ringback.mp3` (mp3, ogg, wav or m4a) in the `sounds/` folder and reload. A file replaces the built-in sound of that name. Use only audio you have the right to use.

Browsers only allow sound after you have clicked on the page once. If a page was restored without a click, a small "Click anywhere once to turn on call & meeting sounds" note appears until you do.

## Rings on time, even in a background tab
The site keeps a live connection to the server (it tells your browser the moment a call or meeting changes, and ticks at the start of every minute). Browsers slow down background tabs' timers, but not this connection, so calls and meeting starts are picked up on time while you work in another tab. Keep the tab open (a tab the browser has put to sleep or closed cannot ring).

## Tagging people (@)
In a chat, type **@** (or press the ＠ button) and pick a name from the list: the full name is inserted and only that person is tagged and notified (so *@Pooja V* never also tags *Pooja*). Groups also offer **@everyone**. Tagged names are highlighted in the message, tagged people are alerted even if they muted the chat, and *Mentions* in Quick views lists them.

## Online status (Available / Busy / Away / Offline)
- **Your status:** use the button next to your name in the top bar. Choose **Available**, **Busy**, **Away** or **Appear offline** (stay signed in but look offline). The choice is remembered.
- **Automatic:** you show as **Available** while you are using the site and **Offline** once you close it (a few seconds later). **In a call** shows during a call. After 10 minutes with no mouse or keyboard on the page you show as **Away** until you are back (a status you chose yourself is never overridden).
- **Where it shows:** a coloured dot on each person's picture — green Available, red Busy / In a call, amber Away, grey ring Offline — in the chat list, chat header (with "last seen" for offline people; groups say how many are online), new chat and group pickers, @mention list, and the Calls page (online people first). Calling someone who appears offline warns you on the "Calling…" card.
- Status changes reach everyone instantly. (The existing green "checked in" dot on pictures elsewhere still means attendance.)

## Tests
`npm test` runs the API tests (own temporary data folder, your `data/` is never touched).
Optional browser test (real UI, needs Playwright): `npm i -D playwright && npx playwright install chromium && npm run test:ui`.

## Profile photos (Teams-style)
- **Your photo:** *My Profile* → click the 📷 camera button on your picture and choose a JPG, PNG or WebP. The site crops it to a square and shrinks it to 256 px before uploading (pictures up to 15 MB are fine). **Remove photo** brings back your initials.
- **Admin / HR:** *Team Members* → **Edit** a person → camera button at the top of the form. HR can change photos of Program Managers, Team Leads and Employees; Admin can change anyone's.
- Your photo shows everywhere your initials did: top bar, chat list and messages, calls, meetings, team lists, with the Teams-style presence dot (green Available, red Busy / In a call, amber Away, grey Offline).
- **Contact card:** in a chat, click someone's picture to see their photo, title, status, email and phone, with **Chat**, **Call** and **Video** buttons.
- Photos are stored in `data/db.json` and served from `/api/photo/<id>` to signed-in users only; browsers cache them, and the address changes whenever a photo changes.

## HR can manage people
HR can add and edit Program Managers, Team Leads and Employees under *Team Members* (the server now allows what the HR screen offers). Only the Admin can add Managers, HR, CEO or change the Admin.

## Put it on Vercel
Vercel does not keep files, so on Vercel the data lives in a **Postgres database** instead of `data/db.json`.
Running on your own computer (`npm start`) is unchanged and needs no database.

1. **Create a Postgres database** (either one works):
   - *Vercel:* your project → **Storage** → **Create Database** → Postgres (Neon) → connect it to this project. Vercel adds `DATABASE_URL` for you.
   - *Supabase:* project → **Connect** → *Transaction pooler* connection string (port 6543). Put your database password in it, then in Vercel → **Settings → Environment Variables** add `DATABASE_URL` with that value.
2. **Redeploy** (Deployments → ⋯ → Redeploy). The app creates its tables (`wt_store`, `wt_blobs`, `wt_seen`) by itself.
   With an empty database the first login is **admin / admin123**.
3. **Optional – copy the data from this computer** (people, tasks, chats, photos, files) into the database, once:

       $env:DATABASE_URL="postgres://...your connection string..."
       npm install
       node scripts/import-to-postgres.js

   If the site was already used, add `--replace` to overwrite what is in the database. Everyone signs in again afterwards (passwords stay the same).

Notes for Vercel
- Until `DATABASE_URL` is set, the site answers "The database is not connected yet".
- There is no always-open live connection on Vercel; pages check for changes every 3 seconds (every second during a call), so messages and calls arrive within a few seconds.
- Each file upload must stay under about 3 MB (Vercel's 4.5 MB request limit). Use a Drive link for bigger files.
- Attached files and photos are stored apart from the main data (`/api/file/...`, `/api/photo/...`), so page updates stay small. On your own computer they are kept in `data/blobs`.
