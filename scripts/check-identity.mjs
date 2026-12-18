import { existsSync, readFileSync } from 'node:fs'

// Independent spelling check. A strategic rewrite must not redefine the brand.
const organization = 'Multiverse Collective'
const signature = ['Weile', 'Architect, ' + organization]
const root = new URL('../', import.meta.url)

function check(condition, message) {
  if (!condition) {
    console.error(message)
    process.exit(1)
  }
}

function checkNames(text, source) {
  // Review apparent proper names. Ordinary phrases such as "your Collective
  // Badge" are not organization names. The signature is checked separately.
  for (const match of text.matchAll(/\b(?:[A-Z][A-Za-z]+|multiverse)[ \t]+(?:Collective|COLLECTIVE|collective)\b/g)) {
    check([organization, organization.toUpperCase(), 'the Collective', 'The Collective'].includes(match[0]),
      source + ': verify organization spelling against IDENTITY.md.')
  }
}

const args = process.argv.slice(2)
check(!args.length || (args.length === 1 && args[0] === '--architect'),
  'Usage: node scripts/check-identity.mjs [--architect]')
const identity = readFileSync(new URL('IDENTITY.md', root), 'utf8').replaceAll('\r\n', '\n')
check(identity.startsWith('# ' + organization + '\n') &&
  identity.includes('\n' + signature.join('\n') + '\n') &&
  ['Multiverse Console', 'Multiverse Live'].every(name => identity.includes('**' + name + '**')),
  'IDENTITY.md: expected fixed project, product names and signature.')
checkNames(identity, 'IDENTITY.md')

if (args.length) {
  // One rendered message per invocation. Keep its contents out of logs.
  check(!process.stdin.isTTY, 'Supply the rendered message on standard input.')
  const text = readFileSync(0, 'utf8')
  checkNames(text, 'Message')
  check(!/\bputopia\b/i.test(text), 'Message: internal identifier in public copy.')
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const index = lines.indexOf(signature[0])
  check(index >= 2 && lines[index + 1] === signature[1] &&
    lines.filter(line => /^architect\s*,/i.test(line)).length === 1 &&
    lines.lastIndexOf(signature[0]) === index,
    'Message: expected subject, body and one exact Weile signature. Hold for review.')
  console.log('Architect signature checked. No email sent or authorized.')
} else {
  const foundation = 'docs/project-foundation.zh.md'
  const required = ['AGENTS.md', 'README.md', 'OUTREACH.md', foundation]
  check(identity.includes('](' + foundation + ')'), 'IDENTITY.md: missing foundation link.')
  const imports = readFileSync(new URL('CLAUDE.md', root), 'utf8').split(/\r?\n/)
  check(['@IDENTITY.md', '@' + foundation, '@AGENTS.md'].every((line, i) => imports[i] === line),
    'CLAUDE.md: import identity, foundation and project instructions in order.')
  const drafts = [
    'docs/product/multiverse-collective.zh.md', 'docs/product/parallel-world-entertainment-system.zh.md',
    'docs/investor-product-overview.zh.md', 'docs/investor-deck-copy.zh.md',
    'docs/pitch/entertainment-system-positioning.md', 'multiverse-live/README.md',
  ]
  for (const path of [...required, ...drafts]) {
    const file = new URL(path, root)
    if (drafts.includes(path) && !existsSync(file)) continue
    const text = readFileSync(file, 'utf8').replaceAll('\r\n', '\n').split('## 历史资料 · Archive')[0]
    if (required.includes(path)) {
      check(text.includes(organization), path + ': missing project name.')
      const link = path === foundation ? '../IDENTITY.md' : 'IDENTITY.md'
      const start = text.indexOf('](' + link + ')')
      check(start >= 0, path + ': missing identity link.')
      if (path !== foundation) {
        check(text.indexOf('](' + foundation + ')') > start, path + ': link the foundation after identity.')
      } else {
        check(text.startsWith('# 项目基石｜' + organization + '\n') &&
          ['Multiverse Console', 'Multiverse Live'].every(name => text.includes(name)),
          path + ': verify project and product names.')
      }
    }
    checkNames(text, path)
  }
  console.log('Project identity checked.')
}
