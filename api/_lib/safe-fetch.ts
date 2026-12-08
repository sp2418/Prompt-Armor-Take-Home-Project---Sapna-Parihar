// Fetches a public web page for URL import, with protections:
// - Only http(s), only the standard ports.
// - SSRF protection: every connection (including after redirects) is checked at the moment
//   it connects, and private, loopback, link-local and cloud-metadata addresses are refused.
//   Checking at connect time (not just before) stops "DNS rebinding", where a name resolves to a
//   public address when checked and a private one when fetched.
// - Limits: 8 seconds, 2 MB, 3 redirects.

import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { isIP, BlockList, type LookupFunction } from 'node:net'
import zlib from 'node:zlib'

const TIMEOUT_MS = 8000
const MAX_BYTES = 2 * 1024 * 1024
const MAX_REDIRECTS = 3

export class FetchError extends Error {}

const blocked = new BlockList()
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
] as const) blocked.addSubnet(net, prefix, 'ipv4')
for (const [net, prefix] of [
  ['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2002::', 16],
] as const) blocked.addSubnet(net, prefix, 'ipv6')

export function isPrivateAddress(ip: string): boolean {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i) // IPv4 written as IPv6
  if (mapped) return blocked.check(mapped[1], 'ipv4')
  return blocked.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4')
}

/** DNS lookup that refuses private addresses. Used for every connection. */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0)
    const list = addresses as unknown as LookupAddress[]
    const bad = list.find((a) => isPrivateAddress(a.address))
    if (bad || !list.length) {
      return callback(new FetchError('That address points to a private network, so it can\'t be imported.'), '', 0)
    }
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list)
    callback(null, list[0].address, list[0].family)
  })
}

function checkUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new FetchError('That doesn\'t look like a web address. Include https://')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new FetchError('Only http and https links can be imported.')
  if (url.port && url.port !== '80' && url.port !== '443') throw new FetchError('Only standard web ports can be imported.')
  if (url.username || url.password) throw new FetchError('Links with a username or password can\'t be imported.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host) && isPrivateAddress(host)) throw new FetchError('That address points to a private network, so it can\'t be imported.')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new FetchError('That address points to a private network, so it can\'t be imported.')
  }
  return url
}

export interface Fetched {
  finalUrl: string
  contentType: string
  body: string
}

function getOnce(url: URL): Promise<{ status: number; location?: string; contentType: string; body: Buffer }> {
  const lib = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = lib.get(
      url,
      {
        lookup: safeLookup,
        timeout: TIMEOUT_MS,
        headers: {
          'user-agent': 'ClearPathReview/1.0 (marketing compliance pre-check)',
          accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          'accept-encoding': 'gzip, deflate, br',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume()
          return resolve({ status, location: res.headers.location, contentType: '', body: Buffer.alloc(0) })
        }
        const enc = String(res.headers['content-encoding'] ?? '')
        const stream =
          enc === 'gzip' ? res.pipe(zlib.createGunzip())
          : enc === 'deflate' ? res.pipe(zlib.createInflate())
          : enc === 'br' ? res.pipe(zlib.createBrotliDecompress())
          : res
        const chunks: Buffer[] = []
        let size = 0
        stream.on('data', (c: Buffer) => {
          size += c.length
          if (size > MAX_BYTES) {
            req.destroy()
            reject(new FetchError('That page is too large to import (over 2 MB).'))
          } else chunks.push(c)
        })
        stream.on('end', () => resolve({ status, contentType: String(res.headers['content-type'] ?? ''), body: Buffer.concat(chunks) }))
        stream.on('error', () => reject(new FetchError('The page could not be read.')))
      },
    )
    req.on('timeout', () => req.destroy(new FetchError('The page took too long to respond (over 8 seconds).')))
    req.on('error', (e) =>
      reject(e instanceof FetchError ? e : new FetchError('Couldn\'t reach that page. Check the link and that the page is public.')),
    )
  })
}

export async function safeFetch(raw: string): Promise<Fetched> {
  let url = checkUrl(raw)
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const r = await getOnce(url)
    if (r.location) {
      url = checkUrl(new URL(r.location, url).toString())
      continue
    }
    if (r.status === 401 || r.status === 403) throw new FetchError('That page needs a login or blocks automated access. Copy and paste the text instead.')
    if (r.status >= 400) throw new FetchError(`The page returned an error (${r.status}).`)
    return { finalUrl: url.toString(), contentType: r.contentType, body: r.body.toString('utf8') }
  }
  throw new FetchError('Too many redirects.')
}
