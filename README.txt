DEEWAR WEBSITE + BACKEND
========================
What it does
 - Website (public/index.html): brand is just "Deewar"; no address shown.
 - Every Quote request and Dealer/Distributor "Join" form is saved on the server.
 - Admin panel at /admin (password protected):
     * Customer queries: search, set status (New/Called/Quoted/Closed), notes,
       call / WhatsApp in one click, download all as Excel/CSV.
     * Catalogues: create new catalogues, upload many design images at once,
       delete designs, hide/show the old catalogues.
     * Dealers: add / remove dealers (customers are routed by city/state).

Run on your PC (test)
 1. Install Node.js 18+ from nodejs.org
 2. Double-click START-WINDOWS.bat, type an admin password.
 3. Site: http://localhost:3000   Admin: http://localhost:3000/admin

Put it LIVE
 Needs a host that runs Node.js (VPS, Render, Railway, Hostinger Node...).
 PHP-only shared hosting will NOT work.
 1. Upload this folder (without node_modules).
 2. Run: npm install   then   npm start
 3. Environment variables:
      ADMIN_PASSWORD = strong password, min 8 chars   (required)
      DATA_DIR       = folder on a PERSISTENT disk, e.g. /var/data
      PORT           = usually set by the host
 4. Point your domain to it and enable HTTPS.
 IMPORTANT: on hosts with temporary storage (free Render/Heroku) enquiries and uploaded
 images vanish on restart. Attach a persistent disk and set DATA_DIR to it.

Backups: copy DATA_DIR (db.json + uploads). Daily copies of db.json are also kept
in DATA_DIR/backups.

Notes
 - The demo login button (admin/admin123) is hidden on the site; use /admin.
 - Codes like "PLD 1601" are design codes and were left unchanged.

Folder layout
 public/index.html         page markup
 public/css/styles.css     all styling
 public/js/*.js            one file per feature (hero, shop, room, faq, portal...)
 public/js/catalog-data.js built-in catalogue list (images are real files)
 public/images/catalog/    catalogue design images
 server/server.js          backend (enquiries, login, uploads, dealers)
 admin/                    admin panel (admin.html, admin.css, admin.js)

Common edits
 - Q&A questions:  public/js/faq.js
 - Colours/fonts:  public/css/styles.css
 - New designs:    upload from /admin (Catalogues) - no code needed
