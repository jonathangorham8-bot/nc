const { Client } = require('ssh2')
const xml2js = require('xml2js')
const fs = require('fs')
const path = require('path')

class NetconfClient {
  constructor(opts = {}) {
    this.host = opts.host
    this.port = opts.port || 830
    this.username = opts.username
    this.password = opts.password
    this.mock = !!opts.mock
    this.exampleFile = opts.exampleFile // relative filename in static/ to use when mocking
    this.tunnel = opts.tunnel || null // optional { host, port, username, password, privateKey }
  }

  async getConfig() {
    if (this.mock) return this._mockConfig()

    if (!this.host || !this.username || !this.password) {
      throw new Error('host, username and password are required for real NETCONF')
    }

    // If a tunnel/jump host is provided, connect via that jump host using forwardOut
    if (this.tunnel && this.tunnel.host) {
      return new Promise((resolve, reject) => {
        const jump = new Client()
        let xml = ''

        jump.on('ready', () => {
          // forward a TCP connection from jump to target host:port
          jump.forwardOut('127.0.0.1', 0, this.host, this.port, (err, stream) => {
            if (err) {
              try { jump.end() } catch (e) {}
              return reject(err)
            }

            const target = new Client()
            target.on('ready', () => {
              target.subsystem('netconf', (err, netStream) => {
                if (err) {
                  try { target.end(); jump.end() } catch (e) {}
                  return reject(err)
                }

                netStream.on('close', () => { try { target.end(); jump.end() } catch (e) {} })
                netStream.on('data', (data) => { xml += data.toString() })

                const rpc = `<?xml version="1.0" encoding="UTF-8"?>\n<rpc message-id="101" xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">\n  <get-config>\n    <source><running/></source>\n  </get-config>\n</rpc>\n]]>]]>`
                netStream.write(rpc)

                netStream.on('close', () => {
                  xml2js.parseStringPromise(xml, { explicitArray: false }).then(parsed => resolve(parsed)).catch(e => reject(e))
                })
              })
            }).on('error', (err) => {
              try { jump.end() } catch (e) {}
              reject(err)
            }).connect({ sock: stream, username: this.username, password: this.password })
          })
        }).on('error', (err) => reject(err)).connect({ host: this.tunnel.host, port: this.tunnel.port || 22, username: this.tunnel.username, password: this.tunnel.password, privateKey: this.tunnel.privateKey })
      })
    }

    // Establish SSH connection and open a NETCONF subsystem directly
    return new Promise((resolve, reject) => {
      const conn = new Client()
      let xml = ''

      conn.on('ready', () => {
        conn.subsystem('netconf', (err, stream) => {
          if (err) return reject(err)

          stream.on('close', () => conn.end())
          stream.on('data', (data) => {
            xml += data.toString()
          })

          // send get-config
          const rpc = `<?xml version="1.0" encoding="UTF-8"?>\n<rpc message-id="101" xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">\n  <get-config>\n    <source><running/></source>\n  </get-config>\n</rpc>\n]]>]]>`
          stream.write(rpc)
        })
      }).on('error', (err) => reject(err))
        .connect({ host: this.host, port: this.port, username: this.username, password: this.password })

      conn.on('end', async () => {
        try {
          const parsed = await xml2js.parseStringPromise(xml, { explicitArray: false })
          resolve(parsed)
        } catch (e) {
          reject(e)
        }
      })
    })
  }

  _mockConfig() {
    if (this.exampleFile) {
      try {
        const p = path.join(__dirname, '..', 'static', this.exampleFile)
        const contents = fs.readFileSync(p, 'utf8')
        return xml2js.parseStringPromise(contents, { explicitArray: false })
      } catch (e) {
        // fallback to built-in sample if file read fails
        console.error('Failed to read example file', e)
      }
    }

    const sample = `<?xml version="1.0"?>\n<config><interfaces><interface><name>eth0</name><description>Uplink</description><enabled>true</enabled></interface><interface><name>eth1</name><description>Downlink</description><enabled>false</enabled></interface></interfaces></config>`
    return xml2js.parseStringPromise(sample, { explicitArray: false })
  }
}

module.exports = NetconfClient
