# Server setup — workflow.idverge.com.ng

One-time provisioning for a fresh host. `deploy.sh` handles every deploy after
this.

The app serves its own client: Express hosts the built Angular bundle from
`public/` on the same origin, so there is no second web server and the SPA's
relative `/api` calls need no CORS.

## 1. Runtime and database

The current host (150.230.125.111) already runs Node 22, MongoDB 8 and
**Apache** — it also hosts School BPM on port 4100. Apache owns 80/443 there,
so these instructions use Apache rather than nginx. On a fresh host, install
Node 22, MongoDB 8 and Apache with `proxy`, `proxy_http`, `ssl`, `rewrite` and
`headers` enabled.

```bash
sudo a2enmod proxy proxy_http ssl rewrite headers && sudo systemctl reload apache2
```

## 2. Application user and directory

```bash
sudo useradd --system --no-create-home ideaverge-bpm
sudo mkdir -p /opt/ideaverge-bpm
# Owned by the deploying user, group-owned by the service: rsync connects as
# ubuntu, while the service reads as ideaverge-bpm.
sudo chown -R ubuntu:ideaverge-bpm /opt/ideaverge-bpm
sudo chmod 2775 /opt/ideaverge-bpm
```

## 3. Environment

`/opt/ideaverge-bpm/.env`, mode 640, owned `ubuntu:ideaverge-bpm`. It is
excluded from the deploy rsync, so **new variables must be added here by
hand** — this is the classic way to end up running with a provider unset.

```ini
PORT=4300
MONGO_URI=mongodb://127.0.0.1:27017/ideavergebpm
JWT_SECRET=<64+ random characters — openssl rand -hex 32>
JWT_EXPIRES=24h
APP_BASE_URL=https://workflow.idverge.com.ng
TRUST_PROXY=1

MAIL_PROVIDER=resend
RESEND_API_KEY=<key>
MAIL_FROM=notifications@idverge.com.ng
MAIL_WORKER_ENABLED=true

# One reminder per approval step per this many hours.
NUDGE_COOLDOWN_HOURS=12
```

`TRUST_PROXY=1` matters: Apache terminates TLS, and without it every request
appears to come from 127.0.0.1, which breaks the rate limiter's IP ceiling.

## 4. systemd

`/etc/systemd/system/ideaverge-bpm.service`:

```ini
[Unit]
Description=IdeaVerge BPM
After=network.target mongod.service

[Service]
Type=simple
User=ideaverge-bpm
WorkingDirectory=/opt/ideaverge-bpm
EnvironmentFile=/opt/ideaverge-bpm/.env
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now ideaverge-bpm
```

## 5. Apache and TLS

`/etc/apache2/sites-available/ideaverge-bpm.conf` — same shape as the School
BPM vhost already on this host, pointed at port 4300:

```apache
<VirtualHost *:80>
    ServerName workflow.idverge.com.ng
    RewriteEngine on
    RewriteCond %{REQUEST_URI} !^/\.well-known/acme-challenge/
    RewriteRule ^ https://workflow.idverge.com.ng%{REQUEST_URI} [END,NE,R=permanent]
    ErrorLog ${APACHE_LOG_DIR}/ideaverge-error.log
    CustomLog ${APACHE_LOG_DIR}/ideaverge-access.log combined
</VirtualHost>
```

The `.well-known` exclusion matters: without it the HTTP-01 challenge is
redirected to HTTPS before certbot can answer it, and issuance fails on a
host that has no certificate yet.

Add the TLS vhost after certbot has issued the certificate:

```bash
sudo a2ensite ideaverge-bpm && sudo apache2ctl configtest && sudo systemctl reload apache2
sudo certbot --apache -d workflow.idverge.com.ng
```

**Point an A record for `workflow` at the server first**, or the HTTP-01
challenge has nowhere to land.

`TRUST_PROXY=1` plus Apache's `RequestHeader set X-Forwarded-Proto "https"`
are what keep `req.ip` honest behind the proxy; without them every request
looks like it came from 127.0.0.1 and the rate limiter's IP ceiling is
meaningless.

If the host is Oracle Cloud, its instances also carry an iptables REJECT rule
that blocks 80/443 regardless of the security list — remove it, or nothing
reaches Apache.

## 6. First run

```bash
cd /opt/ideaverge-bpm && set -a && . ./.env && set +a && node src/seed.js
```

Change the seeded passwords immediately, or drop the demo tenants and onboard
the first real organisation from the platform console.

## 7. Deploying

```bash
IDEAVERGE_HOST=ubuntu@<ip> ./deploy.sh
```
