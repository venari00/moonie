// Use five FNV-style hashes with different seeds for the track's cache filename. This identifier is not a
// cryptographic hash.
export const createHash = () => {
  let text = '';
  const hash = {
    update(value) { text += value; return hash; },
    digest() {
      return [1, 2, 3, 4, 5].map(seed => {
        let h = 0x811c9dc5 ^ Math.imul(seed, 0x9e3779b1);
        for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) ^ (h >>> 15);
        h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
        return ((h ^ (h >>> 13)) >>> 0).toString(16).padStart(8, '0');
      }).join('');
    },
  };
  return hash;
};
