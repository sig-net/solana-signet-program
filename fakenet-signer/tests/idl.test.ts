import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as anchor from '@coral-xyz/anchor';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import ChainSignaturesIDL from '../idl/chain_signatures.json';
import type { ChainSignatures } from '../idl/chain_signatures';

test('respondBidirectional carries the accounts the program checks', async () => {
  const responder = Keypair.generate();
  const provider = new anchor.AnchorProvider(
    new Connection('http://unused.invalid'),
    new anchor.Wallet(responder),
    {}
  );
  const program = new anchor.Program<ChainSignatures>(
    ChainSignaturesIDL as ChainSignatures,
    provider
  );
  const zeros = Array<number>(32).fill(0);

  const instruction = await program.methods
    .respondBidirectional(zeros, Buffer.alloc(0), {
      bigR: { x: zeros, y: zeros },
      s: zeros,
      recoveryId: 0,
    })
    .accountsPartial({ responder: responder.publicKey })
    .instruction();

  const [eventAuthority] = PublicKey.findProgramAddressSync(
    [Buffer.from('__event_authority')],
    program.programId
  );
  assert.deepEqual(
    instruction.keys.map((key) => key.pubkey.toBase58()),
    [responder.publicKey, eventAuthority, program.programId].map((key) =>
      key.toBase58()
    )
  );
});
