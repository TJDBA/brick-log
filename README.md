# Brick Log

A mobile-first LEGO collection tracker for a shared family collection. Add sets by number, scan a box barcode or instruction-booklet QR code, and keep Built vs Unbuilt copies in sync.

The app stores everything in a local SQLite file. There is no login and no cloud database. Anyone who can open the address can view and edit the collection, so keep it on your home network or behind your own reverse proxy.

## What you need

- A Raspberry Pi running 64-bit Raspberry Pi OS is the easiest option. 32-bit ARM works too if Node.js 22 is installed.
- Node.js 22.13 or newer for a bare-metal install. Docker Compose is enough if you use the container.
- Port `3000` free, or another port set with `PORT`.

The database lives in `DATA_DIR`, which defaults to `./data/lego.db`. The server listens on `PORT` (default `3000`) and binds `0.0.0.0`, so another device on the LAN or a reverse proxy can reach it.

`BASE_PATH` mounts the app under a subpath. Leave it empty to serve the app at `/`. Set `BASE_PATH=/lego` to serve it at `/lego/`. A request to `/lego` redirects to `/lego/`, so relative links resolve correctly. The same server also accepts requests after a reverse proxy strips the `/lego` prefix.

## Docker Compose

This is the simplest Raspberry Pi install, including ARM64 and ARMv7.

1. Install Docker and the Compose plugin on the Pi.
2. Copy this project onto the Pi, for example into `/opt/brick-log`.
3. From that folder, start the app:

```bash
docker compose up -d --build
```

4. Open `http://raspberrypi.local:3000` from a phone on the same network.

The collection is saved in `./data` on the Pi. Rebuilding the container does not delete it.

To use a different host port, set `PORT` before starting Compose:

```bash
PORT=3456 docker compose up -d --build
```

That publishes and listens on `3456`. If another web app already uses `3000`, give Brick Log its own port this way.

Useful commands:

```bash
docker compose logs -f
docker compose down
```

`docker compose down` stops the app and leaves `./data` in place.

## Bare-metal Node and systemd

1. Install Node.js 22 on the Pi. On Raspberry Pi OS, the NodeSource setup script or the official Node 22 ARM build both work. Check with `node -v`.
2. Copy the project to `/opt/brick-log` and install it:

```bash
cd /opt/brick-log
npm ci
npm run build
mkdir -p data
```

3. Try it once:

```bash
PORT=3000 DATA_DIR=/opt/brick-log/data npm start
```

4. Install the service so it starts on boot. Edit `deploy/brick-log.service` if the app is not in `/opt/brick-log` or the Pi user is not `pi`, then:

```bash
sudo cp deploy/brick-log.service /etc/systemd/system/brick-log.service
sudo systemctl daemon-reload
sudo systemctl enable --now brick-log
```

5. Check it with `sudo systemctl status brick-log` and open `http://<pi-address>:3000`.

To change the port or database folder later, edit the `Environment=` lines in the service file, then run `sudo systemctl daemon-reload && sudo systemctl restart brick-log`.

## HTTPS and the phone camera

Live camera scanning needs a secure browser context. `http://localhost` is allowed, but a phone opening `http://192.168.x.x:3000` usually cannot use the live camera. **Scan from Photo** and **Choose Photo** still work on plain HTTP.

To scan live from a phone, put Brick Log behind HTTPS:

- **Caddy** on the Pi can terminate HTTPS and reverse-proxy to `127.0.0.1:3000`. A local hostname such as `brick-log.home` works if the phones trust Caddy's certificate.
- **Nginx** can do the same with a certificate from your LAN or from Let's Encrypt.
- **Tailscale** can serve the app on your tailnet with HTTPS, which is convenient when phones are away from home.
- **Cloudflare Tunnel** can publish an HTTPS hostname without opening a port on the router.

Example Caddy site:

```caddy
brick-log.home {
  reverse_proxy 127.0.0.1:3000
}
```

If another web app already owns ports 80 and 443, mount Brick Log under a path such as `/lego` and leave that other app on `/`.

Start Brick Log with the same path:

```bash
BASE_PATH=/lego PORT=3000 npm start
```

With Docker Compose:

```bash
BASE_PATH=/lego docker compose up -d --build
```

Then open `https://site/lego/`. The trailing slash matters.

### Nginx, prefix preserved

Nginx forwards `/lego/...` to Brick Log unchanged. Brick Log sees `/lego/api/sets`.

```nginx
server {
  listen 443 ssl;
  server_name site;

  # Your existing app
  location / {
    proxy_pass http://127.0.0.1:8080;
  }

  location = /lego {
    return 308 /lego/;
  }

  location /lego/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

### Nginx, prefix stripped

Nginx removes `/lego` before forwarding. Brick Log sees `/api/sets`. Keep `BASE_PATH=/lego` so `/lego` still redirects to `/lego/` if a request reaches the app with the prefix.

```nginx
location = /lego {
  return 308 /lego/;
}

location /lego/ {
  proxy_pass http://127.0.0.1:3000/;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

The trailing slash on `proxy_pass http://127.0.0.1:3000/;` is what strips `/lego/`.

### Caddy, prefix preserved

```caddy
site {
  handle /lego {
    redir * /lego/ 308
  }

  handle /lego/* {
    reverse_proxy 127.0.0.1:3000
  }

  handle {
    reverse_proxy 127.0.0.1:8080
  }
}
```

### Caddy, prefix stripped

```caddy
site {
  handle /lego {
    redir * /lego/ 308
  }

  handle_path /lego/* {
    reverse_proxy 127.0.0.1:3000
  }

  handle {
    reverse_proxy 127.0.0.1:8080
  }
}
```

`handle_path` strips `/lego` before the request reaches Brick Log. Both styles work with the same `BASE_PATH=/lego` setting.

## Using the collection

- Search a set number in a shop to see whether it is already Built or Unbuilt.
- Tap **Shop** for Rapid-Fire Shopping Mode. It keeps the rear camera open, checks each box without adding it, and shows **ALREADY OWNED** or **NOT IN COLLECTION**. From a miss you can add the set as Unbuilt in one tap, then scan the next box.
- Scan a box barcode to add an Unbuilt copy.
- Scan an instruction-booklet QR code. If that set is Unbuilt, the app asks whether to move that copy to Built or add a new Built set.
- Use the Minifigs tab for loose or Collectible Minifigures. Set details list the figures that came with the set.
- Tools can export the collection and import a CSV after you confirm the column mapping.

## Local development

```bash
npm install
npm run dev
```

The dev server also reads `PORT`, `HOST`, `DATA_DIR`, and `BASE_PATH`.
