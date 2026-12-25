import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readLicence, tierFor } from './licence.js'

describe('readLicence', () => {
  it('reads Creative Commons licences by their code', () => {
    const cc = (path: string) => readLicence([`https://creativecommons.org${path}`])
    for (const path of ['/licenses/by/4.0/', '/licenses/by-sa/3.0/us/', '/publicdomain/zero/1.0/', '/publicdomain/mark/1.0/', '/licenses/publicdomain/']) {
      assert.equal(cc(path), 'open', path)
    }
    for (const path of ['/licenses/by-nc/4.0/', '/licenses/by-nd/4.0/', '/licenses/by-nc-sa/3.0/', '/licenses/by-nc-nd/4.0/', '/licenses/nc-sampling+/1.0/']) {
      assert.equal(cc(path), 'restricted', path)
    }
    assert.equal(readLicence(['http://www.creativecommons.org/licenses/BY-NC/2.0']), 'restricted')
  })

  it('reads an address without its scheme, and several in one field', () => {
    assert.equal(readLicence(['creativecommons.org/licenses/by-nc/3.0/']), 'restricted')
    assert.equal(readLicence(['//creativecommons.org/licenses/by/3.0/']), 'open')
    assert.equal(readLicence(['http://creativecommons.org/licenses/by/3.0/, http://creativecommons.org/licenses/by-nc/3.0/']), 'restricted')
  })

  it('reads rights statements', () => {
    assert.equal(readLicence(['http://rightsstatements.org/vocab/InC/1.0/']), 'restricted')
    assert.equal(readLicence(['http://rightsstatements.org/vocab/InC-EDU/1.0/']), 'restricted')
    assert.equal(readLicence(['http://rightsstatements.org/vocab/NoC-US/1.0/']), 'open')
    assert.equal(readLicence(['http://rightsstatements.org/vocab/UND/1.0/']), 'unknown')
  })

  it('does not take the words "public domain" in some other address for a licence', () => {
    assert.equal(readLicence(['https://example.com/publicdomain/zero/']), 'unknown')
    assert.equal(readLicence(['https://creativecommons.org.example.com/licenses/by/4.0/']), 'unknown')
    assert.equal(readLicence(['public domain']), 'unknown')
    assert.equal(readLicence([]), 'unknown')
  })

  it('lets the strictest of several count', () => {
    assert.equal(readLicence(['https://creativecommons.org/licenses/by/4.0/', 'http://rightsstatements.org/vocab/InC/1.0/']), 'restricted')
  })
})

describe('tierFor', () => {
  it('gives an undeclared item its channel tier only when trusted', () => {
    assert.equal(tierFor('unknown', 'clean', true), 'clean')
    assert.equal(tierFor('unknown', 'clean', false), 'grey')
    assert.equal(tierFor('unknown', 'grey', true), 'grey')
    assert.equal(tierFor('restricted', 'clean', true), 'grey')
    assert.equal(tierFor('open', 'grey', false), 'clean')
  })
})
