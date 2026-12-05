import { APP_NAME } from '@vanimunim/shared';

describe('web unit smoke', () => {
  it('loads shared APP_NAME', () => {
    expect(APP_NAME).toBe('VaniMunim');
  });
});
