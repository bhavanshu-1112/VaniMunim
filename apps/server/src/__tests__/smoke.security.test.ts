import { UserRoleSchema } from '@vanimunim/shared';

describe('server security smoke', () => {
  it('rejects unknown role values', () => {
    expect(() => UserRoleSchema.parse('admin')).toThrow();
  });
});
