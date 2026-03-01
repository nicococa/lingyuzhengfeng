/**
 * 简单 RNG，供 shuffle / randomInt 使用
 */
export interface Rng {
  randomInt(min: number, max: number): number;
  shuffle<T>(arr: T[]): void;
}

export function createRng(seed?: number): Rng {
  let s = seed ?? Date.now();
  const next = () => {
    s = (s * 1103515245 + 12345) & 0x7fff_ffff;
    return s / 0x7fff_ffff;
  };
  return {
    randomInt(min: number, max: number): number {
      return min + Math.floor(next() * (max - min + 1));
    },
    shuffle<T>(arr: T[]): void {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [arr[i], arr[j]] = [arr[j]!, arr[i]!];
      }
    },
  };
}
