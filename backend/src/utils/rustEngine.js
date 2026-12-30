import { dlopen, CString } from "bun:ffi";
import path from "path";

/* ⚠️ EXAM SAFETY NOTE: 
   If this file fails to load (missing .so), it will crash ONLY 
   the 'Rotate Key' endpoint, not the whole app.
*/

// 1. Locate the compiled Rust binary
// ⚠️ Using .so for Linux environment
const libPath = path.resolve(import.meta.dir, "../../native_core/target/release/libnative_core.so"); 

let rust;

try {
  // 2. Load the Library Safely
  const lib = dlopen(libPath, {
    generate_akira_key: {
      args: [],          
      returns: "cstring" 
    },
    free_akira_key: {
      args: ["ptr"],     
      returns: "void"    
    },
    secure_attest: {
      args: ["cstring", "cstring", "cstring", "cstring", "cstring"],
      returns: "cstring"
    }
  });
  rust = lib.symbols;
} catch (error) {
  console.error("⚠️ RUST ENGINE FAILED TO LOAD:", error.message);
  console.error("👉 Check if 'cargo build --release' was run in backend/native_core");
}

// Copies a string Rust allocated, then gives the memory back
const takeString = (cString) => {
  const copy = cString.toString();
  rust.free_akira_key(cString.ptr);
  return copy;
};

// 3. Export the Wrapper
export const generateRustKey = () => {
  if (!rust) {
    throw new Error("Rust Engine is not loaded. Cannot generate high-entropy key.");
  }

  return takeString(rust.generate_akira_key());
};

export const secureAttest = (encryptedHex, ivHex, authTagHex, masterKeyHex, expectedFingerprintHex) => {
  if (!rust) {
    throw new Error("Rust Engine is not loaded. Cannot perform secure attestation.");
  }

  const result = rust.secure_attest(
    Buffer.from(encryptedHex + '\0'),
    Buffer.from(ivHex + '\0'),
    Buffer.from(authTagHex + '\0'),
    Buffer.from(masterKeyHex + '\0'),
    Buffer.from(expectedFingerprintHex + '\0')
  );

  return takeString(result); // "MATCH", "NO_MATCH", or "DECRYPT_FAILED"
};