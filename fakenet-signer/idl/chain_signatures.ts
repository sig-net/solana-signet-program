/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/chain_signatures.json`.
 */
export type ChainSignatures = {
  address: 'SigMcRMjKfnC7RDG5q4yUMZM1s5KJ9oYTPP4NmJRDRw';
  metadata: {
    name: 'chainSignatures';
    version: '0.4.3';
    spec: '0.1.0';
    description: 'Chain signatures program for cross-chain signing on Solana';
    repository: 'https://github.com/sig-net/signet-solana-program';
  };
  instructions: [
    {
      name: 'getSignatureDeposit';
      docs: [
        'Get the current signature deposit amount. View function.',
        '',
        '# Returns',
        '',
        'Current signature deposit in lamports.',
      ];
      discriminator: [45, 243, 86, 86, 58, 57, 172, 253];
      accounts: [
        {
          name: 'programState';
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  112,
                  114,
                  111,
                  103,
                  114,
                  97,
                  109,
                  45,
                  115,
                  116,
                  97,
                  116,
                  101,
                ];
              },
            ];
          };
        },
        {
          name: 'eventAuthority';
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  95,
                  95,
                  101,
                  118,
                  101,
                  110,
                  116,
                  95,
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121,
                ];
              },
            ];
          };
        },
        {
          name: 'program';
        },
      ];
      args: [];
      returns: 'u64';
    },
    {
      name: 'initialize';
      docs: [
        'Initialize the program state.',
        '',
        '# Admin Only',
        '',
        'This instruction is restricted to program deployment and is **not intended',
        'for application developers**. It can only be called once to set up the program.',
        '',
        '# Arguments',
        '',
        '* `signature_deposit` - Required deposit in lamports for signature requests',
        '* `chain_id` - CAIP-2 chain identifier (e.g., "solana:mainnet")',
        '',
        '# Accounts',
        '',
        '* `program_state` - PDA to store program configuration',
        '* `admin` - Admin account (becomes program admin)',
      ];
      discriminator: [175, 175, 109, 31, 13, 152, 155, 237];
      accounts: [
        {
          name: 'programState';
          writable: true;
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  112,
                  114,
                  111,
                  103,
                  114,
                  97,
                  109,
                  45,
                  115,
                  116,
                  97,
                  116,
                  101,
                ];
              },
            ];
          };
        },
        {
          name: 'admin';
          writable: true;
          signer: true;
        },
        {
          name: 'systemProgram';
          address: '11111111111111111111111111111111';
        },
      ];
      args: [
        {
          name: 'signatureDeposit';
          type: 'u64';
        },
        {
          name: 'chainId';
          type: 'string';
        },
      ];
    },
    {
      name: 'respond';
      docs: [
        'Respond to signature requests with generated signatures.',
        '',
        'Called by MPC responders after signature generation. Supports batched',
        'requests where each signature is linked to its request via `request_id`.',
        '',
        '# Security Note',
        '',
        '**Any address can call this function.** Clients must verify signature',
        'validity off-chain before trusting the response.',
        '',
        '# Arguments',
        '',
        '* `request_ids` - Array of 32-byte request identifiers',
        '* `signatures` - Corresponding ECDSA signatures',
        '',
        '# Emits',
        '',
        '* [`SignatureRespondedEvent`] for each signature',
      ];
      discriminator: [72, 65, 227, 97, 42, 255, 147, 12];
      accounts: [
        {
          name: 'responder';
          signer: true;
        },
        {
          name: 'eventAuthority';
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  95,
                  95,
                  101,
                  118,
                  101,
                  110,
                  116,
                  95,
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121,
                ];
              },
            ];
          };
        },
        {
          name: 'program';
        },
      ];
      args: [
        {
          name: 'requestIds';
          type: {
            vec: {
              array: ['u8', 32];
            };
          };
        },
        {
          name: 'signatures';
          type: {
            vec: {
              defined: {
                name: 'signature';
              };
            };
          };
        },
      ];
    },
    {
      name: 'respondBidirectional';
      docs: [
        'Finalize a bidirectional flow with execution results from the destination chain.',
        '',
        'Called by MPC responders after observing transaction confirmation on the',
        'destination chain. The signature proves the authenticity of the output.',
        '',
        '# Arguments',
        '',
        '* `request_id` - Original 32-byte request identifier',
        '* `serialized_output` - Serialized execution output per `respond_serialization_schema`',
        '* `signature` - ECDSA signature over `keccak256(request_id || serialized_output)`',
        '',
        '# Output Format',
        '',
        'For **successful transactions**:',
        '- Contract call: Serialized return value per schema',
        '- Simple transfer: Empty success indicator',
        '',
        'For **failed transactions**:',
        '- Magic prefix `0xdeadbeef` followed by failure indicator',
        '',
        '# Emits',
        '',
        '* [`RespondBidirectionalEvent`]',
      ];
      discriminator: [138, 0, 45, 246, 236, 211, 109, 81];
      accounts: [
        {
          name: 'responder';
          signer: true;
        },
        {
          name: 'eventAuthority';
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  95,
                  95,
                  101,
                  118,
                  101,
                  110,
                  116,
                  95,
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121,
                ];
              },
            ];
          };
        },
        {
          name: 'program';
        },
      ];
      args: [
        {
          name: 'requestId';
          type: {
            array: ['u8', 32];
          };
        },
        {
          name: 'serializedOutput';
          type: 'bytes';
        },
        {
          name: 'signature';
          type: {
            defined: {
              name: 'signature';
            };
          };
        },
      ];
    },
    {
      name: 'respondError';
      docs: [
        'Report signature generation errors from the MPC network.',
        '',
        '# Warning: Debugging Only',
        '',
        'This function is **solely for debugging purposes** and should not be used',
        'in production or relied upon for any business logic. Error events are',
        'informational only and are not cryptographically verified.',
        '',
        '# Security Note',
        '',
        '**Any address can call this function.** Do not rely on error events',
        'for business logic decisions.',
        '',
        '# Arguments',
        '',
        '* `errors` - Array of error responses with request IDs and messages',
        '',
        '# Emits',
        '',
        '* [`SignatureErrorEvent`] for each error',
      ];
      discriminator: [3, 170, 41, 132, 72, 184, 252, 69];
      accounts: [
        {
          name: 'responder';
          signer: true;
        },
      ];
      args: [
        {
          name: 'errors';
          type: {
            vec: {
              defined: {
                name: 'errorResponse';
              };
            };
          };
        },
      ];
    },
    {
      name: 'sign';
      docs: [
        'Request a signature from the MPC network on a 32-byte payload.',
        '',
        'The payload is typically a transaction hash that needs to be signed.',
        'The MPC network will respond with a signature via [`respond`].',
        '',
        '# Arguments',
        '',
        '* `payload` - 32-byte data to sign (typically a transaction hash)',
        '* `key_version` - MPC key version to use: `2`, which `@sig-net/signet.js` 0.7.0 and later',
        'derive; the MPC is retiring versions 0 and 1',
        '* `path` - Derivation path for the user\'s key, any string (e.g., `"my_wallet"`),',
        'except [`LEGACY_RESPONSE_KEY_PATH`] below key version 2',
        '* `algo` - Reserved for future use (pass empty string `""`)',
        '* `dest` - Reserved for future use (pass empty string `""`)',
        '* `params` - Reserved for future use (pass empty string `""`)',
        '',
        '# Emits',
        '',
        '* [`SignatureRequestedEvent`]',
        '',
        '# Errors',
        '',
        '* [`ChainSignaturesError::InsufficientDeposit`] - Insufficient deposit',
        '* [`ChainSignaturesError::ReservedPath`] - [`LEGACY_RESPONSE_KEY_PATH`] below key version 2',
        '',
        '# Example',
        '',
        '```typescript,ignore',
        'await program.methods',
        '.sign(',
        'Array.from(txHash),  // [u8; 32] payload to sign',
        '2,                    // key_version',
        '"my_wallet",          // path (derivation path)',
        '"",                   // algo (reserved, pass empty string)',
        '"",                   // dest (reserved, pass empty string)',
        '""                    // params (reserved, pass empty string)',
        ')',
        '.accounts({ ... })',
        '.rpc();',
        '```',
      ];
      discriminator: [5, 221, 155, 46, 237, 91, 28, 236];
      accounts: [
        {
          name: 'programState';
          writable: true;
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  112,
                  114,
                  111,
                  103,
                  114,
                  97,
                  109,
                  45,
                  115,
                  116,
                  97,
                  116,
                  101,
                ];
              },
            ];
          };
        },
        {
          name: 'requester';
          writable: true;
          signer: true;
        },
        {
          name: 'feePayer';
          writable: true;
          signer: true;
          optional: true;
        },
        {
          name: 'systemProgram';
          address: '11111111111111111111111111111111';
        },
        {
          name: 'eventAuthority';
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  95,
                  95,
                  101,
                  118,
                  101,
                  110,
                  116,
                  95,
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121,
                ];
              },
            ];
          };
        },
        {
          name: 'program';
        },
      ];
      args: [
        {
          name: 'payload';
          type: {
            array: ['u8', 32];
          };
        },
        {
          name: 'keyVersion';
          type: 'u32';
        },
        {
          name: 'path';
          type: 'string';
        },
        {
          name: 'algo';
          type: 'string';
        },
        {
          name: 'dest';
          type: 'string';
        },
        {
          name: 'params';
          type: 'string';
        },
      ];
    },
    {
      name: 'signBidirectional';
      docs: [
        'Initiate a bidirectional cross-chain transaction with execution result callback.',
        '',
        'This is the primary entry point for cross-chain transactions. The flow:',
        '1. User submits unsigned transaction → MPC signs and responds',
        '2. User broadcasts to destination chain',
        '3. MPC observes execution via light client',
        '4. MPC returns execution result via [`respond_bidirectional`]',
        '',
        'Chain-agnostic lifecycle reference: <https://docs.sig.network/architecture/sign-bidirectional>',
        '',
        '# Arguments',
        '',
        '* `serialized_transaction` - serialized unsigned transaction for destination chain',
        '* `caip2_id` - CAIP-2 chain identifier (`"eip155:1"` for Ethereum; the MPC',
        'picks mainnet or Sepolia from its own deployment)',
        '* `key_version` - MPC key version to use: must be `2`, the only version with bidirectional keys',
        '* `path` - Derivation path for signing key, any string: its key has the `bidirectional` purpose, which a plain [`sign`] request never reaches',
        '* `algo` - Must be `"ECDSA"`',
        '* `dest` - Must be empty (`""`)',
        '* `params` - Must be empty (`""`)',
        '* `program_id` - Callback program ID (reserved for future use)',
        '* `output_deserialization_schema` - serialization schema for parsing destination chain output',
        '* `respond_serialization_schema` - serialization schema for serializing response to source chain',
        '',
        '`key_version`, `algo`, `dest` and `params` enter the request id. This program',
        'refuses key versions below `2`, the MPC any key version but `2`. The MPC warns',
        'on other `algo`, `dest` and `params` values today and will refuse them.',
        '',
        '# Emits',
        '',
        '* [`SignBidirectionalEvent`]',
        '',
        '# Errors',
        '',
        '* [`ChainSignaturesError::InvalidTransaction`] - Empty transaction data',
        '* [`ChainSignaturesError::InsufficientDeposit`] - Insufficient deposit',
        '* [`ChainSignaturesError::UnsupportedKeyVersion`] - Key version below `2`',
      ];
      discriminator: [21, 104, 182, 213, 189, 143, 219, 48];
      accounts: [
        {
          name: 'programState';
          writable: true;
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  112,
                  114,
                  111,
                  103,
                  114,
                  97,
                  109,
                  45,
                  115,
                  116,
                  97,
                  116,
                  101,
                ];
              },
            ];
          };
        },
        {
          name: 'requester';
          writable: true;
          signer: true;
        },
        {
          name: 'feePayer';
          writable: true;
          signer: true;
          optional: true;
        },
        {
          name: 'systemProgram';
          address: '11111111111111111111111111111111';
        },
        {
          name: 'instructions';
          optional: true;
        },
        {
          name: 'eventAuthority';
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  95,
                  95,
                  101,
                  118,
                  101,
                  110,
                  116,
                  95,
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121,
                ];
              },
            ];
          };
        },
        {
          name: 'program';
        },
      ];
      args: [
        {
          name: 'serializedTransaction';
          type: 'bytes';
        },
        {
          name: 'caip2Id';
          type: 'string';
        },
        {
          name: 'keyVersion';
          type: 'u32';
        },
        {
          name: 'path';
          type: 'string';
        },
        {
          name: 'algo';
          type: 'string';
        },
        {
          name: 'dest';
          type: 'string';
        },
        {
          name: 'params';
          type: 'string';
        },
        {
          name: 'programId';
          type: 'pubkey';
        },
        {
          name: 'outputDeserializationSchema';
          type: 'bytes';
        },
        {
          name: 'respondSerializationSchema';
          type: 'bytes';
        },
      ];
    },
    {
      name: 'updateChainId';
      docs: [
        'Update the CAIP-2 chain identifier.',
        '',
        '# Admin Only',
        '',
        'This instruction is restricted to the program administrator and is **not intended',
        'for application developers**. It is used for program maintenance.',
        '',
        '# Arguments',
        '',
        '* `new_chain_id` - New CAIP-2 chain identifier',
        '',
        '# Emits',
        '',
        '* [`ChainIdUpdatedEvent`]',
      ];
      discriminator: [108, 204, 68, 170, 57, 233, 92, 230];
      accounts: [
        {
          name: 'programState';
          writable: true;
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  112,
                  114,
                  111,
                  103,
                  114,
                  97,
                  109,
                  45,
                  115,
                  116,
                  97,
                  116,
                  101,
                ];
              },
            ];
          };
        },
        {
          name: 'admin';
          writable: true;
          signer: true;
          relations: ['programState'];
        },
        {
          name: 'systemProgram';
          address: '11111111111111111111111111111111';
        },
      ];
      args: [
        {
          name: 'newChainId';
          type: 'string';
        },
      ];
    },
    {
      name: 'updateDeposit';
      docs: [
        'Update the required signature deposit amount.',
        '',
        '# Admin Only',
        '',
        'This instruction is restricted to the program administrator and is **not intended',
        'for application developers**. It is used for program maintenance.',
        '',
        '# Arguments',
        '',
        '* `new_deposit` - New deposit amount in lamports',
        '',
        '# Emits',
        '',
        '* [`DepositUpdatedEvent`]',
      ];
      discriminator: [126, 116, 15, 164, 238, 179, 155, 59];
      accounts: [
        {
          name: 'programState';
          writable: true;
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  112,
                  114,
                  111,
                  103,
                  114,
                  97,
                  109,
                  45,
                  115,
                  116,
                  97,
                  116,
                  101,
                ];
              },
            ];
          };
        },
        {
          name: 'admin';
          writable: true;
          signer: true;
          relations: ['programState'];
        },
        {
          name: 'systemProgram';
          address: '11111111111111111111111111111111';
        },
      ];
      args: [
        {
          name: 'newDeposit';
          type: 'u64';
        },
      ];
    },
    {
      name: 'withdrawFunds';
      docs: [
        'Withdraw accumulated funds from the program.',
        '',
        '# Admin Only',
        '',
        'This instruction is restricted to the program administrator and is **not intended',
        'for application developers**. It is used for program maintenance.',
        '',
        '# Arguments',
        '',
        '* `amount` - Amount to withdraw in lamports',
        '',
        '# Errors',
        '',
        '* [`ChainSignaturesError::InsufficientFunds`] - Program has insufficient balance',
        '* [`ChainSignaturesError::InvalidRecipient`] - Recipient is zero address',
        '',
        '# Emits',
        '',
        '* [`FundsWithdrawnEvent`]',
      ];
      discriminator: [241, 36, 29, 111, 208, 31, 104, 217];
      accounts: [
        {
          name: 'programState';
          writable: true;
          pda: {
            seeds: [
              {
                kind: 'const';
                value: [
                  112,
                  114,
                  111,
                  103,
                  114,
                  97,
                  109,
                  45,
                  115,
                  116,
                  97,
                  116,
                  101,
                ];
              },
            ];
          };
        },
        {
          name: 'admin';
          writable: true;
          signer: true;
          relations: ['programState'];
        },
        {
          name: 'recipient';
          docs: ['function by checking it is not the zero address.'];
          writable: true;
        },
        {
          name: 'systemProgram';
          address: '11111111111111111111111111111111';
        },
      ];
      args: [
        {
          name: 'amount';
          type: 'u64';
        },
      ];
    },
  ];
  accounts: [
    {
      name: 'programState';
      discriminator: [77, 209, 137, 229, 149, 67, 167, 230];
    },
  ];
  events: [
    {
      name: 'chainIdUpdatedEvent';
      discriminator: [200, 90, 188, 155, 99, 98, 0, 182];
    },
    {
      name: 'depositUpdatedEvent';
      discriminator: [215, 193, 53, 27, 221, 101, 249, 108];
    },
    {
      name: 'fundsWithdrawnEvent';
      discriminator: [86, 232, 194, 4, 211, 69, 172, 202];
    },
    {
      name: 'respondBidirectionalEvent';
      discriminator: [195, 195, 28, 1, 102, 100, 189, 234];
    },
    {
      name: 'signBidirectionalEvent';
      discriminator: [135, 205, 217, 152, 96, 187, 11, 124];
    },
    {
      name: 'signatureErrorEvent';
      discriminator: [42, 28, 210, 105, 9, 196, 189, 51];
    },
    {
      name: 'signatureRequestedEvent';
      discriminator: [171, 129, 105, 91, 154, 49, 160, 34];
    },
    {
      name: 'signatureRespondedEvent';
      discriminator: [118, 146, 248, 151, 194, 93, 18, 86];
    },
  ];
  errors: [
    {
      code: 6000;
      name: 'insufficientDeposit';
      msg: 'Insufficient deposit amount';
    },
    {
      code: 6001;
      name: 'invalidInputLength';
      msg: 'Arrays must have the same length';
    },
    {
      code: 6002;
      name: 'unauthorized';
      msg: 'Unauthorized access';
    },
    {
      code: 6003;
      name: 'insufficientFunds';
      msg: 'Insufficient funds for withdrawal';
    },
    {
      code: 6004;
      name: 'invalidRecipient';
      msg: 'Invalid recipient address';
    },
    {
      code: 6005;
      name: 'invalidTransaction';
      msg: 'Invalid transaction data';
    },
    {
      code: 6006;
      name: 'missingInstructionSysvar';
      msg: 'Missing instruction sysvar';
    },
    {
      code: 6007;
      name: 'reservedPath';
      msg: 'Path reserved for the response key below key version 2';
    },
    {
      code: 6008;
      name: 'unsupportedKeyVersion';
      msg: 'Bidirectional requests need key version 2 or later';
    },
  ];
  types: [
    {
      name: 'affinePoint';
      docs: [
        'A point on the secp256k1 elliptic curve in affine coordinates.',
        '',
        'Used to represent the R point in ECDSA signatures.',
        '',
        '# Size',
        '',
        '64 bytes total (32 bytes x + 32 bytes y)',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'x';
            docs: ['X coordinate (big-endian, 32 bytes)'];
            type: {
              array: ['u8', 32];
            };
          },
          {
            name: 'y';
            docs: ['Y coordinate (big-endian, 32 bytes)'];
            type: {
              array: ['u8', 32];
            };
          },
        ];
      };
    },
    {
      name: 'chainIdUpdatedEvent';
      docs: [
        'Emitted when the admin updates the CAIP-2 chain identifier via',
        '[`chain_signatures::update_chain_id`].',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'oldChainId';
            docs: ['Previous chain identifier.'];
            type: 'string';
          },
          {
            name: 'newChainId';
            docs: ['New chain identifier.'];
            type: 'string';
          },
        ];
      };
    },
    {
      name: 'depositUpdatedEvent';
      docs: [
        'Emitted when the admin updates the signature deposit via',
        '[`chain_signatures::update_deposit`].',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'oldDeposit';
            docs: ['Previous deposit amount in lamports.'];
            type: 'u64';
          },
          {
            name: 'newDeposit';
            docs: ['New deposit amount in lamports.'];
            type: 'u64';
          },
        ];
      };
    },
    {
      name: 'errorResponse';
      docs: ['Error information for failed signature requests.'];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'requestId';
            docs: ['Identifier of the failed request'];
            type: {
              array: ['u8', 32];
            };
          },
          {
            name: 'errorMessage';
            docs: ['Human-readable error description'];
            type: 'string';
          },
        ];
      };
    },
    {
      name: 'fundsWithdrawnEvent';
      docs: [
        'Emitted when the admin withdraws funds via [`chain_signatures::withdraw_funds`].',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'amount';
            docs: ['Amount withdrawn in lamports.'];
            type: 'u64';
          },
          {
            name: 'recipient';
            docs: ['Recipient address.'];
            type: 'pubkey';
          },
        ];
      };
    },
    {
      name: 'programState';
      docs: [
        'Program configuration state stored in a PDA.',
        '',
        'Seeds: `[b"program-state"]`',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'admin';
            docs: [
              'Admin account with permission to update settings and withdraw funds.',
            ];
            type: 'pubkey';
          },
          {
            name: 'signatureDeposit';
            docs: ['Required deposit in lamports for signature requests.'];
            type: 'u64';
          },
          {
            name: 'chainId';
            docs: ['CAIP-2 chain identifier (e.g., "solana:mainnet").'];
            type: 'string';
          },
        ];
      };
    },
    {
      name: 'respondBidirectionalEvent';
      docs: [
        'Emitted when the MPC network returns execution results for a bidirectional',
        'request via [`chain_signatures::respond_bidirectional`].',
        '',
        '# Event Type',
        '',
        'Regular event (emitted via `emit!`)',
        '',
        '# Output Format',
        '',
        '**Successful transactions:**',
        '- Contract call: Return value serialized per `respond_serialization_schema`',
        '- Simple transfer: Empty success indicator',
        '',
        '**Failed transactions:**',
        '- Magic prefix `0xdeadbeef` followed by failure indicator',
        '',
        '# Signature Verification',
        '',
        'The signature is computed over `keccak256(request_id || serialized_output)` with',
        "the sender's attestation key, derived under the `attestation` purpose from the",
        'sender alone, with no path. See module-level docs for',
        'verification procedure.',
        '',
        '# Security Warning',
        '',
        '**Any address can emit this event.** Clients **must** verify the signature',
        'before trusting the output.',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'requestId';
            docs: ['Original request identifier.'];
            type: {
              array: ['u8', 32];
            };
          },
          {
            name: 'responder';
            docs: [
              'Address of the MPC responder. Clients must verify the signature was produced by the MPC.',
            ];
            type: 'pubkey';
          },
          {
            name: 'serializedOutput';
            docs: [
              'Serialized execution output per `respond_serialization_schema`.',
              'Check for `0xdeadbeef` prefix to detect failures.',
            ];
            type: 'bytes';
          },
          {
            name: 'signature';
            docs: [
              'ECDSA signature over `keccak256(request_id || serialized_output)`.',
            ];
            type: {
              defined: {
                name: 'signature';
              };
            };
          },
        ];
      };
    },
    {
      name: 'signBidirectionalEvent';
      docs: [
        'Emitted when a bidirectional cross-chain request is made via',
        '[`chain_signatures::sign_bidirectional`].',
        '',
        '# Event Type',
        '',
        'CPI event (emitted via `emit_cpi!`)',
        '',
        '# Usage',
        '',
        'The MPC network listens for this event to:',
        '1. Sign the transaction and call [`chain_signatures::respond`]',
        '2. Store the pending tx in backlog for observation',
        '3. Monitor destination chain for confirmation',
        '4. Call [`chain_signatures::respond_bidirectional`] with results',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'sender';
            docs: ['Solana address of the requester.'];
            type: 'pubkey';
          },
          {
            name: 'serializedTransaction';
            docs: [
              'RLP-encoded unsigned transaction for the destination chain.',
            ];
            type: 'bytes';
          },
          {
            name: 'caip2Id';
            docs: [
              'CAIP-2 chain identifier of the destination (e.g., "eip155:1" for Ethereum).',
            ];
            type: 'string';
          },
          {
            name: 'keyVersion';
            docs: ['MPC key version used for signing.'];
            type: 'u32';
          },
          {
            name: 'deposit';
            docs: ['Deposit amount paid in lamports.'];
            type: 'u64';
          },
          {
            name: 'path';
            docs: ["Derivation path for the user's signing key."];
            type: 'string';
          },
          {
            name: 'algo';
            docs: ['Signing algorithm; `"ECDSA"`.'];
            type: 'string';
          },
          {
            name: 'dest';
            docs: ['Response destination identifier; empty.'];
            type: 'string';
          },
          {
            name: 'params';
            docs: ['Additional parameters; empty.'];
            type: 'string';
          },
          {
            name: 'programId';
            docs: ['Callback program ID (reserved for future use).'];
            type: 'pubkey';
          },
          {
            name: 'outputDeserializationSchema';
            docs: [
              'Schema for parsing destination chain call output (JSON-encoded).',
            ];
            type: 'bytes';
          },
          {
            name: 'respondSerializationSchema';
            docs: [
              'Schema for serializing response to source chain (JSON-encoded).',
            ];
            type: 'bytes';
          },
        ];
      };
    },
    {
      name: 'signature';
      docs: [
        'ECDSA signature in affine point representation.',
        '',
        'Compatible with secp256k1 curve operations. Can be converted to',
        'standard RSV format for use with Ethereum and other chains.',
        '',
        '# Size',
        '',
        '97 bytes total (64 bytes big_r + 32 bytes s + 1 byte recovery_id)',
        '',
        '# Conversion to RSV',
        '',
        '```typescript,ignore',
        "const r = Buffer.from(signature.bigR.x).toString('hex');",
        "const s = Buffer.from(signature.s).toString('hex');",
        'const v = signature.recoveryId + 27;',
        '```',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'bigR';
            docs: ['R point of the ECDSA signature (affine coordinates)'];
            type: {
              defined: {
                name: 'affinePoint';
              };
            };
          },
          {
            name: 's';
            docs: ['s scalar of the signature (32 bytes, big-endian)'];
            type: {
              array: ['u8', 32];
            };
          },
          {
            name: 'recoveryId';
            docs: ['Recovery ID (0 or 1) for public key recovery'];
            type: 'u8';
          },
        ];
      };
    },
    {
      name: 'signatureErrorEvent';
      docs: [
        'Emitted when signature generation fails via [`chain_signatures::respond_error`].',
        '',
        '# Warning: Debugging Only',
        '',
        'This event is **solely for debugging purposes**. Do not use in production',
        'or rely upon for any business logic.',
        '',
        '# Event Type',
        '',
        'Regular event (emitted via `emit!`)',
        '',
        '# Security Warning',
        '',
        '**Any address can emit this event.** Error events are not cryptographically',
        'verified and should never be trusted for business logic decisions.',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'requestId';
            docs: ['Request identifier of the failed request.'];
            type: {
              array: ['u8', 32];
            };
          },
          {
            name: 'responder';
            docs: [
              'Address of the MPC responder. Error events are not cryptographically verified.',
            ];
            type: 'pubkey';
          },
          {
            name: 'error';
            docs: ['Human-readable error description.'];
            type: 'string';
          },
        ];
      };
    },
    {
      name: 'signatureRequestedEvent';
      docs: [
        'Emitted when a signature is requested via the [`chain_signatures::sign`] instruction.',
        '',
        '# Event Type',
        '',
        'CPI event (emitted via `emit_cpi!`)',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'sender';
            docs: ['Solana address of the requester.'];
            type: 'pubkey';
          },
          {
            name: 'payload';
            docs: [
              '32-byte payload to be signed (typically a transaction hash).',
            ];
            type: {
              array: ['u8', 32];
            };
          },
          {
            name: 'keyVersion';
            docs: ['MPC key version used for signing.'];
            type: 'u32';
          },
          {
            name: 'deposit';
            docs: ['Deposit amount paid in lamports.'];
            type: 'u64';
          },
          {
            name: 'chainId';
            docs: [
              'CAIP-2 chain identifier of this program (e.g., "solana:mainnet").',
            ];
            type: 'string';
          },
          {
            name: 'path';
            docs: ["Derivation path for the user's signing key."];
            type: 'string';
          },
          {
            name: 'algo';
            docs: ['Signing algorithm (e.g., "secp256k1").'];
            type: 'string';
          },
          {
            name: 'dest';
            docs: ['Response destination chain.'];
            type: 'string';
          },
          {
            name: 'params';
            docs: ['Additional JSON parameters.'];
            type: 'string';
          },
          {
            name: 'feePayer';
            docs: ['Optional separate fee payer account.'];
            type: {
              option: 'pubkey';
            };
          },
        ];
      };
    },
    {
      name: 'signatureRespondedEvent';
      docs: [
        'Emitted when the MPC network returns a signature via [`chain_signatures::respond`].',
        '',
        '# Event Type',
        '',
        'CPI event (emitted via `emit_cpi!`)',
        '',
        '# Security Warning',
        '',
        '**Any address can emit this event.** Clients **must** verify signature validity',
        'by recovering the public key and comparing with the expected derived key.',
      ];
      type: {
        kind: 'struct';
        fields: [
          {
            name: 'requestId';
            docs: [
              'Request identifier linking this response to the original request.',
              'Computed as `keccak256(sender || payload || ...)` - see module docs.',
            ];
            type: {
              array: ['u8', 32];
            };
          },
          {
            name: 'responder';
            docs: [
              'Address of the responder. Clients must verify the signature was produced by the MPC.',
            ];
            type: 'pubkey';
          },
          {
            name: 'signature';
            docs: ['ECDSA signature in affine point format.'];
            type: {
              defined: {
                name: 'signature';
              };
            };
          },
        ];
      };
    },
  ];
};
