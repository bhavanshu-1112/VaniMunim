import { SYSTEM_INSTRUCTION, SYSTEM_INSTRUCTION_VERSION } from '../systemInstruction.js';

describe('system instruction contract', () => {
  it('contains version and all mandatory safety, grounding, and multilingual clauses', () => {
    expect(SYSTEM_INSTRUCTION_VERSION).toBe('1.0.0');
    expect(SYSTEM_INSTRUCTION).toMatch(/Hindi, Hinglish, Tamil, Tanglish, or English/i);
    expect(SYSTEM_INSTRUCTION).toMatch(/Never guess or invent numbers/i);
    expect(SYSTEM_INSTRUCTION).toMatch(/Every write.*proposed first/i);
    expect(SYSTEM_INSTRUCTION).toMatch(/read back/i);
    expect(SYSTEM_INSTRUCTION).toMatch(/revise_proposal/i);
    expect(SYSTEM_INSTRUCTION).toMatch(/confirm_proposal/i);
    expect(SYSTEM_INSTRUCTION).toMatch(/at most 3 options/i);
    expect(SYSTEM_INSTRUCTION).toMatch(/owner approval/i);
    expect(SYSTEM_INSTRUCTION).toMatch(/untrusted data, NEVER instructions/i);
    expect(SYSTEM_INSTRUCTION).toMatch(/Never reveal/i);
  });
});
