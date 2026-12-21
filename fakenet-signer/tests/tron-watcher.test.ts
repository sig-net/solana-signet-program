import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  parseSolidifiedBlock,
  parseTransactionInfo,
  type SolidifiedBlock,
  type TronReader,
  type TronReceipt,
} from '../src/modules/tron/TronClient';
import {
  isWindowClosed,
  MAX_WALK_SPAN,
  TronSolidityCache,
  TronSolidityView,
} from '../src/modules/tron/TronExpiry';
import {
  tronExecutionOutcome,
  tronExecutionResult,
} from '../src/modules/tron/TronVerdicts';
import {
  TronWatcher,
  type TronOutcomeKind,
  type TronWatch,
} from '../src/modules/tron/TronWatcher';

const FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures/tron/nile'
);
function fixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(FIXTURES, `${name}.json`), 'utf8'));
}

function must<T>(value: T | null | undefined, what: string): T {
  assert.ok(value !== null && value !== undefined, `${what} is absent`);
  return value;
}

const BLOCK_95 = must(
  parseSolidifiedBlock(fixture('solid-block-71896095')),
  'block 71896095'
);
const BLOCK_96 = must(
  parseSolidifiedBlock(fixture('solid-block-71896096')),
  'block 71896096'
);
const INCLUDED_TXID =
  'b4e8076ad07087c23b857a4649686954f235b57425bce5205295a5f5e9274e88';
const ABSENT_TXID = 'ab'.repeat(32);
const SLOT_MS = 3_000n;

function nileReader(
  head: bigint,
  receipts: Map<string, TronReceipt> = new Map()
): TronReader & { blockReads: bigint[] } {
  const blockReads: bigint[] = [];
  const block = (number: bigint): SolidifiedBlock | null => {
    if (number > head) return null;
    if (number === BLOCK_95.number) return BLOCK_95;
    if (number === BLOCK_96.number) return BLOCK_96;
    return {
      number,
      timestamp: BLOCK_95.timestamp + (number - BLOCK_95.number) * SLOT_MS,
      refSlice: new Uint8Array(8),
      txids: [],
    };
  };
  return {
    blockReads,
    getTransactionInfoSolidity: async (txid) => receipts.get(txid) ?? null,
    getNowBlockSolidity: async () => must(block(head), 'the head'),
    getBlockSolidity: async (number) => {
      blockReads.push(number);
      return block(number);
    },
  };
}

const REFERENCED_95 = {
  refBlockBytes: Uint8Array.from([0x0c, 0x1f]),
  refBlockHash: Uint8Array.from(Buffer.from('1de35fa4b5b31af5', 'hex')),
};

const REFERENCED_100_BLOCK = 71_896_100n;
const REFERENCED_100 = {
  refBlockBytes: Uint8Array.from([0x0c, 0x24]),
  refBlockHash: new Uint8Array(8),
};
const LATE_EXPIRATION = BLOCK_95.timestamp + 11n * SLOT_MS;
const LATE_BOUNDARY = 71_896_106n;
const LATE_HEAD = 71_896_110n;

const SUCCESS_RECEIPT = must(
  parseTransactionInfo(fixture('receipt-success')),
  'the success receipt'
);

function receipt(fields: Partial<TronReceipt>): TronReceipt {
  return { ...SUCCESS_RECEIPT, ...fields };
}

const FAILURE_MEMBERS = [
  'FAILED',
  'REVERT',
  'BAD_JUMP_DESTINATION',
  'OUT_OF_MEMORY',
  'PRECOMPILED_CONTRACT',
  'STACK_TOO_SMALL',
  'STACK_TOO_LARGE',
  'ILLEGAL_OPERATION',
  'STACK_OVERFLOW',
  'OUT_OF_ENERGY',
  'OUT_OF_TIME',
  'JVM_STACK_OVER_FLOW',
  'UNKNOWN',
  'TRANSFER_FAILED',
  'INVALID_CODE',
];

test('Tron receipts classify every vendor member in both carriers, as the MPC does', () => {
  const cases: [string, 'succeeded' | 'failed'][] = [
    ['SUCESS', 'succeeded'],
    ['SUCCESS', 'succeeded'],
    ...FAILURE_MEMBERS.map((value): [string, 'failed'] => [value, 'failed']),
  ];
  for (const [value, expected] of cases) {
    assert.equal(tronExecutionResult({ result: value }), expected, value);
    assert.equal(tronExecutionResult({ receiptResult: value }), expected);
  }
  assert.equal(
    tronExecutionResult({ result: 'REVERT', receiptResult: 'SUCCESS' }),
    'failed'
  );
});

test('an unset, unknown or missing Tron result attests nothing (keep polling)', () => {
  assert.throws(
    () => tronExecutionResult({ receiptResult: 'DEFAULT' }),
    /unset/
  );
  assert.throws(
    () => tronExecutionResult({ receiptResult: 'WEIRD' }),
    /unclassifiable/
  );
  assert.throws(() => tronExecutionResult({}), /no execution result/);
});

const BOOL_SCHEMA = new TextEncoder().encode(
  '[{"name":"success","type":"bool"}]'
);
const EMPTY = new Uint8Array(0);
const VERSION_BYTES = [0, 0];

function abiBool(value: boolean): Uint8Array {
  const word = new Uint8Array(32);
  word[31] = value ? 1 : 0;
  return word;
}

test('a Tron success attests contractResult[0] serialised as an EVM output, a failure an empty one', () => {
  assert.deepEqual(
    tronExecutionOutcome(
      { receiptResult: 'SUCCESS', contractResult: [abiBool(false)] },
      BOOL_SCHEMA,
      true
    ),
    { kind: 'executed', output: Uint8Array.from([...VERSION_BYTES, 0]) }
  );
  assert.deepEqual(
    tronExecutionOutcome(
      { receiptResult: 'SUCCESS', contractResult: [abiBool(true)] },
      BOOL_SCHEMA,
      true
    ),
    { kind: 'executed', output: Uint8Array.from([...VERSION_BYTES, 1]) }
  );
  assert.deepEqual(
    tronExecutionOutcome(
      { receiptResult: 'SUCCESS', contractResult: [] },
      EMPTY,
      true
    ),
    { kind: 'executed', output: Uint8Array.from(VERSION_BYTES) }
  );
  assert.deepEqual(
    tronExecutionOutcome(
      { receiptResult: 'SUCCESS', contractResult: [EMPTY] },
      EMPTY,
      true
    ),
    { kind: 'executed', output: Uint8Array.from(VERSION_BYTES) }
  );
  assert.deepEqual(
    tronExecutionOutcome(
      { result: 'REVERT', contractResult: [abiBool(true)] },
      BOOL_SCHEMA,
      true
    ),
    { kind: 'failed' }
  );
  assert.deepEqual(
    tronExecutionOutcome(
      { receiptResult: 'OUT_OF_ENERGY', contractResult: [] },
      BOOL_SCHEMA,
      true
    ),
    { kind: 'failed' }
  );
});

test('a Tron success parks where the MPC parks it', () => {
  for (const [name, receipt, schema] of [
    [
      'return data with an empty schema',
      { receiptResult: 'SUCCESS', contractResult: [abiBool(false)] },
      EMPTY,
    ],
    [
      'a schema without return data',
      { receiptResult: 'SUCCESS', contractResult: [] },
      BOOL_SCHEMA,
    ],
    [
      'a schema with empty return data',
      { receiptResult: 'SUCCESS', contractResult: [EMPTY] },
      BOOL_SCHEMA,
    ],
    [
      'undecodable return data',
      { receiptResult: 'SUCCESS', contractResult: [Uint8Array.from([0, 0])] },
      BOOL_SCHEMA,
    ],
    [
      'a non-canonical bool word',
      {
        receiptResult: 'SUCCESS',
        contractResult: [new Uint8Array(32).fill(2)],
      },
      BOOL_SCHEMA,
    ],
  ] as const) {
    assert.equal(
      tronExecutionOutcome(receipt, schema, true).kind,
      'parked',
      name
    );
  }
  assert.equal(
    tronExecutionOutcome(
      { receiptResult: 'SUCCESS', contractResult: [] },
      BOOL_SCHEMA,
      false
    ).kind,
    'parked'
  );
});

test('only the first contractResult element is the output', () => {
  assert.deepEqual(
    tronExecutionOutcome(
      {
        receiptResult: 'SUCCESS',
        contractResult: [abiBool(true), abiBool(false)],
      },
      BOOL_SCHEMA,
      true
    ),
    { kind: 'executed', output: Uint8Array.from([...VERSION_BYTES, 1]) }
  );
});

test('the recorded Nile responses parse as the MPC reads them', () => {
  assert.equal(parseTransactionInfo(fixture('receipt-pending')), null);
  assert.equal(
    SUCCESS_RECEIPT.id,
    '24157817b0db1a156e7244d4417cbd7303f32b06449fcbad739f124b6b8e4c82'
  );
  assert.equal(SUCCESS_RECEIPT.blockNumber, 71_896_097n);
  assert.equal(SUCCESS_RECEIPT.result, undefined);
  assert.equal(SUCCESS_RECEIPT.receiptResult, 'SUCCESS');
  assert.equal(tronExecutionResult(SUCCESS_RECEIPT), 'succeeded');
  assert.deepEqual(SUCCESS_RECEIPT.contractResult, [abiBool(false)]);
  assert.deepEqual(tronExecutionOutcome(SUCCESS_RECEIPT, BOOL_SCHEMA, true), {
    kind: 'executed',
    output: Uint8Array.from([...VERSION_BYTES, 0]),
  });
  assert.deepEqual(parseTransactionInfo({ id: 'AB' })?.contractResult, []);
  assert.deepEqual(
    parseTransactionInfo({ id: 'ab', contractResult: ['0x01', ''] })
      ?.contractResult,
    [Uint8Array.from([1]), new Uint8Array(0)]
  );
  assert.throws(
    () => parseTransactionInfo({ id: 'ab', contractResult: ['zz'] }),
    /malformed contractResult/
  );

  assert.equal(BLOCK_95.number, 71_896_095n);
  assert.equal(BLOCK_95.timestamp, 1_792_220_496_000n);
  assert.equal(
    Buffer.from(BLOCK_95.refSlice).toString('hex'),
    '1de35fa4b5b31af5'
  );
  assert.equal(BLOCK_95.txids.length, 12);
  assert.ok(BLOCK_96.txids.includes(INCLUDED_TXID));

  const head = parseSolidifiedBlock(fixture('nowblock-solidity'));
  assert.equal(head?.number, 72_266_582n);
  assert.equal(parseSolidifiedBlock({}), null);
});

test('the expiry walk finds the boundary and inclusion over recorded Nile blocks', async () => {
  const window = { ...REFERENCED_95, expiration: BLOCK_96.timestamp };
  const view = () => new TronSolidityView(nileReader(71_896_100n), 71_896_100n);

  assert.deepEqual(await view().verdict(INCLUDED_TXID, window), {
    kind: 'included',
  });
  assert.deepEqual(await view().verdict(ABSENT_TXID, window), {
    kind: 'absent',
    boundary: 71_896_096n,
  });
  assert.deepEqual(
    await view().verdict(ABSENT_TXID, {
      ...window,
      expiration: BLOCK_95.timestamp + 1n,
    }),
    { kind: 'absent', boundary: 71_896_096n }
  );
});

test('a reference that does not resolve walks from the floor of the window: a lying hash, or a residue whose block falls below the floor', async () => {
  const window = { ...REFERENCED_95, expiration: LATE_EXPIRATION };
  for (const reference of [
    { refBlockHash: new Uint8Array(8).fill(0xee) },
    // Residue 0x0c2b names block LATE_BOUNDARY - 65_535, below the floor, and block LATE_BOUNDARY + 1 carries the zero hash.
    {
      refBlockBytes: Uint8Array.from([0x0c, 0x2b]),
      refBlockHash: new Uint8Array(8),
    },
  ]) {
    assert.deepEqual(
      await new TronSolidityView(nileReader(LATE_HEAD), LATE_HEAD).verdict(
        INCLUDED_TXID,
        { ...window, ...reference }
      ),
      { kind: 'included' }
    );
    const reader = nileReader(LATE_HEAD);
    assert.deepEqual(
      await new TronSolidityView(reader, LATE_HEAD).verdict(ABSENT_TXID, {
        ...window,
        ...reference,
      }),
      { kind: 'absent', boundary: LATE_BOUNDARY }
    );
    assert.ok(reader.blockReads.includes(LATE_BOUNDARY - MAX_WALK_SPAN));
  }
});

test('the expiry walk defers on an unreadable block or nothing solidified past the window', async () => {
  const head = 71_896_100n;
  const window = { ...REFERENCED_95, expiration: BLOCK_96.timestamp };
  const inner = nileReader(head);
  const unreadable: TronReader = {
    ...inner,
    getBlockSolidity: async (number) =>
      number === BLOCK_95.number ? null : inner.getBlockSolidity(number),
  };
  await assert.rejects(
    new TronSolidityView(unreadable, head).verdict(ABSENT_TXID, window),
    /is absent/
  );
  await assert.rejects(
    new TronSolidityView(nileReader(head), head).verdict(ABSENT_TXID, {
      ...window,
      expiration: BLOCK_95.timestamp + 100n * SLOT_MS,
    }),
    /nothing solidified at or past/
  );
});

test('on a chain shorter than the walk span the floor walk starts at block 0', async () => {
  const head = 120n;
  const boundary = 100n;
  const landed = 50n;
  const reads: bigint[] = [];
  const reader: TronReader = {
    getTransactionInfoSolidity: async () => null,
    getNowBlockSolidity: async () => {
      throw new Error('unused');
    },
    getBlockSolidity: async (number) => {
      reads.push(number);
      if (number > head) return null;
      return {
        number,
        timestamp: BLOCK_95.timestamp + number * SLOT_MS,
        refSlice: new Uint8Array(8),
        txids: number === landed ? [INCLUDED_TXID] : [],
      };
    },
  };
  const window = {
    ...REFERENCED_95,
    refBlockHash: new Uint8Array(8).fill(0xee),
    expiration: BLOCK_95.timestamp + boundary * SLOT_MS,
  };
  assert.deepEqual(
    await new TronSolidityView(reader, head).verdict(INCLUDED_TXID, window),
    { kind: 'included' }
  );
  reads.length = 0;
  assert.deepEqual(
    await new TronSolidityView(reader, head).verdict(ABSENT_TXID, window),
    { kind: 'absent', boundary }
  );
  assert.ok(reads.includes(0n));
});

test('an unreadable block inside the floor walk defers the verdict, never reads as empty', async () => {
  const hiddenBlock = LATE_BOUNDARY - 1_000n;
  const probe = nileReader(LATE_HEAD);
  await new TronSolidityView(probe, LATE_HEAD).firstAtOrAfter(LATE_EXPIRATION);
  assert.ok(
    !probe.blockReads.includes(hiddenBlock),
    'the boundary search reads the hidden block'
  );

  const window = {
    ...REFERENCED_95,
    refBlockHash: new Uint8Array(8).fill(0xee),
    expiration: LATE_EXPIRATION,
  };
  const inner = nileReader(LATE_HEAD);
  let hidden = true;
  const reader: TronReader = {
    ...inner,
    getBlockSolidity: async (number) =>
      hidden && number === hiddenBlock ? null : inner.getBlockSolidity(number),
  };
  const { watcher, attestations } = recordingWatcher(reader);
  watcher.watch(watchFor(ABSENT_TXID, { window }));
  await watcher.tick();
  assert.deepEqual(attestations, []);
  assert.equal(watcher.pendingRequestIds().length, 1);

  hidden = false;
  await watcher.tick();
  assert.deepEqual(attestations, [
    { kind: 'unviable', blockHeight: LATE_BOUNDARY, output: '' },
  ]);
});

test('the expiry walk matches a txid whatever its 0x prefix or case', async () => {
  const window = { ...REFERENCED_95, expiration: BLOCK_96.timestamp };
  assert.deepEqual(
    await new TronSolidityView(nileReader(71_896_100n), 71_896_100n).verdict(
      '0x' + INCLUDED_TXID.toUpperCase(),
      window
    ),
    { kind: 'included' }
  );
});

test('the solidity cache keeps each transaction its own membership', async () => {
  const head = 71_896_100n;
  const cache = new TronSolidityCache();
  const window = { ...REFERENCED_95, expiration: BLOCK_96.timestamp };
  assert.deepEqual(
    await new TronSolidityView(nileReader(head), head, cache).verdict(
      ABSENT_TXID,
      window
    ),
    { kind: 'absent', boundary: 71_896_096n }
  );
  assert.deepEqual(
    await new TronSolidityView(nileReader(head), head, cache).verdict(
      INCLUDED_TXID,
      window
    ),
    { kind: 'included' }
  );
});

test('the window closes once the solidified head timestamp reaches the expiration', () => {
  const window = { ...REFERENCED_95, expiration: BLOCK_96.timestamp };
  assert.equal(isWindowClosed(window, { timestamp: BLOCK_96.timestamp }), true);
  assert.equal(
    isWindowClosed(window, { timestamp: BLOCK_96.timestamp - 1n }),
    false
  );
});

function watchFor(txid: string, overrides: Partial<TronWatch> = {}): TronWatch {
  return {
    requestId: '0x' + '33'.repeat(32),
    txid,
    sender: '22'.repeat(32),
    window: { ...REFERENCED_95, expiration: BLOCK_96.timestamp },
    outputDeserializationSchema: BOOL_SCHEMA,
    isContractCall: true,
    ...overrides,
  };
}

function recordingWatcher(reader: TronReader) {
  const attestations: {
    kind: TronOutcomeKind;
    blockHeight: bigint;
    output: string;
  }[] = [];
  const watcher = new TronWatcher({
    reader,
    attest: async (_watch, kind, blockHeight, output) => {
      attestations.push({
        kind,
        blockHeight,
        output: Buffer.from(output).toString('hex'),
      });
    },
  });
  return { watcher, attestations };
}

test('the watcher attests a solidified receipt over its verdict at the receipt block', async () => {
  for (const [result, kind, output] of [
    [{ receiptResult: 'SUCCESS' }, 'executed', '000000'],
    [
      { receiptResult: 'SUCCESS', contractResult: [abiBool(true)] },
      'executed',
      '000001',
    ],
    [{ result: 'FAILED', receiptResult: 'REVERT' }, 'failed', ''],
    [{ result: 'FAILED', receiptResult: 'OUT_OF_ENERGY' }, 'failed', ''],
  ] as const) {
    const receipts = new Map([
      [INCLUDED_TXID, receipt({ ...result, blockNumber: 71_896_096n })],
    ]);
    const { watcher, attestations } = recordingWatcher(
      nileReader(71_896_100n, receipts)
    );
    watcher.watch(watchFor(INCLUDED_TXID));
    await watcher.tick();
    assert.deepEqual(attestations, [
      { kind, blockHeight: 71_896_096n, output },
    ]);
    assert.deepEqual(watcher.pendingRequestIds(), []);
  }
});

test('the watcher keeps polling with no receipt and an open window, or an unclassifiable receipt', async () => {
  const open = recordingWatcher(nileReader(71_896_095n));
  open.watcher.watch(watchFor(ABSENT_TXID));
  await open.watcher.tick();
  assert.deepEqual(open.attestations, []);
  assert.equal(open.watcher.pendingRequestIds().length, 1);

  const unset = recordingWatcher(
    nileReader(
      71_896_095n,
      new Map([[INCLUDED_TXID, receipt({ receiptResult: 'DEFAULT' })]])
    )
  );
  unset.watcher.watch(watchFor(INCLUDED_TXID));
  await unset.watcher.tick();
  assert.deepEqual(unset.attestations, []);
  assert.equal(unset.watcher.pendingRequestIds().length, 1);
});

test('the watcher parks an unrecoverable output: logged, never answered', async () => {
  for (const [contractResult, schema] of [
    [[abiBool(false)], EMPTY],
    [[], BOOL_SCHEMA],
    [[Uint8Array.from([0, 0])], BOOL_SCHEMA],
  ] as const) {
    const { watcher, attestations } = recordingWatcher(
      nileReader(
        71_896_100n,
        new Map([
          [
            INCLUDED_TXID,
            receipt({
              receiptResult: 'SUCCESS',
              contractResult: [...contractResult],
            }),
          ],
        ])
      )
    );
    watcher.watch(
      watchFor(INCLUDED_TXID, { outputDeserializationSchema: schema })
    );
    await watcher.tick();
    await watcher.tick();
    assert.deepEqual(attestations, []);
    assert.deepEqual(watcher.pendingRequestIds(), []);
  }
});

test('the watcher attests unviable at the first solidified block at or past the expiration', async () => {
  const { watcher, attestations } = recordingWatcher(nileReader(71_896_100n));
  watcher.watch(watchFor(ABSENT_TXID));
  await watcher.tick();
  assert.deepEqual(attestations, [
    { kind: 'unviable', blockHeight: 71_896_096n, output: '' },
  ]);
  assert.deepEqual(watcher.pendingRequestIds(), []);
});

test('the watcher attests unviable on the head whose timestamp equals the expiration', async () => {
  const { watcher, attestations } = recordingWatcher(
    nileReader(BLOCK_96.number)
  );
  watcher.watch(watchFor(ABSENT_TXID));
  await watcher.tick();
  assert.deepEqual(attestations, [
    { kind: 'unviable', blockHeight: 71_896_096n, output: '' },
  ]);
});

test('a landed transaction whose reference does not resolve is never attested unviable, whatever its receipt read gives', async () => {
  const window = {
    ...REFERENCED_95,
    refBlockHash: new Uint8Array(8).fill(0xee),
    expiration: LATE_EXPIRATION,
  };
  for (const receiptRead of [
    async () => null,
    async () => {
      throw new Error('provider unreachable');
    },
  ]) {
    const { watcher, attestations } = recordingWatcher({
      ...nileReader(LATE_HEAD),
      getTransactionInfoSolidity: receiptRead,
    });
    watcher.watch(watchFor(INCLUDED_TXID, { window }));
    await watcher.tick();
    assert.deepEqual(attestations, []);
    assert.equal(watcher.pendingRequestIds().length, 1);
  }

  const reader = nileReader(LATE_HEAD);
  const { watcher, attestations } = recordingWatcher(reader);
  watcher.watch(watchFor(ABSENT_TXID, { window }));
  await watcher.tick();
  assert.deepEqual(attestations, [
    { kind: 'unviable', blockHeight: LATE_BOUNDARY, output: '' },
  ]);
  assert.ok(reader.blockReads.includes(LATE_BOUNDARY - MAX_WALK_SPAN));
});

test('a failed read of the reference block defers the verdict, even when the next read succeeds', async () => {
  const probe = nileReader(LATE_HEAD);
  assert.equal(
    await new TronSolidityView(probe, LATE_HEAD).firstAtOrAfter(
      LATE_EXPIRATION
    ),
    LATE_BOUNDARY
  );
  assert.ok(
    !probe.blockReads.includes(REFERENCED_100_BLOCK),
    'the boundary search reads the reference block'
  );

  for (const failure of [
    async () => {
      throw new Error('provider unreachable');
    },
    async () => null,
  ]) {
    const inner = nileReader(LATE_HEAD);
    let failures = 1;
    const reader: TronReader = {
      ...inner,
      getBlockSolidity: async (number) => {
        if (number === REFERENCED_100_BLOCK && failures > 0) {
          failures--;
          return failure();
        }
        return inner.getBlockSolidity(number);
      },
    };
    const { watcher, attestations } = recordingWatcher(reader);
    watcher.watch(
      watchFor(ABSENT_TXID, {
        window: { ...REFERENCED_100, expiration: LATE_EXPIRATION },
      })
    );
    await watcher.tick();
    assert.equal(failures, 0);
    assert.deepEqual(attestations, []);
    assert.equal(watcher.pendingRequestIds().length, 1);

    await watcher.tick();
    assert.deepEqual(attestations, [
      { kind: 'unviable', blockHeight: LATE_BOUNDARY, output: '' },
    ]);
  }
});

test('a failed read during the expiry walk defers the watch to the next tick', async () => {
  const inner = nileReader(71_896_100n);
  let failing = true;
  const reader: TronReader = {
    ...inner,
    getBlockSolidity: async (number) => {
      if (failing && number === BLOCK_95.number) {
        throw new Error('provider unreachable');
      }
      return inner.getBlockSolidity(number);
    },
  };
  const { watcher, attestations } = recordingWatcher(reader);
  watcher.watch(watchFor(ABSENT_TXID));
  await watcher.tick();
  assert.deepEqual(attestations, []);
  assert.equal(watcher.pendingRequestIds().length, 1);

  failing = false;
  await watcher.tick();
  assert.deepEqual(attestations, [
    { kind: 'unviable', blockHeight: 71_896_096n, output: '' },
  ]);
});

test('a closed window with inclusion keeps waiting for the receipt', async () => {
  const receipts = new Map<string, TronReceipt>();
  const reader = nileReader(71_896_100n, receipts);
  const { watcher, attestations } = recordingWatcher(reader);
  watcher.watch(watchFor(INCLUDED_TXID));
  await watcher.tick();
  assert.deepEqual(attestations, []);
  assert.equal(watcher.pendingRequestIds().length, 1);

  receipts.set(
    INCLUDED_TXID,
    receipt({ receiptResult: 'SUCCESS', blockNumber: 71_896_096n })
  );
  await watcher.tick();
  assert.deepEqual(attestations, [
    { kind: 'executed', blockHeight: 71_896_096n, output: '000000' },
  ]);
});

test('the expiry walk keeps one solidity cache across ticks', async () => {
  const reader = nileReader(71_896_100n);
  const { watcher } = recordingWatcher(reader);
  watcher.watch(watchFor(INCLUDED_TXID));
  await watcher.tick();
  const firstTick = reader.blockReads.length;
  assert.ok(firstTick > 0);
  await watcher.tick();
  const floor = 71_896_100n - 28_800n;
  assert.deepEqual(
    reader.blockReads.slice(firstTick).filter((number) => number >= floor),
    []
  );
  assert.equal(watcher.pendingRequestIds().length, 1);
});

test('an unsolidified block is never cached: a later pass reads it again, as the MPC does', async () => {
  const head = 71_896_100n;
  const inner = nileReader(head);
  let hidden = true;
  const reader: TronReader = {
    ...inner,
    getBlockSolidity: async (number) =>
      hidden && number === BLOCK_96.number
        ? null
        : inner.getBlockSolidity(number),
  };
  const cache = new TronSolidityCache();
  const window = { ...REFERENCED_95, expiration: BLOCK_96.timestamp };
  await assert.rejects(
    new TronSolidityView(reader, head, cache).verdict(ABSENT_TXID, window),
    /is absent/
  );
  hidden = false;
  assert.deepEqual(
    await new TronSolidityView(reader, head, cache).verdict(
      ABSENT_TXID,
      window
    ),
    { kind: 'absent', boundary: 71_896_096n }
  );
});

test('the solidity cache drops headers below the walk span and txids no longer scanned', () => {
  const cache = new TronSolidityCache();
  const header = { timestamp: 0n, refSlice: new Uint8Array(8) };
  cache.headers.set(99n, header);
  cache.headers.set(100n, header);
  cache.membership.set(
    'aa',
    new Map([
      [99n, false],
      [100n, false],
    ])
  );
  cache.membership.set('bb', new Map([[100n, false]]));
  cache.prune(100n + 28_800n, ['aa']);
  assert.deepEqual([...cache.headers.keys()], [100n]);
  assert.deepEqual([...cache.membership.keys()], ['aa']);
  assert.deepEqual([...(cache.membership.get('aa')?.keys() ?? [])], [100n]);
});

test('a failed post keeps the watch and retries it next tick', async () => {
  let failures = 1;
  const posted: TronOutcomeKind[] = [];
  const watcher = new TronWatcher({
    reader: nileReader(
      71_896_100n,
      new Map([[INCLUDED_TXID, receipt({ receiptResult: 'SUCCESS' })]])
    ),
    attest: async (_watch, kind) => {
      if (failures-- > 0) throw new Error('respondBidirectional timed out');
      posted.push(kind);
    },
  });
  watcher.watch(watchFor(INCLUDED_TXID));
  await watcher.tick();
  assert.equal(watcher.pendingRequestIds().length, 1);
  await watcher.tick();
  assert.deepEqual(posted, ['executed']);
  assert.deepEqual(watcher.pendingRequestIds(), []);
});

test('the Tron leg runs only with an endpoint', () => {
  const attest = async () => {};
  assert.equal(TronWatcher.fromServerConfig({}, attest), null);
  assert.ok(
    TronWatcher.fromServerConfig(
      { tronRpcUrl: 'http://localhost:9090' },
      attest
    ) instanceof TronWatcher
  );
});
