import {expect} from "chai";
import {IBls, PointFormat, SignatureSet} from "../../src/types.js";
import {concatUint8Arrays, hexToBytes} from "../../src/helpers/index.js";
import {randomMessage} from "../util.js";

/* eslint-disable max-len */
const SECRET_KEY = "0x144b27828e305a2d67fc7f4eea6de706b405cdd1ab8ad2daec046ccdeeec8b79";
const PUBLIC_KEY_NOT_IN_SUBGROUP =
  "0xa68502173a0c55dd3e888753571c5df34cd148c963a745d9a825f4a5058f83d45bc825aa680bdf752555da319dd54b34";
const G1_POINT_NOT_IN_SUBGROUP =
  "0xaccd40884cb1834492efbd0149a414535890f30477f9535103082ff438ca13d7f7e36e2f1d15dd8ca30397f12170831a";
const G2_POINT_NOT_IN_SUBGROUP =
  "0xa2a6def06f62c9323dec6d985bc450950fcbf68ae4ce8345b8fec357bd2e72490017866a598bb3c9af0413427f82031404b14fd0ddd5385769f5169729c99942430ec85fb54cddfe1b5e724bf07fd9050bd7bc04b77bf8aab401bb22cdaa9c72";
const G1_POINT_AT_INFINITY = "0xc0" + "00".repeat(47);
const G2_POINT_AT_INFINITY = "0xc0" + "00".repeat(95);
/* eslint-enable max-len */

export function runValidationTests(bls: IBls): void {
  describe("input validation", () => {
    const sk = bls.SecretKey.fromHex(SECRET_KEY);
    const pk = sk.toPublicKey().toBytes();
    const msg = randomMessage();
    const otherMsg = randomMessage();
    const sig = sk.sign(msg).toBytes();
    const infinitySig = hexToBytes(G2_POINT_AT_INFINITY);

    const invalidPublicKeys = [
      {name: "public key at infinity", bytes: hexToBytes(G1_POINT_AT_INFINITY)},
      {name: "public key not in subgroup", bytes: hexToBytes(G1_POINT_NOT_IN_SUBGROUP)},
    ];

    describe("public keys", () => {
      it("verify accepts a valid public key", async () => {
        expect(bls.verify(pk, msg, sig)).equals(true);
        expect(await bls.asyncVerify(pk, msg, sig)).equals(true);
      });

      it("verify rejects a public key not in subgroup", async () => {
        const invalidPk = hexToBytes(PUBLIC_KEY_NOT_IN_SUBGROUP);
        expect(bls.verify(invalidPk, msg, sig)).equals(false);
        expect(await bls.asyncVerify(invalidPk, msg, sig)).equals(false);
      });

      it("verifyAggregate accepts valid public keys", async () => {
        expect(bls.verifyAggregate([pk], msg, sig)).equals(true);
        expect(await bls.asyncVerifyAggregate([pk], msg, sig)).equals(true);
      });

      it("verifyMultipleSignatures accepts valid public keys", async () => {
        const sets: SignatureSet[] = [{publicKey: pk, message: msg, signature: sig}];
        expect(bls.verifyMultipleSignatures(sets)).equals(true);
        expect(await bls.asyncVerifyMultipleSignatures(sets)).equals(true);
      });

      it("aggregatePublicKeys accepts valid public keys", () => {
        expect(bls.aggregatePublicKeys([pk])).deep.equals(pk);
      });

      for (const {name, bytes} of invalidPublicKeys) {
        it(`verifyAggregate rejects a ${name}`, async () => {
          expect(bls.verifyAggregate([bytes, pk], msg, sig)).equals(false, "sync");
          expect(await bls.asyncVerifyAggregate([bytes, pk], msg, sig)).equals(false, "async");
        });

        it(`verifyMultiple rejects a ${name}`, async () => {
          expect(bls.verifyMultiple([bytes, pk], [otherMsg, msg], sig)).equals(false, "sync");
          expect(await bls.asyncVerifyMultiple([bytes, pk], [otherMsg, msg], sig)).equals(false, "async");
        });

        it(`verifyMultipleSignatures rejects a ${name}`, async () => {
          const invalidSet: SignatureSet = {publicKey: bytes, message: otherMsg, signature: infinitySig};
          const validSet: SignatureSet = {publicKey: pk, message: msg, signature: sig};
          for (const sets of [[invalidSet], [validSet, invalidSet]]) {
            expect(bls.verifyMultipleSignatures(sets)).equals(false, `sync, ${sets.length} sets`);
            expect(await bls.asyncVerifyMultipleSignatures(sets)).equals(false, `async, ${sets.length} sets`);
          }
        });

        it(`aggregatePublicKeys rejects a ${name}`, () => {
          expect(() => bls.aggregatePublicKeys([bytes, pk])).to.throw();
        });
      }
    });

    describe("signatures", () => {
      it("aggregateSignatures accepts a signature at infinity", () => {
        expect(bls.aggregateSignatures([infinitySig, sig])).deep.equals(sig);
      });

      it("aggregateSignatures rejects a signature not in subgroup", () => {
        expect(() => bls.aggregateSignatures([hexToBytes(G2_POINT_NOT_IN_SUBGROUP), sig])).to.throw();
      });

      it("Signature.fromBytes decodes a signature at infinity", () => {
        expect(bls.Signature.fromBytes(infinitySig).toHex()).equals(G2_POINT_AT_INFINITY);
      });

      it("verify rejects a signature at infinity", async () => {
        expect(bls.verify(pk, msg, infinitySig)).equals(false);
        expect(await bls.asyncVerify(pk, msg, infinitySig)).equals(false);
      });

      it("Signature.fromBytes decodes an uncompressed signature", () => {
        const signature = sk.sign(msg);
        const uncompressed = signature.toBytes(PointFormat.uncompressed);
        expect(bls.Signature.fromBytes(uncompressed).toHex()).equals(signature.toHex());
      });

      for (const length of [0, 1, 96, 192]) {
        it(`Signature.fromBytes rejects ${length} zero bytes`, () => {
          expect(() => bls.Signature.fromBytes(new Uint8Array(length))).to.throw();
        });
      }

      it("aggregateSignatures rejects zero bytes", () => {
        for (const length of [0, 96]) {
          expect(() => bls.aggregateSignatures([new Uint8Array(length), sig]), `length ${length}`).to.throw();
        }
      });

      for (const length of [0, 1, 48, 96]) {
        it(`PublicKey.fromBytes rejects ${length} zero bytes`, () => {
          expect(() => bls.PublicKey.fromBytes(new Uint8Array(length))).to.throw();
        });
      }
    });

    describe("verifyMultiple", () => {
      const sk2 = bls.SecretKey.fromKeygen();
      const pk2 = sk2.toPublicKey().toBytes();
      const msg2 = randomMessage();
      const aggSig = bls.aggregateSignatures([sig, sk2.sign(msg2).toBytes()]);

      it("verifies a single public key", async () => {
        expect(bls.verifyMultiple([pk], [msg], sig)).equals(true, "functional");
        expect(await bls.asyncVerifyMultiple([pk], [msg], sig)).equals(true, "functional async");
        const signature = bls.Signature.fromBytes(sig);
        expect(signature.verifyMultiple([bls.PublicKey.fromBytes(pk)], [msg])).equals(true, "class");
        expect(await signature.asyncVerifyMultiple([bls.PublicKey.fromBytes(pk)], [msg])).equals(true, "class async");
      });

      it("rejects a single public key with a signature at infinity", () => {
        expect(bls.verifyMultiple([pk], [msg], infinitySig)).equals(false);
      });

      it("verifies 32 byte messages", () => {
        expect(bls.verifyMultiple([pk, pk2], [msg, msg2], aggSig)).equals(true);
      });

      it("returns false for messages that are not 32 bytes", async () => {
        const cases = [
          [concatUint8Arrays([msg, msg2]), new Uint8Array(0)],
          [msg.slice(0, 16), concatUint8Arrays([msg.slice(16), msg2])],
        ];
        for (const [i, messages] of cases.entries()) {
          expect(bls.verifyMultiple([pk, pk2], messages, aggSig)).equals(false, `functional, case ${i}`);
          expect(await bls.asyncVerifyMultiple([pk, pk2], messages, aggSig)).equals(false, `async, case ${i}`);
          const signature = bls.Signature.fromBytes(aggSig);
          expect(signature.verifyMultiple([pk, pk2], messages)).equals(false, `class, case ${i}`);
        }
      });
    });
  });
}
