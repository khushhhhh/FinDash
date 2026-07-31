import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { eachDayOfInterval, format, subDays } from "date-fns";

import { categories, accounts, transactions } from "@/db/schema";
import { convertAmountToMiliunits } from "@/lib/utils";

config({ path: ".env.local" });

const sql = neon(process.env.DATABASE_URL!);
const db = drizzle(sql);

// Which Clerk user to seed demo data for — pass explicitly so this never
// silently seeds data under a stale/unrelated account:
//   CLERK_SEED_USER_ID=user_xxxxx npm run db:seed
const SEED_USER_ID = process.env.CLERK_SEED_USER_ID;

if (!SEED_USER_ID) {
  console.error(
    "Missing CLERK_SEED_USER_ID. Find your user id in the Clerk dashboard " +
    "(Users tab) and run: CLERK_SEED_USER_ID=user_xxxxx npm run db:seed"
  );
  process.exit(1);
}

const SEED_ACCOUNTS = [
  { id: "account_checking", name: "Everyday Checking", userId: SEED_USER_ID, plaidId: null },
  { id: "account_joint", name: "Joint Checking", userId: SEED_USER_ID, plaidId: null },
  { id: "account_savings", name: "Emergency Fund", userId: SEED_USER_ID, plaidId: null },
  { id: "account_credit", name: "Sapphire Card", userId: SEED_USER_ID, plaidId: null },
];

type SeedCategory = {
  id: string;
  name: string;
  payees: string[];
  min: number;
  max: number;
};

const SEED_CATEGORIES: SeedCategory[] = [
  { id: "category_housing", name: "Housing", payees: ["Greenway Property Mgmt"], min: 1800, max: 2500 },
  { id: "category_groceries", name: "Groceries", payees: ["Whole Foods Market", "Trader Joe's", "Safeway"], min: 30, max: 160 },
  { id: "category_dining", name: "Dining", payees: ["Blue Bottle Coffee", "Chipotle", "Sushi Den"], min: 6, max: 60 },
  { id: "category_transport", name: "Transport", payees: ["Lyft", "Uber", "Shell Gas"], min: 12, max: 55 },
  { id: "category_subscriptions", name: "Subscriptions", payees: ["Spotify Premium", "Netflix", "iCloud+"], min: 6, max: 20 },
  { id: "category_shopping", name: "Shopping", payees: ["Uniqlo", "Amazon", "Target"], min: 20, max: 180 },
];

const INCOME_PAYEES = ["Acme Corp Payroll"];

const defaultTo = new Date();
const defaultFrom = subDays(defaultTo, 60);

const randomBetween = (min: number, max: number) => Math.random() * (max - min) + min;
const randomFrom = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)];

const SEED_TRANSACTIONS: typeof transactions.$inferInsert[] = [];

const generateTransactionsForDay = (day: Date) => {
  // Biweekly payroll, always into the primary checking account.
  if (day.getDay() === 5 && Math.floor(day.getDate() / 14) % 2 === 0) {
    SEED_TRANSACTIONS.push({
      id: `txn_income_${format(day, "yyyy-MM-dd")}`,
      accountId: "account_checking",
      categoryId: null,
      date: day,
      amount: convertAmountToMiliunits(randomBetween(4800, 5600)),
      payee: randomFrom(INCOME_PAYEES),
      notes: null,
    });
  }

  const numExpenses = Math.floor(Math.random() * 3) + 1; // 1-3 per day
  for (let i = 0; i < numExpenses; i++) {
    const category = randomFrom(SEED_CATEGORIES);
    const account = randomFrom(SEED_ACCOUNTS);
    const amount = randomBetween(category.min, category.max);

    SEED_TRANSACTIONS.push({
      id: `txn_${format(day, "yyyy-MM-dd")}_${category.id}_${i}`,
      accountId: account.id,
      categoryId: category.id,
      date: day,
      amount: convertAmountToMiliunits(-amount),
      payee: randomFrom(category.payees),
      notes: null,
    });
  }
};

eachDayOfInterval({ start: defaultFrom, end: defaultTo }).forEach(generateTransactionsForDay);

const main = async () => {
  try {
    // Scoped to this user only — never touch other users' rows, even though
    // this is a demo-data script.
    for (const account of SEED_ACCOUNTS) {
      await db.delete(transactions).where(eq(transactions.accountId, account.id)).execute();
    }
    await db.delete(accounts).where(eq(accounts.userId, SEED_USER_ID!)).execute();
    await db.delete(categories).where(eq(categories.userId, SEED_USER_ID!)).execute();

    await db.insert(categories).values(
      SEED_CATEGORIES.map(({ id, name }) => ({ id, name, userId: SEED_USER_ID!, plaidId: null }))
    ).execute();
    await db.insert(accounts).values(SEED_ACCOUNTS).execute();
    await db.insert(transactions).values(SEED_TRANSACTIONS).execute();

    console.log(
      `Seeded ${SEED_ACCOUNTS.length} accounts, ${SEED_CATEGORIES.length} categories, ` +
      `${SEED_TRANSACTIONS.length} transactions for ${SEED_USER_ID}.`
    );
  } catch (error) {
    console.error("Error during seed:", error);
    process.exit(1);
  }
};

main();
