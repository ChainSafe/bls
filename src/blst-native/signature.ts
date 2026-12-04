import blst from "@chainsafe/blst";
import {bytesToHex, hexToBytes} from "../helpers/index.js";
import {SignatureSet, CoordType, PointFormat, Signature as ISignature, PublicKeyArg, SignatureArg} from "../types.js";
import {PublicKey} from "./publicKey.js";
import {EmptyAggregateError, ZeroSignatureError} from "../errors.js";

export class Signature implements ISignature {
  private constructor(private readonly value: blst.Signature) {}

  /** @param type Defaults to `CoordType.affine` */
  static fromBytes(bytes: Uint8Array, type?: CoordType, validate = true): Signature {
    // need to hack the CoordType so @chainsafe/blst is not a required dep
    const sig = blst.Signature.fromBytes(bytes, validate, false);
    return new Signature(sig);
  }

  static fromHex(hex: string): Signature {
    return this.fromBytes(hexToBytes(hex));
  }

  static aggregate(signatures: SignatureArg[]): Signature {
    if (signatures.length === 0) {
      throw new EmptyAggregateError();
    }

    const agg = blst.aggregateSignatures(signatures.map(Signature.convertToBlstSignatureArg));
    return new Signature(agg);
  }

  static verifyMultipleSignatures(sets: SignatureSet[]): boolean {
    return blst.verifyMultipleAggregateSignatures(Signature.convertToBlstSignatureSets(sets), true, true);
  }

  static async asyncVerifyMultipleSignatures(sets: SignatureSet[]): Promise<boolean> {
    return blst.verifyMultipleAggregateSignatures(Signature.convertToBlstSignatureSets(sets), true, true);
  }

  static convertToBlstSignatureArg(signature: SignatureArg): blst.Signature {
    // Need to cast to blst-native Signature instead of ISignature
    return signature instanceof Uint8Array
      ? blst.Signature.fromBytes(signature, true, false)
      : (signature as Signature).value;
  }

  /**
   * Implemented for SecretKey to be able to call .sign()
   */
  private static friendBuild(sig: blst.Signature): Signature {
    return new Signature(sig);
  }

  /**
   * Public keys and signatures are validated by `verifyMultipleAggregateSignatures`
   */
  private static convertToBlstSignatureSets(sets: SignatureSet[]): blst.SignatureSet[] {
    return sets.map((set) => ({
      msg: set.message,
      pk:
        set.publicKey instanceof Uint8Array
          ? blst.PublicKey.fromBytes(set.publicKey, false)
          : (set.publicKey as PublicKey)["value"],
      sig:
        set.signature instanceof Uint8Array
          ? blst.Signature.fromBytes(set.signature, false)
          : (set.signature as Signature).value,
    }));
  }

  verify(publicKey: PublicKeyArg, message: Uint8Array): boolean {
    // Individual infinity signatures are NOT okay. Aggregated signatures MAY be infinity
    try {
      this.value.sigValidate(true);
    } catch {
      throw new ZeroSignatureError();
    }
    return blst.verify(message, PublicKey.convertToBlstPublicKeyArg(publicKey), this.value);
  }

  verifyAggregate(publicKeys: PublicKeyArg[], message: Uint8Array): boolean {
    return blst.fastAggregateVerify(message, publicKeys.map(PublicKey.convertToBlstPublicKeyArg), this.value);
  }

  verifyMultiple(publicKeys: PublicKeyArg[], messages: Uint8Array[]): boolean {
    return blst.aggregateVerify(messages, publicKeys.map(PublicKey.convertToBlstPublicKeyArg), this.value);
  }

  async asyncVerify(publicKey: PublicKeyArg, message: Uint8Array): Promise<boolean> {
    // Individual infinity signatures are NOT okay. Aggregated signatures MAY be infinity
    try {
      this.value.sigValidate(true);
    } catch {
      throw new ZeroSignatureError();
    }
    return blst.verify(message, PublicKey.convertToBlstPublicKeyArg(publicKey), this.value);
  }

  async asyncVerifyAggregate(publicKeys: PublicKeyArg[], message: Uint8Array): Promise<boolean> {
    return blst.fastAggregateVerify(message, publicKeys.map(PublicKey.convertToBlstPublicKeyArg), this.value);
  }

  async asyncVerifyMultiple(publicKeys: PublicKeyArg[], messages: Uint8Array[]): Promise<boolean> {
    // blst doesn't expose an async version of aggregateVerify, so we use the sync one
    return blst.aggregateVerify(messages, publicKeys.map(PublicKey.convertToBlstPublicKeyArg), this.value);
  }

  toBytes(format?: PointFormat): Uint8Array {
    if (format === PointFormat.uncompressed) {
      return this.value.toBytes(false);
    } else {
      return this.value.toBytes(true);
    }
  }

  toHex(format?: PointFormat): string {
    return bytesToHex(this.toBytes(format));
  }

  multiplyBy(_bytes: Uint8Array): Signature {
    throw new Error("Not implemented");
  }
}
