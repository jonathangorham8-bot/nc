const path = require('path')
const express = require('express')
const NetconfClient = require('./lib/netconf-client')
const CliClient = require('./lib/cli-client')
const fs = require('fs')

const app = express()
const port = process.env.PORT || 3000

app.use(express.json())

// Serve static frontend
app.use(express.static(path.join(__dirname, 'static')))

// API to get config from NETCONF device
app.get('/api/config', async (req, res) => {
  const host = req.query.host || process.env.NETCONF_HOST
  const portNum = parseInt(req.query.port || process.env.NETCONF_PORT || '830', 10)
  const username = req.query.username || process.env.NETCONF_USERNAME
  const password = req.query.password || process.env.NETCONF_PASSWORD
  const mock = req.query.mock === 'true' || process.env.NETCONF_MOCK === 'true'
  const example = req.query.example || null

  try {
  const client = new NetconfClient({ host, port: portNum, username, password, mock, exampleFile: example })
    const result = await client.getConfig()
    res.json({ success: true, config: result })
  } catch (err) {
    console.error('Failed to get config', err)
    res.status(500).json({ success: false, error: err.message })
  }
})

// Connections CRUD
const CONN_FILE = path.join(__dirname, 'data', 'connections.json')
const TUNNEL_FILE = path.join(__dirname, 'data', 'tunnels.json')

function readConnections() {
  try {
    const raw = fs.readFileSync(CONN_FILE, 'utf8')
    return JSON.parse(raw || '[]')
  } catch (e) {
    return []
  }
}

function readTunnels() {
  try {
    const raw = fs.readFileSync(TUNNEL_FILE, 'utf8')
    return JSON.parse(raw || '[]')
  } catch (e) {
    return []
  }
}

function writeTunnels(list) {
  fs.writeFileSync(TUNNEL_FILE, JSON.stringify(list, null, 2), 'utf8')
}

function writeConnections(list) {
  fs.writeFileSync(CONN_FILE, JSON.stringify(list, null, 2), 'utf8')
}

app.get('/api/connections', (req, res) => {
  const list = readConnections()
  res.json({ success: true, connections: list })
})

// Health endpoints
app.get('/api/health', (req, res) => {
  res.json({ success: true, status: 'ok', time: new Date().toISOString() })
})

app.get('/api/ready', (req, res) => {
  // quick readiness: ensure data dir exists and connections file readable
  try {
    const dataDir = path.join(__dirname, 'data')
    if (!fs.existsSync(dataDir)) return res.status(500).json({ success: false, error: 'data dir missing' })
    // try reading key files
    readConnections(); readTunnels()
    res.json({ success: true, ready: true })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// Tunnels CRUD
app.get('/api/tunnels', (req, res) => {
  const list = readTunnels()
  res.json({ success: true, tunnels: list })
})

app.post('/api/tunnels', (req, res) => {
  const { name, host, port, username, password, privateKey } = req.body
  if (!name) return res.status(400).json({ success: false, error: 'name required' })
  const list = readTunnels()
  const id = Date.now().toString(36)
  const entry = { id, name, host, port: port || 22, username, password, privateKey: privateKey || null }
  list.push(entry)
  writeTunnels(list)
  res.json({ success: true, tunnel: entry })
})

app.put('/api/tunnels/:id', (req, res) => {
  const id = req.params.id
  const { name, host, port, username, password, privateKey } = req.body
  const list = readTunnels()
  const idx = list.findIndex(t => t.id === id)
  if (idx === -1) return res.status(404).json({ success: false, error: 'not found' })
  const existing = list[idx]
  const updated = Object.assign({}, existing, { name, host, port: port || existing.port, username, password, privateKey: privateKey || existing.privateKey || null })
  list[idx] = updated
  writeTunnels(list)
  res.json({ success: true, tunnel: updated })
})

app.delete('/api/tunnels/:id', (req, res) => {
  const id = req.params.id
  let list = readTunnels()
  const before = list.length
  list = list.filter(t => t.id !== id)
  if (list.length === before) return res.status(404).json({ success: false, error: 'not found' })
  writeTunnels(list)
  res.json({ success: true })
})

// List available example files in static/
app.get('/api/examples', (req, res) => {
  const statdir = path.join(__dirname, 'static')
  try {
    const files = fs.readdirSync(statdir).filter(f => f.endsWith('.xml'))
    res.json({ success: true, examples: files })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

app.post('/api/connections', (req, res) => {
  const { name, host, port, username, password, mock, example, type, tunnelId, tunnel } = req.body
  if (!name) return res.status(400).json({ success: false, error: 'name required' })
  const list = readConnections()
  const id = Date.now().toString(36)
  const entry = { id, name, host, port: port || (type === 'cli' ? 22 : 830), username, password, mock: !!mock, example: example || null, type: type || 'netconf', tunnelId: tunnelId || null, tunnel: tunnel || null }
  list.push(entry)
  writeConnections(list)
  res.json({ success: true, connection: entry })
})

// Update connection
app.put('/api/connections/:id', (req, res) => {
  const id = req.params.id
  const { name, host, port, username, password, mock, example, type, tunnelId, tunnel } = req.body
  const list = readConnections()
  const idx = list.findIndex(c => c.id === id)
  if (idx === -1) return res.status(404).json({ success: false, error: 'not found' })
  const existing = list[idx]
  const updated = Object.assign({}, existing, { name, host, port: port || existing.port, username, password, mock: !!mock, example: example || null, type: type || existing.type || 'netconf', tunnelId: tunnelId || existing.tunnelId || null, tunnel: tunnel || existing.tunnel || null })
  list[idx] = updated
  writeConnections(list)
  res.json({ success: true, connection: updated })
})

// Reorder connections: accept { ids: [id...] } and rewrite the connections.json in that order
app.post('/api/connections/reorder', (req, res) => {
  const ids = req.body && req.body.ids
  if (!Array.isArray(ids)) return res.status(400).json({ success: false, error: 'ids array required' })
  const list = readConnections()
  const map = new Map(list.map(c => [c.id, c]))
  const newList = ids.map(id => map.get(id)).filter(Boolean)
  // append any missing items at end
  list.forEach(c => { if (!newList.find(x => x && x.id === c.id)) newList.push(c) })
  writeConnections(newList)
  res.json({ success: true })
})

app.delete('/api/connections/:id', (req, res) => {
  const id = req.params.id
  let list = readConnections()
  const before = list.length
  list = list.filter(c => c.id !== id)
  if (list.length === before) return res.status(404).json({ success: false, error: 'not found' })
  writeConnections(list)
  res.json({ success: true })
})

app.post('/api/run/:id', async (req, res) => {
  const id = req.params.id
  const list = readConnections()
  const profile = list.find(c => c.id === id)
  if (!profile) return res.status(404).json({ success: false, error: 'profile not found' })

  try {
    let client
    let result
    // Resolve tunnel if a tunnelId is provided
    let resolvedTunnel = profile.tunnel || null
    if (profile.tunnelId) {
      const tunnels = readTunnels()
      const t = tunnels.find(x => x.id === profile.tunnelId)
      if (t) resolvedTunnel = t
    }

    if (profile.type === 'cli') {
      client = new CliClient({ host: profile.host, port: profile.port, username: profile.username, password: profile.password, mock: profile.mock, exampleFile: profile.example, tunnel: resolvedTunnel })
      result = await client.getConfig()
    } else {
      client = new NetconfClient({ host: profile.host, port: profile.port, username: profile.username, password: profile.password, mock: profile.mock, exampleFile: profile.example, tunnel: resolvedTunnel })
      result = await client.getConfig()
    }
    // persist full config JSON to disk for later retrieval
    try {
      const configsDir = path.join(__dirname, 'data', 'configs')
      if (!fs.existsSync(configsDir)) fs.mkdirSync(configsDir, { recursive: true })
      const cfgPath = path.join(configsDir, `${profile.id}.json`)
      fs.writeFileSync(cfgPath, JSON.stringify(result, null, 2), 'utf8')
    } catch (e) {
      console.error('Failed to write config file', e)
    }
    // store last run metadata on profile
    try {
      const keys = result && typeof result === 'object' ? Object.keys(result) : []
      const firstKey = keys.length ? keys[0] : null
      const preview = firstKey ? JSON.stringify(result[firstKey]).slice(0, 200) : ''
      profile.lastRunTime = new Date().toISOString()
      profile.lastRunSummary = { topLevelKeys: keys.length, firstKey, preview }
      // write back
      const newList = list.map(c => c.id === profile.id ? profile : c)
      writeConnections(newList)
    } catch (e) {
      console.error('Failed to write run metadata', e)
    }
    res.json({ success: true, config: result })
  } catch (err) {
    console.error('Failed to run profile', err)
    res.status(500).json({ success: false, error: err.message })
  }
})

// Return saved config for a connection (if present)
app.get('/api/connections/:id/config', (req, res) => {
  const id = req.params.id
  const p = path.join(__dirname, 'data', 'configs', `${id}.json`)
  try {
    if (!fs.existsSync(p)) return res.status(404).json({ success: false, error: 'no config saved' })
    const raw = fs.readFileSync(p, 'utf8')
    const parsed = JSON.parse(raw)
    res.json({ success: true, config: parsed })
  } catch (e) {
    res.status(500).json({ success: false, error: e.message })
  }
})

// fallback to index.html for SPA
app.get('*', (req, res) => {
  const index = path.join(__dirname, 'static', 'index.html')
  if (fs.existsSync(index)) return res.sendFile(index)
  res.status(404).send('Not found')
})

app.listen(port, () => {
  console.log(`Server running on http://0.0.0.0:${port}`)
})
