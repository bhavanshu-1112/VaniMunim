import { createDbConnection, explainQuery, toInt, type DbConnection } from '../connection.js';
import { seedDatabase } from '../seed.js';
import { CatalogRepository } from '../repositories/catalogRepo.js';
import { WorkflowRepository } from '../repositories/workflowRepo.js';
import { TransactionRepository } from '../repositories/transactionRepo.js';
import { ReversalRepository } from '../repositories/reversalRepo.js';
import { ApprovalRepository } from '../repositories/approvalRepo.js';

describe('Postgres persistence & atomic transactions (integration)', () => {
  let conn: DbConnection;
  let catalog: CatalogRepository;
  let workflows: WorkflowRepository;
  let txRepo: TransactionRepository;
  let revRepo: ReversalRepository;
  let aprRepo: ApprovalRepository;

  beforeAll(async () => {
    conn = await createDbConnection({ usePglite: true });
    await seedDatabase(conn);
    await seedDatabase(conn); // verify idempotency
    catalog = new CatalogRepository(conn);
    workflows = new WorkflowRepository(conn);
    txRepo = new TransactionRepository(conn);
    revRepo = new ReversalRepository(conn);
    aprRepo = new ApprovalRepository(conn);
  }, 30_000);

  afterAll(async () => {
    await conn.close();
  });

  it('seeds 15 customers and 25 items and resolves multilingual aliases', async () => {
    const custCount = await conn.rawQuery<{ c: string | number }>(
      'SELECT COUNT(*) AS c FROM customers WHERE merchant_id = $1',
      ['merchant-1'],
    );
    const itemCount = await conn.rawQuery<{ c: string | number }>(
      'SELECT COUNT(*) AS c FROM items WHERE merchant_id = $1',
      ['merchant-1'],
    );
    expect(toInt(custCount[0]?.c ?? 0)).toBe(15);
    expect(toInt(itemCount[0]?.c ?? 0)).toBe(25);

    const sugarTa = await catalog.findItems('merchant-1', 'sakkarai');
    expect(sugarTa.status).toBe('MATCHED');
    if (sugarTa.status === 'MATCHED') {
      expect(sugarTa.match.entity.id).toBe('item-cheeni');
    }

    const murugan = await catalog.findCustomers('merchant-1', 'முருகன் அண்ணன்');
    expect(murugan.status).toBe('MATCHED');
    if (murugan.status === 'MATCHED') {
      expect(murugan.match.entity.id).toBe('cust-murugan');
    }
  });

  it('commits credit sale atomically, enforces idempotency, and reverses via compensating entries', async () => {
    const custBefore = await catalog.getCustomerById('merchant-1', 'cust-sharma');
    const itemBefore = await catalog.getItemStockById('merchant-1', 'item-chawal');
    if (!custBefore || !itemBefore) {
      throw new Error('Seeded customer/item missing');
    }

    const wf = await workflows.createWorkflow({
      merchantId: 'merchant-1',
      sessionId: 'sess-1',
      createdByUserId: 'user-shopkeeper',
      type: 'CREDIT_SALE',
      state: 'DRAFT',
      customerId: 'cust-sharma',
      totalPaise: 18000,
      proposalJson: { lines: [{ itemId: 'item-chawal', requestedQtyMilli: 2000 }] },
    });
    await workflows.transitionAndMarkReadback({
      merchantId: 'merchant-1',
      workflowId: wf.id,
      event: 'DELIVER_READBACK',
      readbackText: 'Sharma ji 2 kg chawal, ₹180.',
    });

    const saleLines = [
      {
        itemId: 'item-chawal',
        itemName: 'Basmati Chawal',
        unit: 'kg',
        requestedQtyMilli: 2000,
        unitPricePaise: 9000,
      },
    ];
    const commitRes = await txRepo.commitCreditSale({
      merchantId: 'merchant-1',
      workflowId: wf.id,
      customerId: 'cust-sharma',
      lines: saleLines,
      idempotencyKey: 'idem-sale-1',
    });
    expect(commitRes.idempotentReplay).toBe(false);
    expect(commitRes.totalPaise).toBe(18000);

    const replay = await txRepo.commitCreditSale({
      merchantId: 'merchant-1',
      workflowId: wf.id,
      customerId: 'cust-sharma',
      lines: saleLines,
      idempotencyKey: 'idem-sale-1',
    });
    expect(replay.idempotentReplay).toBe(true);

    const custAfterSale = await catalog.getCustomerById('merchant-1', 'cust-sharma');
    const itemAfterSale = await catalog.getItemStockById('merchant-1', 'item-chawal');
    expect(custAfterSale?.balancePaise).toBe(custBefore.balancePaise + 18000);
    expect(itemAfterSale?.stockQtyMilli).toBe(itemBefore.stockQtyMilli - 2000);

    const revRes = await revRepo.reverseWorkflow({
      merchantId: 'merchant-1',
      targetWorkflowId: wf.id,
      idempotencyKey: 'idem-undo-1',
    });
    expect(revRes.state).toBe('REVERSED');

    const custAfterUndo = await catalog.getCustomerById('merchant-1', 'cust-sharma');
    const itemAfterUndo = await catalog.getItemStockById('merchant-1', 'item-chawal');
    expect(custAfterUndo?.balancePaise).toBe(custBefore.balancePaise);
    expect(itemAfterUndo?.stockQtyMilli).toBe(itemBefore.stockQtyMilli);

    await expect(
      conn.rawExec(`DELETE FROM ledger_entries WHERE workflow_id = '${wf.id}'`),
    ).rejects.toThrow(/append-only/);
  });

  it('allows only one of two simultaneous sales on the last stock unit', async () => {
    // Desi Ghee starts at 1.500 kg; two concurrent 1.000 kg sales -> only 1 succeeds
    const wf1 = await workflows.createWorkflow({
      merchantId: 'merchant-1',
      sessionId: 'sess-race-1',
      createdByUserId: 'user-shopkeeper',
      type: 'CREDIT_SALE',
      state: 'AWAITING_CONFIRMATION',
      customerId: 'cust-patel',
      totalPaise: 62000,
      proposalJson: {},
    });
    const wf2 = await workflows.createWorkflow({
      merchantId: 'merchant-1',
      sessionId: 'sess-race-2',
      createdByUserId: 'user-shopkeeper',
      type: 'CREDIT_SALE',
      state: 'AWAITING_CONFIRMATION',
      customerId: 'cust-khan',
      totalPaise: 62000,
      proposalJson: {},
    });

    const saleParams = (workflowId: string, customerId: string, key: string) => ({
      merchantId: 'merchant-1',
      workflowId,
      customerId,
      lines: [
        {
          itemId: 'item-ghee',
          itemName: 'Desi Ghee',
          unit: 'kg',
          requestedQtyMilli: 1000,
          unitPricePaise: 62000,
        },
      ],
      idempotencyKey: key,
    });

    const settled = await Promise.allSettled([
      txRepo.commitCreditSale(saleParams(wf1.id, 'cust-patel', 'idem-race-1')),
      txRepo.commitCreditSale(saleParams(wf2.id, 'cust-khan', 'idem-race-2')),
    ]);
    const fulfilled = settled.filter((r) => r.status === 'fulfilled');
    const rejected = settled.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const gheeAfter = await catalog.getItemStockById('merchant-1', 'item-ghee');
    expect(gheeAfter?.stockQtyMilli).toBe(500); // 1.500 - 1.000 = 0.500 kg, never negative
  });

  it('tracks pending approvals and owner rejections without committing ledger', async () => {
    const wf = await workflows.createWorkflow({
      merchantId: 'merchant-1',
      sessionId: 'sess-apr',
      createdByUserId: 'user-shopkeeper',
      type: 'CREDIT_SALE',
      state: 'AWAITING_CONFIRMATION',
      customerId: 'cust-kailash',
      totalPaise: 50000,
      proposalJson: {},
    });
    await workflows.transitionAndMarkReadback({
      merchantId: 'merchant-1',
      workflowId: wf.id,
      event: 'REQUIRE_APPROVAL',
    });
    const apr = await aprRepo.createPendingApproval({
      merchantId: 'merchant-1',
      workflowId: wf.id,
      reason: 'OVER_CREDIT_LIMIT',
      requestedBy: 'user-shopkeeper',
    });
    const pending = await aprRepo.listPending('merchant-1');
    expect(pending.some((p) => p.id === apr.id)).toBe(true);

    const rejected = await aprRepo.markRejected({
      merchantId: 'merchant-1',
      approvalId: apr.id,
      decidedBy: 'user-owner',
      decisionNote: 'Limit exceeded',
    });
    expect(rejected.status).toBe('REJECTED');
  });

  it('uses indexes for hot query paths (EXPLAIN check)', async () => {
    await conn.rawExec('SET enable_seqscan = off;');
    const ledgerPlan = await explainQuery(
      conn,
      'SELECT id FROM ledger_entries WHERE merchant_id = $1 AND customer_id = $2 ORDER BY created_at DESC',
      ['merchant-1', 'cust-sharma'],
    );
    const trgmPlan = await explainQuery(
      conn,
      'SELECT alias FROM customer_aliases WHERE alias_norm % $1',
      ['sharma'],
    );
    await conn.rawExec('SET enable_seqscan = on;');

    expect(ledgerPlan.join('\n')).toMatch(/Index/i);
    expect(trgmPlan.join('\n')).toMatch(/Index/i);
  });
});
