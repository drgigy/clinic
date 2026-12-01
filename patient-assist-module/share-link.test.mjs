import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {compactToken,expandToken,shortPatientLink} from './share-link.mjs';

test('short links preserve all 256 bits and the original backend/draft identity',()=>{
  for(let i=0;i<1000;i++){
    const hex=randomBytes(32).toString('hex'),code=compactToken(hex);
    assert.equal(code.length,43);assert.equal(expandToken(code),hex);
    const url=new URL(shortPatientLink('https://neuroclinic.woyz.in/patient-assist.html#'+hex));
    assert.equal(url.pathname,'/p.html');assert.equal(url.search,'');
    assert.equal(expandToken(url.hash.slice(1)),hex);
  }
});
test('malformed, noncanonical and foreign links are rejected',()=>{
  for(const code of ['','123','A'.repeat(42),'A'.repeat(44),'A'.repeat(42)+'B','/'.repeat(43)])assert.throws(()=>expandToken(code));
  assert.throws(()=>compactToken('269901'));
  assert.throws(()=>shortPatientLink('https://example.com/patient-assist.html#'+'a'.repeat(64)));
});
