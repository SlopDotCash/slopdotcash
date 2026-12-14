//@ backend dafny
// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"

/** @throws {never} */
//@ type bytes number[]
export function declaresInterpreter(bytes: Uint8Array): boolean {
  //@ ensures \result <==> (bytes.length >= 2 && bytes[0] === 35 && bytes[1] === 33)
  return bytes.length >= 2 && bytes[0] === 35 && bytes[1] === 33;
}

/** @throws {never} */
//@ type bytes number[]
export function binaryMagic(bytes: Uint8Array): boolean {
  //@ ensures (bytes.length >= 4 && bytes[0] === 127 && bytes[1] === 69 && bytes[2] === 76 && bytes[3] === 70) ==> \result
  //@ ensures (bytes.length >= 2 && bytes[0] === 77 && bytes[1] === 90) ==> \result
  //@ ensures (bytes.length >= 4 && bytes[0] === 207 && bytes[1] === 250 && bytes[2] === 237 && bytes[3] === 254) ==> \result
  //@ ensures (bytes.length >= 4 && bytes[0] === 254 && bytes[1] === 237 && bytes[2] === 250 && bytes[3] === 207) ==> \result
  //@ ensures (bytes.length >= 4 && bytes[0] === 202 && bytes[1] === 254 && bytes[2] === 186 && bytes[3] === 190) ==> \result
  //@ ensures (bytes.length >= 4 && bytes[0] === 0 && bytes[1] === 97 && bytes[2] === 115 && bytes[3] === 109) ==> \result
  //@ ensures \result ==> (bytes.length >= 2 && (bytes[0] === 127 || bytes[0] === 77 || bytes[0] === 207 || bytes[0] === 254 || bytes[0] === 202 || bytes[0] === 0 || bytes[0] === 80 || bytes[0] === 31 || bytes[0] === 40 || bytes[0] === 253 || bytes[0] === 55 || bytes[0] === 82 || bytes[0] === 33 || bytes[0] === 206 || bytes[0] === 66))
  if (bytes.length < 2) return false;
  const first = bytes[0];
  const second = bytes[1];
  if (first === 77 && second === 90) return true;
  if (bytes.length < 4) return false;
  const third = bytes[2];
  const fourth = bytes[3];
  const fifth = bytes.length >= 5 ? bytes[4] : -1;
  const sixth = bytes.length >= 6 ? bytes[5] : -1;
  return (
    (first === 127 && second === 69 && third === 76 && fourth === 70) ||
    (first === 207 && second === 250 && third === 237 && fourth === 254) ||
    (first === 254 && second === 237 && third === 250 && fourth === 207) ||
    (first === 206 && second === 250 && third === 237 && fourth === 254) ||
    (first === 202 && second === 254 && third === 186 && fourth === 190) ||
    (first === 0 && second === 97 && third === 115 && fourth === 109) ||
    (first === 80 && second === 75 && ((third === 3 && fourth === 4) || (third === 5 && fourth === 6) || (third === 7 && fourth === 8))) ||
    (first === 31 && second === 139 && third === 8) ||
    (first === 40 && second === 181 && third === 47 && fourth === 253) ||
    (first === 253 && second === 55 && third === 122 && fourth === 88 && fifth === 90 && sixth === 0) ||
    (first === 55 && second === 122 && third === 188 && fourth === 175 && fifth === 39 && sixth === 28) ||
    (first === 82 && second === 97 && third === 114 && fourth === 33 && fifth === 26 && sixth === 7) ||
    (first === 33 && second === 60 && third === 97 && fourth === 114 && fifth === 99 && sixth === 104) ||
    (first === 66 && second === 90 && third === 104 && fourth >= 49 && fourth <= 57)
  );
}
