function roll(n, sides) {
  return Array.from({ length: n }, () => 1 + Math.floor(Math.random() * sides));
}

export default {
  async setup(ctx) {
    ctx.command('dice', {
      aliases: ['roll', '骰子'],
      description: '掷骰子，例如 ~dice 2d6',
      usage: '~dice 2d6',
      async handler(_message, args = '') {
        const match = String(args).trim().match(/^(\d+)\s*[dD]\s*(\d+)$/);
        const n = match ? Number(match[1]) : 1;
        const sides = match ? Number(match[2]) : 6;
        if (!Number.isInteger(n) || !Number.isInteger(sides) || n < 1 || n > 20 || sides < 2 || sides > 1000) {
          return '用法：~dice 2d6（个数 1-20，面数 2-1000）';
        }
        const values = roll(n, sides);
        return `🎲 ${values.join(' + ')} = ${values.reduce((a, b) => a + b, 0)}`;
      },
    });
  },
};
