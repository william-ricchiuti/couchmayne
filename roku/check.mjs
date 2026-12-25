// Checks the Roku app without a Roku: `node roku/check.mjs` (Node 22.18+).
// It cannot compile BrightScript. It catches the slips a device would refuse
// (unknown functions, missing files, unbalanced blocks, reserved words) and runs schedule.brs,
// turned into JavaScript line by line, against the TypeScript original.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const read = (path) => readFileSync(root + path, 'utf8')
const problems = []
const expect = (ok, message) => ok || problems.push(message)
const pkgFile = (uri) => uri.replace('pkg:/', '')

/** Code of one line without its comment; string contents are blanked if asked. */
function code(line, keepStrings = false) {
  const parts = line.match(/"[^"]*"|'.*$|[^"']+/g) ?? []
  return parts
    .filter((p) => p[0] !== "'")
    .map((p) => (p[0] === '"' && !keepStrings ? '""' : p))
    .join('')
    .trim()
}

// ---- Manifest and images

const manifest = Object.fromEntries(
  read('manifest').split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
)
const IMAGE_SIZES = {
  mm_icon_focus_fhd: [540, 405],
  mm_icon_focus_hd: [290, 218],
  splash_screen_fhd: [1920, 1080],
  splash_screen_hd: [1280, 720],
  splash_screen_sd: [720, 480],
}
for (const [key, [w, h]] of Object.entries(IMAGE_SIZES)) {
  const file = root + pkgFile(manifest[key] ?? 'missing')
  if (!existsSync(file)) {
    problems.push(`manifest: ${key} has no file`)
    continue
  }
  const png = readFileSync(file)
  const size = [png.readUInt32BE(16), png.readUInt32BE(20)]
  expect(size[0] === w && size[1] === h, `manifest: ${key} is ${size.join('x')}, Roku asks for ${w}x${h}`)
}
for (const key of ['title', 'major_version', 'minor_version', 'build_version']) {
  expect(manifest[key], `manifest: ${key} is missing`)
}
expect(manifest.rsg_version === '1.3', 'manifest: rsg_version must be 1.3')
expect(existsSync(root + 'fonts/PixelifySans-OFL.txt'), 'fonts: the font may only ship with its licence text')
expect(manifest.ui_resolutions === 'fhd', 'manifest: the layout needs ui_resolutions=fhd')

// ---- BrightScript files

const BUILT_IN = new Set(['createobject', 'type', 'int', 'instr', 'lcase', 'chr', 'wait', 'parsejson', 'readasciifile'])
const SYNTAX = new Set(['if', 'and', 'or', 'not', 'mod', 'then', 'function', 'sub', 'return', 'while', 'in', 'to'])
// https://developer.roku.com/dev/docs/reserved-words
const RESERVED =
  /^(and|box|createobject|dim|each|else|elseif|end|endfunction|endif|endsub|endwhile|eval|exit|exitwhile|false|for|function|getglobalaa|getlastruncompileerror|getlastrunruntimeerror|goto|if|invalid|let|line_num|next|not|objfun|or|pos|print|rem|return|run|step|stop|sub|tab|then|to|true|type|while)$/i
const scripts = {}

for (const file of ['source', 'components'].flatMap((d) => readdirSync(root + d).map((f) => `${d}/${f}`))) {
  if (!file.endsWith('.brs')) continue
  const script = (scripts[file] = { defined: new Set(), called: new Set(), nodes: new Set(), observers: new Set() })
  const open = []
  let depth = 0
  read(file).split('\n').forEach((raw, i) => {
    const at = `${file}:${i + 1}`
    const line = code(raw)
    const opens = line.match(/^(sub|function|for|while)\b/i) ?? (/^if\b.*\bthen$/i.test(line) && ['', 'if'])
    const closes = line.match(/^end (sub|function|for|while|if)$/i)
    if (opens) open.push(opens[1].toLowerCase())
    if (closes) expect(open.pop() === closes[1].toLowerCase(), `${at}: "${line}" closes nothing`)

    const definition = line.match(/^(?:sub|function) (\w+)\((.*)\)/i)
    if (definition) script.defined.add(definition[1].toLowerCase())
    const assigned = line.match(/^(?:for (?:each )?)?(\w+)(?: = | in )/i)
    const parameters = definition ? [...definition[2].matchAll(/(\w+) as /gi)] : []
    for (const [, name] of [assigned, ...parameters].filter(Boolean)) {
      expect(!RESERVED.test(name), `${at}: "${name}" is a reserved word`)
    }
    const value = line.match(/(?:^|\bthen )return\b(.*)$/i)
    if (value) expect((open[0] === 'function') === (value[1] !== ''), `${at}: only a function returns a value, and it must`)
    expect(!raw.replace(/"[^"]*"/g, '').replace(/'.*/, '').includes('"'), `${at}: a string is not closed`)
    for (const c of line) depth += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0
    if (closes && open.length === 0) {
      expect(depth === 0, `${at}: brackets don't match above`)
      depth = 0
    }
    expect(!/[=!]=/.test(line), `${at}: BrightScript compares with = and <>`)
    expect(!/^const\b/i.test(line), `${at}: BrightScript has no const`)

    if (!definition) {
      for (const [, name] of line.matchAll(/(?<![.\w])(\w+)\(/g)) {
        if (!SYNTAX.has(name.toLowerCase())) script.called.add(name.toLowerCase())
      }
    }
    const full = code(raw, true)
    for (const [, id] of full.matchAll(/FindNode\("(\w+)"\)/gi)) script.nodes.add(id)
    for (const [, name] of full.matchAll(/(?:ObserveField\("\w+", |functionName = )"(\w+)"/gi)) script.observers.add(name)
    for (const [, path] of full.matchAll(/"pkg:\/([^"]+)"/g)) expect(existsSync(root + path), `${at}: no file ${path}`)
  })
  expect(open.length === 0, `${file}: ${open.at(-1)} is never closed`)
}

/** Every call must land on a built-in or on a function in one of the files compiled together. */
function checkCalls(where, files) {
  const defined = new Set(files.flatMap((f) => [...(scripts[f]?.defined ?? [])]))
  for (const f of files) {
    for (const name of scripts[f]?.called ?? []) {
      expect(BUILT_IN.has(name) || defined.has(name), `${where}: ${name}() in ${f} is not defined in its scripts`)
    }
  }
  return defined
}

// ---- Components

for (const file of readdirSync(root + 'components').filter((f) => f.endsWith('.xml'))) {
  const xml = read(`components/${file}`).replace(/<!--[\s\S]*?-->/g, '')
  const name = xml.match(/<component name="(\w+)"/)?.[1]
  expect(`${name}.xml` === file, `${file}: component is named ${name}`)

  const tags = []
  for (const [, end, tag, alone] of xml.matchAll(/<(\/?)(\w+)(?:"[^"]*"|[^">])*?(\/?)>/g)) {
    if (end) expect(tags.pop() === tag, `${file}: </${tag}> closes nothing`)
    else if (!alone) tags.push(tag)
  }
  expect(tags.length === 0, `${file}: <${tags.at(-1)}> is never closed`)

  const uris = [...xml.matchAll(/uri="pkg:\/([^"]+)"/gi)].map((m) => m[1])
  for (const uri of uris) expect(existsSync(root + uri), `${file}: no file ${uri}`)
  const included = uris.filter((u) => u.endsWith('.brs'))
  const defined = checkCalls(file, included)

  const ids = [...xml.matchAll(/\sid="(\w+)"/g)].map((m) => m[1])
  expect(new Set(ids).size === ids.length, `${file}: an id is used twice`)
  for (const f of included) {
    for (const id of scripts[f]?.nodes ?? []) expect(ids.includes(id), `${f}: no node "${id}" in ${file}`)
    for (const fn of scripts[f]?.observers ?? []) expect(defined.has(fn.toLowerCase()), `${f}: no function ${fn}`)
  }
  for (const [, color] of xml.matchAll(/color="([^"]*)"/gi)) {
    expect(/^0x[0-9A-F]{8}$/i.test(color), `${file}: color ${color} is not 0xRRGGBBAA`)
  }
}
checkCalls('source/', Object.keys(scripts).filter((f) => f.startsWith('source/')))

// ---- schedule.brs against schedule/src/index.ts

/** Only the plain statements schedule.brs uses; anything else fails to parse below. */
export function toJavaScript(brs) {
  const expr = (s) =>
    s
      .replace(/<>/g, '!=')
      .replace(/(?<![<>!=])=(?!=)/g, '==')
      .replace(/\bMOD\b/gi, '%')
      .replace(/\band\b/gi, '&&')
      .replace(/\bor\b/gi, '||')
      .replace(/\bnot\b/gi, '!')
      .replace(/\binvalid\b/gi, 'null')
      .replace(/\.Count\(\)/g, '.length')
  const statement = (s) => {
    const set = s.match(/^([\w.]+) = (.*)$/)
    if (set) return `${set[1].includes('.') ? '' : 'var '}${set[1]} = ${expr(set[2])}`
    return expr(s)
  }
  return brs
    .split('\n')
    .map((raw) => {
      const line = code(raw, true)
      let m
      if ((m = line.match(/^(?:sub|function) (\w+)\((.*?)\)(?: as \w+)?$/i))) return `function ${m[1]}(${m[2].replace(/ as \w+/gi, '')}) {`
      if (/^end (sub|function|if|for)$/i.test(line)) return '}'
      if ((m = line.match(/^if (.*?) then$/i))) return `if (${expr(m[1])}) {`
      if ((m = line.match(/^if (.*?) then (.*)$/i))) return `if (${expr(m[1])}) { ${statement(m[2])} }`
      if ((m = line.match(/^else if (.*?) then$/i))) return `} else if (${expr(m[1])}) {`
      if (/^else$/i.test(line)) return '} else {'
      if ((m = line.match(/^for each (\w+) in (.*)$/i))) return `for (var ${m[1]} of ${m[2]}) {`
      if ((m = line.match(/^for (\w+) = (.*) to (.*)$/i))) return `for (var ${m[1]} = ${expr(m[2])}; ${m[1]} <= ${expr(m[3])}; ${m[1]}++) {`
      return statement(line)
    })
    .join('\n')
}

let compared = 0
const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 18)) {
  problems.push(`Node ${process.version} can't read the TypeScript original; use 22.18 or newer`)
} else {
  const web = await import('../schedule/src/index.ts')
  const roku = new Function(`${toJavaScript(read('components/schedule.brs'))}\nreturn { nowPlaying }`)()
  const compare = (channel, epoch, now) => {
    // The epoch is passed resolved, so this holds with or without Channel.epoch in the original.
    const a = web.nowPlaying(channel, channel.epoch ?? epoch, now)
    const b = roku.nowPlaying(channel, epoch, now)
    const same =
      a.item.title === b.item.title &&
      a.item.durationSec === b.item.durationSec &&
      a.itemIndex === b.itemIndex &&
      a.offsetSec === b.offsetSec &&
      a.remainingSec === b.remainingSec &&
      a.next === b.nextItem
    compared++
    expect(same, `schedule: ${channel.name} at ${now} differs from the web app`)
  }

  const doc = JSON.parse(read('data/channels.json'))
  expect(Number.isInteger(doc.epoch) && doc.epoch > 0 && doc.epoch < 2 ** 31, 'data: epoch is not a 32-bit whole number')
  expect(doc.channels.some((c) => c.tier === 'clean'), 'data: no clean channel, the app would be empty')
  const start = doc.epoch
  for (const channel of [...doc.channels, { name: 'Empty', tier: 'clean', items: [] }]) {
    const loop = web.loopLengthSec(channel)
    let end = 0
    const times = [start, start - 1, start - loop, start + loop - 1, start + loop, start + 12345678, start - 7654321]
    for (const item of channel.items) times.push(start + (end += item.durationSec), start + end - 1)
    for (const now of times) {
      compare(channel, start, now)
      compare({ ...channel, epoch: start - 98765 }, start, now)
    }
    for (const item of channel.items) {
      expect(Number.isInteger(item.durationSec) && item.durationSec > 0, `data: ${item.title}: bad duration`)
    }
  }
}

if (problems.length > 0) {
  console.error([...new Set(problems)].slice(0, 40).join('\n'))
  process.exit(1)
}
console.log(`Roku app: files, calls and manifest fit together; schedule matches the web app at ${compared} moments.`)
console.log('Not checked here: whether it compiles and plays on a Roku.')
