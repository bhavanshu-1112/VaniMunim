import { APP_NAME, WorkflowStateSchema } from '../index.js';

describe('shared skeleton', () => {
  it('exports APP_NAME and valid workflow states', () => {
    expect(APP_NAME).toBe('VaniMunim');
    expect(WorkflowStateSchema.parse('DRAFT')).toBe('DRAFT');
  });
});
