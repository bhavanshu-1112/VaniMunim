import {
  ClientWsMessageSchema,
  ServerWsEventSchema,
  TOOL_ARG_SCHEMAS,
  ToolResultSchema,
} from '../index.js';

describe('shared zod contracts (tools + WS protocol)', () => {
  it('validates all 12 tool argument schemas and rejects invalid args', () => {
    expect(TOOL_ARG_SCHEMAS.find_customer.parse({ query: 'Sharma' })).toEqual({ query: 'Sharma' });
    expect(TOOL_ARG_SCHEMAS.find_item.parse({ query: 'chawal' })).toEqual({ query: 'chawal' });
    expect(TOOL_ARG_SCHEMAS.get_customer_balance.parse({ customer_id: 'c1' })).toEqual({
      customer_id: 'c1',
    });
    expect(TOOL_ARG_SCHEMAS.check_stock.parse({ item_id: 'i1' })).toEqual({ item_id: 'i1' });
    expect(
      TOOL_ARG_SCHEMAS.propose_credit_sale.parse({
        customer_ref: 'Sharma',
        lines: [{ item_ref: 'chawal', quantity: 2 }],
      }),
    ).toBeDefined();
    expect(
      TOOL_ARG_SCHEMAS.propose_payment_received.parse({
        customer_ref: 'Verma',
        amount_rupees: 500,
      }),
    ).toBeDefined();
    expect(
      TOOL_ARG_SCHEMAS.propose_stock_update.parse({
        item_ref: 'chawal',
        delta: 10,
        reason: 'restock',
      }),
    ).toBeDefined();
    expect(
      TOOL_ARG_SCHEMAS.revise_proposal.parse({
        proposal_id: 'wf-1',
        patch: { lines: [{ item_ref: 'cheeni', quantity: 3 }] },
      }),
    ).toBeDefined();
    expect(TOOL_ARG_SCHEMAS.confirm_proposal.parse({ proposal_id: 'wf-1' })).toBeDefined();
    expect(TOOL_ARG_SCHEMAS.cancel_proposal.parse({ proposal_id: 'wf-1' })).toBeDefined();
    expect(TOOL_ARG_SCHEMAS.undo_transaction.parse({})).toEqual({});
    expect(TOOL_ARG_SCHEMAS.get_daily_summary.parse({})).toEqual({});

    expect(() =>
      TOOL_ARG_SCHEMAS.propose_credit_sale.parse({
        customer_ref: 'Sharma',
        lines: [{ item_ref: 'chawal', quantity: -5 }],
      }),
    ).toThrow();
  });

  it('round-trips ToolResultSchema and WS schemas', () => {
    const res = ToolResultSchema.parse({
      ok: true,
      data: { total_paise: 18000 },
      speakable: 'Likh diya',
      lang_hint: 'hinglish',
      state: 'COMMITTED',
    });
    expect(res.ok).toBe(true);

    const clientMsg = ClientWsMessageSchema.parse({ type: 'text_input', text: 'Sharma ji' });
    expect(clientMsg.type).toBe('text_input');

    const serverEvt = ServerWsEventSchema.parse({
      type: 'agent_status',
      status: 'LISTENING',
    });
    expect(serverEvt.type).toBe('agent_status');
  });
});
