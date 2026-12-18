import { allocatePayments } from './parent-report.service';
it('Зачёт от старых уроков, частичное покрытие, авансы и неизвестная цена', () => {
  expect(allocatePayments([null, 0, 500, 700, 400], 600)).toEqual({
    covered: [null, 0, 500, 100, 0],
    charged: 1600,
    balance: -1000,
  });
  expect(allocatePayments([1200], 1300).balance).toBe(100);
  expect(allocatePayments([], 0)).toEqual({
    covered: [],
    balance: 0,
    charged: 0,
  });
});
