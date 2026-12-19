import { spawnSync, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isIPv4 } from 'node:net'
import { pathToFileURL } from 'node:url'
import { parseEnv } from 'node:util'

const template = readFileSync(new URL('./bt-ip.conf', import.meta.url), 'utf8').replaceAll(
  '\r\n',
  '\n',
)

export async function verifyPublic({ ip, hashes }) {
  const base = 'http://' + ip + '/'
  if (!isIPv4(ip)) throw Error('服务器返回的 IPv4 无效')
  try {
    for (const [name, digest] of Object.entries(hashes)) {
      const response = await fetch(base + (name === 'index.html' ? '' : name), {
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        cache: 'no-store',
      })
      const hash = createHash('sha256')
      if (response.status !== 200) throw Error(name + ' HTTP ' + response.status)
      for await (const block of response.body) hash.update(block)
      if (hash.digest('hex') !== digest) throw Error(name + ' 内容不匹配')
    }
  } catch (error) {
    throw Error('服务器内部校验已通过，外部访问未通过。请核对接入条件和 TCP 80。' + error.message)
  }
  return base
}

function loadRelease() {
  const archive = 'cnpool-static.zip'
  const zip = readFileSync(archive)
  const tar = process.platform === 'win32' ? 'tar.exe' : 'bsdtar'
  // Windows tar needs a seekable file to read the ZIP central directory.
  const names = execFileSync(tar, ['-tf', archive], { encoding: 'utf8' })
    .trimEnd()
    .split(/\r?\n/)
    .map((name) => name.replace(/^\.\//, ''))
    .filter((name) => name !== '' && name !== 'assets/')
  const allowed = /^(index\.html|rack\.svg|assets\/index-[\w-]+\.(js|css))$/
  if (
    !zip.equals(readFileSync(archive)) ||
    names.some((name) => !allowed.test(name)) ||
    new Set(names).size !== names.length ||
    !['index.html', 'rack.svg'].every((name) => names.includes(name)) ||
    !['.js', '.css'].every((ext) => names.some((name) => name.endsWith(ext)))
  ) {
    throw Error('压缩包内容与宝塔站点允许的静态文件不符，已取消上传')
  }
  console.log('已检查发布包', names.join(' '), zip.length + ' B')
  return zip
}

async function main() {
  const [action, ...args] = process.argv.slice(2)
  const dryFlag = args.length === 1 && args[0] === '--dry-run'
  const dry = dryFlag || process.env.npm_config_dry_run === 'true'
  if (
    !['pack', 'deploy', 'deploy-ip', 'ip-off', 'check', 'rollback'].includes(action) ||
    (args.length && !dryFlag)
  ) {
    throw Error('不支持的发布参数')
  }
  const env = existsSync('.env.bt.local') ? parseEnv(readFileSync('.env.bt.local', 'utf8')) : {}
  const ip = process.env.BT_PUBLIC_IP ?? env.BT_PUBLIC_IP ?? ''
  const opening = action === 'deploy-ip'
  if ((opening || ip) && !isIPv4(ip)) throw Error('请将 BT_PUBLIC_IP 配置为不含端口的公网 IPv4')
  if (action === 'pack') {
    loadRelease()
    if (ip) {
      writeFileSync('cnpool-ip.nginx.conf', template.replaceAll('__PUBLIC_IPV4__', ip))
      console.log('已单独生成 cnpool-ip.nginx.conf，仅供预览，不包含在静态包中')
    }
    return
  }
  const target = process.env.BT_SSH ?? env.BT_SSH ?? ''
  if (!/^(?:[\w.][\w.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(target)) {
    throw Error('请在 .env.bt.local 设置 BT_SSH=用户名@服务器地址 或 SSH 主机别名')
  }

  if (opening) console.log('计划启用的手机地址 http://' + ip + '/')
  if (opening && !dry && (process.env.BT_IP_READY ?? env.BT_IP_READY) !== 'yes') {
    throw Error('尚未启用公网 IP。确认备案与游戏接入条件后再设置 BT_IP_READY=yes')
  }
  const zip = action === 'deploy' || opening ? loadRelease() : Buffer.alloc(0)
  if (dry) {
    if (zip.length) console.log('SHA-256', createHash('sha256').update(zip).digest('hex'))
    console.log('本地预演完成，未连接服务器')
    return
  }

  // One SSH session for both the deployment script and archive. OpenSSH reads
  // passwords from the controlling terminal, never from the package stream.
  const script = readFileSync(new URL('./bt_site.py', import.meta.url))
  const settings = JSON.stringify({ template, ip: opening || action === 'check' ? ip : '' })
  const payload = Buffer.concat([Buffer.from(settings + '\n'), zip])
  const digest = createHash('sha256').update(payload).digest('hex')
  const command =
    'python3 -I -c "import sys; exec(sys.stdin.buffer.read(' +
    script.length +
    '))" ' +
    action +
    ' ' +
    digest
  console.log('宝塔单机站点', action, '· 如有密码提示，请直接在终端输入，输入时不回显')
  const result = spawnSync(
    'ssh',
    [
      '-T',
      '-o',
      'StrictHostKeyChecking=yes',
      '-o',
      'ConnectTimeout=15',
      '-o',
      'ServerAliveInterval=15',
      '-o',
      'ServerAliveCountMax=3',
      '-o',
      'ClearAllForwardings=yes',
      target,
      command,
    ],
    {
      input: Buffer.concat([script, payload]),
      stdio: ['pipe', 'pipe', 'inherit'],
      encoding: 'utf8',
    },
  )
  if (result.error) throw result.error
  let address
  for (const line of result.stdout.trim().split(/\r?\n/)) {
    if (line.startsWith('CNPOOL-IP ')) address = JSON.parse(line.slice(10))
    else if (line) console.log(line)
  }
  if (result.status !== 0) {
    throw Error('操作未确认成功。请核对上方提示，可用 npm run deploy:check 检查站点')
  }
  if (opening && address?.ip !== ip) throw Error('未确认 IP 入口已启用')
  if (address)
    console.log('本机访问公网入口校验通过，手机浏览器可打开 ' + (await verifyPublic(address)))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
