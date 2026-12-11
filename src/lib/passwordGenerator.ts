export function generateStrongClientPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = `${upper}${lower}${digits}`;

  const buf = new Uint32Array(12);
  window.crypto.getRandomValues(buf);

  const chars = [
    upper[buf[0] % upper.length],
    lower[buf[1] % lower.length],
    digits[buf[2] % digits.length],
    upper[buf[3] % upper.length],
    digits[buf[4] % digits.length],
    ...Array.from({ length: 7 }, (_, i) => all[buf[5 + i] % all.length]),
  ];

  // Fisher-Yates shuffle using crypto values
  const shuffleBuf = new Uint32Array(chars.length);
  window.crypto.getRandomValues(shuffleBuf);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBuf[i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return `Vsw-${chars.join('')}`;
}
