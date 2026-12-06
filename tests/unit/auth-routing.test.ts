import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getDefaultPortalPath, getPostLoginPath } from '../../frontend/src/lib/auth-routing.js';

describe('role-aware portal routing', () => {
  it('routes each role to its own landing page', () => {
    assert.equal(getDefaultPortalPath('ADMIN'), '/app/admin/users');
    assert.equal(getDefaultPortalPath('RED_CROSS_STAFF'), '/app/dashboard');
    assert.equal(getDefaultPortalPath('HOSPITAL_STAFF'), '/app/medical');
    assert.equal(getDefaultPortalPath('REGISTERED_DONOR'), '/app/donor');
  });

  it('does not send a hospital user to a route they cannot access', () => {
    assert.equal(getPostLoginPath('HOSPITAL_STAFF', '/app/dashboard'), '/app/medical');
    assert.equal(
      getPostLoginPath('HOSPITAL_STAFF', '/app/confirm-bag?scan=BAG-2026-000001'),
      '/app/confirm-bag?scan=BAG-2026-000001',
    );
  });

  it('ignores protected-route redirects for unrelated roles', () => {
    assert.equal(getPostLoginPath('REGISTERED_DONOR', '/app/admin/users'), '/app/donor');
    assert.equal(getPostLoginPath('RED_CROSS_STAFF', '/app/admin/users'), '/app/dashboard');
  });
});
