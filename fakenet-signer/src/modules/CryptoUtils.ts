import { CONFIG } from '../config/Config';
import { ethers } from 'ethers';
import { SignatureResponse } from '../types';
import * as ecc from 'tiny-secp256k1';

export class CryptoUtils {
  /** Throws the MPC's refusal for a plain request at any key version but 2. */
  static assertPlainKeyVersion(keyVersion: unknown): void {
    if (keyVersion !== 2) {
      throw new Error(`key version ${String(keyVersion)} is not supported`);
    }
  }

  /** Throws the MPC's refusal for a bidirectional request at any key version but 2. */
  static assertBidirectionalKeyVersion(keyVersion: unknown): void {
    if (typeof keyVersion !== 'number' || !Number.isInteger(keyVersion)) {
      throw new Error(`key version ${String(keyVersion)} is not supported`);
    }
    if (keyVersion < 2) {
      throw new Error(`key version ${keyVersion}: predates bidirectional keys`);
    }
    if (keyVersion > 2) {
      throw new Error(`key version ${keyVersion} is not supported`);
    }
  }

  static deriveBidirectionalEpsilon(sender: string, path: string): bigint {
    return this.hashDerivationPath(
      `${CONFIG.DERIVATION_PREFIX}:2:bidirectional:${CONFIG.SOLANA_CAIP2_ID}:${sender}:${path}`
    );
  }

  static derivePlainKeyVersion2Epsilon(sender: string, path: string): bigint {
    return this.hashDerivationPath(
      `${CONFIG.DERIVATION_PREFIX}:2:plain:${CONFIG.SOLANA_CAIP2_ID}:${sender}:${path}`
    );
  }

  static deriveAttestationEpsilon(sender: string): bigint {
    return this.hashDerivationPath(
      `${CONFIG.DERIVATION_PREFIX}:2:attestation:${CONFIG.SOLANA_CAIP2_ID}:${sender}`
    );
  }

  private static hashDerivationPath(derivationPath: string): bigint {
    const hash = ethers.keccak256(ethers.toUtf8Bytes(derivationPath));
    return BigInt(hash) % BigInt(CONFIG.SECP256K1_N);
  }

  static deriveEpsilonWithChainId(
    requester: string,
    path: string,
    chainId: string
  ): bigint {
    const derivationPath = `${CONFIG.EPSILON_DERIVATION_PREFIX_V1},${chainId},${requester},${path}`;
    const hash = ethers.keccak256(ethers.toUtf8Bytes(derivationPath));
    return BigInt(hash);
  }

  /** The key version 2 key the MPC signs a Solana plain request with; throws its refusal for others. */
  static async derivePlainSigningKey(
    path: string,
    predecessor: string,
    basePrivateKey: string,
    keyVersion: number
  ): Promise<string> {
    this.assertPlainKeyVersion(keyVersion);
    return this.deriveSigningKeyFromEpsilon(
      this.derivePlainKeyVersion2Epsilon(predecessor, path),
      basePrivateKey
    );
  }

  static deriveBidirectionalSigningKey(
    path: string,
    sender: string,
    basePrivateKey: string,
    keyVersion: number
  ): string {
    this.assertBidirectionalKeyVersion(keyVersion);
    return this.deriveSigningKeyFromEpsilon(
      this.deriveBidirectionalEpsilon(sender, path),
      basePrivateKey
    );
  }

  static deriveAttestationSigningKey(
    sender: string,
    basePrivateKey: string
  ): string {
    return this.deriveSigningKeyFromEpsilon(
      this.deriveAttestationEpsilon(sender),
      basePrivateKey
    );
  }

  static async deriveSigningKeyWithChainId(
    path: string,
    predecessor: string,
    basePrivateKey: string,
    chainId: string
  ): Promise<string> {
    const epsilon = this.deriveEpsilonWithChainId(predecessor, path, chainId);
    return this.deriveSigningKeyFromEpsilon(epsilon, basePrivateKey);
  }

  /**
   * Child secret key from an externally derived epsilon scalar:
   * `(root + epsilon) mod n`, 0x-hex. For callers whose epsilon scheme
   * lives in a protocol library (e.g. the signet Midnight library's v2
   * derivation) rather than in this class.
   */
  static deriveSigningKeyFromEpsilon(
    epsilon: bigint,
    basePrivateKey: string
  ): string {
    const privateKeyBigInt = BigInt(basePrivateKey);
    const derivedPrivateKey =
      (privateKeyBigInt + epsilon) % BigInt(CONFIG.SECP256K1_N);
    return '0x' + derivedPrivateKey.toString(16).padStart(64, '0');
  }

  static async signMessage(
    msgHash: number[] | string,
    privateKeyHex: string
  ): Promise<SignatureResponse> {
    const msgHashHex =
      typeof msgHash === 'string'
        ? msgHash
        : '0x' + Buffer.from(msgHash).toString('hex');

    console.log('🔍 signMessage received:', msgHashHex);

    const signingKey = new ethers.SigningKey(privateKeyHex);
    const signature = signingKey.sign(msgHashHex);

    console.log('🔍 signMessage produced r:', signature.r);
    console.log('🔍 signMessage produced s:', signature.s);

    const recoveredPublicKey = ethers.SigningKey.recoverPublicKey(
      msgHashHex,
      signature
    );
    const publicKeyPoint = ethers.getBytes(recoveredPublicKey);
    const y = publicKeyPoint.slice(33, 65);

    return {
      bigR: {
        x: Array.from(Buffer.from(signature.r.slice(2), 'hex')),
        y: Array.from(y),
      },
      s: Array.from(Buffer.from(signature.s.slice(2), 'hex')),
      recoveryId: signature.v - 27,
    };
  }

  static async signBidirectionalResponse(
    requestId: Uint8Array,
    serializedOutput: Uint8Array,
    basePrivateKey: string,
    sender: string
  ): Promise<SignatureResponse> {
    const derivedPrivateKey = this.deriveAttestationSigningKey(
      sender,
      basePrivateKey
    );

    const combined = new Uint8Array(requestId.length + serializedOutput.length);
    combined.set(requestId);
    combined.set(serializedOutput, requestId.length);
    const messageHash = ethers.keccak256(combined);
    return this.signMessage(messageHash, derivedPrivateKey);
  }

  static async signDigestDirectly(
    digest: Uint8Array,
    privateKeyHex: string
  ): Promise<SignatureResponse> {
    const privateKeyBytes = Buffer.from(privateKeyHex.slice(2), 'hex');

    // Use ecc.sign instead of ecc.signRecoverable (same as bitcoinjs-lib internally)
    const signature = ecc.sign(digest, privateKeyBytes);

    if (!signature) {
      throw new Error('Failed to sign digest');
    }

    let r = signature.slice(0, 32);
    let s = signature.slice(32, 64);

    // Bitcoin requires low-s (BIP 62)
    const N = BigInt(
      '0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141'
    );
    const halfN = N / 2n;
    const sBigInt = BigInt('0x' + Buffer.from(s).toString('hex'));

    let recovery = 0;
    if (sBigInt > halfN) {
      const normalizedS = N - sBigInt;
      s = Buffer.from(normalizedS.toString(16).padStart(64, '0'), 'hex');
      recovery = 1;
    }

    // Get public key for bigR.y
    const publicKey = ecc.pointFromScalar(privateKeyBytes, false);
    if (!publicKey) {
      throw new Error('Failed to derive public key');
    }
    const y = publicKey.slice(33, 65);

    return {
      bigR: {
        x: Array.from(r),
        y: Array.from(y),
      },
      s: Array.from(s),
      recoveryId: recovery,
    };
  }
}
