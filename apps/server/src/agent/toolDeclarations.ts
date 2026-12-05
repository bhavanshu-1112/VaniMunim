import { Type, type FunctionDeclaration } from '@google/genai';

export const GEMINI_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'find_customer',
    description: 'Search customers by name or multilingual alias (Hindi/Hinglish/Tamil/English).',
    parameters: {
      type: Type.OBJECT,
      properties: { query: { type: Type.STRING, description: 'Customer name or alias query' } },
      required: ['query'],
    },
  },
  {
    name: 'find_item',
    description: 'Search inventory items by name or multilingual alias.',
    parameters: {
      type: Type.OBJECT,
      properties: { query: { type: Type.STRING, description: 'Item name or alias query' } },
      required: ['query'],
    },
  },
  {
    name: 'get_customer_balance',
    description: 'Fetch exact current udhaar balance and credit limit for a customer_id.',
    parameters: {
      type: Type.OBJECT,
      properties: { customer_id: { type: Type.STRING } },
      required: ['customer_id'],
    },
  },
  {
    name: 'check_stock',
    description: 'Check current stock quantity and reorder status for an item_id.',
    parameters: {
      type: Type.OBJECT,
      properties: { item_id: { type: Type.STRING } },
      required: ['item_id'],
    },
  },
  {
    name: 'propose_credit_sale',
    description:
      'Create a read-back proposal for an udhaar credit sale (optionally with stock adjustments).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customer_ref: { type: Type.STRING },
        lines: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              item_ref: { type: Type.STRING },
              quantity: { type: Type.NUMBER },
            },
            required: ['item_ref', 'quantity'],
          },
        },
        note: { type: Type.STRING },
        allow_duplicate: { type: Type.BOOLEAN },
        stock_adjustments: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              item_ref: { type: Type.STRING },
              delta: { type: Type.NUMBER },
              reason: { type: Type.STRING },
            },
            required: ['item_ref', 'delta', 'reason'],
          },
        },
      },
      required: ['customer_ref', 'lines'],
    },
  },
  {
    name: 'propose_payment_received',
    description: 'Create a read-back proposal for a payment received (jama) from a customer.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customer_ref: { type: Type.STRING },
        amount_rupees: { type: Type.NUMBER },
        note: { type: Type.STRING },
      },
      required: ['customer_ref', 'amount_rupees'],
    },
  },
  {
    name: 'propose_stock_update',
    description: 'Create a read-back proposal to add or adjust inventory stock.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        item_ref: { type: Type.STRING },
        delta: { type: Type.NUMBER },
        reason: { type: Type.STRING },
      },
      required: ['item_ref', 'delta', 'reason'],
    },
  },
  {
    name: 'revise_proposal',
    description: 'Modify an open proposal when the user corrects quantities, items, or amounts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        proposal_id: { type: Type.STRING },
        patch: {
          type: Type.OBJECT,
          properties: {
            customer_ref: { type: Type.STRING },
            amount_rupees: { type: Type.NUMBER },
            note: { type: Type.STRING },
            lines: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  item_ref: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                },
                required: ['item_ref', 'quantity'],
              },
            },
          },
        },
      },
      required: ['proposal_id', 'patch'],
    },
  },
  {
    name: 'confirm_proposal',
    description:
      'Confirm and commit (or submit for owner approval) an open proposal after user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: { proposal_id: { type: Type.STRING } },
      required: ['proposal_id'],
    },
  },
  {
    name: 'cancel_proposal',
    description: 'Cancel an open proposal when the user declines or cancels.',
    parameters: {
      type: Type.OBJECT,
      properties: { proposal_id: { type: Type.STRING } },
      required: ['proposal_id'],
    },
  },
  {
    name: 'undo_transaction',
    description:
      'Propose reversing the latest (or specified) committed transaction within the undo window.',
    parameters: {
      type: Type.OBJECT,
      properties: { workflow_id: { type: Type.STRING } },
    },
  },
  {
    name: 'get_daily_summary',
    description: 'Fetch today total committed credit sales and payments received.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
];
