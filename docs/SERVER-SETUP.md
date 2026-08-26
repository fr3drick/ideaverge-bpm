# Server setup — workflow.idverge.com.ng

One-time provisioning for a fresh host. `deploy.sh` handles every deploy after
this.

The app serves its own client: Express hosts the built Angular bundle from
`public/` on the same origin, so there is no second web server and the SPA's
relative `/api` calls need no CORS.

## 1. Runtime and database

```bash
sudo apt update && sudo apt install -y nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
# MongoDB 8 — follow the current mongodb.com instructions for the distro
sudo systemctl enable --now mongod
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

`TRUST_PROXY=1` matters: nginx terminates TLS, and without it every request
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

## 5. nginx and TLS

`/etc/nginx/sites-available/workflow.idverge.com.ng`:

```nginx
server {
    server_name workflow.idverge.com.ng;
    client_max_body_size 2m;

    location / {
        proxy_pass http://127.0.0.1:4300;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/workflow.idverge.com.ng /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d workflow.idverge.com.ng
```

Point an A record for `workflow` at the server before running certbot, or the
HTTP-01 challenge fails.

If the host is Oracle Cloud, its instances also carry an iptables REJECT rule
that blocks 80/443 regardless of the security list — remove it, or nothing
reaches nginx.

## 6. First run

```bash
cd /opt/ideaverge-bpm && node src/seed.js     # platform admin + demo tenants
```

Change the seeded passwords immediately, or drop the demo tenants and onboard
the first real organisation from the platform console.

## 7. Deploying

```bash
IDEAVERGE_HOST=ubuntu@<ip> ./deploy.sh
```
