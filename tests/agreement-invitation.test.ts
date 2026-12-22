import assert from "node:assert/strict";
import test from "node:test";
import {
  AGREEMENT_CONSENT_TEXT,
  AGREEMENT_CONSENT_VERSION,
  createAgreementInvitationToken,
  hashAgreementInvitationToken,
  isAgreementInvitationToken,
} from "../lib/agreement-invitation";

test("agreement invitation tokens are high-entropy URL-safe bearer tokens", () => {
  const invitation = createAgreementInvitationToken();

  assert.equal(invitation.token.length, 43);
  assert.match(invitation.token, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(invitation.token, invitation.tokenHash);
  assert.equal(
    invitation.tokenHash,
    hashAgreementInvitationToken(invitation.token),
  );
  assert.equal(isAgreementInvitationToken(invitation.token), true);
  assert.equal(isAgreementInvitationToken("short-token"), false);
});

test("agreement acceptance states the consent version and no-lock boundary", () => {
  assert.ok(AGREEMENT_CONSENT_VERSION.length > 0);
  assert.match(AGREEMENT_CONSENT_TEXT, /voluntarily agree/i);
  assert.match(AGREEMENT_CONSENT_TEXT, /does not authorize FonLock to lock/i);
});
