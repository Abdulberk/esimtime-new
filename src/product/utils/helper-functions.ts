export function adjustPrice(originalPrice: number): number {
  let adjustment = 0;

  if (originalPrice <= 10) {
    adjustment = 0;
  } else if (originalPrice >= 20 && originalPrice <= 50) {
    adjustment = getRandomInt(-1, 1);
  } else if (originalPrice > 50 && originalPrice <= 100) {
    adjustment = getRandomInt(-2, 2);
  } else if (originalPrice > 100 && originalPrice <= 200) {
    adjustment = getRandomInt(-3, 3);
  } else if (originalPrice > 200) {
    adjustment = getRandomInt(-4, 4);
  }

  const newPrice = originalPrice + adjustment;
  return newPrice >= 0 ? newPrice : 0;
}

export function getRandomInt(min: number, max: number): number {
  const mn = Math.ceil(min);
  const mx = Math.floor(max);
  return Math.floor(Math.random() * (mx - mn + 1)) + mn;
}
