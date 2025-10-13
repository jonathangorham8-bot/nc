# netconf-web

Simple Node + React single-container app that fetches NETCONF config and displays it.

Features
- Express backend with an API endpoint `/api/config` that returns NETCONF configuration as JSON.
- Small React frontend (served statically) that shows the config as a collapsible tree.
- Mock mode for testing without a NETCONF device.

Run locally (requires Node/NPM):

```bash
npm install
npm start
# then open http://localhost:3000
```

Run in Docker:

```bash
docker build -t netconf-web .
docker run --rm -p 3000:3000 netconf-web
```

To connect to a real NETCONF device, set environment variables or query params:

Environment variables:
- NETCONF_HOST
- NETCONF_PORT (defaults to 830)
- NETCONF_USERNAME
- NETCONF_PASSWORD
- NETCONF_MOCK (set to "true" to force mock mode)

Or use query params for /api/config: `?host=1.2.3.4&username=admin&password=secret&mock=false`

Notes:
- The NETCONF client is basic and opens an SSH subsystem `netconf`, sends a get-config RPC and collects the response. Real-world NETCONF requires handling message framing, capabilities exchange, larger payloads, timeouts and errors — treat the provided implementation as a starting point.
