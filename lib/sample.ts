/** Made-up transactions, so the dashboard can be tried before adding real ones. */

import { addMonths, daysIn } from "./dates.ts";
import type { Kind } from "./data.ts";

export const SAMPLE_BUDGETS: Record<string, number> = {
  Food: 900_00, Transport: 350_00, Housing: 1500_00, Bills: 400_00, Shopping: 400_00, Health: 150_00, Fun: 250_00,
};

type Row = { day: string; description: string; amount: number; category: string; kind: Kind; place: number };

// [first day, days between, description, category, from RM, to RM]
const SPENDING: [number, number, string, string, number, number][] = [
  [1, 31, "Monthly rent", "Housing", 1450, 1450],
  [2, 3, "Lunch", "Food", 9, 18],
  [3, 7, "Groceries", "Food", 70, 125],
  [5, 9, "Dinner with friends", "Food", 35, 70],
  [1, 6, "Train card top-up", "Transport", 20, 30],
  [4, 10, "Petrol", "Transport", 45, 65],
  [6, 31, "Electricity", "Bills", 95, 150],
  [8, 31, "Internet", "Bills", 129, 129],
  [10, 31, "Phone plan", "Bills", 60, 60],
  [9, 13, "Online shopping", "Shopping", 60, 210],
  [12, 31, "Pharmacy", "Health", 25, 80],
  [7, 14, "Cinema", "Fun", 32, 48],
  [15, 31, "Music and video plans", "Fun", 55, 55],
  [18, 31, "Birthday gift", "Other spending", 80, 150],
];

// Some months cost more than others, from five months ago until now
const MONTHS = [1.05, 0.8, 1.3, 0.9, 1.2, 1];

export function sampleRows(today: string): Row[] {
  let seed = 7; // the same "random" amounts every time
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows: Omit<Row, "place">[] = [];
  const now = today.slice(0, 7);
  for (let back = 5; back >= 0; back--) {
    const month = addMonths(now, -back);
    const add = (day: number, description: string, amount: number, category: string, kind: Kind) =>
      rows.push({ day: `${month}-${String(day).padStart(2, "0")}`, description, amount, category, kind });
    add(1, "Salary", 5200_00, "Salary", "income");
    if (back % 2) add(20, "Freelance project", 600_00, "Other income", "income");
    for (const [first, every, description, category, low, high] of SPENDING) {
      for (let day = first; day <= daysIn(month); day += every) {
        const usual = low + random() * (high - low);
        const sen = Math.round((low === high ? low : usual * MONTHS[5 - back]!) * 10) * 10; // fixed bills stay the same
        add(day, description, sen, category, "spending");
      }
    }
  }
  return rows.filter((r) => r.day <= today).sort((a, b) => a.day.localeCompare(b.day)).map((r, place) => ({ ...r, place }));
}
