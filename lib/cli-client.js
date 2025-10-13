const { Client } = require('ssh2')
const fs = require('fs')
const path = require('path')

class CliClient {
  constructor(opts = {}) {
    this.host = opts.host
    this.port = opts.port || 22
    this.username = opts.username
    this.password = opts.password
    this.mock = !!opts.mock
    this.exampleFile = opts.exampleFile
  }

  async getConfig() {
    if (this.mock) return this._mockConfig()

    if (!this.host || !this.username || !this.password) {
      throw new Error('host, username and password are required for CLI discovery')
    }

    return new Promise((resolve, reject) => {
      const conn = new Client()
      let stdout = ''
      let stderr = ''

      conn.on('ready', () => {
        // Try to run a few safe commands to get basic device info
        // We run uname -a and ip addr as a generic fallback for unix-like devices
        // and collect output. For network devices, these commands may fail; that's ok.
        conn.exec('uname -a 2>/dev/null || echo "no-uname"; echo "---CMDSEP---"; ip addr 2>/dev/null || echo "no-ip"', (err, stream) => {
          if (err) return reject(err)

          stream.on('close', (code, signal) => {
            conn.end()
            const out = stdout
            const parts = out.split('---CMDSEP---')
            const uname = (parts[0] || '').trim()
            const ipaddr = (parts[1] || '').trim()
            resolve({ cli: { uname, ipaddr, raw: out } })
          }).on('data', (data) => {
            stdout += data.toString()
          }).stderr.on('data', (data) => {
            stderr += data.toString()
          })
        })
      }).on('error', (err) => reject(err))
        .connect({ host: this.host, port: this.port, username: this.username, password: this.password })
    })
  }

  _mockConfig() {
    if (this.exampleFile) {
      try {
        const p = path.join(__dirname, '..', 'static', this.exampleFile)
        const contents = fs.readFileSync(p, 'utf8')
        return Promise.resolve({ cli: { exampleFile: this.exampleFile, contents } })
      } catch (e) {
        console.error('Failed to read example file for CLI mock', e)
      }
    }

    const sample = { cli: { uname: 'MockOS 1.0', ipaddr: '192.0.2.1', raw: 'mock output' } }
    return Promise.resolve(sample)
  }
}

module.exports = CliClient
