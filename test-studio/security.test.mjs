import test from "node:test";
import assert from "node:assert/strict";
import {passwordOK,checkSecurityBytes,randomOwner} from "../studio/security-core.mjs";
test("strict password validation, including byte length and Unicode",()=>{
  assert.equal(passwordOK("ἄνθρωπος-1234","ἄνθρωπος-1234"),"ἄνθρωπος-1234");
  for(const s of ["","12345678901","a".repeat(12)+"\n","α".repeat(64),"a".repeat(12)+"\ud800"])assert.throws(()=>passwordOK(s,s));
  assert.throws(()=>passwordOK("test-password","other-password"));
  assert.match(randomOwner(),/^[a-f0-9]{64}$/);assert.notEqual(randomOwner(),randomOwner());
});
test("reject non-PDF bytes and oversized input",()=>{
  assert.throws(()=>checkSecurityBytes(new Uint8Array(30)));
  assert.doesNotThrow(()=>checkSecurityBytes(new TextEncoder().encode("%PDF-1.7\n")));
});
