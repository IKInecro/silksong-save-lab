declare module 'aes-js' {
  const aesjs: {
    ModeOfOperation: {
      ecb: new (key: ArrayLike<number> | Uint8Array) => {
        encrypt(plaintext: ArrayLike<number> | Uint8Array): Uint8Array;
        decrypt(ciphertext: ArrayLike<number> | Uint8Array): Uint8Array;
      };
    };
  };
  export default aesjs;
}
