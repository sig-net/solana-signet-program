import { assert } from 'chai';
import { PublicKey } from '@solana/web3.js';
import { testSetup } from '../test-utils/testSetup.js';
import { createSignArgs } from '../test-utils/signingUtils.js';

const expectError = async (call: Promise<string>, code: string) => {
  let error: Error | undefined;
  try {
    await call;
  } catch (e) {
    error = e;
  }
  assert.ok(error, `Should have thrown ${code}`);
  assert.ok(
    error.message.includes(code),
    `Expected ${code}, got: ${error.message}`
  );
};

describe('Key Version Guards', () => {
  const { program } = testSetup();

  it('Should refuse a plain request on the legacy response key path', async () => {
    const args = createSignArgs('CONFIG_TEST', 'legacy-response-key');

    await expectError(
      program.methods
        .sign(
          args.payload,
          1,
          'solana response key',
          args.algo,
          args.dest,
          args.params
        )
        .rpc(),
      'ReservedPath'
    );
  });

  it('Should refuse a bidirectional request below key version 2', async () => {
    await expectError(
      program.methods
        .signBidirectional(
          Buffer.from([1]),
          'eip155:1',
          1,
          'test-key-version-path',
          'ECDSA',
          '',
          '',
          PublicKey.default,
          Buffer.alloc(0),
          Buffer.alloc(0)
        )
        .accountsPartial({ feePayer: null, instructions: null })
        .rpc(),
      'UnsupportedKeyVersion'
    );
  });
});
